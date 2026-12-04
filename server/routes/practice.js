'use strict';

const { createPracticeGuideService, PracticeGuideError } = require('../services/practice-guide-service');
const { createLogger } = require('../utils/logger');
const log = createLogger('Practice');

function createPracticeRouter(options = {}) {
  const express = options.express || require('express');
  const router = express.Router();
  const service = options.service || createPracticeGuideService(options);
  const requirePin = options.requirePin || require('../middleware/require-pin');
  // Mac 內測版診斷：只回報「被擋下的原因代碼」，其他平台這兩個呼叫直接回 false。
  const macBetaDiag = options.macBetaDiag || require('../services/mac-beta-diagnostics');
  const reportBlocked = (code) => {
    try { macBetaDiag.milestone('practice_blocked', require('../services/mac-beta-diagnostics').classifyPracticeBlock(code)); } catch (_) { /* 不影響回應 */ }
  };
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  // A guide is private source-derived data. Even GET requires controller+PIN;
  // OBS/read-only output must use a separate, sanitized score-only channel.
  const handle = (operation) => async (req, res) => {
    try {
      const result = await operation(req);
      const status = result.status;
      if (status === 'failed' && result.job && result.job.code && result.job.code !== 'GUIDE_CANCELLED') reportBlocked(result.job.code);
      if (status === 'missing') return res.status(404).json({ ok: false, code: 'GUIDE_NOT_FOUND', error: '尚未建立這首歌的練唱音高。' });
      return res.status(['queued', 'processing', 'cancelling'].includes(status) ? 202 : 200).json({ ok: true, ...result });
    } catch (error) {
      const known = error instanceof PracticeGuideError;
      if (known && error.code !== 'GUIDE_CANCELLED') reportBlocked(error.code);
      return res.status(known ? error.status : 500).json({ ok: false,
        code: known ? error.code : 'PRACTICE_REQUEST_FAILED',
        error: known ? error.message : '練唱處理失敗，請稍後再試。' });
    }
  };
  router.get('/guides/:trackId', requirePin, handle((req) => service.get(req.params.trackId)));
  router.post('/guides/:trackId', requirePin, handle((req) => service.start(req.params.trackId, {
    force: req.body?.force === true, algorithm: req.body?.algorithm || 'auto',
  })));
  router.post('/guides/:trackId/cancel', requirePin, handle((req) => service.cancel(req.params.trackId)));
  // 高精度音高元件（torchcrepe）：沒裝也能練唱（YIN），按了才補裝。安裝會下載套件，所以同樣要 PIN（鐵則 15）。
  const runtime = options.runtime || require('../services/ai-runtime-provider');
  router.get('/pitch-model', requirePin, (_req, res) => res.json({ ok: true,
    aiRuntime: runtime.isAvailable(), installed: runtime.isPracticePitchModelAvailable() }));
  router.post('/pitch-model/install', requirePin, async (_req, res) => {
    try {
      const result = await runtime.installPracticePitchModel();
      res.json({ ok: true, installed: true, alreadyAvailable: !!result.alreadyAvailable });
    } catch (error) {
      let code = 'PRACTICE_MODEL_INSTALL_FAILED';
      let message = '未能確認高精度音高元件已裝好。可先用內建音高偵測，回報時附上錯誤碼。';
      if (error?.code === 'AI_RUNTIME_REQUIRED') {
        code = 'AI_RUNTIME_REQUIRED';
        message = '需要先安裝 AI 分離元件，再安裝高精度音高元件。仍可使用內建音高偵測練唱。';
      } else if (error?.code === 'PRACTICE_MODEL_MISSING') {
        code = 'PRACTICE_MODEL_MISSING';
        message = '安裝程序已結束，但找不到高精度音高模型。可先用內建音高偵測，回報時附上錯誤碼。';
      }
      log.warn(`練唱音高元件安裝：${code}`);
      res.status(code === 'AI_RUNTIME_REQUIRED' ? 409 : 500).json({ ok: false, code, error: message });
    }
  });
  router.use(require('./practice-feedback').createPracticeFeedbackRouter(options));
  router.practiceService = service;
  return router;
}

module.exports = { createPracticeRouter };
