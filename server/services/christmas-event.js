const { createSeasonalEvent } = require('./seasonal-event');

const CHRISTMAS_END = '2026-12-31T16:00:00Z';
// 1.3.3 先不開聖誕活動（使用者 2026-12-08 決定，還沒仔細處理）：true＝整組不載入、面板入口不出現、OBS 頁空白。
// 要開時改成 false。
const CHRISTMAS_HELD = true;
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
