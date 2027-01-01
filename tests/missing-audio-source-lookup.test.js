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

test('all six locales show stage-specific codes without falling back to download failure', () => {
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const { context } = fixture([], locale);
    for (const [kind, code] of [
      ['source-timeout', 'AUDIO_SOURCE_LOOKUP_TIMEOUT'],
      ['source-disconnected', 'AUDIO_SOURCE_LOOKUP_DISCONNECTED'],
      ['source-failed', 'AUDIO_SOURCE_LOOKUP_FAILED'],
    ]) assert.match(context.failureText(kind), new RegExp(code), locale);
  }
});

function reimportFixture(initialStatus, { youtube = true, locale = 'zh-TW', afterDownload = null } = {}) {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const store = read('server/services/library-store.js');
  const server = read('server/routes/handlers/library.js');
  const library = read('public/js/media-library.js');
  const item = { id: 'song', title: 'Synthetic song', filename: 'song.mp3',
    url: youtube ? 'https://www.youtube.com/watch?v=AbCdEfGh123' : null };
  let status = initialStatus;
  const probes = [], downloads = [], added = [], messages = [];
  function stat(file) {
    assert.equal(file, path.join('/fixture-audio', item.filename));
    probes.push(status);
    if (status && status !== 'directory') throw Object.assign(new Error('simulated failure at /private-fixture/song.mp3'), { code: status });
    return { isFile: () => status !== 'directory', isDirectory: () => status === 'directory' };
  }
  const audioStart = store.indexOf('function audioExists(');
  const audioEnd = store.indexOf('/**\n * 音檔遺失時能怎麼補回', audioStart);
  assert.ok(audioStart >= 0 && audioEnd > audioStart);
  const lookup = vm.runInNewContext(store.slice(audioStart, audioEnd) + `
    ({ audioExists, reimportAudioStatus: typeof reimportAudioStatus === 'function' ? reimportAudioStatus : null });
  `, {
    path, DOWNLOADS_DIR: '/fixture-audio',
    // Node existsSync flattens stat failures to false for this valid test path.
    fs: { statSync: stat, existsSync(file) { try { stat(file); return true; } catch { return false; } } },
  });
  const routes = {};
  const srvScope = { module: { exports: {} }, require(name) {
    if (name === '../../services/library-store') return { ...lookup, getEntry: id => id === item.id ? item : null };
    if (name === '../../utils/logger') return { createLogger: () => ({}) };
    return {}; // All other services are unused by the explicit reimport handler.
  } };
  vm.runInNewContext(server, srvScope);
  srvScope.module.exports({}, { on: (event, handler) => { routes[event] = handler; } }, { playState: { playlist: [] } });
  const reply = (id = item.id) => {
    let result;
    routes['library:reimport'](id, ack => { result = ack; });
    return result;
  };
  const btn = { disabled: false, textContent: 'Add' };
  const row = { querySelector: () => btn };
  const pending = new Map();
  const jobs = [];
  const panelScope = {
    SocketClient: { sendWithCallback(event, id, ack) { routes[event](id, ack); } },
    window: {
      VKState: { async addLibraryTrack(track) { added.push(track); return { ok: true }; } },
      MissingAudio: {
        async recover(entry) {
          downloads.push(entry.url);
          if (afterDownload) { status = afterDownload; return { status: 'done' }; }
          return { status: 'failed', category: 'fixture' };
        },
        failureText: () => 'fixture download stopped',
      },
    },
    AppShared: { async queueYouTubeImport(url) { downloads.push(url); } },
    CSS: { escape: value => value }, listEl: { querySelector: () => row },
    restoreQueue: jobs, restoreQueueRunning: false, restorePendingIds: pending, refreshBgmMembership() {},
    tx: key => I18n.catalogs[locale][key], tr: x => x, toast: (message, tone) => messages.push([message, tone]),
  };
  const start = library.indexOf('  function requestSocket(event, data)');
  const end = library.indexOf('  async function reimport(item, row)', start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(library.slice(start, end), panelScope);
  return { reply, btn, probes, added, downloads, messages, pending, setStatus: value => { status = value; },
    async live() { jobs.push({ item, btn, originalLabel: 'Add' }); await panelScope.runRestoreQueue(); },
    async bgm() { await panelScope.reimportForBgm(item, row); },
  };
}

test('a Library reimport with unreadable storage does not claim the song is missing or start a download', async () => {
  for (const code of ['EIO', 'EACCES', 'EBUSY']) {
    const f = reimportFixture(code);
    const reply = f.reply();
    assert.equal(reply.error, 'audio_storage_unavailable');
    assert.equal(reply.needsDownload, undefined);
    assert.equal(reply.url, undefined);
    assert.ok(!JSON.stringify(reply).includes('private-fixture'));
    await f.live();
    assert.deepEqual(f.downloads, []);
    assert.deepEqual(f.added, []);
    assert.equal(f.btn.disabled, false);
    assert.equal(f.pending.size, 0);
    const batch = fixture([reply]);
    await assert.rejects(batch.run(), { code: 'AUDIO_SOURCE_LOOKUP_FAILED' });
    assert.deepEqual(batch.downloads, []);
  }
});

test('Library live and BGM actions stay retryable when the disk becomes readable, with the existing five-language guidance', async () => {
  for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
    const f = reimportFixture('EIO', { locale });
    await f.bgm();
    assert.deepEqual(f.downloads, []);
    assert.equal(f.btn.disabled, false);
    assert.deepEqual(f.messages[0], [I18n.catalogs[locale]['missingAudio.failure.sourceFailed'], 'error']);
    assert.match(f.messages[0][0], /AUDIO_SOURCE_LOOKUP_FAILED/);
    f.setStatus(null);
    await f.live();
    assert.equal(f.added[0].filename, 'song.mp3');
    assert.equal(f.pending.size, 0);
    assert.deepEqual(f.downloads, []);
  }
});

test('only genuinely absent bytes keep the existing re-download and local-only responses', async () => {
  for (const code of ['ENOENT', 'ENOTDIR']) {
    const f = reimportFixture(code);
    const reply = f.reply();
    assert.equal(reply.needsDownload, true);
    await f.live();
    assert.deepEqual(f.downloads, [reply.url]);
    assert.equal(f.pending.size, 0);
    const local = reimportFixture(code, { youtube: false });
    assert.equal(local.reply().error, 'no_audio_no_url');
    assert.equal(local.reply('removed').error, 'not_found');
    await local.live();
    assert.deepEqual(local.downloads, []);
  }
});

test('a read failure after a confirmed restore neither adds the row nor retries the download', async () => {
  const f = reimportFixture('ENOENT', { afterDownload: 'EACCES' });
  await f.live();
  assert.equal(f.downloads.length, 1);
  assert.deepEqual(f.added, []);
  assert.equal(f.btn.disabled, false);
  assert.equal(f.pending.size, 0);
  assert.match(f.messages[0][0], /AUDIO_SOURCE_LOOKUP_FAILED/);
  f.setStatus(null);
  await f.live();
  assert.equal(f.added.length, 1);
  assert.equal(f.downloads.length, 1);
});

test('a later absence is checked afresh and a directory is not a new download trigger', async () => {
  const f = reimportFixture(null);
  assert.equal(f.reply().track.filename, 'song.mp3');
  f.setStatus('ENOENT');
  assert.equal(f.reply().needsDownload, true);
  await f.live();
  assert.equal(f.downloads.length, 1);
  // Preserve existsSync's handling of a present path here; the media route
  // keeps its separate playback checks. Do not convert a directory to a download.
  f.setStatus('directory');
  assert.equal(f.reply().needsDownload, undefined);
  assert.deepEqual(f.probes, [null, 'ENOENT', 'ENOENT', 'directory']);
  assert.equal(f.downloads.length, 1);
});
