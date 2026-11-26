/**
 * NekoLive 連結：開始授權、查狀態、解除連結都要 PIN；
 * 回呼是主播自己的瀏覽器從 NekoLive 跳回來的（帶不了 PIN），靠一次性、10 分鐘內有效的 state 防偽。
 */
'use strict';

const express = require('express');
const requirePin = require('../middleware/require-pin');
const { createLogger } = require('../utils/logger');
const { CALLBACK_PATH } = require('../services/nekolive-service');

const log = createLogger('NekoLiveAuth');

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function resultPage(ok, message) {
  const title = ok ? '已連結 NekoLive' : '連結 NekoLive 失敗';
  const sub = ok ? 'NekoLive connected. You can close this tab and go back to Elitesand Pro.' : 'NekoLive connection failed. Go back to Elitesand Pro and try again.';
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#16130f;color:#ece6dc;font:15px/1.6 system-ui,sans-serif}main{max-width:28rem;padding:2rem;border:1px solid #3a332a;border-radius:3px}h1{font-size:1.15rem;margin:0 0 .5rem;color:${ok ? '#e8b04a' : '#e07a5f'}}p{margin:.25rem 0;color:#b9b0a3}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p><p>${escapeHtml(sub)}</p></main></body></html>`;
}

module.exports = function createNekoliveAuthRouter(nekolive, { getPort }) {
  const router = express.Router();

  router.get('/api/nekolive/status', requirePin, (_req, res) => {
    res.json(nekolive.status());
  });

  router.post('/api/nekolive/authorize', requirePin, (_req, res) => {
    try {
      res.json(nekolive.beginAuthorization(getPort()));
    } catch (error) {
      res.status(400).json({ error: error.message, code: error.code || 'error' });
    }
  });

  router.post('/api/nekolive/disconnect', requirePin, async (_req, res) => {
    try {
      res.json(await nekolive.disconnect());
    } catch (error) {
      log.warn(`解除 NekoLive 連結失敗：${error.message}`);
      res.status(500).json({ error: error.message });
    }
  });

  router.get(CALLBACK_PATH, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await nekolive.completeAuthorization({ code: req.query.code, state: req.query.state, error: req.query.error });
      res.type('html').send(resultPage(true, '可以關掉這個分頁，回到聲嶼。'));
    } catch (error) {
      log.warn(`NekoLive 授權回呼失敗：${error.code || ''} ${error.message}`);
      res.status(400).type('html').send(resultPage(false, error.message));
    }
  });

  return router;
};
