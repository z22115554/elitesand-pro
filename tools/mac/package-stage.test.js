'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const asar = require('@electron/asar');
const { writeManifest } = require('../write-packaged-resource-integrity');
const { stageMacStage, verifyMacStage, verifySyphon } = require('./package-stage');

function temporary(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-stage-pack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('Mac package preserves stage scenes and both renderer dependency sets without Windows helpers', async t => {
  const repo = path.resolve(__dirname, '../..');
  const tmp = temporary(t);
  const app = path.join(tmp, 'app');
  const bundle = path.join(repo, 'tools/build-production-bundles.js');
  for (const name of ['public', 'electron', 'node_modules/ws']) {
    fs.cpSync(path.join(repo, name), path.join(app, name), { recursive: true });
  }
  fs.rmSync(path.join(app, 'electron/installer.nsh'), { force: true });
  fs.mkdirSync(path.join(app, 'server/services'), { recursive: true });
  execFileSync(process.execPath, [bundle, app]);
  execFileSync(process.execPath, [bundle, app, '--electron-only']);
  stageMacStage(repo, app);
  const archive = path.join(tmp, 'app.asar');
  await asar.createPackage(app, archive);
  const files = asar.listPackage(archive).map(file => file.replace(/^[/\\]+/, '').replace(/\\/g, '/'));
  const read = file => asar.extractFile(archive, path.normalize(file));
  const scenes = verifyMacStage(repo, files, read);
  assert.ok(scenes >= 14);
  assert.ok(files.includes('live-stage/integrations/host/syphon.cjs'));
  assert.throws(() => verifyMacStage(repo, [...files, 'live-stage/stage_gpu.node'], read), /Unexpected/);
  assert.throws(() => verifyMacStage(repo, files, file => file.endsWith('/model.js') ? Buffer.of(0) : read(file)), /modified/);
  assert.throws(() => verifyMacStage(repo, files.filter(name => !name.endsWith('/syphon.cjs')), read), /syphon\.cjs/);
});

test('Syphon packaging verifies the linked framework and rejects altered or missing resources', t => {
  const tmp = temporary(t);
  const tools = path.join(tmp, 'tools');
  const syphon = path.join(tools, 'syphon');
  const framework = path.join(syphon, 'Syphon.framework');
  const versions = path.join(framework, 'Versions');
  const addon = path.join(syphon, 'stage_syphon.node');
  fs.mkdirSync(path.join(versions, 'A/Resources'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'electron'));
  fs.writeFileSync(path.join(versions, 'A', 'Syphon'), 'framework');
  fs.writeFileSync(path.join(versions, 'A', 'Resources', 'default.metallib'), 'metal');
  fs.writeFileSync(path.join(syphon, 'Syphon-LICENSE.txt'), 'license');
  fs.writeFileSync(addon, 'addon');
  const links = new Map([
    [path.join(versions, 'Current'), 'A'],
    [path.join(framework, 'Syphon'), 'Versions/Current/Syphon'],
    [path.join(framework, 'Resources'), 'Versions/Current/Resources'],
  ]);
  if (process.platform === 'win32') {
    // Only simulate link targets on Windows. macOS CI verifies real framework links.
    t.mock.method(fs, 'readlinkSync', file => links.get(file));
  } else {
    for (const [link, target] of links) fs.symlinkSync(target, link);
  }
  writeManifest(tmp, tools);
  const verify = () => verifySyphon(tmp, file => fs.readFileSync(path.join(tmp, file)));
  assert.equal(verify().addon, addon);
  fs.writeFileSync(addon, 'altered');
  assert.throws(verify, /manifest/);
  fs.unlinkSync(addon);
  assert.throws(verify, /Missing Syphon/);
});
