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

function panelFixture({ clipboard, fallback, hidden = false, mismatch = false }) {
  const code = { textContent: mismatch ? 'outdated-obs' : 'actual-obs', getClientRects: () => hidden ? [] : [1] };
  const lan = { textContent: 'actual-lan', getClientRects: () => [1] };
  const focused = { isConnected: true, focus: () => { restoredFocus++; } };
  const events = [], nodes = [], selected = [];
  let restoredFocus = 0;
  const document = {
    activeElement: focused,
    body: { appendChild(node) { nodes.push(node); }, removeChild(node) { nodes.splice(nodes.indexOf(node), 1); } },
    createElement() { return { select() {}, remove() { document.body.removeChild(this); } }; },
    execCommand: fallback,
    createRange() { return { selectNodeContents(node) { this.node = node; } }; },
  };
  const context = {
    navigator: { clipboard }, document, dom: { obsUrl: code, lanInfoUrl: lan },
    window: { getSelection: () => ({ removeAllRanges() {}, addRange: range => selected.push(range.node.textContent) }) },
    t: key => key, buildObsUrl: () => 'actual-obs', markObsCopied: button => events.push(['success', button]),
    AppShared: { showToast: (...args) => events.push(args) },
  };
  const panel = fs.readFileSync(path.join(__dirname, '../public/js/app-style-sync.js'), 'utf8');
  const start = panel.indexOf('  async function copyPanelUrl(');
  const obs = start >= 0 ? start : panel.indexOf('  function copyObsUrl(');
  const remote = panel.indexOf('  function copyLanUrl(');
  vm.runInNewContext(panel.slice(obs, panel.indexOf('  function refreshAccessStatus', obs))
    + panel.slice(remote, panel.indexOf('  if (dom.lanInfoLoading)', remote)), context);
  return { events, nodes, selected, restoredFocus: () => restoredFocus,
    copyObs: () => context.copyObsUrl('obs'), copyLan: () => context.copyLanUrl('lan') };
}

test('panel OBS and LAN controls use the successful fallback when Clipboard API is absent', async () => {
  const f = panelFixture({ fallback: () => true });
  await f.copyObs();
  await f.copyLan();
  assert.deepEqual(f.events, [['success','obs'], ['success','lan']]);
  assert.equal(f.nodes.length, 0);
  assert.equal(f.restoredFocus(), 2);
});

test('panel denial selects the exact displayed URL, or instructs manual copy without claiming success', async () => {
  const clipboard = { writeText: async () => { throw Error('blocked'); } };
  for (const opts of [{}, { hidden: true }, { mismatch: true }]) {
    const f = panelFixture({ clipboard, fallback: () => false, ...opts });
    await f.copyObs();
    await f.copyLan();
    const canSelectObs = !opts.hidden && !opts.mismatch;
    assert.deepEqual(f.events, [[canSelectObs ? 'system.obsLauncherCopySelected' : 'system.obsLauncherCopyFailed', 'warning'],
      ['system.obsLauncherCopySelected', 'warning']]);
    assert.deepEqual(f.selected, canSelectObs ? ['actual-obs','actual-lan'] : ['actual-lan']);
    assert.equal(f.nodes.length, 0);
  }
});
