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

test('a visible EULA dialog blocks in-app hotkeys but hidden or absent gates do not', async () => {
  const { document, dialogs, press, roles } = await vocalPanel();
  document.querySelectorAll = selector => {
    const rules = selector.split(',').map(rule => rule.trim());
    return dialogs.filter(node => rules.includes(node.rule));
  };
  function checkKeys(enabled) {
    assert.equal(press('ArrowRight', { shift: true }), enabled);
    const before = roles.length;
    assert.equal(press('KeyS', {}), enabled);
    assert.equal(roles.length, before + Number(enabled));
  }
  checkKeys(true);
  const gate = { rule: '.eula-gate', hidden: false, getClientRects: () => [{}] };
  dialogs.push(gate);
  checkKeys(false);
  gate.hidden = true;
  checkKeys(true);
  gate.hidden = false;
  gate.getClientRects = () => [];
  checkKeys(true);
  dialogs.push({ rule: 'dialog[open]', hidden: false, getClientRects: () => [{}] });
  checkKeys(false);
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

const vocalIds = ['vocal-talk', 'vocal-sing', 'vocal-auto'];

test('vocal roles are opt-in in both scopes and leave existing shortcuts intact', () => {
  const previous = H.normalize({ inApp: { next: 'KeyS' }, global: { 'lyrics-hide': 'Alt+KeyT' } });
  for (const scope of H.SCOPES) {
    for (const id of vocalIds) assert.equal(previous[scope][id], '');
  }
  assert.equal(H.conflict(previous, 'inApp', 'KeyS', 'vocal-sing'), 'next');
  assert.equal(H.conflict(previous, 'global', 'Alt+KeyT', 'vocal-talk'), 'lyrics-hide');
});

// 使用真正的兩端快捷鍵程式，僅替換 Electron 註冊、DOM 與人聲操作，不開麥克風。
async function vocalPanel({ bridge = true, platform = 'Win32', shell = true, taken } = {}) {
  const roles = [], buttons = [], dialogs = [];
  const registered = new Map();
  const keyListeners = new Set();
  let onTrigger, onClick;
  const config = H.normalize({
    inApp: { 'vocal-talk': 'Ctrl+Alt+KeyT', 'vocal-sing': 'KeyS', 'vocal-auto': 'Alt+KeyA' },
    global: { 'vocal-talk': 'Alt+KeyT', 'vocal-sing': 'Alt+KeyS', 'vocal-auto': 'Alt+KeyA' },
  });
  const host = desktop.createGlobalHotkeys({
    globalShortcut: {
      register(combo, fn) {
        if (combo === taken) return false;
        registered.set(combo, fn);
        return true;
      },
      unregisterAll() { registered.clear(); },
    },
    onTrigger: (id) => onTrigger(id),
  });
  host.set({ config, accelerators: H.globalAccelerators(config) });
  const table = {
    addEventListener(type, fn) { if (type === 'click') onClick = fn; },
    querySelector: (selector) => buttons.find(({ dataset: { action, scope } }) =>
      selector === `.hotkey-key[data-action="${action}"][data-scope="${scope}"]`),
    tBodies: [{
      set textContent(value) { if (!value) buttons.length = 0; },
      insertRow: () => ({ insertCell: () => ({ appendChild: (button) => buttons.push(button) }) }),
    }],
  };
  const document = {
    hasFocus: () => true,
    addEventListener(type, fn) { if (type === 'keydown') keyListeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'keydown') keyListeners.delete(fn); },
    getElementById: (id) => id === 'hotkeys-table' ? table : null,
    createElement: () => ({ dataset: {}, classList: { toggle() {}, add() {}, remove() {} } }),
    querySelectorAll: () => dialogs,
  };
  const window = {
    Hotkeys: H, AppShared: {}, navigator: { platform }, addEventListener() {},
    electronVocal: bridge ? { invoke() {} } : undefined,
    ElitesandShell: shell ? { hotkeys: { get: host.get, set: host.set, onTrigger(fn) { onTrigger = fn; } } } : undefined,
  };
  const localStorage = { getItem: () => JSON.stringify(config), setItem() {} };
  vm.runInNewContext(read('public/js/app-hotkeys.js'), { window, document, localStorage });
  await new Promise(setImmediate);
  window.VocalDesk = { switchRole: (role) => roles.push(role) };
  function record(action, scope) {
    const button = buttons.find((b) => b.dataset.action === action && b.dataset.scope === scope);
    onClick({ target: { closest: (selector) => selector === '.hotkey-key' ? button : null } });
  }
  function press(code, mods, extra) {
    let handled = false;
    const event = { ...key(code, mods), target: document.activeElement, ...extra, preventDefault() { handled = true; }, stopPropagation() {} };
    for (const listener of keyListeners) listener(event);
    return handled;
  }
  return { roles, buttons, dialogs, document, registered, press, record, panel: window.AppHotkeys };
}

test('recording vocal shortcuts guards against live triggers, rejects conflicts and releases previous keys', async () => {
  const { roles, registered, record, press, panel } = await vocalPanel();
  record('vocal-talk', 'global');
  registered.get('Alt+S')();
  press('KeyS', { alt: true });
  assert.equal(panel.getConfig().global['vocal-talk'], 'Alt+KeyT');
  assert.deepEqual(roles, []);
  press('KeyJ', { ctrl: true, alt: true });
  await new Promise(setImmediate);
  assert.equal(registered.has('Alt+T'), false);
  assert.equal(panel.getConfig().global['vocal-talk'], 'Ctrl+Alt+KeyJ');
  registered.get('Ctrl+Alt+J')();
  assert.deepEqual(roles, ['talk']);
});

test('binding labels prefer panel keys and fall back only to registered global shortcuts', async () => {
  const { record, press, panel } = await vocalPanel({ taken: 'Alt+S' });
  assert.equal(panel.getBindingLabel('vocal-talk'), 'Ctrl + Alt + T');
  assert.equal(panel.getBindingLabel('vocal-sing'), 'S');
  for (const id of ['vocal-talk', 'vocal-sing']) {
    record(id, 'inApp');
    press('Delete');
    await new Promise(setImmediate);
  }
  assert.equal(panel.getBindingLabel('vocal-talk'), 'Alt + T');
  assert.equal(panel.getBindingLabel('vocal-sing'), '');
  assert.equal(panel.getConfig().global['vocal-sing'], 'Alt+KeyS', '保留設定讓使用者修改');
  assert.equal(panel.getBindingLabel('restart-track'), '');
  assert.equal(panel.getBindingLabel('unknown'), '');
});

test('vocal role shortcuts switch directly, work with the desk open or closed, and avoid duplicate global triggers', async () => {
  const { roles, buttons, dialogs, registered, press, panel } = await vocalPanel();
  for (const id of vocalIds) {
    for (const scope of H.SCOPES) {
      const button = buttons.find((b) => b.dataset.action === id && b.dataset.scope === scope);
      assert.equal(button.textContent, H.label(panel.getConfig()[scope][id]));
    }
  }
  assert.equal(press('KeyT', { ctrl: true, alt: true }), true);
  dialogs.push({ id: 'vocal-desk', getClientRects: () => [{}] });
  assert.equal(press('KeyS'), true);
  press('KeyS', {}, { repeat: true });
  assert.equal(press('KeyA', { alt: true }), false);
  registered.get('Alt+A')();
  registered.get('Alt+T')();
  registered.get('Alt+S')();
  assert.deepEqual(roles, ['talk', 'sing', 'auto', 'talk', 'sing']);
  assert.equal(press('Space'), false, '混音視窗不可放行播放鍵');
  dialogs.push({ id: 'vx-confirm', getClientRects: () => [{}] });
  assert.equal(press('KeyS'), false);
  registered.get('Alt+T')();
  assert.equal(roles.length, 5, '其他對話框仍攔截人聲鍵');
});

test('focused role selectors permit modified role shortcuts and keep ordinary select keys', async () => {
  const { document, roles, registered, press } = await vocalPanel();
  for (const id of ['vx-role', 'vx-quick-role']) {
    document.activeElement = { tagName: 'SELECT', id };
    assert.equal(press('KeyT', { ctrl: true, alt: true }), true);
    assert.equal(press('KeyS'), false);
    registered.get('Alt+S')();
  }
  assert.deepEqual(roles, ['talk', 'sing', 'talk', 'sing']);
});

test('typing blocks even modified vocal shortcuts until the desktop loses focus', async () => {
  const { document, roles, registered, press } = await vocalPanel();
  for (const target of [{ tagName: 'INPUT' }, { tagName: 'SELECT' }, { tagName: 'TEXTAREA' }, { isContentEditable: true }]) {
    document.activeElement = target;
    assert.equal(press('KeyT', { ctrl: true, alt: true }), false);
    assert.equal(press('KeyS'), false);
    registered.get('Alt+S')();
  }
  assert.deepEqual(roles, []);
  document.hasFocus = () => false;
  registered.get('Alt+S')();
  assert.deepEqual(roles, ['sing']);
});

test('browsers, missing vocal bridges and unsupported desktops hide and ignore stored vocal shortcuts', async () => {
  for (const options of [{ shell: false, bridge: false }, { bridge: false }, { platform: 'MacIntel' }]) {
    const { roles, buttons, registered, panel, press } = await vocalPanel(options);
    assert.ok(buttons.some((b) => b.dataset.action === 'vocals-toggle'), '原唱人聲功能不受影響');
    assert.ok(!buttons.some((b) => vocalIds.includes(b.dataset.action)));
    assert.equal(panel.getBindingLabel('vocal-talk'), '');
    assert.equal(press('KeyS'), false);
    assert.equal(panel.run('vocal-talk'), false);
    if (options.shell !== false) registered.get('Alt+S')();
    assert.deepEqual(roles, []);
  }
});

test('repeats of the key that just recorded a shortcut do not execute it until a fresh press', () => {
  const vm = require('node:vm');
  const levels = [];
  const keys = new Set();
  const keyUps = new Set();
  const handlers = {};
  const buttons = new Map();
  const body = { insertRow: () => ({
    insertCell: () => ({ appendChild: (button) => {
      buttons.set(button.dataset.action + ':' + button.dataset.scope, button);
    } }),
  }) };
  const table = {
    tBodies: [body],
    addEventListener: (name, fn) => { handlers[name] = fn; },
    querySelector: (sel) => {
      const [, id, scope] = sel.match(/data-action="([^"]+)"\]\[data-scope="([^"]+)"/);
      return buttons.get(id + ':' + scope);
    },
  };
  const document = {
    getElementById: (id) => id === 'hotkeys-table' ? table : null,
    createElement: () => ({
      dataset: {}, classList: { toggle() {}, add() {}, remove() {} },
      closest(sel) { return sel === '.hotkey-key' ? this : null; },
    }),
    addEventListener: (name, fn) => { if (name === 'keydown') keys.add(fn); else if (name === 'keyup') keyUps.add(fn); },
    removeEventListener: (name, fn) => { if (name === 'keydown') keys.delete(fn); },
    querySelectorAll: () => [],
  };
  const window = { Hotkeys: H, AppShared: { adjustVolume: (delta) => levels.push(delta) }, addEventListener() {} };
  const context = { window, document, localStorage: { getItem: () => null, setItem() {} } };
  vm.runInNewContext(read('public/js/app-hotkeys.js'), context);
  const emit = (code, mods, repeat = false) => {
    const event = { ...key(code, mods), target: { tagName: 'BODY' }, repeat,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {},
    };
    for (const fn of [...keys]) fn(event);
    return event.defaultPrevented;
  };
  handlers.click({ target: buttons.get('volume-down:inApp') });
  emit('KeyJ', { alt: true });
  assert.equal(window.AppHotkeys.getConfig().inApp['volume-down'], 'Alt+KeyJ');
  assert.deepEqual(levels, []);
  assert.equal(emit('KeyJ', { alt: true }, true), true);
  emit('KeyJ', { alt: true }, true);
  assert.deepEqual(levels, [], 'the press that recorded the chord must not change volume');
  emit('ArrowUp', { ctrl: true }, true);
  assert.deepEqual(levels, [10], 'a different existing binding still repeats');
  handlers.click({ target: buttons.get('volume-up:inApp') });
  emit('KeyJ', { alt: true }, true);
  assert.equal(window.AppHotkeys.getConfig().inApp['volume-up'], 'Ctrl+ArrowUp');
  emit('KeyK', { alt: true });
  assert.equal(window.AppHotkeys.getConfig().inApp['volume-up'], 'Alt+KeyK');
  emit('KeyJ', { alt: true }, true);
  emit('KeyK', { alt: true }, true);
  assert.deepEqual(levels, [10], 'two held recording presses stay separate');
  for (const fn of keyUps) fn({ code: 'KeyJ' });
  emit('KeyJ', { alt: true });
  emit('KeyJ', { alt: true }, true);
  // If keyup was missed (e.g. the window lost focus), fresh keydown still resets the hold.
  emit('KeyK', { alt: true });
  emit('KeyK', { alt: true }, true);
  assert.deepEqual(levels, [10, -10, -10, 10, 10], 'a fresh press and its repeats behave normally');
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

test('Space on the public request postcard checkbox leaves the native choice and live playback alone', () => {
  assert.match(read('public/index.html'), /id="public-request-pending-list"/);
  assert.match(read('public/js/app-public-requests.js'), /<input type="checkbox" data-postcard-toggle/);
  const actions = [];
  const box = {
    tagName: 'INPUT', type: 'checkbox', disabled: false,
    matches(selector) {
      return selector === '#public-request-pending-list input[type="checkbox"][data-postcard-toggle]:enabled' && !this.disabled;
    },
  };
  let keydown;
  const document = {
    activeElement: box, getElementById: () => null, querySelectorAll: () => [],
    addEventListener(type, fn) { if (type === 'keydown') keydown = fn; },
  };
  const shared = { clickPlayFromControl: () => actions.push('play'), seekBy: n => actions.push(n) };
  function bind(inApp) {
    vm.runInNewContext(read('public/js/app-hotkeys.js'), {
      document, window: { Hotkeys: H, AppShared: shared, addEventListener() {} },
      localStorage: { getItem: () => JSON.stringify({ inApp }) },
    });
  }
  function press(code, target = box, repeat = false) {
    let prevented = false;
    keydown({ ...key(code), target, repeat, preventDefault() { prevented = true; }, stopPropagation() {} });
    return prevented;
  }
  bind();
  assert.equal(press('Space'), false);
  assert.equal(press('Space', box, true), false);
  assert.deepEqual(actions, []);
  document.activeElement = { tagName: 'DIV' };
  assert.equal(press('Space', document.activeElement), true);
  assert.equal(press('Space'), true, 'unfocused target');
  document.activeElement = box;
  box.disabled = true;
  assert.equal(press('Space'), true, 'disabled target');
  box.disabled = false;
  bind({ 'play-toggle': 'KeyP', 'seek-forward': 'Space' });
  assert.equal(press('KeyP'), true);
  assert.equal(press('Space'), true);
  assert.deepEqual(actions, ['play', 'play', 'play', 'play', 5]);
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

test('card theatre focused native buttons keep Space without disabling live or custom shortcuts', () => {
  const theatre = read('public/js/app-practice-cards.js');
  const layout = read('public/index.html');
  const nodes = new Map();
  const out = [];
  const handlers = {};
  let inside = true, hidden = false, inert = false, painted = true;
  const document = {
    activeElement: null, getElementById: () => null, querySelectorAll: () => [],
    addEventListener(type, fn, capture) { handlers[type] = fn; if (type === 'keydown') assert.equal(capture, true); },
  };
  const ui = (name) => nodes.get(name);
  for (const kind of ['flip', 'skip']) {
    const name = 'theatre-' + kind;
    assert.match(layout, new RegExp('<button id="pc-' + name + '"[^>]*type="button"'));
    const callbacks = {};
    nodes.set(name, {
      tagName: 'BUTTON', disabled: false,
      matches(selector) { return selector === '#pc-theatre button:enabled' && inside && !this.disabled; },
      closest(selector) { return selector === '[hidden], [inert]' && (hidden || inert) ? {} : null; },
      getClientRects: () => painted ? [{}] : [],
      focus() { document.activeElement = this; },
      addEventListener(type, fn) { callbacks[type] = fn; }, click() { callbacks.click(); },
    });
  }
  const window = {
    PracticeCardEngine: { flip() { out.push('flip'); }, skip() { out.push('skip'); } },
    Hotkeys: H, AppShared: { dom: { btnPlay: { click() { out.push('play'); } },
      btnEmergency: { click() { out.push('emergency'); } } }, seekBy(seconds) { out.push(seconds); } },
    addEventListener() {},
  };
  const focusStart = theatre.indexOf("if (mode === 'focus') ui('theatre-flip')");
  const bindStart = theatre.indexOf("  ui('theatre-flip')?.addEventListener('click'");
  assert.ok(focusStart > 0 && bindStart > 0);
  const focusLines = theatre.slice(focusStart).split('\n').slice(0, 2).join('\n');
  vm.runInNewContext(theatre.slice(bindStart).split('\n').slice(0, 2).join('\n'), { window, ui });
  const phase = mode => vm.runInNewContext(focusLines, { mode, ui });
  function bind(config) {
    vm.runInNewContext(read('public/js/app-hotkeys.js'), {
      document, window, console, localStorage: { getItem: () => config ? JSON.stringify(config) : null },
    });
  }
  function press(code, mods = {}, target = document.activeElement) {
    let prevented = false;
    handlers.keydown({ ...key(code, mods), target, repeat: !!mods.repeat,
      preventDefault() { prevented = true; }, stopPropagation() {} });
    return prevented;
  }
  bind();
  for (const [mode, name] of [['focus', 'flip'], ['opening', 'skip']]) {
    phase(mode);
    assert.equal(document.activeElement, ui('theatre-' + name));
    assert.equal(press('Space'), false);
    assert.equal(press('Space', { repeat: true }), false);
    assert.deepEqual(out, []);
    document.activeElement.click(); // Model the native button's one activation on release.
    assert.deepEqual(out.splice(0), [name]);
  }
  assert.equal(press('KeyH', { ctrl: true }), true);
  assert.deepEqual(out.splice(0), ['emergency']);
  const button = document.activeElement;
  for (const set of [v => { inside = !v; }, v => { hidden = v; }, v => { inert = v; },
    v => { painted = !v; }, v => { button.disabled = v; },
    v => { document.activeElement = v ? null : button; }]) {
    set(true);
    assert.equal(press('Space', {}, button), true);
    assert.deepEqual(out.splice(0), ['play']);
    set(false);
  }
  bind({ inApp: { 'play-toggle': 'KeyP', 'seek-forward': 'Space' } });
  assert.equal(press('KeyP'), true);
  assert.equal(press('Space'), true);
  assert.deepEqual(out, ['play', 5]);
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

function seekModeFixture() {
  const { runInNewContext } = require('node:vm');
  const src = read('public/js/player-mode.js');
  const slice = (first, last) => {
    const start = src.indexOf(first), end = src.indexOf(last, start + first.length);
    assert.ok(start >= 0 && end > start, first);
    return src.slice(start, end);
  };
  const hits = [], keys = {}, events = {}, fired = [];
  const win = { Hotkeys: H, AppShared: { seekBy: (delta) => hits.push(delta) }, addEventListener() {} };
  const document = { querySelectorAll: () => [], getElementById: () => null, addEventListener: (name, handler) => { keys[name] = handler; } };
  const localStorage = { getItem: () => null };
  const node = () => ({ style: { setProperty() {} }, addEventListener: (name, handler) => { events[name] = handler; } });
  const seek = node();
  const context = {
    window: win, document, localStorage, mode: 'player', audio: { currentTime: 11, duration: 12, paused: false },
    now: { key: 'one' }, loadedKey: 'one', audioReady: true, startPending: null,
    audioGeneration: 1, seeking: false, seekGesture: null, els: { seek, timeCur: node(), timeTotal: node() },
    state: { queue: { currentKey: 'one' }, playback: { outputSocketId: 'out' } },
    SocketClient: { getId: () => 'out', send: (name, payload) => fired.push({ name, ...payload }) },
    setTimeout, fmtTime: String, console,
  };
  let switching = false;
  context.switcher = { pending: () => switching };
  runInNewContext(slice('  function ownsOutput()', '  function shouldOpenOutput()')
    + slice('  function renderProgress()', "  els.play.addEventListener")
    + slice('  function canAlignCurrentLine()', '  function renderAlignAvailability()')
    + slice('  window.PlayerMode = Object.freeze({', '}());'), context);
  runInNewContext(read('public/js/app-hotkeys.js'), { window: win, document, localStorage, console });
  return { context, fired, hits, events, win, seek, pending: (value) => { switching = value; },
    press(code, extra = {}) {
      let consumed = 0;
      keys.keydown({ ...key(code, { shift: true }), target: { tagName: 'DIV' },
        preventDefault() { consumed++; }, stopPropagation() {}, ...extra });
      return consumed;
    },
  };
}

test('Shift+arrows seek only the active player transport and update the matching slider and display', () => {
  const f = seekModeFixture();
  assert.equal(f.press('ArrowRight'), 1);
  assert.equal(f.context.audio.currentTime, 12);
  assert.equal(f.seek.value, '120');
  assert.equal(f.press('ArrowLeft'), 1);
  assert.equal(f.context.audio.currentTime, 7);
  assert.deepEqual(f.fired, [
    { name: 'player:seek', key: 'one', time: 12 },
    { name: 'player:sync', key: 'one', currentTime: 12, duration: 12, seeking: true },
    { name: 'player:seek', key: 'one', time: 7 },
    { name: 'player:sync', key: 'one', currentTime: 7, duration: 12, seeking: true },
  ]);
  assert.deepEqual(f.hits, []);
  f.context.mode = 'live';
  f.press('ArrowRight'); f.press('ArrowLeft');
  assert.deepEqual(f.hits, [5, -5]);
  assert.equal(f.context.audio.currentTime, 7);
  delete f.win.PlayerMode;
  f.press('ArrowRight');
  assert.deepEqual(f.hits, [5, -5, 5], 'legacy live-only page keeps its normal action');
});

test('While switching, loading, editing, on another panel, or dragging, seek cannot move the wrong audio', () => {
  for (const prepare of [
    f => f.pending(true),
    f => { f.context.mode = 'live'; f.pending(true); },
    f => { f.context.audioReady = false; },
    f => { f.context.startPending = {}; },
    f => { f.context.state.queue.currentKey = 'next'; },
    f => { f.context.now = { key: 'next' }; },
    f => { f.context.state.playback.outputSocketId = 'other-panel'; },
    f => { f.context.audio.duration = NaN; },
    f => { f.win.PlayerMode = { isActive: () => true }; },
  ]) {
    const f = seekModeFixture();
    prepare(f);
    f.press('ArrowRight');
    assert.equal(f.context.audio.currentTime, 11);
    assert.deepEqual(f.fired, []);
    assert.deepEqual(f.hits, []);
  }

  const f = seekModeFixture();
  assert.equal(f.press('ArrowRight', { target: { tagName: 'INPUT', type: 'text' } }), 0);
  assert.equal(f.press('ArrowRight', { isComposing: true }), 0);
  f.events.pointerdown({ pointerId: 1, button: 0, isPrimary: true });
  f.seek.value = '50';
  f.events.input();
  f.press('ArrowRight');
  assert.equal(f.context.audio.currentTime, 11);
  assert.equal(f.seek.value, '50');
  f.events.change();
  assert.equal(f.context.audio.currentTime, 5);
  assert.deepEqual(f.fired.map(e => e.name), ['player:seek', 'player:sync']);
  assert.deepEqual(f.hits, []);

  // A prior audio generation no longer owns this drag after the latest source is ready.
  f.context.audioGeneration++;
  f.context.seekGesture = { generation: f.context.audioGeneration - 1, pointerId: 2 };
  f.context.audio.paused = true;
  f.press('ArrowRight');
  assert.equal(f.context.audio.currentTime, 10);
  assert.equal(f.context.audio.paused, true);
});
