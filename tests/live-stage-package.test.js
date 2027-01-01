'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const asar = require('@electron/asar');
const { bundlePage } = require('../tools/build-production-bundles');
const { writeManifest } = require('../tools/write-packaged-resource-integrity');
const { stageLiveStage, nativeFiles, rendererFiles, verifyLiveStage } = require('../tools/package-live-stage');
const { gpuSourceId } = require('../live-stage/integrations/spout/gpu-source-id.cjs');

function folder(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'es-stage-pack-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  return root;
}

function write(file, data) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, data);
}

test('desktop package stages the two isolated renderers, bundle dependencies and authenticated native files', async t => {
  const root = folder(t);
  const app = path.join(root, 'app');
  const tools = path.join(root, 'tools');
  const source = (name, data) => write(path.join(root, 'live-stage', name), data);
  source('index.html', '<script src="../../../public/js/font-picker.js"></script><script src="engine.js"></script><script src="engine/stages/shore/model.js"></script>' +
    '<link rel="stage-worker" href="import/glb-worker.js"><script src="import/three-gltf.js"></script><script src="import/glb-loader.js"></script>');
  const imported = name => fs.readFileSync(path.join(__dirname, '../live-stage/import', name), 'utf8');
  for (const name of ['glb-worker.js', 'three-gltf.js', 'glb-loader.js']) source('import/' + name, imported(name));
  source('obs.html', '<script src="integrations/obs/pgm.js"></script>');
  source('engine/stages/shore/model.js', 'window.model = {};');
  write(path.join(app, 'public/img/live-stage/shore.jpg'), 'image');
  source('engine.js', 'window.initStage = function() {};');
  source('integrations/obs/pgm.js', 'window.output = true;');
  source('integrations/obs/live-stage-clock.lua', '-- optional OBS clock');
  source('integrations/host/stage-gpu.cjs', 'module.exports = {};');
  source('integrations/host/gpu-preload.cjs', 'require("electron");');
  for (const file of ['spout/adjust', 'spout/paths', 'spout/quality', 'obs/desk',
    'host/assets', 'host/view-camera', 'host/control-main', 'host/monitor-windows', 'host/recovery', 'host/full-body', 'host/role-stability']) {
    source('integrations/' + file + '.cjs', 'module.exports = {};');
  }
  source('integrations/host/test-server.cjs', 'fixture');
  source('LICENSES.txt', 'license text');
  source('integrations/spout/window-preview.cpp', 'source');
  source('integrations/spout/display.json', 'private');
  source('integrations/spout/build/temp.obj', 'object');
  source('output/report.js', 'fixture');
  write(path.join(root, 'public/js/font-picker.js'), 'window.fontPicker = {};');
  assert.throws(() => nativeFiles(root), /stage_gpu.node/);
  for (const name of ['build/stage_gpu.node', 'build/receiver.node', 'window-preview.exe']) {
    source('integrations/spout/' + name, 'fixture-' + name);
  }
  const dir = path.join(root, 'live-stage/integrations/spout');
  for (const name of ['gpu.cpp', 'adapter.h', 'pgm-output.h', 'build-native.cmd']) write(path.join(dir, name), name + '\r\n');
  assert.throws(() => nativeFiles(root), /stage_gpu\.node does not match/);
  write(path.join(dir, 'build/stage_gpu.node'), 'fixture\0' + gpuSourceId(dir) + '\0');
  for (const name of ['gpu.cpp', 'adapter.h', 'pgm-output.h', 'build-native.cmd']) {
    write(path.join(dir, name), 'changed\n');
    assert.throws(() => nativeFiles(root), /stage_gpu\.node does not match/);
    // A separate packaging checkout may use LF even if MSVC saw CRLF.
    write(path.join(dir, name), name + '\n');
    const native = nativeFiles(root);
    assert.equal(native.length, 6);
    // Each extra camera runs the very same build under a file name of its own.
    assert.ok(native.slice(3).every(file => file.source === native[0].source));
    assert.deepEqual(native.slice(3).map(file => file.relative), ['left', 'right', 'back'].map(view => `live-stage-native/stage_gpu_${view}.node`));
  }
  write(path.join(app, 'node_modules/ws/index.js'), 'module.exports = {};');
  write(path.join(app, 'public/css/live-stage-ui.css'), 'body{}');
  for (const name of ['obs-server', 'obs-source', 'obs-tools', 'vts-api', 'vts-spout']) {
    write(path.join(app, 'public/img/live-stage/guide', name + '.png'), 'guide');
  }
  const js = path.join(app, 'public/js');
  write(path.join(js, 'app-live-stage.js'), 'window.LiveStageApp = {};');
  write(path.join(js, 'live-stage-ui.js'), 'window.LiveStageApp.open();');
  const html = path.join(app, 'public/index.html');
  write(html, '<script src="/js/app-live-stage.js"></script><script src="/js/live-stage-ui.js"></script>');
  write(html, bundlePage(html, js, {bundleName: 'panel', consumed: new Set()}).html);

  stageLiveStage(root, app, tools);
  fs.mkdirSync(path.join(app, 'electron'));
  const result = writeManifest(app, tools);
  assert.equal(result.count, 6);
  const archive = path.join(root, 'app.asar');
  await asar.createPackage(app, archive);
  const files = asar.listPackage(archive).map(file => file.replace(/^[/\\]+/, '').replace(/\\/g, '/'));
  const read = key => asar.extractFile(archive, path.normalize(key)).toString('utf8');
  verifyLiveStage(files, root, read);
  for (const name of ['glb-worker.js', 'three-gltf.js']) {
    assert.equal(read('live-stage/import/' + name), imported(name), 'offline vendor notices survive packaging');
  }
  assert.match(read('live-stage/import/glb-worker.js'), /Apache License/);
  assert.match(read('live-stage/import/glb-worker.js'), /Dart SDK/);
  assert.ok(files.includes('live-stage/import/glb-loader.js'));
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('glb-worker.js')), root, read), /glb-worker\.js/);
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('/vts-api.png')), root, read), /vts-api/);
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('/shore.jpg')), root, read), /shore\.jpg/);
  assert.ok(files.includes('live-stage/integrations/spout/quality.cjs'));
  assert.equal(read('live-stage/integrations/obs/live-stage-clock.lua'), '-- optional OBS clock');
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('live-stage-clock.lua')), root, read), /live-stage-clock\.lua/);
  assert.ok(files.includes('live-stage/shared/font-picker.js'));
  assert.ok(!files.includes('public/js/font-picker.js'));
  assert.ok(!files.includes('live-stage/integrations/host/test-server.cjs'));
  assert.throws(() => verifyLiveStage([...files, 'live-stage/private.json'], root, read), /Unexpected/);
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('assets.cjs')), root, read), /assets.cjs/);
  assert.ok(!files.some(file => /\.(?:node|cmd|exe|cpp|obj|json)$|report\.js$/.test(file)));
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('pgm.js')), root, read), /pgm.js/);
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('font-picker.js')), root, read), /shared/);
  assert.throws(() => verifyLiveStage(files.filter(s => !s.endsWith('ws/index.js')), root, read), /ws/);
  for (const view of ['left', 'right', 'back']) {
    const twin = path.join(tools, `live-stage-native/stage_gpu_${view}.node`), built = fs.readFileSync(twin);
    write(twin, 'changed');
    assert.throws(() => verifyLiveStage(files, root, read), new RegExp('stage_gpu_' + view));
    write(twin, built);
  }
  write(path.join(tools, 'live-stage-native/receiver.node'), 'changed');
  assert.throws(() => verifyLiveStage(files, root, read), /integrity manifest/);
});

test('actual desktop entry and renderer references are covered by production packaging', () => {
  const root = path.resolve(__dirname, '..');
  const read = name => fs.readFileSync(path.join(root, name), 'utf8');
  const panel = read('public/index.html');
  assert.match(panel, /href="\/css\/live-stage-ui\.css"/);
  assert.match(panel, /src="\/js\/app-live-stage\.js"[\s\S]+src="\/js\/live-stage-ui\.js"/);
  for (const name of ['index.html', 'obs.html']) {
    for (const key of rendererFiles(read('live-stage/' + name))) {
      const file = key.replace(/^live-stage\/shared\//, 'public/js/');
      assert.ok(fs.existsSync(path.join(root, file)), file);
    }
  }
  const gallery = read('public/js/live-stage-ui.js');
  const models = fs.readdirSync(path.join(root, 'live-stage/engine/stages'), {withFileTypes:true}).filter(d => d.isDirectory());
  assert.ok(models.length >= 13);
  for (const {name} of models) {
    assert.ok(gallery.includes("'" + name + "'"), name);
    const jpg = fs.readFileSync(path.join(root, 'public/img/live-stage', name + '.jpg'));
    assert.equal(jpg.readUInt16BE(0), 0xffd8);
  }
  const installer = read('tools/build-installer.ps1');
  assert.match(installer, /package-live-stage\.js/);
  assert.match(installer, /\$StageBuild \$AppStage[\s\S]+write-packaged-resource-integrity\.js/);
  assert.throws(() => rendererFiles('<script src="../../../public/js/other.js"></script>'), /Unregistered/);
});
