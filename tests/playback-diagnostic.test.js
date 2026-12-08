const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const loadShared = (locale) => {
  const context = vm.createContext({ window: { location: { search: '?lang=' + locale } }, URL, URLSearchParams });
  for (const file of ['i18n-auto.js', 'i18n.js', 'shared-utils.js']) {
    vm.runInContext(read(file), context);
  }
  context.window.I18n.setLocale(locale, { persist: false, reload: false });
  return context.window.SharedUtils;
};
const raw = 'synthetic-private-details';
const media = (code) => ({ code, message: raw });

test('distinguishes native media stages and does not guess that the file is missing', () => {
  const { getAudioErrorMessage: describe } = loadShared('en');
  for (const [code, tag] of [[1, 'LOAD_ABORTED'], [2, 'FETCH_FAILED'], [3, 'DECODE_FAILED'], [4, 'SOURCE_UNUSABLE']]) {
    const msg = describe(media(code), 'media');
    assert.ok(msg.endsWith('[AUDIO_' + tag + ']'), msg);
    assert.ok(!msg.includes(raw) && !/missing|file does not exist/i.test(msg), msg);
  }
});

test('recognizes play() DOMExceptions by name without confusing their legacy codes', () => {
  const { getAudioErrorMessage: describe } = loadShared('en');
  for (const [name, tag] of [['NotAllowedError', 'PLAY_BLOCKED'], ['NotSupportedError', 'SOURCE_UNUSABLE'], ['AbortError', 'PLAY_ABORTED'], ['IndexSizeError', 'PLAY_FAILED']]) {
    const msg = describe(new DOMException(raw, name), 'play');
    assert.ok(msg.endsWith('[AUDIO_' + tag + ']'), msg);
    assert.ok(!msg.includes(raw), msg);
  }
  assert.match(describe(null, 'play'), /Audio playback failed/);
  assert.match(describe(media(99), 'media'), /Audio playback failed/);
});

test('the blocked message identifies where to press Play in each supported language', () => {
  for (const [locale, words] of [['zh-TW', '主畫面按播放'], ['en', 'Press Play'], ['ja', '再生ボタン'], ['ko', '재생 버튼'], ['zh-CN', '主界面按播放']]) {
    const msg = loadShared(locale).getAudioErrorMessage(new DOMException(raw, 'NotAllowedError'), 'play');
    assert.ok(msg.includes(words), locale + ': ' + msg);
    assert.ok(msg.endsWith('[AUDIO_PLAY_BLOCKED]'), msg);
  }
});

test('native event and play rejection keep the existing safe toast/socket and skip flow', () => {
  const code = read('app-playback.js');
  const body = code.match(/^  function handleAudioError\([^]*?^  }/m)?.[0];
  assert.ok(body);
  assert.match(code, /handleAudioError\(error, 'media'\)/);
  const toasts = [], events = [], timers = [], plays = [], volumeResets = [];
  const sandbox = vm.createContext({
    SharedUtils: loadShared('en'),
    stLoadToken: 7, desktopRouting: false, dualAudioModeEnabled: false,
    separationActive: false, audioErrorCount: 0, outputFault: false,
    endChristmasVolume: () => volumeResets.push(true),
    state: { playlist: [{ id: 'TRACK_1' }, { id: 'TRACK_2' }], currentTrackIndex: 0 },
    AppShared: { showToast: (...args) => toasts.push(args) },
    SocketClient: { send: (...args) => events.push(args) },
    setTimeout: (fn, ms) => timers.push([fn, ms]),
    playTrack: (...args) => plays.push(args)
  });
  const report = vm.runInContext(body + '\nhandleAudioError;', sandbox);
  report(media(3), 'media');
  report(new DOMException(raw, 'NotAllowedError'));
  assert.equal(timers.length, 0);
  report(new Error(raw));
  assert.equal(sandbox.audioErrorCount, 3);
  assert.equal(volumeResets.length, 3);
  assert.equal(timers.length, 1);
  assert.equal(timers[0][1], 1500);
  timers[0][0]();
  sandbox.stLoadToken++;
  timers[0][0]();
  assert.equal(plays.length, 1);
  assert.equal(plays[0][0], 1);
  assert.equal(plays[0][2].auto, true);
  assert.deepEqual(events.map(([name, data]) => [name, data.trackId, data.message]), [
    ['audio:error', 'TRACK_1', toasts[0][0]],
    ['audio:error', 'TRACK_1', toasts[1][0]],
    ['audio:error', 'TRACK_1', toasts[2][0]]
  ]);
  assert.ok(!JSON.stringify({ events, toasts }).includes(raw));
  assert.doesNotMatch(code, /console\.error\('\[Audio\] 播放失敗:', err\)/);
});

test('native media errors are ignored only when no audio source is selected', () => {
  const code = read('app-playback.js');
  const listener = code.match(/^  audioPlayer\.addEventListener\('error', \(\) => \{[^]*?^  \}\);/m)?.[0];
  assert.ok(listener);
  const error = media(4);
  function event(src, currentError) {
    const handled = [];
    const audioPlayer = {
      error: currentError,
      getAttribute(name) { assert.equal(name, 'src'); return src; },
      addEventListener(name, callback) { assert.equal(name, 'error'); this.emitError = callback; },
    };
    vm.runInNewContext(listener, {
      audioPlayer, suppressNextAudioError: true, // No stop-time event has been delivered.
      handleAudioError: (...args) => handled.push(args),
    });
    audioPlayer.emitError();
    return handled;
  }
  assert.deepEqual(event('', error), [], 'empty source from a manual stop');
  assert.deepEqual(event('/audio/next.wav', error), [[error, 'media']], 'real error on the next track');
  assert.deepEqual(event('/audio/next.wav', null), [], 'late event without an active error');
});
