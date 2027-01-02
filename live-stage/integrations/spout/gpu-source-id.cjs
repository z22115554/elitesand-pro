'use strict';

// Release worktrees receive stage_gpu.node separately from Git. Keep the
// build's source identity inside the module so copying it needs no sidecar.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function gpuSourceId(dir) {
  const hash = createHash('sha256');
  for (const name of ['gpu.cpp', 'receiver.cpp', 'adapter.h', 'pgm-output.h', 'build-native.cmd']) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
    hash.update(name + '\0' + text + '\0');
  }
  return 'elitesand-stage-gpu-v1-' + hash.digest('hex');
}

if (require.main === module) console.log(gpuSourceId(__dirname));
module.exports = { gpuSourceId };
