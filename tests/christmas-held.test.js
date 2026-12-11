'use strict';

// 1.3.3 先不開聖誕活動：開關打開時，伺服器不載入整組功能，面板問的時候直接回「沒開」。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('聖誕活動暫緩：開關是開著的，伺服器給替身、socket 不註冊、面板問了回「沒開」', () => {
  const { CHRISTMAS_HELD } = require('../server/services/christmas-event');
  assert.equal(CHRISTMAS_HELD, true, '1.3.3 不帶聖誕活動；要開時才改成 false，並一起改這個測試');
  const server = read('server/index.js');
  assert.match(server, /const christmasEvent = CHRISTMAS_HELD\s*\n\s*\? Object\.freeze\(\{ isActive: \(\) => false/);
  assert.match(server, /christmasEvent: CHRISTMAS_HELD \? null : christmasEvent,/);
  const socket = read('server/routes/socket-handler.js');
  assert.match(socket, /if \(!christmasEvent && socket\.clientType === 'controller'\) \{\s*\n[^\n]*\n\s*socket\.on\('christmas:get', \(_data, ack\) => \{ if \(typeof ack === 'function'\) ack\(\{ ok: false, held: true \}\); \}\);/);
  const panel = read('public/js/app-seasonal-event.js');
  assert.match(panel, /if \(!result\?\.ok\) return;\s*\n\s*setAvailable\(true\);/, '回覆不是 ok 時，面板不打開入口');
  assert.match(read('public/index.html'), /data-nav="christmas"[^>]*hidden/, '聖誕的入口預設是藏著的');
});
