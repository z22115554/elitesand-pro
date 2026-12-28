'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const source = (name) => readFileSync(path.join(__dirname, '..', name), 'utf8');
const src = {
  atomic: source('server/services/atomic-store-file.js'),
  json: source('server/services/json-store.js'),
  bgm: source('server/services/bgm-playlist.js'),
  bgmRoute: source('server/routes/handlers/bgm.js'),
  archive: source('server/services/backup-archive.js'),
  api: source('server/routes/api/backup.js'),
  panel: source('public/js/app-settings-backup.js'),
  i18n: source('public/js/i18n.js'),
};
const code = 'BACKUP_EXPORT_BGM_SAVE_FAILED';
const dataDir = path.resolve('/synthetic-bgm-backup-test');
const bgmFile = path.join(dataDir, 'bgm-playlist.json');
const logger = { warn() {}, info() {}, error() {} };
const error = (code) => Object.assign(new Error(code), { code });

function fixture({ denied = false, exists = true, notesSaved = true } = {}) {
  const first = JSON.stringify({ schemaVersion: 1, trackIds: ['one'], updatedAt: 1 });
  const disk = new Map(exists ? [[bgmFile, first], [bgmFile + '.last-good', first]] : []);
  const timers = new Map();
  const socket = new Map();
  const posts = new Map();
  const attempts = [];
  const telemetry = [];
  let nextTimer = 0;
  let zipCount = 0;
  let nextTemporary = 0;
  const fs = {
    existsSync: (p) => disk.has(p),
    statSync: (p) => disk.has(p) ? { isFile: () => true, isSymbolicLink: () => false } : undefined,
    lstatSync(p) { if (!disk.has(p)) throw error('ENOENT'); return this.statSync(p); },
    readFileSync(p) { if (!disk.has(p)) throw error('ENOENT'); return disk.get(p); },
    readdirSync() { throw error('ENOENT'); },
    mkdirSync() {},
    openSync() { return 1; },
    fsyncSync() {},
    closeSync() {},
    writeFileSync(p, text, options) {
      assert.equal(options.flag, 'wx');
      if (p.startsWith(bgmFile + '.tmp-')) attempts.push(JSON.parse(text).trackIds);
      if (denied) throw error('ENOSPC');
      disk.set(p, text);
    },
    renameSync(from, to) {
      if (!disk.has(from)) throw error('ENOENT');
      disk.set(to, disk.get(from));
      disk.delete(from);
    },
    unlinkSync(p) { if (!disk.delete(p)) throw error('ENOENT'); },
  };
  const appPaths = { dataDir };
  const log = { createLogger: () => logger };
  const common = { path, fs, '../utils/logger': log, '../utils/app-paths': appPaths };
  function load(code, deps) {
    const mod = { exports: {} };
    const requireStub = (key) => {
      if (Object.hasOwn(deps, key)) return deps[key];
      if (Object.hasOwn(common, key)) return common[key];
      throw new Error('Unexpected fixture dependency: ' + key);
    };
    new Function('module', 'require', 'setTimeout', 'clearTimeout', code)(
      mod, requireStub, (fn) => { timers.set(++nextTimer, fn); return nextTimer; }, (id) => timers.delete(id),
    );
    return mod.exports;
  }
  const atomic = load(src.atomic, { crypto: { randomUUID: () => 'fixture-' + ++nextTemporary } });
  const json = load(src.json, { './atomic-store-file': atomic });
  const bgm = load(src.bgm, { './json-store': json, '../utils/exit-hooks': { onExit() {} } });
  class ZipRecorder {
    constructor() { this.files = {}; zipCount += 1; }
    addFile(p, data) { this.files[p] = JSON.parse(data.toString('utf8')); }
    toBuffer() { return { length: 520, files: this.files }; }
  }
  const archive = load(src.archive, {
    'adm-zip': ZipRecorder,
    '../utils/version-compare': {},
    '../utils/track-schema': { KNOWN_LYRIC_SOURCES: [], sanitizeOffsetsBySource() {} },
    './state-migrations': { CURRENT_STATE_SCHEMA_VERSION: 1 },
  });
  const bgmHandlers = load(src.bgmRoute, {
    '../../services/bgm-playlist': bgm, '../../services/bgm-settings': {},
    '../../services/library-store': {
      hasEntry: (id) => ['one', 'two', 'three'].includes(id),
      getAudioExistsLookup: () => () => true,
      peekEntry: (id) => ({ id, filename: id + '.wav' }),
    },
    './library': { buildTrackFromEntry: (entry) => entry },
    '../../utils/track-schema': { sanitizePlaylist: (entries) => entries },
  });
  bgmHandlers({ emit() {} }, { clientType: 'controller', on: (key, fn) => socket.set(key, fn) },
    { playState: { bgmSettings: {} }, persistState() {} });

  const api = load(src.api, {
    express: { raw: () => () => {}, Router: () => ({ get() {}, post: (id, ...handlers) => posts.set(id, handlers.at(-1)) }) },
    '../../utils/app-paths': appPaths, '../../utils/app-version': { APP_VERSION: '2.0.0' }, '../../utils/logger': log,
    '../../middleware/require-pin': () => {}, '../../utils/pin-setup-policy': {},
    '../../services/backup-archive': archive, '../../services/backup-restore-apply': {},
    '../../services/state-store': {}, '../../services/library-store': { flushForBackup: () => true },
    '../../services/saved-playlists': {}, '../../services/bgm-playlist': bgm,
    '../../services/song-notes': { flushForBackup: () => notesSaved },
    '../../services/player-mode': { getActive: () => null },
    '../../services/usage-telemetry': { recordFeature: (key) => telemetry.push(key) },
  });
  api.createBackupRouter();

  return {
    attempts, telemetry, bgm,
    zipCount: () => zipCount,
    diskIds: () => disk.has(bgmFile) ? JSON.parse(disk.get(bgmFile)).trackIds : undefined,
    lastGoodIds: () => disk.has(bgmFile + '.last-good') ? JSON.parse(disk.get(bgmFile + '.last-good')).trackIds : undefined,
    timerCount: () => timers.size,
    tick() { for (const [id, fn] of timers) { timers.delete(id); fn(); } },
    restoreDisk() { denied = false; },
    denyWrites() { denied = true; },
    edit(event, trackIds) {
      let reply;
      socket.get('bgm:' + event)({ trackIds }, (result) => { reply = result; });
      return reply;
    },
    exportBackup() {
      const output = { status: 200, type: '', attachment: '' };
      const res = {
        set() { return this; }, type(type) { output.type = type; return this; },
        attachment(filename) { output.attachment = filename; return this; },
        status(status) { output.status = status; return this; },
        json(body) { output.body = body; return this; },
        send({ files }) {
          output.trackIds = files['data/bgm-playlist.json']?.trackIds;
          output.count = files['manifest.json'].counts.bgmTracks;
          return this;
        },
      };
      posts.get('/backup/export')({ body: {} }, res);
      return output;
    },
  };
}

function refused(output, expected = code) {
  assert.equal(output.status, 503);
  assert.equal(output.body?.code, expected);
  assert.equal(output.type, '');
  assert.equal(output.attachment, '');
}
function exported(output, ids) {
  assert.equal(output.status, 200);
  assert.equal(output.type, 'application/zip');
  assert.deepEqual(output.trackIds, ids);
  assert.equal(output.count, ids?.length || 0);
}

test('confirmed standby addition cannot make an older readable snapshot look like a successful backup', () => {
  const h = fixture({ denied: true });
  assert.deepEqual(h.edit('addTracks', ['two']), { ok: true, added: 1, trackIds: ['one', 'two'] });
  refused(h.exportBackup());
  assert.equal(h.zipCount(), 0);
  assert.deepEqual(h.telemetry, []);
  assert.deepEqual(h.attempts, [['one', 'two']]);
  assert.deepEqual(h.diskIds(), ['one']);
  assert.deepEqual(h.bgm.list(), ['one', 'two']);
  assert.deepEqual(h.lastGoodIds(), ['one']);
  h.restoreDisk();
  exported(h.exportBackup(), ['one', 'two']);
  assert.deepEqual(h.telemetry, ['machine_backup']);
  assert.deepEqual(h.lastGoodIds(), ['one']);
});

test('failed debounce remains dirty after the timer has gone; the old removed song is not exported', () => {
  const h = fixture({ denied: true });
  assert.deepEqual(h.edit('removeTracks', ['one']), { ok: true, removed: 1, trackIds: [] });
  h.tick();
  assert.equal(h.timerCount(), 0);
  refused(h.exportBackup());
  assert.deepEqual(h.attempts, [[], []]);
  assert.deepEqual(h.diskIds(), ['one']);
  h.restoreDisk();
  exported(h.exportBackup(), []);
});

test('standby reorder with the same count still must be saved', () => {
  const h = fixture();
  h.edit('addTracks', ['two']);
  h.tick();
  h.denyWrites();
  assert.deepEqual(h.edit('setOrder', ['two', 'one']), { ok: true, changed: true, trackIds: ['two', 'one'] });
  refused(h.exportBackup());
  assert.deepEqual(h.diskIds(), ['one', 'two']);
  h.restoreDisk();
  exported(h.exportBackup(), ['two', 'one']);
});

test('an actual removal via existing prune/clear still updates memory and rejects a stale export', () => {
  const h = fixture({ denied: true });
  assert.equal(h.bgm.pruneTrackIds(null), true);
  assert.deepEqual(h.bgm.list(), []);
  refused(h.exportBackup());
  h.restoreDisk();
  exported(h.exportBackup(), []);
});

test('clean readable standby files remain exportable on a read-only disk', () => {
  const h = fixture({ denied: true });
  assert.equal(h.edit('setOrder', ['one']).changed, false);
  assert.equal(h.edit('addTracks', ['one']).added, 0);
  assert.equal(h.edit('removeTracks', ['two']).removed, 0);
  exported(h.exportBackup(), ['one']);
  assert.equal(h.attempts.length, 1);
});

test('a genuinely missing standby file may be omitted if no changes are pending', () => {
  const h = fixture({ denied: true, exists: false });
  exported(h.exportBackup(), undefined);
  h.edit('addTracks', ['two']);
  refused(h.exportBackup());
  assert.equal(h.diskIds(), undefined);
  h.restoreDisk();
  exported(h.exportBackup(), ['two']);
});

test('successful flush preserves bytes and clears dirty for the next read-only export', () => {
  const h = fixture();
  h.edit('addTracks', ['two']);
  exported(h.exportBackup(), ['one', 'two']);
  assert.deepEqual(h.diskIds(), ['one', 'two']);
  h.denyWrites();
  exported(h.exportBackup(), ['one', 'two']);
  assert.deepEqual(h.attempts, [['one', 'two'], ['one', 'two']]);
});

test('existing song-note export refusal remains authoritative even if BGM is also dirty', () => {
  const h = fixture({ denied: true, notesSaved: false });
  h.edit('addTracks', ['two']);
  refused(h.exportBackup(), 'BACKUP_EXPORT_NOTES_SAVE_FAILED');
  assert.equal(h.zipCount(), 0);
});

test('five locales show the precise save failure with no download and leave Retry available', async () => {
  const window = {};
  new Function('window', src.i18n)(window);
  const langs = {
    'zh-TW': '待機歌單的最新變更未能儲存', en: 'The latest changes to the standby playlist could not be saved',
    ja: '待機プレイリストの最新の変更を保存できなかった', ko: '대기 재생목록의 최신 변경 사항을 저장하지 못해',
    'zh-CN': '待机歌单的最新更改未能保存',
  };
  const start = src.panel.indexOf('  async function handleExport()');
  const end = src.panel.indexOf('  async function handleFileSelected(');
  for (const [locale, expected] of Object.entries(langs)) {
    window.I18n.setLocale(locale, { persist: false });
    const button = { disabled: false, textContent: 'export' };
    const statuses = [];
    const toasts = [];
    let requests = 0;
    let downloads = 0;
    const handleExport = new Function('window', 'exportBtn', 'setStatus', 'showToast', 'fetchApi',
      'collectWhitelistedClientPrefs', 'URL', src.panel.slice(start, end) + '\nreturn handleExport;')(
      window, button, (msg, failed) => statuses.push([msg, failed]), (msg, tone) => toasts.push([msg, tone]),
      async () => { requests += 1; return { ok: false, json: async () => ({ code, error: 'Fallback' }) }; },
      () => ({}), { createObjectURL: () => { downloads += 1; } },
    );
    await handleExport();
    assert.ok(statuses.at(-1)[0].includes(expected), locale);
    assert.equal(statuses.at(-1)[1], true);
    assert.deepEqual(toasts[0], [statuses.at(-1)[0], 'error']);
    assert.equal(downloads, 0);
    assert.equal(requests, 1);
    assert.deepEqual(button, { disabled: false, textContent: 'export' });
  }
});
