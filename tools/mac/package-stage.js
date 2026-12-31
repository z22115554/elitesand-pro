'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { stageLiveStageWeb, verifyLiveStageWeb } = require('../package-live-stage');
const { walkFiles } = require('../write-packaged-resource-integrity');

const MAC_HOST = ['integrations/host/syphon.cjs'];

function stageMacStage(root, appStage, sourcemapOut) {
  return stageLiveStageWeb(root, appStage, sourcemapOut, MAC_HOST);
}

function verifyMacStage(root, files, read) {
  verifyLiveStageWeb(files, name => read(name).toString('utf8'), MAC_HOST);
  const included = new Set(files);
  for (const file of ['electron/syphon.js', 'electron/syphon-outputs.js']) {
    if (!included.has(file)) throw new Error('Missing Syphon module in app.asar: ' + file);
  }
  const windows = files.find(name => /^(?:electron|live-stage)\/.*\.(?:nsh|dll|bat|exe|node|cmd|ps1)$/i.test(name));
  if (windows) throw new Error('Unexpected native or Windows tool inside app.asar: ' + windows);
  // Include lazy-loaded scenes too. A missing reference on both pages must
  // not silently drop the model from the Mac distribution.
  const stages = 'live-stage/engine/stages/';
  const models = fs.readdirSync(path.join(root, stages), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && fs.existsSync(path.join(root, stages, entry.name, 'model.js')))
    .map(entry => stages + entry.name + '/model.js');
  if (!models.length) throw new Error('No Live Stage models found.');
  for (const file of [...models, 'live-stage/engine/three.js', 'live-stage/engine/singer.js']) {
    if (!included.has(file) || !fs.readFileSync(path.join(root, file)).equals(read(file))) {
      throw new Error('Missing or modified Live Stage asset: ' + file);
    }
  }
  return models.length;
}

// The resource manifest covers regular files. Check framework aliases
// independently, both after electron-builder and in the mounted DMG.
function verifySyphon(resources, read) {
  const dir = path.join(resources, 'tools', 'syphon');
  const framework = path.join(dir, 'Syphon.framework');
  const current = path.join(framework, 'Versions', 'Current');
  const version = fs.readlinkSync(current);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(version)
      || ['Syphon', 'Resources'].some(name => fs.readlinkSync(path.join(framework, name)) !== 'Versions/Current/' + name)) {
    throw new Error('Syphon framework has invalid versioned links.');
  }
  const source = read('electron/packaged-resource-integrity.generated.js').toString('utf8');
  const data = /module\.exports\s*=\s*Object\.freeze\((\{[\s\S]+\})\);/.exec(source);
  if (!data) throw new Error('Invalid external resource manifest.');
  const hashes = JSON.parse(data[1]).files;
  const prefix = 'Syphon.framework/Versions/' + version + '/';
  const binary = prefix + 'Syphon';
  const files = new Set(walkFiles(dir).map(file => file.split(path.sep).join('/')));
  for (const name of ['stage_syphon.node', 'Syphon-LICENSE.txt', binary, prefix + 'Resources/default.metallib']) {
    if (!files.has(name) || !fs.statSync(path.join(dir, name)).size) throw new Error('Missing Syphon resource: ' + name);
  }
  for (const name of Object.keys(hashes)) {
    if (name.startsWith('tools/syphon/') && !files.has(name.slice('tools/syphon/'.length))) {
      throw new Error('Missing signed Syphon resource: ' + name);
    }
    if (name.startsWith('tools/live-stage-native/') || /\.(?:exe|dll|cmd|bat|ps1)$/i.test(name)) {
      throw new Error('Windows tool in Mac package: ' + name);
    }
  }
  for (const name of files) {
    const bytes = fs.readFileSync(path.join(dir, name));
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== hashes['tools/syphon/' + name]) {
      throw new Error('Syphon resource does not match the ASAR manifest: ' + name);
    }
  }
  return { addon: path.join(dir, 'stage_syphon.node'), framework, binary: path.join(dir, binary) };
}

module.exports = { stageMacStage, verifyMacStage, verifySyphon };
