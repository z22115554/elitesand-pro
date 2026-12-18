'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const vm = require('node:vm');
const H = require('../public/js/hotkeys');
const desktop = require('../electron/global-hotkeys');
const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const key = (code, mods = {}) => ({ code, key: '', ctrlKey: !!mods.ctrl, altKey: !!mods.alt, shiftKey: !!mods.shift, metaKey: !!mods.meta });

test('a visible EULA dialog blocks in-app hotkeys but hidden or absent gates do not', () => {
  const source = read('public/js/app-hotkeys.js');
  const start = source.indexOf('  function modalOpen() {');
  const end = source.indexOf('  function findInApp(', start);
  assert.ok(start >= 0 && end > start);
  let nodes = [];
  const document = {
    querySelectorAll(selector) {
      const rules = selector.split(',').map(rule => rule.trim());
      return nodes.filter(node => rules.includes(node.rule));
    },
  };
  const open = require('node:vm').runInNewContext(source.slice(start, end) + 'modalOpen;', { document });
  assert.equal(open(), false);
  const gate = { rule: '.eula-gate', hidden: false, getClientRects: () => [{}] };
  nodes = [gate];
  assert.equal(open(), true);
  gate.hidden = true;
  assert.equal(open(), false);
  gate.hidden = false;
  gate.getClientRects = () => [];
  assert.equal(open(), false);
  nodes = [{ rule: 'dialog[open]', hidden: false, getClientRects: () => [{}] }];
  assert.equal(open(), true);
});

test('defaults follow Spotify: space plays, Ctrl+arrows skip and change volume, Shift+arrows seek, media keys work globally', () => {
  const d = H.defaults();
  assert.equal(d.inApp['play-toggle'], 'Space');
  assert.equal(d.inApp.next, 'Ctrl+ArrowRight');
  assert.equal(d.inApp.prev, 'Ctrl+ArrowLeft');
  assert.equal(d.inApp['seek-forward'], 'Shift+ArrowRight');
  assert.equal(d.inApp['volume-up'], 'Ctrl+ArrowUp');
  assert.equal(d.inApp['mute-toggle'], 'Ctrl+Shift+ArrowDown');
  assert.equal(d.global['play-toggle'], 'MediaPlayPause');
  assert.deepEqual(H.globalAccelerators(d), { 'play-toggle': 'MediaPlayPause', next: 'MediaNextTrack', prev: 'MediaPreviousTrack' });
  for (const scope of H.SCOPES) {
    const used = Object.values(d[scope]).filter(Boolean);
    assert.equal(new Set(used).size, used.length, `${scope} 預設不可重複`);
    for (const combo of used) assert.equal(H.validate(combo, scope), null, `${scope} 預設 ${combo} 必須合法`);
  }
});

test('key events become stable combo strings by physical key, ignoring bare modifiers', () => {
  assert.equal(H.fromEvent(key('Space')), 'Space');
  assert.equal(H.fromEvent(key('KeyP', { meta: true, shift: true, alt: true, ctrl: true })), 'Ctrl+Alt+Shift+Meta+KeyP');
  assert.equal(H.fromEvent(key('ShiftLeft', { shift: true })), null, '只按修飾鍵還不算');
  assert.equal(H.fromEvent({ code: '', key: 'MediaPlayPause' }), 'MediaPlayPause', '媒體鍵 code 為空時看 key');
  assert.equal(H.parse('Shift+Ctrl+KeyA'), null, '修飾鍵順序錯就不合法');
  assert.equal(H.label('Ctrl+Shift+ArrowDown'), 'Ctrl + Shift + ↓');
  assert.equal(H.label('Meta+BracketRight'), 'Win + ]');
  assert.equal(H.label(''), '');
});

test('Space activates focused interactive tour buttons without toggling playback', () => {
  const vm = require('node:vm');
  let keydown;
  const calls = [];
  const dom = { btnPlay: { click: () => calls.push('play') }, btnNext: { click: () => calls.push('next') } };
  const document = {
    getElementById: () => null, querySelectorAll: () => [],
    addEventListener(name, fn) { if (name === 'keydown') keydown = fn; },
  };
  const window = { Hotkeys: H, AppShared: { dom }, addEventListener() {} };
  vm.runInNewContext(read('public/js/app-hotkeys.js'), { window, document, localStorage: { getItem: () => null } });
  const button = { tagName: 'BUTTON', closest: (selector) => selector === '#tour-root:not([hidden]) button' ? button : null };
  const press = (target, event = key('Space')) => keydown({
    ...event, target, preventDefault() { calls.push('prevent'); }, stopPropagation() { calls.push('stop'); },
  });
  press(button);
  press(button, { ...key('Space'), repeat: true });
  assert.deepEqual(calls, []);
  press(button, key('ArrowRight', { ctrl: true }));
  assert.deepEqual(calls.splice(0), ['prevent', 'stop', 'next']);
  press({ tagName: 'BUTTON', closest: () => null });
  assert.deepEqual(calls, ['prevent', 'stop', 'play']);
});

test('global shortcuts convert to Electron accelerators and must not steal normal typing', () => {
  assert.equal(H.toAccelerator('Ctrl+Alt+KeyP'), 'Ctrl+Alt+P');
  assert.equal(H.toAccelerator('Shift+Meta+Digit1'), 'Shift+Super+1');
  assert.equal(H.toAccelerator('MediaTrackNext'), 'MediaNextTrack');
  assert.equal(H.validate('Ctrl+Alt+KeyP', 'global'), null);
  assert.equal(H.validate('MediaPlayPause', 'global'), null);
  assert.equal(H.validate('F13', 'global'), null);
  assert.equal(H.validate('Space', 'global'), 'needsModifier');
  assert.equal(H.validate('Shift+KeyA', 'global'), 'needsModifier', 'Shift 不算，打大寫字母就會觸發');
  assert.equal(H.validate('F5', 'global'), 'needsModifier', 'F1–F12 常被遊戲使用');
  assert.equal(H.validate('Ctrl+IntlRo', 'global'), 'unsupported');
  assert.equal(H.validate('Escape', 'inApp'), 'reserved');
  assert.equal(H.validate('Ctrl+Escape', 'inApp'), null);
});

test('stored settings are repaired: unknown actions dropped, bad or duplicate keys unset, missing actions get defaults', () => {
  const fixed = H.normalize({
    inApp: { next: 'KeyN', prev: 'KeyN', 'play-toggle': 'Shift+Ctrl+X', bogus: 'KeyB' },
    global: { next: 'Space', prev: 'Ctrl+Alt+KeyP' },
  });
  assert.equal(fixed.inApp.next, 'KeyN');
  assert.equal(fixed.inApp.prev, '', '重複的組合只留第一個');
  assert.equal(fixed.inApp['play-toggle'], '', '格式壞掉改成未設定');
  assert.equal(fixed.inApp['seek-forward'], 'Shift+ArrowRight', '沒存的動作用預設');
  assert.equal('bogus' in fixed.inApp, false);
  assert.equal(fixed.global.next, '', '全域不能用單獨的空白鍵');
  assert.equal(fixed.global.prev, 'Ctrl+Alt+KeyP');
  assert.equal(H.conflict(fixed, 'inApp', 'KeyN', 'prev'), 'next');
  assert.equal(H.conflict(fixed, 'inApp', 'KeyN', 'next'), null);
});

test('single-key shortcuts never fire while typing in a field', () => {
  assert.equal(H.isTypingTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(H.isTypingTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(H.isTypingTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(H.isTypingTarget({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(H.isTypingTarget({ tagName: 'BUTTON' }), false);
});

<<<<<<< HEAD
test('Space leaves a focused playlist selection checkbox to the browser instead of toggling playback', () => {
  let keydown;
  const calls = [];
  const row = { tagName: 'INPUT', type: 'checkbox', classList: { contains: (name) => name === 'pi-select' } };
  const dom = {
    playlist: { contains: (el) => el === row },
    btnPlay: { click: () => calls.push('play') },
    btnNext: { click: () => calls.push('next') },
  };
  const document = {
    getElementById: () => null, querySelectorAll: () => [],
    addEventListener(name, fn) { if (name === 'keydown') keydown = fn; },
  };
  const window = { Hotkeys: H, AppShared: { dom }, addEventListener() {} };
  vm.runInNewContext(read('public/js/app-hotkeys.js'), { window, document, localStorage: { getItem: () => null } });
  const press = (target, event = key('Space')) => keydown({
    ...event, target, preventDefault() { calls.push('prevent'); }, stopPropagation() { calls.push('stop'); },
  });
  press(row);
  press(row, { ...key('Space'), repeat: true });
  assert.deepEqual(calls, []);
  press(row, key('ArrowRight', { ctrl: true }));
  assert.deepEqual(calls.splice(0), ['prevent', 'stop', 'next']);
  for (const target of [{ tagName: 'BODY' }, { tagName: 'BUTTON' }, { ...row }]) {
    press(target);
    assert.deepEqual(calls.splice(0), ['prevent', 'stop', 'play']);
  }
=======
const VOCALS_LEVEL = 'vk-separation-vocals-volume';
const VOCALS_RESTORE = 'vk-separation-vocals-hotkey-restore-percent';

function loadVocalsShortcut(storage, { unsupportedStorage = false } = {}) {
  const vm = require('node:vm');
  const listeners = new Map();
  const row = { hidden: false };
  const toasts = [];
  const slider = new EventTarget();
  const inputs = [];
  let dispatched = '';
  slider.defaultValue = '20';
  slider.max = '150';
  slider.value = storage.has(VOCALS_LEVEL) ? String(Math.round(Number(storage.get(VOCALS_LEVEL)) * 100)) : '20';
  // Existing playback listener consumes the same input event for labels, gain and persistence.
  slider.addEventListener('input', () => {
    inputs.push(slider.value);
    storage.set(VOCALS_LEVEL, String(Number(slider.value) / 100));
  });
  const document = {
    addEventListener: (type, fn) => listeners.set(type, fn),
    getElementById: id => id === 'separation-vocals-row' ? row : id === 'separation-vocals-volume' ? slider : null,
    querySelectorAll: () => [],
  };
  const localStorage = {
    getItem: name => storage.get(name) ?? null,
    setItem(name, value) {
      if (unsupportedStorage) throw new Error('do not persist');
      storage.set(name, value);
    },
    removeItem: name => storage.delete(name),
  };
  vm.runInNewContext(read('public/js/app-hotkeys.js'), {
    document, Event, localStorage, console, window: {
      Hotkeys: H, AppShared: { showToast: msg => toasts.push(msg) }, addEventListener() {},
    },
  });
  return { slider, row, inputs, toasts, press() {
    dispatched = '';
    listeners.get('keydown')({
      code: 'KeyJ', key: 'j', altKey: true, ctrlKey: true,
      preventDefault() { dispatched = 'prevented'; }, stopPropagation() {},
    });
    assert.equal(dispatched, 'prevented');
  }, set(n) {
    slider.value = String(n);
    slider.dispatchEvent(new Event('input'));
  } };
}
const vocalsBinding = () => new Map([
  [H.STORAGE_KEY, JSON.stringify({ inApp: { 'vocals-toggle': 'Ctrl+Alt+KeyJ' } })],
]);

test('an explicit original-vocal shortcut mute survives reload without re-enabling or amplifying the stem', () => {
  const storage = vocalsBinding();
  const before = loadVocalsShortcut(storage);
  before.set(37); before.press();
  assert.equal(storage.get(VOCALS_LEVEL), '0');
  assert.equal(before.slider.value, '0');
  const after = loadVocalsShortcut(storage);
  assert.deepEqual(after.inputs, [], 'mount never adjusts the stem');
  assert.equal(after.slider.value, '0');
  after.row.hidden = true;
  after.press();
  assert.equal(after.slider.value, '0', 'song with no separated stem cannot consume the restore');
  after.row.hidden = false;
  after.press();
  assert.deepEqual(after.inputs, ['37']);
  assert.equal(storage.get(VOCALS_LEVEL), '0.37');
  after.set(150); after.press();
  const full = loadVocalsShortcut(storage);
  full.press();
  assert.deepEqual(full.inputs, ['150']);
});

test('manual zero stays off and only an explicit shortcut press starts at the guide default', () => {
  const storage = vocalsBinding();
  const before = loadVocalsShortcut(storage);
  before.set(60); before.press();
  before.set(28); before.set(0);
  const after = loadVocalsShortcut(storage);
  assert.equal(after.slider.value, '0');
  assert.deepEqual(after.inputs, []);
  after.press();
  assert.deepEqual(after.inputs, ['20'], 'manual-zero is not a pending restore to 60 or 100 percent');
  after.set(24); after.press();
  const next = loadVocalsShortcut(storage);
  next.press();
  assert.deepEqual(next.inputs, ['24'], 'a newer deliberate volume is the new restore target');
});

test('invalid or unavailable restore persistence degrades without turning on original vocals at startup', () => {
  for (const bad of [null, '', '0', '-9', '151', '0x64', '30.5', 'Infinity', '35 percent']) {
    const storage = vocalsBinding();
    storage.set(VOCALS_LEVEL, '0');
    if (bad !== null) storage.set(VOCALS_RESTORE, bad);
    const app = loadVocalsShortcut(storage);
    assert.equal(app.slider.value, '0');
    assert.deepEqual(app.inputs, []);
    app.press();
    assert.deepEqual(app.inputs, ['20'], `unsafe restore ${bad}`);
  }
  const noWrites = vocalsBinding();
  const app = loadVocalsShortcut(noWrites, { unsupportedStorage: true });
  app.set(31); app.press(); app.press();
  assert.deepEqual(app.inputs, ['31', '0', '31'], 'in-page restore remains available if storage cannot write');
  app.press();
  const later = loadVocalsShortcut(noWrites);
  later.press();
  assert.deepEqual(later.inputs, ['20'], 'a restart without stored levels uses the default');
>>>>>>> 65d7c099 (fix: 重開後原唱熱鍵恢復先前音量 [skip ci])
});

test('the desktop side only registers known actions with safe accelerators, reports keys taken by other apps, and persists', () => {
  assert.deepEqual([...desktop.ACTION_IDS], [...H.ACTION_IDS], '主程序的動作清單必須跟面板一致');
  for (const accelerator of Object.values(H.globalAccelerators(H.defaults()))) assert.equal(desktop.isSafeAccelerator(accelerator), true);
  assert.equal(desktop.isSafeAccelerator('Ctrl+Alt+P'), true);
  assert.equal(desktop.isSafeAccelerator('A'), false, '單獨字母會搶走打字');
  assert.equal(desktop.isSafeAccelerator('Shift+A'), false);
  assert.equal(desktop.isSafeAccelerator('Ctrl+Ctrl+A'), false);
  assert.equal(desktop.isSafeAccelerator('CommandOrControl+Q; rm -rf'), false);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-hotkeys-'));
  try {
    const registered = new Map();
    const fired = [];
    const globalShortcut = {
      register(accelerator, fn) { if (accelerator === 'MediaNextTrack') return false; registered.set(accelerator, fn); return true; },
      unregisterAll() { registered.clear(); },
    };
    const hotkeys = desktop.createGlobalHotkeys({ globalShortcut, userDataPath: dir, onTrigger: (id) => fired.push(id) });
    hotkeys.start();
    const config = H.defaults();
    const state = hotkeys.set({ config, accelerators: { ...H.globalAccelerators(config), 'lyrics-hide': 'H', bogus: 'Ctrl+Alt+B' } });
    assert.deepEqual(state.results, { 'play-toggle': 'ok', next: 'taken', prev: 'ok' }, '不安全的、未知的動作不註冊；被佔用的回報 taken');
    registered.get('MediaPlayPause')();
    assert.deepEqual(fired, ['play-toggle']);

    const reloaded = desktop.createGlobalHotkeys({ globalShortcut, userDataPath: dir, onTrigger: () => {} });
    reloaded.start();
    assert.equal(reloaded.get().config.inApp.next, 'Ctrl+ArrowRight', '重開後讀回設定');
    assert.ok(registered.has('MediaPlayPause'), '啟動時就註冊，不用等面板');
    reloaded.stop();
    assert.equal(registered.size, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Space on the emergency-hide button keeps the native click instead of intercepting playback', () => {
  const vm = require('node:vm');
  function fixture({ play = 'Space', seek = 'Shift+ArrowRight' } = {}) {
    const handler = {};
    const click = [];
    const emergency = { tagName: 'BUTTON', click() { click.push('hide'); } };
    const elsewhere = { tagName: 'DIV' };
    const shared = {
      dom: { btnEmergency: emergency, btnPlay: { click() { click.push('play'); } } },
      seekBy(seconds) { click.push(seconds); },
    };
    vm.runInNewContext(read('public/js/app-hotkeys.js'), {
      document: {
        addEventListener: (type, fn) => { handler[type] = fn; },
        querySelectorAll: () => [],
        getElementById: () => null,
      },
      localStorage: { getItem: () => JSON.stringify({ inApp: { 'play-toggle': play, 'seek-forward': seek } }) },
      window: { Hotkeys: H, AppShared: shared, addEventListener() {} },
      console,
    });
    return { press(code, { focused = true, repeat = false, ...mods } = {}) {
      let intercepted = false;
      handler.keydown({
        ...key(code, mods), target: focused ? emergency : elsewhere, repeat,
        preventDefault() { intercepted = true; }, stopPropagation() {},
      });
      return intercepted;
    }, click };
  }
  const normal = fixture();
  assert.equal(normal.press('Space'), false, 'native button can handle the space key');
  assert.equal(normal.press('Space', { repeat: true }), false, 'leave the native key release semantics intact');
  assert.equal(normal.press('Enter'), false);
  assert.deepEqual(normal.click, [], 'no hotkey action from keydown on the emergency button');
  assert.equal(normal.press('Space', { focused: false }), true);
  assert.equal(normal.press('KeyH', { ctrl: true }), true);
  assert.deepEqual(normal.click, ['play', 'hide']);
  const rebound = fixture({ play: '', seek: 'Space' });
  assert.equal(rebound.press('Space'), true);
  assert.deepEqual(rebound.click, [5], 'a specifically rebound action still works while focused');
});

test('every action has a five-language name, and the panel can run every action', () => {
  const i18n = require('../public/js/i18n');
  for (const id of H.ACTION_IDS) {
    for (const locale of i18n.LOCALES) assert.ok(String(i18n.catalogs[locale][`hotkeys.action.${id}`] || '').trim(), `${locale} 缺少 hotkeys.action.${id}`);
  }
  for (const code of ['invalid', 'reserved', 'needsModifier', 'unsupported', 'conflict']) {
    for (const locale of i18n.LOCALES) assert.ok(i18n.catalogs[locale][`hotkeys.error.${code}`], `${locale} 缺少 hotkeys.error.${code}`);
  }
  const panel = read('public/js/app-hotkeys.js');
  const runBlock = panel.slice(panel.indexOf('const RUN = {'), panel.indexOf('};', panel.indexOf('const RUN = {')));
  // 快捷模板 1～20 由迴圈補進 RUN（每個號碼對應一個槽位）
  const templateLoop = panel.includes('for (let i = 0; i < 20; i += 1) RUN[`template-${i + 1}`] = () => applyTemplateSlot(i);');
  for (const id of H.ACTION_IDS) {
    if (/^template-\d+$/.test(id)) { assert.ok(templateLoop && Number(id.slice(9)) <= 20, `面板沒有實作 ${id}`); continue; }
    assert.ok(runBlock.includes(`'${id}':`) || runBlock.includes(`${id}:`), `面板沒有實作 ${id}`);
  }
});

test('the panel loads the card and scripts in order, and the desktop bridge is fixed and sender-checked', () => {
  const html = read('public/index.html');
  for (const id of ['hotkeys-card', 'hotkeys-table', 'hotkeys-reset', 'hotkeys-global-note', 'hotkeys-error']) assert.ok(html.includes(`id="${id}"`), `缺少 #${id}`);
  const order = ['/js/app-playback.js', '/js/app.js', '/js/hotkeys.js', '/js/app-hotkeys.js'].map((src) => html.indexOf(`<script src="${src}">`));
  assert.ok(order.every((index, i) => index > 0 && (i === 0 || index > order[i - 1])), `腳本順序不對：${order}`);

  const preload = read('electron/preload.js');
  assert.ok(preload.includes("ipcRenderer.invoke('elitesand:hotkeys-get')") && preload.includes("ipcRenderer.invoke('elitesand:hotkeys-set', payload)"));
  assert.ok(preload.includes("ipcRenderer.on('elitesand:hotkey', listener)"));
  const shell = read('electron/shell.js');
  for (const channel of ['elitesand:hotkeys-get', 'elitesand:hotkeys-set']) {
    const handler = shell.slice(shell.indexOf(`ipcMain.handle('${channel}'`));
    assert.ok(handler.slice(0, 200).includes('event?.sender !== window.webContents'), `${channel} 必須檢查 IPC 來源`);
  }
  assert.ok(shell.includes('globalHotkeys?.stop();'), '結束時要釋放全域快捷鍵');
  assert.ok(read('electron/main.js').includes('globalShortcut,'), 'main.js 要把 globalShortcut 交給 shell');
});

test('live-singing extras: align first line, pitch, restart, vocals and the shortcut list', () => {
  const d = H.defaults();
  assert.equal(d.inApp['align-first'], 'Period', '對齊第一句要能在聽到第一個字的瞬間按');
  assert.equal(d.inApp['pitch-up'], 'Alt+ArrowUp');
  assert.equal(d.inApp['pitch-down'], 'Alt+ArrowDown');
  assert.equal(d.inApp['pitch-reset'], 'Alt+Digit0');
  assert.equal(d.inApp['show-help'], 'Shift+Slash');
  assert.equal(d.inApp['vocals-toggle'], '', '只對分離人聲的歌有用，預設不綁');
  assert.equal(d.inApp['restart-track'], '');
  assert.equal(H.isInAppOnly('show-help'), true);
  assert.equal(H.normalize({ global: { 'show-help': 'Ctrl+Alt+KeyK' } }).global['show-help'], '', '快捷鍵一覽不能設成全域');
  assert.equal('show-help' in H.globalAccelerators({ global: { 'show-help': 'Ctrl+Alt+KeyK' } }), false);
  assert.deepEqual(desktop.sanitizeAccelerators({ 'show-help': 'Ctrl+Alt+K', 'align-first': 'Ctrl+Alt+A' }), { 'align-first': 'Ctrl+Alt+A' });
  const html = read('public/index.html');
  for (const id of ['offset-align', 'pitch-up', 'pitch-down', 'pitch-reset', 'separation-vocals-volume', 'separation-vocals-row']) {
    assert.ok(html.includes(`id="${id}"`), `快捷鍵要按的 #${id} 不見了`);
  }
});

test('歌詞偏移三個快捷鍵只觸發當前模式的控制，沒有播放器目標時不動直播', async () => {
  const actions = ['offset-plus', 'offset-minus', 'offset-reset'];
  const playerSelectors = ['[data-pm-offset="0.1"]', '[data-pm-offset="-0.1"]', '#pm-offset-reset'];
  const liveIds = ['offsetPlus01', 'offsetMinus01', 'offsetReset'];
  const fired = [];
  const button = (label) => ({ click: () => fired.push(label) });
  const live = Object.fromEntries(liveIds.map((id) => [id, button(id)]));
  const player = new Map(playerSelectors.map((s) => ['#player-mode-screen ' + s, button(s)]));
  let active = true;
  const window = { Hotkeys: H, AppShared: { dom: live }, PlayerMode: { isActive: () => active }, addEventListener() {} };
  const document = { getElementById: () => null, querySelector: (s) => player.get(s), addEventListener() {} };
  require('node:vm').runInNewContext(read('public/js/app-hotkeys.js'), { window, document, localStorage: { getItem: () => null }, console });
  const run = () => actions.forEach((action) => window.AppHotkeys.run(action));
  run();
  assert.deepEqual(fired.splice(0), playerSelectors);
  active = false;
  run();
  assert.deepEqual(fired.splice(0), liveIds);
  active = true;
  player.get('#player-mode-screen ' + playerSelectors[0]).disabled = true;
  player.delete('#player-mode-screen ' + playerSelectors[1]);
  run();
  assert.deepEqual(fired.splice(0), [playerSelectors[2]]);
  delete window.PlayerMode;
  run();
  assert.deepEqual(fired, liveIds, '沒有播放模式模組時維持原行為');
});
