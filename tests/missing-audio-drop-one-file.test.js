'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', 'public/js', file), 'utf8');
const source = read('missing-audio-recovery.js');
const core = read('missing-audio-core.js');
const settle = () => new Promise(resolve => setImmediate(resolve));

const original = new File(['fixture A'], 'original.wav', { type: 'audio/wav' });
const other = new File(['fixture B'], 'other.wav', { type: 'audio/wav' });

function fixture({ mismatch = false, confirm = true } = {}) {
  const live = { id: 'live', title: 'Live cue', audioMissing: true };
  const library = { id: 'library', title: 'Library cue', audioMissing: true };
  const listeners = new Map(), posts = [], toasts = [], fileListeners = new Map();
  let input, confirms = 0;
  const document = {
    createElement(tag) {
      const node = { style: {}, setAttribute() {}, opened: false,
        addEventListener(name, callback) { fileListeners.set(name, callback); },
        click() { node.opened = true; } };
      if (tag === 'input') input = node;
      return node;
    },
    head: { appendChild() {} }, body: { appendChild() {} },
    addEventListener(name, callback, capture) { if (capture) listeners.set(name, callback); },
    dispatchEvent() {}
  };
  const window = {
    I18n: { t: (key, vars) => vars?.title ? key + ':' + vars.title : key, translate: s => s },
    MediaLibraryItems: new Map([[library.id, library]]),
    PanelConfirm: { request: async () => { confirms++; return confirm; } }
  };
  const context = vm.createContext({
    document, window, self: window, FormData, AbortController, console,
    CustomEvent: class {}, setTimeout: () => 1, clearTimeout() {},
    AppShared: { state: { playlist: [live] }, showToast: (...args) => toasts.push(args) },
    PinAuth: { async fetchWithPin(url, { method, body }) {
      const files = body.getAll('file');
      assert.equal(method, 'POST');
      assert.equal(files.length, 1);
      const confirmed = body.get('confirmDurationMismatch') === '1';
      posts.push({ url, file: files[0], confirmed });
      if (mismatch && !confirmed) return { ok: false, status: 409, json: async () =>
        ({ code: 'DURATION_MISMATCH', previousDuration: 12, newDuration: 17 }) };
      return { ok: true, status: 200, json: async () =>
        ({ ok: true, restore: { filename: files[0].name, newDuration: 12 } }) };
    } }
  });
  vm.runInContext(core, context);
  vm.runInContext(source, context);
  function drop(surface, files, types = ['Files']) {
    const classes = new Set(surface === 'live' ? ['playlist-item', 'audio-missing']
      : surface === 'library' ? ['lib-row', 'lib-audio-missing'] : ['ordinary-upload-zone']);
    const track = surface === 'live' ? live : library;
    const row = { dataset: { id: track.id }, classList: classes, querySelector(selector) {
      return selector === '[data-missing-audio-track]' ? { dataset: { missingAudioTrack: track.id } } : null;
    } };
    row.classList.remove = key => classes.delete(key);
    const event = { dataTransfer: { types, files }, stopped: false, prevented: false,
      stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; },
      target: { closest(selector) {
        assert.equal(selector, '.playlist-item.audio-missing, .lib-row.lib-audio-missing');
        return classes.has('audio-missing') || classes.has('lib-audio-missing') ? row : null;
      } }
    };
    listeners.get('dragover')(event);
    event.stopped = event.prevented = false;
    listeners.get('drop')(event);
    return { event, highlighted: classes.has('ma-drop-target') };
  }
  return { live, library, input, api: window.MissingAudio, fileListeners, posts, toasts, drop, confirms: () => confirms };
}

for (const surface of ['live', 'library']) {
  test('a multi-file drop on one missing ' + surface + ' song changes nothing', async () => {
    const f = fixture();
    const { event, highlighted } = f.drop(surface, [other, original]);
    await settle();
    assert.equal(event.prevented, true);
    assert.equal(event.stopped, true, 'do not pass an ambiguous drop to the ordinary batch importer');
    assert.equal(highlighted, false);
    assert.deepEqual(f.posts, []);
    assert.equal(f[surface].audioMissing, true);
    assert.deepEqual(f.toasts, [['missingAudio.dropOneFile', 'warning']]);
  });

  test('an explicit single file still restores that missing ' + surface + ' song', async () => {
    const f = fixture();
    f.drop(surface, [original]);
    await settle();
    assert.deepEqual(f.posts, [{ url: '/api/library/' + surface + '/reattach', file: original, confirmed: false }]);
    assert.equal(f.confirms(), 0);
  });
}

test('ordinary batches, non-file drags, and empty drops keep their original behavior', async () => {
  const f = fixture();
  const ordinary = f.drop('ordinary', [original, other]).event;
  assert.equal(ordinary.stopped, false);
  assert.equal(ordinary.prevented, false);
  assert.deepEqual(ordinary.dataTransfer.files, [original, other]);
  assert.equal(f.drop('live', [], ['text/plain']).event.stopped, false);
  assert.equal(f.drop('live', []).event.stopped, true);
  await settle();
  assert.deepEqual(f.posts, []);
  assert.deepEqual(f.toasts, []);
});

test('the picker and existing duration confirmation or cancellation still handle one file', async () => {
  const picked = fixture();
  picked.api.pickFile(picked.live);
  assert.equal(picked.input.opened, true);
  assert.notEqual(picked.input.multiple, true);
  picked.input.files = [original];
  picked.fileListeners.get('change')();
  await settle();
  assert.equal(picked.posts[0].file, original);
  for (const confirm of [true, false]) {
    const f = fixture({ mismatch: true, confirm });
    f.drop('live', [original]);
    await settle();
    assert.equal(f.confirms(), 1);
    assert.deepEqual(f.posts.map(post => post.confirmed), confirm ? [false, true] : [false]);
  }
});

test('the drop guidance is available in the five installed UI languages', () => {
  const context = vm.createContext({ window: {} });
  vm.runInContext(read('i18n.js'), context);
  const i18n = context.window.I18n;
  const results = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].map(locale => {
    i18n.setLocale(locale, { persist: false, updateQuery: false });
    return i18n.t('missingAudio.dropOneFile');
  });
  assert(results.every(value => value && value !== 'missingAudio.dropOneFile'));
  assert.equal(new Set(results).size, 6);
});
