'use strict';
const fs = require('node:fs'), path = require('node:path');
const { app } = require('electron');
const worker = process.type === 'utility';
// Windows keeps one instance of a module per file. The other names give each extra
// camera on the performer a receiver of its own from the very same build.
const twins = ['left', 'right', 'back'].map(view => `stage_gpu_${view}.node`);
const packaged = worker ? process.env.ELITESAND_STAGE_PACKAGED === '1' : app.isPackaged;
const stateDir = worker ? process.env.ELITESAND_STAGE_STATE : path.join(app.getPath('appData'), 'Elitesand Live Stage', 'desktop', 'window');
if (!stateDir || !path.isAbsolute(stateDir)) throw Error('Invalid stage directory');
fs.mkdirSync(stateDir, { recursive: true });
function refreshTwin(file) {
  const source = path.join(path.dirname(file), 'stage_gpu.node');
  try {
    if (fs.readFileSync(file).equals(fs.readFileSync(source))) return;
  } catch { /* Not copied yet. */ }
  fs.copyFileSync(source, file);
}
function nativeFile(name) {
  if (!['stage_gpu.node', ...twins, 'receiver.node', 'window-preview.exe'].includes(name)) throw Error('Unknown Live Stage component');
  if (!packaged) {
    const file = path.join(__dirname, name.endsWith('.node') ? 'build' : '', name);
    if (twins.includes(name)) refreshTwin(file);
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
