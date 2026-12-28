/**
 * API：客製歌詞模板（匯入、更新、移除、開發者模式）。掛在 /api/custom-templates。
 *
 * 權限：
 *   - 會改變安裝狀態的路由一律走 requirePin（內含 requireControlAccess：本機或已配對的控制裝置，
 *     有設 PIN 時還要 PIN）。OBS 來源頁用的 Source Token 不是控制權限，裝不了也刪不了。
 *   - 開發者模式會讓伺服器提供本機任意資料夾裡（白名單類型）的檔案，所以只接受本機面板
 *     （loopback）開關與設定資料夾，區網裝置就算有 PIN 也不行。
 *   - 全域的跨站防護（server/index.js：Sec-Fetch-Site／Origin）對這裡的 POST/DELETE 同樣生效。
 */
'use strict';

const express = require('express');
const multer = require('multer');
const requirePin = require('../../middleware/require-pin');
const { getClientAddress, isLoopbackAddress } = require('../../utils/pin-setup-policy');
const { LIMITS, PACKAGE_EXTENSION } = require('../../services/custom-template-package');

function createCustomTemplatesRouter({ store, onRemoved = () => {}, onInstalled = () => {} }) {
  const router = express.Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: LIMITS.packageBytes, files: 1, fields: 4 },
  });

  function loopbackOnly(req, res, next) {
    if (isLoopbackAddress(getClientAddress(req))) return next();
    return res.status(403).json({ ok: false, code: 'DEV_LOCAL_ONLY' });
  }

  router.get('/', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, templates: store.listInstalled(), dev: isLoopbackAddress(getClientAddress(req)) ? store.getDevState() : null,
      ...(store.indexReadUnavailable?.() ? { indexReadUnavailable: true } : {}) });
  });

  router.post('/inspect', requirePin, (req, res) => {
    upload.single('package')(req, res, (err) => {
      if (err) {
        const code = err.code === 'LIMIT_FILE_SIZE' ? 'PACKAGE_TOO_LARGE' : 'UPLOAD_FAILED';
        return res.status(400).json({ ok: false, code, params: { maxMb: LIMITS.packageBytes / 1048576 } });
      }
      if (!req.file) return res.status(400).json({ ok: false, code: 'PACKAGE_EMPTY' });
      const name = String(req.file.originalname || '').toLowerCase();
      if (!name.endsWith(PACKAGE_EXTENSION) && !name.endsWith('.zip')) {
        return res.status(400).json({ ok: false, code: 'PACKAGE_WRONG_EXTENSION' });
      }
      const result = store.inspect(req.file.buffer);
      if (!result.ok) return res.status(result.code === 'INDEX_READ_UNAVAILABLE' ? 503 : 400).json({ ok: false, code: result.code, params: result.params || {} });
      return res.json(result);
    });
  });

  router.post('/install', requirePin, (req, res) => {
    const result = store.install(req.body && req.body.token);
    if (!result.ok) return res.status(result.code === 'INDEX_READ_UNAVAILABLE' ? 503 : 400).json(result);
    onInstalled(result.id);
    // 匿名統計（EULA §7.9(b)，2.4.0 起）：只記「今天匯入過客製模板」，不送模板 ID 或名稱
    try { require('../../services/usage-telemetry').recordFeature('custom_template_import'); } catch (_) { /* 不影響安裝 */ }
    return res.json({ ...result, templates: store.listInstalled() });
  });

  router.delete('/:id', requirePin, (req, res) => {
    const result = store.remove(String(req.params.id || ''));
    if (!result.ok) return res.status(result.code === 'INDEX_READ_UNAVAILABLE' ? 503 : 404).json(result);
    onRemoved(result.id);
    return res.json({ ...result, templates: store.listInstalled() });
  });

  router.post('/dev', loopbackOnly, requirePin, (req, res) => {
    const body = req.body || {};
    const result = store.setDevMode({ enabled: body.enabled === true, folder: body.folder });
    if (!result.ok) return res.status(400).json(result);
    return res.json({ ...result, templates: store.listInstalled() });
  });

  router.post('/dev/reload', loopbackOnly, requirePin, (req, res) => {
    const result = store.reloadDev();
    if (!result.ok) return res.status(400).json(result);
    return res.json({ ...result, templates: store.listInstalled() });
  });

  return router;
}

/** 動態 script 用：把資料安全地嵌成 JS 字面值（不會被 </script> 或 U+2028 截斷）。 */
function jsLiteral(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** /custom-templates/registry.js：控制面板與手機遙控器用，同步註冊可以選的客製模板。 */
function registryScript(store) {
  const list = store.listInstalled();
  return `(function(){'use strict';
var list=${jsLiteral(list)};
window.ElitesandCustomTemplateList=list;
var D=window.LyricTemplateDefaults,S=window.CustomTemplateSchema;
if(!D||!D.registerCustomTemplate||!S)return;
list.forEach(function(t){if(!t.loadable||t.shadowedByDev)return;D.registerCustomTemplate(t.id,S.templateOverrides(t),{positionable:t.inherits.indexOf('position')>=0});});
})();\n`;
}

/** /custom-templates/runtime.js：歌詞頁（OBS 與面板預覽）用，告訴轉接層要載入哪些模板。 */
function runtimeScript(store) {
  return `window.ElitesandCustomTemplateRuntime=${jsLiteral(store.runtimeList())};\n`;
}

module.exports = { createCustomTemplatesRouter, registryScript, runtimeScript, jsLiteral };
