'use strict';

// Local text input only: exercise the actual timeline edit handler with a
// neutral-string fixture. No audio, timing engine, or application services.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-lyrics-timeline.js'), 'utf8');
const start = source.indexOf('  function startTextEdit(');
const end = source.indexOf('  function commitTextEdit(');
assert.ok(start >= 0 && end > start);
assert.match(source, /<button class="lt-line-text"[^>]*data-lt-edit=/);
assert.match(source, /const editBtn = e\.target\.closest\('\[data-lt-edit\]'\);\s*if \(editBtn\) \{ startTextEdit\(Number\(editBtn\.dataset\.ltEdit\)\); return; \}/);
assert.match(source, /startTextEdit\(row\.id\);/);

function fixture(isNew = false) {
  const rowData = { line: { text: isNew ? '' : '原始文字' }, deleted: false, isNew };
  const commits = [];
  let removed = 0, currentElement = null, prevented = 0, stopped = 0;
  const document = {
    body: {},
    activeElement: null,
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(), dataset: {}, handlers: {}, isConnected: false,
        setAttribute() {},
        addEventListener(type, handler) { this.handlers[type] = handler; },
        focus() { document.activeElement = this; },
        select() {},
        replaceWith(next) {
          this.isConnected = false; next.isConnected = true; currentElement = next;
          if (document.activeElement === this) document.activeElement = document.body;
        },
      };
    },
  };
  currentElement = document.createElement('button');
  currentElement.isConnected = true;
  const row = { querySelector: selector => selector === '.lt-line-text' ? currentElement : null };
  const deps = {
    document, rowEl: () => row, rowById: () => removed ? null : rowData,
    LWT: () => ({}), ltTap: null, exitTap() { throw new Error('Unexpected mode change'); },
    T: key => key, tr: text => text, s2tText: text => text, lineOf: () => rowData.line,
    removeNewRow() {
      removed++; currentElement.isConnected = false; currentElement = null;
      document.activeElement = document.body;
    },
    commitTextEdit(_id, value) { commits.push(value); rowData.line.text = value; },
  };
  const edit = new Function(...Object.keys(deps), source.slice(start, end) + '\nreturn startTextEdit;')(...Object.values(deps));
  edit(1);
  const input = currentElement;
  return {
    input, commits, rowData,
    key(key, keyCode, isComposing = false) {
      input.handlers.keydown({
        key, keyCode, isComposing,
        preventDefault() { prevented++; }, stopPropagation() { stopped++; },
      });
    },
    blur() { input.handlers.blur(); },
    open: () => currentElement === input && input.isConnected,
    removed: () => removed, prevented: () => prevented, stopped: () => stopped,
  };
}

test('時間軸文字輸入：legacy IME Enter 不確認半成品，正常 Enter 才確認', () => {
  const f = fixture();
  f.input.value = '候選文字';
  f.key('Enter', 229);
  assert.equal(f.open(), true);
  assert.deepEqual(f.commits, []);
  assert.equal(f.prevented(), 0);
  f.input.value = '完成文字';
  f.key('Enter', 13);
  f.blur();
  assert.equal(f.open(), false);
  assert.deepEqual(f.commits, ['完成文字']);
  assert.equal(f.prevented(), 1);
});

test('時間軸文字輸入：legacy IME Escape 不取消新增空列，明確 Escape 才取消', () => {
  const f = fixture(true);
  f.input.value = '候選文字';
  f.key('Escape', 229);
  assert.equal(f.open(), true);
  assert.equal(f.removed(), 0);
  assert.deepEqual(f.commits, []);
  assert.equal(f.prevented(), 0);
  assert.equal(f.stopped(), 0);
  f.key('Escape', 27);
  assert.equal(f.open(), false);
  assert.equal(f.removed(), 1);
  assert.deepEqual(f.commits, []);
});

test('時間軸文字輸入：普通 composing 事件保留編輯器，正常 blur 確認', () => {
  const f = fixture();
  f.input.value = '候選文字';
  f.key('Enter', 13, true);
  f.key('Escape', 27, true);
  assert.equal(f.open(), true);
  assert.deepEqual(f.commits, []);
  assert.equal(f.prevented(), 0);
  assert.equal(f.stopped(), 0);
  f.input.value = '完成文字';
  f.blur();
  assert.equal(f.open(), false);
  assert.deepEqual(f.commits, ['完成文字']);
});

test('時間軸文字輸入：明確取消既有文字保留原值', () => {
  const f = fixture();
  f.input.value = '不採用';
  f.key('Escape', 27);
  assert.equal(f.open(), false);
  assert.deepEqual(f.commits, []);
  assert.equal(f.rowData.line.text, '原始文字');
  assert.equal(f.removed(), 0);
});
