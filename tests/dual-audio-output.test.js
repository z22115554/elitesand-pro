'use strict';
// 雙路音訊的觀眾／串流路不可用 <audio srcObject=MediaStream> 播：Chromium 把它當即時通話音訊，
// Windows 視為「通訊活動」，預設把電腦其他聲音降低 80%（使用者實測：開聲嶼、播歌時其他聲音變小，
// 把 Windows 通訊設定改成「不執行任何動作」就沒事）。改用第二個 AudioContext 播。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-playback.js'), 'utf8');

test('雙路音訊的串流路不經 <audio srcObject> 播放', () => {
  assert.doesNotMatch(source, /\.srcObject\s*=/, '任何 MediaStream 都不要接到 <audio> 播放');
  assert.match(source, /dualStreamAudioEl = createDualStreamOutput\(dualStreamMediaDest\.stream\)/);
});

test('串流路輸出用 AudioContext，介面跟 <audio> 相容，起不來會丟錯不卡住', () => {
  const start = source.indexOf('function createDualStreamOutput(');
  assert.ok(start > 0);
  const body = source.slice(start, source.indexOf('function ensureDualAudioRouting(', start));
  assert.match(body, /new Ctx\(\{ latencyHint: 'interactive' \}\)/);
  assert.match(body, /createMediaStreamSource\(stream\)\.connect\(ctx\.destination\)/);
  for (const name of ['paused', 'sinkId', 'setSinkId', 'play', 'pause']) assert.match(body, new RegExp(`\\b${name}\\b`), `缺 ${name}`);
  assert.match(body, /Promise\.race\(\[ctx\.resume\(\)/, 'resume 要有逾時');
  assert.match(body, /ctx\.state !== 'running'\) throw/, '沒跑起來要丟錯，讓下一次播歌重試');
});
