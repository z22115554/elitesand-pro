'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '../public/js/app-christmas-cards.js'), 'utf8');

function fixture() {
  function node(tag) {
    return {
      tag, children: [], dataset: {}, value: '', textContent: '', events: {},
      get firstElementChild() { return this.children[0] ?? null; },
      get nextElementSibling() {
        return this.parent?.children[this.parent.children.indexOf(this) + 1] ?? null;
      },
      append(...children) { for (const child of children) this.insertBefore(child, null); },
      insertBefore(child, next) {
        child.remove();
        this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, child);
        child.parent = this;
      },
      replaceChildren(...children) {
        for (const child of [...this.children]) child.remove();
        this.append(...children);
      },
      addEventListener(type, handler) { this.events[type] = handler; },
      remove() {
        if (!this.parent) return;
        this.parent.children.splice(this.parent.children.indexOf(this), 1);
        this.parent = null;
      },
    };
  }
  const list = node('ul');
  let cards = [], locale = 'zh';
  const requests = [];
  const env = {
    document: { createElement: node },
    el: id => { assert.equal(id, 'list'); return list; },
    t: (key, params) => `${locale}:${key}${params?.n ?? ''}`,
    activeCards: () => cards,
    change: (action, payload) => requests.push([action, JSON.parse(JSON.stringify(payload))]),
  };
  const start = source.indexOf('  function button('), stop = source.indexOf('  function updateSignature(', start);
  assert.ok(start >= 0 && stop > start);
  runInNewContext(source.slice(start, stop), env);
  return {
    list, requests,
    render(next, language = 'zh') { cards = next; locale = language; env.renderList(); },
    editor(index = 0) { return list.children[index].children[1]; },
    save(index = 0) { return list.children[index].children[2].children[0]; },
    remove(index = 0) { return list.children[index].children[2].children[1]; },
    type(value, index = 0) { const editor = this.editor(index); editor.value = value; editor.events.input(); },
  };
}

const card = (id, line, n = 1) => ({ id, line, name: `name ${id}`, title: 'song', number: n });

test('a Christmas card refresh keeps the same unsaved editor while applying other cards', () => {
  const f = fixture();
  f.render([card('a', 'old A'), card('b', 'old B')]);
  f.type('unsaved A');
  const editor = f.editor();
  f.render([card('a', 'old A'), card('b', 'new B'), card('c', 'C')]);
  assert.equal(f.editor(), editor);
  assert.equal(f.editor().value, 'unsaved A');
  assert.equal(f.editor(1).value, 'new B');
  assert.equal(f.editor(2).value, 'C');
  assert.equal(f.save().disabled, false);
  assert.deepEqual(f.requests, []);
});

test('an explicit card save updates its saved baseline without discarding a newer draft', () => {
  const f = fixture();
  f.render([card('a', 'one')]);
  f.type('  two  ');
  f.save().events.click();
  f.type('three');
  f.render([card('a', 'two')]);
  assert.deepEqual(f.requests, [['edit', { id: 'a', line: 'two' }]]);
  assert.equal(f.editor().value, 'three');
  assert.equal(f.save().disabled, false);
  f.type(' two ');
  assert.equal(f.save().disabled, true);
  f.render([card('a', 'new from server')]);
  assert.equal(f.editor().value, 'new from server');
});

test('language changes keep local drafts and update controls including on reordered cards', () => {
  const f = fixture();
  f.render([card('a', 'old A'), card('b', 'old B', 2)]);
  f.type('not saved', 1);
  const editor = f.editor(1);
  f.render([card('b', 'old B', 2), card('a', 'old A')], 'ja');
  assert.equal(f.editor(0), editor);
  assert.equal(editor.value, 'not saved');
  assert.equal(f.list.firstElementChild.children[0].textContent, 'name b · song · ja:number2');
  assert.equal(f.save().textContent, 'ja:saveLine');
  f.remove().events.click();
  assert.deepEqual(f.requests, [['edit', { id: 'b', line: null }]]);
});

test('changing sessions removes old editors; drafts never become another card’s text', () => {
  const f = fixture();
  f.render([card('a', 'saved A')]);
  f.type('private draft A');
  const editor = f.editor();
  f.render([card('b', 'saved B')]);
  assert.equal(editor.parent.parent, null);
  assert.equal(f.editor().value, 'saved B');
  f.render([card('a', 'saved A')]);
  assert.notEqual(f.editor(), editor);
  assert.equal(f.editor().value, 'saved A');
  assert.deepEqual(f.requests, []);
});

test('the empty-list notice and cards without songs or numbers still render cleanly', () => {
  const f = fixture();
  f.render([]);
  assert.equal(f.list.firstElementChild.textContent, 'zh:emptyList');
  f.render([{ ...card('a', 'Greeting'), title: '', number: null }]);
  assert.equal(f.list.children.length, 1);
  assert.equal(f.list.firstElementChild.children[0].textContent, 'name a');
  f.render([], 'ja');
  assert.equal(f.list.children.length, 1);
  assert.equal(f.list.firstElementChild.textContent, 'ja:emptyList');
});
