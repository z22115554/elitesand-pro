'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync(require.resolve('../public/js/player-mode.js'), 'utf8');
function slice(start, end) {
  const a = code.indexOf(start), b = code.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a);
  return code.slice(a, b);
}
function fixture(items, keys) {
  let nowRenders = 0, sourceReads = 0;
  const nodes = keys.map((k) => ({ dataset: { statusKey: k } }));
  const ctx = {
    els: { list: { querySelectorAll: () => nodes } },
    currentListItems() { sourceReads++; return items; },
    known: new Map(), jobs: new Map(),
    t: (key, vars) => vars ? key + ':' + Object.values(vars).join(',') : key,
    fillStatus: (node, status) => { node.status = status; },
    renderNowState: () => { nowRenders++; },
  };
  const render = vm.runInNewContext(slice('  function statusFor(', '  function lyricTag(')
    + slice('  function renderStatuses(', '  async function playFromView(') + '\nrenderStatuses;', ctx);
  return { render, nodes, ctx, counts: () => ({ nowRenders, sourceReads }) };
}
test('download progress looks up a 2,000-song snapshot in one linear pass per update', () => {
  let reads = 0;
  const keys = Array.from({ length: 2000 }, (_, i) => 'song-' + i);
  const items = keys.map((key) => ({ get key() { reads++; return key; } }));
  const h = fixture(items, keys);
  h.ctx.jobs.set(keys[0], { phase: 'downloading', percent: 7 });
  h.render();
  assert.equal(h.nodes[0].status.text, 'playerMode.status.downloading:7');
  h.ctx.jobs.get(keys[0]).percent = 55;
  h.render();
  assert.equal(h.nodes[0].status.text, 'playerMode.status.downloading:55');
  assert.ok(reads <= keys.length * 10, 'row keys read ' + reads + ' times');
  assert.deepEqual(h.counts(), { nowRenders: 2, sourceReads: 2 });
});
test('keeps first duplicate data, renders fresh snapshots and keeps status fallback for old DOM rows', () => {
  const items = [{ key: 'same', status: 'ready' }, { key: 'same', status: 'blocked' }];
  const h = fixture(items, ['same', 'other']);
  h.ctx.jobs.set('other', { phase: 'waiting' });
  h.render();
  assert.equal(h.nodes[0].status.text, 'playerMode.status.ready');
  assert.equal(h.nodes[1].status.text, 'playerMode.status.waiting');
  items.shift();
  h.render();
  assert.equal(h.nodes[0].status.text, 'playerMode.status.blocked');
});
test('no visible status nodes means no snapshot lookup, but the now-playing status still refreshes', () => {
  const h = fixture([], []);
  h.render();
  assert.deepEqual(h.counts(), { nowRenders: 1, sourceReads: 0 });
});

test('a filtered row near the start does not read the rest of the queue', () => {
  const h = fixture([{ key: 'shown', status: 'ready' }, {
    get key() { assert.fail('unneeded queue entry was read'); },
  }], ['shown']);
  h.render();
  assert.equal(h.nodes[0].status.text, 'playerMode.status.ready');
});

test('download updates leave identical cells untouched, but paint each new node and each visible field', () => {
  const el = (tag, cls, text) => ({
    cls, text, setAttribute(key, value) { this[key] = value; },
    style: { setProperty(key, value) { this[key] = value; } },
  });
  const paint = vm.runInNewContext(slice('  function renderIndexCell(', '  function renderRow(')
    + '\nfillStatus;', { el });
  const cell = () => ({
    writes: 0, replaceChildren() { this.writes++; this.children = []; },
    append(child) { this.children.push(child); }, removeAttribute(key) { delete this[key]; },
  });
  const a = cell(), b = cell();
  const busy = { text: '41%', cls: 'is-busy', ring: 41 };
  paint(a, busy);
  const ring = a.children[0];
  paint(a, { ...busy });
  paint(b, { ...busy });
  assert.equal(a.writes, 1);
  assert.equal(a.children[0], ring);
  assert.notEqual(b.children[0], ring);
  assert.equal(b.children[0]['aria-hidden'], 'true');
  paint(a, { ...busy, ring: 42 });
  assert.equal(a.children[0].style['--pm-p'], '42%');
  paint(a, { ...busy, ring: 42, text: '下載中' });
  assert.equal(a.children[1].text, '下載中');
  paint(a, { ...busy, ring: 42, text: '下載中', cls: 'is-wait' });
  assert.equal(a.className, 'pm-row-s is-wait');
  const blocked = { text: 'Blocked', cls: 'is-blocked', title: 'first reason' };
  paint(a, blocked);
  paint(a, { ...blocked, title: 'new reason' });
  assert.equal(a.title, 'new reason');
  paint(a, { text: '', cls: '' });
  assert.equal(a.title, undefined);
  assert.equal(a.children.length, 0);
});
