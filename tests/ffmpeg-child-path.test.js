'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { safeRemove } = require('../server/utils/safe-remove');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const config = require('../server/utils/load-config');
const { withFfmpegOnPath } = require('../server/services/ffmpeg-provider');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-ffmpeg-path-order-'));
  const selected = path.join(dir, 'selected');
  const earlier = path.join(dir, 'older tool');
  fs.mkdirSync(selected);
  fs.mkdirSync(earlier);
  const executable = path.join(selected, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const before = config.ffmpegPath;
  t.after(() => {
    config.ffmpegPath = before;
    safeRemove(dir);
  });
  fs.writeFileSync(executable, '', { mode: 0o755 });
  config.ffmpegPath = executable;
  return { dir, selected, earlier, executable };
}

test('the selected FFmpeg path moves ahead of an older binding even when it is already listed', t => {
  const f = fixture(t);
  const other = path.join(f.dir, 'other');
  const input = [f.earlier, other, f.selected, path.join(f.selected, 'nested') + path.sep + '..'].join(path.delimiter);
  const env = { Path: input, PYTHONUTF8: '1' };
  const child = withFfmpegOnPath(env);
  assert.deepEqual(child, { Path: [f.selected, f.earlier, other].join(path.delimiter), PYTHONUTF8: '1' });
  assert.deepEqual(env, { Path: input, PYTHONUTF8: '1' });
  assert.deepEqual(withFfmpegOnPath(child), child);
});

test('a missing or already leading selected directory still yields one preferred entry', t => {
  const f = fixture(t);
  const expected = [f.selected, f.earlier].join(path.delimiter);
  assert.equal(withFfmpegOnPath({ PATH: f.earlier }).PATH, expected);
  assert.equal(withFfmpegOnPath({ PATH: expected }).PATH, expected);
  assert.equal(withFfmpegOnPath({ PYTHONUTF8: '1' }).PATH, f.selected);
});

test('a real child process resolves both preferred tools, not the earlier broken pair', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t);
  for (const tool of ['ffmpeg', 'ffprobe']) {
    fs.writeFileSync(path.join(f.selected, tool), '#!/bin/sh\nprintf "selected\\n"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(f.earlier, tool), '#!/bin/sh\nexit 23\n', { mode: 0o755 });
  }
  const input = [f.earlier, f.selected].join(path.delimiter);
  const env = withFfmpegOnPath({ PATH: input });
  for (const tool of ['ffmpeg', 'ffprobe']) {
    const result = spawnSync(tool, ['-version'], { env, encoding: 'utf8', timeout: 2000 });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, tool);
    assert.equal(result.stdout.trim(), 'selected', tool);
  }
});
