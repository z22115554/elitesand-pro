'use strict';

/**
 * Find an installed Chromium-family browser for the sign-in window.
 *
 * Only well-known install locations and the Windows "App Paths" registry
 * keys are consulted. A registry value is accepted only when it is an
 * absolute path to an existing file with the expected executable name, so a
 * tampered key cannot point us at an arbitrary program.
 */

const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const WINDOWS_BROWSERS = Object.freeze([
  { kind: 'edge', exe: 'msedge.exe', dirs: [['Microsoft', 'Edge', 'Application']] },
  { kind: 'chrome', exe: 'chrome.exe', dirs: [['Google', 'Chrome', 'Application']] },
  { kind: 'brave', exe: 'brave.exe', dirs: [['BraveSoftware', 'Brave-Browser', 'Application']] },
  { kind: 'chromium', exe: 'chrome.exe', dirs: [['Chromium', 'Application']], noRegistry: true },
]);

const MAC_BROWSERS = Object.freeze([
  { kind: 'edge', app: 'Microsoft Edge.app', bin: 'Microsoft Edge' },
  { kind: 'chrome', app: 'Google Chrome.app', bin: 'Google Chrome' },
  { kind: 'brave', app: 'Brave Browser.app', bin: 'Brave Browser' },
  { kind: 'chromium', app: 'Chromium.app', bin: 'Chromium' },
]);

const LINUX_BROWSERS = Object.freeze([
  { kind: 'edge', names: ['microsoft-edge', 'microsoft-edge-stable'] },
  { kind: 'chrome', names: ['google-chrome', 'google-chrome-stable'] },
  { kind: 'brave', names: ['brave-browser', 'brave'] },
  { kind: 'chromium', names: ['chromium', 'chromium-browser'] },
]);

function isExecutableFile(filePath, { fsImpl = fs, platform = process.platform } = {}) {
  try {
    const pathApi = platform === 'win32' ? path.win32 : path.posix;
    if (typeof filePath !== 'string' || !filePath || !pathApi.isAbsolute(filePath)) return false;
    const stat = fsImpl.statSync(filePath);
    if (!stat.isFile()) return false;
    return platform === 'win32' || (stat.mode & 0o111) !== 0;
  } catch (_) {
    return false;
  }
}

function parseRegDefaultValue(stdout, env = {}) {
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const match = line.match(/\s(REG_SZ|REG_EXPAND_SZ)\s+(.+?)\s*$/);
    if (!match) continue;
    let value = match[2].replace(/^"(.*)"$/, '$1');
    if (match[1] === 'REG_EXPAND_SZ') {
      value = value.replace(/%([^%]+)%/g, (whole, name) => {
        const key = Object.keys(env).find((k) => k.toLowerCase() === name.toLowerCase());
        return key ? env[key] : whole;
      });
    }
    return value;
  }
  return '';
}

function queryRegistry(key, { execFileImpl, env, timeoutMs }) {
  const systemRoot = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
  const reg = path.win32.join(systemRoot, 'System32', 'reg.exe');
  return new Promise((resolve) => {
    try {
      execFileImpl(reg, ['query', key, '/ve'], { windowsHide: true, timeout: timeoutMs, encoding: 'utf8' }, (error, stdout) => {
        resolve(error ? '' : parseRegDefaultValue(stdout, env));
      });
    } catch (_) {
      resolve('');
    }
  });
}

async function windowsCandidates({ env, execFileImpl, timeoutMs, fsImpl }) {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.LOCALAPPDATA]
    .filter((value) => typeof value === 'string' && path.win32.isAbsolute(value));
  const usable = (candidate) => isExecutableFile(candidate, { fsImpl, platform: 'win32' });
  // Standard install folders first (no process spawn); the registry only when
  // a browser is not in its usual place. The first browser found wins.
  for (const browser of WINDOWS_BROWSERS) {
    for (const root of roots) {
      for (const parts of browser.dirs) {
        const candidate = path.win32.join(root, ...parts, browser.exe);
        if (usable(candidate)) return [{ kind: browser.kind, path: candidate }];
      }
    }
    if (browser.noRegistry) continue;
    for (const hive of ['HKCU\\SOFTWARE', 'HKLM\\SOFTWARE', 'HKLM\\SOFTWARE\\WOW6432Node']) {
      const value = await queryRegistry(`${hive}\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${browser.exe}`, { execFileImpl, env, timeoutMs });
      if (value && path.win32.isAbsolute(value) && path.win32.basename(value).toLowerCase() === browser.exe) {
        const candidate = path.win32.normalize(value);
        if (usable(candidate)) return [{ kind: browser.kind, path: candidate }];
      }
    }
  }
  return [];
}

// macOS／Linux 的路徑一律用 path.posix：實際只會在那兩個平台跑，但測試會在 Windows 上模擬它們。
function macCandidates({ env, fsImpl }) {
  const roots = ['/Applications'];
  if (env.HOME && path.posix.isAbsolute(env.HOME)) roots.push(path.posix.join(env.HOME, 'Applications'));
  const found = [];
  for (const browser of MAC_BROWSERS) {
    for (const root of roots) {
      const candidate = path.posix.join(root, browser.app, 'Contents', 'MacOS', browser.bin);
      if (isExecutableFile(candidate, { fsImpl, platform: 'darwin' })) { found.push({ kind: browser.kind, path: candidate }); break; }
    }
  }
  return found;
}

function linuxCandidates({ env, fsImpl }) {
  const dirs = String(env.PATH || '').split(path.posix.delimiter).filter((dir) => dir && path.posix.isAbsolute(dir));
  const found = [];
  for (const browser of LINUX_BROWSERS) {
    let hit = null;
    for (const name of browser.names) {
      for (const dir of dirs) {
        const candidate = path.posix.join(dir, name);
        if (isExecutableFile(candidate, { fsImpl, platform: 'linux' })) { hit = candidate; break; }
      }
      if (hit) break;
    }
    if (hit) found.push({ kind: browser.kind, path: hit });
  }
  return found;
}

/**
 * @returns {Promise<{ok:true, kind:string, path:string} | {ok:false, code:'browser-missing'}>}
 * Never throws. `executablePath` (tests, or a future "choose browser" setting)
 * must be an absolute path to an executable file.
 */
async function findBrowser({
  platform = process.platform,
  env = process.env,
  fsImpl = fs,
  execFileImpl = childProcess.execFile,
  executablePath = null,
  timeoutMs = 3000,
} = {}) {
  try {
    if (executablePath) {
      return isExecutableFile(executablePath, { fsImpl, platform })
        ? { ok: true, kind: 'custom', path: executablePath }
        : { ok: false, code: 'browser-missing' };
    }
    let found = [];
    if (platform === 'win32') found = await windowsCandidates({ env, execFileImpl, timeoutMs, fsImpl });
    else if (platform === 'darwin') found = macCandidates({ env, fsImpl });
    else found = linuxCandidates({ env, fsImpl });
    return found.length ? { ok: true, ...found[0] } : { ok: false, code: 'browser-missing' };
  } catch (_) {
    return { ok: false, code: 'browser-missing' };
  }
}

module.exports = { findBrowser, parseRegDefaultValue, isExecutableFile };
