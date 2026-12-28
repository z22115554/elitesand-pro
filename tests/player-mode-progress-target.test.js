'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, '../public/js/player-mode.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = (text, start, end) => {
  const i = text.indexOf(start);
  const j = text.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return text.slice(i, j);
};

function fixture(code, rows = 40) {
  const queueCode = [
    cut(code, '  function ensureDownload(', '  // ═══════════════════════ 伺服器事件'),
    cut(code, '  function statusFor(', '  function lyricTag('),
    cut(code, '  const statusPaints', "  /** source='rec'"),
    cut(code, '  function renderStatuses(', '  async function playFromView('),
  ].join('\n');
  const key = 'yt:row-11', lookup = new Map(), requests = [];
  const items = Array.from({ length: rows }, (_, i) => ({ key: 'yt:row-' + i, status: 'ready' }));
  let activeRows = items, nodes, nowKey = key, locale = 'en';
  const counters = { visits: 0, queries: 0, projections: 0, now: 0, writes: 0 };
  const node = (tag = 'span', cls = '', label = '') => ({
    tag, cls, label, children: [], style: { setProperty(k, v) { this[k] = v; } },
    attrs: {}, setAttribute(k, v) { this.attrs[k] = v; },
    append(x) { this.children.push(x); },
    replaceChildren() { counters.writes++; this.children = []; },
    removeAttribute(k) { delete this[k]; },
  });
  const recreate = (visible = activeRows) => {
    nodes = visible.map(item => ({ ...node(), dataset: { statusKey: item.key } }));
  };
  recreate();
  const defer = () => {
    let resolve;
    const promise = new Promise(r => { resolve = r; });
    return { resolve, promise };
  };
  const context = {
    jobs: new Map(), mode: 'player', AbortController,
    view: { kind: 'queue', id: null, query: '' },
    currentListItems() { counters.projections++; return activeRows; },
    known: { get(k) { counters.visits++; return lookup.get(k); } },
    get now() { return nowKey ? { key: nowKey } : null; },
    renderNowState() { counters.now++; },
    CSS: { escape: k => k.replace(/:/g, '\\:') },
    t: (msg, vars) => locale + ':' + msg + (vars ? ':' + Object.values(vars).join(',') : ''),
    el: node,
    window: { AppShared: { queueYouTubeImport(_url, options) {
      const gate = defer();
      requests.push({ options, ...gate });
      return gate.promise;
    } } },
    els: { list: { querySelectorAll(selector) {
      counters.queries++;
      if (selector === '[data-status-key]') return nodes;
      if (selector === '.pm-row-s.is-busy, .pm-row-s.is-wait') return nodes.filter(n => /is-busy|is-wait/.test(n.className));
      const match = selector.match(/^\[data-status-key="([^"]+)"\]$/);
      assert.ok(match, selector);
      return nodes.filter(n => n.dataset.statusKey === match[1].replace(/\\:/g, ':'));
    } } },
  };
  const api = new Function('scope', 'with(scope) {\n' + queueCode +
    '\nreturn {ensureDownload, cancelJobs, renderStatuses};\n}')(context);
  return {
    key, now: k => { nowKey = k; }, lookup, counters, requests,
    start: (id = key) => api.ensureDownload({ key: id, title: 'fixture', url: 'inert:track' }),
    repaint: () => api.renderStatuses(),
    cancel: () => api.cancelJobs(new Set()),
    update(percent, request = requests.at(-1)) { request.options.onUpdate({ status: 'active', percent }); },
    surface(rows, visible = rows) { activeRows = rows; recreate(visible); api.renderStatuses(); },
    language(next) { locale = next; recreate(); api.renderStatuses(); },
    get nodes() { return nodes; },
    text(id = key) { return nodes.filter(n => n.dataset.statusKey === id).map(n => n.children.at(-1)?.label); },
    async finish(request = requests.at(-1)) { request.resolve(); await request.promise; await Promise.resolve(); },
  };
}

test('active progress recomputes only the job occurrences in a large list', () => {
  const f = fixture(source, 2000);
  const alternate = f.nodes[19];
  const duplicates = [{ key: f.key, status: 'ready' }, { key: f.key, status: 'blocked' }];
  const items = f.nodes.map(n => ({ key: n.dataset.statusKey, status: 'ready' }));
  f.surface([...duplicates, ...items.filter(row => row.key !== f.key)]);
  const neighbour = f.nodes.find(n => n.dataset.statusKey === alternate.dataset.statusKey);
  const oldNeighbours = neighbour.children;
  f.start();
  const before = { ...f.counters };
  f.update(51.7);
  assert.deepEqual(f.text(), ['en:playerMode.status.downloading:52', 'en:playerMode.status.downloading:52']);
  assert.equal(neighbour.children, oldNeighbours);
  assert.equal(f.counters.visits - before.visits, 2);
  assert.equal(f.counters.writes - before.writes, 2);
  assert.equal(f.counters.now - before.now, 1);
});

test('filtered/changed view and different current track retain ordinary repaint and blocked priority', () => {
  const f = fixture(source);
  const current = 'yt:row-0';
  f.now(current);
  f.start();
  f.surface([{ key: current, status: 'ready' }]);
  const before = { ...f.counters };
  const other = f.nodes[0].children;
  f.update(50);
  assert.equal(f.counters.projections - before.projections, 0);
  assert.equal(f.counters.now - before.now, 1);
  assert.equal(f.nodes[0].children, other);
  f.surface([{ key: current, status: 'ready' }, { key: f.key, status: 'ready' }]);
  assert.deepEqual(f.text(), ['en:playerMode.status.downloading:50']);
  f.lookup.set(f.key, { status: 'blocked', reason: 'authority' });
  f.repaint(); // An authoritative change uses the existing general repaint.
  f.update(66);
  assert.deepEqual(f.text(), ['en:playerMode.status.blocked']);
  assert.equal(f.nodes[1].title, 'authority');
  assert.deepEqual(f.text(current), ['en:playerMode.status.ready']);
  f.language('ja');
  f.update(72);
  assert.deepEqual(f.text(), ['ja:playerMode.status.blocked']);
  assert.deepEqual(f.text(current), ['ja:playerMode.status.ready']);
});

test('initial, successful terminal, and explicitly cancelled/replaced jobs keep their old scope', async () => {
  const f = fixture(source);
  f.start();
  const first = f.requests[0];
  assert.deepEqual(f.text(), ['en:playerMode.status.waiting']);
  f.update(31);
  await f.finish(first);
  assert.deepEqual(f.text(), ['en:playerMode.status.ready']);
  assert.deepEqual(f.text('yt:row-1'), ['en:playerMode.status.ready']);
  f.start();
  const cancelled = f.requests.at(-1);
  f.cancel();
  assert.equal(cancelled.options.signal.aborted, true);
  f.start();
  const newJob = f.requests.at(-1);
  const before = { ...f.counters };
  f.update(95, cancelled);
  assert.deepEqual(f.counters, before);
  f.update(43, newJob);
  assert.deepEqual(f.text(), ['en:playerMode.status.downloading:43']);
  await f.finish(cancelled);
  assert.deepEqual(f.text(), ['en:playerMode.status.downloading:43']);
  await f.finish(newJob);
  assert.deepEqual(f.text(), ['en:playerMode.status.ready']);
});
