'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const src = readFileSync(path.join(__dirname, '../public/js/app-lyrics-timeline.js'), 'utf8');
const start = src.indexOf('  function prepTargetTrackId()');
const end = src.indexOf('  // options.keepOffset', start);
assert.ok(start >= 0 && end > start);

function panel() {
  const requests = [], applied = [], toasts = [];
  const target = { selected: 0 };
  const button = () => ({ addEventListener(_type, callback) { this.click = callback; } });
  const modal = { hidden: true, classList: { add() {}, remove() {} } };
  const textarea = { value: '', focus() {} };
  const dom = { lyricsPasteModal: modal, lyricsPasteTextarea: textarea, btnPasteLyrics: button(),
    lyricsPasteConfirm: button(), lyricsPasteCancel: button() };
  vm.runInNewContext(src.slice(start, end), {
    dom, state: { playlist: [{ id: 'A' }, { id: 'B' }], currentTrackIndex: 0 },
    AppShared: { prepTargetIndex: () => target.selected, showToast: (msg, tone) => toasts.push([msg, tone]) },
    tr: x => x,
    PinAuth: { fetchWithPin(url, options) {
      assert.equal(url, '/api/lyrics/paste');
      assert.equal(options.method, 'POST');
      return new Promise((resolve, reject) => requests.push({
        content: JSON.parse(options.body).content,
        resolve(data) { resolve({ json: async () => data }); },
        reject,
      }));
    } },
    applyManualLyrics: (id, lyrics) => applied.push([id, lyrics]),
  });
  const open = (index, content) => {
    target.selected = index;
    dom.btnPasteLyrics.click();
    textarea.value = content;
  };
  return { requests, applied, toasts, modal, textarea, open,
    submit: () => dom.lyricsPasteConfirm.click(), close: () => dom.lyricsPasteCancel.click() };
}

const parsed = lyrics => ({ success: true, lyrics, lineCount: 1, lyricsType: 'lrc', parsedLyrics: [] });

test('cancel while parsing a draft does not apply lyrics when the parse returns', async () => {
  const f = panel();
  f.open(0, 'first'); const operation = f.submit();
  f.close();
  f.requests[0].resolve(parsed('first'));
  await operation;
  assert.deepEqual(f.applied, []);
  assert.deepEqual(f.toasts, []);
  assert.equal(f.modal.hidden, true);
});

test('an older reply cannot replace a re-opened paste dialog or apply its draft', async () => {
  const f = panel();
  f.open(0, 'first'); const old = f.submit();
  f.close(); f.open(1, 'draft for B');
  f.requests[0].resolve(parsed('first'));
  await old;
  assert.equal(f.modal.hidden, false);
  assert.equal(f.textarea.value, 'draft for B');
  assert.deepEqual(f.applied, []);
  assert.deepEqual(f.toasts, []);
  const fresh = f.submit();
  f.requests[1].resolve(parsed('second'));
  await fresh;
  assert.deepEqual(f.applied, [['B', 'second']]);
  assert.equal(f.modal.hidden, true);
});

test('two submissions in the same dialog apply only the newer reply to the original target', async () => {
  const f = panel();
  f.open(0, 'one'); const one = f.submit();
  f.textarea.value = 'two'; const two = f.submit();
  assert.deepEqual(f.requests.map(x => x.content), ['one', 'two']);
  f.requests[1].resolve(parsed('two'));
  await two;
  f.requests[0].reject(new Error('late parse failure'));
  await one;
  assert.deepEqual(f.applied, [['A', 'two']]);
  assert.deepEqual(f.toasts.map(x => x[1]), ['success']);
});

test('a failed parse for the current request still shows its error', async () => {
  const f = panel();
  f.open(0, 'invalid'); const operation = f.submit();
  f.requests[0].resolve({ success: false, error: 'parse error' });
  await operation;
  assert.deepEqual(f.applied, []);
  assert.deepEqual(f.toasts, [['parse error', 'error']]);
  assert.equal(f.modal.hidden, true);
});
