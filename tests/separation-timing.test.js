'use strict';
// 人聲分離各階段計時：Node 這邊把 worker 回報的秒數排成一行日誌；Python 那邊的計時包裝不能影響原本的呼叫。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { formatSeparationTiming } = require('../server/services/separation-timing');

test('每個階段各列一項，沒被算到的時間歸在「其他」，總計含開始前的等待', () => {
  const line = formatSeparationTiming({
    timing: { importS: 9.81, initS: 2.1, loadModelS: 6.02, readAudioS: 3.1, inferenceS: 21.4, writeS: 9.9, separateS: 34.6, totalS: 53 },
    queuedMs: 1200, attemptMs: 54000,
  });
  assert.equal(line, '總計 55.2s｜開始前等待 1.2s｜載入程式 9.8s｜準備引擎 2.1s｜載入模型 6.0s｜讀音檔 3.1s｜推論 21.4s｜寫出檔案 9.9s｜其他 1.7s');
});

test('worker 沒回報分段（舊版或假工作）時只列等待與這一次嘗試；什麼都沒有就不寫', () => {
  assert.equal(formatSeparationTiming({ timing: null, queuedMs: 500, attemptMs: 3000 }), '總計 3.5s｜開始前等待 0.5s｜這一次嘗試 3.0s');
  assert.equal(formatSeparationTiming({}), '');
  assert.equal(formatSeparationTiming(), '');
});

test('亂七八糟的數值不會進日誌，也不會丟例外', () => {
  const line = formatSeparationTiming({ timing: { importS: 'abc', initS: -1, loadModelS: null, inferenceS: 20 }, queuedMs: NaN, attemptMs: 25000 });
  assert.equal(line, '總計 25.0s｜推論 20.0s｜其他 5.0s');
});

test('分離協調器把計時寫成一行本機日誌，而且不放進匿名統計', () => {
  const jobs = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'ai-separation-jobs.js'), 'utf8');
  assert.match(jobs, /timing: result\.timing/);
  assert.match(jobs, /log\.info\(`分離耗時 track=/);
  const telemetry = fs.readFileSync(path.join(__dirname, '..', 'server', 'services', 'telemetry-fields.js'), 'utf8');
  assert.doesNotMatch(telemetry, /importS|loadModelS|inferenceS/);
});

test('Python 計時包裝：累加秒數、回傳值與例外照舊、物件沒有那個方法就略過', (t) => {
  const python = ['python3', 'python'].find((cmd) => spawnSync(cmd, ['--version']).status === 0);
  if (!python) { t.skip('這台機器沒有 Python'); return; }
  const script = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("worker_under_test", sys.argv[1])
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)  # stdin 是空的，不會跑任何工作
class Model:
    def demix(self, mix):
        return {"vocals": mix * 2}
    def boom(self):
        raise ValueError("x")
timings = {}
m = Model()
wrapped = worker._time_calls(m, "demix", timings, "inferenceS")
missing = worker._time_calls(m, "nope", timings, "writeS")
worker._time_calls(m, "boom", timings, "boomS")
out = m.demix(3); m.demix(4)
raised = False
try:
    m.boom()
except ValueError:
    raised = True
print(json.dumps({"wrapped": wrapped, "missing": missing, "out": out, "raised": raised, "keys": sorted(timings), "ok": timings["inferenceS"] >= 0}))
`;
  const result = spawnSync(python, ['-c', script, path.join(__dirname, '..', 'ai', 'worker.py')], { input: '', encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout.trim().split('\n').pop()), {
    wrapped: true, missing: false, out: { vocals: 6 }, raised: true, keys: ['boomS', 'inferenceS'], ok: true,
  });
});
