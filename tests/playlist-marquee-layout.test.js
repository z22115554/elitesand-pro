'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playlist.js'), 'utf8');
const start = source.indexOf('  function updateMarquee(');
const end = source.indexOf('  let playlistMarqueeFrame', start);
assert.ok(start >= 0 && end > start);

function setup(specs) {
  const calls = [];
  const elements = specs.map(({ width, text, span = true }) => {
    const classes = new Set();
    const props = new Map();
    const row = { width, text, classes, props };
    row.el = {
      querySelector() {
        if (!span) return null;
        return { get scrollWidth() { calls.push('read'); return row.text; } };
      },
      get clientWidth() { calls.push('read'); return row.width; },
      classList: {
        contains: value => classes.has(value),
        add(value) { calls.push('write'); classes.add(value); },
        remove(value) { calls.push('write'); classes.delete(value); },
        toggle(value, enabled) {
          calls.push('write');
          if (enabled) classes.add(value);
          else classes.delete(value);
        },
      },
      style: {
        getPropertyValue: key => props.get(key) || '',
        setProperty(key, value) { calls.push('write'); props.set(key, value); },
        removeProperty(key) { calls.push('write'); props.delete(key); },
      },
    };
    return row;
  });
  const dom = { playlist: { querySelectorAll: () => elements.map(row => row.el) } };
  const update = vm.runInNewContext(source.slice(start, end) + '\nupdateMarquee', { dom });
  return { elements, calls, update };
}

test('marquee measures the whole batch first and does not restart unchanged rows', () => {
  const f = setup([{ width: 100, text: 240 }, { width: 100, text: 104 }]);
  f.update();
  assert.deepEqual(f.calls.slice(0, 4), ['read', 'read', 'read', 'read']);
  assert.equal(f.elements[0].props.get('--marquee-dist'), '-140px');
  assert.equal(f.elements[0].props.get('--marquee-duration'), '5.6s');
  assert.ok(!f.elements[1].classes.has('is-overflowing'));
  f.calls.length = 0;
  f.update();
  assert.deepEqual(f.calls, ['read', 'read', 'read', 'read']);
});

test('marquee responds to width and text changes, clears when it fits, ignores absent titles', () => {
  const { elements: [active, lost, empty], update } = setup([
    { width: 100, text: 205 },
    { width: 120, text: 140 },
    { width: 0, text: 0, span: false },
  ]);
  update();
  assert.equal(active.props.get('--marquee-duration'), '4.2s');
  assert.equal(lost.props.get('--marquee-dist'), '-20px');
  active.width = 200;
  lost.text = 124;
  update();
  assert.equal(active.props.get('--marquee-dist'), '-5px');
  assert.equal(active.props.get('--marquee-duration'), '4s');
  assert.ok(!lost.classes.has('is-overflowing'));
  assert.ok(!lost.props.has('--marquee-dist'));
  assert.equal(empty.props.size, 0);
  lost.text = 195;
  update();
  assert.equal(lost.props.get('--marquee-dist'), '-75px');
  assert.equal(lost.classes.has('is-overflowing'), true);
});


test('marquee batches near-threshold and long rows without writing unchanged animation state', () => {
  let seed = 0xe118346e;
  const rand = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % limit;
  };
  for (let trial = 0; trial < 35; trial++) {
    const specs = Array.from({ length: trial % 7 === 0 ? 2000 : rand(40) + 1 }, () => {
      const width = 50 + rand(450);
      const overflow = [-10, 3, 4, 5, 95, 100, 101, 100 + rand(360)][rand(8)];
      return { width, text: width + overflow, span: rand(5) !== 0 };
    });
    const fixture = setup(specs);
    function validate() {
      const reads = specs.filter(({ span }) => span).length * 2;
      assert.ok(fixture.calls.slice(0, reads).every((call) => call === 'read'));
      assert.ok(fixture.calls.slice(reads).every((call) => call === 'write'));
      fixture.elements.forEach((row, index) => {
        const overflow = row.text - row.width;
        const animates = specs[index].span && overflow > 4;
        assert.equal(row.classes.has('is-overflowing'), animates);
        assert.equal(row.props.get('--marquee-dist'), animates ? -overflow + 'px' : undefined);
        if (animates) assert.equal(row.props.get('--marquee-duration'), Math.max(4, overflow / 25) + 's');
      });
    }
    fixture.update();
    validate();
    fixture.calls.length = 0;
    fixture.elements.forEach(row => { if (rand(3) === 0) row.text += rand(240) - 100; });
    fixture.update();
    validate();
    fixture.calls.length = 0;
    fixture.update();
    assert.ok(fixture.calls.every((call) => call === 'read'));
  }
});
