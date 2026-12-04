'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/app-obs-launcher.js'), 'utf8');

function fixture({ clipboard, fallback, enableSelection = true }) {
  const events = [], nodes = [], selected = [];
  const visible = { textContent: 'dummy-source' };
  const document = {
    body: {
      appendChild(node) { nodes.push(node); },
      removeChild(node) { nodes.splice(nodes.indexOf(node), 1); },
    },
    createElement() { return { select() {}, remove() { document.body.removeChild(this); } }; },
    execCommand: fallback,
    createRange() { return { selectNodeContents(node) { this.node = node; } }; },
  };
  const window = { getSelection: () => enableSelection ? { removeAllRanges() {}, addRange: range => selected.push(range.node) } : null };
  const i = source.search(/  (?:async )?function copyText\(/);
  const ctx = { navigator: { clipboard }, document, window, t: x => x, toast: (...args) => events.push(args) };
  vm.runInNewContext(source.slice(i, source.indexOf('  function render()', i)), ctx);
  return { events, nodes, selected, visible, copy: (shown = visible) => ctx.copyText('dummy-source', 'copied', shown) };
}

test('clipboard denial plus unsuccessful fallback selects visible source instead of reporting success', async () => {
  const p = fixture({ clipboard: { writeText: async () => { throw Error('blocked'); } }, fallback: () => false });
  await p.copy(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(p.events, [['system.obsLauncherCopySelected', 'warning']]);
  assert.deepEqual(p.selected, [p.visible]);
  assert.equal(p.nodes.length, 0);
});
test('a missing Clipboard API can fall back; unsupported paths show manual instructions', async () => {
  const f = fixture({ fallback: () => true });
  await f.copy();
  assert.deepEqual(f.events, [['copied', 'success']]);
  const p = fixture({ fallback: () => { throw Error('unavailable'); }, enableSelection: false });
  await p.copy();
  assert.deepEqual(p.events, [['system.obsLauncherCopyFailed', 'warning']]);
  assert.equal(p.nodes.length, 0);
});
test('successful modern clipboard writes still return success without DOM work', async () => {
  const pasted = [];
  const p = fixture({ clipboard: { writeText: async text => { pasted.push(text); } }, fallback: () => { throw Error('unused'); } });
  await p.copy(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(pasted, ['dummy-source']);
  assert.deepEqual(p.events, [['copied', 'success']]);
  assert.deepEqual(p.nodes, []);
});
