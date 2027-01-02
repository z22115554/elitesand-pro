'use strict';
const fs = require('node:fs'), path = require('node:path');
const { app } = require('electron');
const worker = process.type === 'utility';
const packaged = worker ? process.env.ELITESAND_STAGE_PACKAGED === '1' : app.isPackaged;
const stateDir = worker ? process.env.ELITESAND_STAGE_STATE : path.join(app.getPath('appData'), 'Elitesand Live Stage', 'desktop', 'window');
if (!stateDir || !path.isAbsolute(stateDir)) throw Error('Invalid stage directory');
fs.mkdirSync(stateDir, { recursive: true });
function nativeFile(name) {
  if (!['stage_gpu.node', 'receiver.node', 'window-preview.exe'].includes(name)) throw Error('Unknown Live Stage component');
  if (!packaged) {
    const file = path.join(__dirname, name.endsWith('.node') ? 'build' : '', name);
    return file;
  }
  const rel = 'tools/live-stage-native/' + name;
  const manifest = require('../../../electron/packaged-resource-integrity.generated');
  const hash = manifest.files?.[rel];
  const file = path.resolve(process.resourcesPath, rel);
  if (!hash || require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== hash.toLowerCase()) {
    throw Error('Live Stage native file does not match package');
  }
  return file;
}
module.exports = { nativeFile, stateDir };
