'use strict';
// 歌詞時間軸編輯器按「套用」卻沒送出去（斷線、橋接還沒準備好）：視窗不能關、編輯不能丟。
// 用真的 app-lyrics-timeline.js、lyric-word-timing.js、socket-client.js 與 app.js 的橋接，
// 在 vm 裡配一個很小的假 DOM，照使用者的操作（改字、展開逐字微調、改行時間、加行、刪行與復原）走一遍。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8');
const src = read('app-lyrics-timeline.js');
const wordTiming = read('lyric-word-timing.js');
const socket = read('socket-client.js');
const copy = (value) => JSON.parse(JSON.stringify(value));

// 寬鬆的假元素：查得到的東西一律給一個新的假元素，事件監聽記下來讓測試自己觸發。
class FakeEl {
  constructor(tag = 'div') {
    this.tagName = String(tag).toUpperCase();
    this.listeners = {};
    this.dataset = {};
    this.style = { setProperty() {} };
    this.hidden = false;
    this.value = '';
    this.innerHTML = '';
    this.textContent = '';
    this.className = '';
    this.isConnected = true;
    this.offsetWidth = 120;
    this.offsetHeight = 90;
    this.nextElementSibling = null;
    this.previousElementSibling = null;
    this.classList = { add() {}, remove() {}, contains: () => false, toggle() {} };
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  fire(type, event = {}) { (this.listeners[type] || []).forEach((fn) => fn({ preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, ...event })); }
  querySelector() { return new FakeEl(); }
  querySelectorAll() { return []; }
  closest() { return null; }
  contains() { return false; }
  get firstElementChild() { return new FakeEl(); }
  setAttribute() {}
  getAttribute() { return null; }
  appendChild(child) { return child; }
  replaceChildren() {}
  replaceWith() {}
  remove() {}
  before() {}
  after() {}
  focus() {}
  blur() {}
  select() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, right: 100, bottom: 20, width: 100, height: 20 }; }
}

// 委派事件的目標：closest(selector) 只對指定的選擇器回一個帶 dataset 的元素
const target = (selector, dataset) => {
  const el = new FakeEl('button');
  el.dataset = dataset;
  return { closest: (s) => (s === selector ? el : null) };
};

function editor({ connected = false, bridge = true, lines = null } = {}) {
  const events = {}, sent = [], toasts = [], created = [], keys = {}, windowEvents = new FakeEl(), seeks = [], previews = [];
  let onManualSend;
  const krc = (time, parts) => ({
    time, text: parts.map((p) => p[0]).join(''), phonetic: '',
    words: parts.map(([text, start, duration]) => ({ text, start, duration, phonetic: '' })),
  });
  const track = {
    id: 'song', title: '歌',
    lyrics: 'synthetic lyrics', lyricsType: 'krc', lyricsSource: 'manual',
    // 故意不照時間排：套用時要排好
    parsedLyrics: lines ? copy(lines) : [
      krc(2400, [['Hold ', 0, 400], ['on', 400, 400]]),
      krc(1200, [['甲', 0, 300], ['乙', 300, 300], ['丙', 600, 300]]),
      krc(4000, [['丁', 0, 300], ['戊', 300, 300]]),
    ],
  };
  const original = copy(track.parsedLyrics);
  const another = { id: 'another', title: '另一首' };
  const state = { playlist: [track, another], currentTrackIndex: 0, lastPlayTimeMs: 0, currentOffsetMs: 0 };
  const domCache = {};
  const dom = new Proxy(domCache, { get: (o, k) => (typeof k === 'string' ? (o[k] ||= new FakeEl()) : undefined) });
  dom.ltModal.hidden = true;
  // 選中的字卡：記下有沒有被聚焦（拆開／合併重畫之後焦點要回到它）
  const chipFocus = [];
  const baseQuery = dom.ltRows.querySelector.bind(dom.ltRows);
  dom.ltRows.querySelector = (sel) => {
    if (sel === '.lt-words') return created.filter((el) => el.className === 'lt-words').at(-1) || null;
    if (sel !== '.lt-chip.is-sel') return baseQuery(sel);
    const chip = new FakeEl('button');
    chip.focus = () => chipFocus.push('chip');
    return chip;
  };
  const body = new FakeEl('body');
  const document = {
    body, activeElement: body,
    createElement: (tag) => {
      const el = new FakeEl(tag);
      const descendants = new Map();
      el.querySelector = (sel) => {
        if (!['.lt-wscale span:last-child', '.lt-wbar'].includes(sel)) return new FakeEl();
        if (!descendants.has(sel)) descendants.set(sel, new FakeEl());
        return descendants.get(sel);
      };
      created.push(el);
      return el;
    },
    createDocumentFragment: () => new FakeEl(),
    addEventListener() {},
  };
  const ctx = vm.createContext({
    document,
    window: { I18n: { t: (key, vars) => key === 'lyricsTimeline.seconds' ? vars.s : key, translate: (text) => text }, addEventListener(name, fn) { keys[name] = fn; windowEvents.addEventListener(name, fn); }, innerWidth: 1280, innerHeight: 800 },
    console: { warn() {}, log() {}, error() {} },
    SharedUtils: { escapeHtml: (s) => String(s) },
    AppShared: {
      dom, state,
      showToast: (...args) => toasts.push(args),
      seekToSeconds: (value) => seeks.push(value),
      renderPlaylist() {}, renderLyricsPreview(lyrics) { previews.push(lyrics); }, updateOffsetDisplay() {},
      lyricS2T: { ensure: () => Promise.resolve(), convert: (s) => s, ready: () => false, enabled: () => false },
    },
    io: () => ({
      on: (name, fn) => { events[name] = fn; }, onAny() {},
      emit(name, data) { if (name === 'lyrics:manual') { sent.push(copy(data)); onManualSend?.(data); } },
    }),
  });
  const vk = read('app.js').match(/    applyManualLyrics: [^\n]+\n      AppShared\.applyManualLyrics\([^\n]+\),/);
  assert.ok(vk, 'app.js 的 VKState.applyManualLyrics 橋接');
  vm.runInContext(wordTiming, ctx);
  vm.runInContext(socket + '\nSocketClient.init("controller");\n'
    + (bridge ? 'window.VKState = {' + vk[0] + '};\n' : ''), ctx);
  vm.runInContext(src, ctx);
  if (connected) events.connect();

  const click = (t) => dom.ltRows.fire('click', { target: t });
  const lastInput = () => created.filter((el) => el.tagName === 'INPUT').pop();
  const typeText = (id, text) => {
    click(target('[data-lt-edit]', { ltEdit: String(id) }));
    const input = lastInput();
    input.value = text;
    input.fire('keydown', { key: 'Enter' });
  };
  const menu = (id, action) => {
    click(target('[data-lt-more]', { ltMore: String(id) }));
    const el = created.find((m) => m.className === 'lt-menu');
    el.fire('click', { target: target('[data-lt-menu]', { ltMenu: action }) });
  };
  return {
    state, track, another, original, sent, toasts, seeks, previews,
    afterSend: fn => { onManualSend = fn; },
    previewLyrics: (...args) => ctx.AppShared.applyManualLyrics(...args),
    windowEvent: (name, event) => windowEvents.fire(name, event),
    modal: dom.ltModal,
    open: () => dom.btnLyricsTimeline.fire('click'),
    apply: () => dom.ltApply.fire('click'),
    cancel: () => dom.ltCancel.fire('click'),
    close: () => dom.ltClose.fire('click'),
    focusInput: (id, klass, value) => {
      if (klass === 'lt-text-input') click(target('[data-lt-edit]', { ltEdit: String(id) }));
      const input = klass === 'lt-text-input' ? lastInput() : new FakeEl('input');
      input.value = value;
      input.classList.contains = (name) => name === klass;
      input.closest = (name) => name === '.lt-row' ? { dataset: { idx: String(id) } } : null;
      dom.ltRows.contains = (element) => element === input;
      document.activeElement = input;
      return input;
    },
    connect: () => events.connect(),
    typeText, menu,
    nudgeLine: (id, ms) => click(target('[data-lt-nudge]', { idx: String(id), ltNudge: String(ms) })),
    expand: (id) => click(target('[data-lt-words]', { ltWords: String(id) })),
    selectWord: (k) => click(target('[data-lt-chip]', { ltChip: String(k) })),
    wordAction: (act) => click(target('[data-lt-act]', { ltAct: act })),
    undoDelete: (id) => click(target('[data-lt-undel]', { ltUndel: String(id) })),
    created, chipFocus, key: (key) => keys.keydown({ key, preventDefault() {}, stopImmediatePropagation() {} }),
    // 最後一次畫出來的逐字區 HTML（看按鈕有沒有 disabled）
    area: () => created.filter((el) => el.className === 'lt-words').pop().innerHTML,
    scaleEnd: () => {
      const current = created.filter((el) => el.className === 'lt-words').at(-1);
      return current?.querySelector('.lt-wscale span:last-child')?.textContent ||
        /lt-wscale[^>]*><span>[^<]*<\/span><span>([^<]*)/.exec(current?.innerHTML || '')?.[1];
    },
    stamp: (ms) => { state.lastPlayTimeMs = ms; dom.ltRows.fire('pointerdown', { target: target('[data-lt-act="stamp"]', { ltAct: 'stamp' }) }); },
  };
}

test('accidental timeline backdrop clicks preserve changes without stopping normal dismiss and Apply', () => {
  const h = editor({ connected: true });
  const backdrop = () => h.modal.fire('click', { target: h.modal });
  h.open();
  h.modal.fire('click', { target: new FakeEl() });
  assert.equal(h.modal.hidden, false);
  h.expand(1);
  backdrop();
  assert.equal(h.modal.hidden, true, 'just opening word controls does not mark the timeline changed');
  h.open();
  h.nudgeLine(0, 100);
  h.typeText(1, '甲七丙');
  backdrop();
  assert.equal(h.modal.hidden, false, 'outside click cannot discard a changed timeline');
  assert.equal(h.sent.length, 0);
  h.apply();
  assert.equal(h.modal.hidden, true);
  assert.equal(h.sent.length, 1);
  assert.deepEqual(h.sent[0].parsedLyrics.map((line) => [line.time, line.text]),
    [[1200, '甲七丙'], [2500, 'Hold on'], [4000, '丁戊']]);
  for (const discard of [h.cancel, h.close]) {
    h.open();
    h.nudgeLine(0, 100);
    discard();
    assert.equal(h.modal.hidden, true, 'explicit discard still works');
  }
  assert.equal(h.sent.length, 1, 'outside clicks or discards did not send any lyric change');
});

test('accidental timeline backdrop clicks preserve active, uncommitted text and time inputs', () => {
  for (const [klass, original, revised] of [
    ['lt-time', '0:02.40', '0:02.'],
    ['lt-text-input', 'Hold on', 'Hold my hand'],
  ]) {
    const h = editor({ connected: true });
    h.open();
    const input = h.focusInput(0, klass, original);
    let prevented = false;
    const press = () => h.modal.fire('pointerdown', { target: h.modal, preventDefault() { prevented = true; } });
    press();
    assert.equal(prevented, false, 'unchanged input does not block the backdrop');
    input.value = revised;
    press();
    assert.equal(prevented, true, 'keep the current field from blurring before click');
    h.modal.fire('click', { target: h.modal });
    assert.equal(h.modal.hidden, false);
    assert.equal(input.value, revised);
    assert.equal(h.sent.length, 0, 'guard does not automatically save the active input');
  }
});

test('accidental timeline backdrop clicks distinguish no stamps, partial stamping, and restored state', () => {
  const h = editor({ lines: [{ time: 2400, text: '甲乙' }, { time: 7300, text: '丙' }] });
  const tap = () => { h.open(); h.expand(0); h.wordAction('tap'); };
  const backdrop = () => h.modal.fire('click', { target: h.modal });
  tap();
  backdrop();
  assert.equal(h.modal.hidden, true, 'entering word timing mode without stamps is harmless');
  tap();
  h.stamp(2400);
  backdrop();
  assert.equal(h.modal.hidden, false, 'a same-start first stamp is still a live draft');
  h.key('Backspace');
  backdrop();
  assert.equal(h.modal.hidden, true, 'undo of the only stamp restores clean dismissal');
  tap();
  h.stamp(2400);
  h.key('Escape');
  backdrop();
  assert.equal(h.modal.hidden, false, 'a partial word draft survives leaving stamp mode');
  h.wordAction('restore');
  backdrop();
  assert.equal(h.modal.hidden, true, 'restoring the line also clears the partial draft');
});

const wordsOf = (line) => line.words.map((w) => [w.text, w.start, w.duration]);

const chipStarts = (h) => Array.from(h.area().matchAll(/class="lt-chip-s">([^<]*)<\/span>/g), (match) => match[1]);
const editedLine = (text) => [
  { time: 1000, text, phonetic: '', translation: 'Synthetic translation' },
  { time: 3500, text: '下一句', phonetic: '' },
];
function setStart(h, index, ms) {
  h.selectWord(index);
  h.state.lastPlayTimeMs = ms - h.state.currentOffsetMs;
  h.wordAction('wnow');
}

test('correcting an untimed word keeps confirmed partial starts and sends them only on Apply after the row is complete', () => {
  const h = editor({ connected: true, lines: editedLine('甲乙丙') });
  h.state.currentOffsetMs = 75;
  h.open();
  h.expand(0);
  setStart(h, 0, 1225);
  assert.deepEqual(chipStarts(h), ['+0.23', '', '']);
  h.typeText(0, '甲乙丁');
  assert.deepEqual(chipStarts(h), ['+0.23', '', '']);
  assert.equal(h.sent.length, 0);
  assert.deepEqual(h.track.parsedLyrics, h.original);
  setStart(h, 1, 1500);
  setStart(h, 2, 1740);
  assert.equal(h.sent.length, 0);
  h.apply();
  assert.equal(h.sent.length, 1);
  const payload = h.sent[0];
  assert.equal(payload.keepOffset, true);
  assert.equal(payload.source, 'manual');
  assert.equal(payload.edited, true);
  assert.equal(h.state.currentOffsetMs, 75);
  const first = payload.parsedLyrics[0];
  assert.equal(first.time, 1000);
  assert.equal(first.text, '甲乙丁');
  assert.equal(first.translation, 'Synthetic translation');
  assert.deepEqual(first.words.map((word) => [word.text, word.start]), [['甲', 225], ['乙', 500], ['丁', 740]]);
  assert.deepEqual(payload.parsedLyrics[1], h.original[1]);
});

test('partial starts keep their exact index for repeated graphemes and mixed-word lyrics', () => {
  const repeated = editor({ lines: editedLine('甲甲丙') });
  repeated.open();
  repeated.expand(0);
  setStart(repeated, 0, 1225);
  setStart(repeated, 1, 1430);
  repeated.typeText(0, '甲甲丁');
  assert.deepEqual(chipStarts(repeated), ['+0.23', '+0.43', '']);

  const mixed = editor({ lines: editedLine('甲 river') });
  mixed.open();
  mixed.expand(0);
  setStart(mixed, 0, 1270);
  mixed.typeText(0, '甲 mist');
  assert.deepEqual(chipStarts(mixed), ['+0.27', '']);
});

test('editing a timed word, insertion, removal or a change in split keeps the previous conservative rebuild', () => {
  for (const [original, edited, count] of [
    ['甲乙丙', '丁乙丙', 3],
    ['甲乙丙', '甲乙丙丁', 4],
    ['甲乙丙', '甲丙', 2],
    ['甲 beta', '甲 bet a', 3],
    ['甲乙甲', '乙甲甲', 3],
  ]) {
    const h = editor({ lines: editedLine(original) });
    h.open();
    h.expand(0);
    setStart(h, 0, 1250);
    assert.equal(chipStarts(h)[0], '+0.25');
    h.typeText(0, edited);
    assert.deepEqual(chipStarts(h), Array(count).fill(''), edited);
    assert.equal(h.sent.length, 0);
  }
});

test('unchanged text preserves starts; undoing delete, restoring the row and Cancel retain their original meanings', () => {
  const h = editor({ connected: true, lines: editedLine('甲乙丙') });
  h.open();
  h.expand(0);
  setStart(h, 0, 1250);
  h.typeText(0, '甲乙丙');
  assert.deepEqual(chipStarts(h), ['+0.25', '', '']);
  h.menu(0, 'delete');
  h.undoDelete(0);
  h.expand(0);
  assert.deepEqual(chipStarts(h), ['+0.25', '', '']);
  h.wordAction('restore');
  assert.deepEqual(chipStarts(h), ['', '', '']);
  setStart(h, 0, 1350);
  h.typeText(0, '甲乙丙');
  h.cancel();
  assert.equal(h.modal.hidden, true);
  h.open();
  h.expand(0);
  assert.deepEqual(chipStarts(h), ['', '', '']);
  assert.deepEqual(h.track.parsedLyrics, h.original);
  assert.equal(h.sent.length, 0);
});


test('offline Apply keeps the modal and every edit (text, word timing, line time, added and deleted rows with undo); retry sends once for the original song', () => {
  const h = editor();
  h.open();
  assert.equal(h.modal.hidden, false);
  h.typeText(1, '甲七丙');           // 改字：逐字時間要搬到新字上
  h.expand(1);                        // 展開逐字，選第三個字往後 0.05 秒
  h.selectWord(2);
  h.wordAction('wplus');           // 字的起點往後挪：前一個字變長、這個字變短
  h.nudgeLine(0, 100);                // 第一列整行往後 0.1 秒
  h.menu(2, 'below');                 // 最後一列下面加一行
  h.typeText(3, '新的一行');
  h.menu(0, 'delete');                // 刪掉第一列（套用前可以復原）

  h.apply();
  assert.equal(h.modal.hidden, false, '沒送出去：視窗不關');
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.toasts.at(-1), ['lyrics.timelineNotSent', 'warning']);

  // 編輯還在：刪掉的列仍可以復原，復原後再送
  h.undoDelete(0);
  h.state.currentTrackIndex = 1;      // 期間換到別首歌
  h.connect();
  assert.deepEqual(h.sent, [], '連上線不會自己送出');
  h.apply();
  assert.equal(h.modal.hidden, true, '送出後才關');
  assert.deepEqual(h.toasts.at(-1), ['lyricsTimeline.applied']);
  assert.equal(h.sent.length, 1);
  const payload = h.sent[0];
  assert.equal(payload.trackId, 'song');
  assert.equal(payload.source, 'manual');
  assert.equal(payload.edited, true);
  assert.equal(payload.keepOffset, true);
  const lines = payload.parsedLyrics;
  assert.deepEqual(lines.map((l) => [l.time, l.text]), [[1200, '甲七丙'], [2500, 'Hold on'], [4000, '丁戊'], [4600, '新的一行']]);
  assert.deepEqual(wordsOf(lines[0]), [['甲', 0, 300], ['七', 300, 350], ['丙', 650, 250]]);
  assert.deepEqual(wordsOf(lines[1]), [['Hold ', 0, 400], ['on', 400, 400]]);
  assert.match(payload.lyrics, /甲<0,300>七<300,350>丙<650,250>/, '原始文字照編輯結果重建');
  assert.equal(h.another.parsedLyrics, undefined);
});

test('editing after a failed Apply keeps working and the retry sends the latest edit', () => {
  const h = editor();
  h.open();
  h.typeText(1, '甲乙丁');
  h.apply();
  assert.equal(h.modal.hidden, false);
  h.typeText(1, '甲乙戊');
  h.connect();
  h.apply();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].parsedLyrics.find((l) => l.time === 1200).text, '甲乙戊');
});

test('a missing bridge cannot falsely close edits; deliberately closing still works', () => {
  const h = editor({ bridge: false, connected: true });
  h.open();
  h.typeText(1, '甲七丙');
  h.apply();
  assert.equal(h.modal.hidden, false);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.toasts.at(-1), ['lyrics.timelineNotSent', 'warning']);
  h.cancel();
  assert.equal(h.modal.hidden, true);
  // 關掉後編輯丟掉：再按套用什麼都不送，重開看到的是歌本來的樣子
  h.apply();
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.track.parsedLyrics, h.original);
});

test('timeline not-sent message is translated in all five locales', () => {
  const i18n = require('../public/js/i18n');
  const key = 'lyrics.timelineNotSent';
  const values = i18n.LOCALES.map((locale) => {
    i18n.setLocale(locale, { persist: false, reload: false });
    return i18n.t(key);
  });
  assert.ok(values.every((text) => text !== key));
  assert.equal(new Set(values).size, 5);
});

test('tap-along track change warning is translated in all five locales', () => {
  const i18n = require('../public/js/i18n');
  const key = 'lyricsTimeline.tapTrackChanged';
  const values = i18n.LOCALES.map((locale) => {
    i18n.setLocale(locale, { persist: false, reload: false });
    return i18n.t(key);
  });
  assert.ok(values.every((text) => text !== key));
  assert.equal(new Set(values).size, 5);
});

// ─── 拆開／跟下一個合併（真的編輯器檔案、假頁面）───
const pairLines = () => [
  { time: 1000, text: '我們一起唱', phonetic: '', words: [['我們', 0, 800], ['一起', 1000, 600], ['唱', 1620, 380]].map(([text, start, duration]) => ({ text, start, duration, phonetic: `p-${text}` })) },
  { time: 5000, text: '你好嗎', phonetic: '' },
];
const disabledOf = (html, act) => new RegExp(`data-lt-act="${act}"[^>]* disabled`).test(html);

test('split and merge buttons: one chip holding two characters becomes two timed chips; payload keeps other words and drops the changed words\' phonetic', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open();
  h.expand(0);
  h.selectWord(0);
  assert.equal(disabledOf(h.area(), 'wsplit'), false, 'two characters can be split');
  assert.equal(disabledOf(h.area(), 'wmerge'), false);
  h.wordAction('wsplit');
  assert.deepEqual(h.chipFocus, ['chip'], 'focus goes back to the selected chip');
  // 拆開後選中第一段「我」，它可以再往右併回去，但單字不能再拆
  assert.equal(disabledOf(h.area(), 'wsplit'), true);
  assert.match(h.area(), /lyricsTimeline\.splitDisabled/);
  h.wordAction('wmerge');                       // 我＋們 → 我們
  assert.equal(h.chipFocus.length, 2);
  h.wordAction('wsplit');                       // 再拆一次，送出的就是拆開的樣子
  h.apply();
  assert.equal(h.sent.length, 1);
  const first = h.sent[0].parsedLyrics.find((l) => l.time === 1000);
  assert.deepEqual(wordsOf(first), [['我', 0, 400], ['們', 400, 400], ['一起', 1000, 600], ['唱', 1620, 380]]);
  assert.deepEqual(first.words.map((w) => w.phonetic), ['', '', 'p-一起', 'p-唱'], '拆出來的字拼音清掉，其他字不動');
  assert.ok(first.words.every((w) => !('endAbs' in w) && !('tailGap' in w)));
  assert.equal(first.text, '我們一起唱');
  assert.equal(h.sent[0].edited, true, '走跟改字一樣的「編輯過」路徑');
  assert.match(h.sent[0].lyrics, /我<0,400>們<400,400>一起<1000,600>唱<1620,380>/, '原始文字照新分法重建');
});

test('splitting a word after moving the following word earlier leaves that confirmed time in place', () => {
  const lines = pairLines();
  lines[0].translation = 'We sing together';
  const h = editor({ connected: true, lines });
  h.open(); h.expand(0);
  h.selectWord(1); h.state.lastPlayTimeMs = 1250; h.wordAction('wnow');
  h.selectWord(0); h.wordAction('wsplit');
  assert.equal(h.sent.length, 0);
  assert.deepEqual(h.chipFocus, ['chip']);
  h.apply();
  assert.equal(h.sent.length, 1);
  const payload = h.sent[0];
  const [first, second] = payload.parsedLyrics;
  assert.deepEqual(wordsOf(first), [['我', 0, 125], ['們', 125, 125], ['一起', 250, 1350], ['唱', 1620, 380]]);
  assert.equal(first.text, lines[0].text);
  assert.equal(first.translation, lines[0].translation);
  assert.deepEqual(first.words.map(w => w.phonetic), ['', '', 'p-一起', 'p-唱']);
  assert.deepEqual(second, lines[1]);
  assert.match(payload.lyrics, /我<0,125>們<125,125>一起<250,1350>唱<1620,380>/);
  assert.equal(payload.edited, true);
});

test('splitting honors an explicitly aligned zero for the following word', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open(); h.expand(0);
  h.selectWord(1); h.state.lastPlayTimeMs = 1000; h.wordAction('wnow');
  h.selectWord(0); h.wordAction('wsplit');
  h.apply();
  assert.equal(h.sent.length, 1);
  assert.deepEqual(wordsOf(h.sent[0].parsedLyrics[0]), [['我', 0, 0], ['們', 0, 0], ['一起', 0, 1600], ['唱', 1620, 380]]);
});

test('splitting preserves a legal pause and restoring a line still restores all original timings', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open(); h.expand(0);
  h.selectWord(1); h.state.lastPlayTimeMs = 1900; h.wordAction('wnow');
  h.selectWord(0); h.wordAction('wsplit');
  h.apply();
  assert.deepEqual(wordsOf(h.sent[0].parsedLyrics[0]), [['我', 0, 400], ['們', 400, 400], ['一起', 900, 700], ['唱', 1620, 380]]);
  const restore = editor({ connected: true, lines: pairLines() });
  restore.open(); restore.expand(0);
  restore.selectWord(1); restore.state.lastPlayTimeMs = 1250; restore.wordAction('wnow');
  restore.selectWord(0); restore.wordAction('wsplit'); restore.wordAction('restore');
  assert.equal(restore.sent.length, 0);
  restore.apply();
  assert.deepEqual(restore.sent[0].parsedLyrics, pairLines());
});

test('merge button: joins with the next chip, is disabled on the last chip, and the merged chip stays selected', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open();
  h.expand(0);
  h.selectWord(2);
  assert.equal(disabledOf(h.area(), 'wmerge'), true, 'last chip of the line');
  assert.match(h.area(), /lyricsTimeline\.mergeDisabled/);
  h.wordAction('wmerge');                        // 最後一格：不動
  assert.deepEqual(h.chipFocus, []);
  h.selectWord(1);
  h.wordAction('wmerge');                        // 一起＋唱
  assert.equal(disabledOf(h.area(), 'wmerge'), true, '併完它變成最後一格');
  h.apply();
  const first = h.sent[0].parsedLyrics.find((l) => l.time === 1000);
  assert.deepEqual(wordsOf(first), [['我們', 0, 800], ['一起唱', 1000, 1000]]);
  assert.deepEqual(first.words.map((w) => w.phonetic), ['p-我們', '']);
});

test('line without word timing: the custom grouping stays in the draft, is used by Spread evenly and Tap along, and Restore undoes it', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open();
  h.expand(1);
  h.selectWord(0);
  assert.equal(disabledOf(h.area(), 'wsplit'), true, '你 is a single character');
  h.wordAction('wmerge');                        // 你＋好
  h.wordAction('wsplit');                        // 拆回去
  h.wordAction('wmerge');                        // 再併一次：你好｜嗎
  h.expand(1); h.expand(1);                      // 收起再展開：分法還在，不會從 line.text 重切
  h.selectWord(0);
  assert.equal(disabledOf(h.area(), 'wsplit'), false, '你好 仍是一格');
  // 邊聽邊敲用併過的分法：兩格＋結尾共三下
  h.wordAction('tap');
  assert.doesNotMatch(h.area(), /data-lt-act="wsplit"/);
  h.wordAction('wsplit');                        // 敲的時候不動分法
  h.stamp(5000); h.stamp(5600); h.stamp(6200);
  h.apply();
  let line = h.sent.at(-1).parsedLyrics.find((l) => l.time === 5000);
  assert.deepEqual(wordsOf(line), [['你好', 0, 600], ['嗎', 600, 600]]);
  assert.equal(h.sent.at(-1).edited, true);
  // 還原這一句：回到逐句、每字一格
  const h2 = editor({ connected: true, lines: pairLines() });
  h2.open(); h2.expand(1); h2.selectWord(0);
  h2.wordAction('wmerge');
  h2.wordAction('even');                         // 平均分配用併過的分法：兩格
  h2.wordAction('restore');
  h2.wordAction('even');                         // 還原後重新切：三格
  h2.apply();
  line = h2.sent[0].parsedLyrics.find((l) => l.time === 5000);
  assert.deepEqual(line.words.map((w) => w.text), ['你', '好', '嗎']);
  const h3 = editor({ connected: true, lines: pairLines() });
  h3.open(); h3.expand(1); h3.selectWord(0);
  h3.wordAction('wmerge');
  h3.wordAction('even');
  h3.apply();
  assert.deepEqual(h3.sent[0].parsedLyrics.find((l) => l.time === 5000).words.map((w) => w.text), ['你好', '嗎'], '平均分配用併過的分法');
  // 沒有每個字都有時間就不寫成逐字：只併不敲，套用後仍是逐句
  const h4 = editor({ connected: true, lines: pairLines() });
  h4.open(); h4.expand(1); h4.selectWord(0);
  h4.wordAction('wmerge');
  h4.apply();
  assert.equal(h4.sent[0].parsedLyrics.find((l) => l.time === 5000).words, undefined);
  assert.equal(h4.sent[0].edited, undefined);
});
test('tap, undo, switch song and retry follow a single timeline commit across generated reconnects', () => {
  const first = pairLines()[0];
  for (let scenario = 0; scenario < 24; scenario++) {
    const h = editor({ lines: pairLines() });
    h.open();
    h.expand(0);
    const selected = scenario % 2;
    h.selectWord(selected);
    assert.equal(disabledOf(h.area(), 'wsplit'), false);
    h.wordAction('wsplit');
    assert.equal(disabledOf(h.area(), 'wsplit'), true);
    h.selectWord(3);
    assert.equal(disabledOf(h.area(), 'wmerge'), true);
    h.selectWord(selected);
    h.wordAction('wmerge');
    assert.equal(disabledOf(h.area(), 'wsplit'), false);
    assert.equal(h.chipFocus.length, 2);

    const start = 1100 + scenario * 11;
    const durations = [180 + scenario, 370 - scenario, 290 + 2 * scenario];
    const expected = durations.map((duration, i) => [
      first.words[i].text,
      durations.slice(0, i).reduce((sum, part) => sum + part, 0),
      duration,
    ]);
    h.wordAction('tap');
    h.stamp(start);
    const next = start + durations[0];
    h.stamp(next + 40);
    h.key('Backspace');
    h.stamp(next);
    h.stamp(next - 1);
    h.stamp(next + durations[1]);
    h.stamp(next + durations[1] + durations[2]);
    for (let retry = 0; retry <= scenario % 4; retry++) {
      h.apply();
      assert.equal(h.modal.hidden, false);
      assert.equal(h.sent.length, 0);
    }
    if (scenario % 3) h.state.currentTrackIndex = 1;
    h.connect();
    assert.equal(h.sent.length, 0);
    h.apply();
    h.apply();
    assert.equal(h.sent.length, 1);
    const payload = h.sent[0];
    assert.equal(payload.trackId, h.track.id);
    assert.equal(payload.keepOffset, true);
    assert.equal(payload.edited, true);
    assert.equal(payload.parsedLyrics[0].time, start);
    assert.deepEqual(wordsOf(payload.parsedLyrics[0]), expected, 'scenario ' + scenario);
    assert.equal(h.another.parsedLyrics, undefined);
    assert.equal(h.modal.hidden, true);
  }
});

test('timeline controls and dynamic notices translate after every locale switch', () => {
  const i18n = require('../public/js/i18n');
  const previous = i18n.current();
  const keys = ['expand', 'collapse', 'split', 'merge', 'playLine', 'tap', 'tapButton', 'tapUndo', 'tapDone', 'allDeleted'];
  const literals = ['（空行）', '請先選一首歌', '時間格式錯誤，請用 分:秒.百分秒（例如 1:23.45）', '歌詞上傳失敗:'];
  const track = new Map(keys.map((key) => [key, new Set()]));
  const raw = new Map(literals.map((value) => [value, new Set()]));
  try {
    for (const locale of i18n.LOCALES) {
      i18n.setLocale(locale, { persist: false, reload: false });
      for (const key of keys) {
        const fullKey = 'lyricsTimeline.' + key;
        const translated = i18n.t(fullKey);
        assert.ok(translated.trim());
        assert.notEqual(translated, fullKey);
        track.get(key).add(translated);
      }
      for (const literal of literals) raw.get(literal).add(i18n.translate(literal));
      for (const seconds of ['0.13', '3.25', '25.34']) {
        const text = i18n.t('lyricsTimeline.seconds', { s: seconds });
        assert.ok(text.includes(seconds));
        assert.doesNotMatch(text, /\{s\}/);
      }
    }
    for (const [key, values] of [...track, ...raw]) assert.ok(values.size >= 4, key);
  } finally {
    i18n.setLocale(previous, { persist: false, reload: false });
  }
});

test('undoing the first tap before leaving tap-along does not move the line on a later word nudge', () => {
  const h = editor({ connected: true });
  h.open();
  h.expand(1);
  h.wordAction('tap');
  h.stamp(1700);
  h.key('Backspace');
  h.key('Escape');
  h.selectWord(1);
  h.wordAction('wplus');
  h.apply();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].trackId, 'song');
  assert.equal(h.sent[0].keepOffset, true);
  const line = h.sent[0].parsedLyrics.find((entry) => entry.text === '甲乙丙');
  assert.equal(line.time, 1200);
  assert.deepEqual(wordsOf(line), [['甲', 0, 350], ['乙', 350, 250], ['丙', 600, 300]]);
});

test('a retap undone completely keeps the earlier partial draft and its absolute word starts', () => {
  const h = editor({ connected: true, lines: [{ time: 1200, text: '甲乙丙', phonetic: '' }] });
  h.open(); h.expand(0); h.wordAction('tap');
  h.stamp(1300); h.stamp(1500); h.key('Escape');

  h.wordAction('tap');
  h.stamp(1700);
  h.key('Backspace'); h.key('Escape');
  h.selectWord(2);
  h.state.lastPlayTimeMs = 1800;
  h.wordAction('wnow');
  h.apply();

  assert.equal(h.sent.length, 1);
  const [line] = h.sent[0].parsedLyrics;
  assert.equal(line.time, 1300);
  assert.deepEqual(line.words.map((w) => w.start), [0, 200, 500]);
});

test('undoing one of two taps still keeps the accepted first tap on Escape', () => {
  const h = editor({ connected: true });
  h.open(); h.expand(1); h.wordAction('tap');
  h.stamp(1300); h.stamp(1600);
  h.key('Backspace'); h.key('Escape');
  assert.equal(h.sent.length, 0);
  h.apply();

  const line = h.sent[0].parsedLyrics.find((entry) => entry.text === '甲乙丙');
  assert.equal(line.time, 1300);
  assert.deepEqual(wordsOf(line), [['甲', 0, 200], ['乙', 200, 300], ['丙', 500, 300]]);
});

test('Apply during tap-along keeps an accepted zero start and equal-time row order', () => {
  const h = editor({
    connected: true,
    lines: [
      { time: 1200, text: '甲乙', words: [{ text: '甲', start: 0, duration: 300 }, { text: '乙', start: 300, duration: 300 }] },
      { time: 0, text: '同時間', phonetic: '' },
      { time: 4000, text: '另一列', phonetic: '' },
    ],
  });
  h.open();
  h.nudgeLine(2, 100);
  h.expand(0);
  h.wordAction('tap');
  // The same signed offset is still used by the real event path.
  h.state.currentOffsetMs = -200;
  h.stamp(200);
  h.apply();

  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].keepOffset, true);
  const lines = h.sent[0].parsedLyrics;
  assert.deepEqual(lines.map(({ time, text }) => [time, text]), [[0, '甲乙'], [0, '同時間'], [4100, '另一列']]);
  assert.deepEqual(wordsOf(lines[0]), [['甲', 0, 1500], ['乙', 1500, 300]]);
});

test('tap-along ends on a new playlist entry, preserving earlier edits and never applying automatically', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.track.entryId = 'first';
  h.open();
  h.typeText(0, '我們還要唱');
  h.expand(1);
  h.wordAction('tap');
  h.stamp(5200);
  const encore = { ...h.track, entryId: 'encore' };
  // A status refresh of the same entry is not a song change.
  h.state.playlist[0] = { ...h.track };
  h.windowEvent('track:loaded', { detail: { track: h.state.playlist[0] } });
  assert.match(h.area(), /lt-tapbar/);
  h.state.playlist.push(encore);
  h.state.currentTrackIndex = 2;
  h.windowEvent('track:loaded', { detail: { track: encore } });
  assert.doesNotMatch(h.area(), /lt-tapbar/);
  assert.equal(h.modal.hidden, false);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.toasts.at(-1), ['lyricsTimeline.tapTrackChanged', 'warning']);
  h.apply();
  assert.deepEqual(h.sent.map((p) => p.trackId), ['song']);
  assert.deepEqual(h.sent[0].parsedLyrics.map((l) => [l.time, l.text]), [[1000, '我們還要唱'], [5200, '你好嗎']]);
});

test('a late pointer stamp cannot use the new song clock even before a playback event', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open(); h.expand(1); h.wordAction('tap');
  h.state.currentTrackIndex = 1;
  h.stamp(26000);
  h.apply();
  assert.deepEqual(h.sent[0].parsedLyrics.map((l) => l.time), [1000, 5000]);
});

test('Backspace after a track change cannot seek the new song or undo a valid tap', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open(); h.expand(1); h.wordAction('tap'); h.stamp(5200);
  h.state.currentTrackIndex = 1;
  h.windowEvent('keydown', { key: 'Backspace' });
  assert.equal(h.seeks.length, 1, 'only the original preroll');
  h.apply();
  assert.deepEqual(h.sent[0].parsedLyrics.map((l) => l.time), [1000, 5200]);
});

test('unloading the track during tap-along exits without writing or moving playback', () => {
  const h = editor({ connected: true, lines: pairLines() });
  h.open(); h.expand(1); h.wordAction('tap');
  h.state.currentTrackIndex = -1;
  h.windowEvent('track:unloaded');
  assert.doesNotMatch(h.area(), /lt-tapbar/);
  assert.equal(h.modal.hidden, false);
  assert.equal(h.seeks.length, 1);
  assert.deepEqual(h.sent, []);
});

test('an inferred word scale follows a neighboring cue without reopening the word controls', () => {
  const h = editor({ connected: true, lines: [
    { time: 4000, text: '甲乙丙丁' },
    { time: 7000, text: '下一句' },
    { time: 10000, text: '最後一句' },
  ] });
  h.open();
  h.expand(0);
  const area = h.created.filter((el) => el.className === 'lt-words').at(-1);
  assert.equal(h.scaleEnd(), '3.00');
  h.nudgeLine(1, 100);
  assert.equal(h.scaleEnd(), '3.10');
  h.menu(1, 'delete');
  assert.equal(h.scaleEnd(), '6.00');
  h.undoDelete(1);
  assert.equal(h.scaleEnd(), '3.10');
  assert.equal(h.created.filter((el) => el.className === 'lt-words').at(-1), area);
  assert.equal(h.sent.length, 0, 'preview changes do not send lyrics');
  h.wordAction('even');
  h.apply();
  assert.deepEqual(wordsOf(h.sent[0].parsedLyrics[0]).map(([, start]) => start), [0, 775, 1550, 2325]);
});

test('a word-timed line retains its explicit end when a later cue is moved', () => {
  const h = editor({ lines: [
    { time: 4000, duration: 1000, text: '甲乙', words: [{ text: '甲', start: 0, duration: 500 }, { text: '乙', start: 500, duration: 500 }] },
    { time: 7000, text: '下一句' },
  ] });
  h.open();
  h.expand(0);
  assert.equal(h.scaleEnd(), '1.00');
  h.nudgeLine(1, -2000);
  assert.equal(h.scaleEnd(), '1.00');
});

test('Apply keeps a line nudge during tap-along and shifts the remaining words with it', () => {
  const h = editor({ connected: true });
  h.open(); h.expand(1); h.wordAction('tap');
  h.stamp(1300);
  h.nudgeLine(1, 100);
  assert.equal(h.sent.length, 0);
  h.apply();

  const line = h.sent[0].parsedLyrics.find((entry) => entry.text === '甲乙丙');
  assert.equal(line.time, 1400);
  assert.deepEqual(wordsOf(line), [['甲', 0, 200], ['乙', 200, 300], ['丙', 500, 300]]);
});

test('partial undo keeps the shifted first tap and rejects stamps earlier than its new time', () => {
  const h = editor({ connected: true });
  h.open(); h.expand(1); h.wordAction('tap');
  h.stamp(1300); h.stamp(1600);
  h.nudgeLine(1, 100);
  h.key('Backspace');
  h.stamp(1350); // Earlier than the retained first tap at 1400.
  h.stamp(1800); h.stamp(2100); h.stamp(2500);
  h.apply();

  const line = h.sent[0].parsedLyrics.find((entry) => entry.text === '甲乙丙');
  assert.equal(line.time, 1400);
  assert.deepEqual(wordsOf(line), [['甲', 0, 400], ['乙', 400, 300], ['丙', 700, 400]]);
});

test('undoing all taps leaves the pre-tap draft intact for subsequent word edits', () => {
  const h = editor({ connected: true });
  h.open(); h.expand(1); h.wordAction('tap');
  h.stamp(1300); h.nudgeLine(1, 100);
  h.key('Backspace'); h.key('Escape');
  h.selectWord(1); h.wordAction('wplus');
  h.apply();

  const line = h.sent[0].parsedLyrics.find((entry) => entry.text === '甲乙丙');
  assert.equal(line.time, 1200);
  assert.deepEqual(wordsOf(line), [['甲', 0, 350], ['乙', 350, 250], ['丙', 600, 300]]);
});

test('a line nudge before the first stamp survives undoing that stamp', () => {
  const h = editor({ connected: true });
  h.open(); h.expand(1); h.wordAction('tap');
  h.nudgeLine(1, -100);
  h.stamp(1500); h.key('Backspace');
  h.apply();

  const line = h.sent[0].parsedLyrics.find((entry) => entry.text === '甲乙丙');
  assert.equal(line.time, 1100);
  assert.deepEqual(wordsOf(line), [['甲', 0, 300], ['乙', 300, 300], ['丙', 600, 300]]);
});

function offsetTap(offset = -500, timed = true) {
  const line = { time: 1200, text: '甲乙丙', duration: 900 };
  if (timed) line.words = [...line.text].map((text, i) => ({ text, start: i * 300, duration: 300 }));
  const h = editor({ connected: true, lines: [line] });
  h.state.currentOffsetMs = offset;
  h.open(); h.expand(0); h.wordAction('tap');
  return h;
}

test('opposite nudges after a negative first tap preserve the word starts and line end', () => {
  const h = offsetTap();
  h.stamp(100); h.stamp(1000);
  h.nudgeLine(0, 100); h.nudgeLine(0, -100);
  h.apply();
  const [line] = h.sent[0].parsedLyrics;
  assert.equal(line.time, 0);
  assert.deepEqual(wordsOf(line), [['甲', 0, 500], ['乙', 500, 1300], ['丙', 1800, 300]]);
  assert.equal(line.duration, 2100);
});

test('after cancelling nudges across zero, an 800 ms stamp still completes a new word draft', () => {
  const h = offsetTap(-500, false);
  h.stamp(100); h.stamp(1000);
  h.nudgeLine(0, 100); h.nudgeLine(0, -100);
  h.stamp(1300); h.stamp(1600);
  h.apply();
  const [line] = h.sent[0].parsedLyrics;
  assert.equal(line.time, 0);
  assert.deepEqual(wordsOf(line), [['甲', 0, 500], ['乙', 500, 300], ['丙', 800, 300]]);
});

test('nudging retained taps matches nudging after Escape across offsets and undo depths', () => {
  for (const offset of [-500, 500]) for (const undo of [0, 1, 2]) {
    const run = (during) => {
      const h = offsetTap(offset);
      h.stamp(100); h.stamp(1000);
      if (during) h.nudgeLine(0, 100);
      for (let i = 0; i < undo; i++) h.key('Backspace');
      h.key('Escape');
      if (!during && undo < 2) h.nudgeLine(0, 100);
      h.apply();
      return h.sent[0].parsedLyrics;
    };
    assert.deepEqual(run(true), run(false), 'offset ' + offset + ', undo ' + undo);
  }
});

test('switching tracks before or after a nudge keeps the same original-track timing', () => {
  for (const before of [true, false]) {
    const h = offsetTap();
    h.stamp(100); h.stamp(1000);
    if (!before) h.nudgeLine(0, 100);
    h.state.currentTrackIndex = 1;
    h.windowEvent('track:loaded', { detail: { track: h.another } });
    if (before) h.nudgeLine(0, 100);
    h.stamp(26000);
    assert.equal(h.sent.length, 0);
    assert.equal(h.seeks.length, 1);
    h.apply();
    assert.equal(h.sent[0].trackId, 'song');
    const [line] = h.sent[0].parsedLyrics;
    assert.equal(line.time, 100);
    assert.deepEqual(line.words.map((w) => w.start), [0, 500, 1800]);
  }
});

test('a positive offset and nudge up to the 24-hour boundary preserve the exact line time', () => {
  const limit = 24 * 60 * 60 * 1000;
  const h = offsetTap(500, false);
  h.stamp(limit - 600); h.nudgeLine(0, 100);
  h.apply();
  const [line] = h.sent[0].parsedLyrics;
  assert.equal(line.time, limit);
  assert.equal(line.words, undefined);
  assert.equal(h.sent[0].keepOffset, true);
});

test('undo restores signed tap order even when both times display as zero', () => {
  for (const [first, early] of [[500, 100], [350, 100]]) for (const nudge of [false, true]) {
    const h = offsetTap();
    h.stamp(first); h.stamp(1000);
    if (nudge) { h.nudgeLine(0, 100); h.nudgeLine(0, -100); }
    h.key('Backspace');
    h.stamp(early); // Earlier than the retained tap before clamping.
    h.stamp(1000); h.stamp(1300); h.stamp(1800);
    h.apply();
    const [line] = h.sent[0].parsedLyrics;
    assert.equal(line.time, 0);
    assert.deepEqual(wordsOf(line), [['甲', 0, 500], ['乙', 500, 300], ['丙', 800, 500]]);
  }
});

test('equal taps and increasing negative taps still advance after undo and opposite nudges', () => {
  for (const [first, second] of [[500, 500], [300, 300], [100, 300], [800, 800]]) {
    const h = offsetTap(-500, false);
    h.stamp(first); h.stamp(1000);
    h.nudgeLine(0, 100); h.nudgeLine(0, -100);
    h.key('Backspace');
    const start = Math.max(0, first - 500);
    h.stamp(second); h.stamp(start + 1000); h.stamp(start + 1300);
    h.apply();
    const [line] = h.sent[0].parsedLyrics;
    assert.equal(line.time, start);
    assert.deepEqual(wordsOf(line), [['甲', 0, 0], ['乙', 0, 500], ['丙', 500, 300]]);
  }
});

test('a negative first tap moved above zero rejects a stamp before its visible start', () => {
  const h = offsetTap();
  h.stamp(100); h.nudgeLine(0, 100);
  h.stamp(550); // 50 ms is earlier than the shifted 100 ms line.
  h.stamp(1100); h.stamp(1400); h.stamp(1900);
  h.apply();
  const [line] = h.sent[0].parsedLyrics;
  assert.equal(line.time, 100);
  assert.deepEqual(wordsOf(line), [['甲', 0, 500], ['乙', 500, 300], ['丙', 800, 500]]);
});

test('a negative end tap still falls back to the line duration, while an exact zero end is kept', () => {
  for (const [end, duration] of [[400, 900], [500, 0]]) {
    const h = offsetTap();
    h.stamp(100); h.stamp(200); h.stamp(300); h.stamp(end);
    h.apply();
    assert.deepEqual(wordsOf(h.sent[0].parsedLyrics[0]), [['甲', 0, 0], ['乙', 0, 0], ['丙', 0, duration]]);
  }
});

test('an unsent timeline edit never changes the live preview or becomes the next editor draft', () => {
  const h = editor();
  const before = copy(h.track);
  h.open();
  h.typeText(1, '不送出');
  h.nudgeLine(0, 100);
  h.apply();
  assert.equal(h.modal.hidden, false);
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.toasts.at(-1), ['lyrics.timelineNotSent', 'warning']);
  assert.deepEqual(h.previews, [], 'an unsent draft must not appear outside the editor');
  assert.deepEqual(h.track, before, 'the original live row is still authoritative before Cancel');
  h.cancel();
  assert.equal(h.modal.hidden, true);
  assert.deepEqual(h.track, before);
  h.connect();
  assert.deepEqual(h.sent, [], 'Cancel and reconnect do not resend');
  h.open();
  h.apply();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].lyrics, before.lyrics);
  assert.deepEqual(h.sent[0].parsedLyrics.map(line => line.text), ['甲乙丙', 'Hold on', '丁戊']);
  assert.deepEqual(h.previews, [before.lyrics]);
});

test('a locally accepted send updates only its still-owned row, not a reloaded or unrelated song', () => {
  const run = (replaced) => {
    const h = editor({ connected: true });
    h.open();
    h.typeText(1, '新的詞');
    const another = copy(h.another);
    const reload = { ...copy(h.track), lyrics: 'authoritative reloaded words' };
    if (replaced) h.afterSend(() => {
      h.state.playlist[0] = reload;
      h.state.currentTrackIndex = 1;
    });
    h.apply();
    assert.equal(h.modal.hidden, true);
    assert.equal(h.sent.length, 1);
    assert.equal(h.sent[0].trackId, h.track.id);
    assert.equal(h.sent[0].keepOffset, true);
    assert.equal(h.sent[0].edited, true);
    assert.ok(h.sent[0].lyrics.includes('新'));
    assert.deepEqual(h.another, another);
    assert.equal(h.state.playlist[0].lyrics, replaced ? 'authoritative reloaded words' : h.sent[0].lyrics);
    assert.deepEqual(h.previews, replaced ? [] : [h.sent[0].lyrics]);
  };
  run(false);
  run(true);
});

test('other unsent lyric entry points still support their local preview', () => {
  const h = editor();
  const lyrics = '[00:01]PREVIEW';
  const text = [{ time: 1000, text: 'PREVIEW' }];
  assert.equal(h.previewLyrics(h.track.id, lyrics, 'lrc', text, 120), false);
  assert.equal(h.track.lyrics, lyrics);
  assert.equal(h.track.lyricsSource, 'manual');
  assert.equal(h.state.currentOffsetMs, 120);
  assert.deepEqual(h.track.parsedLyrics, text);
  assert.deepEqual(h.previews, [lyrics]);
  assert.deepEqual(h.sent, []);
});
