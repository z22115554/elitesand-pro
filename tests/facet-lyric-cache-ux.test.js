'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const read = name => readFileSync(join(__dirname, '../public', name), 'utf8');
const karaoke = read('js/karaoke.js');

function element() {
  return {
    children: [], style: { setProperty() {} }, classList: { add() {} },
    appendChild(child) { this.children.push(child); child.parentNode = this; },
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); child.parentNode = null; },
    querySelectorAll() { return this.children; },
  };
}

function fixture() {
  let template;
  const container = element(), rendered = [], snaps = [];
  const box = {
    window: { innerWidth: 1280 },
    document: { createElement: element, body: { dataset: {} }, documentElement: {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    gsap: { set() {}, killTweensOf() {}, to() {} },
    LyricTemplates: { register: item => { template = item; } },
    LyricTemplateSettings: { STAGE_SAFE: [] },
    LyricWordEngine: {
      startBreathing() {}, animateLineEnter() {}, destroyWords() {}, updateWordStates() {},
      snapWordStates(_words, time) { snaps.push(time); },
      createWord(dw) { rendered.push([dw.text, dw.startMs, dw.endMs]); return { el: element(), tweens: [] }; },
    },
  };
  const slice = (a, b) => karaoke.slice(karaoke.indexOf(a), karaoke.indexOf(b, karaoke.indexOf(a)));
  const host = 'let parsedLyrics = [];\n'
    + slice('  let s2tEnabled', '  // 切換簡轉繁')
    + slice('  let convertedLyricsCache', '  /**')
    + 'globalThis.lyricsInput = { setLines: value => { parsedLyrics = value; }, traditional: value => { s2tEnabled = value; }, visible: getTemplateLyrics };';
  runInNewContext(read('vendor/opencc-cn2t.js') + '\n' + read('js/lyric-motion-kernel.js') + '\n' + host
    + read('js/lyric-template-facet.js'), box);
  let active = 0;
  const ctx = { getLyrics: box.lyricsInput.visible, isFastMode: () => true, getLineIndex: () => active, getCurrentTimeMs: () => 260 };
  box.lyricsInput.traditional(false);
  template.mount(container, ctx);
  return {
    read: () => rendered.map(w => w[0]).join(''), details: () => [...rendered], snaps,
    load(lines) { box.lyricsInput.setLines(lines); template.onLyricsLoaded(lines, ctx); },
    jump(i) { rendered.length = 0; active = i; template.onSeek(260, ctx); },
    settings() { rendered.length = 0; template.onSettings({}, ctx); },
    translate(enabled) { box.lyricsInput.traditional(enabled); },
    data: () => box.lyricsInput.visible(),
  };
}
const lyric = (text, start = 0, duration = 600) => ({ text, time: 100, duration: 900, words: [{ text, start, duration }] });

test('a new song at an identical timestamp and word count cannot display the previous song', () => {
  const f = fixture();
  f.load([lyric('sun')]); f.jump(0);
  assert.equal(f.read(), 'sun');
  f.load([lyric('sky', 100, 350)]); f.jump(0);
  assert.equal(f.read(), 'sky');
  assert.deepEqual(f.details(), [['sky', 200, 550]]);
});

test('replacing the timed words of a line does not reuse the old cached steps', () => {
  const f = fixture();
  const line = lyric('sun');
  f.load([line]); f.jump(0);
  line.text = 'sky'; line.words = [{ text: 'sky', start: 100, duration: 350 }];
  delete line._kWords;
  f.settings();
  assert.equal(f.read(), 'sky');
  assert.deepEqual(f.details(), [['sky', 200, 550]]);
  assert.equal(f.snaps.at(-1), 260);
});

test('a paused traditional-character switch does not inherit cached simplified timings', () => {
  const f = fixture();
  const original = lyric('简单');
  f.load([original]); f.jump(0);
  assert.equal(f.read(), '简单');
  assert.ok(original._kWords);
  f.translate(true); f.settings();
  assert.equal(f.read(), '簡單');
  assert.equal(original._kWords[0].text, '简');
  assert.notEqual(f.data()[0]._kWords, original._kWords);
  assert.equal(f.snaps.at(-1), 260);
  f.translate(false); f.settings();
  assert.equal(f.read(), '简单');
});

test('seeking again on the same lyrics preserves content and timing', () => {
  const f = fixture();
  const rows = [lyric('same', 20, 380)];
  f.load(rows); f.jump(0);
  const first = f.details(), timed = rows[0]._kWords;
  f.jump(0);
  assert.deepEqual(f.details(), first);
  assert.equal(rows[0]._kWords, timed);
});
