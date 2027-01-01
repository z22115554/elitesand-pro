'use strict';

const express = require('express');
const multer = require('multer');
const requirePin = require('../../middleware/require-pin');
const store = require('../../services/alert-designs');

const errors = {
  CONFLICT: [409, '模板已從其他視窗更新'],
  DESIGN_IN_USE: [409, '目標或活動仍在使用這份模板'],
  INVALID_RULE: [400, '通知觸發條件不正確'],
  INVALID_DESIGN: [400, '通知模板設定不正確'],
  BAD_ASSET: [400, '不支援的素材格式或尺寸'],
  BAD_PACKAGE: [400, '通知模板檔案無效或缺少素材'],
  NOT_FOUND: [404, '找不到通知模板或素材'],
  MISSING_ASSET: [404, '通知模板的素材遺失或已變更'],
  ASSET_IN_USE: [409, '仍有通知模板使用這份素材'],
  LIMIT_EXCEEDED: [413, '超過通知模板或素材容量上限'],
  BUSY: [429, '素材處理中，請稍後重試'],
  STORE_UNAVAILABLE: [500, '無法讀寫本機通知模板'],
};
function fail(res, code) {
  const [status, error] = errors[code];
  return res.status(status).json({ code, error });
}

function handle(fn) {
  return async (req, res) => {
    try {
      const result = await fn(req);
      if (Buffer.isBuffer(result)) return res.attachment('template.esalert').type('application/zip').send(result);
      return res.json(result);
    } catch (error) {
      return fail(res, error instanceof store.DesignError ? error.code : 'STORE_UNAVAILABLE');
    }
  };
}

// 素材、備份與大型模板都在記憶體中驗證，避免併發佔滿直播用的記憶體。
let pending = 0;
function reserve(req, res, next) {
  if (pending >= 2) return fail(res, 'BUSY');
  pending++;
  res.once('close', () => { pending--; });
  next();
}

// 只掛在儲存端點，先檢查 PIN 再解析，多留 1 KiB 給 apply 與請求外層欄位。
const readJson = express.json({ limit: store.MAX_JSON + 1024, inflate: false });
function parseDesign(req, res, next) {
  reserve(req, res, () => readJson(req, res, error => {
    if (error?.type === 'entity.too.large') return fail(res, 'LIMIT_EXCEEDED');
    next(error);
  }));
}

function receive(limit, badFile) {
  const read = multer({ storage: multer.memoryStorage(), limits: { files: 1, fields: 0, fileSize: limit + 1 } }).single('file');
  return (req, res, next) => read(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE' || req.file?.size > limit) return fail(res, 'LIMIT_EXCEEDED');
    if (error || !req.file?.size) return fail(res, badFile);
    next();
  });
}

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.get('/', requirePin, reserve, handle(() => ({
  rules: [], ...store.list(), pieceEditing: true, keyframes: true, composition: true, animationTools: true, studio: true,
})));
router.post('/', requirePin, handle(req => {
  const result = store.save(req.body);
  // Local recovery snapshots, imports and preview requests do not use this route.
  try { require('../../services/usage-telemetry').recordFeature('alert_design'); } catch (_) { /* optional */ }
  return result;
}));
router.post('/activate', requirePin, reserve, handle(req => store.activate(req.body)));
router.post('/rules', requirePin, reserve, handle(req => store.updateRules(req.body)));
router.delete('/:id', requirePin, reserve, handle(req => store.remove(req.params.id)));
router.post('/asset', requirePin, reserve, receive(store.MAX_FILE, 'BAD_ASSET'), handle(req => store.upload(req.file.buffer)));
router.delete('/asset/:asset', requirePin, reserve, handle(req => store.removeAsset(req.params.asset)));
router.get('/:id/export', requirePin, reserve, handle(req => store.exportPackage(req.params.id)));
router.post('/import', requirePin, reserve, receive(store.MAX_ARCHIVE, 'BAD_PACKAGE'), handle(req => store.importPackage(req.file.buffer)));

// 與原有立繪相同，OBS 讀取素材用 requireMediaAccess。sendFile 支援影音的 Range 讀取。
function sendMedia(req, res) {
  let media;
  try { media = store.verifiedMedia(req.params.asset); } catch (_) { /* 檔案遺失 */ }
  if (!media) return res.status(404).end();
  res.set('Content-Type', media.type);
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cross-Origin-Resource-Policy', 'same-origin');
  res.set('Cache-Control', 'private, no-cache');
  res.sendFile(media.file, (error) => {
    if (error && !res.headersSent) res.status(error.statusCode === 416 ? 416 : 404).end();
  });
}

module.exports = router;
module.exports.sendMedia = sendMedia;
module.exports.parseDesign = parseDesign;
