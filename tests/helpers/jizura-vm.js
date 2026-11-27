'use strict';
// 文字PV 轉接層的 VM 測試環境：假 DOM／假 canvas（每個 2D 指令都記下來），可以真的掛載模板、逐幀畫，
// 比對「畫了哪些指令」。給 tests/jizura-back-layer.test.js 用；src 可換成別的版本的轉接層原始碼來釘雜湊。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
const ENGINE = fs.readFileSync(path.join(ROOT, 'public/vendor/jizura/jizura-engine.js'), 'utf8');

function loadJizura({ src, expose = [], pack = false } = {}) {
  const source = src || fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  const log = [];
  let recording = false;
  const fmt = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : (v && typeof v === 'object' ? (v.__id || '[obj]') : v));
  let nextId = 1;
  const makeCtx = (canvas) => new Proxy({ canvas, measureText: (s) => ({ width: 50 * [...String(s)].length }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, {
    get(o, k) {
      if (k in o) return o[k];
      return (...args) => { if (recording) log.push(canvas.__id + '.' + String(k) + '(' + args.map(fmt).join(',') + ')'); return undefined; };
    },
    set(o, k, v) { if (recording && typeof k === 'string') log.push(canvas.__id + '.' + k + '=' + fmt(v)); o[k] = v; return true; },
  });
  const element = (tag) => {
    const node = { tagName: String(tag).toUpperCase(), __id: tag + (nextId++), children: [], style: {}, dataset: {}, className: '', parentNode: null,
      width: 2, height: 2, clientWidth: 1280, clientHeight: 720,
      appendChild(child) { this.children.push(child); child.parentNode = this; return child; },
      removeChild(child) { this.children = this.children.filter((c) => c !== child); child.parentNode = null; return child; },
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      addEventListener() {}, removeEventListener() {} };
    if (node.tagName === 'CANVAS') { const ctx = makeCtx(node); node.getContext = () => ctx; }
    return node;
  };
  const listeners = {};
  const c = {
    console: { ...console, warn() {} }, Intl, Date, Math, JSON, Symbol, Object, Array, Set, Map, Promise,
    document: { createElement: element, body: { dataset: {} }, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    LyricTemplates: { register(def) { c.def = def; } },
    setTimeout: (fn) => 0, clearTimeout() {},
  };
  c.window = { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); }, removeEventListener() {} };
  vm.createContext(c);
  vm.runInContext(ENGINE, c);
  c.J = c.window.J;
  c.J.ensureFonts = () => Promise.resolve();
  // pack：也載入聲嶼原創部件包與搭配政策（同 display.html 的載入順序：引擎 → 部件包 → 搭配政策 → 轉接層）
  if (pack) for (const f of ['public/js/jizura-pack-elitesand.js', 'public/js/lyric-template-jizura-original.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c);
  const hook = expose.length ? '  window.__t={' + expose.join(',') + '};\n' : '';
  vm.runInContext(source.replace('  LyricTemplates.register({', hook + '  LyricTemplates.register({'), c);
  const env = {
    c, J: c.J, def: c.def, t: c.window.__t || {}, log,
    record(fn) { log.length = 0; recording = true; try { fn(); } finally { recording = false; } return log.slice(); },
    hash(lines) { return crypto.createHash('sha256').update(lines.join('\n')).digest('hex'); },
    // 掛載模板（像 karaoke.js 那樣），回傳 tctx
    mount(lines, meta, dataset) {
      c.document.body.dataset = Object.assign({}, dataset);
      let now = 0;
      const tctx = { getLyrics: () => lines, getTrackMeta: () => meta, getCurrentTimeMs: () => now };
      const container = element('div');
      c.def.mount(container, tctx);
      return { tctx, container, at(ms) { now = ms; c.def.onFrame(ms, tctx); }, seek(ms) { now = ms; c.def.onSeek(ms, tctx); } };
    },
    setLayer(state) { c.window.ElitesandDisplayLayer = state; },
  };
  return env;
}

// 一個可訂閱的假 ElitesandDisplayLayer（跟 display.js 的介面一樣）
function fakeLayer(role) {
  const subs = new Set();
  const s = { role, backReady: false, reported: [],
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    setBackReady(v) { if (!!v === s.backReady) return; s.backReady = !!v; subs.forEach((fn) => fn(s.backReady)); },
    reportReady(v) { s.reported.push(!!v); } };
  return s;
}

module.exports = { loadJizura, fakeLayer, ROOT };
