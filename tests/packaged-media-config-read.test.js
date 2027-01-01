'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { packagedYtdlpName } = require('../server/utils/platform-binaries');
const { INSTALLER_MUTEX } = require('../server/services/live-safety-runtime');
const { FOLDER_LIST } = require('../electron/ai-storage');
const { createElectronShell, resolveMediaRuntime } = require('../electron/shell');
const { preparePackagedMediaStorage } = require('../electron/packaged-media-storage');

const CONFIG_ERROR = 'MEDIA_STORAGE_CONFIG_READ_FAILED';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-media-reference-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const userData = path.join(root, 'profile');
  const executablePath = path.join(root, 'apps', 'app', 'Elitesand.exe');
  const resourcesPath = path.join(root, 'resources');
  const oldMedia = path.join(root, 'user-selected', 'music');
  const oldTrack = path.join(oldMedia, 'inert-local-song.dat');
  const config = path.join(userData, 'data', 'media-storage.json');
  const reference = path.join(userData, 'media-storage.ini');
  for (const dir of [path.dirname(executablePath), path.dirname(config), oldMedia, resourcesPath]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(config, JSON.stringify({ version: 1, mediaDir: oldMedia }));
  fs.writeFileSync(reference, '[media]\npath=' + oldMedia + '\n');
  fs.writeFileSync(oldTrack, 'fixture audio only');
  return { root, userData, executablePath, resourcesPath, oldMedia, oldTrack, config, reference };
}

for (const [platform, failedRead, fault, locale, hint, wizard] of [
  ['win32', 1, 'EIO', 'zh-TW', '暫時無法讀取歌曲儲存位置'],
  ['win32', 2, 'EACCES', 'en-US', 'could not read the song storage setting'],
  ['darwin', 1, 'EBUSY', 'ja-JP', '曲の保存場所の設定を読み込めません'],
  ['darwin', 2, 'EIO', 'ko-KR', '곡 저장 위치 설정을 읽지 못했습니다'],
  ['win32', 1, 'EACCES', 'zh-CN', '暂时无法读取歌曲存储位置'],
  ['win32', 2, 'EIO', 'es-MX', 'no pudo leer la ubicación de las canciones'],
  ['win32', 1, 'EIO', 'en-US', 'no pudo leer la ubicación de las canciones', 'es'],
]) {
  test('packaged startup preserves the selected location on read ' + failedRead + ' / ' + locale, async (t) => {
    const f = fixture(t);
    const wizardMarker = path.join(f.userData, 'installer-locale.txt');
    if (wizard) fs.writeFileSync(wizardMarker, wizard);
    const expectedConfig = fs.readFileSync(f.config);
    const expectedReference = fs.readFileSync(f.reference);
    const rawMarker = 'fixture private I/O detail';
    const dataDir = path.dirname(f.config);
    const installerMutex = path.join(dataDir, INSTALLER_MUTEX);
    const aiFolderList = path.join(dataDir, FOLDER_LIST);
    if (platform === 'win32') fs.writeFileSync(installerMutex, 'synthetic removable setup marker');
    let configReads = 0;
    const diskMutations = [];
    const fsImpl = new Proxy(fs, {
      get(target, key) {
        if (key === 'readFileSync') return (file, ...args) => {
          if (file === f.config && ++configReads === failedRead) {
            throw Object.assign(new Error(rawMarker + ': ' + f.config), { code: fault });
          }
          return target.readFileSync(file, ...args);
        };
        if (['mkdirSync', 'writeFileSync', 'renameSync', 'unlinkSync', 'cpSync', 'rmSync', 'linkSync'].includes(key)) {
          return (...args) => {
            const to = ['renameSync', 'cpSync', 'linkSync'].includes(key) ? args[1] : undefined;
            diskMutations.push([key, args[0], to]);
            return target[key](...args);
          };
        }
        return target[key];
      },
    });
    const app = new EventEmitter();
    const asked = [], exited = [], forks = [], probes = [];
    Object.assign(app, {
      isPackaged: true,
      requestSingleInstanceLock: () => true,
      whenReady: async () => {},
      getPath: (name) => name === 'exe' ? f.executablePath : f.userData,
      getLocale: () => locale,
      exit: (code) => exited.push(code),
      quit() {},
    });
    const desktop = createElectronShell({
      app,
      BrowserWindow: class NotOpened {}, Tray: class NotOpened {},
      utilityProcess: { fork(...args) { forks.push(args); throw new Error('unexpected fork in offline fixture'); } },
      dialog: { showErrorBox: (...args) => asked.push(args), showMessageBoxSync: () => 0 },
      shell: {}, Menu: {}, nativeImage: {}, clipboard: {},
      powerSaveBlocker: { start: () => 1, stop() {} },
      processObject: { platform, env: {}, resourcesPath: f.resourcesPath },
      fsImpl, headless: true,
      probeHealthImpl: async () => { probes.push(true); return { state: 'closed' }; },
      // Deliberately absent optional tooling. There is no real process or executable
      // to run before either config read, even when the second read fails.
      packagedResourceIntegrity: { files: { ['tools/' + packagedYtdlpName()]: '0'.repeat(64) } },
    });
    let startupError;
    try { await desktop.start(); } catch (error) { startupError = error; }

    // Check the actual durable references first: against unmodified main the
    // initial read retargets the JSON, and the later read retargets the INI.
    if (wizard) assert.equal(fs.readFileSync(wizardMarker, 'utf8'), wizard, 'only opening the panel consumes the marker');
    assert.deepEqual(fs.readFileSync(f.config), expectedConfig, 'must not retarget the startup reference');
    assert.deepEqual(fs.readFileSync(f.reference), expectedReference, 'must not retarget the installer reference');
    assert.equal(fs.readFileSync(f.oldTrack, 'utf8'), 'fixture audio only');
    const allowedAiTemporary = (file) => path.dirname(file) === dataDir
      && path.basename(file).startsWith(FOLDER_LIST + '.')
      && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.tmp$/i.test(path.basename(file).slice(FOLDER_LIST.length + 1));
    const otherMutations = diskMutations.filter(([operation, file, destination]) => {
      if (platform !== 'win32') return true;
      // Inspecting/removing the old setup mutex precedes either media read.
      if (operation === 'unlinkSync' && file === installerMutex && destination === undefined) return false;
      // Before the second read, the existing independent AI directory list is
      // refreshed atomically. Only that exact temp name and target are allowed.
      if (failedRead === 2 && allowedAiTemporary(file)) {
        if (destination === undefined && ['writeFileSync', 'unlinkSync'].includes(operation)) return false;
        if (operation === 'renameSync' && destination === aiFolderList) return false;
      }
      return true;
    });
    assert.deepEqual(otherMutations, [], 'must not create a default, rewrite a reference, or change media');
    if (platform === 'win32') {
      assert.ok(!fs.existsSync(installerMutex), 'existing setup cleanup still happens');
      assert.equal(fs.existsSync(aiFolderList), failedRead === 2, 'existing independent AI bookkeeping is unchanged');
    }

    assert.equal(startupError?.code, CONFIG_ERROR);
    assert.equal(configReads, failedRead);
    assert.deepEqual(exited, [1]);
    assert.equal(asked.length, 1);
    assert.equal(asked[0][0], 'Elitesand Pro');
    assert.ok(asked[0][1].includes(hint), 'shows the retry guidance in the native locale');
    assert.ok(!asked[0][1].includes(rawMarker));
    assert.ok(!asked[0][1].includes(f.config));
    assert.deepEqual(forks, []);
    assert.equal(probes.length, failedRead === 1 ? 0 : 1);
    const repaired = preparePackagedMediaStorage({ userDataPath: f.userData, executablePath: f.executablePath, platform });
    assert.equal(repaired.action, 'kept-configured');
    assert.equal(repaired.mediaDir, f.oldMedia);
    assert.equal(resolveMediaRuntime(f.userData, {
      isPackaged: true, executablePath: f.executablePath, platform,
    }).downloadsDir, f.oldMedia);
  });
}

test('a missing or malformed config keeps its existing behavior; development stays permissive', (t) => {
  for (const input of [null, '{malformed']) {
    const f = fixture(t);
    if (input === null) fs.unlinkSync(f.config);
    else fs.writeFileSync(f.config, input);
    const prepared = preparePackagedMediaStorage({
      userDataPath: f.userData, executablePath: f.executablePath, platform: 'win32',
    });
    assert.equal(prepared.action, 'initialized-sibling-default');
    assert.equal(resolveMediaRuntime(f.userData, {
      isPackaged: true, executablePath: f.executablePath, platform: 'win32',
    }).downloadsDir, prepared.mediaDir);
    const readFault = {
      ...fs,
      readFileSync(file, ...args) {
        if (file === f.config) throw Object.assign(new Error('local synthetic read error'), { code: 'EIO' });
        return fs.readFileSync(file, ...args);
      },
    };
    assert.deepEqual(resolveMediaRuntime(f.userData, { fsImpl: readFault }), {
      downloadsDir: path.join(f.userData, 'downloads'), mode: 'legacy',
    });
  }
});
