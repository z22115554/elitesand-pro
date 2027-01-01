'use strict';

// 1.3.4 開啟聖誕活動：開關關掉後，伺服器載入整組功能，面板問的時候回 ok、入口打開。
// 活動截止 2026-12-31T16:00:00Z；截止後 isActive() 會變 false、入口改顯示「已結束」，
// 那是活動結束的正常狀態，不是開關壞掉——到期要改回暫緩或歸檔時，連同這個測試一起改。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('聖誕活動已開啟：開關是關著的，伺服器載入真活動、socket 註冊、面板入口打開', () => {
  const { createChristmasEvent, CHRISTMAS_END, CHRISTMAS_HELD } = require('../server/services/christmas-event');
  assert.equal(CHRISTMAS_HELD, false, '1.3.4 開啟聖誕活動；要暫緩時才改回 true，並一起改這個測試');

  // 開關關掉時，server/index.js 傳給 socket 的就是真的聖誕活動，不是 null。
  const server = read('server/index.js');
  assert.match(server, /christmasEvent: CHRISTMAS_HELD \? null : christmasEvent,/);
  // 真活動的啟用窗口：活動期間內是啟用的，截止後就結束（用固定時間斷言，不隨今天日期漂移）。
  const event = createChristmasEvent();
  assert.equal(event.isActiveAt(Date.parse('2026-12-20T00:00:00Z')), true, '活動期間內應為啟用');
  assert.equal(event.isActiveAt(Date.parse('2027-01-02T00:00:00Z')), false, '截止後應為結束');
  assert.equal(event.EVENT_END, Date.parse(CHRISTMAS_END));
  assert.equal(event.snapshot().endsAt, new Date(CHRISTMAS_END).toISOString());

  // socket：真活動在時註冊整組 christmas:* 事件；平安夜已關閉；暫緩用的「回沒開」替身只在沒活動時才註冊。
  const socket = read('server/routes/socket-handler.js');
  assert.match(socket, /registerChristmas\?\.\(io, socket\);/);
  assert.match(socket, /if \(christmasEvent\) seasonalOverlays\.set\('christmas', christmasEvent\);/);
  assert.match(socket, /const CHRISTMAS_CANDLE_ENABLED = false;/, '平安夜已關閉');
  assert.match(socket, /if \(CHRISTMAS_CANDLE_ENABLED && socket\.clientType === 'controller' && christmasEvent\?\.isActive\(\)\) \{/);
  assert.match(socket, /if \(!christmasEvent && socket\.clientType === 'controller'\) \{\s*\n[^\n]*\n\s*socket\.on\('christmas:get', \(_data, ack\) => \{ if \(typeof ack === 'function'\) ack\(\{ ok: false, held: true \}\); \}\);/,
    '暫緩替身只在沒活動時註冊，開關關掉後不應走到這條路');
  assert.match(read('public/index.html'), /aria-labelledby="christmas-candle-title"[^>]*hidden/, '平安夜卡片應隱藏');
  assert.match(read('public/index.html'), /id="christmas-nekolive-shortcut"[^>]*hidden/, '新增斗內卡應內建 NekoLive 快捷連線列');

  // NekoLive 斗內接進聖誕記帳：活動啟用時 onCampaignDonation 掛上 addChristmasDonation，
  // isEnabled 在活動進行中回 true，輪詢才會跑。
  assert.match(server, /onCampaignDonation: christmasEvent\.isActive\(\) \? socketApi\.addChristmasDonation : null,/);
  assert.match(server, /isEnabled: \(\) => christmasEvent\.isActive\(\) \|\| !!overlayShow\.getSettings\(\)\.donations\?\.enabled \|\| audience\.needs\('donation'\),/);
  assert.match(socket, /addChristmasDonation\(event\) \{\s*\n\s*const result = christmasEvent\.addOrder\(event\);/);

  // 面板：伺服器回 ok 才打開入口；聖誕入口預設藏著，由 setAvailable 在執行時打開。
  const panel = read('public/js/app-seasonal-event.js');
  assert.match(panel, /if \(!result\?\.ok\) return;\s*\n\s*setAvailable\(true\);/, '回覆不是 ok 時，面板不打開入口');
  assert.match(panel, /if \(result\?\.inactive\) \{ setAvailable\(false\); return; \}/, '活動結束時，面板標示已結束');
  assert.match(read('public/index.html'), /data-nav="christmas"[^>]*hidden/, '聖誕的入口預設是藏著的，由面板在確認開啟後打開');
});
