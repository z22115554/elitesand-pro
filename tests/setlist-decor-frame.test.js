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
