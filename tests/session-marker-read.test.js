'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const modulePath = require.resolve('../server/services/session-marker');

// Use ordinary Node, not the test runner's injected watch arguments.
function run(t, previous, actions = ['start']) {
  const options = testMarker(t, previous);
  const env = { ...process.env, ELITESAND_DISABLE_CRASH_DETECT: '0', ELITESAND_LOGS_DIR: path.dirname(options.file) };
  const program = `
    const { markStarted, markClean } = require(process.argv[1]);
    const options = { file: process.argv[2], version: '1.3.3', now: () => 10000 };
    const reply = JSON.parse(process.argv[3]).map(action => action === 'clean'
      ? markClean('parent-message', options) : markStarted(options));
    console.log(JSON.stringify(reply));
  `;
  const output = execFileSync(process.execPath, ['-e', program, modulePath, options.file, JSON.stringify(actions)], { env, encoding: 'utf8' });
  return { states: JSON.parse(output.trim().split('\n').at(-1)), marker: JSON.parse(fs.readFileSync(options.file, 'utf8')) };
}

function testMarker(t, previous) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-marker-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, '.session-marker');
  fs.writeFileSync(file, JSON.stringify(previous));
  return { file, version: '1.3.3', now: () => 10000 };
}

test('無法辨識的舊標記不回報閃退，這輪重新建立啟動標記', t => {
  for (const previous of [[], {}, { clean: 'false' }]) {
    const { states: [state], marker } = run(t, previous);
    assert.equal(state.wasClean, true);
    assert.equal(state.firstRun, true);
    assert.equal(marker.startedAt, 10000);
  }
});

test('異常結束的標記若只有時間損毀，仍正常啟動並保留異常結束判定', t => {
  for (const startedAt of ['not a date', 8640000000000001, null]) {
    const { states: [state], marker } = run(t, { clean: false, startedAt, version: '1.3.3' });
    assert.equal(state.wasClean, false);
    assert.equal(state.previousStartedAt, null);
    assert.equal(marker.startedAt, 10000);
  }
});

test('正常結束、同版異常結束及安裝升級仍維持不同判定', t => {
  const { states: [upgraded, crashed, written, clean] } = run(t, { clean: false, startedAt: 5000, version: '1.3.2' }, ['start', 'start', 'clean', 'start']);
  assert.equal(upgraded.upgraded, true);
  assert.equal(upgraded.wasClean, true);
  assert.equal(upgraded.previousStartedAt, 5000);
  assert.equal(crashed.wasClean, false);
  assert.equal(written, true);
  assert.equal(clean.previousCleanlyClosed, true);
  assert.equal(clean.previousReason, 'parent-message');
});
