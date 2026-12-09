'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-startup-critical-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(async () => {
  await require('../server/utils/logger').shutdown();
  fs.rmSync(root, { recursive: true, force: true });
});

const { createElectronShell, prepareMutableYtdlp } = require('../electron/shell');
const { SHELL_SERVER_LISTENING } = require('../server/utils/shell-health-proof');
const { packagedYtdlpName } = require('../server/utils/platform-binaries');
const { REQUEST_TYPE, RESPONSE_TYPE } = require('../server/services/startup-update-coordinator');

function makeShell(probe, { waitsForHint = true, lifecycle = null, packageFixture, onPost } = {}) {
  const child = new EventEmitter();
  const delays = [];
  let windows = 0;
  if (lifecycle) {
    child.pid = 4321;
    child.postMessage = ({ type }) => {
      lifecycle.push(type);
      child.pid = null;
      child.emit('exit', 0);
    };
  }
  if (onPost) child.postMessage = (request) => onPost(child, request);
  const app = Object.assign(new EventEmitter(), {
    isPackaged: Boolean(packageFixture),
    getPath: (name) => packageFixture
      ? path.join(packageFixture.resourcesPath, '..', name === 'exe' ? 'ElitesandTest.exe' : 'profile')
      : root,
    whenReady: async () => {}, requestSingleInstanceLock: () => true, exit() { lifecycle?.push('exit'); },
  });
  class Window extends EventEmitter {
    constructor() {
      super();
      windows++;
      this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler() {} });
    }
    async loadURL() {}
  }
  const desktop = createElectronShell({
    app, BrowserWindow: Window, utilityProcess: { fork: () => child },
    dialog: { showErrorBox() { lifecycle?.push('error-dialog'); }, showMessageBoxSync() { return 0; } },
    shell: {}, Tray: class Tray extends EventEmitter { setToolTip() {} setContextMenu() {} },
    Menu: { buildFromTemplate: () => ({}) }, nativeImage: { createFromPath: () => ({}) },
    clipboard: { writeText() {} }, powerSaveBlocker: { start: () => 1, stop() {} },
    processObject: {
      env: {}, platform: packageFixture ? 'win32' : process.platform,
      resourcesPath: packageFixture?.resourcesPath,
    },
    packagedResourceIntegrity: packageFixture?.manifest,
    port: 49151, headless: true,
    probeHealthImpl: (port, options) => probe(child, options),
    delay(ms) {
      delays.push(ms);
      return waitsForHint ? new Promise(() => {}) : Promise.resolve();
    },
  });
  return { desktop, delays, windows: () => windows };
}

test('utility readiness wakes startup before polling, while the HTTP proof is still required', async () => {
  for (const healthy of [true, false]) {
    const proofs = [];
    const f = makeShell((child, options) => {
      if (!options?.identityKey) return { state: 'free' };
      proofs.push(options.identityKey);
      if (proofs.length === 1) {
        queueMicrotask(() => child.emit('message', { type: SHELL_SERVER_LISTENING }));
        return { state: 'free' };
      }
      return healthy ? { state: 'healthy', payload: { status: 'ok' } } : { state: 'occupied' };
    });
    if (healthy) assert.equal((await f.desktop.start()).started, true);
    else await assert.rejects(f.desktop.start(), /identity could not be verified/);
    assert.equal(f.delays.length, 1);
    assert.equal(proofs.length, 2);
    assert.match(proofs[0], /^[a-f0-9]{64}$/);
    assert.equal(proofs[0], proofs[1]);
    assert.equal(f.windows(), Number(healthy));
  }
});

test('a slow utility retries its authenticated startup probe before showing the panel', async () => {
  for (const timeouts of [1, 2, 5]) {
    let attempts = 0;
    const f = makeShell((_child, options) => {
      if (!options?.identityKey) return { state: 'free' };
      assert.equal(options.retryTimeout, true);
      assert.equal(f.windows(), 0);
      return ++attempts <= timeouts ? { state: 'pending' } : { state: 'healthy', payload: { status: 'ok' } };
    }, { waitsForHint: false });
    assert.equal((await f.desktop.start()).started, true);
    assert.equal(attempts, timeouts + 1);
    assert.equal(f.windows(), 1);
  }
});

test('a failed owned startup stops its utility before showing the modal error', async () => {
  const lifecycle = [];
  const f = makeShell((_child, options) => ({ state: options?.identityKey ? 'occupied' : 'free' }),
    { lifecycle, waitsForHint: false });
  await assert.rejects(f.desktop.start(), /identity could not be verified/);
  assert.deepEqual(lifecycle, ['elitesand:shutdown', 'error-dialog', 'exit']);
  assert.equal(f.windows(), 0);
});

test('an owned server exiting during the startup update check cannot open the panel', async () => {
  const resourcesPath = path.join(root, 'fixture-startup-exit', 'resources');
  fs.mkdirSync(path.join(resourcesPath, 'tools'), { recursive: true });
  const fixture = Buffer.from('fixture');
  fs.writeFileSync(path.join(resourcesPath, 'tools', 'yt-dlp.exe'), fixture);
  const manifest = {
    ytdlpSeedVersion: '2026.12.08',
    files: { 'tools/yt-dlp.exe': crypto.createHash('sha256').update(fixture).digest('hex') },
  };
  const lifecycle = [];
  let checks = 0;
  const f = makeShell((_child, options) => options?.identityKey
    ? { state: 'healthy', payload: { status: 'ok' } } : { state: 'free' }, {
    lifecycle,
    packageFixture: { resourcesPath, manifest },
    onPost(child, request) {
      assert.equal(request.type, REQUEST_TYPE);
      assert.equal(request.action, 'check');
      checks++;
      child.emit('message', { ...request, type: RESPONSE_TYPE, ok: true, kind: 'none' });
      child.pid = null;
      child.emit('exit', 42);
    },
  });
  await assert.rejects(f.desktop.start(), /本機服務.*結束.*42/);
  assert.equal(checks, 1);
  assert.equal(f.windows(), 0);
  assert.deepEqual(lifecycle, ['error-dialog', 'exit']);
});

test('a utility without a readiness hint still starts on the next fallback poll', async () => {
  let probes = 0;
  const f = makeShell((_child, options) => {
    if (!options?.identityKey || ++probes === 1) return { state: 'free' };
    return { state: 'healthy', payload: { status: 'ok' } };
  }, { waitsForHint: false });
  assert.equal((await f.desktop.start()).started, true);
  assert.deepEqual(f.delays, [250]);
  assert.equal(f.windows(), 1);
});

test('a verified unchanged download tool reuses the seed version, while reseeding and upgrades still check it', () => {
  const resources = path.join(root, 'resources');
  const tools = path.join(resources, 'tools');
  const profile = path.join(root, 'profile');
  fs.mkdirSync(tools, { recursive: true });
  const seed = path.join(tools, packagedYtdlpName());
  let calls = 0;
  const run = (expectedSeedHash) => prepareMutableYtdlp(resources, profile, {
    expectedSeedHash,
    versionResolver: (file) => { calls++; return fs.readFileSync(file, 'utf8').split('\n')[0]; },
  });
  const put = (version) => {
    const body = version + '\nSeed';
    fs.writeFileSync(seed, body);
    return crypto.createHash('sha256').update(body).digest('hex');
  };
  const firstHash = put('2026.09.07');
  const first = run(firstHash);
  assert.equal(first.action, 'seeded-runtime-copy');
  assert.equal(calls, 1);

  for (let i = 0; i < 20; i++) {
    const cached = run(firstHash);
    assert.equal(cached.action, 'kept-runtime-copy');
    assert.equal(cached.seedVersion, first.seedVersion);
  }
  assert.equal(calls, 1);

  const upgradedHash = put('2026.12.08');
  assert.throws(() => run(firstHash), /integrity mismatch/);
  assert.equal(calls, 1);
  const upgraded = run(upgradedHash);
  assert.equal(upgraded.action, 'upgraded-runtime-from-seed');
  assert.equal(upgraded.seedVersion, '2026.12.08');
  fs.writeFileSync(upgraded.command, 'runtime needing repair');
  assert.equal(run(upgradedHash).action, 'reseeded-untrusted-runtime');
  assert.equal(calls, 3);
});

test('restored lyrics are read once for the first setlist snapshot and remain writable through the library', async (t) => {
  const data = process.env.ELITESAND_DATA_DIR;
  const folder = path.join(data, 'library-lyrics');
  fs.mkdirSync(folder, { recursive: true });
  const playlist = Array.from({ length: 35 }, (_, index) => ({
    id: 'track-' + index, title: 'Song ' + index, lyricsType: 'lrc', entryId: 'row-' + index,
  }));
  const write = (id) => {
    const name = crypto.createHash('sha256').update(id).digest('hex').slice(0, 40) + '.json';
    fs.writeFileSync(path.join(folder, name), JSON.stringify({ id, lyrics: '[00:01]声を', parsedLyrics: [{ time: 1000, text: '声を' }] }));
  };
  playlist.forEach(({ id }) => write(id));
  fs.writeFileSync(path.join(data, 'library.json'), JSON.stringify({ schemaVersion: 2,
    entries: Object.fromEntries(playlist.map((track) => [track.id, track])),
  }));
  const { ONE_TIME_FIX_NAMES } = require('../server/services/state-migrations');
  fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ schemaVersion: 3, playlist,
    oneTimeFixes: Object.fromEntries(ONE_TIME_FIX_NAMES.map((name) => [name, true])),
    playback: { playedEntryIds: [] },
  }));
  const readFile = fs.readFileSync;
  let reads = 0;
  const spy = t.mock.method(fs, 'readFileSync', (file, ...args) => {
    if (typeof file === 'string' && path.dirname(file) === folder) reads++;
    return readFile(file, ...args);
  });
  const library = require('../server/services/library-store');
  const { createAppState } = require('../server/state/app-state');
  const state = createAppState({ emit() {} });
  assert.equal(reads, playlist.length);
  assert.ok(state.getPublicState().session.upcoming.every((song) => song.ja === true));
  assert.equal(reads, playlist.length);
  assert.equal(library.peekEntry(playlist[0].id).parsedLyrics, undefined);

  const id = playlist[1].id;
  library.updateMeta(id, { parsedLyrics: [{ time: 1000, text: 'English' }] });
  assert.equal(library.isJapaneseEntry(id), false);
  library.saveNow();
  assert.deepEqual(library.getEntry(id).parsedLyrics, [{ time: 1000, text: 'English' }]);
  spy.mock.restore();
  await new Promise((resolve) => setTimeout(resolve, 2050));
});

test('packaging binds the download-tool version to the protected seed bytes and preserves legacy launch fallback', () => {
  const { buildManifest } = require('../tools/write-packaged-resource-integrity');
  const sandbox = fs.mkdtempSync(path.join(root, 'manifest-'));
  const tools = path.join(sandbox, 'tools');
  fs.mkdirSync(tools);
  const name = packagedYtdlpName();
  const seed = path.join(tools, name);
  fs.writeFileSync(seed, 'verified release seed');
  const oldManifest = buildManifest(tools);
  const sha256 = oldManifest.files['tools/' + name];
  const version = '2026.12.08.010101';
  const manifest = buildManifest(tools, { version, sha256 });
  assert.deepEqual(manifest.files, oldManifest.files);
  assert.equal(manifest.ytdlpSeedVersion, version);
  assert.throws(() => buildManifest(tools, { version, sha256: '0'.repeat(64) }), /does not match/);
  assert.throws(() => buildManifest(tools, { version: 'prefix ' + version, sha256 }), /does not match/);

  let observedProbes = 0;
  const versionResolver = () => { observedProbes++; return '2026.12.07'; };
  const packageOptions = { expectedSeedHash: sha256, packagedSeedVersion: manifest.ytdlpSeedVersion, versionResolver };
  const trustedProfile = path.join(sandbox, 'trusted');
  const fresh = prepareMutableYtdlp(sandbox, trustedProfile, packageOptions);
  assert.equal(fresh.action, 'seeded-runtime-copy');
  assert.equal(fresh.seedVersion, version);
  assert.equal(prepareMutableYtdlp(sandbox, trustedProfile, packageOptions).seedVersion, version);
  assert.equal(observedProbes, 0);

  const legacy = prepareMutableYtdlp(sandbox, path.join(sandbox, 'legacy'), { versionResolver });
  assert.equal(legacy.seedVersion, '2026.12.07');
  assert.equal(observedProbes, 1);
  fs.appendFileSync(seed, 'modified after packaging');
  assert.throws(() => prepareMutableYtdlp(sandbox, trustedProfile, packageOptions), /integrity mismatch/);
  assert.equal(observedProbes, 1);
});
