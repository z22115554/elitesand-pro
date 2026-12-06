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
