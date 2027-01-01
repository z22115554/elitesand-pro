'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const I18n = require('../public/js/i18n');

const code = fs.readFileSync(require.resolve('../public/js/obs-websocket'), 'utf8');
const lyrics = 'Elitesand 歌詞', setlist = 'Elitesand 歌單', back = '歌詞後景';
const browser = (sourceName) => ({ sourceName, sceneItemId: 27, inputKind: 'browser_source', isGroup: null });
const group = (sourceName) => ({ sourceName, sceneItemId: 41, inputKind: null, isGroup: true });
const rpcError = (code) => ({ result: false, code });

async function fixture({
  sceneName = 'Live',
  createError,
  savedConnection = false,
  contents = [browser(setlist)],
  groups = {},
  available = [lyrics, setlist],
  failSceneList = false,
  useBack = false,
  backName = back,
  inputListReply,
  rejectFront = false,
} = {}) {
  const calls = [], toasts = [], warnings = [], events = {};
  let inputListCount = 0;
  let socket;
  class MockObs {
    constructor() { socket = this; }
    receive(op, d) { this.onmessage({ data: JSON.stringify({ op, d }) }); }
    send(raw) {
      const { op, d } = JSON.parse(raw);
      if (op === 1) return this.receive(2, { negotiatedRpcVersion: 1 });
      assert.equal(op, 6);
      const { requestType, requestId, requestData: p } = d;
      calls.push([requestType, p]);
      let status = { result: true, code: 100 }, responseData = {};
      switch (requestType) {
        case 'GetStreamStatus': responseData = { outputActive: false, outputReconnecting: false }; break;
        case 'GetCurrentProgramScene': responseData = { currentProgramSceneName: sceneName }; break;
        case 'GetVideoSettings': responseData = { baseWidth: 1920, baseHeight: 1080 }; break;
        case 'GetInputList': {
          const reply = inputListReply?.(++inputListCount);
          if (reply === false) status = rpcError(500);
          else responseData = reply ?? { inputs: available.map(inputName => ({ inputKind: 'browser_source', inputName })) };
          break;
        }
        case 'CreateInput':
          if (createError) status = { ...rpcError(500), comment: createError };
          else if (rejectFront && p.inputName === lyrics) status = rpcError(601);
          else if (available.includes(p.inputName)) status = rpcError(601);
          break;
        case 'SetInputSettings': assert.equal(p.overlay, true); break;
        case 'GetSceneItemId': {
          assert.equal(p.sceneName, sceneName);
          const item = contents.find(row => row.sourceName === p.sourceName);
          if (item) responseData = { sceneItemId: item.sceneItemId };
          else status = rpcError(600);
          break;
        }
        case 'GetSceneItemList':
          assert.equal(p.sceneName, sceneName);
          if (failSceneList) status = rpcError(600);
          else responseData = { sceneItems: contents };
          break;
        case 'GetGroupSceneItemList':
          assert.ok(Object.hasOwn(groups, p.sceneName), 'do not query a group outside the current scene');
          if (groups[p.sceneName] === null) status = rpcError(600);
          else responseData = { sceneItems: groups[p.sceneName] };
          break;
        case 'CreateSceneItem':
          assert.equal(p.sceneName, sceneName);
          responseData = { sceneItemId: 99 };
          break;
        default: assert.fail('Unexpected request: ' + requestType);
      }
      this.receive(7, { requestType, requestId, requestStatus: status, responseData });
    }
  }
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      hidden: false, checked: useBack, classList: { toggle() {} },
      addEventListener(type, cb) { this[type] = cb; },
      append(...parts) { this.textContent += parts.join(''); },
    });
    return nodes.get(id);
  }
  const c = vm.createContext({
    window: { location: { origin: 'http://127.0.0.1:3011' }, I18n, ObsLauncherUrls: { backUrl: () => '/display?layer=back', backSourceName: () => backName },
      addEventListener(type, callback) { events[type] = callback; } },
    WebSocket: MockObs, localStorage: { getItem: () => savedConnection ? JSON.stringify({ host: '127.0.0.1' }) : null }, SocketClient: { send() {} },
    document: { getElementById: node }, AppShared: { showToast(...value) { toasts.push(value); } },
    setTimeout(fn, ms) { if (ms === 100) events.restoreConnection = fn; },
    setInterval() {}, clearTimeout() {}, clearInterval() {},
    console: { warn(...args) { warnings.push(args); } },
  });
  vm.runInContext(code, c);
  const ready = vm.runInContext('ObsWs.connect()', c);
  socket.receive(0, { rpcVersion: 1 });
  await ready;
  return {
    calls, toasts, warnings, node, events,
    async requirePassword() {
      vm.runInContext('ObsWs.disconnect()', c);
      node('obs-ws-connect').click();
      socket.receive(0, { authentication: {} });
      await new Promise(setImmediate);
    },
    async rejectSavedConnection() {
      vm.runInContext('ObsWs.disconnect()', c);
      events.restoreConnection();
      socket.onclose({ code: 4009 });
      await new Promise(setImmediate);
    },
    async click() { node('obs-ws-create').click(); await new Promise(setImmediate); },
    created() { return calls.filter(([t]) => t === 'CreateSceneItem').map(([, p]) => p.sourceName); },
    count(type) { return calls.filter(([t]) => t === type).length; },
  };
}

test('OBS setup localizes each action, preserves names and redraws without sending new requests', async (t) => {
  t.after(() => I18n.setLocale('zh-TW'));
  const sceneName = 'Canción  夜 {lyrics}', backName = 'Fondo  {action}';
  const f = await fixture({ sceneName, useBack: true, backName });
  await f.click();
  const originalCalls = f.calls.length;
  I18n.setLocale('es');
  f.events['i18n:change']();
  const text = f.node('obs-ws-msg').textContent;
  assert.ok(text.includes(sceneName) && text.includes(backName));
  assert.match(text, /Fuente de letra añadida a esta escena, fuente de repertorio actualizada/);
  assert.match(text, /» creada\./);
  assert.doesNotMatch(text.replace(sceneName, ''), /\p{Script=Han}/u);
  assert.equal(f.calls.length, originalCalls);
});

test('Spanish OBS setup messages explain missing passwords and retain external diagnostics', async (t) => {
  t.after(() => I18n.setLocale('zh-TW'));
  I18n.setLocale('es');
  const createError = 'OBS says: 歌詞  {reason}';
  const f = await fixture({ createError });
  await f.click();
  const msg = f.node('obs-ws-msg');
  assert.equal(msg.textContent, 'No se pudo crear la fuente. ' + createError);
  await f.requirePassword();
  assert.match(msg.textContent, /contraseña.*Se detuvieron los reintentos automáticos/);
  assert.doesNotMatch(msg.textContent, /\p{Script=Han}|\.\./u);
});

test('OBS setup warnings and saved connection errors follow locale changes without a second toast', async (t) => {
  t.after(() => I18n.setLocale('zh-TW'));
  const f = await fixture({ savedConnection: true, useBack: true, inputListReply: (n) => n === 3 ? false : undefined });
  await f.click();
  const msg = f.node('obs-ws-msg');
  I18n.setLocale('es');
  f.events['i18n:change']();
  assert.equal(msg.textContent, I18n.t('system.obsBackSourceListUnconfirmed'));
  await f.rejectSavedConnection();
  assert.match(msg.textContent, /contraseña de WebSocket es incorrecta.*Se detuvieron los reintentos automáticos/);
  assert.doesNotMatch(msg.textContent, /\p{Script=Han}/u);
  I18n.setLocale('zh-TW');
  f.events['i18n:change']();
  assert.match(msg.textContent, /WebSocket 密碼可能改過了/);
  assert.equal(f.toasts.length, 1);
});

test('a source in a group in this scene keeps the item, not a new copy at the top level', async () => {
  const existing = { ...browser(lyrics), sceneItemIndex: 2, sceneItemEnabled: false, sceneItemLocked: true };
  const f = await fixture({ contents: [group('Overlays'), browser(setlist)], groups: { Overlays: [existing] } });
  await f.click();
  assert.deepEqual(f.created(), []);
  assert.equal(f.count('GetGroupSceneItemList'), 1);
  assert.equal(f.count('SetInputSettings'), 2);
  assert.match(f.node('obs-ws-msg').textContent, /歌詞來源已更新/);
  assert.equal(f.toasts.at(-1)[1], 'success');
});

test('directly included source needs no group request; globally existing absent item is still added', async () => {
  const direct = await fixture({ contents: [browser(lyrics), browser(setlist), group('Overlays')] });
  await direct.click();
  assert.deepEqual(direct.created(), []);
  assert.equal(direct.count('GetSceneItemList'), 0);
  const absent = await fixture({ contents: [browser(setlist), group('Overlays')], groups: { Overlays: [browser('Different source')] } });
  await absent.click();
  assert.deepEqual(absent.created(), [lyrics]);
  assert.match(absent.node('obs-ws-msg').textContent, /歌詞來源已加入這個場景/);
  const newSource = await fixture({ available: [setlist] });
  await newSource.click();
  assert.equal(newSource.count('GetSceneItemList'), 0);
  assert.match(newSource.node('obs-ws-msg').textContent, /歌詞來源已建立/);
});

test('a failing group check does not mask a confirmed match in another group of the same scene', async () => {
  const f = await fixture({
    contents: [group('Retired group'), group('Overlays'), browser(setlist)],
    groups: { 'Retired group': null, Overlays: [browser(lyrics)] },
  });
  await f.click();
  assert.deepEqual(f.created(), []);
  assert.equal(f.count('GetGroupSceneItemList'), 2);
  assert.equal(f.toasts.at(-1)[1], 'success');
});

test('unknown group or scene list does not add an item or claim the setup is complete', async () => {
  for (const [failSceneList, groupItems] of [
    [false, null],
    [true, []],
    [false, [{ ...browser(lyrics), inputKind: 'image_source' }]],
  ]) {
    const f = await fixture({ contents: [group('Overlays'), browser(setlist)], groups: { Overlays: groupItems }, failSceneList });
    await f.click();
    assert.deepEqual(f.created(), []);
    assert.equal(f.count('SetInputSettings'), 1, 'already updated browser input settings, but no scene item was added');
    assert.equal(f.node('obs-ws-create').disabled, false);
    assert.match(f.node('obs-ws-msg').textContent, /已接受.+未新增.+OBS_SOURCE_GROUP_MEMBERSHIP_UNCONFIRMED/);
    assert.equal(f.toasts.at(-1)[1], 'warning');
    assert.deepEqual(f.warnings, [['[OBS] OBS_SOURCE_GROUP_MEMBERSHIP_UNCONFIRMED']]);
  }
});

test('the optional back source in a group is not reordered or duplicated', async () => {
  const f = await fixture({
    contents: [browser(lyrics), browser(setlist), group('Behind character')],
    groups: { 'Behind character': [browser(back)] },
    available: [lyrics, setlist, back],
    useBack: true,
  });
  await f.click();
  assert.deepEqual(f.created(), []);
  assert.equal(f.count('SetSceneItemIndex'), 0);
  assert.match(f.node('obs-ws-msg').textContent, /位置沒有變/);
});

test('unconfirmed group outcome includes the affected source in all six locales', () => {
  const rows = I18n.LOCALES.map(locale => I18n.catalogs[locale]['system.obsSourceGroupUnconfirmed']);
  assert.equal(new Set(rows).size, 6);
  for (const row of rows) assert.match(row, /\{name\}/);
});

test('unconfirmed rear input list does not create a localized duplicate; explicit retry reuses the confirmed name', async () => {
  const existing = I18n.catalogs['zh-TW']['system.obsLauncherBackSourceName'];
  const english = I18n.catalogs.en['system.obsLauncherBackSourceName'];
  for (const backName of [english, existing]) {
    for (const unconfirmed of [false, {}, { inputs: [{}] }]) {
      const f = await fixture({
        contents: [browser(lyrics), browser(setlist), browser(existing)],
        available: [lyrics, setlist, existing],
        useBack: true, backName, inputListReply: (n) => n === 3 ? unconfirmed : undefined,
      });
      await f.click();
      const first = f.calls.slice();
      assert.equal(first.filter(([type]) => type === 'GetInputList').length, 3, 'no additional query or retry');
      assert.deepEqual(first.filter(([type]) => type === 'CreateInput').map(([, p]) => p.inputName), [lyrics, setlist]);
      assert.deepEqual(first.filter(([type]) => type === 'SetInputSettings').map(([, p]) => p.inputName), [lyrics, setlist]);
      assert.deepEqual(f.created(), []);
      assert.equal(f.node('obs-ws-create').disabled, false);
      assert.equal(f.toasts.length, 1);
      assert.equal(f.toasts[0][1], 'warning');
      assert.equal(f.node('obs-ws-msg').textContent, f.toasts[0][0]);
      assert.doesNotMatch(f.toasts[0][0], /來源已就緒|OBS_SOURCE_GROUP_MEMBERSHIP_UNCONFIRMED/);

      await f.click();
      const retry = f.calls.slice(first.length);
      assert.deepEqual(retry.filter(([type]) => type === 'SetInputSettings').map(([, p]) => p.inputName), [lyrics, setlist, existing]);
      assert.deepEqual(f.created(), []);
      assert.equal(f.toasts.at(-1)[1], 'success');
      assert.equal(f.node('obs-ws-create').disabled, false);
    }
  }
});

test('a confirmed empty list allows the first rear source, while a front rejection still stops other work', async () => {
  const backName = I18n.catalogs.en['system.obsLauncherBackSourceName'];
  const complete = await fixture({ contents: [], available: [], useBack: true, backName, inputListReply: () => ({ inputs: [] }) });
  await complete.click();
  assert.deepEqual(complete.calls.filter(([type]) => type === 'CreateInput').map(([, p]) => p.inputName), [lyrics, setlist, backName]);
  assert.equal(complete.count('GetInputList'), 1);
  assert.equal(complete.toasts.at(-1)[1], 'success');

  const noRear = await fixture({ contents: [], available: [], useBack: false, inputListReply: () => false });
  await noRear.click();
  assert.deepEqual(noRear.calls.filter(([type]) => type === 'CreateInput').map(([, p]) => p.inputName), [lyrics, setlist]);
  assert.equal(noRear.count('GetInputList'), 0);
  assert.equal(noRear.toasts.at(-1)[1], 'success');

  const reject = await fixture({ rejectFront: true, available: [setlist], useBack: true, backName });
  await reject.click();
  assert.deepEqual(reject.calls.filter(([type]) => type === 'CreateInput').map(([, p]) => p.inputName), [lyrics]);
  assert.equal(reject.count('GetInputList'), 1);
  assert.equal(reject.toasts.at(-1)[1], 'warning');
  assert.match(reject.node('obs-ws-msg').textContent, /瀏覽器來源/);
});

test('rear-list warning acknowledges the two completed sources and asks for an explicit retry in six locales', () => {
  for (const [locale, expects] of Object.entries({
    'zh-TW': [/歌詞與歌單來源已設定/, /未變更後景/, /再按一次/],
    en: [/Lyrics and setlist sources are set up/, /left unchanged/, /again/],
    ja: [/歌詞とセットリストのソースは設定済み/, /変更していません/, /もう一度/],
    ko: [/가사와 세트리스트 소스는 설정/, /변경하지 않았/, /다시/],
    'zh-CN': [/歌词与歌单来源已设置/, /未更改后景/, /再按一次/],
  })) {
    const text = I18n.catalogs[locale]['system.obsBackSourceListUnconfirmed'];
    for (const exact of expects) assert.match(text, exact, locale);
  }
});
