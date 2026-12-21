'use strict';
// 換歌詞選擇器的畫面規則：用 lyric-extras.js 裡真正的選擇器程式碼，配一個極簡的假頁面跑。
// 候選只會接在最後（已在畫面上的不動）、還在等的來源寫在最下面一行、全部回來前不顯示「沒有找到」、
// 從快取打開照原本排序、換搜尋後舊結果不畫、還在跑時重開不再問一次。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../public/js/lyric-extras.js'), 'utf8').replace(/\r\n/g, '\n');
const start = src.indexOf('  let pickerCurrentTrack = null;');
const end = src.indexOf('  // ═══════════════════════════════════════════\n  // 工具');
assert.ok(start > 0 && end > start, '找得到選擇器那一段');
const pickerSource = src.slice(start, end);

// ─── 極簡假 DOM：只做選擇器用到的部分 ───
class El {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase();
    this.doc = doc;
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.listeners = {};
    this.className = '';
    this._html = '';
    this.hidden = false;
    this.value = '';
    const self = this;
    this.classList = {
      add: (...names) => { const set = new Set(self.className.split(/\s+/).filter(Boolean)); names.forEach((n) => set.add(n)); self.className = [...set].join(' '); },
      remove: (...names) => { self.className = self.className.split(/\s+/).filter((n) => n && !names.includes(n)).join(' '); },
      contains: (name) => self.className.split(/\s+/).includes(name),
    };
  }
  set id(value) { this.attrs.id = value; this.doc.ids[value] = this; }
  get id() { return this.attrs.id; }
  set innerHTML(html) {
    this.children.forEach((c) => { c.parentNode = null; });
    this.children = [];
    this._html = String(html);
    // 只有一個最外層 <div class="…"> 時把它變成真的子元素（選擇器的「搜尋中」那一行就是這樣寫的）
    const m = /^<div class="([^"]+)"[^>]*>([\s\S]*)<\/div>$/.exec(this._html);
    if (m && !/<div/.test(m[2])) {
      this._html = '';
      const child = new El('div', this.doc);
      child.className = m[1];
      child._html = m[2];
      this.appendChild(child);
    }
  }
  get innerHTML() { return this._html + this.children.map((c) => c.outer()).join(''); }
  set textContent(text) { this.innerHTML = ''; this._html = String(text).replace(/</g, '&lt;'); }
  get textContent() { return this._html.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') + this.children.map((c) => c.textContent).join(''); }
  outer() { return `<${this.tagName.toLowerCase()} class="${this.className}">${this.innerHTML}</${this.tagName.toLowerCase()}>`; }
  get lastElementChild() { return this.children[this.children.length - 1] || null; }
  appendChild(node) { node.remove(); node.parentNode = this; this.children.push(node); return node; }
  insertBefore(node, ref) {
    if (!ref) return this.appendChild(node);
    node.remove();
    const index = this.children.indexOf(ref);
    assert.ok(index >= 0, 'insertBefore 的參考節點要在裡面');
    node.parentNode = this;
    this.children.splice(index, 0, node);
    return node;
  }
  prepend(node) { node.remove(); node.parentNode = this; this.children.unshift(node); }
  remove() { if (this.parentNode) { const p = this.parentNode; p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return this.attrs[name] ?? null; }
  removeAttribute(name) { delete this.attrs[name]; }
  hasAttribute(name) { return name in this.attrs; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  click() { (this.listeners.click || []).forEach((fn) => fn({ stopPropagation() {}, target: this })); }
  focus() { this.doc.focusCalls.push(this); }
  scrollIntoView() {}
  closest() { return null; }
  all(cls) {
    const out = [];
    for (const c of this.children) { if (c.classList.contains(cls)) out.push(c); out.push(...c.all(cls)); }
    return out;
  }
  querySelectorAll(sel) { return this.all(sel.replace(/^\./, '')); }
  querySelector(sel) {
    const cls = sel.replace(/^\./, '');
    const found = this.all(cls)[0];
    if (found) return found;
    // innerHTML 裡的元素只做成可以掛事件的替身
    return new RegExp(`class="[^"]*\\b${cls}\\b`).test(this._html) ? { addEventListener() {} } : null;
  }
}

function page() {
  const doc = { ids: {}, focusCalls: [], listeners: {} };
  doc.createElement = (tag) => new El(tag, doc);
  doc.getElementById = (id) => doc.ids[id] || null;
  doc.addEventListener = () => {};
  doc.dispatchEvent = () => {};
  doc.body = new El('body', doc);
  const host = new El('div', doc);
  doc.body.appendChild(host);
  const modal = new El('div', doc); modal.id = 'lyrics-picker-modal'; modal.hidden = true;
  host.appendChild(modal);
  for (const id of ['picker-artist', 'picker-title']) { const el = new El('input', doc); el.id = id; modal.appendChild(el); }
  const body = new El('div', doc); body.id = 'lyrics-picker-body';
  modal.appendChild(body);

  // 假的串流回應：每次 fetch 開一條，測試自己決定什麼時候送哪一行
  const requests = [];
  const fetchWithPin = (url, opts) => {
    const payload = JSON.parse(opts.body);
    let controller;
    const stream = new ReadableStream({ start(c) { controller = c; } });
    const req = {
      url, payload, signal: opts.signal, aborted: false,
      send(obj) { if (!req.aborted && !req.closed) controller.enqueue(new TextEncoder().encode(JSON.stringify(obj) + '\n')); },
      close() { if (!req.aborted && !req.closed) { req.closed = true; controller.close(); } },
    };
    opts.signal.addEventListener('abort', () => {
      req.aborted = true;
      try { controller.error(new DOMException('aborted', 'AbortError')); } catch (_) { /* closed */ }
    });
    requests.push(req);
    return Promise.resolve(new Response(stream, { status: 200, headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } }));
  };

  const applied = [];
  const ctx = vm.createContext({
    document: doc,
    window: { VKState: { applyManualLyrics: (...args) => applied.push(args) } },
    PinAuth: { fetchWithPin },
    SocketClient: { send() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    requestAnimationFrame: (fn) => fn(),
    setTimeout, clearTimeout, console,
    AbortController, AbortSignal, TextDecoder, TextEncoder, ReadableStream, Response, DOMException,
    escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    showToast() {},
  });
  vm.runInContext(`${pickerSource}\nthis.picker = { init: initPicker, open: openPicker, close: closePicker, search: runPickerSearch, cache: pickerSearchCache };`, ctx);
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  return {
    doc, modal, body, requests, applied, picker: ctx.picker, tick,
    cards: () => body.children.filter((c) => c.classList.contains('candidate')),
    sources: () => body.children.filter((c) => c.classList.contains('candidate')).map((c) => /candidate-source[^>]*>([^<]+)</.exec(c.innerHTML)[1]),
    status: () => body.children.find((c) => c.classList.contains('picker-pending')) || null,
    setTitle: (title) => { doc.ids['picker-title'].value = title; },
  };
}

const PENDING_ALL = [
  { name: 'betterlyrics', label: 'BetterLyrics' }, { name: 'kugou', label: '酷狗音樂' },
  { name: 'qqmusic', label: 'QQ音樂' }, { name: 'lrcred', label: 'lrc.red' },
];
const candidate = (id, source, sourceLabel, priority, extra = {}) => ({
  id, source, sourceLabel, sourcePriority: priority, type: 'lrc', isWordByWord: false, lineCount: 12,
  durationMatch: false, preview: [{ timeLabel: '00:01.00', text: `${sourceLabel} 第一句` }], lyrics: `[00:01.00]${id}`, ...extra,
});
const TRACK = { id: 't1', artist: '晴空樂團', title: '紙船', duration: 200 };

test('歌手與歌名用 Enter 選字不清候選，按完後再按 Enter 才送出搜尋', async () => {
  for (const name of ['artist', 'title']) {
    const h = page();
    h.picker.init();
    h.picker.open(TRACK);
    const req = h.requests[0];
    req.send({ type: 'update', success: true, candidates: [candidate('first', 'kugou', '酷狗音樂', 2)], pending: PENDING_ALL });
    await h.tick();
    const card = h.cards()[0];
    assert.ok(card);
    const field = h.doc.ids['picker-' + name];
    const enter = (extra) => field.listeners.keydown.forEach((fn) => fn({ key: 'Enter', ...extra }));
    field.value = 'ㄑㄧㄥ';
    enter({ isComposing: true });
    enter({ keyCode: 229 });
    field.value = '青';
    enter({ repeat: true });
    assert.equal(h.requests.length, 1);
    assert.equal(req.aborted, false);
    assert.equal(h.cards()[0], card);
    enter({});
    assert.equal(req.aborted, true);
    assert.equal(h.requests.length, 2);
    assert.equal(h.requests[1].payload[name], '青');
    h.requests[1].close();
  }
});

test('候選依到達順序接在最後、已在畫面上的不動；還在等的來源寫在最下面一行；全部回來前不顯示沒有找到', async () => {
  const h = page();
  h.picker.open(TRACK);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].payload.title, '紙船');
  assert.equal(h.requests[0].payload.stream, true, '跟 YouTube 搜尋一樣要求串流');
  assert.match(h.body.textContent, /正在從各來源搜尋歌詞/);

  const req = h.requests[0];
  req.send({ type: 'update', success: true, status: 'start', candidates: [], pending: PENDING_ALL });
  await h.tick();
  assert.equal(h.cards().length, 0);
  assert.match(h.status().textContent, /還在問：BetterLyrics、酷狗音樂、QQ音樂、lrc\.red/);
  assert.doesNotMatch(h.body.textContent, /沒有找到/, '還有來源在問時不說沒有找到');

  // 順位低的酷狗先回來
  req.send({ type: 'update', success: true, source: 'kugou', status: 'success',
    candidates: [candidate('kugou-live-2', 'kugou', '酷狗音樂', 2)], pending: PENDING_ALL.filter((p) => p.name !== 'kugou') });
  await h.tick();
  const first = h.cards()[0];
  assert.deepEqual(h.sources(), ['酷狗音樂']);
  assert.equal(h.body.lastElementChild, h.status(), '狀態列在候選下面');
  assert.ok(h.status().classList.contains('is-inline'), '有候選後縮成一行小字');
  assert.match(h.status().textContent, /還在問：BetterLyrics、QQ音樂、lrc\.red/);

  // QQ 出錯：不影響畫面上的候選
  req.send({ type: 'update', success: true, source: 'qqmusic', status: 'failure', candidates: [], pending: PENDING_ALL.filter((p) => ['betterlyrics', 'lrcred'].includes(p.name)) });
  // 順位高的 BetterLyrics 後到：接在後面，不插到前面
  req.send({ type: 'update', success: true, source: 'betterlyrics', status: 'success',
    candidates: [candidate('betterlyrics-live-0', 'betterlyrics', 'BetterLyrics', 0, { type: 'krc', isWordByWord: true, durationMatch: true })],
    pending: [{ name: 'lrcred', label: 'lrc.red' }] });
  await h.tick();
  assert.deepEqual(h.sources(), ['酷狗音樂', 'BetterLyrics']);
  assert.equal(h.cards()[0], first, '先到的那張卡還是同一個元素，沒有被重畫或移動');
  assert.match(h.cards()[1].innerHTML, /逐字/);
  assert.match(h.cards()[1].innerHTML, /時長吻合/);
  assert.match(h.status().textContent, /還在問：lrc\.red/);
  assert.doesNotMatch(h.status().textContent, /QQ音樂/);

  // lrc.red 最後回來，來源名稱是連回它網站的連結
  req.send({ type: 'update', success: true, source: 'lrcred', status: 'success',
    candidates: [candidate('lrcred-live-12', 'lrcred', 'lrc.red', 6, { sourceUrl: 'https://lrc.red/s/ZZX012600002' })], pending: [] });
  const health = [{ name: 'qqmusic', state: 'paused', timeouts: 0 }];
  req.send({ type: 'done', success: true, providerHealth: health,
    candidates: [candidate('betterlyrics-0', 'betterlyrics', 'BetterLyrics', 0), candidate('kugou-1', 'kugou', '酷狗音樂', 2), candidate('lrcred-2', 'lrcred', 'lrc.red', 6, { sourceUrl: 'https://lrc.red/s/ZZX012600002' })] });
  req.close();
  await h.tick();
  assert.deepEqual(h.sources(), ['酷狗音樂', 'BetterLyrics', 'lrc.red'], '全部回來後也不重排');
  assert.equal(h.cards()[0], first);
  assert.match(h.cards()[2].innerHTML, /href="https:\/\/lrc\.red\/s\/ZZX012600002"/);
  assert.equal(h.status(), null, '全部回來後狀態列消失');
  const notice = h.body.children.find((c) => c.classList.contains('picker-health-notice'));
  assert.ok(notice, '來源休息的提示照樣出現');
  assert.equal(h.body.lastElementChild, notice, '提示放在最下面，不把候選往下推');
  assert.deepEqual(h.doc.focusCalls, [], '不搶焦點');

  // 點候選照常套用
  h.cards()[1].click();
  assert.equal(h.applied.length, 1);
  assert.equal(h.applied[0][5], 'betterlyrics');

  // 關掉再開：從快取一次畫出，照原本排序，不再問
  h.picker.close();
  h.picker.open(TRACK);
  assert.equal(h.requests.length, 1, '有快取不再問');
  assert.deepEqual(h.cards().map((c) => /candidate-source[^>]*>([^<]+)</.exec(c.innerHTML)[1]), ['BetterLyrics', '酷狗音樂', 'lrc.red']);
  assert.equal(h.body.children[0].classList.contains('picker-health-notice'), true, '快取畫法跟以前一樣：提示在最上面');
});

test('都沒有命中：全部回來後才顯示原本的「沒有找到」', async () => {
  const h = page();
  h.picker.open({ ...TRACK, id: 't-none' });
  const req = h.requests[0];
  req.send({ type: 'update', success: true, status: 'start', candidates: [], pending: PENDING_ALL });
  req.send({ type: 'update', success: true, source: 'kugou', status: 'miss', candidates: [], pending: PENDING_ALL.slice(0, 1) });
  await h.tick();
  assert.doesNotMatch(h.body.textContent, /沒有找到/);
  assert.match(h.status().textContent, /還在問：BetterLyrics/);
  assert.ok(!h.status().classList.contains('is-inline'), '沒有候選時用原本置中的搜尋中樣式');
  req.send({ type: 'update', success: true, source: 'betterlyrics', status: 'miss', candidates: [], pending: [] });
  req.send({ type: 'done', success: true, candidates: [], providerHealth: [] });
  req.close();
  await h.tick();
  assert.match(h.body.textContent, /沒有找到任何來源的歌詞/);
  assert.equal(h.status(), null);
});

test('還在跑時關掉又打開同一首：接回去，不再問一次；關著的時候到的結果不畫，打開時補上', async () => {
  const h = page();
  h.picker.open(TRACK);
  const req = h.requests[0];
  req.send({ type: 'update', success: true, status: 'start', candidates: [], pending: PENDING_ALL });
  req.send({ type: 'update', success: true, source: 'kugou', status: 'success', candidates: [candidate('k', 'kugou', '酷狗音樂', 2)], pending: PENDING_ALL.slice(0, 1) });
  await h.tick();
  h.picker.close();
  req.send({ type: 'update', success: true, source: 'betterlyrics', status: 'success', candidates: [candidate('b', 'betterlyrics', 'BetterLyrics', 0)], pending: [{ name: 'lrcred', label: 'lrc.red' }] });
  await h.tick();
  assert.deepEqual(h.sources(), ['酷狗音樂'], '關著時不畫');
  h.picker.open(TRACK);
  assert.equal(h.requests.length, 1, '同一個搜尋還在跑，不再問');
  assert.equal(req.aborted, false);
  assert.deepEqual(h.sources(), ['酷狗音樂', 'BetterLyrics'], '依到達順序補上');
  assert.match(h.status().textContent, /還在問：lrc\.red/);
  // 再按一次「搜尋」（同樣的字）也不會重問
  h.picker.search();
  assert.equal(h.requests.length, 1);
});

test('換別首歌或改搜尋字：舊的連線中斷，晚到的舊結果不會畫上去', async () => {
  const h = page();
  h.picker.open(TRACK);
  const old = h.requests[0];
  old.send({ type: 'update', success: true, status: 'start', candidates: [], pending: PENDING_ALL });
  await h.tick();
  h.setTitle('紙船（另一版）');
  h.picker.search();
  assert.equal(h.requests.length, 2);
  assert.equal(old.aborted, true, '舊的請求被中止');
  old.send({ type: 'update', success: true, source: 'kugou', status: 'success', candidates: [candidate('old', 'kugou', '舊的結果', 2)], pending: [] });
  const fresh = h.requests[1];
  fresh.send({ type: 'update', success: true, status: 'start', candidates: [], pending: PENDING_ALL });
  fresh.send({ type: 'update', success: true, source: 'lrclib', status: 'success', candidates: [candidate('new', 'lrclib', 'LRCLIB', 4)], pending: PENDING_ALL.slice(1) });
  await h.tick();
  assert.deepEqual(h.sources(), ['LRCLIB']);
  assert.doesNotMatch(h.body.textContent, /舊的結果|查詢失敗/);

  // 換到別首歌
  h.picker.open({ id: 't2', artist: '', title: '別首歌', duration: 100 });
  assert.equal(fresh.aborted, true);
  fresh.send({ type: 'update', success: true, source: 'kugou', status: 'success', candidates: [candidate('late', 'kugou', '晚到的', 2)], pending: [] });
  await h.tick();
  assert.equal(h.cards().length, 0);
  assert.doesNotMatch(h.body.textContent, /晚到的|查詢失敗/);
});

test('串流中途斷線：已經出現的候選留著，最下面寫查詢失敗', async () => {
  const h = page();
  h.picker.open({ ...TRACK, id: 't-broken' });
  const req = h.requests[0];
  req.send({ type: 'update', success: true, source: 'kugou', status: 'success', candidates: [candidate('k', 'kugou', '酷狗音樂', 2)], pending: PENDING_ALL.slice(0, 1) });
  req.close();
  await h.tick();
  assert.deepEqual(h.sources(), ['酷狗音樂']);
  assert.equal(h.status(), null);
  assert.match(h.body.lastElementChild.textContent, /查詢失敗/);
});

test('伺服器兩分鐘內查過同樣的字（只送一次 done）：整批畫出、照原本排序，提示在最上面', async () => {
  const h = page();
  h.picker.open({ ...TRACK, id: 't-memo' });
  assert.match(h.status().textContent, /正在從各來源搜尋歌詞/);
  h.requests[0].send({ type: 'done', success: true, providerHealth: [{ name: 'kugou', state: 'paused' }],
    candidates: [candidate('b', 'betterlyrics', 'BetterLyrics', 0), candidate('k', 'kugou', '酷狗音樂', 2)] });
  h.requests[0].close();
  await h.tick();
  assert.deepEqual(h.sources(), ['BetterLyrics', '酷狗音樂']);
  assert.ok(h.body.children[0].classList.contains('picker-health-notice'));
  assert.equal(h.status(), null);
});


test('updated track duration does not reuse candidates cached before the duration was known', async () => {
  const h = page();
  h.picker.open({ ...TRACK, duration: 0 });
  const unknown = h.requests[0];
  unknown.send({ type: 'done', success: true, candidates: [candidate('long', 'betterlyrics', '長版本', 0)] });
  unknown.close(); await h.tick();
  h.picker.close();
  h.picker.open({ ...TRACK, duration: 0 });
  assert.equal(h.requests.length, 1, 'unchanged duration still reuses the cache');
  h.picker.close();

  h.picker.open({ ...TRACK, duration: 195.25 });
  assert.deepEqual(h.requests.map(r => r.payload.duration), [0, 195]);
  assert.equal(h.cards().length, 0, 'old candidates are not selectable while the new duration is checked');
  const known = h.requests[1];
  known.send({ type: 'done', success: true, candidates: [candidate('short', 'betterlyrics', '短版本', 0, { durationMatch: true })] });
  known.close(); await h.tick();
  assert.deepEqual(h.sources(), ['短版本']);
  assert.match(h.cards()[0].innerHTML, /時長吻合/);
  h.picker.close();
  h.picker.open({ ...TRACK, duration: 195.49 });
  assert.equal(h.requests.length, 2, 'equivalent rounded requests share the same result');
  assert.deepEqual(h.sources(), ['短版本']);
});

test('reopening for a corrected duration replaces an in-flight query with otherwise identical inputs', async () => {
  const h = page();
  h.picker.open(TRACK);
  h.requests[0].send({ type: 'update', success: true, candidates: [candidate('short', 'betterlyrics', '舊時長', 0)] });
  await h.tick();
  h.picker.close();
  h.picker.open({ ...TRACK, duration: 239 });
  assert.deepEqual(h.requests.map(r => r.payload.duration), [200, 239]);
  assert.equal(h.requests[0].aborted, true);
  assert.equal(h.cards().length, 0);
  h.requests[1].send({ type: 'done', success: true, candidates: [candidate('long', 'betterlyrics', '新時長', 0)] });
  h.requests[1].close(); await h.tick();
  assert.deepEqual(h.sources(), ['新時長']);
});

test('歌詞外觀預設的名稱：選字時 Enter/Escape 不會儲存或關閉；一般按鍵照舊', async () => {
  const elements = new Map();
  const id = (name) => {
    if (!elements.has(name)) {
      elements.set(name, Object.assign(new EventTarget(), {
        value: '', hidden: true, focus() {}, select() {}, classList: { toggle() {} },
      }));
    }
    return elements.get(name);
  };
  const modal = id('lyric-preset-name-modal');
  const input = id('lyric-preset-name-input');
  const start = src.indexOf('  function askLyricPresetName(');
  const end = src.indexOf('  function initLyricPresetControls(', start);
  assert.ok(start >= 0 && end > start);
  const panel = { document: { getElementById: id }, setTimeout: (fn) => fn() };
  vm.runInNewContext(src.slice(start, end), panel);
  const key = (name, opts = {}) => input.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: name, ...opts }));

  const saving = panel.askLyricPresetName('初始名稱');
  input.value = '聲ㄩ';
  assert.equal(key('Enter', { isComposing: true, keyCode: 13 }), true);
  assert.equal(modal.hidden, false);
  assert.equal(key('Escape', { isComposing: true, keyCode: 27 }), true);
  assert.equal(modal.hidden, false);
  assert.equal(key('Enter', { isComposing: false, keyCode: 229 }), true);
  assert.equal(modal.hidden, false);
  input.value = '聲嶼藍光';
  key('Enter');
  assert.equal(await saving, '聲嶼藍光');
  assert.equal(modal.hidden, true);

  const cancelled = panel.askLyricPresetName('不儲存');
  key('Escape');
  assert.equal(await cancelled, '');
  assert.equal(modal.hidden, true);
});
