'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/setlist.js'), 'utf8');
function excerpt(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

function fixture() {
  const scheduled = [];
  let activeBox;
  let label = 'first';
  let scrollLayout = true;
  let draws = 0;
  let reads = 0;
  let rulesWritten = 0;
  function style() { return { setProperty(key, value) { this[key] = value; }, removeProperty() {} }; }
  function classes() { return { add() {}, remove() {} }; }
  const doc = {
    documentElement: { dataset: {} },
    createElement: () => ({ set textContent(_value) { rulesWritten++; } }),
    head: { appendChild() {} },
  };
  const rootEl = { querySelectorAll(selector) {
    if (!activeBox) return [];
    return selector === '.setlist-upcoming, .setlist-past, .sk-list' ? [activeBox] : [activeBox.title];
  } };
  const render = () => {
    draws++;
    const copyTrack = { scrollHeight: 600, getBoundingClientRect: () => ({ height: 600 }),
      cloneNode() { return { label, setAttribute(key, value) { this[key] = value; } }; } };
    const runway = { firstElementChild: copyTrack, style: style(), children: [copyTrack],
      appendChild(copy) { this.children.push(copy); } };
    const span = { get scrollWidth() { reads++; return 430; } };
    const title = { querySelector: () => span, classList: classes(), style: style(), clientWidth: 100, dataset: {} };
    activeBox = { querySelector: () => runway, clientHeight: 100, runway, title,
      label, classList: classes(), style: style() };
  };
  const sandbox = {
    rootEl, document: doc, model: { current: true, playing: true },
    LAYOUTS: { classic: { render } }, layoutId: 'classic', curStyle: { queueScrollSpeed: 25, queueScrollDelay: 1 },
    usesAutoScrollQueues: () => scrollLayout, getComputedStyle: () => ({ rowGap: '8px' }),
    isFillLayout: () => false, applyFit() {}, fitNoteSheet() {}, applyLabels() {},
    requestAnimationFrame: handler => { scheduled.push(handler); },
  };
  const frameStart = source.includes('  let decorFramePending') ? '  let decorFramePending' : '  function renderActive()';
  vm.runInNewContext([
    excerpt('  let queueKfStyleEl', '  function fitRows()'),
    excerpt(frameStart, '  // 初始 layout/theme'),
  ].join('\n'), sandbox);
  return {
    paint(name, withScroll = true) { label = name; scrollLayout = withScroll; sandbox.renderActive(); },
    flush() { scheduled.splice(0).forEach(fn => fn()); },
    frameRequests: () => scheduled.length,
    current: () => activeBox,
    draws: () => draws, reads: () => reads, rulesWritten: () => rulesWritten,
  };
}

test('a burst of real setlist renders measures only the last layout and clones its track once', () => {
  const f = fixture();
  for (let i = 0; i < 25; i++) f.paint('song ' + i);
  assert.equal(f.draws(), 25);
  assert.equal(f.current().label, 'song 24');
  const requested = f.frameRequests();
  f.flush();
  assert.equal(f.current().runway.children.length, 2);
  assert.equal(f.current().runway.children[1].label, 'song 24');
  assert.equal(f.current().runway.children[1]['aria-hidden'], 'true');
  assert.equal(f.current().runway.style.animation, 'sl-queue-kf-0 26.32s linear infinite');
  assert.equal(f.current().title.style['--sl-mq-dist'], '-330px');
  assert.equal(f.rulesWritten(), 1);
  assert.equal(f.reads(), 1);
  assert.equal(requested, 1);
});

test('no work is dropped after a previously delayed frame and non-scroll layouts stay uncloned', () => {
  const f = fixture();
  f.paint('before');
  f.paint('new layout', false);
  f.flush();
  assert.equal(f.current().runway.children.length, 1);
  assert.equal(f.rulesWritten(), 0);
  f.paint('another song');
  f.flush();
  assert.equal(f.current().runway.children.length, 2);
  assert.equal(f.current().runway.children[1].label, 'another song');
  assert.equal(f.rulesWritten(), 1);
  f.paint('last song');
  f.flush();
  assert.equal(f.current().runway.children.length, 2);
  assert.equal(f.current().runway.children[1].label, 'last song');
});


test('decoration requests share one frame and measure only the last list across changing bursts', () => {
  let seed = 0x6d2a025b;
  const random = (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % bound;
  };
  const view = fixture();
  let draws = 0;
  let reads = 0;
  for (let frame = 0; frame < 80; frame++) {
    const length = 1 + random(90);
    let scroll;
    let label;
    for (let index = 0; index < length; index++) {
      label = frame + '-' + index;
      scroll = random(2) === 1;
      view.paint(label, scroll);
    }
    draws += length;
    assert.equal(view.draws(), draws);
    assert.equal(view.frameRequests(), 1);
    const actual = view.current();
    view.flush();
    assert.equal(view.frameRequests(), 0);
    assert.equal(actual.runway.children.length, scroll ? 2 : 1);
    if (scroll) assert.equal(actual.runway.children[1].label, label);
    assert.equal(view.reads(), ++reads);
  }
});

test('marquees finish preparing all titles before measuring and apply each overflow after the last read', () => {
  const phases = [];
  const titles = [430, 104, 105, 610].map((width, i) => {
    const span = { get scrollWidth() { phases.push('read'); return width; } };
    return {
      querySelector: () => span, clientWidth: 100, dataset: i === 3 ? { mqSpeed: 30 } : {},
      classList: { remove() { phases.push('reset'); }, add() { phases.push('write'); } },
      style: { setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } },
    };
  });
  const sandbox = { rootEl: { querySelectorAll: () => titles } };
  vm.runInNewContext(excerpt('  const MARQUEE_SEL', '  // 初始 layout/theme'), sandbox);
  sandbox.applyMarquees();
  assert.equal(phases.filter(p => p === 'read').length, titles.length);
  assert.ok(phases.lastIndexOf('reset') < phases.indexOf('read'));
  assert.ok(phases.lastIndexOf('read') < phases.indexOf('write'));
  assert.deepEqual(titles.map(el => el.style['--sl-mq-dist']), ['-330px', undefined, '-5px', '-510px']);
  assert.deepEqual(titles.map(el => el.style['--sl-mq-dur']), ['18s', undefined, '6s', '17s']);
});

function setlistKeyFixture() {
  let artist;
  let title;
  let renders = 0;
  const sandbox = {
    model: {}, curStyle: {}, layoutId: 'classic', configuredLayout: 'classic', previewActivity: null,
    SINGLE_MODE_CAPABLE: new Set(['classic', 'simple']), effectiveSingleMode: false, singleShownKey: null,
    clearSingleTransition() {},
    LAYOUTS: { classic: {}, simple: {}, 'now-playing': {} }, t: key => key,
    s2tSong: (_song, value) => value || '', keyOf: song => song.title,
    isPlayingFlag: data => data.current?.playing === true,
    applyTheme() {},
    setLayout(layout) { sandbox.layoutId = layout; },
    applyStyle(style, { rerender }) {
      assert.equal(rerender, false);
      if (style) sandbox.curStyle = style;
    },
  };
  vm.runInNewContext([
    excerpt('  function normalize(data)', '  // 沒在唱歌時'),
    excerpt('  const SETLIST_LAYOUTS', '  // 字體別名'),
    'function renderActive() { publish(model.current); }',
    'function setEditingLayout(layout) { editingLayout = layout; renderSetlist(); }',
  ].join('\n'), Object.assign(sandbox, { publish(song) { renders++; title = song?.title; artist = song?.artist; } }));
  const current = { id: 'a', title: 'Song A', artist: 'Singer', songKey: { label: 'Db' }, playing: true };
  const styles = { classic: { showKey: true }, simple: { showKey: false }, 'now-playing': { showKey: true } };
  return {
    show(layout, data = {}, refresh = false) {
      sandbox.applySetlistSnapshot({ layout, current, styles, ...data }, refresh);
    },
    preview: (phase) => { sandbox.previewActivity = phase; },
    edit: (layout) => sandbox.setEditingLayout(layout),
    view: () => ({ layout: sandbox.layoutId, single: sandbox.effectiveSingleMode, title,
      past: Array.from(sandbox.model.past || [], (row) => row.title),
      upcoming: Array.from(sandbox.model.upcoming || [], (row) => row.title) }),
    artist: () => artist,
    title: () => title,
    renders: () => renders,
  };
}

test('first setlist snapshot uses its saved key display setting without waiting for a second song update', () => {
  const f = setlistKeyFixture();
  f.show('classic');
  assert.equal(f.artist(), 'Singer · Db');
  assert.equal(f.renders(), 1);
});

test('setlist layout changes take the destination key display setting on the same frame', () => {
  const f = setlistKeyFixture();
  f.show('classic');
  f.show('classic');
  assert.equal(f.artist(), 'Singer · Db');
  f.show('simple');
  assert.equal(f.artist(), 'Singer');
  f.show('now-playing');
  assert.equal(f.artist(), 'Singer · Db');
  assert.equal(f.renders(), 4);
});

test('single-song layout clears a missing key and keeps unstaged songs out of its current slot', () => {
  const f = setlistKeyFixture();
  f.show('now-playing');
  f.show('now-playing', { current: { id: 'b', title: 'Song B', artist: 'Other' } });
  assert.equal(f.artist(), 'Other');
  f.show('now-playing', {
    current: { id: 'b', title: 'Song B', artist: 'Other', songKey: { label: 'D' } },
    currentTrackStarted: false, idleLayout: 'simple',
  });
  assert.equal(f.title(), undefined);
});

const layoutFixture = {
  idleLayout: 'same', current: null, currentTrackStarted: false,
  songs: [{ id: 'A', title: 'Previous daylight', offset: 12000 }],
  upcoming: [{ id: 'B', title: 'Next lantern' }],
  styles: { classic: { displayMode: 'single' }, simple: { displayMode: 'single' } },
};

test('layout editing keeps the explicit Chatting preview on the same template full list', () => {
  const f = setlistKeyFixture();
  f.preview('idle');
  f.show('classic', layoutFixture);
  const fullList = { layout: 'classic', single: false, title: undefined,
    past: ['Previous daylight'], upcoming: ['Next lantern'] };
  assert.deepEqual(f.view(), fullList);
  f.edit('classic');
  assert.deepEqual(f.view(), fullList);
  f.show('classic', { ...layoutFixture, current: { id: 'C', title: 'Current harbor', playing: true }, currentTrackStarted: true });
  assert.deepEqual(f.view(), fullList);
  f.edit(null);
  assert.deepEqual(f.view(), fullList);
});

test('layout editing preserves existing Singing, automatic, and distinct idle template behavior', () => {
  for (const phase of ['singing', null]) {
    const f = setlistKeyFixture();
    f.preview(phase);
    f.show('classic', { ...layoutFixture, current: { id: 'C', title: 'Current harbor', playing: false }, currentTrackStarted: true });
    f.edit('classic');
    assert.equal(f.view().layout, 'classic');
    assert.equal(f.view().single, true);
    assert.equal(f.title(), 'Current harbor');
  }
  const other = setlistKeyFixture();
  other.preview('idle');
  other.show('classic', { ...layoutFixture, idleLayout: 'simple' });
  other.edit('simple');
  assert.deepEqual(other.view(), { layout: 'simple', single: false, title: undefined,
    past: ['Previous daylight'], upcoming: ['Next lantern'] });
});

function sceneFixture(layout) {
  const nodes = [];
  const labels = new Map();
  function el(_tag, classes, innerHTML) {
    const node = {
      style: {}, dataset: {}, className: classes, innerHTML, title: {},
      querySelector: () => node.title, remove: () => nodes.splice(nodes.indexOf(node), 1),
      classList: {
        contains(key) { return node.className.split(' ').includes(key); },
        toggle(key, value) { if (value) this.add(key); else this.remove(key); },
        add(key) { if (!this.contains(key)) node.className += ' ' + key; },
        remove(...keys) { node.className = node.className.split(' ').filter(key => !keys.includes(key)).join(' '); },
      },
    };
    return node;
  }
  const wrap = {
    querySelector: selector => nodes.find(n => selector === '[data-k="' + n.dataset.k + '"]'),
    querySelectorAll: () => nodes.slice(),
    appendChild: node => nodes.push(node),
  };
  const root = { querySelector(selector) {
    if (selector === '#tl-wrap' || selector === '#cn-wrap') return wrap;
    if (!labels.has(selector)) labels.set(selector, {});
    return labels.get(selector);
  } };
  const sandbox = {
    root, layoutId: layout, curStyle: {}, previewActivity: null, isSingleMode: () => false, s2t: value => String(value || ''),
    isPlayingFlag: data => data.current?.playing, sceneFadeFactors() {}, sceneFade: n => n, el, CSS: { escape: String },
    escapeHtml: String, requestAnimationFrame: fn => fn(), setTimeout: fn => fn(),
  };
  vm.runInNewContext([
    excerpt('  function keyOf(', '  // ─── 簡轉繁'),
    excerpt('  function s2tSong(', '  // 場景版已唱/未唱透明度係數'),
    excerpt('  const timeline = {', '  const diagonal = {'),
    excerpt('  const CN_POS = [', '  // 清單型 variants'),
    'let model; globalThis.render = data => { model = normalize(data); ' + layout + '.render(root); };',
  ].join('\n'), sandbox);
  return { nodes, render: sandbox.render };
}

test('started track keeps the current shared dot in timeline and constellation across pause and switch', () => {
  const same = { id: 'a', title: 'Encore', artist: 'Singer' };
  const other = { id: 'b', title: 'Next Song', artist: 'Singer' };
  const first = { ...same, playlistEntryId: 'a1' };
  const second = { ...same, playlistEntryId: 'a2' };
  const base = { songs: [first, second], current: { ...same, entryId: 'a2', playing: true }, upcoming: [same, other] };
  for (const layout of ['timeline', 'constellation']) {
    const f = sceneFixture(layout);
    const isActive = layout === 'timeline' ? 'is-now' : 'active';
    const active = () => f.nodes.filter(node => node.classList.contains(isActive));
    const repeat = { ...base, currentTrackStarted: true };
    f.render(base); // An old payload doesn't promise whether its selected track has started.
    assert.equal(f.nodes.length, 2, layout);
    assert.equal(active().length, 0, layout + ': legacy');
    const original = f.nodes.find(node => node.dataset.k === 'Encore|Singer');

    f.render({ ...base, songs: [first], currentTrackStarted: false }); // Ready, not singing; no extra dot.
    assert.equal(f.nodes.length, 2, layout + ': standby');
    assert.equal(active().length, 0, layout + ': standby');

    for (const playing of [true, false]) {
      f.render({ ...repeat, current: { ...repeat.current, playing } });
      assert.equal(f.nodes.length, 2, layout);
      assert.deepEqual(active(), [original], layout);
      if (layout === 'timeline') assert.equal(original.style.left, 'calc(50% + 0px)');
      else {
        assert.equal(original.style.left, '67%');
        assert.equal(original.style.top, '48%');
        assert.match(original.innerHTML, /class="cn-artist">Singer<\/div>/);
      }
    }
    f.render({ ...repeat, current: { ...other, playing: true }, upcoming: [same] });
    assert.deepEqual(active().map(node => node.dataset.k), ['Next Song|Singer'], layout + ': switch');
    f.render({ current: null, songs: [], upcoming: [] });
    assert.equal(f.nodes.length, 0, layout + ': empty');
  }
});
