import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('native event inbox batches events and drops superseded streaming updates', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'pi-desk-inbox-'));
  try {
    const inbox = (await readFile(path.join(root, 'native/EventInbox.swift'), 'utf8')).replace(/^import Foundation\n+/, '');
    const checks = await readFile(path.join(root, 'test/event-inbox-checks.swift'), 'utf8');
    const file = path.join(tmp, 'event-inbox.swift');
    await writeFile(file, `import Foundation\n${inbox}\n${checks}\n`);
    const binary = path.join(tmp, 'event-inbox');
    const build = spawnSync('swiftc', ['-swift-version', '5', file, '-o', binary, '-module-cache-path', '/private/tmp/pi-desk-swift-cache'], {encoding: 'utf8'});
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(binary, {encoding: 'utf8'});
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.match(run.stdout, /ok/);
  } finally {
    await rm(tmp, {recursive: true, force: true});
  }
});

test('the app bundle compiles EventInbox.swift', async () => {
  const build = await readFile(path.join(root, 'native/build.py'), 'utf8');
  assert.match(build, /'EventInbox\.swift'/);
});
