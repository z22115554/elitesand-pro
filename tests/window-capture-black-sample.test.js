'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/window-capture-backdrop.js'), 'utf8');
const WIDTH = 480;
const HEIGHT = 270;

function image({ left = 0, right = 0, top = 0, bottom = 0, dim = false, black = false } = {}) {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (y * WIDTH + x) * 4;
      data[i + 3] = 255;
      if (!black && left <= x && x < WIDTH - right && top <= y && y < HEIGHT - bottom) {
        // Keep a varying, very dark blue scene distinct from pure black.
        data[i] = dim ? 8 : 55 + (x * 7 + y * 13) % 150;
        data[i + 1] = dim ? 6 : 10;
        data[i + 2] = (dim ? 29 : 90) + (x * 3 + y * 2) % (dim ? 12 : 65);
      }
    }
  }
  return data;
}

function fixture(firstFrame) {
  let elapsed = 0, timerId = 0, media = null;
  const timers = new Map();
  const toggles = [];
  function timer(callback, delay, repeats = false) {
    timers.set(++timerId, { callback, at: elapsed + delay, interval: repeats ? delay : 0 });
    return timerId;
  }
  function advance(ms) {
    const deadline = elapsed + ms;
    for (;;) {
      const next = Array.from(timers).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > deadline) break;
      const [id, scheduled] = next;
      elapsed = scheduled.at;
      if (scheduled.interval) scheduled.at += scheduled.interval;
      else timers.delete(id);
      scheduled.callback();
    }
    elapsed = deadline;
  }

  function element(tag, name = '') {
    const listeners = new Map(), classes = new Set();
    const children = [];
    const style = { removeProperty(key) { delete this[key]; } };
    const element = {
      tag, className: name, style, children, srcObject: null,
      addEventListener(type, cb) { listeners.set(type, cb); },
      click() { return listeners.get('click')?.({ target: this, preventDefault() {} }); },
      appendChild(node) { children.push(node); return node; },
      append(...nodes) { children.push(...nodes); },
      prepend(node) { children.unshift(node); },
      setAttribute() {},
      classList: {
        toggle(key, yes) { if (yes) classes.add(key); else classes.delete(key); },
        contains: (key) => classes.has(key),
      },
      showModal() { this.open = true; },
      close() { this.open = false; },
      play: async () => {},
      set textContent(value) { if (value === '') children.length = 0; },
      set innerHTML(_value) {
        if (tag !== 'dialog') return;
        for (const name of ['capture-picker-title', 'capture-picker-refresh', 'capture-picker-close', 'capture-picker-tip', 'capture-picker-list', 'capture-picker-status']) {
          this.appendChild(make('div', name));
        }
      },
      querySelector(selector) {
        const [first, second] = selector.split(' ');
        const found = children.find(child => first[0] === '.' ? child.className === first.slice(1) : child.tag === first);
        return found && second ? found.querySelector(second) : found || null;
      },
    };
    // Source frames are passed through the actual script's canvas sample call.
    if (tag === 'canvas') element.getContext = () => ({
      drawImage(video) { element.readFrame = video.srcObject.frame; },
      getImageData() { return { data: element.readFrame }; },
    });
    if (tag === 'video') {
      Object.defineProperties(element, {
        videoWidth: { get: () => element.srcObject ? WIDTH : 0 },
        videoHeight: { get: () => element.srcObject ? HEIGHT : 0 },
      });
    }
    return element;
  }

  function make(tag, name) { return element(tag, name); }
  const wraps = [make('div', 'obs-preview-wrap'), make('div', 'setlist-preview-wrap')];
  const body = make('body');
  const doc = {
    body, createElement: make, addEventListener() {},
    querySelectorAll: () => wraps,
    querySelector(selector) {
      const wrap = selector.startsWith('.has-capture') ? wraps.find(w => w.classList.contains('has-capture')) : wraps[0];
      return wrap?.querySelector('.capture-backdrop video') || null;
    },
  };
  const window = {
    ElitesandShell: { windowCapture: {
      arm: async id => { assert.equal(id, 'synthetic'); return true; },
      listSources: async () => ({ ok: true, sources: [{ id: 'synthetic', name: 'Synthetic projector' }] }),
    } },
    addEventListener() {},
  };
  const withFrame = (frame) => {
    const track = { stopCount: 0, stop() { this.stopCount++; }, addEventListener() {} };
    return { frame, track, getTracks: () => [track], getVideoTracks: () => [track] };
  };
  media = withFrame(firstFrame);
  runInNewContext(source, {
    window, document: doc, navigator: { mediaDevices: { getDisplayMedia: async () => media } },
    setTimeout: (fn, ms) => timer(fn, ms), clearTimeout: id => timers.delete(id),
    setInterval: (fn, ms) => timer(fn, ms, true), clearInterval: id => timers.delete(id),
  });
  for (const wrap of wraps) toggles.push(wrap.querySelector('.capture-toggle'));
  async function capture() {
    await toggles[0].click();
    await new Promise(resolve => setImmediate(resolve));
    const dialog = body.querySelector('dialog');
    assert.ok(dialog?.open, 'the actual capture toggle opens the picker');
    const selection = dialog.querySelector('.capture-picker-list').querySelector('.capture-picker-item');
    assert.ok(selection, 'the actual fixture source appears in the picker');
    await selection.click();
    assert.equal(dialog.open, false);
    assert.ok(wraps.every(w => w.classList.contains('has-capture')));
  }
  function geometry() {
    return wraps.map(w => {
      const style = w.querySelector('.capture-backdrop video').style;
      return ['width', 'height', 'left', 'top'].map(key => style[key] || '');
    });
  }
  return {
    advance, capture, geometry, contentRect: (pixels) => window.WindowCaptureBackdrop._contentRect(pixels, WIDTH, HEIGHT),
    get media() { return media; },
    frame: frame => { media.frame = frame; },
    stop: () => toggles[0].click(),
    next: frame => { media = withFrame(frame); },
  };
}

const blank = image({ black: true });
const first = image({ left: 15, right: 15, top: 10, bottom: 7 });
const dimDifferent = image({ left: 47, right: 47, top: 29, bottom: 25, dim: true });
const unmeasured = [Array(4).fill(''), Array(4).fill('')];

test('a black transition does not replace the last alignment of either desktop preview', async () => {
  const f = fixture(first);
  await f.capture();
  f.advance(400);
  const original = f.geometry();
  assert.ok(parseFloat(original[0][0]) > 100 && parseFloat(original[0][0]) < 120, 'real image is cropped to its real letterbox');
  assert.deepEqual(original[1], original[0]);
  f.frame(blank);
  f.advance(1600); // periodic sample at t=2s, inside the blackout
  const during = f.geometry();
  f.frame(first);
  f.advance(1500); // visible again, well before next crop estimate
  const afterBlack = f.geometry();
  assert.deepEqual({ during, afterBlack }, { during: original, afterBlack: original });
  f.frame(dimDifferent);
  f.advance(500);
  assert.notDeepEqual(f.geometry(), original, 'very dark but informative video still updates its alignment');
  assert.deepEqual(f.geometry()[1], f.geometry()[0]);
});

test('a first black sample does not invent geometry; the next informative frame sets it', async () => {
  const f = fixture(blank);
  await f.capture();
  f.advance(400);
  assert.deepEqual(f.geometry(), unmeasured);
  f.frame(dimDifferent);
  f.advance(1600);
  assert.ok(parseFloat(f.geometry()[0][0]) > 115, 'valid dark frame with real black borders is aligned');
});

test('a different capture starts without the previous projector crop', async () => {
  const f = fixture(first);
  await f.capture();
  f.advance(400);
  const former = f.geometry();
  const formerTrack = f.media.track;
  f.stop();
  assert.equal(formerTrack.stopCount, 1);
  f.next(blank);
  await f.capture();
  assert.deepEqual(f.geometry(), unmeasured);
  f.advance(400);
  assert.deepEqual(f.geometry(), unmeasured);
  f.frame(dimDifferent);
  f.advance(1600);
  assert.notDeepEqual(f.geometry(), unmeasured);
  assert.notDeepEqual(f.geometry(), former);
});

test('informative sampled images keep the existing crop in light and dark scenes', async () => {
  const f = fixture(first);
  await f.capture();
  f.advance(400);
  function expected(pixels) {
    const crop = f.contentRect(pixels);
    return [100 / crop.w, 100 / crop.h, (-crop.x / crop.w) * 100, (-crop.y / crop.h) * 100]
      .map(value => `${value}%`);
  }
  assert.deepEqual(f.geometry(), [expected(first), expected(first)]);
  f.frame(dimDifferent);
  f.advance(1600);
  assert.deepEqual(f.geometry(), [expected(dimDifferent), expected(dimDifferent)]);
});
