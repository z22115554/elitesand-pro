'use strict';
// Build from the upstream BSD-licensed sources. No downloaded binary or
// machine-specific path belongs in the repository.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

const revision = 'f13dd7e56f01ab324f136d8832c2eb8e3d049880';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });
const output = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();

function build(dir) {
  assert.equal(process.platform, 'darwin');
  assert(['x64','arm64'].includes(process.arch));
  const arch = process.arch === 'x64' ? 'x86_64' : 'arm64';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-syphon-'));
  const repo = path.join(tmp, 'source');
  const headers = path.resolve(path.dirname(process.execPath), '../include/node');
  assert(fs.existsSync(path.join(headers, 'node_api.h')), 'Use the full Node.js distribution with headers');
  try {
    fs.mkdirSync(dir, { recursive: true });
    run('git', ['init', '-q', repo]);
    run('git', ['-C', repo, 'fetch', '--no-tags', '--depth=1',
      'https://github.com/Syphon/Syphon-Framework.git', revision]);
    assert.equal(output('git', ['-C', repo, 'rev-parse', 'FETCH_HEAD']), revision);
    run('git', ['-C', repo, 'checkout', '-q', '--detach', revision]);
    // Use the bundled Metal compiler when newer Xcode installs ship it as
    // an optional toolchain. This choice is local to this child process.
    const dev = '/Applications/Xcode_16.4.app/Contents/Developer';
    const env = fs.existsSync(dev) ? { ...process.env, DEVELOPER_DIR: dev } : process.env;
    run('xcodebuild', ['-quiet', '-project', 'Syphon.xcodeproj', '-target', 'Syphon',
      '-configuration', 'Release', 'CODE_SIGNING_ALLOWED=NO', 'ARCHS=' + arch,
      'ONLY_ACTIVE_ARCH=NO', 'MACOSX_DEPLOYMENT_TARGET=12.0', 'CONFIGURATION_BUILD_DIR=' + tmp, 'build'],
      { cwd: repo, env });
    const fw = path.join(dir, 'Syphon.framework');
    run('ditto', [path.join(tmp, 'Syphon.framework'), fw]);
    fs.copyFileSync(path.join(repo, 'License.txt'), path.join(dir,'Syphon-LICENSE.txt'));
    const compile = (file, test = false) => run('xcrun', ['clang++', '-std=c++17', '-fobjc-arc', '-O3',
      '-arch', arch, '-mmacosx-version-min=12.0', '-bundle', '-undefined', 'dynamic_lookup',
      '-I', headers, '-F', dir, ...(test ? ['-Wl,-rpath,' + dir] : []), '-Wl,-rpath,@loader_path',
      ...['Syphon','Foundation','Cocoa','Metal','IOSurface','CoreVideo'].flatMap(f => ['-framework', f]),
      ...(test ? ['-DSTAGE_TEST=1'] : []), path.join(__dirname, 'sender.mm'), '-o', file], {env});
    const addon = path.join(dir, 'stage_syphon.node');
    compile(addon);
    run('codesign', ['--force', '--sign', '-', '--timestamp=none', fw]);
    run('codesign', ['--force', '--sign', '-', '--timestamp=none', addon]);
    // The external test client is never put in the application tree or DMG.
    const keep = process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_TEMP;
    const probe = path.join(tmp, 'probe.node');
    compile(probe, true);
    run('codesign', ['--force', '--sign', '-', '--timestamp=none', probe]);
    run(process.execPath, [path.join(__dirname,'check.js'), addon, probe], { timeout: 90000 });
    if (keep) {
      const client = path.join(keep,'syphon-client');
      fs.mkdirSync(client,{recursive:true});
      run('ditto', [fw, path.join(client,'Syphon.framework')]);
      fs.copyFileSync(probe,path.join(client,'probe.node'));
    }
  } finally {
    fs.rmSync(tmp, {recursive:true, force:true});
  }
}
if (require.main === module) build(path.resolve(process.argv[2]));
module.exports = { build };
