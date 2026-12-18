'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const I18n = require('../public/js/i18n');

const source = fs.readFileSync(require.resolve('../public/js/nav.js'), 'utf8');
const ids = ['environment', 'song', 'obs', 'websocket', 'twitch'];
const displayIds = [...ids.map((id) => 'guide-task-' + id), 'guide-checklist-progress'];

function setup() {
  const elements = new Map(displayIds.map((id) => {
    const attrs = new Map();
    const classes = new Set();
    const mark = {};
    return [id, {
      mark, classes, classList: { toggle: (name, on) => on ? classes.add(name) : classes.delete(name) },
      querySelector: () => mark, getAttribute: (key) => attrs.get(key) ?? null,
      setAttribute: (key, value) => attrs.set(key, value), removeAttribute: (key) => attrs.delete(key),
    }];
  }));
  const readiness = { control: true, ffmpeg: true, ytdlp: true, obsWebSocket: true };
  const checklist = { song: true, obs: true, twitch: true };
  const completeBtn = {};
  const context = { checklist, readiness, completeBtn, window: { I18n }, document: { getElementById: (id) => elements.get(id) } };
  const update = vm.runInNewContext(
    source.slice(source.indexOf('    function updateChecklist() {'), source.indexOf('    function setReadiness(')) + '\nupdateChecklist;',
    context,
  );
  return { readiness, checklist, update, completeBtn, elements, task: (id) => elements.get('guide-task-' + id) };
}

test('regressing a previously complete task restores its visible name for assistive technology', () => {
  I18n.setLocale('zh-TW', { persist: false, updateQuery: false });
  const ui = setup();
  ui.update();
  assert.ok(ui.task('obs').getAttribute('aria-label'));
  ui.checklist.obs = false;
  ui.readiness.ffmpeg = false;
  ui.readiness.obsWebSocket = false;
  ui.update();
  for (const id of ['obs', 'environment', 'websocket']) {
    assert.equal(ui.task(id).getAttribute('aria-label'), null);
    assert.equal(ui.task(id).classes.has('done'), false);
  }
  assert.equal(ui.task('obs').mark.textContent, '3');
  assert.equal(ui.completeBtn.disabled, true);
  assert.equal(ui.elements.get('guide-checklist-progress').textContent, '1 / 3');
});

test('completion labels use the real locale catalog and change without reconnecting', () => {
  const ui = setup();
  const expected = ["已加入第一首歌","The first song has been added","最初の曲が追加されました","첫 번째 노래가 추가되었습니다.","已加入第一首歌"];
  for (const [index, locale] of I18n.LOCALES.entries()) {
    I18n.setLocale(locale, { persist: false, updateQuery: false });
    ui.update();
    assert.equal(ui.task('song').getAttribute('aria-label'), expected[index]);
    assert.equal(ui.task('song').mark.textContent, '✓');
    assert.equal(ui.completeBtn.disabled, false);
  }
});

test('optional tasks can go offline and reconnect without changing required progress', () => {
  const ui = setup();
  ui.update();
  ui.checklist.twitch = false;
  ui.update();
  assert.equal(ui.task('twitch').getAttribute('aria-label'), null);
  assert.equal(ui.completeBtn.disabled, false);
  ui.checklist.twitch = true;
  ui.update();
  assert.ok(ui.task('twitch').getAttribute('aria-label'));
  assert.equal(ui.elements.get('guide-checklist-progress').textContent, '3 / 3');
});

test('a late guide reuses the controller registration snapshot without requesting full recovery too', () => {
  const handlers = new Map();
  const sent = [];
  const ui = setup();
  ui.checklist.song = ui.checklist.obs = false;
  const SocketClient = {
    connected: () => true,
    on(event, callback) { handlers.set(event, callback); },
    send(...args) { sent.push(args); },
  };
  const hooks = source.slice(source.indexOf("    SocketClient.on('state:sync'"), source.indexOf("    const refreshBtn = document.getElementById('guide-check-refresh')"));
  const late = source.indexOf('    if (SocketClient.connected()) {');
  const register = source.slice(late, source.indexOf('\n    }', late) + 6);
  vm.runInNewContext(hooks + register, { SocketClient, checklist: ui.checklist, updateChecklist: ui.update });
  assert.deepEqual(sent, [['client:type', 'controller']]);
  handlers.get('state:sync')({ playlist: [{ id: 'a' }] });
  handlers.get('client:counts')({ displays: 1 });
  assert.equal(ui.task('song').classes.has('done'), true);
  assert.equal(ui.task('obs').classes.has('done'), true);
  handlers.get('state:recovery')({ playlist: [] });
  assert.equal(ui.task('song').classes.has('done'), false);
  handlers.get('playlist:update')([{ id: 'b' }]);
  assert.equal(ui.task('song').classes.has('done'), true);
  assert.equal(sent.length, 1);
});
