'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PROGRAM = 'Elitesand Live Stage';
const SETLIST = 'Elitesand Pro Setlist';

// Only the main process resolves the native code. Never trust a path or a
// handle from the renderer. Resolve framework links to the signed version.
function verifiedAddon(resources, files) {
  const root = fs.realpathSync(resources);
  const base = path.join(root,'tools','syphon');
  const addon = path.join(base,'stage_syphon.node');
  for (const file of [addon, path.join(base,'Syphon.framework','Syphon'),
    path.join(base,'Syphon.framework','Resources','default.metallib')]) {
    const actual = fs.realpathSync(file);
    const rel = path.relative(root,actual).split(path.sep).join('/');
    const digest = files[rel];
    if (!actual.startsWith(base + path.sep) || !digest ||
        crypto.createHash('sha256').update(fs.readFileSync(actual)).digest('hex') !== digest.toLowerCase()) {
      throw Error('Syphon component does not match this installation.');
    }
  }
  return addon;
}

let cached;
function loadSyphon() {
  if (process.platform !== 'darwin') throw Error('Syphon requires macOS.');
  if (!cached) {
    const file = require('electron').app.isPackaged
      ? verifiedAddon(process.resourcesPath, require('./packaged-resource-integrity.generated').files)
      : path.join(__dirname,'..','.local','syphon','stage_syphon.node');
    cached = require(file);
  }
  return cached;
}

// Only submitted frames acquire a hold on the Electron texture. When the
// bounded queue fills there is no copy and the caller releases immediately.
function publisher(native, slot) {
  return {
    create({senderName}) { native.start(slot,senderName); },
    send({handle,codedSize}) {
      const sourceSequence = native.publish(slot,handle.ioSurface,codedSize.width,codedSize.height);
      return { accepted:true, deferredRelease:sourceSequence > 0, sourceSequence };
    },
    getStatus() { return native.status(slot); },
    stop() { native.stop(slot); },
  };
}

module.exports = { PROGRAM, SETLIST, publisher, loadSyphon, verifiedAddon };
