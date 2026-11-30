'use strict';
// 文字PV 轉接層的 VM 測試環境：假 DOM／假 canvas（每個 2D 指令都記下來），可以真的掛載模板、逐幀畫，
// 比對「畫了哪些指令」。給 tests/jizura-back-layer.test.js 用；src 可換成別的版本的轉接層原始碼來釘雜湊。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
const ENGINE = fs.readFileSync(path.join(ROOT, 'public/vendor/jizura/jizura-engine.js'), 'utf8');

// track：假 canvas 另外追蹤變換矩陣、提供 getTransform（後景字的探針要讀字的位置）。記錄的指令格式不變；
// 預設關，舊測試（含釘住的雜湊）完全不受影響。globals：額外放進 VM 的全域（例如假的 BroadcastChannel、fetch）。
function loadJizura({ src, expose = [], pack = false, track = false, globals = {} } = {}) {
  const source = src || fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  const log = [];
  let recording = false;
  const fmt = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : (v && typeof v === 'object' ? (v.__id || '[obj]') : v));
  let nextId = 1;
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const TRACK = {
    save: (st) => { st.stack.push(st.m.slice()); },
    restore: (st) => { if (st.stack.length) st.m = st.stack.pop(); },
    setTransform: (st, a) => { st.m = a.length >= 6 ? a.slice(0, 6).map(Number) : (a[0] && typeof a[0] === 'object' ? [a[0].a, a[0].b, a[0].c, a[0].d, a[0].e, a[0].f] : [1, 0, 0, 1, 0, 0]); },
    resetTransform: (st) => { st.m = [1, 0, 0, 1, 0, 0]; },
    translate: (st, a) => { st.m = mul(st.m, [1, 0, 0, 1, +a[0] || 0, +a[1] || 0]); },
    scale: (st, a) => { st.m = mul(st.m, [+a[0], 0, 0, a[1] == null ? +a[0] : +a[1], 0, 0]); },
    rotate: (st, a) => { const c = Math.cos(a[0]), s = Math.sin(a[0]); st.m = mul(st.m, [c, s, -s, c, 0, 0]); },
    transform: (st, a) => { st.m = mul(st.m, a.slice(0, 6).map(Number)); },
  };
  const makeCtx = (canvas) => {
    const st = { m: [1, 0, 0, 1, 0, 0], stack: [] };
    const base = { canvas, measureText: (s) => ({ width: 50 * [...String(s)].length }),
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) };
    if (track) base.getTransform = () => { const m = st.m; return { a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }; };
    return new Proxy(base, {
    get(o, k) {
      if (k in o) return o[k];
      return (...args) => { if (track && TRACK[k]) TRACK[k](st, args); if (recording) log.push(canvas.__id + '.' + String(k) + '(' + args.map(fmt).join(',') + ')'); return undefined; };
    },
    set(o, k, v) { if (recording && typeof k === 'string') log.push(canvas.__id + '.' + k + '=' + fmt(v)); o[k] = v; return true; },
  });
  };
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
    ...globals,
  };
  c.window = { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, ...(globals.window || {}),
    addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); }, removeEventListener() {} };
  vm.createContext(c);
  vm.runInContext(ENGINE, c);
  c.J = c.window.J;
  c.J.ensureFonts = () => Promise.resolve();
  // pack：也載入聲嶼原創部件包與搭配政策（同 display.html 的載入順序：引擎 → 部件包 → 搭配政策 → 轉接層）
  if (pack) for (const f of ['public/js/jizura-pack-elitesand.js', 'public/js/lyric-template-jizura-original.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-part-tables.js'), 'utf8'), c); // 部件表（display.html 在轉接層之前載入）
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
