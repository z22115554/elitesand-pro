'use strict';

/**
 * Japanese G2P provider 的失敗路徑（docs/JAPANESE-XIEYIN-V2-PLAN.md Phase 2/5：
 * 「G2P helper 異常時自動 fallback」的前提是 provider 要能明確回報壞掉，
 * 而不是讓呼叫端無限期卡住）。
 *
 * npm test 維持離線，不假設開發機裝了額外的 Python 套件；installer build
 * 另由 prepare-haqumei-runtime.ps1 下載固定雜湊的 Python／Haqumei，並在建置
 * 階段做真實 import probe。這裡鎖 provider 的失敗與環境變數路徑行為。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { JapaneseG2PProvider } = require('../server/services/japanese-g2p-provider');

test('haqumei 套件未安裝時，start() 明確拋出 ENGINE_UNAVAILABLE，不是無聲卡住', async () => {
  // 開發模式仍可能只有 ai/haqumei_sidecar.py 而沒有系統 haqumei。sidecar
  // 會 import 失敗、送出 {ready:false,...} 後 exit(1)——
  // provider 必須把這個狀態轉成明確的 rejected promise，呼叫端才有辦法照
  // 計畫書 Phase 5 的規矩 fallback 回舊版，而不是永遠等一個不會來的回應。
  const provider = new JapaneseG2PProvider('python');
  await assert.rejects(() => provider.start(), (err) => {
    assert.equal(err.code, 'ENGINE_UNAVAILABLE');
    return true;
  });
});

test('python 執行檔完全不存在（spawn ENOENT）時，start() 立刻失敗，不等滿 10 秒 READY_TIMEOUT', async () => {
  // 2026-09-18 迴歸測試：exit／error 事件處理器過去只 reject 了
  // pendingRequests，沒有連帶 reject 還在等 ready 的那個 promise，導致
  // python 路徑整個錯誤（例如 ELITESAND_G2P_PYTHON 指到一個不存在的檔案）
  // 時，start() 會卡好幾秒才用逾時失敗——而且因為沒有記住這次失敗，下一次
  // g2pBatch() 又會重新卡一次。這裡鎖「立刻失敗」，不是鎖某個絕對秒數，
  // 避免測試本身變成看 timing 臉色。
  const provider = new JapaneseG2PProvider('E:\\this-python-does-not-exist-anywhere.exe');
  const startedAt = Date.now();
  await assert.rejects(() => provider.start());
  const elapsedMs = Date.now() - startedAt;
  assert.ok(elapsedMs < 3000, `start() 花了 ${elapsedMs}ms 才失敗，代表又退回去等 READY_TIMEOUT 了`);
});

test('installer 提供的 ELITESAND_G2P_PYTHON 會優先於系統 python', () => {
  const original = process.env.ELITESAND_G2P_PYTHON;
  process.env.ELITESAND_G2P_PYTHON = 'C:\\Program Files\\Elitesand Pro\\resources\\tools\\g2p\\python.exe';
  try {
    const provider = new JapaneseG2PProvider();
    assert.equal(provider.pythonExecutable, process.env.ELITESAND_G2P_PYTHON);
  } finally {
    if (original === undefined) delete process.env.ELITESAND_G2P_PYTHON;
    else process.env.ELITESAND_G2P_PYTHON = original;
  }
});

test('resolveScriptDir 對指向錯誤目錄的環境變數會安全退回專案內建路徑', () => {
  const { resolveScriptDir } = require('../server/services/japanese-g2p-provider');
  const originalEnv = process.env.ELITESAND_AI_SCRIPT_DIR;
  process.env.ELITESAND_AI_SCRIPT_DIR = require('node:os').tmpdir();
  try {
    const dir = resolveScriptDir();
    assert.ok(require('node:fs').existsSync(require('node:path').join(dir, 'haqumei_sidecar.py')));
  } finally {
    if (originalEnv === undefined) delete process.env.ELITESAND_AI_SCRIPT_DIR;
    else process.env.ELITESAND_AI_SCRIPT_DIR = originalEnv;
  }
});

test('g2pBatch 對空輸入直接回傳空陣列，不啟動 sidecar', async () => {
  const provider = new JapaneseG2PProvider('python-should-never-be-spawned');
  const result = await provider.g2pBatch([]);
  assert.deepEqual(result, []);
  assert.equal(provider.isRunning(), false);
});

test('isRunning() 在從未啟動時回傳 false', () => {
  const provider = new JapaneseG2PProvider();
  assert.equal(provider.isRunning(), false);
});

function delayedProvider(t) {
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const spawn = t.mock.method(require('node:child_process'), 'spawn', () => Object.assign(new EventEmitter(), {
    exitCode: null, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
  }));
  const file = require.resolve('../server/services/japanese-g2p-provider');
  const original = require.cache[file];
  delete require.cache[file];
  try {
    return new (require(file).JapaneseG2PProvider)();
  } finally {
    require.cache[file] = original;
    spawn.mock.restore();
  }
}

test('啟動逾時後真正到達的 ready 只恢復新歌，不補送舊歌', async (t) => {
  const provider = delayedProvider(t);
  let expire;
  const timer = t.mock.method(global, 'setTimeout', fn => { expire = fn; });
  const first = provider.g2pBatch(['先']);
  timer.mock.restore();
  const child = provider.proc;
  expire();
  await assert.rejects(first, { code: 'ENGINE_TIMEOUT' });
  await assert.rejects(provider.g2pBatch(['途中']), { code: 'ENGINE_TIMEOUT' });
  assert.equal(child.stdin.read(), null);
  child.stdout.write('{"ready":true,"version":"probe"}\n');
  assert.equal((await provider.start()).version, 'probe');
  assert.equal(provider.proc, child);
  const next = provider.g2pBatch(['後']);
  await new Promise(resolve => setImmediate(resolve));
  const sent = JSON.parse(child.stdin.read().toString());
  assert.deepEqual(sent.texts, ['後']);
  child.stdout.write(JSON.stringify({ id: sent.id, results: ['later'] }) + '\n');
  assert.deepEqual(await next, ['later']);
  assert.equal(child.stdin.read(), null);
  child.emit('exit', 0);
});

test('停止後的舊 ready、exit 不能把新程序變成就緒或中止新啟動', async (t) => {
  const provider = delayedProvider(t);
  const first = provider.start().then(() => 'ready', err => err.code);
  const old = provider.proc;
  const stopped = provider.stop();
  const next = provider.start();
  const current = provider.proc;
  old.stdout.write('{"ready":true,"version":"old"}\n');
  old.emit('exit', 0);
  current.stdout.write('{"ready":true,"version":"current"}\n');
  assert.equal((await next).version, 'current');
  assert.equal(provider.proc, current);
  await stopped;
  assert.equal(await first, 'ENGINE_CRASHED');
  current.emit('exit', 0);
});

test('已就緒的舊程序在送出前被停止，舊歌不得寫到新程序', async (t) => {
  const provider = delayedProvider(t);
  const ready = provider.start();
  const old = provider.proc;
  old.stdout.write('{"ready":true}\n');
  await ready;
  const pending = provider.g2pBatch(['old']).then(() => 'answered', err => err.code);
  const stopped = provider.stop();
  const next = provider.start();
  const current = provider.proc;
  const seen = [];
  current.stdin.on('data', chunk => {
    const { id, texts } = JSON.parse(chunk.toString());
    seen.push(...texts);
    current.stdout.write(JSON.stringify({ id, results: texts }) + '\n');
  });
  current.stdout.write('{"ready":true}\n');
  await next;
  const result = await provider.g2pBatch(['current']);
  old.emit('exit', 0);
  await stopped;
  current.emit('exit', 0);
  assert.equal(await pending, 'ENGINE_CRASHED');
  assert.deepEqual(result, ['current']);
  assert.deepEqual(seen, ['current']);
});
