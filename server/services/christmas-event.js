const { createSeasonalEvent } = require('./seasonal-event');

const CHRISTMAS_END = '2026-12-31T16:00:00Z';
// 1.3.4 開啟聖誕活動（1.3.3 先不開）：false＝整組載入、面板入口出現、OBS 頁正常。
// 要暫緩時改回 true。
const CHRISTMAS_HELD = false;
const styles = ['bauble', 'stocking', 'gingerbread', 'gift', 'snowflake'];

function createChristmasEvent(options = {}) {
  return createSeasonalEvent({
    fileName: 'christmas-event.json',
    label: '聖誕活動',
    logTag: 'ChristmasEvent',
    endsAt: CHRISTMAS_END,
    styles,
    defaultTiers: { bauble: 1, stocking: 100, gingerbread: 300, gift: 500, snowflake: 1000 },
    defaults: { title: '', doneText: '', goal: 5000, base: 0 },
    scaleKeys: ['ornamentScale', 'treeScale'],
    acceptOrders: true,
    styleByAmount: true,
    ...options,
  });
}

module.exports = { createChristmasEvent, CHRISTMAS_END, CHRISTMAS_HELD };
