'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = fs.promises;
const os = require('node:os');
const path = require('node:path');
const m = require('../electron/ai-storage-maintenance');
const { runQueuedAiStorageOperation } = require('../electron/ai-storage-startup');
const { readLiveSafetyHint, RECORD_NAME } = require('../electron/live-safety-record');
const { createCatalog, TEXT, ERRORS, LOCALES } = require('../electron/ai-storage-i18n');
const { buildProgressHtml } = require('../electron/ai-storage-progress');

async function fixture(t, { clean = true } = {}) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'elitesand-ai-startup-'));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'data');
  await fsp.mkdir(path.join(data, 'align-runtime'), { recursive: true });
  await fsp.writeFile(path.join(data, 'align-runtime', 'a.bin'), 'align');
  if (clean) await fsp.writeFile(path.join(data, '.session-marker'), '{"clean":true}');
  const prompts = [];
  const progress = [];
  let answer = 0;
  const run = (extra = {}) => runQueuedAiStorageOperation({
    dataDir: data, activeDirectory: data, installRoot: path.join(root, 'install'), locale: 'zh-TW',
    dialog: { showMessageBox: async (options) => { prompts.push(options); return { response: answer }; } },
    openProgress: () => ({ update: p => progress.push(p), close() { progress.push('closed'); } }),
    ...extra,
  });
  return { data, run, prompts, progress, setAnswer: v => { answer = v; } };
}

test('nothing queued: no question, no progress window', async t => {
  const f = await fixture(t);
  assert.deepEqual(await f.run(), { ran: false, reason: 'none' });
  assert.equal(f.prompts.length, 0);
});

test('queued but the previous shutdown was not clean: nothing runs, nothing is asked, it stays queued', async t => {
  const f = await fixture(t, { clean: false });
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  assert.equal((await f.run()).reason, 'unclean');
  assert.equal(f.prompts.length, 0);
  assert.equal(m.pending(f.data).action, 'remove');
});

test('the question defaults to "later"; choosing it keeps the operation queued', async t => {
  const f = await fixture(t);
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  const outcome = await f.run();
  assert.equal(outcome.reason, 'later');
  const q = f.prompts[0];
  assert.equal(q.defaultId, 0);
  assert.equal(q.cancelId, 0);
  assert.deepEqual(q.buttons, ['稍後再說', '現在移除']);
  assert.ok(!q.detail.includes('上次關閉聲嶼時可能還在直播'));
  assert.equal(m.pending(f.data).action, 'remove');
  assert.ok(fs.existsSync(path.join(f.data, 'align-runtime', 'a.bin')));
});

test('confirming runs it with a progress window that closes afterwards', async t => {
  const f = await fixture(t);
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  f.setAnswer(1);
  const outcome = await f.run();
  assert.equal(outcome.ran, true);
  assert.equal(outcome.result.ok, true);
  assert.equal(fs.existsSync(path.join(f.data, 'align-runtime')), false);
  assert.equal(f.progress.at(-1), 'closed');
  assert.ok(f.progress.some(p => p.step === 'delete'));
});

test('restart-now token: runs without asking; expired, reused, wrong nonce or unclean shutdown ask or wait', async t => {
  const nonce = 'c'.repeat(64);
  const now = 5_000_000;
  {
    const f = await fixture(t);
    m.queue(f.data, f.data, { action: 'remove', group: 'align' }, { restartNonce: nonce });
    m.armRestart(f.data, nonce, now);
    const outcome = await f.run({ now: () => now + 3000 });
    assert.equal(outcome.ran, true);
    assert.equal(outcome.asked, false);
    assert.equal(f.prompts.length, 0, 'the user just answered in the panel');
  }
  for (const [label, arm, at] of [['expired', nonce, now + m.RESTART_WINDOW_MS + 1], ['wrong nonce', 'd'.repeat(64), now + 1000]]) {
    const f = await fixture(t);
    m.queue(f.data, f.data, { action: 'remove', group: 'align' }, { restartNonce: nonce });
    m.armRestart(f.data, arm, now);
    const outcome = await f.run({ now: () => at });
    assert.equal(outcome.reason, 'later', label);
    assert.equal(f.prompts.length, 1, label);
    assert.equal(m.pending(f.data).action, 'remove', label);
  }
  {
    // Reused: the first start answered "later" through the fallback question;
    // the token is already gone, so a later start asks again.
    const f = await fixture(t);
    m.queue(f.data, f.data, { action: 'remove', group: 'align' }, { restartNonce: nonce });
    m.armRestart(f.data, 'd'.repeat(64), now);
    await f.run({ now: () => now });
    await f.run({ now: () => now + 1000 });
    assert.equal(f.prompts.length, 2);
  }
  {
    const f = await fixture(t, { clean: false });
    m.queue(f.data, f.data, { action: 'remove', group: 'align' }, { restartNonce: nonce });
    m.armRestart(f.data, nonce, now);
    assert.equal((await f.run({ now: () => now + 1000 })).reason, 'unclean');
    assert.equal(fs.existsSync(path.join(f.data, 'ai-storage-restart.json')), false, 'consumed even when not used');
    await fsp.writeFile(path.join(f.data, '.session-marker'), '{"clean":true}');
    assert.equal((await f.run({ now: () => now + 2000 })).reason, 'later', 'a later launch asks instead of running');
  }
});

test('a failed operation on the restart path leaves nothing half-switched and shows a translated failure', async t => {
  const f = await fixture(t);
  const parent = path.join(path.dirname(f.data), 'dest');
  await fsp.mkdir(parent);
  const nonce = 'e'.repeat(64);
  m.queue(f.data, f.data, { action: 'move', parent }, { restartNonce: nonce });
  m.armRestart(f.data, nonce, 1000);
  const outcome = await f.run({
    now: () => 2000,
    maintenance: { ...m, executePending: (d, a, i, o) => m.executePending(d, a, i, { ...o, disk: () => ({ known: true, low: true }) }) },
  });
  assert.equal(outcome.result.ok, false);
  assert.equal(outcome.result.code, 'DISK_FULL');
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage.json')), false, 'location unchanged');
  assert.ok(fs.existsSync(path.join(f.data, 'align-runtime', 'a.bin')));
  assert.equal(f.prompts.length, 1);
  assert.equal(f.prompts[0].message, '搬移沒有完成');
  assert.ok(f.prompts[0].detail.includes(ERRORS.DISK_FULL[0]));
  assert.ok(!/ENOSPC|Error:/.test(f.prompts[0].detail));
  assert.equal(m.status(f.data, f.data).result.code, 'DISK_FULL', 'the settings card shows the result');
});

test('live-safety record: never blocks, only the stronger wording when it says live', async t => {
  const f = await fixture(t);
  const file = path.join(f.data, RECORD_NAME);
  assert.deepEqual(readLiveSafetyHint(f.data), { level: 'normal', record: 'none' });
  await fsp.writeFile(file, JSON.stringify({ version: 1, manual: false, held: true }));
  assert.deepEqual(readLiveSafetyHint(f.data), { level: 'live', record: 'locked' });
  await fsp.writeFile(file, JSON.stringify({ version: 1, manual: true, held: true }));
  assert.equal(readLiveSafetyHint(f.data).level, 'live');
  await fsp.writeFile(file, JSON.stringify({ version: 1, manual: false, held: false }));
  assert.deepEqual(readLiveSafetyHint(f.data), { level: 'normal', record: 'unlocked' });
  for (const corrupt of ['{', '', 'null', JSON.stringify({ version: 2, manual: false, held: true }), JSON.stringify({ version: 1, held: 'yes', manual: false })]) {
    await fsp.writeFile(file, corrupt);
    assert.deepEqual(readLiveSafetyHint(f.data), { level: 'normal', record: 'unreadable' }, corrupt);
  }
  // Wording chosen in the startup question.
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  await fsp.writeFile(file, JSON.stringify({ version: 1, manual: false, held: true }));
  await f.run();
  assert.ok(f.prompts[0].detail.startsWith('上次關閉聲嶼時可能還在直播。請先確認已經下播，再開始移除。'));
  assert.equal(f.prompts[0].defaultId, 0);
  await fsp.writeFile(file, '{');
  await f.run();
  assert.ok(f.prompts[1].detail.startsWith('移除需要幾分鐘'));
  assert.equal(m.pending(f.data).action, 'remove', 'never refused, only asked');
});

test('the lock reader agrees with the real record format: version 1, manual, held', () => {
  // Field names and file name of server/services/live-safety-lock.js
  // (integration branch); this branch must not import that module.
  const source = fs.readFileSync(path.join(__dirname, '..', 'electron', 'live-safety-record.js'), 'utf8');
  assert.equal(RECORD_NAME, 'live-safety-lock.json');
  assert.ok(!source.includes("require('../server/services/live-safety-lock')"));
  const lockModule = path.join(__dirname, '..', 'server', 'services', 'live-safety-lock.js');
  if (fs.existsSync(lockModule)) {
    const lock = fs.readFileSync(lockModule, 'utf8');
    assert.ok(lock.includes(`RECORD_NAME = '${RECORD_NAME}'`) && lock.includes('RECORD_VERSION = 1') && /manual: nextManual/.test(lock) && /held: nextManual/.test(lock));
  }
});

test('startup texts: five languages, the approved zh-TW wording, no product names', () => {
  const c = createCatalog('zh-TW');
  const q = c.question({ action: 'move', parent: 'D:\\AI' });
  assert.equal(q.title, '搬移 AI 元件');
  assert.equal(q.message, '要現在開始搬移 AI 元件嗎？');
  assert.deepEqual(q.buttons, ['稍後再說', '現在搬移']);
  assert.ok(q.detail.startsWith('搬移需要幾分鐘，過程中會大量讀寫硬碟，可能讓直播或錄影卡頓。如果正在直播，請等下播後再進行。'));
  assert.ok(q.detail.endsWith('選「稍後再說」會保留這項排定，下次開啟時再問你。'));
  assert.ok(c.question({ action: 'move' }, { live: true }).detail.startsWith('上次關閉聲嶼時可能還在直播。請先確認已經下播，再開始搬移。'));
  for (const [key, values] of [...Object.entries(TEXT), ...Object.entries(ERRORS)]) {
    assert.equal(values.length, LOCALES.length, key);
    for (const value of values) {
      assert.ok(value && !/OBS|Streamlabs|XSplit|Twitch Studio|\p{Extended_Pictographic}/u.test(value), `${key}: ${value}`);
      assert.ok(!/ACL|NTFS|junction|SHA-256|AppData/i.test(value), `${key}: ${value}`);
    }
  }
  assert.equal(createCatalog('ja-JP').t('later'), '後で');
  assert.equal(createCatalog('zh-Hans-CN').t('later'), '稍后再说');
  assert.equal(createCatalog('fr').t('later'), 'Later');
  assert.equal(createCatalog('en').question({ action: 'remove', group: 'section' }).message, 'Remove the "Song section analysis" components now?');
});

test('progress window: escaped, self-contained, named steps and components', () => {
  const html = buildProgressHtml(createCatalog('zh-TW'), { action: 'move' });
  assert.ok(html.includes('正在搬移 AI 元件'));
  assert.ok(html.includes('複製到新位置') && html.includes('AI 伴奏製作'));
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(!/<script src|<link /.test(html));
  const source = fs.readFileSync(path.join(__dirname, '..', 'electron', 'ai-storage-progress.js'), 'utf8');
  assert.ok(source.includes('closable: false') && source.includes("on?.('close'") && source.includes('event.preventDefault()'));
});

test('shell: AI storage is decided once per start, before the server, and maintenance never runs in the crash-restart path', () => {
  const shell = fs.readFileSync(path.join(__dirname, '..', 'electron', 'shell.js'), 'utf8');
  const start = shell.slice(shell.indexOf('async function startServerOrReuseExisting()'), shell.indexOf('async function shutdownOwnedServer()'));
  const resolveAt = start.indexOf('resolveAiStorageForStart()');
  const runAt = start.indexOf('runQueuedAiStorageOperation(');
  const forkAt = start.indexOf('startServer();');
  assert.ok(start.indexOf('ownsServer = true') < resolveAt && resolveAt < runAt && runAt < forkAt, 'own server -> resolve -> queued op -> fork');
  assert.ok(start.indexOf("if (active.mode !== 'unsafe-configured')") < runAt);
  assert.ok(start.includes('resolveAiStorageForStart({ force: true })'), 'location re-read after a completed move');
  const crash = shell.slice(shell.indexOf('async function handleUnexpectedServerExit'), shell.indexOf('function startServer()'));
  assert.ok(crash.length > 0 && !crash.includes('runQueuedAiStorageOperation') && !crash.includes('resolveAiStorage'));
  const env = shell.slice(shell.indexOf('function runtimeEnvironment()'), shell.indexOf('function needsPortableDataMigrationNotice()'));
  assert.ok(env.includes('currentAiStorage(') && !env.includes('resolveAiStorage('), 'each fork reuses the cached decision');
  assert.ok(!/execFileSync|spawnSync/.test(fs.readFileSync(path.join(__dirname, '..', 'electron', 'ai-storage-acl.js'), 'utf8')), 'no synchronous PowerShell');
});

// ── Stalled operations: "停止並保留原本的位置" ─────────────────────────────
const { openProgressWindow, STALL_MS, STOP_TITLE } = require('../electron/ai-storage-progress');
function fakeWindowClass(log) {
  const { EventEmitter } = require('node:events');
  return class extends EventEmitter {
    constructor(opts) { super(); this.opts = opts; this.webContents = { on() {}, setWindowOpenHandler() {}, executeJavaScript: async (js) => { log.push(js); } }; }
    removeMenu() {} loadURL() {} show() {} isDestroyed() { return false; } destroy() { log.push('destroyed'); }
  };
}

test('progress window: stop appears only after a long stall, never during delete, and only then is honoured', () => {
  const log = [];
  let clock = 0;
  let tick = null;
  let stops = 0;
  const w = openProgressWindow({ BrowserWindow: fakeWindowClass(log), catalog: createCatalog('zh-TW'), operation: { action: 'move' },
    onStop: () => { stops++; }, now: () => clock, setIntervalImpl: (fn) => { tick = fn; return 1; }, clearIntervalImpl: () => {} });
  w.update({ step: 'copy', percent: 10 });
  w._title(STOP_TITLE);
  assert.equal(stops, 0, 'not offered yet, so not honoured');
  clock += STALL_MS - 1000; tick();
  assert.equal(w._state().stopShown, false);
  clock += 2000; tick();
  assert.equal(w._state().stopShown, true);
  assert.ok(log.some(js => js.includes('__showStop(true)')));
  w.update({ step: 'copy', percent: 11 });
  assert.equal(w._state().stopShown, false, 'progress again hides it');
  w.step('delete');
  clock += STALL_MS * 3; tick();
  assert.equal(w._state().stopShown, false, 'never offered while deleting');
  w._title(STOP_TITLE);
  assert.equal(stops, 0);
  w.step('verify');
  clock += STALL_MS + 1; tick();
  w._title(STOP_TITLE);
  w._title(STOP_TITLE);
  assert.equal(stops, 1, 'once');
  // Still not closable by the user.
  w.close();
  assert.ok(log.includes('destroyed'));
});

test('stop during copy or check: original location stays in use, the partial copy becomes a leftover', async t => {
  const f = await fixture(t);
  await fsp.mkdir(path.join(f.data, 'ai-runtime'), { recursive: true });
  await fsp.writeFile(path.join(f.data, 'ai-runtime', 'r.bin'), 'runtime');
  const parent = path.join(path.dirname(f.data), 'dest');
  await fsp.mkdir(parent);
  m.queue(f.data, f.data, { action: 'move', parent });
  const controller = new AbortController();
  const result = await m.executePending(f.data, f.data, path.join(path.dirname(f.data), 'install'), {
    secure: async () => ({ state: 'ok' }), disk: () => ({ known: true, low: false }), signal: controller.signal,
    onProgress: (p) => { if (p.step === 'verify') controller.abort(); },
  });
  assert.deepEqual([result.ok, result.code], [false, 'STOPPED']);
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage.json')), false, 'location unchanged');
  const left = m.detectLeftovers(f.data, f.data);
  assert.equal(left.length, 1);
  assert.equal(left[0].kind, 'partial');
});

test('stop while the drive hangs: resolves at once without waiting for the hung call', async t => {
  const f = await fixture(t);
  const parent = path.join(path.dirname(f.data), 'dest');
  await fsp.mkdir(parent);
  m.queue(f.data, f.data, { action: 'move', parent });
  const controller = new AbortController();
  const pending = m.executePending(f.data, f.data, '/nowhere', {
    secure: (dir, o = {}) => (o.create ? new Promise(() => {}) : Promise.resolve({ state: 'ok' })), disk: () => ({ known: true, low: false }), signal: controller.signal,
  });
  setTimeout(() => controller.abort(), 20);
  const result = await pending;
  assert.equal(result.code, 'STOPPED');
  assert.equal(fs.existsSync(path.join(f.data, 'ai-storage.json')), false);
});

test('a stop request during a delete step is ignored: the deletion finishes', async t => {
  const f = await fixture(t);
  m.queue(f.data, f.data, { action: 'remove', group: 'align' });
  const controller = new AbortController();
  const result = await m.executePending(f.data, f.data, '/nowhere', {
    secure: async () => ({ state: 'ok' }), signal: controller.signal, onProgress: (p) => { if (p.step === 'delete') controller.abort(); },
  });
  assert.equal(result.ok, true);
  assert.equal(fs.existsSync(path.join(f.data, 'align-runtime')), false);
});

test('startup wires the stop button to a safe stop and shows the translated result', async t => {
  const f = await fixture(t);
  const parent = path.join(path.dirname(f.data), 'dest');
  await fsp.mkdir(parent);
  m.queue(f.data, f.data, { action: 'move', parent });
  f.setAnswer(1);
  let stopFn = null;
  const outcome = await f.run({
    openProgress: ({ onStop }) => { stopFn = onStop; return { update() {}, step() {}, close() {} }; },
    maintenance: { ...m, executePending: (d, a, i, o) => { setTimeout(() => stopFn(), 10); return m.executePending(d, a, i, { ...o, secure: (dir, x = {}) => (x.create ? new Promise(() => {}) : Promise.resolve({ state: 'ok' })), disk: () => ({ known: true, low: false }) }); } },
  });
  assert.equal(outcome.result.code, 'STOPPED');
  assert.ok(f.prompts.at(-1).detail.startsWith('已停止，AI 元件仍使用原本的位置。'));
});

test('progress page has the stop control hidden by default and signals through the title only', () => {
  const html = buildProgressHtml(createCatalog('en'), { action: 'move' });
  assert.ok(html.includes('Stop and keep the current location'));
  assert.ok(html.includes(`document.title = '${STOP_TITLE}'`));
  assert.ok(/\.stall\{display:none/.test(html));
});

test('shell: a queued AI storage operation at start does not end the app when its progress window closes', () => {
  const shell = fs.readFileSync(path.join(__dirname, '..', 'electron', 'shell.js'), 'utf8');
  // Without a listener Electron quits when the last window closes; the
  // progress window is the only window until the panel exists.
  const listener = shell.slice(shell.indexOf("app.on('window-all-closed'"), shell.indexOf("app.on('before-quit'"));
  assert.ok(listener.includes('if (holdOpenForStartupWindows) return;') && listener.includes('app.quit()'), 'default (quit) kept outside the hold');
  const start = shell.slice(shell.indexOf('async function startServerOrReuseExisting()'), shell.indexOf('async function shutdownOwnedServer()'));
  const holdAt = start.indexOf('holdOpenForStartupWindows = true');
  assert.ok(holdAt > 0 && holdAt < start.indexOf('runQueuedAiStorageOperation('), 'held before the operation opens its window');
  const ready = shell.slice(shell.indexOf('await createWindow();'));
  assert.ok(ready.indexOf('holdOpenForStartupWindows = false') > 0 && ready.indexOf('holdOpenForStartupWindows = false') < ready.indexOf('return { started: true'), 'released once the panel window exists');
  assert.ok(shell.indexOf("app.on('window-all-closed'") < shell.indexOf('await createWindow();'), 'listener registered before the start sequence');
});
