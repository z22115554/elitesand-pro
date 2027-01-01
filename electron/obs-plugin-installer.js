'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const plugin = 'elitesand-vocal-bridge';
const files = Object.freeze([
  'bin/64bit/' + plugin + '.dll',
  ...['zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'zh-CN', 'es-ES'].map(locale => 'data/locale/' + locale + '.ini'),
]);

// Require the same files before offering installation and when checking the manifest.
function hasObsKit(kit, exists) {
  return exists(path.join(kit, 'install-plugin.cmd')) && exists(path.join(kit, 'install-plugin.ps1')) &&
    files.every(file => exists(path.join(kit, 'obs-plugin', plugin, file)));
}

// The renderer never supplies a location, command line or environment.
function createObsInstaller(kit, { run = promisify(execFile), env = process.env } = {}) {
  const src = path.join(kit, 'obs-plugin', plugin);
  const dst = env.ProgramData && path.join(env.ProgramData, 'obs-studio', 'plugins', plugin);
  let installing = false;

  async function state() {
    if (!dst || !path.isAbsolute(dst)) return 'unavailable';
    const manifest = path.join(dst, 'data', 'install-manifest.txt');
    const expected = ['manifest  ' + manifest];
    for (const file of files) {
      let installed;
      try { installed = await fs.readFile(path.join(dst, file)); }
      catch (e) {
        if (e.code !== 'ENOENT') return 'unavailable';
        return file === files[0] ? 'absent' : 'different';
      }
      const bundled = await fs.readFile(path.join(src, file));
      if (!installed.equals(bundled)) return 'different';
      expected.push(createHash('sha256').update(bundled).digest('hex') + '  ' + path.join(dst, file));
    }
    // The uninstaller needs the complete manifest, even after a partial install.
    try {
      const lines = (await fs.readFile(manifest, 'utf8')).trim().split(/\r?\n/).filter(line => !line.startsWith('#'));
      return lines.length === expected.length && expected.every(line => lines.includes(line)) ? 'installed' : 'different';
    } catch (e) {
      return e.code === 'ENOENT' ? 'different' : 'unavailable';
    }
  }

  async function install() {
    if (installing) return 'busy';
    installing = true;
    try {
      const before = await state();
      if (before === 'installed' || before === 'unavailable') return before;
      const exe = path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      await run(exe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned',
        '-File', path.join(kit, 'install-plugin.ps1')], {
        windowsHide: true, shell: false, timeout: 60000, cwd: kit, env,
      });
      return await state() === 'installed' ? 'installed' : 'verify_failed';
    } catch (e) {
      if (e.code === 2) return 'obs_open';
      if (e.code === 3 || e.code === 'EACCES' || e.code === 'EPERM') return 'unavailable';
      return 'install_failed';
    } finally {
      installing = false;
    }
  }

  return { state, install };
}

module.exports = { createObsInstaller, hasObsKit };
