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

function exportFixture(cards, { images = {}, desktop = false, cancel = false, failWrite = null } = {}) {
  const start = source.indexOf("  el('export').addEventListener('click', async");
  const stop = source.indexOf("  SocketClient.on('connection-change'", start);
  assert.ok(start >= 0 && stop > start);
  const controls = { open: { hidden: true }, choose: { checked: desktop } };
  const frames = [], messages = [], reads = [], writes = [];
  const plain = value => JSON.parse(JSON.stringify(value));
  const write = data => {
    if (data.id === failWrite) return { ok: false };
    writes.push(data.id);
    return { ok: true };
  };
  let click;
  const env = {
    activeCards: () => cards,
    updateActions() {},
    el: id => id === 'export' ? { addEventListener: (event, fn) => { assert.equal(event, 'click'); click = fn; } } : controls[id],
    desktop: desktop ? async (action, payload) => action === 'choose' ? { ok: !cancel, canceled: cancel } : write(payload) : null,
    request: async (action, data) => {
      if (action === 'export') return write(data);
      assert.equal(action, 'image');
      reads.push(data.id);
      const result = images[data.id];
      return typeof result === 'function' ? result() : result;
    },
    ChristmasCardArt: { async png(card, { signature, t }) {
      assert.ok(!card.signatureId || signature, 'never render an unsigned substitute for a historical signed card');
      frames.push({ id: card.id, signature: signature ?? null, number: t('number') });
      return 'inert-png';
    } },
    t: (k, v) => k === 'number' ? String(v.n) : k,
    message: (k, vars) => messages.push([k, plain(vars)]),
  };
  runInNewContext('let busy = false;\n' + source.slice(start, stop) + '\nthis.isBusy = () => busy;', env);
  return { click, isBusy: env.isBusy, controls, frames, messages, reads, writes };
}

const makeExportCards = (ids) => ids.map((signatureId, i) => ({
  id: String.fromCharCode(65 + i), date: '2099-01-02', number: i + 1, ...(signatureId ? { signatureId } : {}),
}));
const missingSignature = { ok: true, png: null };
const validSignature = { ok: true, png: 'inert-signature' };
const exportStatus = (f) => f.messages[f.messages.length - 1] ?? null;

test('card export with no missing original retains the existing success and order', async () => {
  const f = exportFixture(makeExportCards(['drawn', 'drawn', null]), { images: { drawn: validSignature } });
  await f.click();
  assert.deepEqual(f.writes, ['A', 'B', 'C']);
  assert.deepEqual(f.reads, ['drawn']);
  assert.deepEqual(f.frames.map(x => x.signature), ['inert-signature', 'inert-signature', null]);
  assert.deepEqual(exportStatus(f), ['exportedLocal', { n: 3, date: '2099-01-02' }]);
  assert.equal(f.isBusy(), false);
});

for (const position of [0, 1, 2]) {
  test(`confirmed absent original signature in card ${position + 1} does not stop the other cards`, async () => {
    const ids = ['drawn', null, null];
    ids[position] = 'missing';
    const cards = makeExportCards(ids);
    const before = JSON.stringify(cards);
    const f = exportFixture(cards, { images: { missing: missingSignature, drawn: validSignature } });
    await f.click();
    const expected = ['A', 'B', 'C'].filter((_, index) => index !== position);
    assert.deepEqual(f.writes, expected);
    assert.deepEqual(f.frames.map(x => x.id), expected);
    assert.deepEqual(f.frames.map(x => x.number), ['1', '2', '3'].filter((_, index) => index !== position));
    assert.deepEqual(exportStatus(f), ['exportSkippedMissingSignature', { n: 2, total: 3, skipped: 1 }]);
    assert.equal(JSON.stringify(cards), before);
    assert.equal(f.isBusy(), false);
  });
}

test('one missing original is looked up once per export, skips dependent cards, and can be restored before retry', async () => {
  const images = { missing: missingSignature };
  const f = exportFixture(makeExportCards(['missing', null, 'missing']), { images, desktop: true });
  await f.click();
  assert.deepEqual(f.reads, ['missing']);
  assert.deepEqual(f.writes, ['B']);
  assert.equal(f.controls.open.hidden, false);
  assert.deepEqual(exportStatus(f), ['exportSkippedMissingSignature', { n: 1, total: 3, skipped: 2 }]);
  images.missing = validSignature;
  await f.click();
  assert.deepEqual(f.reads, ['missing', 'missing']);
  assert.deepEqual(f.writes, ['B', 'A', 'B', 'C']);
  assert.deepEqual(exportStatus(f), ['exported', { n: 3, date: '2099-01-02' }]);
  assert.equal(f.isBusy(), false);
});

test('all originals missing means nothing was saved, with the exact skipped and total counts', async () => {
  const f = exportFixture(makeExportCards(['first', 'second', 'first']), {
    images: { first: missingSignature, second: missingSignature }, desktop: true,
  });
  await f.click();
  assert.deepEqual(f.reads, ['first', 'second']);
  assert.deepEqual(f.frames, []);
  assert.deepEqual(f.writes, []);
  assert.equal(f.controls.open.hidden, true);
  assert.deepEqual(exportStatus(f), ['exportSkippedMissingSignature', { n: 0, total: 3, skipped: 3 }]);
  assert.equal(f.isBusy(), false);
});

for (const [name, result] of [
  ['explicit read error', { ok: false }],
  ['unconfirmed reply', undefined],
  ['missing result field', { ok: true }],
  ['unknown null result', { png: null }],
  ['empty result string', { ok: true, png: '' }],
]) {
  test(`${name} still aborts export rather than skipping a card`, async () => {
    const f = exportFixture(makeExportCards([null, 'unavailable', null]), { images: { unavailable: result } });
    await f.click();
    assert.deepEqual(f.writes, ['A']);
    assert.deepEqual(f.frames.map(x => x.id), ['A']);
    assert.deepEqual(exportStatus(f), ['exportFailed', { n: 1, total: 3 }]);
    assert.equal(f.isBusy(), false);
  });
}

test('later write or read failure preserves interruption feedback even after a confirmed skip', async () => {
  for (const failWrite of ['B', null]) {
    const f = exportFixture(makeExportCards(['missing', failWrite ? null : 'error', null]), {
      images: { missing: missingSignature, error: { ok: false } }, failWrite,
    });
    await f.click();
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.frames.map(x => x.id), failWrite ? ['B'] : []);
    assert.deepEqual(exportStatus(f), ['exportInterruptedMissingSignature', { n: 0, total: 3, skipped: 1 }]);
    assert.equal(f.isBusy(), false);
  }
});

test('selecting no folder does not write or look up a signature, and releases the busy lock', async () => {
  const f = exportFixture(makeExportCards(['missing', null]), { cancel: true, desktop: true });
  await f.click();
  assert.deepEqual(f.reads, []);
  assert.deepEqual(f.writes, []);
  assert.equal(exportStatus(f), null);
  assert.equal(f.isBusy(), false);
});

test('reporting skipped signatures provides readable counts in all five languages', () => {
  const i18n = readFileSync(join(__dirname, '../public/js/i18n.js'), 'utf8');
  for (const key of ['exportSkippedMissingSignature', 'exportInterruptedMissingSignature']) {
    const prefix = `'christmas.cards.${key}': `;
    const line = i18n.split('\n').find(entry => entry.includes(prefix));
    assert.ok(line, key);
    const strings = JSON.parse(line.slice(line.indexOf(prefix) + prefix.length).replace(/,$/, ''));
    assert.equal(strings.length, 5);
    for (const value of strings) assert.deepEqual(value.match(/\{\w+\}/g).sort(), ['{n}', '{skipped}', '{total}']);
  }
});
