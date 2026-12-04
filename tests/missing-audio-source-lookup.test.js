'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Core = require('../public/js/missing-audio-core');
const I18n = require('../public/js/i18n');
const panel = fs.readFileSync(path.join(__dirname, '../public/js/missing-audio-recovery.js'), 'utf8');

function fixture(replyArgs, locale = 'zh-TW') {
  const requests = [], downloads = [];
  const context = {
    Core, navigator: { onLine: true },
    t: key => I18n.catalogs[locale][key],
    SocketClient: {
      sendWithCallback(event, id, ack) { requests.push([event, id]); ack(...replyArgs); },
    },
    AppShared: { async queueYouTubeImport(url, options) { downloads.push([url, options]); return { id: 'downloaded' }; } },
  };
  vm.runInNewContext(panel.slice(panel.indexOf('  const FAILURE_KEYS ='), panel.indexOf('  // 補回完成的那一刻')), context);
  return { context, requests, downloads, run: (item = { id: 'song' }) =>
    context.runJob(item, { signal: { aborted: false }, progress() {}, reason: 'play' }) };
}

test('source timeouts and local disconnects report the lookup stage and do not start downloading', async () => {
  for (const [transportCode, typedCode, category] of [
    ['TIMEOUT', 'AUDIO_SOURCE_LOOKUP_TIMEOUT', 'source-timeout'],
    ['DISCONNECTED', 'AUDIO_SOURCE_LOOKUP_DISCONNECTED', 'source-disconnected'],
  ]) {
    const f = fixture([null, { code: transportCode, detail: '/not-for-reports/private-path' }]);
    await assert.rejects(f.run(), (error) => error.code === typedCode
      && Core.classifyFailure(error) === category
      && error.message.includes(typedCode)
      && !error.message.includes('private-path'));
    assert.equal(Core.isRetryable(category), true);
    assert.deepEqual(f.requests, [['library:reimport', 'song']]);
    assert.deepEqual(f.downloads, []);
  }
});

test('invalid and missing replies do not masquerade as confirmed missing sources', async () => {
  for (const reply of [null, {}, { track: 'invalid' }, { needsDownload: true }]) {
    const f = fixture([reply]);
    await assert.rejects(f.run(), { code: 'AUDIO_SOURCE_LOOKUP_FAILED' });
    assert.deepEqual(f.downloads, []);
  }
  assert.equal(Core.classifyFailure({ code: 'AUDIO_SOURCE_LOOKUP_FAILED' }), 'source-failed');
  for (const error of ['not_found', 'no_audio_no_url']) {
    await assert.rejects(fixture([{ error }]).run(), { code: 'NO_SOURCE' });
  }
  // 伺服器有回網址、只是不是 YouTube：確定沒有可下載的來源，重試也沒用，不可說成「無法確認」。
  for (const url of ['https://example.com/song.mp3', 'invalid source']) {
    const f = fixture([{ needsDownload: true, url }]);
    await assert.rejects(f.run(), { code: 'NO_SOURCE' });
    assert.deepEqual(f.downloads, []);
  }
});

test('local audio, valid lookup, and already-known URLs still follow their original paths', async () => {
  const track = { filename: 'local.mp3' };
  const local = fixture([{ track }]);
  const result = await local.run();
  assert.equal(result.alreadyAvailable, true);
  assert.equal(result.track, track);
  assert.deepEqual(local.downloads, []);
  for (const useLookup of [true, false]) {
    const url = 'https://www.youtube.com/watch?v=AbCdEfGh123';
    const f = fixture([{ needsDownload: true, url }]);
    await f.run(useLookup ? { id: 'song' } : { id: 'song', url });
    assert.equal(f.requests.length, useLookup ? 1 : 0);
    assert.equal(f.downloads[0][0], url);
    assert.equal(f.downloads[0][1].restoreTrackId, 'song');
  }
});

test('all five locales show stage-specific codes without falling back to download failure', () => {
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN']) {
    const { context } = fixture([], locale);
    for (const [kind, code] of [
      ['source-timeout', 'AUDIO_SOURCE_LOOKUP_TIMEOUT'],
      ['source-disconnected', 'AUDIO_SOURCE_LOOKUP_DISCONNECTED'],
      ['source-failed', 'AUDIO_SOURCE_LOOKUP_FAILED'],
    ]) assert.match(context.failureText(kind), new RegExp(code), locale);
  }
});
