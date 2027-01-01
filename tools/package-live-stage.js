#!/usr/bin/env node
'use strict';

// Windows desktop only. Live Stage has no standalone web server in the app.
// Stage exactly the files read by the two renderer pages and native host.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { gpuSourceId } = require('../live-stage/integrations/spout/gpu-source-id.cjs');
const { minifyInPlace, scanForSoundTouchFingerprint } = require('./build-production-bundles');

const NATIVE = ['build/stage_gpu.node', 'build/receiver.node', 'window-preview.exe'];
// Each extra camera on a performer loads the same build under a name of its own.
const TWINS = ['left', 'right', 'back'].map(view => `stage_gpu_${view}.node`);
const PAGES = ['index.html', 'obs.html'];
const HOST = [
  'integrations/obs/live-stage-clock.lua',
  'integrations/host/stage-gpu.cjs', 'integrations/host/gpu-preload.cjs', 'integrations/host/view-camera.cjs',
  'integrations/host/assets.cjs', 'integrations/host/control-main.cjs', 'integrations/host/monitor-windows.cjs',
  'integrations/host/role-stability.cjs', 'integrations/host/recovery.cjs', 'integrations/host/full-body.cjs', 'integrations/obs/desk.cjs',
  'integrations/spout/adjust.cjs', 'integrations/spout/paths.cjs', 'integrations/spout/quality.cjs',
];
const SHARED = new Set([
  'lyric-template-registry.js', 'jizura-pack-elitesand.js', 'lyric-template-jizura-original.js',
  'jizura-part-tables.js', 'lyric-template-jizura.js', 'font-picker.js',
]);

// The portable build has already merged public/js into page bundles and
// deleted the originals. Preserve the script order and keep private copies
// inside app.asar instead of exposing loose templates from the public server.
function rendererFiles(html) {
  const result = [];
  for (const [, ref] of html.matchAll(/<(?:link|script)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)) {
    if (ref.startsWith('data:')) continue;
    const url = new URL(ref, 'https://stage.invalid/');
    const key = url.pathname.slice(1);
    if (url.origin !== 'https://stage.invalid' || !/^[\w/-]+\.(?:js|css)$/.test(key)) {
      throw new Error('Unexpected Live Stage asset: ' + ref);
    }
    if (key.startsWith('public/js/')) {
      const file = key.substring('public/js/'.length);
      if (!SHARED.has(file)) throw new Error('Unregistered Live Stage shared script: ' + file);
      result.push('live-stage/shared/' + file);
    } else {
      result.push(key.startsWith('public/') ? key : 'live-stage/' + key);
    }
  }
  return result;
}

function nativeFiles(root) {
  const dir = path.join(root, 'live-stage/integrations/spout');
  const files = NATIVE.map(name => {
    const source = path.join(dir, name);
    if (!fs.existsSync(source) || !fs.lstatSync(source).isFile() || fs.statSync(source).size === 0) {
      throw new Error('Build the Live Stage native tools before packaging. Missing or empty: ' + source);
    }
    // Detect a stale local build without executing a native addon during packaging.
    if (name === 'build/stage_gpu.node' && !fs.readFileSync(source).includes(gpuSourceId(dir))) {
      throw new Error('stage_gpu.node does not match the Live Stage sources. Run live-stage/integrations/spout/build-native.cmd again and copy the rebuilt module into the packaging worktree.');
    }
    return { source, relative: 'live-stage-native/' + path.basename(name) };
  });
  return [...files, ...TWINS.map(name => ({ source: files[0].source, relative: 'live-stage-native/' + name }))];
}

function stageLiveStage(root, appStage, toolsStage, sourcemapOut) {
  const native = nativeFiles(root);
  const files = new Set(['LICENSES.txt', ...PAGES, ...HOST]);
  for (const name of PAGES) {
    for (const key of rendererFiles(fs.readFileSync(path.join(root, 'live-stage', name), 'utf8'))) {
      if (key.startsWith('live-stage/')) files.add(key.substring('live-stage/'.length));
      else if (!fs.existsSync(path.join(appStage, key))) throw new Error('Missing shared stage asset: ' + key);
    }
  }
  const scripts = [];
  for (const file of files) {
    const dest = path.join(appStage, 'live-stage', file);
    const source = file.startsWith('shared/') ? path.join(root, 'public/js', path.basename(file))
      : path.join(root, 'live-stage', file);
    if (!fs.lstatSync(source).isFile()) throw new Error('Not a regular Live Stage file: ' + source);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
    // Preserve the standalone Three.js notices and the bundled validator's
    // Apache license / third-party notices. Minification strips legal comments.
    const vendor = file === 'import/glb-worker.js' || file === 'import/three-gltf.js';
    if (!vendor && /\.c?js$/.test(file) && !/^engine\/(?:three\.js|singer\.js|stages\/[^/]+\/model\.js)$/.test(file)) {
      scripts.push(dest);
    }
  }
  minifyInPlace(scripts, { rootForRelPath: appStage, sourcemapOut });
  const hits = scanForSoundTouchFingerprint(scripts);
  if (hits.length) throw new Error('SoundTouch fingerprint in Live Stage: ' + hits[0].file);
  for (const {source, relative} of native) {
    const target = path.join(toolsStage, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  }
  return files.size;
}

function verifyLiveStage(files, resources, readAsar) {
  const included = new Set(files);
  function expect(file) {
    if (!included.has(file)) throw new Error('Missing Live Stage dependency in app.asar: ' + file);
  }
  const expected = new Set(['LICENSES.txt', ...HOST, ...PAGES].map(name => 'live-stage/' + name));
  for (const name of PAGES) {
    for (const ref of rendererFiles(readAsar('live-stage/' + name))) expected.add(ref);
  }
  for (const file of expected) {
    expect(file);
    const stage = /^live-stage\/engine\/stages\/([a-z0-9_-]+)\/model\.js$/.exec(file);
    if (stage) expect('public/img/live-stage/' + stage[1] + '.jpg');
  }
  for (const file of files) {
    if (file.startsWith('live-stage/') && path.extname(file) && !expected.has(file)) {
      throw new Error('Unexpected Live Stage artifact in app.asar: ' + file);
    }
  }
  for (const file of ['node_modules/ws/index.js', 'public/css/live-stage-ui.css']) expect(file);
  for (const image of ['obs-server', 'obs-source', 'obs-tools', 'vts-api', 'vts-spout']) {
    expect('public/img/live-stage/guide/' + image + '.png');
  }
  const panel = [...readAsar('public/index.html').matchAll(/src="\/js\/(panel(?:-\d+)?\.bundle\.js)"/g)]
    .map(([, name]) => readAsar('public/js/' + name)).join('\n');
  const app = panel.indexOf('// --- app-live-stage.js ---');
  if (app < 0 || panel.indexOf('// --- live-stage-ui.js ---') < app) {
    throw new Error('Live Stage app and UI must be bundled in that order.');
  }
  const manifest = readAsar('electron/packaged-resource-integrity.generated.js');
  const data = /module\.exports\s*=\s*Object\.freeze\((\{[\s\S]+\})\);/.exec(manifest);
  if (!data) throw new Error('Invalid external resource manifest.');
  const hashes = JSON.parse(data[1]).files;
  for (const name of [...NATIVE, ...TWINS]) {
    const relative = 'tools/live-stage-native/' + path.basename(name);
    const bytes = fs.readFileSync(path.join(resources, relative));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    if (!bytes.length || hashes?.[relative] !== hash) {
      throw new Error('Live Stage native file is empty, changed or missing from integrity manifest: ' + relative);
    }
  }
}

if (require.main === module) {
  const [appStage, toolsStage, sourcemapOut] = process.argv.slice(2);
  const root = path.resolve(__dirname, '..');
  if (appStage === '--check-native') {
    nativeFiles(root);
    require('./vocal-package').requireVocalSources(root);
  }
  else {
    const count = stageLiveStage(root, appStage, toolsStage, sourcemapOut);
    console.log('Staged Live Stage: ' + count + ' app files and ' + (NATIVE.length + 1) + ' native helpers');
  }
}

module.exports = { stageLiveStage, verifyLiveStage, rendererFiles, nativeFiles };
