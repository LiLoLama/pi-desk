// Regression: Eine lokale Engine, die eine Anfrage annimmt und dann nichts mehr liefert, blockierte den Agenten
// (Qwen 3.8 über mlx-lm, 04.12.2026: 14 Minuten offene Verbindung bei 0 Ausgabe). Das Gateway muss den Stillstand
// erkennen, die Anfrage scheitern lassen, die Engine neu starten und danach wieder normal antworten.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, chmod, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {LocalModels} from '../local-models.mjs';

const fakeEngine = `import http from 'node:http';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
const port = Number(process.argv[process.argv.indexOf('--port') + 1]);
const marker = process.env.FAKE_ENGINE_MARKER;
const starts = existsSync(marker) ? Number(readFileSync(marker, 'utf8')) + 1 : 1;
writeFileSync(marker, String(starts));
process.stderr.write('fake engine start ' + starts + '\\n');
http.createServer(async (req, res) => {
  if (req.url === '/v1/models') { res.end('{"data":[{"id":"local"}]}'); return; }
  for await (const _ of req) {}
  res.writeHead(200, {'Content-Type': 'text/event-stream'});
  res.write('data: ' + JSON.stringify({choices: [{index: 0, delta: {role: 'assistant'}}]}) + '\\n\\n');
  if (starts === 1) return;
  res.write('data: ' + JSON.stringify({choices: [{index: 0, delta: {content: 'wieder da'}, finish_reason: 'stop'}]}) + '\\n\\n');
  res.end('data: [DONE]\\n\\n');
}).listen(port, '127.0.0.1');
`;

test('a stalled engine is restarted and the stalled request fails instead of hanging', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pi-desk-watchdog-'));
  const models = path.join(root, 'models');
  let lm;
  try {
    await mkdir(models);
    await writeFile(path.join(models, 'tiny.gguf'), 'GGUF');
    lm = new LocalModels(path.join(root, 'data'));
    await mkdir(path.join(root, 'data'));
    await lm.init();
    await lm.folder(models);
    const engineDir = path.join(lm.home, 'gguf');
    await mkdir(engineDir, {recursive: true});
    await writeFile(path.join(root, 'fake-engine.mjs'), fakeEngine);
    await writeFile(path.join(engineDir, 'llama-server'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(root, 'fake-engine.mjs')}" "$@"\n`);
    await chmod(path.join(engineDir, 'llama-server'), 0o755);
    await writeFile(path.join(lm.home, 'gguf.ready'), 'test');
    process.env.FAKE_ENGINE_MARKER = path.join(root, 'starts');
    lm.stallLimits = {gguf: 1500};
    const model = (await lm.status()).models.find((m) => m.format === 'gguf');
    lm.job = {label: ''};
    const connection = await lm.start(model.id, new AbortController().signal);
    const call = () => fetch(connection.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + connection.apiKey, 'Content-Type': 'application/json'},
      body: JSON.stringify({model: 'local', messages: [{role: 'user', content: 'Hallo'}], stream: true}),
    }).then((r) => r.text());

    const started = Date.now();
    await assert.rejects(call(), 'die hängende Anfrage muss scheitern, nicht ewig warten');
    assert.ok(Date.now() - started < 10000, 'Stillstand zu spät erkannt');

    const answer = await call();
    assert.match(answer, /wieder da/);
    assert.equal(await readFile(path.join(root, 'starts'), 'utf8'), '2');
    assert.equal(lm.active.state, 'ready');
    assert.equal(lm.restarts, 1);
    assert.match(await readFile(path.join(lm.home, 'engine.log'), 'utf8'), /fake engine start 1[\s\S]*fake engine start 2/);
  } finally {
    delete process.env.FAKE_ENGINE_MARKER;
    await lm?.stop();
    await rm(root, {recursive: true, force: true});
  }
});
