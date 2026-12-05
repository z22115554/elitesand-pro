'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyImportError, isYouTubeUnreachable, toUnreachableErrorIfAll, toImportTelemetryCode } = require('../server/utils/import-error');
const translations = require('../public/js/i18n-auto');
const Core = require('../public/js/missing-audio-core');

const timeout = () => new Error('yt-dlp 下載逾時');
const dns = () => new Error('ERROR: [youtube] abc: Unable to download webpage: <urlopen error [Errno 11001] getaddrinfo failed>');
const refused = () => new Error('connect ECONNREFUSED 142.250.0.1:443');
const tlsFail = () => new Error('ERROR: [youtube] abc: Unable to download webpage: <urlopen error _ssl.c:1015: The handshake operation timed out>');
const reset = () => new Error('ERROR: [youtube] abc: Unable to download webpage: Connection reset by peer');
const execTimeout = () => Object.assign(new Error('Command failed: yt-dlp --dump-json'), { killed: true, signal: 'SIGTERM' });

const verdict = (attempts) => classifyImportError(Object.assign(new Error('last'), { attempts })).code;

test('每次嘗試都是連線層失敗：逾時、DNS、連線被拒、TLS 握手、連線重設', () => {
  assert.equal(verdict([timeout(), timeout(), timeout()]), 'YOUTUBE_UNREACHABLE');
  assert.equal(verdict([execTimeout(), execTimeout()]), 'YOUTUBE_UNREACHABLE');
  assert.equal(verdict([dns()]), 'YOUTUBE_UNREACHABLE');
  assert.equal(verdict([refused(), refused()]), 'YOUTUBE_UNREACHABLE');
  assert.equal(verdict([tlsFail(), reset(), timeout()]), 'YOUTUBE_UNREACHABLE');
});

test('不是連線層的證據一律不算，混合也不算', () => {
  const cases = {
    private: new Error('ERROR: [youtube] abc: Private video. Sign in if you\'ve been granted access'),
    unavailable: new Error('ERROR: [youtube] abc: Video unavailable'),
    signIn: new Error('ERROR: [youtube] abc: Sign in to confirm you\'re not a bot'),
    age: new Error('Sign in to confirm your age'),
    rate: new Error('ERROR: Unable to download webpage: HTTP Error 429: Too Many Requests'),
    forbidden: new Error('ERROR: [youtube] abc: Unable to download API page: HTTP Error 403: Forbidden'),
    geo: new Error('The uploader has not made this video available in your country'),
    cancelled: Object.assign(new Error('匯入已取消'), { code: 'IMPORT_CANCELLED' }),
    noYtdlp: Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'YTDLP_MISSING' }),
    noFfmpeg: new Error('找不到 FFmpeg'),
    other: new Error('yt-dlp exit 1'),
  };
  for (const [name, err] of Object.entries(cases)) {
    assert.notEqual(verdict([err]), 'YOUTUBE_UNREACHABLE', name);
    assert.notEqual(verdict([timeout(), err]), 'YOUTUBE_UNREACHABLE', `mixed with ${name}`);
  }
  assert.equal(isYouTubeUnreachable([]), false);
  assert.equal(isYouTubeUnreachable(null), false);
  // 沒有 attempts 證據的單一錯誤維持原本分類
  assert.equal(classifyImportError(timeout()).code, 'IMPORT_TIMEOUT');
  assert.equal(classifyImportError(dns()).code, 'NETWORK_OFFLINE');
});

test('包裝：證據齊全才換成 YOUTUBE_UNREACHABLE，否則原樣回傳', () => {
  const mixed = [timeout(), new Error('Video unavailable')];
  const fallback = mixed[1];
  assert.equal(toUnreachableErrorIfAll(mixed, fallback), fallback);
  const wrapped = toUnreachableErrorIfAll([timeout(), timeout()], timeout());
  assert.equal(wrapped.code, 'YOUTUBE_UNREACHABLE');
  const c = classifyImportError(wrapped);
  assert.equal(c.code, 'YOUTUBE_UNREACHABLE');
  assert.equal(c.status, 503);
  assert.equal(c.retryable, true);
  assert.equal(c.component, undefined);
});

test('訊息五語齊全、對應既有的統計分類 network、面板歸為離線', () => {
  const c = classifyImportError(toUnreachableErrorIfAll([timeout()], null));
  assert.match(c.message, /連不上 YouTube/);
  assert.match(c.recovery, /youtube\.com/);
  for (const text of [c.message, c.recovery]) {
    const row = translations[text];
    assert.ok(row && row.length === 5 && row.every(Boolean), text);
  }
  assert.equal(toImportTelemetryCode('YOUTUBE_UNREACHABLE'), 'network');
  assert.equal(Core.classifyFailure({ code: 'YOUTUBE_UNREACHABLE', message: c.message }), 'offline');
});

test('下載與影片資訊流程都記錄每次嘗試，結束時才判斷是否連不上 YouTube', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../server/services/audio-processor.js'), 'utf8');
  assert.equal((src.match(/attemptErrors\.push\(err\)/g) || []).length, 2);
  assert.equal((src.match(/toUnreachableErrorIfAll\(attemptErrors,/g) || []).length, 4);
});
