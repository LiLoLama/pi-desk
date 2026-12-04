// Regression: Lokale Reasoning-Modelle (Qwen 3.8 27B) denken vor einem Werkzeugaufruf oft länger als 2048 Token.
// Mit dem früheren festen Limit endete der Turn als `length` ohne Text und ohne Werkzeugaufruf. OMP wertete das als
// Kontextüberlauf, kompaktierte und ersetzte die Werkzeugergebnisse durch `[shaken … recover: artifact://…]`;
// der Chat kam nicht mehr voran. Der Test fährt die echte OMP-Runtime gegen ein lokales Fixture, das ~3000 Token
// Gedanken streamt, und nutzt Modelleintrag (SettingsStore) und Gateway-Normalisierung (gatewayRequest) der App.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp, mkdir, writeFile, readFile, readdir, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Rpc} from '../rpc.mjs';
import {SettingsStore} from '../settings.mjs';
import {gatewayRequest, outputTokenLimit} from '../local-models.mjs';

test('a long thinking turn reaches its tool call instead of ending as length and shaking tool results', async () => {
  const CONTEXT = 32768, THINK = 3000;
  const root = await mkdtemp(path.join(os.tmpdir(), 'pi-desk-length-'));
  const project = path.join(root, 'project');
  await mkdir(project);
  await writeFile(path.join(project, 'liste.txt'), 'Song A\nSong B\nSong C\n'.repeat(40));
  await writeFile(path.join(project, 'status.txt'), 'alle geladen');
  const requests = [];
  const provider = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const input = gatewayRequest(JSON.parse(body), {format: 'gguf', path: '/model.gguf'}, outputTokenLimit(CONTEXT));
    const done = (input.messages || []).filter((m) => m.role === 'tool').length;
    requests.push({maxTokens: input.max_tokens, done});
    res.writeHead(200, {'Content-Type': 'text/event-stream'});
    const send = (delta, finish = null, usage) => res.write('data: ' + JSON.stringify({id: 'l', object: 'chat.completion.chunk', created: 1, model: 'local', choices: [{index: 0, delta, finish_reason: finish}], ...(usage ? {usage} : {})}) + '\n\n');
    const plan = !input.tools?.length ? {think: 0, text: 'Zusammenfassung'}
      : done === 0 ? {think: 300, path: 'liste.txt'}
      : done === 1 ? {think: THINK, path: 'status.txt'}
      : {think: 100, text: 'Fertig: alle Songs geladen.'};
    let out = 0;
    for (; out < plan.think; out++) {
      if (out >= input.max_tokens) {
        send({}, 'length');
        send({}, null, {prompt_tokens: 20000, completion_tokens: out, total_tokens: 20000 + out});
        return res.end('data: [DONE]\n\n');
      }
      send({reasoning_content: ' ' + Math.random().toString(36).slice(2, 7)});
    }
    if (plan.path) {
      send({tool_calls: [{index: 0, id: 'call_' + done, type: 'function', function: {name: 'read', arguments: JSON.stringify({path: plan.path})}}]});
      send({}, 'tool_calls');
    } else {
      send({content: plan.text});
      send({}, 'stop');
    }
    send({}, null, {prompt_tokens: 20000, completion_tokens: out + 10, total_tokens: 20010 + out});
    res.end('data: [DONE]\n\n');
  });
  await new Promise((r) => provider.listen(0, '127.0.0.1', r));
  let rpc;
  try {
    const store = new SettingsStore(root);
    await store.recover();
    await store.managedLocal({name: 'Qwen Fixture', kind: 'openai', baseUrl: `http://127.0.0.1:${provider.address().port}/v1`, models: ['local'], apiKey: 'local-fixture-not-a-secret', contextWindow: CONTEXT});
    const binary = fileURLToPath(new URL('../runtime/omp', import.meta.url));
    const args = ['--mode', 'rpc-ui', `--cwd=${project}`, '--model=pi-desk-local/local', '--thinking=off', '--tools=read',
      '--no-extensions', '--no-skills', '--no-rules', '--no-lsp', '--no-title', '--approval-mode=yolo', `--session-dir=${path.join(root, 'sessions')}`];
    rpc = await new Rpc(binary, args, {...process.env, PI_CODING_AGENT_DIR: path.join(root, 'agent')}).start();
    await rpc.request('set_auto_compaction', {enabled: true});
    rpc.request('prompt', {message: 'Lies liste.txt und prüfe dann status.txt.'}, 90000).catch(() => {});
    await new Promise((r) => setTimeout(r, 1000));
    const deadline = Date.now() + 60000;
    for (;;) {
      const s = await rpc.request('get_state');
      if (s.isSettled && !s.isStreaming && !s.isCompacting) break;
      assert.ok(Date.now() < deadline, 'OMP wurde nicht fertig');
      await new Promise((r) => setTimeout(r, 300));
    }
    const dir = path.join(root, 'sessions');
    const file = (await readdir(dir, {recursive: true})).find((f) => f.endsWith('.jsonl'));
    const entries = (await readFile(path.join(dir, file), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
    const messages = entries.filter((e) => e.type === 'message').map((e) => e.message);
    assert.ok(requests.every((r) => r.maxTokens === outputTokenLimit(CONTEXT)), JSON.stringify(requests));
    assert.equal(messages.filter((m) => m.role === 'assistant' && m.stopReason === 'length').length, 0);
    assert.ok(!JSON.stringify(messages).includes('[shaken'), 'Werkzeugergebnisse wurden geshaked');
    assert.equal(entries.filter((e) => e.type === 'compaction').length, 0);
    const last = messages.at(-1);
    assert.equal(last.role, 'assistant');
    assert.ok(last.content.some((p) => p.type === 'text' && p.text.includes('Fertig')));
  } finally {
    await rpc?.close();
    provider.close();
    await rm(root, {recursive: true, force: true});
  }
});
