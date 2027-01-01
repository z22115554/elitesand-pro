'use strict';

// The Electron main process is deliberately a thin host around the existing
// HTTP server.  It does not replace the socket, PIN, OBS, or playback layers.
const fs = require('fs');
const { INSTALLER_MUTEX } = require('../server/services/live-safety-runtime');
const { resolveAiStorage } = require('./ai-storage');
const { createAiStorageIpc } = require('./ai-storage-ipc');
const { runQueuedAiStorageOperation } = require('./ai-storage-startup');
const { REQUEST_TYPE: AI_VERIFY_REQUEST, RESPONSE_TYPE: AI_VERIFY_RESPONSE } = require('../server/services/ai-storage-verify');
const http = require('http');
const { performance } = require('node:perf_hooks');
const path = require('path');
const crypto = require('crypto');
const { SHELL_HEALTH_KEY_ENV, SHELL_SERVER_LISTENING, verifyShellHealthProof } = require('../server/utils/shell-health-proof');
const { execFileSync } = require('child_process');
const { validateUpdatePlanShape, OFFICIAL_GITHUB_OWNER, OFFICIAL_GITHUB_REPOSITORY } = require('../server/services/update-policy');
const { preparePackagedMediaStorage, readConfiguredMediaDir, MEDIA_CONFIG_READ_FAILED } = require('./packaged-media-storage');
const { isOfficialLink } = require('../public/js/official-links');
const { fallbackPortsFor } = require('../server/utils/port-candidates');
const { packagedYtdlpName, bundledNodeName } = require('../server/utils/platform-binaries');
const {
  normalizeHash,
  normalizeVersion,
  compareVersions,
  hashFileSync,
  readTrustState,
  writeTrustStateAtomic,
} = require('../server/utils/ytdlp-runtime-trust');

// GitHub fallback（未簽章、僅供顯示）點「前往下載頁」時要開的外部連結：只信任官方
// repo 底下的網址，renderer 傳來的字串一律先驗證過才准 shell.openExternal，避免被拿去
//當成任意開啟外部網址的通用後門。
function isTrustedGithubReleaseUrl(value) {
  if (typeof value !== 'string') return false;
  let url;
  try { url = new URL(value); } catch (_) { return false; }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com') return false;
  return url.pathname.startsWith(`/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPOSITORY}/`);
}

const DEFAULT_PORT = 3000;
const START_TIMEOUT_MS = 15000;
const PACKAGED_WINDOWS_START_TIMEOUT_MS = 60000;
const HEALTH_INTERVAL_MS = 250;
const SHUTDOWN_TIMEOUT_MS = 5000;

function resolveShellPort(value) {
  const port = Number.parseInt(String(value || ''), 10);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORT;
}

// 文字PV 後景層的 OBS 啟動頁檔名（依面板語言）：OBS 用檔名當來源名稱，所以檔名本身寫著「放在角色下面」。
// 必須跟 server/services/obs-launcher.js 的 BACK_LAUNCHERS 一致（測試會核對）。
const OBS_BACK_LAUNCHER_FILES = Object.freeze({
  'zh-TW': 'Elitesand Pro 歌詞後景（放在角色下方）.html',
  en: 'Elitesand Pro Lyrics Back (place below avatar).html',
  ja: 'Elitesand Pro 歌詞の背景（キャラクターの下に配置）.html',
  ko: 'Elitesand Pro 가사 뒷배경 (캐릭터 아래에 배치).html',
  'zh-CN': 'Elitesand Pro 歌词后景（放在角色下方）.html',
  es: 'Elitesand Pro Fondo de letras (colocar debajo del avatar).html',
});
const MEDIA_FOLDER_NAME = 'Elitesand Pro Media';
const MEDIA_MARKER_NAME = '.elitesand-pro-media-root';
const MEDIA_CONFIG_READ_HINTS = Object.freeze({
  'zh-TW': '暫時無法讀取歌曲儲存位置的設定。為避免使用錯誤的資料夾，程式已停止。請確認磁碟可用後，再重新開啟 Elitesand Pro。',
  en: 'Elitesand Pro could not read the song storage setting. The app stopped to avoid using the wrong folder. Make sure the drive is available, then reopen the app.',
  ja: '曲の保存場所の設定を読み込めませんでした。誤ったフォルダーを使用しないよう、アプリを停止しました。ドライブが利用できることを確認してから、Elitesand Pro を開き直してください。',
  ko: '곡 저장 위치 설정을 읽지 못했습니다. 잘못된 폴더를 사용하지 않도록 앱을 중지했습니다. 드라이브를 사용할 수 있는지 확인한 후 Elitesand Pro를 다시 열어 주세요.',
  'zh-CN': '暂时无法读取歌曲存储位置的设置。为避免使用错误的文件夹，程序已停止。请确认磁盘可用后，再重新打开 Elitesand Pro。',
  es: 'Elitesand Pro no pudo leer la ubicación de las canciones. La aplicación se detuvo para evitar usar una carpeta incorrecta. Comprueba que la unidad esté disponible y vuelve a abrir la aplicación.',
});
const MUTABLE_YTDLP_DIR_NAME = 'yt-dlp';
const MUTABLE_YTDLP_STATE_NAME = 'runtime-state.json';

const INSTALLER_LOCALE_FILE = 'installer-locale.txt';
// Keep the shell independent from renderer assets. The packaged Electron shell
// and the web application now live together in app.asar, so all packaged paths
// resolve from one integrity-protected application root.
const VALID_LOCALES = new Set(['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']);

// electron/installer.nsh writes this marker with the language the user picked
// in the installer wizard, since that choice has no other way to reach the
// renderer's i18n layer. Consumed (and deleted) at most once, on the very
// first launch after install/reinstall; later launches fall back to the
// panel's normal saved-preference/browser-locale detection.
function readInstallerLocale(userDataPath, fsImpl) {
  try {
    const file = path.join(path.resolve(userDataPath), INSTALLER_LOCALE_FILE);
    const raw = fsImpl.readFileSync(file, 'utf8').trim();
    return VALID_LOCALES.has(raw) ? raw : null;
  } catch (_) { return null; } // dev mode, portable build, or already consumed
}

function consumeInstallerLocale(userDataPath, fsImpl = fs) {
  const locale = readInstallerLocale(userDataPath, fsImpl);
  const file = path.join(path.resolve(userDataPath), INSTALLER_LOCALE_FILE);
  try { fsImpl.unlinkSync(file); } catch (_) { /* best effort; missing file is fine */ }
  return locale;
}

function getRuntimePaths(userDataPath, downloadsDir) {
  const root = path.resolve(userDataPath);
  return {
    root,
    dataDir: path.join(root, 'data'),
    downloadsDir: downloadsDir ? path.resolve(downloadsDir) : path.join(root, 'downloads'),
    logsDir: path.join(root, 'logs'),
  };
}

function hasFiles(directory, fsImpl = fs) {
  try { return fsImpl.readdirSync(directory).length > 0; } catch (_) { return false; }
}

function resolveMediaRuntime(userDataPath, { isPackaged = false, executablePath = '', fsImpl = fs, platform = process.platform } = {}) {
  const legacyDir = path.join(path.resolve(userDataPath), 'downloads');
  const configuredDir = readConfiguredMediaDir(userDataPath, fsImpl, { failOnReadError: isPackaged });
  // A migration writes this setting for both the development shell and the
  // packaged app. Ignoring it in development made a successful move appear
  // to revert after relaunch, with every new import returning to userData.
  if (configuredDir && fsImpl.existsSync?.(configuredDir)) return { downloadsDir: configuredDir, mode: 'configured' };
  if (!isPackaged) return { downloadsDir: legacyDir, mode: 'legacy' };
  if (hasFiles(legacyDir, fsImpl)) return { downloadsDir: legacyDir, mode: 'legacy-migration-required' };
  // A stale configuration must not become a new empty migration source.
  // The server will automatically search the legacy locations during a
  // migration, without asking the user to locate them manually.
  if (configuredDir) return { downloadsDir: configuredDir, mode: 'configured-missing' };
  // macOS 的執行檔在 .app/Contents/MacOS 裡，旁邊寫檔會破壞簽章（從 DMG 直接開還是唯讀）。
  if (platform === 'darwin') return { downloadsDir: path.join(path.resolve(userDataPath), MEDIA_FOLDER_NAME), mode: 'install-default' };
  const installRoot = path.dirname(path.resolve(executablePath || process.execPath));
  return { downloadsDir: path.join(installRoot, MEDIA_FOLDER_NAME), mode: 'install-default' };
}

function persistPackagedMediaReference(runtimePaths, mediaRuntime, fsImpl = fs) {
  if (!mediaRuntime || ['legacy-migration-required', 'configured-missing'].includes(mediaRuntime.mode)) return;
  const mediaDir = runtimePaths.downloadsDir;
  const marker = path.join(mediaDir, MEDIA_MARKER_NAME);
  try {
    fsImpl.mkdirSync(mediaDir, { recursive: true });
    if (!fsImpl.existsSync(marker)) fsImpl.writeFileSync(marker, 'Elitesand Pro managed media root\n', 'utf8');
    fsImpl.mkdirSync(runtimePaths.dataDir, { recursive: true });
    const config = path.join(runtimePaths.dataDir, 'media-storage.json');
    if (!fsImpl.existsSync(config)) fsImpl.writeFileSync(config, `${JSON.stringify({ version: 1, mediaDir }, null, 2)}\n`, 'utf8');
    fsImpl.writeFileSync(path.join(runtimePaths.root, 'media-storage.ini'), `[media]\npath=${mediaDir}\n`, 'utf8');
  } catch (_) {
    // Media storage should never prevent the local server from starting.
  }
}

function ensureRuntimePaths(paths, fsImpl = fs, { includeDownloads = true } = {}) {
  const directories = [paths.root, paths.dataDir, paths.logsDir];
  if (includeDownloads) directories.splice(2, 0, paths.downloadsDir);
  for (const directory of directories) {
    fsImpl.mkdirSync(directory, { recursive: true });
  }
}

function isTrustedLocalUrl(rawUrl, port) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'http:'
      && (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
      && Number(url.port || 80) === port;
  } catch (_) {
    return false;
  }
}

function isProjectReleaseUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:'
      && url.hostname === 'github.com'
      && url.pathname.startsWith('/z22115554/elitesand-pro');
  } catch (_) {
    return false;
  }
}

// A plan reaches Electron only through the private coordinator after its
// signature has been checked there. Re-check the complete serialized shape at
// the external-launch boundary so no renderer, URL, or generic release page
// can ever become an Installer handoff.
function isRequiredInstallerHandoffPlan(plan) {
  return validateUpdatePlanShape(plan) === null
    && plan.delivery === 'installer'
    && plan.urgency === 'required'
    && (plan.reasonCode === 'major-release' || plan.reasonCode === 'owner-forced');
}

async function runRequiredInstallerHandoff({ plan, openExternal, prompt } = {}) {
  if (!isRequiredInstallerHandoffPlan(plan) || typeof openExternal !== 'function' || typeof prompt !== 'function') return false;
  // Opening an Installer never exits the app. The next native gate gives the
  // user the explicit Exit choice when they are ready for the Installer to
  // replace the running files; the main panel remains locked throughout.
  let openFailed = false;
  while (true) {
    try {
      await openExternal(plan.installer.url);
      openFailed = false;
    } catch (_) {
      openFailed = true;
    }
    const choice = await prompt({ plan, openFailed });
    if (choice !== 'open') return true;
  }
}

// Twitch device-code 授權會回一個官方驗證頁（verification_uri，通常是
// https://www.twitch.tv/activate）。面板的「前往 Twitch 輸入代碼」是 target=_blank，
// 在殼裡走 setWindowOpenHandler；不放行的話會被 deny → 按了沒反應，授權整條走不下去。
// 值來自 Twitch 自己的 OAuth 回應，這裡只再收斂到 twitch.tv 網域做防禦深度。
function isTwitchVerificationUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'www.twitch.tv' || host === 'twitch.tv' || host === 'id.twitch.tv';
  } catch (_) {
    return false;
  }
}

// NekoLive 斗內來源的授權頁：面板拿到伺服器產生的授權網址後 window.open，交給系統瀏覽器開
// （主播在那裡登入、按「允許」，再跳回 http://localhost:<port>/auth/nekolive/callback）。
// 只放行 NekoLive 創作者後台的 /oauth/authorize 這一條路徑。
function isNekoliveAuthorizeUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === 'streamer.nekolive.net'
      && url.pathname === '/oauth/authorize';
  } catch (_) {
    return false;
  }
}

function isSpoutGuideUrl(rawUrl) {
  return rawUrl === 'https://github.com/Off-World-Live/obs-spout2-plugin/releases/latest'
    || rawUrl === 'https://github.com/Off-World-Live/obs-spout2-plugin/releases/tag/1.13.0';
}

// 歌詞出處連結（lrc.red 的使用條款要求註明並連回）：只放行它的首頁與歌曲頁（/s/ISRC），交給系統瀏覽器開。
function isLrcRedCreditUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:'
      && url.hostname.toLowerCase() === 'lrc.red'
      && !url.username && !url.password && !url.port
      && (url.pathname === '/' || /^\/s\/[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(url.pathname))
      && !url.search && !url.hash;
  } catch (_) {
    return false;
  }
}

// 跟唱視圖（面板頂欄「跟唱視圖」按鈕）走 window.open 開新分頁；殼裡預設 deny 一切
// window.open（見下方 setWindowOpenHandler），不特別放行的話按了會完全沒反應。
// 只收斂到自己 server 的 /prompter 這條路徑，不是任何同源網址都放行。
function isPrompterUrl(rawUrl, port) {
  if (!isTrustedLocalUrl(rawUrl, port)) return false;
  try {
    return new URL(rawUrl).pathname === '/prompter';
  } catch (_) {
    return false;
  }
}

function isAlertEditorUrl(rawUrl, port) {
  if (!isTrustedLocalUrl(rawUrl, port)) return false;
  const url = new URL(rawUrl);
  return url.pathname === '/alert-editor' && !url.username && !url.password;
}

// 跟唱視窗「置頂」偏好：只記在桌面版 userData，下次開跟唱視窗沿用。
const PROMPTER_WINDOW_FILE = 'prompter-window.json';
function readPrompterPin(userDataPath, fsImpl = fs) {
  try {
    const parsed = JSON.parse(fsImpl.readFileSync(path.join(userDataPath, PROMPTER_WINDOW_FILE), 'utf8'));
    return parsed && parsed.alwaysOnTop === true;
  } catch (_) {
    return false;
  }
}
function writePrompterPin(userDataPath, pinned, fsImpl = fs) {
  try {
    fsImpl.mkdirSync(userDataPath, { recursive: true });
    fsImpl.writeFileSync(path.join(userDataPath, PROMPTER_WINDOW_FILE), JSON.stringify({ alwaysOnTop: pinned === true }), 'utf8');
  } catch (_) { /* 存不了就只在這次有效 */ }
}

// 沒帶 identityKey 時用來判斷「已在跑的伺服器是不是 Elitesand Pro」：新版回 app 欄位；
// 舊版（1.0.0 起都回 status／version／timestamp）以「版本號格式＋數字時間戳」辨認，
// 讓上次沒關乾淨的舊版伺服器、npm start 開的伺服器照舊被重用，不會另開一個 port。
// 這只防「別的程式剛好也回 status:ok」，不是防惡意本機程式。
function looksLikeElitesandHealth(payload) {
  if (!payload || payload.status !== 'ok') return false;
  if (payload.app !== undefined) return payload.app === 'elitesand-pro';
  return typeof payload.version === 'string' && /^\d+\.\d+\.\d+/.test(payload.version)
    && Number.isFinite(payload.timestamp);
}

// identityKey：只用在「本殼剛啟動的伺服器」，要求它用這次啟動的金鑰回應挑戰。
// 既有伺服器（npm start、上次沒關乾淨留下的）不會知道新金鑰，必須走上面的身分判斷才能被重用。
function probeHealth(port, { httpImpl = http, timeoutMs = 1000, identityKey = null, retryTimeout = false } = {}) {
  return new Promise((resolve) => {
    let settled = false;
    let request;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve(result);
    };
    const closeProbe = (state) => {
      if (settled) return;
      finish({ state });
      request?.destroy();
    };
    const rejectListener = () => closeProbe('occupied');
    const onTimeout = () => closeProbe(retryTimeout && identityKey !== null ? 'pending' : 'occupied');
    // A socket inactivity timeout alone can be extended forever by a listener
    // trickling bytes. Bound the complete request, including its response body.
    const deadline = setTimeout(onTimeout, timeoutMs);
    deadline.unref?.();
    const challenge = identityKey !== null ? crypto.randomBytes(32).toString('hex') : null;
    try {
      request = httpImpl.get({
        hostname: '127.0.0.1',
        port,
        path: '/api/health',
        timeout: timeoutMs,
        headers: {
          'User-Agent': 'ElitesandProElectronShell/1.0',
          ...(challenge ? { 'X-Elitesand-Health-Challenge': challenge } : {}),
        },
      }, (response) => {
        const chunks = [];
        let bytes = 0;
        response.on('error', rejectListener);
        response.on('aborted', rejectListener);
        response.on('data', (chunk) => {
          if (settled) return;
          bytes += chunk.length;
          if (bytes > 64 * 1024) { rejectListener(); return; }
          chunks.push(Buffer.from(chunk));
        });
        response.on('end', () => {
          if (settled) return;
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (response.statusCode === 200 && (identityKey === null
              ? looksLikeElitesandHealth(payload)
              : payload?.status === 'ok' && verifyShellHealthProof(identityKey, challenge, port, payload.shellProof))) {
              finish({ state: 'healthy', payload });
              return;
            }
          } catch (_) { /* A listener is using this port, but not Elitesand Pro. */ }
          finish({ state: 'occupied' });
        });
      });
      request.once('timeout', onTimeout);
      request.once('error', (error) => {
        finish(error?.code === 'ECONNREFUSED' ? { state: 'free' } : { state: 'occupied' });
      });
    } catch (_) { rejectListener(); }
  });
}

function waitForExit(child, timeoutMs, delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))) {
  if (!child) return Promise.resolve();
  return Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    delay(timeoutMs),
  ]);
}

// Windows 關機／重開／登出時 Electron 不會觸發 before-quit（官方文件註明），自己啟動的伺服器會被
// 直接終止，下次啟動就誤報「上次未正常關閉」。session-end 事件回傳後 Windows 隨時會結束整個行程，
// 所以這裡同步等伺服器寫完乾淨標記（它收到關閉訊息後第一件事就是寫標記）；逾時就由殼代寫，原因標成
// 系統結束工作階段——這不是當機，不該跳當機提示。標記格式與 server/services/session-marker.js 相同。
function settleSessionMarkerSync(markerFile, {
  fsImpl = fs,
  timeoutMs = 2000,
  now = Date.now,
  sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
} = {}) {
  const readClean = () => {
    try { return JSON.parse(fsImpl.readFileSync(markerFile, 'utf8'))?.clean === true; } catch (_) { return false; }
  };
  const deadline = now() + timeoutMs;
  while (!readClean()) {
    if (now() >= deadline) {
      try {
        let previous = {};
        try { previous = JSON.parse(fsImpl.readFileSync(markerFile, 'utf8')) || {}; } catch (_) { /* 沒有標記檔就只寫原因 */ }
        fsImpl.writeFileSync(markerFile, `${JSON.stringify({ ...previous, clean: true, endedAt: now(), reason: 'os-session-end' }, null, 2)}
`, 'utf8');
        return 'shell';
      } catch (_) {
        return 'failed';
      }
    }
    sleepSync(50);
  }
  return 'server';
}

function verifyPackagedResourceIntegrity(resourcesPath, manifest, fsImpl = fs, { allowMissingOptionalTools = false } = {}) {
  const files = manifest?.files;
  if (!files || typeof files !== 'object' || Array.isArray(files) || Object.keys(files).length === 0) {
    throw new Error('Packaged resource integrity manifest is missing or invalid.');
  }

  const root = path.resolve(resourcesPath);
  const rootPrefix = `${root}${path.sep}`;
  const missingOptionalTools = [];
  for (const [relativePath, expectedHash] of Object.entries(files)) {
    if (typeof relativePath !== 'string' || !relativePath.startsWith('tools/') ||
      relativePath.includes('..') || !/^[a-f0-9]{64}$/i.test(String(expectedHash || ''))) {
      throw new Error('Packaged resource integrity manifest contains an unsafe entry.');
    }
    const target = path.resolve(root, ...relativePath.split('/'));
    if (!target.startsWith(rootPrefix)) throw new Error('Packaged resource integrity path escaped resources.');
    let actualHash;
    try {
      actualHash = crypto.createHash('sha256').update(fsImpl.readFileSync(target)).digest('hex');
    } catch (error) {
      if (allowMissingOptionalTools && relativePath === `tools/${packagedYtdlpName()}` && error?.code === 'ENOENT') {
        missingOptionalTools.push(relativePath);
        continue;
      }
      throw new Error(`Required packaged resource is missing: ${relativePath}`);
    }
    if (actualHash !== String(expectedHash).toLowerCase()) {
      throw new Error(`Packaged resource integrity check failed: ${relativePath}`);
    }
  }
  return { missingOptionalTools };
}

/**
 * Installer 內的 resources/tools/yt-dlp.exe 是完整性 manifest 保護的唯讀 seed。
 * `yt-dlp -U` 不可以再直接改它，否則下一次啟動必然因 SHA-256 不符而被擋下。
 *
 * 實際執行／更新改用 userData/tools/yt-dlp/yt-dlp.exe。第一次啟動從已驗證 seed
 * 原子複製；之後只有 binary SHA-256 符合 app-owned trust sidecar 才能續用。官方
 * updater 成功後會刷新受信任 hash；Installer 帶來較新的 seed 時也會升級舊 runtime。
 * userData 若暫時不可寫則安全降級成唯讀 seed，但會把 mutable=false 傳給 server，
 * 讓更新 API 拒絕修改 seed，而不是重新引入完整性衝突。
 */
function readYtdlpVersionSync(command) {
  try {
    return normalizeVersion(execFileSync(command, ['--version'], {
      encoding: 'utf8', timeout: 5000, windowsHide: true, maxBuffer: 64 * 1024,
    }));
  } catch (_) {
    return null;
  }
}

function stripQuarantine(file, execImpl = execFileSync) {
  try {
    execImpl('/usr/bin/xattr', ['-d', 'com.apple.quarantine', file], { stdio: 'ignore', timeout: 5000 });
  } catch (_) { /* 沒有這個屬性時 xattr 會回錯誤，屬正常情況 */ }
}

function prepareMutableYtdlp(resourcesPath, userDataPath, options = fs) {
  const isOptions = options && (options.fsImpl || options.expectedSeedHash || options.versionResolver || options.platform);
  const fsImpl = isOptions ? (options.fsImpl || fs) : options;
  const expectedSeedHash = normalizeHash(isOptions ? options.expectedSeedHash : null);
  const versionResolver = isOptions && typeof options.versionResolver === 'function'
    ? options.versionResolver
    : readYtdlpVersionSync;
  const packagedToolsDir = path.join(path.resolve(resourcesPath), 'tools');
  const binaryPlatform = isOptions && options.platform ? options.platform : process.platform;
  const binaryName = packagedYtdlpName(binaryPlatform);
  const seed = path.join(packagedToolsDir, binaryName);
  const runtimeDir = path.join(path.resolve(userDataPath), 'tools', MUTABLE_YTDLP_DIR_NAME);
  const target = path.join(runtimeDir, binaryName);
  const temporary = `${target}.seed.tmp`;
  const statePath = path.join(runtimeDir, MUTABLE_YTDLP_STATE_NAME);

  const seedHash = hashFileSync(seed, fsImpl);
  if (expectedSeedHash && seedHash !== expectedSeedHash) {
    throw new Error('yt-dlp packaged seed integrity mismatch');
  }
  const manifestSeedVersion = expectedSeedHash ? normalizeVersion(options.packagedSeedVersion) : null;
  let detectedSeedVersion = manifestSeedVersion || undefined;
  function getSeedVersion() {
    if (detectedSeedVersion === undefined) detectedSeedVersion = normalizeVersion(versionResolver(seed));
    return detectedSeedVersion;
  }

  const seedRuntime = (action, reason = null) => {
    const seedVersion = getSeedVersion();
    fsImpl.mkdirSync(runtimeDir, { recursive: true });
    try { fsImpl.unlinkSync(temporary); } catch (_) { /* stale staging is safe to replace */ }
    try {
      const stale = fsImpl.statSync(target);
      if (!stale.isFile() || stale.size === 0) fsImpl.unlinkSync(target);
    } catch (_) { /* absent is expected */ }
    fsImpl.copyFileSync(seed, temporary);
    const copied = fsImpl.statSync(temporary);
    if (!copied.isFile() || copied.size === 0) throw new Error('yt-dlp seed copy is empty');
    fsImpl.renameSync(temporary, target);
    // macOS／Linux：複製後要確定仍可執行（copyFile 一般會保留權限，這裡明確補上）。
    if (path.sep === '/' && typeof fsImpl.chmodSync === 'function') {
      try { fsImpl.chmodSync(target, 0o755); } catch (_) { /* 權限不足時交給後續 --version 驗證失敗 */ }
    }
    // macOS：從網路下載的 DMG 裡的檔案帶 com.apple.quarantine，copyFile 會連同擴充屬性
    // 一起複製，導致 Gatekeeper 擋下這份已驗過 SHA-256 的 yt-dlp。只對這一份副本移除。
    if (binaryPlatform === 'darwin') stripQuarantine(target);
    const runtimeHash = hashFileSync(target, fsImpl);
    if (runtimeHash !== seedHash) throw new Error('yt-dlp seeded runtime hash mismatch');
    writeTrustStateAtomic(statePath, {
      runtimeHash,
      runtimeVersion: seedVersion,
      seedHash,
      seedVersion,
      provenance: 'seed',
    }, fsImpl);
    return {
      command: target,
      directory: runtimeDir,
      mutable: true,
      action,
      ...(reason ? { reason } : {}),
      statePath,
      seed,
      seedHash,
      seedVersion,
    };
  };

  try {
    const existing = fsImpl.statSync(target);
    if (existing.isFile() && existing.size > 0) {
      const trust = readTrustState(statePath, fsImpl);
      const runtimeHash = hashFileSync(target, fsImpl);
      if (trust && runtimeHash === trust.runtimeHash) {
        if (trust.seedHash === seedHash) {
          return {
            command: target, directory: runtimeDir, mutable: true, action: 'kept-runtime-copy',
            statePath, seed, seedHash, seedVersion: manifestSeedVersion || (expectedSeedHash && trust.seedVersion) || getSeedVersion(),
          };
        }
        const seedVersion = getSeedVersion();
        const versionOrder = compareVersions(seedVersion, trust.runtimeVersion);
        if (versionOrder !== null && versionOrder <= 0) {
          // 新 Installer 的 seed 不比已受信任的官方更新新：保留 runtime，但把「目前 seed」
          // 身分寫進 sidecar，下一次啟動便不必再次做跨 seed 決策。
          writeTrustStateAtomic(statePath, {
            ...trust,
            seedHash,
            seedVersion,
          }, fsImpl);
          return {
            command: target, directory: runtimeDir, mutable: true, action: 'kept-newer-runtime-copy',
            statePath, seed, seedHash, seedVersion,
          };
        }
        return seedRuntime('upgraded-runtime-from-seed', versionOrder === null ? 'version-unavailable' : 'newer-installer-seed');
      }
      return seedRuntime('reseeded-untrusted-runtime', trust ? 'runtime-hash-mismatch' : 'missing-or-invalid-trust-state');
    }
  } catch (_) { /* first launch / missing / unusable runtime copy */ }

  try {
    return seedRuntime('seeded-runtime-copy');
  } catch (error) {
    try { fsImpl.unlinkSync(temporary); } catch (_) { /* best effort */ }
    return {
      command: seed,
      directory: packagedToolsDir,
      mutable: false,
      action: 'readonly-seed-fallback',
      reason: error?.message || String(error),
      statePath,
      seed,
      seedHash,
      seedVersion: getSeedVersion(),
    };
  }
}

// 主視窗第一次開啟的大小：依螢幕可用區域開到約 92%，上限 1680×1050、下限 1280×850
// （2026-10-09 使用者回報：1280×850 時右側收件匣與播放列太擠）。螢幕比下限還小時就貼齊可用區域。
function initialMainWindowSize(screen) {
  const area = screen?.getPrimaryDisplay?.()?.workAreaSize;
  if (!area || !area.width || !area.height) return { width: 1280, height: 850 };
  const fit = (avail, min, max) => Math.min(avail, Math.max(min, Math.min(max, Math.round(avail * 0.92))));
  return { width: fit(area.width, 1280, 1680), height: fit(area.height, 850, 1050) };
}

async function checkAiInstallActive(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai-install/active`, {
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    return response.ok && (await response.json()).active === true;
  } catch (error) {
    // 大量解壓可能暫時佔住伺服器。等不到狀態不代表沒有下載。
    return error?.name === 'TimeoutError' ? 'unknown' : false;
  }
}

function createElectronShell({
  app,
  BrowserWindow,
  utilityProcess,
  dialog,
  shell,
  Tray,
  Menu,
  nativeImage,
  clipboard,
  powerSaveBlocker,
  ipcMain = null,
  screen = null,
  desktopCapturer = null,
  globalShortcut = null,
  processObject = process,
  fsImpl = fs,
  probeHealthImpl = probeHealth,
  checkAiInstallActiveImpl = checkAiInstallActive,
  delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  projectRoot = path.resolve(__dirname, '..'),
  shellRoot = path.resolve(__dirname, '..'),
  port = resolveShellPort(processObject.env.ELITESAND_SHELL_PORT),
  // A slow Windows installation can take longer to load the utility and
  // its packaged resources. Successful probes still release startup immediately.
  startTimeoutMs = app?.isPackaged && processObject.platform === 'win32'
    ? PACKAGED_WINDOWS_START_TIMEOUT_MS : START_TIMEOUT_MS,
  healthIntervalMs = HEALTH_INTERVAL_MS,
  shutdownTimeoutMs = SHUTDOWN_TIMEOUT_MS,
  headless = processObject.env.ELITESAND_SHELL_HEADLESS === '1',
  autoQuitAfterReadyMs = Number.parseInt(processObject.env.ELITESAND_SHELL_QUIT_AFTER_READY_MS || '0', 10) || 0,
  userDataPath = processObject.env.ELITESAND_SHELL_USER_DATA_DIR || '',
  packagedResourceIntegrity = null,
  spoutDisplayAutostart = processObject.env.ELITESAND_SPOUT_DISPLAY_AUTOSTART === '1',
  spoutAddonLoader = null,
  // Electron safeStorage（DPAPI／鑰匙圈）：只給殼自己啟動的伺服器用來加密播放模式登入的工作階段。
  safeStorage = null,
} = {}) {
  if (!app || !BrowserWindow || !utilityProcess || !dialog || !shell || !Tray || !Menu || !nativeImage || !clipboard || !powerSaveBlocker) {
    throw new TypeError('createElectronShell requires Electron app, BrowserWindow, utilityProcess, dialog, shell, Tray, Menu, nativeImage, clipboard, and powerSaveBlocker');
  }

  const { SHUTDOWN_MESSAGE } = require(path.join(projectRoot, 'server', 'utils', 'parent-shutdown'));
  const { createStartupUpdateGate, PHASES: UPDATE_PHASES } = require('./startup-update-gate');
  const { createStartupUpdateRequester } = require('./startup-update-requester');
  const { createManualUpdateRequester } = require('./manual-update-requester');
  const { createStartupUpdateDeferStore } = require('./startup-update-defer-store');
  const { optionalUpdateChoice, recordUpdateReminder } = require('./update-reminder');
  const { format: formatUpdateText, getCatalog: getUpdateCatalog, resolveLocale: resolveUpdateLocale } = require('./startup-update-i18n');
  const serverEntry = path.join(projectRoot, 'server', 'index.js');
  // 殼專用的入口：開機前先把保存的登入讀好（Windows 上可能要殼幫忙解密），再載入 index.js。
  // 檔案不在（例如只換了 server/ 的舊版更新檔）就照舊直接 fork index.js。
  const shellServerEntry = path.join(projectRoot, 'server', 'shell-entry.js');
  const preload = path.join(shellRoot, 'electron', 'preload.js');
  // 目前開著的跟唱視窗（只有這些視窗可以要求置頂）
  const prompterWindows = new Set();
  const isSpoutExperiment = processObject.env.ELITESAND_SPOUT_EXPERIMENT === '1';
  const { createSpoutIssueDiagnostics } = require('./spout-issue-diagnostics');
  const { createGlobalHotkeys } = require('./global-hotkeys');
  // 全域快捷鍵：按下時把動作 id 送給面板執行（面板關在系統匣時也照樣收得到）。
  let globalHotkeys = null;
  let mainWindow = null;
  let liveStage = null;
  // Keep the Tray instance in this closure. Electron will garbage-collect an
  // unreferenced tray icon, which would make a hidden window unrecoverable.
  let tray = null;
  let serverProcess = null;
  let serverListeningHint = null;
  let ownsServer = false;
  let isQuitting = false;
  let quitCleanupInFlight = false;
  const { createVocalHost, registerVocalIpc } = require('./vocal-ipc');
  const vocalHost = createVocalHost({
    shellRoot,
    resourcesPath: app.isPackaged ? processObject.resourcesPath || process.resourcesPath : undefined,
    packagedResourceIntegrity,
    platform: processObject.platform,
    channel: app.isPackaged ? 'main' : processObject.env.ELITESAND_VOCAL_CHANNEL || 'main',
  });
  let serverReady = false;
  // Where AI components live for this app start. Resolved (with the
  // asynchronous folder check) once per start and cached: a server
  // crash-restart reuses it instead of running the check again mid-session.
  let activeAiStorage = null;
  let aiStorageResolved = false;
  let serverHealthKey = crypto.randomBytes(32).toString('hex');
  let startupExitCode = null;
  let hasShownTrayBalloon = false;
  let closeDecision = null;
  let quitAuthorized = false;
  let powerSaveBlockerId = null;
  let serverRestartAttempted = false;
  let shouldShowPortableDataMigrationNotice = false;
  let spoutDisplayOutput = null;
  let spoutOutputOptions = null;
  // 文字PV 後景的第二路 Spout（/display?output=spout&layer=back）：只跟著前景一起開關，設定另存一份
  let spoutBackOutput = null;
  let spoutBackOptions = null;
  let spoutBackError = null;
  let startupUpdateGate = null;
  let startupUpdateRequester = null;
  let manualUpdateRequester = null;
  let startupUpdateProgressWindow = null;
  let startupUpdateProgressPoll = null;
  // True from a queued AI storage operation at start until the panel window
  // exists (see the 'window-all-closed' listener).
  let holdOpenForStartupWindows = false;
  let pendingUpdatePlan = null;
  let packagedYtdlpRuntime = null;
  // 預設 port 被非 Elitesand 程式佔用時改用的備援：{ from, to }。會經 env 交給 server，
  // 面板讀 /api/health 顯示一次提示。OBS 端靠 data/obs-sources 啟動頁自行探測，換 port 對它不可見。
  let portFallback = null;
  const spoutIssueDiagnostics = createSpoutIssueDiagnostics();
  // WebGPU 人聲分離引擎（實驗性，§13 musetric 路線）：只在使用者已經開啟設定時才建立，
  // 不是每次啟動都硬開一個吃資源的隱藏視窗（跟 Spout 的 env-var autostart 不同，
  // 這個是讀伺服器持久化的使用者設定，見 syncWebgpuEngineWindow）。
  let webgpuEngineWindow = null;

  function resolveExperimentalSpoutNumber(name, fallback) {
    const value = Number.parseInt(processObject.env[name] || '', 10);
    return Number.isInteger(value) ? value : fallback;
  }

  function getSpoutOutputOptions() {
    if (spoutOutputOptions) return spoutOutputOptions;
    const spoutSettings = require('./spout-settings');
    spoutOutputOptions = spoutSettings.load(app.getPath('userData'), fsImpl);
    return spoutOutputOptions;
  }

  // 面板送來的設定可能帶 back（後景輸出）：前景的 options 只留那四個欄位，後景另外存
  function splitSpoutInput(input) {
    if (!input || typeof input !== 'object') return { front: null, back: null };
    const { back = null, ...front } = input;
    return { front, back };
  }

  function getSpoutBackOptions() {
    if (spoutBackOptions) return spoutBackOptions;
    spoutBackOptions = require('./spout-settings').loadBack(app.getPath('userData'), fsImpl);
    return spoutBackOptions;
  }

  function saveSpoutOutputOptions(input) {
    const spoutSettings = require('./spout-settings');
    const { front, back } = splitSpoutInput(input);
    const options = spoutSettings.normalize(front || {});
    // 後景名稱先驗（不可跟前景同名），兩份都過了才寫檔
    const backOptions = back ? spoutSettings.normalizeBack(back, options.senderName) : null;
    spoutOutputOptions = spoutSettings.save(app.getPath('userData'), options, fsImpl);
    if (backOptions) spoutBackOptions = spoutSettings.saveBack(app.getPath('userData'), backOptions, options.senderName, fsImpl);
    return spoutOutputOptions;
  }

  async function startSpoutDisplayOutput(nextOptions = null, { persist = true } = {}) {
    const spoutSettings = require('./spout-settings');
    const { front: frontInput, back: backInput } = splitSpoutInput(nextOptions);
    const options = spoutSettings.normalize(frontInput || getSpoutOutputOptions());
    // 實驗用的 env 自動啟動（persist:false）不帶後景
    const backOptions = persist
      ? spoutSettings.normalizeBack(backInput || getSpoutBackOptions(), options.senderName)
      : spoutSettings.normalizeBack({ enabled: false });
    const active = spoutDisplayOutput?.getStatus?.();
    const activeOptionsMatch = !!active && JSON.stringify(options) === JSON.stringify({
      senderName: active.senderName, width: active.width, height: active.height, fps: active.fps,
    });
    const activeBack = spoutBackOutput?.getStatus?.();
    const backMatches = backOptions.enabled
      ? !!activeBack && (activeBack.state === 'starting' || activeBack.state === 'running') && activeBack.senderName === backOptions.senderName
      : !spoutBackOutput;
    // A paint event is what changes the output from starting to running. Do
    // not tear down and recreate that one window when the user double-clicks.
    if ((active?.state === 'starting' || active?.state === 'running') && activeOptionsMatch && backMatches) return active;
    if (spoutDisplayOutput || spoutBackOutput) await stopSpoutDisplayOutput();
    if (persist) {
      saveSpoutOutputOptions(options);
      spoutBackOptions = spoutSettings.saveBack(app.getPath('userData'), backOptions, options.senderName, fsImpl);
    }
    const { createSpoutDisplayOutput, loadSpoutAddon } = require('./spout-display-output');
    const addon = spoutAddonLoader
      ? spoutAddonLoader()
      : loadSpoutAddon(projectRoot, processObject.env.ELITESAND_SPOUT_NATIVE_ADDON || '', {
          isPackaged: app.isPackaged,
          resourcesPath: processObject.resourcesPath || process.resourcesPath,
        });
    spoutDisplayOutput = createSpoutDisplayOutput({
      BrowserWindow,
      addon,
      port,
      ...options,
      // 送出端要跟 Electron 算圖用同一張顯示卡，否則開不了它的共享畫面。
      nativeAdapterPreference: nativeAdapterPreference(),
    });
    // 診斷紀錄只在記憶體、只在使用者送出 Spout 回報時附上，所以正式版也要收；
    // 先開始取樣再啟動輸出，啟動失敗的那一刻才會被記到。
    spoutIssueDiagnostics.start(getSpoutOutputStatus);
    await spoutDisplayOutput.start();
    // 後景：前景起來之後才開。後景失敗只記在後景狀態，不拖垮前景輸出。
    spoutBackError = null;
    if (backOptions.enabled) {
      if (!addon.back || typeof addon.back.create !== 'function') {
        spoutBackError = Object.assign(new Error('This Spout native addon cannot send a second (back) output. Update Elitesand Pro.'), { code: 'SPOUT_BACK_UNSUPPORTED' });
      } else {
        try {
          spoutBackOutput = createSpoutDisplayOutput({
            BrowserWindow,
            addon: addon.back,
            port,
            senderName: backOptions.senderName,
            width: options.width,
            height: options.height,
            fps: options.fps,
            nativeAdapterPreference: nativeAdapterPreference(),
            displayPath: '/display?output=spout&layer=back',
          });
          await spoutBackOutput.start();
        } catch (error) {
          spoutBackError = error instanceof Error ? error : new Error(String(error));
          const failed = spoutBackOutput;
          spoutBackOutput = null;
          await failed?.stop?.().catch(() => {});
        }
      }
    }
    return spoutDisplayOutput.getStatus();
  }

  async function stopSpoutDisplayOutput() {
    const output = spoutDisplayOutput;
    const back = spoutBackOutput;
    spoutIssueDiagnostics.stop();
    spoutDisplayOutput = null;
    spoutBackOutput = null;
    spoutBackError = null;
    // 兩路各自停；後景停失敗不影響前景（錯誤照樣往上丟）
    const results = await Promise.allSettled([back ? back.stop() : null, output ? output.stop() : null]);
    const failed = results.find((r) => r.status === 'rejected');
    if (failed) throw failed.reason;
  }

  function getSpoutBackStatus() {
    const output = spoutBackOutput?.getStatus?.();
    return Object.freeze({
      options: getSpoutBackOptions(),
      output: output || (spoutBackError
        ? { state: 'error', lastError: { code: spoutBackError.code || 'SPOUT_BACK_ERROR', message: spoutBackError.message } }
        : { state: 'idle' }),
    });
  }

  function appliedGpu() {
    try { return JSON.parse(processObject.env.ELITESAND_APPLIED_GPU || '{}') || {}; } catch (_) { return {}; }
  }

  function nativeAdapterPreference() {
    return processObject.env.ELITESAND_SPOUT_GPU_PREFERENCE || appliedGpu().native || '';
  }

  let gpuAdapterCache = null;
  function getGpuPreferenceStatus() {
    const gpuPreference = require('./gpu-preference');
    if (!gpuAdapterCache) {
      gpuAdapterCache = gpuPreference.withOrdinals(gpuPreference.listAdapters({
        isPackaged: app.isPackaged,
        projectRoot,
        resourcesPath: processObject.resourcesPath || process.resourcesPath,
        manifest: packagedResourceIntegrity,
        addonPath: processObject.env.ELITESAND_SPOUT_NATIVE_ADDON || '',
      }, fsImpl) || []);
    }
    const saved = gpuPreference.load(app.getPath('userData'), fsImpl);
    const best = gpuPreference.recommended(gpuAdapterCache);
    const savedPick = gpuPreference.choose(gpuAdapterCache, saved);
    return Object.freeze({
      adapters: gpuAdapterCache.map((x) => ({ key: x.key, name: x.name, luid: x.luid, memoryMb: x.dedicatedMemoryMb, recommended: !!best && x.key === best.key })),
      saved: saved.mode === 'system' ? 'system' : (savedPick ? savedPick.key : ''),
      applied: appliedGpu().key || '',
      appliedName: appliedGpu().name || '',
      forcedByEnvironment: !!processObject.env.ELITESAND_SPOUT_GPU_PREFERENCE,
    });
  }

  function getSpoutOutputStatus() {
    return Object.freeze({
      available: true,
      gpu: getGpuPreferenceStatus(),
      options: getSpoutOutputOptions(),
      output: spoutDisplayOutput?.getStatus?.() || { state: 'idle' },
      back: getSpoutBackStatus(),
    });
  }

  // ─── WebGPU 人聲分離引擎（實驗性）───
  // 設定存在 server 端（跟遙測開關同一種持久化方式，不是 localStorage），這裡用一次
  // 本機 HTTP 讀，跟 probeHealth() 是同一套「Electron 主程序打自己 server」的既有手法。
  function fetchWebgpuSeparationEnabled({ httpImpl = http, timeoutMs = 2000 } = {}) {
    return new Promise((resolve) => {
      const request = httpImpl.get({
        hostname: '127.0.0.1',
        port,
        path: '/api/webgpu-separation/settings',
        timeout: timeoutMs,
        headers: { 'User-Agent': 'ElitesandProElectronShell/1.0' },
      }, (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            resolve(!!payload?.enabled);
          } catch (_) { resolve(false); }
        });
      });
      request.once('timeout', () => request.destroy());
      request.once('error', () => resolve(false));
    });
  }

  // 引擎健康狀態（同一套本機 HTTP 手法）。engineRestartRequestedAt 由 server 端的
  // webgpu-separation-jobs.js 在 watchdog 逾時／job 進行中斷線時寫入——server 跟這個
  // 主程序是兩個 process，沒有共用 EventEmitter，只能靠這裡輪詢把訊號接過來。
  function fetchWebgpuEngineHealth({ httpImpl = http, timeoutMs = 2000 } = {}) {
    return new Promise((resolve) => {
      const request = httpImpl.get({
        hostname: '127.0.0.1',
        port,
        path: '/api/webgpu-separation/runtime-status',
        timeout: timeoutMs,
        headers: { 'User-Agent': 'ElitesandProElectronShell/1.0' },
      }, (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            resolve({
              engineConnected: !!payload?.engineConnected,
              engineRestartRequestedAt: Number(payload?.engineRestartRequestedAt) || 0,
              jobActive: !!payload?.jobActive,
            });
          } catch (_) { resolve(null); }
        });
      });
      request.once('timeout', () => request.destroy());
      request.once('error', () => resolve(null));
    });
  }

  let webgpuHealthTimer = null;
  let webgpuLastHandledRestartAt = 0;
  let webgpuOfflineStrikes = 0;
  let webgpuIdleSinceMs = 0;
  const WEBGPU_HEALTH_TICK_MS = 20000;
  const WEBGPU_OFFLINE_STRIKES_BEFORE_RESTART = 3; // ~1 分鐘沒連上才動手，給正常啟動留餘裕
  // 隱藏視窗閒置太久（沒有任何分離工作在跑）就自己關掉——它背後掛著整套 WebGPU 推論
  // runtime，實測待命時就會持續吃掉將近一顆 CPU 核心＋數百 MB RAM，不能讓它陪一整場
  // 直播空燒。真的需要時（面板重新預熱，或 server 端反應式請求）下一次會重新冷啟。
  const WEBGPU_IDLE_TIMEOUT_MS = Number(processObject.env.ELITESAND_WEBGPU_IDLE_TIMEOUT_MS) || 10 * 60 * 1000;

  async function runWebgpuHealthCheck() {
    const output = webgpuEngineWindow;
    if (!output) return;
    const health = await fetchWebgpuEngineHealth();
    // 改關／重新開啟後，舊視窗收到的健康回覆不能重啟新視窗或計入它的狀態。
    if (output !== webgpuEngineWindow || !health) return;
    // 1) server 明確要求重開（watchdog 逾時、job 中斷線）——比上次處理過的新才動手
    if (health.engineRestartRequestedAt > webgpuLastHandledRestartAt) {
      webgpuLastHandledRestartAt = health.engineRestartRequestedAt;
      webgpuOfflineStrikes = 0;
      webgpuIdleSinceMs = Date.now();
      console.warn?.('[WebGPU Engine] server 要求重開引擎視窗，執行 restart()');
      await output.restart().catch((e) => console.error?.('[WebGPU Engine] restart 失敗:', e.message));
      return;
    }
    // 2) 視窗還在、但連續多次都沒連上 server＝崩了或載入卡住，自己重開一次
    if (health.engineConnected) {
      webgpuOfflineStrikes = 0;
    } else if (++webgpuOfflineStrikes >= WEBGPU_OFFLINE_STRIKES_BEFORE_RESTART) {
      webgpuOfflineStrikes = 0;
      webgpuIdleSinceMs = Date.now();
      console.warn?.(`[WebGPU Engine] 連續 ${WEBGPU_OFFLINE_STRIKES_BEFORE_RESTART} 次未連上 server，執行 restart()`);
      await output.restart().catch((e) => console.error?.('[WebGPU Engine] restart 失敗:', e.message));
      return;
    }
    // 3) 閒置逾時：有在跑 job 就把時鐘撥回現在；沒有 job 且超過門檻就關掉整個隱藏視窗。
    if (health.jobActive) {
      webgpuIdleSinceMs = Date.now();
      return;
    }
    if (Date.now() - webgpuIdleSinceMs >= WEBGPU_IDLE_TIMEOUT_MS) {
      console.warn?.(`[WebGPU Engine] 閒置超過 ${Math.round(WEBGPU_IDLE_TIMEOUT_MS / 60000)} 分鐘沒有分離工作，關閉隱藏視窗`);
      await stopWebgpuEngineWindow();
    }
  }

  function startWebgpuEngineHealthLoop() {
    if (webgpuHealthTimer) return;
    webgpuOfflineStrikes = 0;
    webgpuHealthTimer = setInterval(() => { runWebgpuHealthCheck().catch(() => {}); }, WEBGPU_HEALTH_TICK_MS);
    webgpuHealthTimer.unref?.();
  }

  function stopWebgpuEngineHealthLoop() {
    if (webgpuHealthTimer) {
      clearInterval(webgpuHealthTimer);
      webgpuHealthTimer = null;
    }
  }

  // 開啟：確保隱藏視窗活著；關閉：確保它不存在。啟動時呼叫一次，設定頁的開關切換時
  // 透過 IPC 再呼叫一次（見下方 elitesand:webgpu-engine-toggle），不用重啟整個 App。
  let webgpuSyncRevision = 0;
  async function syncWebgpuEngineWindow(knownEnabled = null) {
    const revision = ++webgpuSyncRevision;
    const enabled = knownEnabled === null ? await fetchWebgpuSeparationEnabled() : knownEnabled;
    // A startup settings request must not resurrect an engine after quit or a
    // newer explicit toggle. The panel no longer waits for this optional work.
    if (isQuitting || revision !== webgpuSyncRevision) return false;
    if (enabled) {
      if (!webgpuEngineWindow) {
        const { createWebgpuEngineWindow } = require('./webgpu-engine-window');
        webgpuEngineWindow = createWebgpuEngineWindow({ BrowserWindow, port });
      }
      const output = webgpuEngineWindow;
      await output.start();
      if (isQuitting || revision !== webgpuSyncRevision || output !== webgpuEngineWindow) return false;
      webgpuIdleSinceMs = Date.now();
      startWebgpuEngineHealthLoop();
    } else if (webgpuEngineWindow) {
      stopWebgpuEngineHealthLoop();
      const output = webgpuEngineWindow;
      webgpuEngineWindow = null;
      await output.stop();
    }
    return enabled;
  }

  async function stopWebgpuEngineWindow() {
    webgpuSyncRevision += 1;
    stopWebgpuEngineHealthLoop();
    const output = webgpuEngineWindow;
    webgpuEngineWindow = null;
    if (output) await output.stop();
  }

  async function startExperimentalSpoutDisplayOutput() {
    if (!spoutDisplayAutostart || spoutDisplayOutput) return null;
    return startSpoutDisplayOutput({
      senderName: processObject.env.ELITESAND_SPOUT_SENDER_NAME || 'Elitesand Pro Lyrics Dev',
      width: resolveExperimentalSpoutNumber('ELITESAND_SPOUT_WIDTH', 1920),
      height: resolveExperimentalSpoutNumber('ELITESAND_SPOUT_HEIGHT', 1080),
      fps: resolveExperimentalSpoutNumber('ELITESAND_SPOUT_FPS', 30),
    }, { persist: false });
  }

  function focusWindow() {
    if (!mainWindow) return;
    if (mainWindow.isMinimized?.()) mainWindow.restore();
    mainWindow.show?.();
    mainWindow.focus?.();
  }

  function refreshTrayMenu() {
    if (!tray) return;
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: shellText('顯示面板', 'Mostrar el panel'), click: focusWindow },
      { label: shellText('複製 OBS 歌詞網址', 'Copiar URL de la letra para OBS'), click: () => clipboard.writeText(`http://localhost:${port}/display`) },
      { label: shellText('複製 OBS 歌單網址', 'Copiar URL del repertorio para OBS'), click: () => clipboard.writeText(`http://localhost:${port}/setlist`) },
      { label: shellText('結束', 'Salir'), click: () => app.quit() },
    ]));
  }

  function createTray() {
    if (headless) return null;
    try {
      let icon = nativeImage.createFromPath(path.join(projectRoot, 'public', 'img', 'logo-icon.png'));
      // macOS 選單列圖示以點為單位直接顯示原圖尺寸；不縮的話大圖會撐滿整條選單列。
      if (processObject.platform === 'darwin' && typeof icon?.resize === 'function') {
        icon = icon.resize({ width: 18, height: 18 });
        // 黑色透明底的 logo 當 template image：系統會依淺色／深色選單列自動反白。
        icon.setTemplateImage?.(true);
      }
      tray = new Tray(icon);
      tray.setToolTip?.('Elitesand Pro');
      refreshTrayMenu();
      tray.on('double-click', focusWindow);
      return tray;
    } catch (error) {
      // A tray is occasionally unavailable in constrained desktop sessions.
      // In that case a close must remain a real exit, never a hidden window
      // the user has no way to bring back.
      tray = null;
      console.warn('[Elitesand Pro Electron] System tray unavailable:', error?.message || error);
      return null;
    }
  }

  function moveWindowToTray(window) {
    window.hide();
    if (!hasShownTrayBalloon && processObject.platform === 'win32') {
      hasShownTrayBalloon = true;
      try {
        tray.displayBalloon({
          title: shellText('Elitesand Pro 仍在執行', 'Elitesand Pro sigue en ejecución'),
          content: shellText('程式已收到系統匣；音訊與 OBS 會繼續運作。', 'La aplicación se minimizó en la bandeja del sistema. El audio y OBS siguen funcionando.'),
        });
      } catch (_) { /* Tray balloons are optional shell feedback. */ }
    }
  }

  function quitWithoutInstallPrompt() {
    quitAuthorized = true;
    closeDecision = null;
    app.quit?.();
  }

  function sendCloseRequest(window) {
    if (closeDecision?.window !== window || closeDecision.checking || window.webContents.isLoadingMainFrame?.()) return;
    window.webContents.send('elitesand:close-requested', closeDecision.installing);
  }

  async function requestCloseDecision(window, fromWindow) {
    if (closeDecision) return;
    const request = { window, checking: true, installing: false };
    closeDecision = request;
    const installing = serverReady && await checkAiInstallActiveImpl(port);
    if (isQuitting || closeDecision !== request || window.isDestroyed?.()) return;
    if (!installing && (!fromWindow || !tray)) {
      quitWithoutInstallPrompt();
      return;
    }
    request.checking = false;
    request.installing = installing;
    if (installing) focusWindow();
    sendCloseRequest(window);
  }

  function hideWindowToTray(event, window) {
    if (isQuitting) return;
    if (!ipcMain?.on || typeof window.webContents?.send !== 'function') {
      if (tray) { event.preventDefault(); moveWindowToTray(window); }
      else quitWithoutInstallPrompt();
      return;
    }
    event.preventDefault();
    void requestCloseDecision(window, true);
  }

  function startPowerSaveBlocker() {
    if (powerSaveBlockerId !== null) return;
    try {
      powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    } catch (error) {
      console.warn('[Elitesand Pro Electron] Could not prevent system suspension:', error?.message || error);
    }
  }

  function stopPowerSaveBlocker() {
    if (powerSaveBlockerId === null) return;
    try { powerSaveBlocker.stop(powerSaveBlockerId); } catch (_) { /* Electron is already closing. */ }
    powerSaveBlockerId = null;
  }

  function aiStorageApplies() {
    return app.isPackaged && processObject.platform === 'win32' && !isSpoutExperiment && !headless;
  }

  // The server only ever receives a verified AI directory. Before the
  // once-per-start check has finished (it always has by the first fork) a
  // packaged Windows build falls back to the private profile folder.
  function currentAiStorage(dataDir) {
    if (activeAiStorage) return activeAiStorage;
    if (!app.isPackaged || processObject.platform !== 'win32') return { directory: dataDir, mode: 'app-data' };
    return { directory: dataDir, mode: 'unsafe-configured', issue: 'transient', reason: 'not-checked' };
  }

  async function resolveAiStorageForStart({ force = false } = {}) {
    if (aiStorageResolved && !force) return activeAiStorage;
    const dataDir = getRuntimePaths(app.getPath('userData')).dataDir;
    try {
      activeAiStorage = await resolveAiStorage(dataDir, {
        platform: processObject.platform, isPackaged: app.isPackaged,
        executablePath: app.getPath?.('exe') || processObject.execPath, fsImpl,
      });
    } catch (error) {
      console.error('[AI storage] location check failed:', error?.message || error);
      activeAiStorage = currentAiStorage(dataDir);
    }
    aiStorageResolved = true;
    // Keep the uninstaller's plain-text folder list present and current.
    if (app.isPackaged && processObject.platform === 'win32') require('./ai-storage').syncFolderList(dataDir, { fsImpl });
    return activeAiStorage;
  }

  // Ask the owned server to run the components' own checks on the copy in
  // use (private utility-process channel, no HTTP surface).
  function requestAiComponentVerification(timeoutMs = 10 * 60 * 1000) {
    const child = serverProcess;
    if (!child || typeof child.postMessage !== 'function') return Promise.resolve(null);
    const requestId = crypto.randomBytes(16).toString('hex');
    return new Promise((resolve) => {
      const done = (value) => { clearTimeout(timer); child.off?.('message', onMessage); child.removeListener?.('message', onMessage); resolve(value); };
      const onMessage = (event) => {
        const message = event?.data || event;
        if (message?.type === AI_VERIFY_RESPONSE && message.requestId === requestId) done(message.ok ? message.artefacts || null : null);
      };
      const timer = setTimeout(() => done(null), timeoutMs);
      child.on('message', onMessage);
      try { child.postMessage({ type: AI_VERIFY_REQUEST, requestId }); } catch (_) { done(null); }
    });
  }

  function runtimeEnvironment() {
    const mediaRuntime = resolveMediaRuntime(app.getPath('userData'), {
      isPackaged: app.isPackaged,
      platform: processObject.platform,
      executablePath: app.getPath?.('exe') || processObject.execPath,
      fsImpl,
    });
    const runtimePaths = getRuntimePaths(app.getPath('userData'), mediaRuntime.downloadsDir);
    ensureRuntimePaths(runtimePaths, fsImpl, { includeDownloads: mediaRuntime.mode !== 'configured-missing' });
    if (app.isPackaged) persistPackagedMediaReference(runtimePaths, mediaRuntime, fsImpl);
    const aiStorage = currentAiStorage(runtimePaths.dataDir);
    const packagedTools = app.isPackaged
      ? path.join(processObject.resourcesPath || process.resourcesPath, 'tools')
      : '';
    // Windows 的環境變數鍵通常是 "Path"：必須覆寫「既有的那個鍵」。若另外新增一個
    // "PATH" 鍵，環境區塊裡出現大小寫不同的重複鍵，子程序採用哪個是未定義行為，
    // 前置的 tools 目錄可能整個失效（＝打包版 yt-dlp/ffmpeg 找不到、匯入直接壞）。
    const pathKey = Object.keys(processObject.env).find((key) => key.toUpperCase() === 'PATH') || 'PATH';
    const inheritedPath = processObject.env[pathKey] || '';
    const toolPathPrefix = app.isPackaged
      ? [packagedYtdlpRuntime?.directory, packagedTools].filter(Boolean).join(path.delimiter)
      : '';
    return {
      ...processObject.env,
      ...(toolPathPrefix ? { [pathKey]: `${toolPathPrefix}${path.delimiter}${inheritedPath}` } : {}),
      ...(app.isPackaged && packagedYtdlpRuntime ? {
        ELITESAND_YTDLP_PATH: packagedYtdlpRuntime.command,
        ELITESAND_YTDLP_MUTABLE: packagedYtdlpRuntime.mutable ? '1' : '0',
        ELITESAND_YTDLP_STATE_PATH: packagedYtdlpRuntime.statePath,
        ELITESAND_YTDLP_SEED_PATH: packagedYtdlpRuntime.seed,
        ELITESAND_YTDLP_SEED_HASH: packagedYtdlpRuntime.seedHash,
        // yt-dlp 的 EJS challenge solver 需要真正的 Node runtime。Electron 主程式
        // 關掉 runAsNode fuse，不能拿 Elitesand Pro.exe 冒充 node；Installer 已經
        // 隨附完整、完整性保護的 updater-node.exe，直接把同一份 runtime 路徑交給
        // server，後端會以 --js-runtimes node:<absolute-path> 顯式指定。
        ELITESAND_YTDLP_NODE_PATH: path.join(packagedTools, bundledNodeName(processObject.platform)),
        ...(packagedYtdlpRuntime.seedVersion ? { ELITESAND_YTDLP_SEED_VERSION: packagedYtdlpRuntime.seedVersion } : {}),
      } : {}),
      PORT: String(port),
      ...(portFallback ? { ELITESAND_PORT_FALLBACK_FROM: String(portFallback.from) } : {}),
      OPEN_BROWSER: '0',
      ELITESAND_SHELL: '1',
      [SHELL_HEALTH_KEY_ENV]: serverHealthKey,
      // Production-only remote announcements must never lock the source-tree
      // Electron shell. The packaged installer deliberately receives `0`.
      ELITESAND_SHELL_DEVELOPMENT: app.isPackaged ? '0' : '1',
      ELITESAND_DATA_DIR: runtimePaths.dataDir,
      ELITESAND_AI_DATA_DIR: aiStorage.directory,
      ELITESAND_AI_STORAGE_MODE: aiStorage.mode,
      ELITESAND_DOWNLOADS_DIR: runtimePaths.downloadsDir,
      ELITESAND_LOGS_DIR: runtimePaths.logsDir,
      ELITESAND_MEDIA_STORAGE_MODE: mediaRuntime.mode,
      // Python sidecar（ai/supervisor.py）在打包版不在 app.asar 裡——python.exe 讀不到
      // asar，所以那份腳本跟 yt-dlp 一樣放 resources/tools/ 下。server 是 fork 出去的
      // 子行程，算不出 resourcesPath，這裡直接把目錄交給它。
      ...(packagedTools ? { ELITESAND_AI_SCRIPT_DIR: path.join(packagedTools, 'ai') } : {}),
      // 日文諧音 v2 的 Haqumei 是 installer 隨附的獨立 Python runtime；打包版不可
      // 回退到使用者 PATH 上的 Python，否則不同機器會出現「有 sidecar、沒套件」的假可用。
      // macOS 版沒有隨附這個 Windows Python runtime：不設定，讓 provider 走既有的 fallback（舊版諧音）。
      ...(packagedTools && processObject.platform === 'win32' ? { ELITESAND_G2P_PYTHON: path.join(packagedTools, 'g2p', 'python.exe') } : {}),
    };
  }

  function needsPortableDataMigrationNotice() {
    if (!app.isPackaged) return false;
    const runtimePaths = getRuntimePaths(app.getPath('userData'));
    const marker = path.join(runtimePaths.root, '.portable-data-migration-notice-v1');
    const isEmpty = [runtimePaths.dataDir, runtimePaths.downloadsDir]
      .every((directory) => {
        try {
          return fsImpl.readdirSync(directory).every((entry) => directory === runtimePaths.dataDir && entry === INSTALLER_MUTEX);
        } catch (_) { return true; }
      });
    return isEmpty && !fsImpl.existsSync?.(marker);
  }

  function showPortableDataMigrationNotice() {
    if (!shouldShowPortableDataMigrationNotice) return;
    const runtimePaths = getRuntimePaths(app.getPath('userData'));
    const marker = path.join(runtimePaths.root, '.portable-data-migration-notice-v1');
    try { fsImpl.writeFileSync?.(marker, 'shown\n', 'utf8'); } catch (_) { /* A notice must never block startup. */ }
    dialog.showMessageBoxSync({
      type: 'info',
      title: shellText('Elitesand Pro 資料位置', 'Ubicación de los datos de Elitesand Pro'),
      message: shellText(`這是新的安裝版資料目錄：\n${runtimePaths.root}\n\n若要沿用可攜版資料，請手動把舊版的 data/ 與 downloads/ 複製到這裡。程式不會自動搬移資料。`, `Esta es la nueva carpeta de datos de la versión instalada:\n${runtimePaths.root}\n\nPara conservar los datos de la versión portátil, copia aquí las carpetas data/ y downloads/ anteriores. La aplicación no las moverá automáticamente.`),
      buttons: [shellText('知道了', 'Entendido')],
      defaultId: 0,
      noLink: true,
    });
    shouldShowPortableDataMigrationNotice = false;
  }

  // Native dialogs can appear before the web panel loads. Preview the
  // installer's marker without consuming it; the panel still owns persistence.
  let panelLocale = null;
  let wizardLocale = null;
  function nativeLocale() {
    return panelLocale || wizardLocale || app.getLocale?.() || 'zh-TW';
  }
  function shellText(original, spanish) {
    return resolveUpdateLocale(nativeLocale()) === 'es' ? spanish : original;
  }

  function getNativeUpdateCatalog() {
    return getUpdateCatalog(nativeLocale());
  }

  async function showNativeUpdateDialog(options) {
    // Cold-start decisions have no BrowserWindow yet. Use Electron's native
    // dialog directly, never an HTML preflight window or renderer modal.
    if (typeof dialog.showMessageBox === 'function') return dialog.showMessageBox(options);
    if (typeof dialog.showMessageBoxSync === 'function') return { response: dialog.showMessageBoxSync(options) };
    return { response: options.cancelId ?? options.defaultId ?? 0 };
  }

  // Cold-start updates block for minutes (download + verify + stage a
  // hundreds-of-MB artifact) with no panel yet to show a spinner. Once the
  // user has accepted at the native dialog, put a small always-on-top window
  // on screen and poll the server's own progress state into it, so "I clicked
  // update and nothing happened" becomes a visible progress bar. It is closed
  // in runStartupUpdateGate's finally and again in shutdown().
  function openStartupUpdateProgressWindow(plan) {
    if (startupUpdateProgressWindow || mainWindow) return;
    // The poll below reuses the startup requester (its capability is already
    // bound by the gate's BOOT check); without it there is nothing to read.
    if (!serverProcess || !startupUpdateRequester) return;
    try {
      const text = getNativeUpdateCatalog();
      startupUpdateProgressWindow = new BrowserWindow({
        width: 460,
        height: 232,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        show: false,
        title: text.title,
        backgroundColor: '#12131a',
        webPreferences: {
          preload: path.join(shellRoot, 'electron', 'startup-update-progress-preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          backgroundThrottling: false,
        },
      });
      startupUpdateProgressWindow.removeMenu?.();
      startupUpdateProgressWindow.once('ready-to-show', () => {
        if (startupUpdateProgressWindow && !startupUpdateProgressWindow.isDestroyed()) startupUpdateProgressWindow.show();
      });
      startupUpdateProgressWindow.on('closed', () => { startupUpdateProgressWindow = null; });
      const search = new URLSearchParams({
        locale: resolveUpdateLocale(nativeLocale()),
        version: String(plan?.targetVersion || ''),
      }).toString();
      // Served by the local server the shell already started, not loadFile: a
      // file:// page renders blank under the packaged app's hardened fuses
      // (grantFileProtocolExtraPrivileges:false). Same http://127.0.0.1
      // pattern the main panel and WebGPU worker windows use.
      startupUpdateProgressWindow.loadURL(`http://127.0.0.1:${port}/startup-update-progress.html?${search}`);
      startupUpdateProgressPoll = setInterval(() => {
        startupUpdateRequester?.request({ action: 'progress', phase: 'OPTIONAL_PROMPT' })
          .then((res) => {
            if (res?.ok && startupUpdateProgressWindow && !startupUpdateProgressWindow.isDestroyed()) {
              startupUpdateProgressWindow.webContents.send('startup-update:progress', res.progress);
            }
          })
          .catch(() => { /* best-effort; the window just keeps its last state */ });
      }, 1000);
    } catch (error) {
      console.error?.('[StartupUpdate] progress window failed to open (non-fatal):', error?.message || error);
      closeStartupUpdateProgressWindow();
    }
  }

  function closeStartupUpdateProgressWindow() {
    if (startupUpdateProgressPoll) {
      clearInterval(startupUpdateProgressPoll);
      startupUpdateProgressPoll = null;
    }
    if (startupUpdateProgressWindow && !startupUpdateProgressWindow.isDestroyed()) {
      startupUpdateProgressWindow.destroy();
    }
    startupUpdateProgressWindow = null;
  }

  // Summary of an update the gate has already found and the user has not yet
  // applied. The running panel reads it via IPC so it can show "an update is
  // available" (and a sidebar dot) without a redundant second check. Cleared
  // only when a later check comes back "up to date"; an accept exits the app.
  function rememberPendingUpdate(plan) {
    pendingUpdatePlan = plan && plan.targetVersion
      ? {
        targetVersion: String(plan.targetVersion),
        urgency: plan.urgency === 'required' ? 'required' : 'optional',
        delivery: plan.delivery === 'installer' ? 'installer' : 'incremental',
      }
      : pendingUpdatePlan;
  }

  async function promptOptionalUpdate(plan) {
    rememberPendingUpdate(plan);
    const text = getNativeUpdateCatalog();
    const result = await showNativeUpdateDialog({
      type: 'info',
      title: text.title,
      message: formatUpdateText(text.optionalMessage, { version: plan.targetVersion }),
      detail: text.optionalDetail,
      buttons: [text.updateNow, text.defer, text.remindThreeDays],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (result?.response === 0) {
      openStartupUpdateProgressWindow(plan);
      return 'accept';
    }
    return optionalUpdateChoice(result?.response);
  }

  async function promptRequiredUpdate(plan, { openFailed = false } = {}) {
    rememberPendingUpdate(plan);
    const text = getNativeUpdateCatalog();
    const isInstaller = plan.delivery === 'installer';
    const result = await showNativeUpdateDialog({
      type: 'warning',
      title: text.title,
      message: text.requiredMessage,
      detail: openFailed ? `${text.requiredDetail}\n\n${text.requiredInstallerOpenFailed}` : text.requiredDetail,
      buttons: [isInstaller ? text.openInstaller : text.updateNow, text.exit],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (result?.response === 0) {
      // An installer-delivery required update only opens a browser page, so
      // there is nothing to show progress for; an incremental one downloads
      // and stages exactly like the optional path.
      if (!isInstaller) openStartupUpdateProgressWindow(plan);
      return 'open';
    }
    return 'exit';
  }

  async function offerOfficialFullInstaller({ required = false } = {}) {
    closeStartupUpdateProgressWindow();
    const text = getNativeUpdateCatalog();
    const url = `https://github.com/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPOSITORY}/releases/latest`;
    const result = await showNativeUpdateDialog({
      type: 'info', title: text.title, message: text.fullInstallerRequired, detail: url,
      buttons: [text.openInstaller, required ? text.exit : text.cancel], defaultId: 0, cancelId: 1, noLink: true,
    });
    if (result?.response === 0 && !(await liveSafetyControl.status()).locked) await shell.openExternal(url);
  }

  async function runStartupUpdateGate() {
    // 增量更新／安裝檔交接都是 Windows 專用（替換 .exe、cmd.exe 重啟）。macOS 版
    // 不跑啟動更新流程，新版由面板的「檢查更新」導向 Release 頁手動下載。
    const supportedPlatform = processObject.platform === 'win32';
    const eligible = app.isPackaged && ownsServer && !isSpoutExperiment && supportedPlatform;
    if (!eligible) {
      startupUpdateGate = createStartupUpdateGate({ request: async () => ({ ok: false }) });
      if (!supportedPlatform && app.isPackaged && ownsServer) return startupUpdateGate.lock('unsupported-platform');
      return startupUpdateGate.lock(ownsServer ? 'non-production-shell' : 'reused-server');
    }
    startupUpdateRequester = createStartupUpdateRequester({ child: serverProcess });
    let allowedUpdateRevision = null;
    startupUpdateGate = createStartupUpdateGate({
      request: async (message) => {
        if (message.action === 'accept-incremental' || message.action === 'open-required-installer') {
          const status = await liveSafetyControl.status();
          if (status.locked || status.revision !== allowedUpdateRevision) {
            return { ok: false, code: 'LIVE_SAFETY_LOCKED' };
          }
        }
        return startupUpdateRequester.request(message);
      },
      allowApply: async (plan) => {
        rememberPendingUpdate(plan);
        const status = await liveSafetyControl.confirmOffline();
        if (!status.locked) allowedUpdateRevision = status.revision;
        return !status.locked;
      },
      promptOptional: promptOptionalUpdate,
      promptRequired: promptRequiredUpdate,
      onRequiredSafetyHold: async (plan) => {
        closeStartupUpdateProgressWindow();
        const text = getNativeUpdateCatalog();
        await showNativeUpdateDialog({
          type: 'warning',
          title: text.title,
          message: formatUpdateText(text.requiredSafetyHold, { version: plan.targetVersion }),
          detail: text.requiredSafetyHoldDetail,
          buttons: [text.exit],
          noLink: true,
        });
      },
      onFullInstallerRequired: offerOfficialFullInstaller,
      onRequiredFailure: async () => {
        closeStartupUpdateProgressWindow();
        const text = getNativeUpdateCatalog();
        const url = `https://github.com/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPOSITORY}/releases/latest`;
        const result = await showNativeUpdateDialog({ type: 'error', title: text.title,
          message: text.requiredDownloadFailed, detail: url,
          buttons: [text.openInstaller, text.exit], defaultId: 0, cancelId: 1, noLink: true });
        if (result?.response === 0 && !(await liveSafetyControl.status()).locked) await shell.openExternal(url);
      },
      deferStore: createStartupUpdateDeferStore(app.getPath('userData'), { fsImpl }),
    });
    try {
      return await startupUpdateGate.run({ eligible: true });
    } finally {
      // Accept → the gate returns EXIT_FOR_UPDATER and the caller exits the
      // process immediately after; defer/failure → nothing more to show.
      // Either way the progress window's job is done.
      closeStartupUpdateProgressWindow();
    }
  }

  const { createLiveSafetyControl, inspectInstallerMutex, requestLiveSafety } = require('./live-safety-control');
  const liveSafetyControl = createLiveSafetyControl({
    getChild: () => ownsServer ? serverProcess : null,
    showDialog: showNativeUpdateDialog,
    getLocale: nativeLocale,
  });

  async function createWindow() {
    const window = new BrowserWindow({
      ...initialMainWindowSize(screen),
      center: true,
      minWidth: 960,
      minHeight: 650,
      show: false,
      backgroundColor: '#20222a',
      title: 'Elitesand Pro',
      icon: path.join(shellRoot, 'assets', 'elitesand-pro.ico'),
      // The panel owns the entire title strip, including controls, so the
      // chrome stays visually consistent across Windows versions.
      frame: false,
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    mainWindow = window;
    window.removeMenu?.();
    const isLiveSafetyPanel = (event) => event.sender === window.webContents
      && event.senderFrame === window.webContents.mainFrame
      && isTrustedLocalUrl(event.senderFrame?.url, port)
      && ['/', '/panel', '/index.html'].includes(new URL(event.senderFrame.url).pathname);
    if (ipcMain?.handle) {
      liveStage = require('./live-stage').registerLiveStage({
        app, window, ipcMain, platform: processObject.platform, logsDir: getRuntimePaths(app.getPath('userData')).logsDir,
        trusted: event => !isQuitting && window === mainWindow && isLiveSafetyPanel(event),
      });
      registerVocalIpc({
        ipcMain, window, port, host: vocalHost,
        canAccess: () => !isQuitting && mainWindow === window,
      });
      // 預覽底圖「擷取視窗」：只給主面板用（見 window-capture.js）
      const isPanelFrame = (frame) => !!frame && frame === window.webContents.mainFrame && isTrustedLocalUrl(frame.url, port);
      require('./window-capture').registerWindowCapture({
        ipcMain,
        desktopCapturer,
        session: window.webContents.session,
        isPanelEvent: (event) => event?.sender === window.webContents && isPanelFrame(event.senderFrame),
        isPanelFrame,
      });
      ipcMain.handle('elitesand:confirm-renderer-recovery', async (event) => {
        if (!ownsServer || !isLiveSafetyPanel(event)) return false;
        return (await requestLiveSafety(serverProcess, 'renderer-release')).released === true;
      });
      // AI storage card: fixed actions only, caller-checked in ai-storage-ipc.js.
      const aiStorageIpc = createAiStorageIpc({
        getContext: () => {
          if (!activeAiStorage) return null;
          const exe = app.getPath?.('exe') || processObject.execPath;
          return {
            dataDir: getRuntimePaths(app.getPath('userData')).dataDir,
            active: activeAiStorage,
            installRoot: path.dirname(exe),
            executablePath: exe,
            locale: nativeLocale(),
            caller: { window, port, ownsServer, isPackaged: app.isPackaged, platform: processObject.platform, isSpoutExperiment, headless },
          };
        },
        dialog, shell,
        getWindow: () => window,
        // Same restart as after a media migration: before-quit shuts the
        // server down gracefully, so the next start sees a clean shutdown.
        relaunch: () => { app.relaunch?.(); quitWithoutInstallPrompt(); },
        requestVerification: () => requestAiComponentVerification(),
        // Diagnostic trail for slow card actions (action, duration, result
        // code only): runs in the main process, outside the server's logger.
        debugLog: (line) => {
          try {
            const file = path.join(app.getPath('userData'), 'logs', 'ai-storage-debug.log');
            fsImpl.mkdirSync(path.dirname(file), { recursive: true });
            fsImpl.appendFileSync(file, `[${new Date().toISOString()}] ${line}\n`, 'utf8');
          } catch (_) { /* best-effort diagnostic only */ }
        },
      });
      ipcMain.handle('elitesand:ai-storage', (event, action, options) => aiStorageIpc.handle(event, action, options));
      ipcMain.handle('elitesand:christmas-cards', require('./christmas-card-ipc').createChristmasCardIpc({
        window, dialog, shell, dataDir: getRuntimePaths(app.getPath('userData')).dataDir,
      }));
      ipcMain.handle('elitesand:choose-media-location', async (event) => {
        if (event?.sender !== window.webContents || typeof dialog.showOpenDialog !== 'function') return null;
        const result = await dialog.showOpenDialog(window, {
          title: shellText('Choose a new media storage location', 'Elige una nueva ubicación para los archivos multimedia'),
          properties: ['openDirectory', 'createDirectory'],
        });
        return result?.canceled || !result?.filePaths?.[0] ? null : result.filePaths[0];
      });
      ipcMain.handle('elitesand:restart-after-media-migration', (event) => {
        if (event?.sender !== window.webContents) return false;
        app.relaunch?.();
        // Do not use app.exit(): it bypasses before-quit, leaving the owned
        // Node server without its graceful shutdown and clean-session marker.
        quitWithoutInstallPrompt();
        return true;
      });
      ipcMain.handle('elitesand:restart-for-update-check', async (event) => {
        if (event?.sender !== window.webContents) return false;
        const allowed = await liveSafetyControl.confirmOffline();
        if (allowed.locked) return false;
        const text = getNativeUpdateCatalog();
        const result = await showNativeUpdateDialog({
          type: 'question',
          title: text.title,
          message: text.restartMessage,
          detail: text.restartDetail,
          buttons: [text.restart, text.cancel],
          defaultId: 1,
          cancelId: 1,
          noLink: true,
        });
        if (result?.response !== 0) return false;
        const current = await liveSafetyControl.status();
        if (current.locked || current.revision !== allowed.revision) return false;
        app.relaunch?.();
        // Let before-quit own the server shutdown. A renderer can only ask for
        // this after the native confirmation above; it cannot start a check.
        quitWithoutInstallPrompt();
        return true;
      });
      ipcMain.handle('elitesand:open-github-release-page', async (event, url) => {
        if (event?.sender !== window.webContents) return false;
        if (!isTrustedGithubReleaseUrl(url) || (await liveSafetyControl.confirmOffline()).locked) return false;
        shell.openExternal(url);
        return true;
      });
      function logManualUpdateDebug(message) {
        // Temporary diagnostic trail: this IPC runs entirely in the main
        // process, so a thrown error never reaches the server's own logger
        // or a console the packaged GUI subsystem process actually shows.
        try {
          const file = path.join(app.getPath('userData'), 'logs', 'manual-update-debug.log');
          fsImpl.mkdirSync(path.dirname(file), { recursive: true });
          fsImpl.appendFileSync(file, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
        } catch (_) { /* best-effort diagnostic only */ }
      }
      ipcMain.handle('elitesand:pending-update', (event) => {
        if (event?.sender !== window.webContents) return null;
        return pendingUpdatePlan;
      });
      ipcMain.handle('elitesand:cloudflare-update-check', async (event) => {
        if (event?.sender !== window.webContents) return { status: 'unavailable' };
        const eligible = app.isPackaged && ownsServer && !isSpoutExperiment;
        if (!eligible) { logManualUpdateDebug(`not eligible: isPackaged=${app.isPackaged} ownsServer=${ownsServer} isSpoutExperiment=${isSpoutExperiment}`); return { status: 'unavailable' }; }
        try {
          if (!manualUpdateRequester) manualUpdateRequester = createManualUpdateRequester({ child: serverProcess });
          const checked = await manualUpdateRequester.request({ action: 'check' });
          logManualUpdateDebug(`check response: ${JSON.stringify(checked)}`);
          if (!checked?.ok) return { status: 'failed' };
          if (checked.kind === 'unavailable') return { status: 'unavailable' };
          if (checked.kind !== 'plan' || !checked.plan) {
            // A real "no update" answer clears any pending marker from an
            // earlier cold-start check so the panel dot goes away.
            pendingUpdatePlan = null;
            return { status: 'up-to-date' };
          }
          const plan = checked.plan;
          rememberPendingUpdate(plan);
          const allowed = await liveSafetyControl.confirmOffline();
          if (allowed.locked) {
            return { status: 'live-safety-held', targetVersion: plan.targetVersion };
          }
          const choice = plan.urgency === 'required'
            ? (await promptRequiredUpdate(plan)) === 'open' ? 'accept' : 'defer'
            : await promptOptionalUpdate(plan);
          if (choice !== 'accept') {
            if (plan.urgency === 'optional') {
              recordUpdateReminder({
                choice, targetVersion: plan.targetVersion,
                deferStore: createStartupUpdateDeferStore(app.getPath('userData'), { fsImpl }),
              });
            }
            return { status: 'declined', targetVersion: plan.targetVersion };
          }
          const current = await liveSafetyControl.status();
          if (current.locked || current.revision !== allowed.revision) {
            return { status: 'live-safety-held', targetVersion: plan.targetVersion };
          }
          // Accepting can take minutes (download + verify + stage a real,
          // hundreds-of-MB artifact) before it replies at all. Poll the
          // server's own progress state and push it to the panel so the user
          // sees *something* moving instead of a dead "checking" spinner for
          // the whole duration.
          const progressTimer = setInterval(() => {
            manualUpdateRequester?.request({ action: 'progress' })
              .then((progress) => {
                logManualUpdateDebug(`progress poll: ${JSON.stringify(progress)}`);
                if (progress?.ok && event.sender && !event.sender.isDestroyed()) {
                  event.sender.send('elitesand:cloudflare-update-progress', progress.progress);
                }
              })
              .catch((error) => logManualUpdateDebug(`progress poll error: ${error?.message || error}`));
          }, 1000);
          let accepted;
          try {
            accepted = await manualUpdateRequester.request({ action: 'accept', planId: plan.planId });
          } finally {
            clearInterval(progressTimer);
          }
          logManualUpdateDebug(`accept response: ${JSON.stringify(accepted)}`);
          if (accepted?.code === 'LIVE_SAFETY_LOCKED') {
            return { status: 'live-safety-held', targetVersion: plan.targetVersion };
          }
          if (accepted?.code === 'FULL_INSTALLER_REQUIRED') {
            await offerOfficialFullInstaller();
            return { status: 'declined', targetVersion: plan.targetVersion };
          }
          if (!accepted?.ok) {
            // The interval above may not have gotten one more tick in before
            // this settled; ask once more so the real getProgress().error is
            // always captured, not just whichever poll happened to land.
            try {
              const finalProgress = await manualUpdateRequester.request({ action: 'progress' });
              logManualUpdateDebug(`final progress after failure: ${JSON.stringify(finalProgress)}`);
            } catch (error) {
              logManualUpdateDebug(`final progress request failed: ${error?.message || error}`);
            }
            return { status: 'accept-failed', targetVersion: plan.targetVersion };
          }
          const beforeQuit = await liveSafetyControl.status();
          if (beforeQuit.locked || beforeQuit.revision !== allowed.revision) {
            return { status: 'live-safety-held', targetVersion: plan.targetVersion };
          }
          if (plan.delivery === 'installer') {
            if (!isRequiredInstallerHandoffPlan(plan)) return { status: 'accept-failed', targetVersion: plan.targetVersion };
            await shell.openExternal(plan.installer.url);
          }
          // The updater runtime is already spawned and detached, waiting only
          // for this Electron host (and its owned server child) to fully
          // exit before it swaps the payload and restarts the app itself.
          // Never app.relaunch() here — that would race a second old-version
          // launch against the updater's own post-swap restart.
          quitWithoutInstallPrompt();
          return { status: 'restarting', targetVersion: plan.targetVersion };
        } catch (error) {
          logManualUpdateDebug(`exception: ${error?.stack || error}`);
          return { status: 'failed' };
        }
      });
      ipcMain.handle('elitesand:spout-status', (event) => {
        if (event?.sender !== window.webContents) return null;
        return getSpoutOutputStatus();
      });
      ipcMain.handle('elitesand:spout-issue-diagnostics', (event) => {
        if (event?.sender !== window.webContents) return null;
        return spoutIssueDiagnostics.getSnapshot();
      });
      ipcMain.handle('elitesand:spout-save-settings', (event, options) => {
        if (event?.sender !== window.webContents) return null;
        const saved = saveSpoutOutputOptions(options);
        return { ...getSpoutOutputStatus(), options: saved };
      });
      ipcMain.handle('elitesand:spout-save-gpu', (event, preference) => {
        if (event?.sender !== window.webContents) return null;
        const gpuPreference = require('./gpu-preference');
        const picked = getGpuPreferenceStatus().adapters.find((x) => x.key === preference);
        const adapter = picked && gpuAdapterCache.find((x) => x.key === picked.key);
        gpuPreference.save(app.getPath('userData'), preference === 'system' ? { mode: 'system' }
          : adapter ? { mode: 'adapter', adapter: { vendorId: adapter.vendorId, deviceId: adapter.deviceId, subSysId: adapter.subSysId, ordinal: adapter.ordinal, name: adapter.name } }
            : { mode: 'auto' }, fsImpl);
        return getSpoutOutputStatus();
      });
      ipcMain.handle('elitesand:spout-start', async (event, options) => {
        if (event?.sender !== window.webContents) return null;
        await startSpoutDisplayOutput(options);
        return getSpoutOutputStatus();
      });
      ipcMain.handle('elitesand:spout-stop', async (event) => {
        if (event?.sender !== window.webContents) return null;
        await stopSpoutDisplayOutput();
        return getSpoutOutputStatus();
      });
      // 設定頁的開關切換呼叫這個，讓隱藏視窗立刻反映新狀態，不用重啟整個 App。
      // 設定本身的持久化（server 端 JSON）由呼叫端另外打 /api/webgpu-separation/settings，
      // 這裡只負責「視窗要不要活著」這件事，跟 §13 架構決策一致：electron/ 完全不碰
      // server/ 的業務邏輯，只做「開一個隱藏視窗指到某個 URL」。
      // 跟唱視窗置頂：只認主程序自己開出來的跟唱視窗，其他頁面（含主視窗）呼叫一律不理。
      const prompterWindowOf = (event) => [...prompterWindows].find((child) => !child.isDestroyed?.() && child.webContents === event?.sender) || null;
      ipcMain.handle('elitesand:prompter-pin-get', (event) => {
        const child = prompterWindowOf(event);
        if (!child) return null;
        return { pinned: !!child.isAlwaysOnTop?.() };
      });
      ipcMain.handle('elitesand:prompter-pin-set', (event, pinned) => {
        const child = prompterWindowOf(event);
        if (!child) return null;
        child.setAlwaysOnTop?.(pinned === true, 'floating');
        writePrompterPin(app.getPath('userData'), pinned === true, fsImpl);
        return { pinned: !!child.isAlwaysOnTop?.() };
      });
      ipcMain.handle('elitesand:hotkeys-get', (event) => {
        if (event?.sender !== window.webContents) return null;
        return globalHotkeys ? globalHotkeys.get() : { config: null, results: {}, available: false };
      });
      ipcMain.handle('elitesand:hotkeys-set', (event, payload) => {
        if (event?.sender !== window.webContents || !globalHotkeys) return null;
        return globalHotkeys.set(payload);
      });
      ipcMain.handle('elitesand:webgpu-engine-toggle', async (event, enabled) => {
        if (event?.sender !== window.webContents) return null;
        return syncWebgpuEngineWindow(!!enabled);
      });
    }
    if (ipcMain?.on) {
      // Follow the panel's saved choice once it is ready. No second preference store.
      const onPanelLocale = (event, value) => {
        if (isQuitting || window !== mainWindow || !event?.senderFrame || !isLiveSafetyPanel(event)) return;
        if (!VALID_LOCALES.has(value) || value === panelLocale) return;
        panelLocale = value;
        refreshTrayMenu();
      };
      ipcMain.on('elitesand:panel-locale', onPanelLocale);
      window.once('closed', () => ipcMain.removeListener?.('elitesand:panel-locale', onPanelLocale));
      // OBS 啟動頁拖放（🔬 原型）：renderer 在 dragstart 裡 preventDefault 後叫這條，
      // 主程序用 startDrag 把 data/obs-sources 的實體 HTML 檔拖出去，丟進 OBS 就是一個
      // 「本機檔案」瀏覽器來源。kind 只認兩個固定值，檔名由主程序決定，renderer 不能指定路徑。
      ipcMain.on('elitesand:obs-launcher-drag', (event, kind, locale) => {
        if (event?.sender !== window.webContents) return;
        const file = kind === 'setlist' ? 'Elitesand-Pro-Setlist.html' : kind === 'lyrics' ? 'Elitesand-Pro-Lyrics.html'
          : kind === 'lyrics-back' && Object.prototype.hasOwnProperty.call(OBS_BACK_LAUNCHER_FILES, locale) ? OBS_BACK_LAUNCHER_FILES[locale] : null;
        if (!file) return;
        const target = path.join(getRuntimePaths(app.getPath('userData')).dataDir, 'obs-sources', file);
        const reportDragFailure = (code) => {
          console.warn('[Elitesand Pro Electron] OBS launcher drag failed:', code);
          try {
            if (!event.sender.isDestroyed?.()) event.sender.send?.('elitesand:obs-launcher-drag-failed', code);
          } catch (_) { /* 面板已關閉，錯誤只留在 log。 */ }
        };
        try {
          if (!fsImpl.existsSync(target)) {
            reportDragFailure('OBS_LAUNCHER_FILE_UNAVAILABLE');
            return;
          }
          event.sender.startDrag({ file: target, icon: nativeImage.createFromPath(path.join(projectRoot, 'public', 'img', 'logo-icon.png')) });
        } catch (_) {
          reportDragFailure('OBS_LAUNCHER_DRAG_FAILED');
        }
      });
      ipcMain.on('elitesand:close-decision', (event, action) => {
        if (event?.sender !== window.webContents || closeDecision?.window !== window || closeDecision.checking) return;
        const { installing } = closeDecision;
        if (!['cancel', 'quit', 'tray'].includes(action) || (installing && action === 'tray')) return;
        closeDecision = null;
        if (action === 'cancel') return;
        if (action === 'quit') {
          if (installing) quitWithoutInstallPrompt();
          else app.quit(); // 再確認等待選擇期間有沒有開始新的安裝。
        } else if (action === 'tray' && tray) {
          moveWindowToTray(window);
        }
      });
      ipcMain.on('elitesand:window-control', (event, action) => {
        if (event?.sender !== window.webContents) return;
        if (action === 'minimize') {
          window.minimize?.();
          return;
        }
        if (action === 'toggle-maximize') {
          if (window.isMaximized?.()) window.unmaximize?.();
          else window.maximize?.();
          return;
        }
        if (action === 'close') window.close?.();
      });
    }
    window.once('ready-to-show', () => {
      if (!headless) window.show();
    });
    window.on('close', (event) => hideWindowToTray(event, window));
    // Windows 關機／重開／登出（見 handleSessionEnd）。系統匣隱藏中的視窗一樣收得到。
    window.on('query-session-end', () => handleSessionEnd(false));
    window.on('session-end', () => handleSessionEnd(true));
    window.on('maximize', () => window.webContents.send?.('elitesand:window-maximized', true));
    window.on('unmaximize', () => window.webContents.send?.('elitesand:window-maximized', false));
    window.webContents.on('did-stop-loading', () => sendCloseRequest(window));
    window.on('closed', () => {
      if (closeDecision?.window === window) closeDecision = null;
      if (mainWindow === window) mainWindow = null;
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (isOfficialLink(url) || isProjectReleaseUrl(url) || isLrcRedCreditUrl(url) || isSpoutGuideUrl(url)) {
        void liveSafetyControl.confirmOffline().then((status) => {
          if (!status.locked) return shell.openExternal(url);
        }).catch(() => {});
        return { action: 'deny' };
      }
      if (isTwitchVerificationUrl(url) || isNekoliveAuthorizeUrl(url)) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
      // 跟唱視圖用一般原生視窗（有系統標題列與關閉鈕），不像主視窗走自家 frame:false
      // 那套自訂標題列——這個子視窗沒有配對的 IPC 控制鈕，用 frame:false 反而會開出一個
      // 關不掉的視窗（使用者實測回報：Electron 打不開、看預覽窗找不到退出按鈕，根因就是這裡）。
      if (isAlertEditorUrl(url, port)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            show: !headless, width: 1520, height: 940, minWidth: 940, minHeight: 600,
            title: 'Elitesand Pro', frame: true, maximizable: true, fullscreenable: true, resizable: true,
            backgroundColor: '#191817', icon: path.join(shellRoot, 'assets', 'elitesand-pro.ico'),
            webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: true },
          },
        };
      }
      if (isPrompterUrl(url, port)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 1000,
            height: 700,
            minWidth: 640,
            minHeight: 480,
            backgroundColor: '#121317',
            title: shellText('Elitesand Pro 跟唱視圖', 'Elitesand Pro · Teleprónter'),
            icon: path.join(shellRoot, 'assets', 'elitesand-pro.ico'),
            frame: true,
            // 跟唱視窗專用的極小 preload：只開放「置頂」，主視窗那份 ElitesandShell 不給它
            webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(shellRoot, 'electron', 'prompter-preload.js') },
          },
        };
      }
      return { action: 'deny' };
    });
    window.webContents.on('will-navigate', (event, url) => {
      if (!isTrustedLocalUrl(url, port)) event.preventDefault();
    });
    // 跟唱視圖子視窗建立後，一樣把「拒絕未知彈窗／只信任本機網址」的防護補上，
    // 不能因為它是子視窗就少一層——防禦深度跟主視窗一致。
    window.webContents.on('did-create-window', (childWindow, details) => {
      childWindow.removeMenu?.();
      if (isPrompterUrl(details?.url, port)) {
        prompterWindows.add(childWindow);
        if (readPrompterPin(app.getPath('userData'), fsImpl)) childWindow.setAlwaysOnTop?.(true, 'floating');
        childWindow.on?.('closed', () => prompterWindows.delete(childWindow));
      }
      childWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      childWindow.webContents.on('will-navigate', (event, url) => {
        if (isAlertEditorUrl(details?.url, port) ? !isAlertEditorUrl(url, port) : !isTrustedLocalUrl(url, port)) event.preventDefault();
      });
    });
    const installerLocale = consumeInstallerLocale(app.getPath('userData'));
    const panelUrl = `http://127.0.0.1:${port}/panel?electronShell=1`;
    const firstPanelUrl = installerLocale ? `${panelUrl}&installerLocale=${installerLocale}` : panelUrl;
    await window.loadURL(firstPanelUrl);
    if (ownsServer && !isSpoutExperiment) {
      const { createPanelRendererRecovery } = require('./panel-renderer-recovery');
      const recovery = createPanelRendererRecovery({
        canRun: () => !isQuitting && mainWindow === window && !window.isDestroyed?.(),
        pauseServer: async () => (await requestLiveSafety(serverProcess, 'renderer-lost')).paused === true,
        reloadPanel: () => window.loadURL(panelUrl),
        reportFailure: () => {
          if (headless) return;
          const text = getUpdateCatalog(installerLocale || app.getLocale?.());
          dialog.showErrorBox(text.panelRecoveryTitle, text.panelRecoveryDetail);
        },
      });
      window.webContents.on('render-process-gone', (_event, details) => void recovery.gone(details?.reason));
      window.once('closed', recovery.stop);
    }
    return window;
  }

  async function waitForHealthyServer() {
    const deadline = performance.now() + startTimeoutMs;
    let lastState = 'free';
    let listening = serverListeningHint;
    while (performance.now() < deadline) {
      if (startupExitCode !== null) throw new Error(`Elitesand Pro server exited during startup (code ${startupExitCode})`);
      // A busy utility can accept TCP before its event loop can answer the
      // challenge. Retry timeouts within the startup deadline; a completed
      // invalid reply still fails and the listening hint never proves identity.
      const result = await probeHealthImpl(port, { identityKey: serverHealthKey, retryTimeout: true });
      lastState = result?.state || 'occupied';
      if (lastState === 'healthy') return result.payload;
      if (lastState === 'occupied') throw new Error(`Elitesand Pro server identity could not be verified on port ${port}`);
      // Waking early only changes the time of the next authenticated probe.
      if (listening) {
        const announced = await Promise.race([listening, delay(healthIntervalMs).then(() => false)]);
        if (announced) listening = null;
      } else {
        await delay(healthIntervalMs);
      }
    }
    throw new Error(`Elitesand Pro server did not become ready on port ${port} (${lastState})`);
  }

  function mediaConfigReadHint(error) {
    if (error?.code !== MEDIA_CONFIG_READ_FAILED) return null;
    return MEDIA_CONFIG_READ_HINTS[resolveUpdateLocale(nativeLocale())];
  }

  async function handleUnexpectedServerExit(code) {
    if (!serverReady || isQuitting) return;
    serverReady = false;
    if (serverRestartAttempted) {
      dialog.showMessageBoxSync({
        type: 'error',
        title: shellText('Elitesand Pro 已停止', 'Elitesand Pro se ha detenido'),
        message: shellText(`本機服務再次意外結束（代碼 ${code}）。請查看記錄後重新開啟程式。`, `El servicio local se detuvo de nuevo de forma inesperada (código ${code}). Revisa los registros y vuelve a abrir la aplicación.`),
        buttons: [shellText('結束', 'Salir')],
        defaultId: 0,
        noLink: true,
      });
      app.quit();
      return;
    }

    const choice = dialog.showMessageBoxSync({
      type: 'error',
      title: shellText('Elitesand Pro 伺服器意外停止', 'El servidor de Elitesand Pro se detuvo de forma inesperada'),
      message: shellText(`本機服務意外結束（代碼 ${code}）。是否重新啟動伺服器？`, `El servicio local se detuvo de forma inesperada (código ${code}). ¿Quieres reiniciar el servidor?`),
      buttons: [shellText('重新啟動伺服器', 'Reiniciar el servidor'), shellText('結束', 'Salir')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (choice !== 0 || isQuitting) {
      app.quit();
      return;
    }

    serverRestartAttempted = true;
    startupExitCode = null;
    let restarted;
    const restartSuperseded = () => isQuitting || (restarted && serverProcess && serverProcess !== restarted);
    try {
      restarted = startServer();
      await waitForHealthyServer();
      if (restartSuperseded()) return;
      // A stopped child can have already sent a health reply that arrives later.
      if (serverProcess !== restarted) {
        throw new Error(shellText(`重新啟動期間，本機服務意外結束（代碼 ${startupExitCode ?? '未知'}）。`, `El servicio local se detuvo al reiniciarse (código ${startupExitCode ?? 'desconocido'}).`));
      }
      serverReady = true;
      // 恢復健康後歸零：語義是「每次事故重試一次」，不是「整個程式生命週期只有一次」。
      // 每次崩潰都有對話框把關，不會形成無人值守的重啟迴圈。
      serverRestartAttempted = false;
      focusWindow();
    } catch (error) {
      if (restartSuperseded()) return;
      dialog.showMessageBoxSync({
        type: 'error',
        title: shellText('Elitesand Pro 無法重新啟動', 'No se pudo reiniciar Elitesand Pro'),
        message: mediaConfigReadHint(error) || shellText(`${error.message}\n\n請查看記錄後重新開啟程式。`, `${error.message}\n\nRevisa los registros y vuelve a abrir la aplicación.`),
        buttons: [shellText('結束', 'Salir')],
        defaultId: 0,
        noLink: true,
      });
      app.quit();
    }
  }

  function startServer() {
    // Rotate on every fork so neither a previous launch nor a crashed child can
    // authenticate a listener for this startup or restart.
    serverHealthKey = crypto.randomBytes(32).toString('hex');
    // Server diagnostics persist to its isolated log file. Do not create
    // utility-process stdout/stderr pipes: on Windows their finite buffers
    // can block the server event loop during a long live session.
    let entry = serverEntry;
    try { if (fsImpl.existsSync(shellServerEntry)) entry = shellServerEntry; } catch (_) { /* 照舊用 index.js */ }
    const child = utilityProcess.fork(entry, [], {
      // app.asar is a file, not a valid process working directory. The
      // server entry itself can be loaded from ASAR; its cwd must remain the
      // enclosing resources directory on packaged Windows builds.
      cwd: app.isPackaged ? path.dirname(projectRoot) : projectRoot,
      env: runtimeEnvironment(),
      stdio: 'ignore',
      serviceName: 'Elitesand Pro Server',
    });
    serverProcess = child;
    let notifyListening;
    serverListeningHint = new Promise((resolve) => { notifyListening = () => resolve(true); });
    child.on('exit', (code) => {
      startupExitCode = code;
      if (serverProcess === child) serverProcess = null;
      void handleUnexpectedServerExit(code);
    });
    // 反應式 WebGPU 引擎啟動：面板端只在探測到沒有 CUDA 時才會提早預熱隱藏視窗
    // （見 ai-separation-client.js），所以「CUDA 顯卡在但真的跑不動」這種情況下，
    // server 端 ai-separation-jobs.js 的 tryStartWebgpu() 會用這支 one-way 訊息現在
    // 才請我們把視窗開起來，然後它自己輪詢 server 的 isEngineAvailable() 等連上
    // ——這裡不用回訊息，只有「這個 server 是我自己啟動、擁有的」才會裝這支監聽器，
    // 換成別的 Electron 視窗重用別人的 server 時完全沒有這條通道，那邊會自然逾時
    // 落回 CPU（跟 update 檢查的 ownsServer 限制是同一個既有取捨）。
    // 播放模式登入：伺服器請殼用作業系統的加密保存 YouTube 工作階段（electron/secure-storage-bridge.js）。
    require('./secure-storage-bridge').attachSecureStorageResponder(child, { safeStorage, platform: processObject.platform });
    child.on('message', (message) => {
      if (message?.type === SHELL_SERVER_LISTENING) {
        notifyListening();
        return;
      }
      if (message?.type !== 'elitesand:webgpu-engine-start-request') return;
      syncWebgpuEngineWindow(true).catch((error) => {
        console.error?.('[WebGPU Engine] 反應式啟動失敗:', error.message);
      });
    });
    return child;
  }

  // 預設 port 被別的程式佔住（孤兒回收已在 probe 裡試過）：往後找。健康的既有 Elitesand 一樣重用；
  // 空的就拿來啟動。全部都被佔才放棄。候選清單與 OBS 啟動頁共用，殼挑得到的 port 啟動頁一定探得到。
  async function findFallbackPort(preferred) {
    for (const candidate of fallbackPortsFor(preferred)) {
      const probe = await probeHealthImpl(candidate);
      if (probe?.state === 'healthy') return { port: candidate, state: 'healthy', payload: probe.payload };
      if (probe?.state === 'free') return { port: candidate, state: 'free' };
    }
    return null;
  }

  async function startServerOrReuseExisting() {
    const existing = await probeHealthImpl(port);
    if (existing?.state === 'healthy') return { reused: true, health: existing.payload };
    if (existing?.state === 'occupied') {
      const fallback = await findFallbackPort(port);
      if (!fallback) throw new Error(`Port ${port} is already occupied by another application`);
      portFallback = { from: port, to: fallback.port };
      port = fallback.port;
      console.warn(`[Elitesand Pro Electron] Port ${portFallback.from} is occupied by another application; using ${port} instead.`);
      if (fallback.state === 'healthy') return { reused: true, health: fallback.payload, portFallback };
    }
    ownsServer = true;
    // AI storage: decide the location once for this start, then run a queued
    // move/delete only here: a cold start that owns the server, before the
    // server or any AI worker opens component files, after a clean shutdown
    // and after the user confirmed (or chose "restart now" moments ago).
    // Never in the crash-restart path (handleUnexpectedServerExit).
    if (aiStorageApplies()) {
      const active = await resolveAiStorageForStart();
      if (active.mode !== 'unsafe-configured') {
        const exe = app.getPath?.('exe') || processObject.execPath;
        holdOpenForStartupWindows = true;
        try {
          const outcome = await runQueuedAiStorageOperation({
            dataDir: getRuntimePaths(app.getPath('userData')).dataDir,
            activeDirectory: active.directory, installRoot: path.dirname(exe),
            locale: nativeLocale(), dialog, BrowserWindow,
          });
          // A completed move/restore changes the location: check it again.
          if (outcome.ran) await resolveAiStorageForStart({ force: true });
        } catch (error) {
          console.error('[AI storage] queued operation failed:', error?.message || error);
        }
      } else {
        // The location cannot be used this start: nothing runs, and a
        // "restart now" token must not survive to a later launch.
        try { require('./ai-storage-maintenance').consumeRestartToken(getRuntimePaths(app.getPath('userData')).dataDir, null); } catch (_) { /* best effort */ }
      }
    } else {
      await resolveAiStorageForStart();
    }
    // 換機備份還原：同 AI 元件搬移，在 cold start 且擁有 server 權限時，於啟動 server 之前套用。
    try {
      const { applyPendingRestoreIfNeeded } = require(path.join(projectRoot, 'server', 'services', 'backup-restore-apply'));
      const { APP_VERSION } = require(path.join(projectRoot, 'server', 'utils', 'app-version'));
      const restoreOutcome = applyPendingRestoreIfNeeded({
        dataDir: getRuntimePaths(app.getPath('userData')).dataDir,
        appVersion: APP_VERSION,
      });
      if (restoreOutcome?.applied && !restoreOutcome.ok) {
        console.error('[Backup restore] queued restore failed:', restoreOutcome.error || 'unknown');
      }
    } catch (error) {
      console.error('[Backup restore] startup check failed:', error?.message || error);
    }
    startServer();
    return { reused: false, health: await waitForHealthyServer(), portFallback };
  }

  async function shutdownOwnedServer() {
    const child = serverProcess;
    if (!ownsServer || !child?.pid) return;
    try { child.postMessage({ type: SHUTDOWN_MESSAGE }); } catch (_) { /* Best effort before the force timeout. */ }
    await waitForExit(child, shutdownTimeoutMs, delay);
    if (child.pid) {
      try { child.kill(); } catch (_) { /* Already gone or unavailable. */ }
    }
    if (serverProcess === child) serverProcess = null;
  }

  // 見 settleSessionMarkerSync 的說明。query-session-end 先請伺服器開始乾淨關閉（存檔＋寫標記），
  // session-end 再同步等它完成；只處理自己啟動的伺服器，重用的既有伺服器不碰。
  let sessionEnding = false;
  function handleSessionEnd(final) {
    isQuitting = true;
    if (!sessionEnding) {
      sessionEnding = true;
      if (vocalHost.active()) void vocalHost.close();
      stopPowerSaveBlocker();
      globalHotkeys?.stop();
      if (ownsServer && serverProcess?.pid) {
        try { serverProcess.postMessage({ type: SHUTDOWN_MESSAGE }); } catch (_) { /* 行程可能已經在結束 */ }
      }
    }
    if (final && ownsServer) {
      settleSessionMarkerSync(path.join(getRuntimePaths(app.getPath('userData')).dataDir, '.session-marker'), { fsImpl });
    }
  }

  function logShutdownStepError(label) {
    return (error) => console.error?.(`[Shell] 結束時關閉${label}失敗（繼續關其他部分）:`, error?.message || error);
  }

  async function shutdown() {
    if (liveStage?.state().active) await liveStage.close().catch(logShutdownStepError('Live Stage'));
    if (vocalHost.active()) await vocalHost.close().catch(logShutdownStepError('人聲引擎'));
    await stopSpoutDisplayOutput().catch(logShutdownStepError('Spout 輸出'));
    await stopWebgpuEngineWindow().catch(logShutdownStepError('WebGPU 引擎視窗'));
    closeStartupUpdateProgressWindow();
    startupUpdateRequester?.close?.();
    startupUpdateRequester = null;
    manualUpdateRequester?.close?.();
    manualUpdateRequester = null;
    await shutdownOwnedServer();
    stopPowerSaveBlocker();
  }

  function showStartupError(error) {
    const mediaReadHint = mediaConfigReadHint(error);
    if (mediaReadHint) {
      dialog.showErrorBox('Elitesand Pro', mediaReadHint);
      return;
    }
    if (/already occupied by another application/.test(error?.message || '')) {
      // 走到這裡代表預設 port 與所有備援都被別的程式占住（健康的 Elitesand 會被重用、
      // 自家孤兒會被回收、空 port 會被拿來用，都不會到這）。文案給一般使用者看，不提開發實例。
      const candidates = fallbackPortsFor(port);
      const last = candidates.length ? candidates[candidates.length - 1] : port;
      dialog.showMessageBoxSync({
        type: 'warning',
        title: shellText('Elitesand Pro 無法啟動', 'No se pudo iniciar Elitesand Pro'),
        message: shellText(`連接埠 ${port}～${last} 都被其他程式占用，Elitesand Pro 無法啟動。`, `Elitesand Pro no puede iniciarse porque otros programas usan todos los puertos del ${port} al ${last}.`),
        detail: shellText('通常是背景還留著上一次沒關乾淨的程式。請先重新開機再試一次；若仍出現，請在「工作管理員」結束占用這些連接埠的程式，或匯出診斷記錄回報。', 'Puede que otra aplicación siga abierta en segundo plano. Reinicia el equipo. Si el problema persiste, cierra los programas que usan estos puertos desde el Administrador de tareas o exporta los registros de diagnóstico para informar del problema.'),
        buttons: [shellText('結束', 'Salir')],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      return;
    }
    dialog.showErrorBox(
      shellText('Elitesand Pro 無法啟動', 'No se pudo iniciar Elitesand Pro'),
      shellText(`${error.message}\n\n程式已安全停止，請重新開啟。若問題持續發生，請保留資料並匯出診斷記錄。`, `${error.message}\n\nLa aplicación se detuvo de forma segura. Vuelve a abrirla. Si el problema persiste, conserva los datos y exporta los registros de diagnóstico.`),
    );
  }

  async function start() {
    // This is only supplied by the lifecycle smoke. It must happen before
    // requesting Electron's single-instance lock, otherwise a smoke run can
    // collide with an open real application.
    if (String(userDataPath || '').trim() && typeof app.setPath === 'function') {
      app.setPath('userData', path.resolve(userDataPath));
    }
    app.setName?.(isSpoutExperiment ? 'Elitesand Pro Spout Lab' : 'Elitesand Pro');
    app.setAppUserModelId?.(isSpoutExperiment ? 'com.elitesand.pro.spout-lab' : 'com.elitesand.pro');
    if (!app.requestSingleInstanceLock()) {
      app.quit();
      return { started: false, reason: 'second-instance' };
    }
    app.on('second-instance', focusWindow);
    // Electron quits by itself when its last window closes, unless this event
    // has a listener. A queued AI storage operation runs in its own progress
    // window before the panel exists; closing that window (and its result
    // dialog) must not end the start. Otherwise keep the default: quit.
    // Startup failures leave through app.exit in start()'s catch.
    app.on('window-all-closed', () => {
      if (holdOpenForStartupWindows) return;
      app.quit();
    });
    // macOS：視窗收進選單列後，點 Dock 圖示要把面板叫回來。
    if (processObject.platform === 'darwin') app.on('activate', focusWindow);
    app.on('before-quit', (event) => {
      if (isQuitting) {
        // A second quit must not skip the already accepted async cleanup.
        if (quitCleanupInFlight || liveStage?.state().active) event.preventDefault();
        return;
      }
      if (!quitAuthorized && serverReady && !headless && ipcMain?.on && mainWindow
          && !mainWindow.isDestroyed?.() && typeof mainWindow.webContents?.send === 'function') {
        event.preventDefault();
        void requestCloseDecision(mainWindow, false);
        return;
      }
      stopPowerSaveBlocker();
      globalHotkeys?.stop();
      // 一旦決定結束就立刻標記，讓稍後 Electron 關窗序列裡的 window 'close'
      // 事件（hideWindowToTray）直接放行，而不是又 preventDefault 把整個 app.quit
      // 卡住。這對「重用既有 server（ownsServer=false）」尤其關鍵：那條路徑本來不會
      // 設 isQuitting，於是系統匣「結束」與確認關閉都會被關窗攔截而永遠關不掉。
      isQuitting = true;
      const needsAsyncCleanup = liveStage?.state().active || vocalHost.active() || !!spoutDisplayOutput || !!spoutBackOutput || !!webgpuEngineWindow || (ownsServer && !!serverProcess?.pid);
      if (!needsAsyncCleanup) return;
      quitCleanupInFlight = true;
      event.preventDefault();
      // 每一步各自接住錯誤：Spout／WebGPU 隱藏視窗關不掉時，仍一定要關掉自己啟動的伺服器，
      // 否則會留下孤兒伺服器、下次開啟還誤報「上次未正常關閉」（錯誤也不能變成未處理的 rejection）。
      Promise.resolve()
        .then(() => liveStage?.state().active ? liveStage.close() : undefined).catch(logShutdownStepError('Live Stage'))
        .then(() => vocalHost.active() ? vocalHost.close() : undefined).catch(logShutdownStepError('人聲引擎'))
        .then(stopSpoutDisplayOutput).catch(logShutdownStepError('Spout 輸出'))
        .then(stopWebgpuEngineWindow).catch(logShutdownStepError('WebGPU 引擎視窗'))
        .then(shutdownOwnedServer).catch(logShutdownStepError('伺服器'))
        .finally(() => { quitCleanupInFlight = false; })
        .finally(() => app.exit(0));
    });
    try {
      await app.whenReady();
      if (app.isPackaged && processObject.platform === 'win32') {
        wizardLocale = readInstallerLocale(app.getPath('userData'), fsImpl);
        const profile = getRuntimePaths(app.getPath('userData')).dataDir;
        const blocker = inspectInstallerMutex(path.join(profile, INSTALLER_MUTEX), fsImpl);
        if (blocker) {
          const text = getNativeUpdateCatalog();
          // During active setup, exit immediately so the installer can replace
          // this EXE without waiting on a desktop dialog.
          if (blocker === 'stale' && !headless) await showNativeUpdateDialog({
            type: 'warning', title: text.title, message: text.installerRunning,
            buttons: [text.exit], noLink: true,
          });
          app.exit(0);
          return { started: false, reason: 'installer-running' };
        }
      }
      // 測試用的無頭模式與 Spout 實驗版不搶系統的全域按鍵。
      if (globalShortcut && !headless && !isSpoutExperiment) {
        globalHotkeys = createGlobalHotkeys({
          globalShortcut,
          userDataPath: app.getPath('userData'),
          fsImpl,
          onTrigger: (action) => {
            if (mainWindow && !mainWindow.isDestroyed?.()) mainWindow.webContents.send('elitesand:hotkey', action);
          },
        });
        globalHotkeys.start();
      }
      if (app.isPackaged) {
        // v0.9.9.7 could keep downloaded media inside the install directory.
        // Do this only after the single-instance lock above: with 100+ songs the
        // copy can take long enough that a second click otherwise starts a second
        // migration process and both copies race each other.
        const mediaPreparation = preparePackagedMediaStorage({
          userDataPath: app.getPath('userData'),
          executablePath: app.getPath('exe'),
          platform: processObject.platform,
          fsImpl,
          onBeforeCopy: ({ entries }) => {
            if (headless) return;
            dialog.showMessageBoxSync({
              type: 'info',
              title: shellText('正在準備舊版歌曲資料', 'Preparando las canciones de la versión anterior'),
              message: shellText(`偵測到舊版下載歌曲（${entries} 個檔案/資料夾），需要先搬到安全位置。`, `Se encontraron descargas de la versión anterior (${entries} archivos o carpetas). Primero hay que moverlas a una ubicación segura.`),
              detail: shellText('歌曲較多時可能需要一段時間。完成後 Elitesand Pro 會自動開啟，期間請不要重複啟動程式。', 'Si hay muchas canciones, el proceso puede tardar. Elitesand Pro se abrirá automáticamente al terminar. No intentes abrirlo de nuevo mientras tanto.'),
              buttons: [shellText('開始', 'Empezar')],
              defaultId: 0,
              noLink: true,
            });
          },
        });
        if (mediaPreparation.action === 'vulnerable-copy-deferred') {
          console.warn('[Elitesand Pro Electron] Media recovery deferred:', mediaPreparation.reason || 'unknown');
        } else if (mediaPreparation.action === 'vulnerable-copy-failed') {
          console.warn('[Elitesand Pro Electron] Media recovery failed; continuing with legacy location:', mediaPreparation.reason || 'unknown');
          if (!headless) {
            dialog.showMessageBoxSync({
              type: 'warning',
              title: shellText('舊版歌曲資料暫時無法搬移', 'No se pudieron mover las canciones de la versión anterior'),
              message: shellText('Elitesand Pro 會先沿用原本的歌曲位置並繼續啟動。', 'Elitesand Pro se abrirá con la ubicación original de las canciones.'),
              detail: shellText(`搬移失敗原因：${mediaPreparation.reason || '未知錯誤'}\n\n原始歌曲沒有被刪除。建議確認磁碟空間或防毒軟體後，再重新開啟程式重試搬移。`, `Motivo: ${mediaPreparation.reason || 'error desconocido'}\n\nNo se eliminó ninguna canción. Revisa el espacio en disco y el antivirus y vuelve a abrir la aplicación para reintentar el traslado.`),
              buttons: [shellText('繼續開啟', 'Continuar')],
              defaultId: 0,
              noLink: true,
            });
          }
        }
        const resourceHealth = verifyPackagedResourceIntegrity(
          processObject.resourcesPath || process.resourcesPath,
          packagedResourceIntegrity,
          fsImpl,
          { allowMissingOptionalTools: true },
        );
        packagedYtdlpRuntime = resourceHealth.missingOptionalTools.length ? {
          command: path.join(processObject.resourcesPath || process.resourcesPath, 'tools', packagedYtdlpName(processObject.platform)),
          mutable: false, reason: 'Bundled YouTube tool is missing; repair using the official installer.',
          statePath: '', seed: '', seedHash: '',
        } : prepareMutableYtdlp(
          processObject.resourcesPath || process.resourcesPath,
          app.getPath('userData'),
          {
            fsImpl,
            packagedSeedVersion: packagedResourceIntegrity?.ytdlpSeedVersion,
            expectedSeedHash: packagedResourceIntegrity?.files?.[`tools/${packagedYtdlpName(processObject.platform)}`],
            platform: processObject.platform,
          },
        );
        if (!packagedYtdlpRuntime.mutable) {
          console.warn('[Elitesand Pro Electron] Writable yt-dlp runtime unavailable; self-update disabled:', packagedYtdlpRuntime.reason || 'unknown');
        }
        if (resourceHealth.missingOptionalTools.length && !headless) {
          dialog.showMessageBoxSync({ type: 'warning', title: shellText('YouTube 匯入元件遺失', 'Falta el componente de importación de YouTube'),
            message: shellText('Elitesand Pro 將繼續啟動，YouTube 匯入暫時無法使用。', 'Elitesand Pro se abrirá, pero la importación desde YouTube no estará disponible por el momento.'),
            detail: shellText('請檢查防毒隔離紀錄，並使用官方安裝程式修復下載元件。', 'Revisa la cuarentena del antivirus y repara el componente de descarga con el instalador oficial.'), buttons: [shellText('繼續開啟', 'Continuar')], noLink: true });
        }
      }
      // Snapshot before the server creates its state files. Checking after the
      // fork makes a genuinely first-run data directory look non-empty, so the
      // portable-data handoff notice would never be shown.
      shouldShowPortableDataMigrationNotice = needsPortableDataMigrationNotice();
      startPowerSaveBlocker();
      const server = await startServerOrReuseExisting();
      const updateSession = await runStartupUpdateGate();
      if (updateSession.decision === 'required-installer-opened') {
        const installerPlan = startupUpdateGate?.getAcceptedPlan?.();
        const exitedByUser = await runRequiredInstallerHandoff({
          plan: installerPlan,
          openExternal: async (url) => {
            if ((await liveSafetyControl.status()).locked) throw new Error('Live safety lock is active');
            return shell.openExternal(url);
          },
          prompt: ({ plan, openFailed }) => promptRequiredUpdate(plan, { openFailed }),
        });
        if (!exitedByUser) throw new Error(shellText('已拒絕不受信任的必要 Installer 交接。', 'Se bloqueó el inicio del instalador obligatorio porque no era de confianza.'));
        await shutdown();
        app.exit(0);
        return { started: false, reason: 'required-installer-exit', ...server, updateSession };
      }
      if (updateSession.phase !== UPDATE_PHASES.RUNNING_LOCKED) {
        await shutdown();
        app.exit(0);
        return { started: false, reason: 'startup-update-exit', ...server, updateSession };
      }
      // The owned utility can exit after its last healthy probe or update reply.
      // Don't open a panel whose startup server is already gone.
      if (ownsServer && !serverProcess) throw new Error(shellText(`啟動期間，本機服務意外結束（代碼 ${startupExitCode ?? '未知'}）。`, `El servicio local se detuvo al iniciarse (código ${startupExitCode ?? 'desconocido'}).`));
      serverReady = true;
      showPortableDataMigrationNotice();
      createTray();
      await startExperimentalSpoutDisplayOutput();
      await createWindow();
      holdOpenForStartupWindows = false;
      // Optional engine settings/loadURL must not delay the usable panel.
      void syncWebgpuEngineWindow().catch((error) => {
        console.error?.('[WebGPU Engine] 啟動時同步失敗（不影響主程式）:', error.message);
      });
      if (autoQuitAfterReadyMs > 0) setTimeout(quitWithoutInstallPrompt, autoQuitAfterReadyMs).unref?.();
      return { started: true, ...server, updateSession };
    } catch (error) {
      // A native error dialog can block until the user acknowledges it.
      // Release the owned backend first so it cannot become a healthy orphan.
      try { await shutdown(); } finally {
        try { showStartupError(error); } finally { app.exit(1); }
      }
      throw error;
    }
  }

  return {
    start,
    shutdown,
    shutdownOwnedServer,
    focusWindow,
    getState: () => ({
      port,
      ownsServer,
      serverReady,
      hasWindow: !!mainWindow,
      serverPid: serverProcess?.pid || null,
      updateSession: startupUpdateGate?.getSession?.() || null,
      spout: getSpoutOutputStatus(),
    }),
  };
}

module.exports = {
  DEFAULT_PORT,
  settleSessionMarkerSync,
  START_TIMEOUT_MS,
  HEALTH_INTERVAL_MS,
  SHUTDOWN_TIMEOUT_MS,
  resolveShellPort,
  consumeInstallerLocale,
  getRuntimePaths,
  resolveMediaRuntime,
  readConfiguredMediaDir,
  persistPackagedMediaReference,
  ensureRuntimePaths,
  isTrustedLocalUrl,
  isProjectReleaseUrl,
  isRequiredInstallerHandoffPlan,
  isTwitchVerificationUrl,
  isLrcRedCreditUrl,
  isSpoutGuideUrl,
  isPrompterUrl,
  isAlertEditorUrl,
  readPrompterPin,
  writePrompterPin,
  probeHealth,
  looksLikeElitesandHealth,
  waitForExit,
  verifyPackagedResourceIntegrity,
  prepareMutableYtdlp,
  runRequiredInstallerHandoff,
  createElectronShell,
};
