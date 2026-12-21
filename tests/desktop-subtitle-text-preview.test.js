'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { autoParseLyrics } = require('../server/services/lrc-parser');

const read = (file) => fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8');
const source = read('app.js');
const srt = '1\r\n00:00:01,000 --> 00:00:02,400\r\n<b>A first line</b>\r\nacross two rows\r\n\r\n2\r\n00:00:03,000 --> 00:00:05,000\r\n1999';
const vtt = 'WEBVTT\n\nNOTE not lyrics\nA description\n\nopening\n00:01.000 --> 00:02.900 align:start\n<v Singer>&lt;together&gt; &amp; sky</v>\n\nsecond\n00:04.000 --> 00:05.050\nA late line';
const expectedSrt = '<div class="lyrics-line">A first line across two rows</div><div class="lyrics-line">1999</div>';
const expectedVtt = '<div class="lyrics-line">&lt;together&gt; &amp; sky</div><div class="lyrics-line">A late line</div>';
const row = (id, raw, entryId = id) => {
  const p = autoParseLyrics(raw);
  return { id, entryId, lyrics: raw, lyricsType: p.type, parsedLyrics: p.lines };
};
const summary = ({ lyrics, parsedLyrics, ...rest }) => rest;

function panel() {
  const events = new Map();
  const winEvents = new Map();
  const writes = [];
  const ctx = vm.createContext({
    AppShared: { state: {}, dom: {
      btnEmergency: { addEventListener() {}, classList: { toggle() {} }, setAttribute() {} },
      lyricsPreview: { set innerHTML(value) { writes.push(value); } },
    }, applyPitchAndSpeed() {}, renderPlaylist() {} },
    window: {
      addEventListener: (event, fn) => winEvents.set(event, fn),
      I18n: { current: () => 'zh-TW', t: (key) => key },
    },
    SocketClient: { init() {}, on: (event, fn) => events.set(event, fn) },
    document: { querySelectorAll: () => [], getElementById: () => null },
    requestAnimationFrame: () => 1,
    PlaylistState: require('../public/js/playlist-state'),
  });
  vm.runInContext(read('shared-utils.js'), ctx);
  ctx.SharedUtils = ctx.window.SharedUtils;
  vm.runInContext(source, ctx);
  return {
    last: () => writes.at(-1),
    count: () => writes.length,
    sync: (playlist, currentTrack) => events.get('state:sync')({ playlist, currentTrack, emergencyHide: false }),
    manual: (live) => events.get('lyrics:updated')({ trackId: live.id, ...live }),
    languageChanged: () => winEvents.get('i18n:change')(),
    render: (raw) => ctx.AppShared.renderLyricsPreview(raw),
  };
}

test('live pure-text preview omits SRT and WebVTT cue scaffolding but keeps literal lyric text', () => {
  const ui = panel(), a = row('a', srt), b = row('a', vtt, 'a-reprise');
  ui.sync([summary(a), summary(b)], a);
  assert.equal(ui.last(), expectedSrt);
  ui.sync([summary(a), summary(b)], b);
  assert.equal(ui.last(), expectedVtt);
  ui.manual(a); // Two occurrences can share a song; the server supplies the current lyric snapshot.
  assert.equal(ui.last(), expectedSrt);
});

test('same raw subtitle repaints once when structured lines arrive without touching the fallback or next song', () => {
  const ui = panel(), a = row('a', vtt), b = row('b', '[00:03.000]Normal <harmony> & line\n[offset: +200]');
  ui.sync([summary(a), summary(b)], { ...a, parsedLyrics: null });
  assert.match(ui.last(), /WEBVTT/); // Legacy raw-only data retains its existing fallback.
  ui.sync([summary(a), summary(b)], a);
  assert.equal(ui.last(), expectedVtt);
  const previous = ui.count();
  ui.sync([summary(a), summary(b)], { ...a, parsedLyrics: a.parsedLyrics.map((line) => ({ ...line })) });
  assert.equal(ui.count(), previous);
  ui.languageChanged();
  assert.equal(ui.last(), expectedVtt);
  ui.sync([summary(a), summary(b)], b);
  assert.equal(ui.last(), '<div class="lyrics-line">Normal &lt;harmony&gt; &amp; line</div>');
  ui.manual(a);
  assert.equal(ui.last(), '<div class="lyrics-line">Normal &lt;harmony&gt; &amp; line</div>');
  ui.render(null);
  assert.equal(ui.last(), '<div class="lyric-preview-empty">prompter.noLyrics</div>');
});
