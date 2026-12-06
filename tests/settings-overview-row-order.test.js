'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../public/js/settings-slim.js'), 'utf8');
const from = source.indexOf('        // 需要處理的排前面');
const to = source.indexOf('        // 用 toggle', from);

function setup(ids) {
  const children = [];
  let moves = 0;
  let focused = null;
  const insert = (node, before) => {
    const oldIndex = children.indexOf(node);
    if (oldIndex >= 0) {
      children.splice(oldIndex, 1);
      if (focused === node) focused = null; // conservative model of a DOM move
    }
    children.splice(before === null ? children.length : children.indexOf(before), 0, node);
    moves++;
  };
  const overview = {
    get firstElementChild() { return children[0] ?? null; },
    insertBefore: insert,
    appendChild: (node) => insert(node, null),
  };
  const rows = ids.map((id) => ({
    id,
    node: {
      id,
      get nextElementSibling() { return children[children.indexOf(this) + 1] ?? null; },
    },
  }));
  return {
    arrange(ids = []) {
      vm.runInNewContext(source.slice(from, to), { rows, overview, todo: rows.filter((r) => ids.includes(r.id)) });
    },
    order: () => children.map(({ id }) => id),
    moves: () => moves,
    focus(id) { focused = rows.find((r) => r.id === id).node; },
    focusId: () => focused?.id,
  };
}

test('unchanged status does not move rows or drop a focused overview action', () => {
  const ui = setup(['obs', 'twitch', 'ffmpeg', 'update', 'pin', 'errors', 'ai', 'phone']);
  ui.arrange(['ffmpeg', 'pin']);
  ui.focus('twitch');
  const before = ui.moves();
  for (let i = 0; i < 50; i++) ui.arrange(['ffmpeg', 'pin']);
  assert.equal(ui.moves() - before, 0);
  assert.equal(ui.focusId(), 'twitch');
});

test('overview still moves newly actionable rows ahead in their original group order', () => {
  const ui = setup(['obs', 'twitch', 'ffmpeg', 'pin']);
  ui.arrange();
  assert.deepEqual(ui.order(), ['obs', 'twitch', 'ffmpeg', 'pin']);
  ui.arrange(['pin', 'twitch']);
  assert.deepEqual(ui.order(), ['twitch', 'pin', 'obs', 'ffmpeg']);
  ui.arrange(['obs']);
  assert.deepEqual(ui.order(), ['obs', 'twitch', 'ffmpeg', 'pin']);
});

test('an empty overview stays empty', () => {
  const ui = setup([]);
  ui.arrange();
  assert.deepEqual(ui.order(), []);
  assert.equal(ui.moves(), 0);
});
