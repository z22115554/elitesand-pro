'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('public/js/library-add.js');
const allFormats = '.mp3, .flac, .wav, .m4a, .ogg, .aac, .wma';
const unsupportedKey = 'import.audioDropUnsupported';

class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.handlers = new Map();
    this.dataset = {};
    this.attributes = {};
    this.classes = new Set();
    this.classList = { add: value => this.classes.add(value), remove: value => this.classes.delete(value) };
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this.textContent = '';
  }
  setAttribute(key, value) { this.attributes[key] = value; }
  addEventListener(key, fn) { this.handlers.set(key, fn); }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); }
  replaceChildren() { this.children = []; }
  querySelector(selector) { return selector === '.lib-head' ? this.head : null; }
  insertAdjacentElement(_position, element) { this.inserted = element; }
}

function fixture() {
  const panel = new Element('section');
  panel.head = new Element('header');
  const calls = [];
  const toasts = [];
  let refreshed = 0;
  const app = {
    createYouTubeSourcePicker() { return { update() {} }; },
    getAudioUploadFailure(body) { return body.failed || ''; },
    showToast(message, tone) { toasts.push([JSON.parse(message), tone]); },
  };
  const t = (key, vars) => JSON.stringify({ key, ...vars });
  const document = {
    querySelector: () => panel,
    createElement: tag => new Element(tag),
    getElementById: id => id === 'lib-refresh' ? { click: () => { refreshed++; } } : null,
  };
  class FormData {
    constructor() { this.files = []; }
    append(key, file) { assert.equal(key, 'files'); this.files.push(file.name); }
  }
  const PinAuth = {
    fetchWithPin(url, options) {
      return new Promise((resolve) => calls.push({
        url, method: options.method, files: [...options.body.files],
        respond(body) { resolve({ json: async () => body }); },
      }));
    },
  };
  vm.runInNewContext(source, {
    document, window: { I18n: { t }, AppShared: app, addEventListener() {} },
    AppShared: app, PinAuth, FormData, AbortController,
  });

  const [row, status] = panel.head.inserted.children;
  const [, , folder, picker] = row.children;
  const drop = (files, types = ['Files']) => {
    let prevented = false;
    panel.handlers.get('drop')({
      preventDefault() { prevented = true; },
      dataTransfer: { types, files: files.map(name => ({ name, size: 100 })) },
    });
    return prevented;
  };
  return { calls, toasts, status, folder, picker, drop, refreshed: () => refreshed };
}

const tick = () => new Promise(resolve => setImmediate(resolve));
const message = s => JSON.parse(s.textContent);

test('the normal Songs Library drop target names supported types instead of staying empty or keeping an old success', async () => {
  const f = fixture();
  f.drop(['ordinary.WAV']);
  f.calls[0].respond({ success: true, tracks: [{}] });
  await tick();
  assert.equal(message(f.status).key, 'library.add.uploaded');
  assert.equal(f.drop(['voice.opus', 'recording.mp4']), true);
  assert.deepEqual(message(f.status), { key: unsupportedKey, count: 2, formats: allFormats });
  assert.equal(f.status.hidden, false);
  assert.equal(f.status.dataset.tone, 'error');
  assert.equal(f.status.attributes.role, 'status');
  assert.equal(f.status.attributes['aria-live'], 'polite');
  assert.equal(f.calls.length, 1);
  assert.equal(f.toasts.length, 0);
  assert.equal(f.folder.disabled, false);
  assert.equal(f.refreshed(), 1);
});

test('a mixed drop sends exactly the supported subset in original order and notices skipped count only once', async () => {
  const f = fixture();
  assert.equal(f.drop(['Demo.WAV', 'memo.opus', 'take.m4a', 'readme.txt']), true);
  const [req] = f.calls;
  assert.deepEqual([req.url, req.method, req.files], ['/api/upload', 'POST', ['Demo.WAV', 'take.m4a']]);
  assert.equal(f.status.dataset.tone, '');
  assert.equal(message(f.status).key, 'liveSlim.uploading');
  assert.deepEqual(f.toasts, [[{ key: unsupportedKey, count: 2, formats: allFormats }, 'warning']]);
  req.respond({ success: true, tracks: [{}, {}] });
  await tick();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(message(f.status), { key: 'library.add.uploaded', count: 2 });
  assert.equal(f.status.dataset.tone, 'ok');
  assert.equal(f.toasts.length, 1);
});

test('a type warning does not replace an active upload, its failed-file detail, or its failure result', async () => {
  const f = fixture();
  f.drop(['voice.aac', 'not-an-audio-file.doc']);
  const inProgress = f.status.textContent;
  assert.equal(f.drop(['voice.opus']), true);
  assert.equal(f.status.textContent, inProgress);
  assert.equal(f.calls.length, 1);
  f.calls[0].respond({ success: false, failed: JSON.stringify({ key: 'synthetic-error-detail' }) });
  await tick();
  assert.equal(message(f.status).key, 'import.uploadFailed');
  assert.equal(JSON.parse(message(f.status).message).key, 'synthetic-error-detail');
  assert.equal(f.toasts.length, 2);
  assert.equal(f.folder.disabled, false);
});

test('all allowed types still work, clean picker still posts, and text/empty drops remain no-ops', async () => {
  const f = fixture();
  assert.equal(f.drop(['listed.wav'], ['text/plain']), false);
  assert.equal(f.drop([]), true);
  assert.equal(f.calls.length, 0);
  assert.equal(f.status.hidden, true);
  assert.equal(f.picker.attributes.accept, allFormats.split(', ').join(','));
  const supported = allFormats.split(', ').map((ext, index) => index + ext.toUpperCase());
  assert.equal(f.drop(supported), true);
  assert.deepEqual(f.calls[0].files, supported);
  f.calls[0].respond({ success: true, tracks: supported.map(() => ({})) });
  await tick();
  f.picker.files = [{ name: 'chosen.flac' }];
  f.picker.handlers.get('change')();
  assert.deepEqual(f.calls[1].files, ['chosen.flac']);
  f.calls[1].respond({ success: true, tracks: [{}] });
  await tick();
  assert.equal(f.toasts.length, 0);
});

test('Songs Library unsupported type notice has five labels and a count/format without file identifiers', () => {
  const i18n = read('public/js/i18n.js');
  const match = i18n.split('\n').find(line => line.trim().startsWith("'import.audioDropUnsupported':"));
  assert.ok(match);
  const labels = [...match.matchAll(/'([^']*)'/g)].slice(1).map(entry => entry[1]);
  assert.equal(labels.length, 5);
  labels.forEach(label => {
    assert.match(label, /\{count\}/);
    assert.match(label, /\{formats\}/);
    assert.doesNotMatch(label, /\{(?:filename|name|path)\}/);
  });
});
