'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const i18n = require('../public/js/i18n');

const source = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');

function fixture() {
  const add = [];
  const selected = [];
  const notices = [];
  const events = [];
  const form = { hidden: false, setAttribute(k, v) { this[k] = v; } };
  const name = { value: '測試歌單', focus() {} };
  const submit = { disabled: false };
  const fromQueue = { disabled: false };
  const context = {
    newForm: form, newNameInput: name, newSubmitBtn: submit, newFromQueueBtn: fromQueue,
    savedPlaylists: [],
    requestAnimationFrame: (fn) => fn(),
    SocketClient: { sendWithCallback(...args) { events.push(args[0]); if (args[0] === 'savedPlaylists:create') add.push(args); } },
    window: { VKState: { getPlaylistIds: () => ['test-song'] } },
    toast: (msg, type) => notices.push([msg, type]),
    tx: (key) => key,
    playlistError: () => 'rejected',
    refreshSavedPlaylists: () => events.push('savedPlaylists:get'),
    setActivePlaylist: (id) => selected.push(id),
  };
  vm.runInNewContext(source.slice(source.indexOf('  function showNewForm('), source.indexOf('  function renamePlaylist(')), context);
  return { form, name, submit, fromQueue, events, add, selected, notices, context };
}

test('both create buttons share one pending request; success enables the next intentional create', () => {
  const f = fixture();
  f.context.createPlaylist(false);
  f.context.createPlaylist(true);
  f.context.createPlaylist(false);
  assert.equal(f.add.length, 1);
  assert.equal(f.submit.disabled, true);
  assert.equal(f.fromQueue.disabled, true);
  assert.equal(f.name.readOnly, true);
  assert.equal(f.form['aria-busy'], 'true');
  assert.equal(f.add[0][1].trackIds.length, 0);
  f.add[0][2]({ ok: true, playlist: { id: 'created', name: f.name.value, trackIds: [] } });
  assert.deepEqual(f.selected, ['created']);
  assert.equal(f.form.hidden, true);
  assert.equal(f.submit.disabled, false);
  assert.equal(f.fromQueue.disabled, false);
  assert.equal(f.name.readOnly, false);
  assert.equal(f.form['aria-busy'], 'false');
  f.context.showNewForm(true);
  f.name.value = '第二份歌單';
  f.context.createPlaylist(true);
  assert.equal(f.add.length, 2);
  assert.equal(f.add[1][1].trackIds[0], 'test-song');
});

test('timeout preserves the name, refreshes the list and does not retry the create', () => {
  const f = fixture();
  f.context.createPlaylist(true);
  f.context.showNewForm(false);
  f.context.showNewForm(true);
  assert.equal(f.name.value, '測試歌單');
  f.add[0][2](null, { code: 'TIMEOUT' });
  assert.deepEqual(f.events, ['savedPlaylists:create', 'savedPlaylists:get']);
  assert.deepEqual(f.notices, [['library.playlists.createUnconfirmed', 'warning']]);
  assert.equal(f.form.hidden, false);
  assert.equal(f.submit.disabled, false);
  assert.equal(f.name.value, '測試歌單');
});

test('explicit rejection or unsent request releases both actions without altering the name', () => {
  for (const [ack, error] of [[{ ok: false, error: 'too_many_playlists' }], [null, { code: 'DISCONNECTED' }]]) {
    const f = fixture();
    f.context.createPlaylist(false);
    f.add[0][2](ack, error);
    assert.deepEqual(f.events, ['savedPlaylists:create']);
    assert.equal(f.form.hidden, false);
    assert.equal(f.name.value, '測試歌單');
    assert.equal(f.fromQueue.disabled, false);
    f.context.createPlaylist(true);
    assert.equal(f.add.length, 2);
  }
});

test('both create notices have translations in all five supported locales', () => {
  for (const locale of i18n.LOCALES) {
    i18n.setLocale(locale, { persist: false });
    for (const suffix of ['createNotSent', 'createUnconfirmed']) {
      const key = 'library.playlists.' + suffix;
      assert.ok(i18n.t(key));
      assert.notEqual(i18n.t(key), key);
    }
  }
});

test('收藏歌單行內改名：Enter 或 Escape 選字不會送出、取消或吃掉輸入法按鍵', () => {
  const rename = source.slice(source.indexOf('  function renamePlaylist('), source.indexOf('  async function deletePlaylist('));
  for (const key of ['Enter', 'Escape']) {
    for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
      const handlers = {}, sent = [];
      let paints = 0;
      const input = { focus() {}, select() {}, addEventListener(name, fn) { handlers[name] = fn; } };
      const ctx = {
        getActivePlaylist: () => ({ id: 'a', name: '原歌單' }),
        chipsEl: { querySelector: () => ({ replaceWith() {} }) },
        CSS: { escape: (id) => id }, document: { createElement: () => input },
        renderPlaylistChips() { paints++; },
        SocketClient: { sendWithCallback(event, data) { sent.push([event, data.id, data.name]); } },
      };
      vm.runInNewContext(rename + '\nrenamePlaylist();', ctx);
      input.value = '夏夜ㄓㄨ';
      handlers.keydown({ key, ...ime, preventDefault() { assert.fail('組字鍵應交給輸入法'); } });
      assert.equal(paints, 0);
      assert.deepEqual(sent, []);
      input.value = '夏夜主題';
      handlers.keydown({ key, preventDefault() {} });
      handlers.blur();
      assert.deepEqual(sent, key === 'Enter' ? [['savedPlaylists:rename', 'a', '夏夜主題']] : []);
      assert.equal(paints, key === 'Escape' ? 1 : 0);
    }
  }
});
