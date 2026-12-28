'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { safeRemove } = require('../server/utils/safe-remove');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { once } = require('node:events');

const python = process.env.ELITESAND_TEST_PYTHON || process.env.ELITESAND_AI_PYTHON || 'python3';
const posix = process.platform !== 'win32' && spawnSync(python, ['--version'], { timeout: 3000 }).status === 0;
const diagnosticWorker = `
import json
import os
import subprocess
import sys

request = json.loads(sys.stdin.readline())
def emit(key, payload):
    print(json.dumps({"id": request["id"], key: payload}), flush=True)
tools = {}
for tool in ("ffmpeg", "ffprobe"):
    p = subprocess.run([tool, "-version"], capture_output=True, text=True, timeout=3)
    tools[tool] = p.stdout.strip()
if request.get("params", {}).get("hold"):
    emit("event", "progress")
    if json.loads(sys.stdin.readline()).get("method") == "cancel":
        emit("error", {"code": "CANCELLED"})
else:
    emit("result", {"tools": tools, "supervisorPid": os.getppid(), "pathMetadataForwarded": "workerPath" in request})
`;

function addPair(dir, label) {
  fs.mkdirSync(dir, { recursive: true });
  for (const tool of ['ffmpeg', 'ffprobe']) {
    fs.writeFileSync(path.join(dir, tool), `#!/bin/sh\nprintf '%s\\n' '${label} ${tool}'\n`, { mode: 0o755 });
  }
}

test('new workers refresh FFmpeg after startup without interrupting the active job', { skip: !posix }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-separation-tool-path-'));
  const savedEnv = Object.fromEntries(['PATH', 'ELITESAND_DATA_DIR', 'ELITESAND_AI_SCRIPT_DIR'].map(key => [key, process.env[key]]));
  const scripts = path.join(root, 'tools');
  const initialTools = path.join(root, 'initial');
  const data = path.join(root, 'data');
  const installTools = path.join(data, 'bin');
  const initialPath = [initialTools, '/usr/bin', '/bin'].join(path.delimiter);
  addPair(initialTools, 'initial');
  fs.mkdirSync(scripts);
  fs.mkdirSync(data);
  const realSupervisor = path.join(__dirname, '..', 'ai', 'supervisor.py');
  fs.copyFileSync(realSupervisor, path.join(scripts, 'supervisor.py'));
  fs.writeFileSync(path.join(scripts, 'worker.py'), diagnosticWorker);
  Object.assign(process.env, { PATH: initialPath, ELITESAND_DATA_DIR: data, ELITESAND_AI_SCRIPT_DIR: scripts });
  let engine;
  t.after(async () => {
    if (engine) await engine.stop();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    safeRemove(root);
  });
  // App paths must be captured only after directing this isolated process to its throwaway profile.
  const { AISeparationSupervisor } = require('../server/services/ai-separation');
  engine = new AISeparationSupervisor(python);

  function run(params = {}) {
    const id = engine.separate(params);
    const done = new Promise((resolve, reject) => {
      const clean = () => {
        clearTimeout(timer);
        engine.emitter.off('result', onResult);
        engine.emitter.off('error', onError);
      };
      const onResult = msg => { if (msg.id === id) { clean(); resolve({ result: msg.result }); } };
      const onError = msg => { if (msg.id === id) { clean(); resolve({ error: msg.error.code }); } };
      const timer = setTimeout(() => { clean(); reject(new Error('worker fixture timed out')); }, 5000);
      engine.emitter.on('result', onResult);
      engine.emitter.on('error', onError);
    });
    return { id, done };
  }
  const boot = await engine.hello();
  const before = await run().done;
  assert.deepEqual(before.result.tools, { ffmpeg: 'initial ffmpeg', ffprobe: 'initial ffprobe' });

  const waitForProgress = once(engine.emitter, 'progress', { signal: AbortSignal.timeout(5000) });
  const active = run({ hold: true });
  assert.equal((await waitForProgress)[0].id, active.id);
  addPair(installTools, 'installed');
  assert.deepEqual(await run().done, { error: 'BUSY' });
  assert.deepEqual(await engine.cancel(active.id), { cancelled: true });
  assert.deepEqual(await active.done, { error: 'CANCELLED' });

  const warm = await run().done;
  assert.equal(warm.result.supervisorPid, boot.pid);
  assert.deepEqual(warm.result.tools, { ffmpeg: 'installed ffmpeg', ffprobe: 'installed ffprobe' });
  assert.equal(warm.result.pathMetadataForwarded, false);
  assert.equal(process.env.PATH, initialPath, 'never change the Node parent environment');

  // Old callers that omit the optional metadata still inherit the supervisor environment.
  const stdin = engine.proc.stdin;
  const write = stdin.write.bind(stdin);
  const oldSender = t.mock.method(stdin, 'write', (line, ...args) => {
    const request = JSON.parse(line);
    delete request.workerPath;
    return write(JSON.stringify(request) + '\n', ...args);
  });
  try {
    const legacy = await run().done;
    assert.deepEqual(legacy.result.tools, { ffmpeg: 'initial ffmpeg', ffprobe: 'initial ffprobe' });
  } finally { oldSender.mock.restore(); }
});
