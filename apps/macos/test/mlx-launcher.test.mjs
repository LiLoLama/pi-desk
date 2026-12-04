// Regression: Qwen 3.8 gab einem Werkzeugaufruf kaputtes JSON mit (eine `}` zu viel). Der qwen3_coder-Parser von
// mlx-lm warf daraufhin einen SyntaxError, die Antwort brach mitten im Stream ab und OMP meldete
// „stream closed before a finish_reason“ (04.12.2026). Das Startskript von Pi Desk muss den Aufruf erhalten und den
// unlesbaren Parameter als Text durchreichen. Läuft gegen die echte mlx-lm-Installation; ohne sie übersprungen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {mlxLauncherSource} from '../local-models.mjs';

const python = path.join(os.homedir(), 'Library/Application Support/Pi Desk/local-models/mlx/bin/python');

const probe = `
import json, sys
import mlx_lm.server as server
from mlx_lm.tool_parsers import qwen3_coder
server.main = lambda: None
launcher = sys.stdin.read()
broken = '<function=todo>\\n<parameter=phases>\\n[{"phase": "Setup", "items": ["a"]}, {"phase": "Suche"}]}]\\n</parameter>\\n<parameter=count>\\n3\\n</parameter>\\n</function>'
tools = [{"type": "function", "function": {"name": "todo", "parameters": {"type": "object", "properties": {"phases": {"type": "array"}, "count": {"type": "integer"}}}}}]
try:
    qwen3_coder.parse_tool_call(broken, tools)
    before = "ok"
except SyntaxError:
    before = "SyntaxError"
exec(compile(launcher, "pi-desk-mlx-server.py", "exec"), {"__name__": "launcher"})
def exploding(text, tools_):
    raise SyntaxError("kaputt")
formatter = server.ToolCallFormatter(exploding, tools)
print(json.dumps({"before": before, "after": qwen3_coder.parse_tool_call(broken, tools), "other": formatter(["x"])}))
`;

test('mlx launcher keeps tool calls with unreadable arguments instead of crashing the stream', {skip: !existsSync(python) && 'mlx-lm nicht installiert'}, async () => {
  const out = await new Promise((resolve, reject) => {
    const child = execFile(python, ['-I', '-c', probe], {timeout: 60000}, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
    child.stdin.end(mlxLauncherSource);
  });
  const result = JSON.parse(out.trim().split('\n').at(-1));
  assert.equal(result.before, 'SyntaxError', 'ohne Startskript muss der Parser am kaputten JSON scheitern');
  assert.equal(result.after.name, 'todo');
  assert.equal(result.after.arguments.count, 3);
  assert.equal(typeof result.after.arguments.phases, 'string', 'kaputter Parameter kommt als Text durch');
  assert.match(result.after.arguments.phases, /"phase": "Suche"/);
  assert.deepEqual(result.other, [], 'andere Parserfehler werden wie ValueError behandelt statt den Stream zu beenden');
});
