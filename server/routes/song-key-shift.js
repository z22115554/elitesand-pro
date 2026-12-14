'use strict';

const { keyName } = require('../../public/js/song-key-format');
const { getPracticeHistoryService } = require('../services/practice-history');
const { PracticeGuideError } = require('../services/practice-guide-service');
const { validTrackId } = require('../services/song-key-service');
const { DEFAULT_RANGES, recommendShift } = require('../services/song-key-shift');

const GUIDE_PENDING = new Set(['queued', 'processing', 'cancelling']);
const GUIDE_SEPARATION_ERRORS = new Set(['PRACTICE_VOCALS_REQUIRED', 'VOCALS_MISSING']);
const SUGGESTION_MODES = new Set(['male', 'female', 'mine']);

function createSongKeyShiftHandler({
  guides,
  songKeys,
  getTrack = (id) => require('../services/library-store').peekEntry(id),
  getPersonalRange = () => getPracticeHistoryService().getPersonalRange(),
  log,
}) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { trackId } = req.params;
    if (!validTrackId(trackId)) return res.status(400).json({ status: 'failed', code: 'INVALID_TRACK_ID' });
    const mode = req.method === 'POST' ? req.body?.mode : null;
    if (req.method === 'POST' && !SUGGESTION_MODES.has(mode)) {
      return res.status(400).json({ status: 'failed', code: 'INVALID_SHIFT_MODE' });
    }

    const only = req.query?.only;
    if (only !== undefined && (!SUGGESTION_MODES.has(only) || (mode !== null && only !== mode))) {
      return res.status(400).json({ status: 'failed', code: 'INVALID_SHIFT_MODE' });
    }
    const project = (result) => only ? { [only]: result(only) }
      : { male: result('male'), female: result('female'), mine: result('mine') };

    try {
      const track = getTrack(trackId);
      if (!track) return res.status(404).json({ status: 'failed', code: 'TRACK_NOT_FOUND' });
      if (req.method === 'POST') {
        try { require('../services/usage-telemetry').recordFeature('song_key_preset'); } catch (_) { /* 不影響變調建議 */ }
      }
      const personal = !only || only === 'mine' ? getPersonalRange() : {};
      const needMore = personal.needMore ? { status: 'need_more', needMore: personal.needMore } : null;
      const sendStatus = (status) => {
        const result = { status };
        const pending = mode && status === 'analyzing' && (mode !== 'mine' || !needMore);
        return res.status(pending ? 202 : 200).json(project(key => key === 'mine' && needMore ? needMore : result));
      };
      if (track.separationStatus !== 'done' || !track.vocalsFile) return sendStatus('needs_separation');

      let state;
      try {
        state = await guides.get(trackId);
        if (mode && (mode !== 'mine' || !needMore) && state.status !== 'ready' && !GUIDE_PENDING.has(state.status)) {
          state = await guides.start(trackId);
        }
      } catch (error) {
        if (error instanceof PracticeGuideError && GUIDE_SEPARATION_ERRORS.has(error.code)) {
          return sendStatus('needs_separation');
        }
        throw error;
      }
      if (GUIDE_PENDING.has(state.status)) return sendStatus('analyzing');
      if (state.status === 'missing' || state.status === 'stale') return sendStatus('needs_analysis');
      if (state.status !== 'ready') return sendStatus('unavailable');

      const songKey = songKeys.getCached(trackId);
      const original = songKey.status === 'ready' && songKey.result?.confidence !== 'none' ? songKey.result : null;
      const suggest = (range) => {
        const shift = recommendShift(state.guide.notes, range);
        if (shift == null) return { status: 'unavailable' };
        const keyLabel = original ? keyName(original.tonicPc, original.mode, shift) : '';
        return { status: 'ready', shift, keyLabel: keyLabel || null };
      };
      return res.json(project(key => key === 'mine'
        ? needMore || suggest(personal.range)
        : suggest(DEFAULT_RANGES[key])));
    } catch (error) {
      if (error instanceof PracticeGuideError) return res.status(error.status).json({ status: 'failed', code: error.code });
      log.error('讀取變調建議失敗', error);
      return res.status(500).json({ status: 'failed', code: 'SONG_KEY_SHIFT_FAILED' });
    }
  };
}

module.exports = { createSongKeyShiftHandler };
