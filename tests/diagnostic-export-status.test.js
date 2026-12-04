'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const AdmZip = require('adm-zip');

const code = fs.readFileSync(path.join(__dirname, '../public/js/app-diagnostics.js'), 'utf8');
const i18n = fs.readFileSync(path.join(__dirname, '../public/js/i18n.js'), 'utf8');
const zip = new AdmZip();
zip.addFile('README.txt', Buffer.from('Synthetic fixture only.'));
const body = zip.toBuffer();

const response = ({ content = body, ok = true, status = 200, size, encoded, failBody = false } = {}) => ({
  ok, status,
  headers: new Headers({ 'content-disposition': 'attachment; filename="diagnostic-fixture.zip"',
    ...(size == null ? {} : { 'content-length': String(size) }),
    ...(encoded ? { 'content-encoding': encoded } : {}) }),
  blob: async () => { if (failBody) throw Error('raw read failure'); return new Blob([content]); },
  json: async () => ({ error: 'raw private error' }),
});

function fixture(fetchResult, { clickFails = false, pin = true } = {}) {
  let click;
  const toasts = [], logs = [], results = [], revoked = [], urls = [], tasks = [];
  const button = { textContent: 'Original', disabled: false, addEventListener(_, fn) { click = fn; } };
  const AppShared = { dom: { diagnosticExportBtn: button }, showToast: (...args) => toasts.push(args) };
  const fetch = async (...args) => { results.push(args); return fetchResult(); };
  vm.runInNewContext(code, {
    AppShared, window: { AppShared, I18n: { t: k => k }, addEventListener() {} },
    PinAuth: pin ? { fetchWithPin: fetch } : undefined, fetch,
    console: { warn: (...args) => logs.push(args.join(' ')) },
    URL: { createObjectURL(b) { urls.push(b); return 'blob:fixture'; }, revokeObjectURL(u) { revoked.push(u); } },
    setTimeout: (fn) => tasks.push(fn),
    document: { body: { appendChild() {} }, createElement() {
      return { click() { if (clickFails) throw Error('raw click failure'); }, remove() {} };
    } },
  });
  return { click: () => click(), button, toasts, results, logs, revoked, urls, flush: () => tasks.forEach(fn => fn()) };
}

test('連線錯誤、未授權與服務建立失敗，各自回安全提示，不下載', async () => {
  for (const [fn, key] of [
    [() => { throw Error('raw fetch failure'); }, 'Connection'],
    [() => response({ ok: false, status: 403 }), 'Access'],
    [() => response({ ok: false, status: 500 }), 'Server'],
  ]) {
    const f = fixture(fn);
    await f.click();
    assert.deepEqual(f.toasts, [['diagnostics.export' + key, 'warning']]);
    assert.equal(f.urls.length, 0);
    assert.match(f.logs[0], new RegExp('DIAGNOSTIC_EXPORT_' + key.toUpperCase()));
    assert.doesNotMatch(JSON.stringify([f.toasts, f.logs]), /raw /);
    assert.equal(f.button.disabled, false);
    assert.equal(f.button.textContent, 'Original');
  }
});

test('HTML、空檔、傳輸截短或 body 讀取失敗不當成可下載的 ZIP', async () => {
  for (const reply of [
    response({ content: '<html>example document</html>' }), response({ content: '' }),
    response({ size: body.length + 12 }), response({ failBody: true }),
  ]) {
    const f = fixture(() => reply);
    await f.click();
    assert.deepEqual(f.toasts, [['diagnostics.exportIncomplete', 'warning']]);
    assert.equal(f.urls.length, 0);
  }
});

test('傳統／壓縮回覆都只宣告已送出下載；保留 PIN 入口、按鈕和 Blob 釋放', async () => {
  for (const [reply, pin] of [[response(), true], [response({ size: 10, encoded: 'gzip' }), false]]) {
    const f = fixture(() => reply, { pin });
    await f.click();
    assert.deepEqual(f.toasts, [['diagnostics.exportRequested', 'success']]);
    assert.equal(f.results[0][0], '/api/diagnostics/export');
    assert.equal(f.urls.length, 1);
    assert.equal(f.revoked.length, 0);
    f.flush();
    assert.deepEqual(f.revoked, ['blob:fixture']);
    assert.equal(f.button.disabled, false);
  }
});

test('瀏覽器交接失敗時立即釋放 Blob URL，不宣告下載完成', async () => {
  const f = fixture(() => response(), { clickFails: true });
  await f.click();
  assert.deepEqual(f.toasts, [['diagnostics.exportDownload', 'warning']]);
  assert.deepEqual(f.revoked, ['blob:fixture']);
  assert.equal(f.button.textContent, 'Original');
});

test('診斷匯出提示提供五種介面語言', () => {
  for (const key of ['Working', 'Connection', 'Access', 'Server', 'Incomplete', 'Download', 'Requested']) {
    const prefix = "'diagnostics.export" + key + "': ";
    const line = i18n.split('\n').find(l => l.includes(prefix));
    assert.ok(line, key);
    const strings = vm.runInNewContext(line.trim().slice(prefix.length, -1));
    assert.ok(strings.length === 5 && strings.every(s => typeof s === 'string' && s.trim()));
  }
});
