#!/usr/bin/env node
'use strict';

// The engine and the OBS bridge are built separately and git-ignored, so a clean
// checkout silently lacks them. Check the sources before the long build and the
// packaged copy after it. These paths match tools/build-installer.ps1.
const fs = require('node:fs');
const path = require('node:path');

const ENGINE = 'elitesand-vocal-engine.exe';
const BRIDGE = [
  'install-plugin.cmd', 'install-plugin.ps1', 'uninstall-plugin.cmd', 'uninstall-plugin.ps1',
  'obs-plugin/elitesand-vocal-bridge/bin/64bit/elitesand-vocal-bridge.dll',
  ...['zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'zh-CN', 'es-ES'].map(tag => `obs-plugin/elitesand-vocal-bridge/data/locale/${tag}.ini`),
  'obs-plugin/elitesand-vocal-bridge/LICENSE.txt',
];

function requireFiles(files, hint) {
  const missing = files.filter(file => !fs.existsSync(file) || !fs.statSync(file).isFile() || fs.statSync(file).size === 0);
  if (missing.length) throw new Error(hint + ' Missing or empty: ' + missing.join(', '));
}

function requireVocalSources(root) {
  const base = path.join(root, 'native/audio-engine');
  requireFiles([path.join(base, 'bin', ENGINE)], 'Build the vocal engine before packaging.');
  requireFiles(BRIDGE.map(file => path.join(base, 'obs-bridge/windows/out', file)),
    'Build the OBS vocal bridge before packaging (native/audio-engine/obs-bridge/windows/build-windows.cmd).');
}

function verifyVocalPackage(resources) {
  const base = path.join(resources, 'tools/vocal');
  requireFiles([path.join(base, ENGINE), ...BRIDGE.map(file => path.join(base, 'obs', file))],
    'The packaged desktop mixer is incomplete.');
}

module.exports = { ENGINE, BRIDGE, requireVocalSources, verifyVocalPackage };
