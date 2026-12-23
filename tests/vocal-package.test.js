'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { ENGINE, BRIDGE, requireVocalSources, verifyVocalPackage } = require('../tools/vocal-package');

function write(file, data = 'x') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

test('packaging stops when the vocal engine or any OBS bridge file is absent or empty', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vocal-package-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const native = path.join(root, 'native/audio-engine'), out = path.join(native, 'obs-bridge/windows/out');
  const resources = path.join(root, 'resources'), packaged = path.join(resources, 'tools/vocal');
  for (const [check, engine, bridge] of [
    [() => requireVocalSources(root), path.join(native, 'bin', ENGINE), out],
    [() => verifyVocalPackage(resources), path.join(packaged, ENGINE), path.join(packaged, 'obs')],
  ]) {
    assert.throws(check, /elitesand-vocal-engine/);
    write(engine);
    assert.throws(check, /elitesand-vocal-bridge\.dll/);
    for (const file of BRIDGE) write(path.join(bridge, file));
    assert.doesNotThrow(check);
    write(path.join(bridge, BRIDGE[4]), '');
    assert.throws(check, /elitesand-vocal-bridge\.dll/);
  }
});

test('both Windows gates run and cover every file the installer stages', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const installer = read('tools/build-installer.ps1');
  for (const file of BRIDGE) assert.ok(installer.includes('"' + file.replaceAll('/', '\\') + '"'), file);
  assert.match(installer, /package-live-stage\.js[\s\S]*--check-native/);
  assert.match(installer, /verify-electron-package\.js/);
  assert.match(read('tools/package-live-stage.js'), /--check-native[\s\S]{0,120}requireVocalSources\(root\)/);
  assert.match(read('tools/verify-electron-package.js'), /verifyVocalPackage\(resources\);/);
});
