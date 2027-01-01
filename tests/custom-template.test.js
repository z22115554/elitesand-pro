'use strict';

// 客製歌詞模板：套件驗證、簽章、安裝／更新／移除、設定宣告驗證、API 版本、信任金鑰。
// 瀏覽器端的完整生命週期與出錯退回在 custom-template-compat.test.js。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const pkg = require('../server/services/custom-template-package');
const { createCustomTemplateStore } = require('../server/services/custom-template-store');
const trust = require('../server/services/custom-template-trust');
const schema = require('../public/js/custom-template-schema');
const Defaults = require('../public/js/lyric-template-defaults');
const { packFolder } = require('../tools/custom-template/pack');
const H = require('./custom-template-helpers');

const { privateKey, trusted } = H.testKeys();

function read(buffer, keys = trusted) { return pkg.readPackage(buffer, { trustedKeys: keys }); }
function code(buffer, keys) { const r = read(buffer, keys); return r.ok ? 'OK' : r.code; }

function newStore(dir, opts = {}) {
  const store = createCustomTemplateStore({ rootDir: dir, trustedKeys: opts.keys || trusted, appVersion: opts.appVersion || '1.3.1' });
  store.init();
  return store;
}
function install(store, buffer) {
  const inspected = store.inspect(buffer);
  assert.ok(inspected.ok, `inspect 失敗：${inspected.code}`);
  const done = store.install(inspected.token);
  assert.ok(done.ok, `install 失敗：${done.code}`);
  return { inspected, done };
}
function cleanupRegistrations() {
  for (const id of Defaults.TEMPLATE_IDS.slice()) if (Defaults.isCustomTemplate(id)) Defaults.unregisterCustomTemplate(id);
}

test.afterEach(cleanupRegistrations);

// ─── 套件格式與簽章 ───

test('兩個範例模板用打包工具打包後都能通過安裝驗證', () => {
  for (const name of ['simple-line', 'mascot-stage']) {
    const { zip, manifest } = packFolder(path.join(H.EXAMPLES, name), { privateKey, keyId: H.TEST_KEY_ID, trustedKeys: trusted });
    const result = read(zip);
    assert.equal(result.ok, true, `${name}: ${result.code}`);
    assert.equal(result.manifest.id, manifest.id);
    for (const label of [manifest.name, manifest.description, ...(manifest.options || []).map(option => option.label)]) {
      assert.ok(label.es);
      assert.equal(schema.pickLocalized(label, 'es-MX'), label.es);
    }
    assert.equal(result.keyId, H.TEST_KEY_ID);
  }
});

test('Spanish custom labels work without rewriting single-language templates or user input', () => {
  const title = 'Lucía・小屋';
  assert.equal(schema.pickLocalized(title, 'es'), title);
  assert.equal(schema.pickLocalized({ 'zh-TW': '舊版', en: 'Legacy' }, 'es'), '舊版');
  assert.equal(schema.pickLocalized({ es: 'Línea', en: 'Line' }, 'es_ES'), 'Línea');
  assert.equal(schema.pickLocalized({ es: 'Línea', en: 'Line' }, 'en'), 'Line');
});

test('沒有簽章、簽章金鑰不受信任、簽章不符都會被拒絕', () => {
  const files = H.exampleFiles('simple-line');
  assert.equal(code(H.rawZip([...files].map(([n, b]) => [n, b]))), 'PACKAGE_UNSIGNED');

  // 另一把金鑰簽、keyId 沒有在信任清單
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  assert.equal(code(H.sign(files, { privateKey: other, keyId: 'someone-else' })), 'SIGNATURE_KEY_UNTRUSTED');
  // 另一把金鑰簽，但冒用受信任的 keyId
  assert.equal(code(H.sign(files, { privateKey: other, keyId: H.TEST_KEY_ID })), 'SIGNATURE_INVALID');
  // 受信任清單是空的（例如正式版不信任測試金鑰）
  assert.equal(code(H.sign(files), []), 'SIGNATURE_KEY_UNTRUSTED');
  // signature.json 不是 JSON
  const AdmZip = require('adm-zip');
  const zip = new AdmZip(H.sign(files));
  zip.updateFile('signature.json', Buffer.from('not json'));
  assert.equal(code(zip.toBuffer()), 'SIGNATURE_INVALID');
});

test('簽完之後改任何一個檔案、增加檔案或刪掉檔案都會被抓到', () => {
  const files = H.exampleFiles('simple-line');
  const signed = H.sign(files);
  assert.equal(code(signed), 'OK');
  assert.equal(code(H.tamperZip(signed, 'template.js', 'alert(1)')), 'PACKAGE_TAMPERED');
  assert.equal(code(H.tamperZip(signed, 'manifest.json', files.get('manifest.json').toString().replace('1.0.0', '9.9.9'))), 'PACKAGE_TAMPERED');
  const AdmZip = require('adm-zip');
  const added = new AdmZip(signed);
  added.addFile('assets/extra.txt', Buffer.from('hi'));
  assert.equal(code(added.toBuffer()), 'PACKAGE_TAMPERED');
  const removed = new AdmZip(signed);
  removed.deleteFile('template.css');
  assert.equal(code(removed.toBuffer()), 'PACKAGE_TAMPERED');
});

test('路徑穿越、絕對路徑、反斜線、符號連結、大小寫重複都在讀 zip 時就拒絕', () => {
  const sig = '{}';
  assert.equal(code(H.rawZip([['manifest.json', '{}'], ['../evil.js', 'x'], ['signature.json', sig]])), 'PATH_INVALID');
  assert.equal(code(H.rawZip([['assets/../../evil.txt', 'x']])), 'PATH_INVALID');
  assert.equal(code(H.rawZip([['/etc/passwd.txt', 'x']])), 'PATH_INVALID');
  assert.equal(code(H.rawZip([['assets\\evil.txt', 'x']])), 'PATH_INVALID');
  assert.equal(code(H.rawZip([['C:/evil.txt', 'x']])), 'PATH_INVALID');
  assert.equal(code(H.rawZip([['assets/link.png', 'target', (0xA1FF << 16) >>> 0]])), 'PATH_SYMLINK');
  assert.equal(code(H.rawZip([['assets/A.png', 'x'], ['assets/a.png', 'y']])), 'PATH_DUPLICATE');
  assert.equal(code(H.rawZip([['assets/page.html', '<script>']])), 'FILE_NOT_ALLOWED');
  assert.equal(code(H.rawZip([['assets/icon.svgz', 'compressed']])), 'FILE_NOT_ALLOWED');
  assert.equal(code(H.rawZip([['other/x.png', 'x']])), 'FILE_NOT_ALLOWED');
  assert.equal(code(H.rawZip([['run.js', 'x']])), 'FILE_NOT_ALLOWED');
});

test('超過大小、檔案數上限，或不是 zip 的檔案會被拒絕', () => {
  assert.equal(code(Buffer.alloc(0)), 'PACKAGE_EMPTY');
  assert.equal(code(Buffer.from('hello, not a zip at all')), 'PACKAGE_NOT_ZIP');
  const huge = Buffer.alloc(pkg.LIMITS.packageBytes + 1);
  huge.writeUInt32LE(0x04034b50, 0);
  assert.equal(code(huge), 'PACKAGE_TOO_LARGE');
  assert.equal(code(H.rawZip([['template.js', 'a'.repeat(2 * 1024 * 1024 + 1)]])), 'FILE_TOO_LARGE');
  const many = Array.from({ length: pkg.LIMITS.files + 2 }, (_, i) => [`assets/f${i}.txt`, 'x']);
  assert.equal(code(H.rawZip(many)), 'PACKAGE_TOO_MANY_FILES');
  // 壓縮炸彈：單一檔案低於字型上限，但解壓倍率過高。
  const AdmZip = require('adm-zip');
  const bomb = new AdmZip();
  bomb.addFile('assets/bomb.woff2', Buffer.alloc(8 * 1024 * 1024));
  assert.equal(code(bomb.toBuffer()), 'PACKAGE_ZIP_BOMB');
});

test('副檔名與內容不符、CSS 樣式跑出自己的容器，即使簽了章也不能安裝', () => {
  const base = H.exampleFiles('mascot-stage');
  const fakePng = new Map(base);
  fakePng.set('assets/sandumpling.png', Buffer.from('<html>not an image</html>'));
  assert.equal(code(H.sign(fakePng)), 'FILE_CONTENT_MISMATCH');

  const css = (text) => { const m = new Map(base); m.set('template.css', Buffer.from(text)); return H.sign(m); };
  assert.equal(code(css('body { color: red; }')), 'CSS_SELECTOR_UNSCOPED');
  assert.equal(code(css('[data-ct-root="x-elitesand-mascot-stage"] .a, .panel { color: red; }')), 'CSS_SELECTOR_UNSCOPED');
  assert.equal(code(css('[data-ct-root="x-elitesand-mascot-stagex"] { color: red; }')), 'CSS_SELECTOR_UNSCOPED');
  assert.equal(code(css('@import url(assets/x.css);')), 'CSS_IMPORT_FORBIDDEN');
  assert.equal(code(css('@keyframes spin { from { opacity: 0 } }')), 'CSS_KEYFRAMES_UNSCOPED');
  assert.equal(code(css('@font-face { font-family: Foo; src: url(assets/sandumpling.png); }')), 'CSS_FONT_UNSCOPED');
  assert.equal(code(css('[data-ct-root="x-elitesand-mascot-stage"] { background: url(https://example.com/x.png); }')), 'CSS_URL_INVALID');
  assert.equal(code(css('[data-ct-root="x-elitesand-mascot-stage"] { background: url(../../secret.png); }')), 'CSS_URL_INVALID');
  assert.equal(code(css('@page { margin: 0 }')), 'CSS_AT_RULE_FORBIDDEN');
  assert.equal(code(css('@media (max-width: 10px) { .x { color: red } }')), 'CSS_SELECTOR_UNSCOPED');
  assert.equal(code(css('[data-ct-root="x-elitesand-mascot-stage"] { background: url(assets/sandumpling.png); }')), 'OK');
});

// ─── manifest 與設定宣告 ───

test('manifest 驗證：id 命名空間、版本、沿用群組、預設值、設定宣告', () => {
  const ok = JSON.parse(fs.readFileSync(path.join(H.EXAMPLES, 'mascot-stage', 'manifest.json'), 'utf8'));
  assert.equal(schema.validateManifest(ok), null);
  const bad = (mutate) => { const m = JSON.parse(JSON.stringify(ok)); mutate(m); const e = schema.validateManifest(m); return e && e.code; };
  assert.equal(bad((m) => { m.id = 'pulse'; }), 'MANIFEST_ID_INVALID', '內建模板 id 不可能通過（客製模板一律 x- 開頭）');
  assert.equal(bad((m) => { m.id = 'x-Elitesand-Upper'; }), 'MANIFEST_ID_INVALID');
  assert.equal(bad((m) => { m.id = 'x-a.b-c'; }), 'MANIFEST_ID_INVALID');
  assert.equal(bad((m) => { m.version = '1.0'; }), 'MANIFEST_VERSION_INVALID');
  assert.equal(bad((m) => { m.apiVersion = '1'; }), 'MANIFEST_API_INVALID');
  assert.equal(bad((m) => { m.inherits.push('everything'); }), 'MANIFEST_INHERIT_UNKNOWN');
  assert.equal(bad((m) => { m.defaults.strokeWidth = 2; }), 'MANIFEST_DEFAULT_NOT_INHERITED');
  assert.equal(bad((m) => { m.defaults.fontSize = 999; }), 'MANIFEST_DEFAULT_INVALID');
  assert.equal(bad((m) => { m.options[0].min = 500; }), 'OPTION_RANGE_INVALID');
  assert.equal(bad((m) => { m.options[0].key = 'Bad Key'; }), 'OPTION_KEY_INVALID');
  assert.equal(bad((m) => { m.options[1].default = 'middle'; }), 'OPTION_DEFAULT_INVALID');
  assert.equal(bad((m) => { m.options[2].type = 'slider'; }), 'OPTION_TYPE_INVALID');
  assert.equal(bad((m) => { m.options.push({ ...m.options[0] }); }), 'OPTION_KEY_DUPLICATE');
  assert.equal(bad((m) => { m.name = { 'zh-TW': '名稱', fr: 'Nom' }; }), 'MANIFEST_LOCALE_UNKNOWN');
  assert.equal(bad((m) => { m.scripts = ['x.js']; }), 'MANIFEST_FIELD_UNKNOWN');
});

test('模板自己的設定：依宣告夾範圍、補預設、丟掉沒宣告的鍵', () => {
  const m = JSON.parse(fs.readFileSync(path.join(H.EXAMPLES, 'mascot-stage', 'manifest.json'), 'utf8'));
  const clean = schema.sanitizeOptions(m.options, {
    mascotSize: 9999, mascotSide: 'top', showNameplate: 'yes', nameplateText: 'A\nB'.repeat(30), plateColor: 'red', evil: '<script>',
  });
  assert.deepEqual(Object.keys(clean).sort(), m.options.map((o) => o.key).sort());
  assert.equal(clean.mascotSize, 220);
  assert.equal(clean.mascotSide, 'left');
  assert.equal(clean.showNameplate, true);
  assert.ok(clean.nameplateText.length <= 24 && !/\n/.test(clean.nameplateText));
  assert.equal(clean.plateColor, '#ff8a5b');
  assert.equal(schema.sanitizeOptions(m.options, { mascotSize: 101 }).mascotSize, 102, 'step=2 從 min=60 起算對齊');
});

test('API 版本判斷：支援、需要更新程式、需要作者更新模板', () => {
  assert.equal(schema.apiCompatibility(1), 'ok');
  assert.equal(schema.apiCompatibility(2), 'needs-app-update');
  assert.equal(schema.apiCompatibility(0), 'needs-template-update');
});

// ─── 安裝、更新、移除 ───

test('安裝 → 註冊成可選模板；更新保留同 id；移除後從白名單拿掉', () => {
  const dir = H.tmpDir('ct-store-');
  try {
    const store = newStore(dir);
    const v1 = H.sign(H.exampleFiles('mascot-stage'));
    const { inspected, done } = install(store, v1);
    assert.equal(inspected.template.isUpdate, false);
    assert.equal(done.updated, false);
    assert.ok(Defaults.TEMPLATE_IDS.includes('x-elitesand-mascot-stage'));
    assert.ok(Defaults.isCustomTemplate('x-elitesand-mascot-stage'));
    assert.equal(Defaults.templateDefaults('x-elitesand-mascot-stage').fontSize, 46, 'manifest.defaults 成為模板預設');
    const listed = store.listInstalled();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].status, 'ok');
    assert.ok(fs.existsSync(path.join(dir, 'packages', 'x-elitesand-mascot-stage', listed[0].rev, 'template.js')));

    // 同 id 的新版本＝更新
    const v2 = H.sign(H.withManifest(H.exampleFiles('mascot-stage'), (m) => { m.version = '1.1.0'; }));
    const second = install(store, v2);
    assert.equal(second.inspected.template.isUpdate, true);
    assert.equal(second.inspected.template.installed.version, '1.0.0');
    assert.equal(second.done.updated, true);
    assert.equal(store.listInstalled()[0].version, '1.1.0');
    assert.equal(fs.readdirSync(path.join(dir, 'packages', 'x-elitesand-mascot-stage')).length, 1, '舊版本的檔案已清掉');

    // 舊版本回裝＝降版警告
    assert.equal(store.inspect(v1).template.isDowngrade, true);

    // token 只能用一次
    const once = store.inspect(v2);
    assert.ok(store.install(once.token).ok);
    assert.equal(store.install(once.token).code, 'INSTALL_TOKEN_EXPIRED');

    assert.equal(store.remove('x-elitesand-mascot-stage').ok, true);
    assert.ok(!Defaults.TEMPLATE_IDS.includes('x-elitesand-mascot-stage'));
    assert.equal(store.listInstalled().length, 0);
    assert.ok(!fs.existsSync(path.join(dir, 'packages', 'x-elitesand-mascot-stage')));
    assert.equal(store.remove('x-elitesand-mascot-stage').code, 'NOT_INSTALLED');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('已安裝的檔案被改過：提供前比對雜湊失敗 → 不提供、標成損毀、拿掉可選；重開程式也一樣', () => {
  const dir = H.tmpDir('ct-tamper-');
  try {
    const store = newStore(dir);
    install(store, H.sign(H.exampleFiles('simple-line')));
    const [entry] = store.listInstalled();
    assert.ok(store.readFile(entry.id, entry.rev, 'template.js'));
    assert.equal(store.readFile(entry.id, entry.rev, 'signature.json'), null, '簽章檔不對外提供');
    assert.equal(store.readFile(entry.id, entry.rev, '../installed.json'), null);
    assert.equal(store.readFile(entry.id, entry.rev, 'assets/../../installed.json'), null);
    assert.equal(store.readFile(entry.id, 'ffffffffffffffff', 'template.js'), null);
    fs.appendFileSync(path.join(dir, 'packages', entry.id, entry.rev, 'template.js'), '\nalert("injected")');
    assert.equal(store.readFile(entry.id, entry.rev, 'template.js'), null);
    assert.equal(store.statusOf(entry.id), 'damaged');
    assert.ok(!Defaults.TEMPLATE_IDS.includes(entry.id));
    assert.equal(store.runtimeList().length, 0);
    const reopened = newStore(dir);
    assert.equal(reopened.statusOf(entry.id), 'damaged');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('重開程式時金鑰已不受信任 → 停用（不刪檔，換回信任後恢復）', () => {
  const dir = H.tmpDir('ct-untrusted-');
  try {
    install(newStore(dir), H.sign(H.exampleFiles('simple-line')));
    const s2 = newStore(dir, { keys: [] });
    assert.equal(s2.statusOf('x-elitesand-simple-line'), 'untrusted');
    assert.equal(s2.isLoadable('x-elitesand-simple-line'), false);
    const s3 = newStore(dir);
    assert.equal(s3.statusOf('x-elitesand-simple-line'), 'ok');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('API 版本比程式新、或要求較新的程式：可以安裝但不載入、卡片顯示需要更新', () => {
  const dir = H.tmpDir('ct-api-');
  try {
    const store = newStore(dir);
    const future = H.sign(H.brokenFiles({ id: 'x-elitesand-future', apiVersion: 2, crashIn: 'none' }));
    const { inspected } = install(store, future);
    assert.equal(inspected.template.compatibility, 'needs-app-update');
    assert.equal(store.statusOf('x-elitesand-future'), 'needs-app-update');
    assert.equal(store.isLoadable('x-elitesand-future'), false);
    assert.ok(!Defaults.TEMPLATE_IDS.includes('x-elitesand-future'));
    assert.equal(store.runtimeList().length, 0);

    const minApp = H.sign(H.withManifest(H.exampleFiles('simple-line'), (m) => { m.minAppVersion = '99.0.0'; }));
    install(store, minApp);
    assert.equal(store.statusOf('x-elitesand-simple-line'), 'needs-app-update');

    // 程式更新到支援 → 同一份安裝變成可用
    const newer = newStore(dir, { appVersion: '99.0.0' });
    assert.equal(newer.statusOf('x-elitesand-simple-line'), 'ok');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('同 ID 不相容新版不覆蓋可用模板；先檢查後另裝舊版也不會覆蓋', () => {
  const dir = H.tmpDir('ct-keep-working-');
  try {
    const store = newStore(dir, { appVersion: '1.3.2' });
    const future = H.sign(H.withManifest(H.exampleFiles('simple-line'), (m) => {
      m.version = '1.1.0';
      m.minAppVersion = '1.3.3';
    }));
    const early = store.inspect(future);
    assert.equal(early.ok, true, '沒有可用舊版時仍可先檢查未支援的模板');
    const old = H.sign(H.withManifest(H.exampleFiles('simple-line'), (m) => {
      m.version = '1.0.0';
      m.minAppVersion = '1.3.2';
    }));
    const { done } = install(store, old);
    const [before] = store.listInstalled();
    const indexPath = path.join(dir, 'installed.json');
    const indexBefore = fs.readFileSync(indexPath, 'utf8');
    const revisionsDir = path.join(dir, 'packages', done.id);
    let changed = 0;
    store.onChange(() => { changed++; });
    const [inspectResult, installResult] = [store.inspect(future), store.install(early.token)];
    assert.deepEqual([inspectResult, installResult], [
      { ok: false, code: 'REPLACEMENT_NEEDS_APP_UPDATE' },
      { ok: false, code: 'REPLACEMENT_NEEDS_APP_UPDATE' },
    ]);
    assert.equal(store.install(early.token).code, 'INSTALL_TOKEN_EXPIRED');
    assert.deepEqual(fs.readdirSync(revisionsDir), [before.rev]);
    assert.equal(fs.readFileSync(indexPath, 'utf8'), indexBefore);
    assert.equal(changed, 0);
    const reopened = newStore(dir, { appVersion: '1.3.2' });
    assert.equal(reopened.statusOf(done.id), 'ok');
    assert.equal(reopened.listInstalled()[0].rev, before.rev);
    assert.ok(reopened.readFile(done.id, before.rev, 'template.js'));
    assert.equal(reopened.runtimeList().length, 1);
    const newer = newStore(dir, { appVersion: '1.3.3' });
    assert.equal(install(newer, future).done.version, '1.1.0');
    assert.equal(newer.statusOf(done.id), 'ok');
    assert.equal(newer.remove(done.id).ok, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('歌詞設定：客製模板的 customOptions 依宣告驗證；內建模板不留 customOptions', () => {
  const dir = H.tmpDir('ct-settings-');
  try {
    const store = newStore(dir);
    install(store, H.sign(H.exampleFiles('mascot-stage')));
    const id = 'x-elitesand-mascot-stage';
    const s = { template: id, customOptions: { mascotSize: 5000, bogus: 1 }, lyricTemplateSettings: { [id]: { template: id, customOptions: { mascotSide: 'up' } }, classic: { template: 'classic', customOptions: { a: 1 } } } };
    store.sanitizeLyricSettings(s, 'classic');
    assert.equal(s.customOptions.mascotSize, 220);
    assert.equal(s.customOptions.bogus, undefined);
    assert.equal(s.lyricTemplateSettings[id].customOptions.mascotSide, 'left');
    assert.equal(s.lyricTemplateSettings.classic.customOptions, undefined);
    const builtin = { template: 'pulse', customOptions: { mascotSize: 100 } };
    store.sanitizeLyricSettings(builtin, id);
    assert.equal(builtin.customOptions, undefined);
    const merged = { template: 'classic', customOptions: { x: 1 } };
    store.finalizeLyricSettings(merged);
    assert.equal(merged.customOptions, undefined);
    const active = { template: id };
    store.finalizeLyricSettings(active);
    assert.equal(active.customOptions.nameplateText, 'Mofulu Ch.', '沒有值就補預設');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('客製模板沿用九宮格位置時，normalizeAnchor 不鎖上下位置；不沿用時鎖成模板預設', () => {
  Defaults.registerCustomTemplate('x-test-grid', { verticalPosition: 'flex-end' }, { positionable: true });
  Defaults.registerCustomTemplate('x-test-fixed', {}, { positionable: false });
  assert.equal(Defaults.normalizeAnchor({ verticalPosition: 'flex-start' }, 'x-test-grid').verticalPosition, 'flex-start');
  assert.equal(Defaults.normalizeAnchor({ verticalPosition: 'flex-start' }, 'x-test-fixed').verticalPosition, 'center');
  assert.equal(Defaults.normalizeAnchor({ verticalPosition: 'flex-start' }, 'pulse').verticalPosition, 'center', '內建模板行為不變');
  assert.equal(Defaults.registerCustomTemplate('pulse', {}), false, '內建 id 不能被當成客製模板註冊');
  assert.deepEqual(Defaults.BUILTIN_TEMPLATE_IDS, Defaults.TEMPLATE_IDS.filter((id) => !id.startsWith('x-')));
});

test('沒有安裝任何客製模板時：白名單只有內建模板，清單與歌詞頁清單都是空的', () => {
  const dir = H.tmpDir('ct-empty-');
  try {
    const store = newStore(dir);
    assert.deepEqual(Defaults.TEMPLATE_IDS, Defaults.BUILTIN_TEMPLATE_IDS.slice());
    assert.deepEqual(store.listInstalled(), []);
    assert.deepEqual(store.runtimeList(), []);
    const { runtimeScript, registryScript } = require('../server/routes/api/custom-templates');
    assert.equal(runtimeScript(store), 'window.ElitesandCustomTemplateRuntime=[];\n');
    assert.match(registryScript(store), /var list=\[\];/);
    assert.ok(!fs.existsSync(path.join(dir, 'installed.json')), '沒安裝就不寫任何檔案');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('動態 script 嵌入的資料不能被模板名稱裡的 </script> 或 U+2028 截斷', () => {
  const { jsLiteral } = require('../server/routes/api/custom-templates');
  const out = jsLiteral({ name: '</script><script>alert(1)</script>\u2028x' });
  assert.ok(!out.includes('</script>'));
  assert.ok(!out.includes('\u2028'));
  assert.deepEqual(JSON.parse(out), { name: '</script><script>alert(1)</script>\u2028x' });
});

test('開發者模式：未簽章資料夾可即時載入；關掉後消失；資料夾外的檔案拿不到', () => {
  const dir = H.tmpDir('ct-dev-');
  const src = H.tmpDir('ct-dev-src-');
  try {
    for (const [name, buf] of H.exampleFiles('simple-line')) {
      fs.mkdirSync(path.dirname(path.join(src, name)), { recursive: true });
      fs.writeFileSync(path.join(src, name), buf);
    }
    const stampPath = 'assets/stamp.svg';
    const stamp = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>';
    fs.mkdirSync(path.join(src, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(src, stampPath), stamp);
    const store = newStore(dir);
    assert.equal(store.setDevMode({ enabled: true, folder: 'relative/path' }).code, 'DEV_FOLDER_NOT_ABSOLUTE');
    const r = store.setDevMode({ enabled: true, folder: src });
    assert.ok(r.ok && r.dev.template && r.dev.template.id === 'x-elitesand-simple-line');
    const [t] = store.listInstalled();
    assert.equal(t.dev, true);
    assert.ok(Defaults.TEMPLATE_IDS.includes('x-elitesand-simple-line'));
    fs.appendFileSync(path.join(src, 'template.js'), '\n// edited');
    assert.match(store.readFile(t.id, t.rev, 'template.js').buffer.toString(), /\/\/ edited/, '開發中直接讀最新內容');
    assert.equal(store.readFile(t.id, t.rev, '../outside.txt'), null);
    const newStamp = stamp.replace('r="4"', 'r="8"');
    fs.writeFileSync(path.join(src, stampPath), newStamp);
    assert.equal(store.readFile(t.id, t.rev, stampPath).buffer.toString(), stamp);
    const reloaded = store.reloadDev();
    assert.ok(reloaded.ok);
    assert.notEqual(store.listInstalled()[0].rev, t.rev, '重新載入會換 rev，歌詞頁才會重新抓');
    assert.equal(store.readFile(t.id, store.listInstalled()[0].rev, stampPath).buffer.toString(), newStamp);
    store.setDevMode({ enabled: false, folder: src });
    assert.equal(store.listInstalled().length, 0);
    assert.ok(!Defaults.TEMPLATE_IDS.includes('x-elitesand-simple-line'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
});

// ─── 信任金鑰 ───

test('測試金鑰只在「開發環境＋明確開啟」時被信任；正式程式碼裡找不到測試公鑰', () => {
  const testHex = fs.readFileSync(trust.TEST_PUBLIC_KEY_FILE, 'utf8').trim();
  assert.ok(!trust.trustedKeys({ env: {} }).some((k) => k.publicKeyHex === testHex));
  assert.ok(!trust.trustedKeys({ env: { ELITESAND_CUSTOM_TEMPLATE_TEST_TRUST: '1', ELITESAND_PACKAGED: '1' } }).some((k) => k.publicKeyHex === testHex));
  assert.ok(trust.trustedKeys({ env: { ELITESAND_CUSTOM_TEMPLATE_TEST_TRUST: '1' } }).some((k) => k.publicKeyHex === testHex && k.testOnly));
  assert.ok(!trust.TRUSTED_KEYS.some((k) => k.publicKeyHex === testHex));
  // server/ 與 public/ 會隨程式發布，裡面不能出現測試公鑰或測試私鑰
  const testPriv = fs.readFileSync(path.join(H.ROOT, 'tests', 'fixtures', 'custom-templates', 'test-signing-private.hex'), 'utf8').trim();
  const offenders = [];
  (function scan(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'vendor') scan(p); continue; }
      if (!/\.(js|json|html)$/.test(e.name)) continue;
      const text = fs.readFileSync(p, 'utf8');
      if (text.includes(testHex) || text.includes(testPriv.slice(0, 64))) offenders.push(p);
    }
  })(path.join(H.ROOT, 'server'));
  assert.deepEqual(offenders, []);
});

test('打包工具：用不在信任清單的私鑰打包會先停下來，錯誤訊息看得懂', () => {
  const { execFileSync } = require('child_process');
  const dir = H.tmpDir('ct-pack-');
  try {
    const keyFile = path.join(dir, 'k.pem');
    fs.writeFileSync(keyFile, crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }));
    let message = '';
    try {
      execFileSync(process.execPath, [path.join(H.ROOT, 'tools', 'custom-template', 'pack.js'), path.join(H.EXAMPLES, 'simple-line'), '--key', keyFile, '--out', dir], { stdio: 'pipe' });
    } catch (e) { message = e.stderr.toString(); }
    assert.match(message, /信任清單/);
    // 打包資料夾有問題時，訊息指出是哪個檔案、要怎麼改
    const bad = path.join(dir, 'bad');
    fs.mkdirSync(path.join(bad, 'assets'), { recursive: true });
    for (const [name, buf] of H.exampleFiles('simple-line')) fs.writeFileSync(path.join(bad, name), buf);
    fs.writeFileSync(path.join(bad, 'assets', 'notes.md'), '# x');
    message = '';
    try {
      execFileSync(process.execPath, [path.join(H.ROOT, 'tools', 'custom-template', 'pack.js'), bad, '--test-key', '--out', dir], { stdio: 'pipe' });
    } catch (e) { message = e.stderr.toString(); }
    assert.match(message, /assets\/notes\.md/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('模板骨架資料夾本身就能打包', () => {
  const { zip, manifest } = packFolder(path.join(H.ROOT, 'tools', 'custom-template', 'skeleton'), { privateKey, keyId: H.TEST_KEY_ID, trustedKeys: trusted });
  assert.ok(read(zip).ok);
  assert.ok(schema.isCustomTemplateId(manifest.id));
});

test('同一簽章包重新匯入可補回遺失的模板檔，重開後仍可使用', () => {
  const dir = H.tmpDir('ct-reimport-');
  try {
    const store = newStore(dir);
    const buffer = H.sign(H.exampleFiles('simple-line'));
    install(store, buffer);
    const [entry] = store.listInstalled();
    const expected = store.readFile(entry.id, entry.rev, 'template.js').buffer;
    fs.unlinkSync(path.join(dir, 'packages', entry.id, entry.rev, 'template.js'));
    assert.equal(store.readFile(entry.id, entry.rev, 'template.js'), null);

    const inspected = store.inspect(buffer);
    assert.equal(inspected.template.isSame, false, '損毀的安裝不應顯示同版不變');
    assert.equal(store.install(inspected.token).ok, true);
    assert.equal(store.statusOf(entry.id), 'ok');
    const [repaired] = store.listInstalled();
    assert.notEqual(repaired.rev, entry.rev, '更新快取網址');
    assert.deepEqual(store.readFile(entry.id, repaired.rev, 'template.js').buffer, expected);
    assert.deepEqual(newStore(dir).readFile(entry.id, repaired.rev, 'template.js').buffer, expected);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'packages', entry.id)), [repaired.rev]);
    assert.equal(store.inspect(buffer).template.isSame, true, '健康版本仍可顯示已安裝');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('修復版索引寫入失敗時保留原安裝，並可再次匯入', (t) => {
  const dir = H.tmpDir('ct-reimport-rollback-');
  try {
    const store = newStore(dir);
    const buffer = H.sign(H.exampleFiles('simple-line'));
    install(store, buffer);
    const [entry] = store.listInstalled();
    const packageBase = path.join(dir, 'packages', entry.id);
    const indexFile = path.join(dir, 'installed.json');
    const persistedBefore = fs.readFileSync(indexFile, 'utf8');
    fs.unlinkSync(path.join(packageBase, entry.rev, 'template.js'));
    const confirmation = store.inspect(buffer);
    const realRename = fs.renameSync;
    const rename = t.mock.method(fs, 'renameSync', (source, target) => {
      if (target === indexFile) throw Object.assign(new Error('simulated write failure'), { code: 'EACCES' });
      return realRename(source, target);
    });
    try {
      assert.deepEqual(store.install(confirmation.token), { ok: false, code: 'INSTALL_WRITE_FAILED' });
    } finally {
      rename.mock.restore();
    }
    assert.equal(fs.readFileSync(indexFile, 'utf8'), persistedBefore);
    assert.deepEqual(fs.readdirSync(packageBase), [entry.rev]);
    assert.equal(newStore(dir).statusOf(entry.id), 'damaged');
    install(store, buffer);
    assert.equal(newStore(dir).statusOf(entry.id), 'ok');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('確認更新前另一面板已換版：保留新版，重新匯入並確認後仍可降版', () => {
  const dir = H.tmpDir('ct-stale-update-');
  try {
    const store = newStore(dir);
    const pack = version => H.sign(H.withManifest(H.exampleFiles('simple-line'), m => { m.version = version; }));
    const v2 = pack('2.0.0');
    install(store, pack('1.0.0'));
    const preview = store.inspect(v2);
    assert.equal(preview.template.isUpdate, true);
    install(store, pack('3.0.0'));
    const [latest] = store.listInstalled();
    let changes = 0;
    store.onChange(() => { changes++; });
    assert.deepEqual(store.install(preview.token), { ok: false, code: 'INSTALL_TARGET_CHANGED' });
    assert.equal(store.install(preview.token).code, 'INSTALL_TOKEN_EXPIRED');
    assert.equal(changes, 0);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'packages', latest.id)), [latest.rev]);
    const fresh = store.inspect(v2);
    assert.equal(fresh.template.installed.version, '3.0.0');
    assert.equal(fresh.template.isDowngrade, true);
    install(store, H.sign(H.exampleFiles('mascot-stage')));
    assert.equal(store.install(fresh.token).version, '2.0.0');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('確認前同一模板已安裝、同版本換包或已移除，都需要重新確認', () => {
  const dir = H.tmpDir('ct-stale-install-');
  try {
    const store = newStore(dir);
    const files = H.exampleFiles('simple-line');
    const original = H.sign(files);
    const first = store.inspect(original);
    const { done } = install(store, H.sign(H.withManifest(files, m => { m.author = 'Other author'; })));
    assert.equal(store.install(first.token).code, 'INSTALL_TARGET_CHANGED');
    const replace = store.inspect(original);
    install(store, original);
    assert.equal(store.install(replace.token).code, 'INSTALL_TARGET_CHANGED');
    const reinstall = store.inspect(original);
    assert.equal(store.remove(done.id).ok, true);
    assert.equal(store.install(reinstall.token).code, 'INSTALL_TARGET_CHANGED');
    assert.deepEqual(store.listInstalled(), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
