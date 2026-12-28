/**
 * Stream Deck / 全域快捷鍵 HTTP 指令介面
 *
 * 由 server/index.js 掛載為 /api/deck/:action。
 * 與 socket 事件 handler 共用同一份 app-state ctx，狀態完全一致。
 */

const { createLogger } = require('../utils/logger');
const { MAX_OFFSET_MS, lrcDefaultOffset } = require('../utils/track-schema');
const { setEmergencyHide } = require('./emergency-hide');

const log = createLogger('Deck');

/**
 * 建立外部控制指令執行器（Stream Deck、快捷鍵軟體、自動化腳本）
 * @param {import('socket.io').Server} io
 * @param {ReturnType<import('../state/app-state').createAppState>} ctx
 * @returns {(action: string, params?: object) => {ok: boolean, message: string, state?: object}}
 */
function createDeckCommands(io, ctx) {
  const {
    playState, trackOffsets, persistState, broadcastState, getPublicState,
    markTrackPlayed, recordSessionSong, emitSetlist,
  } = ctx;

  return function executeCommand(action, params = {}) {
    if (playState.rendererRecoveryPending && ['play-toggle', 'prev', 'next'].includes(action)) {
      return { ok: false, message: '播放已暫停，請在聲嶼主視窗確認後再播放。' };
    }
    // 播放模式開著時，Stream Deck 的播放／換歌／偏移鍵不能改到直播的目前歌曲（見 handlers/player-mode.js）。
    if (ctx.playerMode?.isActive?.() && ['play-toggle', 'prev', 'next', 'offset-plus', 'offset-minus', 'offset-reset'].includes(action)) {
      return { ok: false, message: 'player-mode' };
    }
    switch (action) {
      case 'play-toggle': {
        // With an authoritative empty queue there is nothing the panel can start.
        // Keep Pause available even if an older client reported playing with no track.
        if (playState.isPlaying === false && playState.currentTrack === null
          && Array.isArray(playState.playlist) && playState.playlist.length === 0) {
          return { ok: false, message: 'no track playing' };
        }
        playState.isPlaying = !playState.isPlaying;
        if (playState.isPlaying && playState.currentTrack) {
          playState.currentTrackStarted = true;
          ctx.onTrackPlayback?.(playState.currentTrack.id);
          if (typeof markTrackPlayed === 'function') markTrackPlayed(playState.currentTrack);
          if (typeof recordSessionSong === 'function') recordSessionSong();
        }
        playState.lastStateUpdateTimestamp = Date.now();
        // payload 形狀需與 socket 端 play:toggle 一致（見 handlers/playback.js）；
        // 這裡沒有觸發用的 socket，origin 留空即可，面板的來源過濾本來就只擋「另一個面板」。
        io.emit('play:toggle', { playing: playState.isPlaying, _originSocketId: null, _originClientType: null });
        // 跟 socket 的 play:toggle 一樣通知互動演出：點歌明信片要在歌曲開始時觸發，
        // 「唱歌時暫緩」的演出要在暫停時放行。舊版漏了這兩行，用 Stream Deck 播放／暫停時，
        // 明信片不會出現、被暫緩的演出也一直卡著。
        if (playState.isPlaying && playState.currentTrack) ctx.overlayShow?.onTrackPlaying?.(playState.currentTrack);
        ctx.overlayShow?.setSongState?.(playState.isPlaying && !!playState.currentTrack, 'pause');
        if (typeof emitSetlist === 'function') emitSetlist();
        broadcastState();
        persistState();
        log.info(`播放切換: ${playState.isPlaying ? '播放' : '暫停'}`);
        return { ok: true, message: playState.isPlaying ? 'playing' : 'paused' };
      }

      case 'next': {
        io.emit('play:next');
        log.info('下一首');
        return { ok: true, message: 'next' };
      }

      case 'prev': {
        io.emit('play:prev');
        log.info('上一首');
        return { ok: true, message: 'prev' };
      }

      case 'hide':
      case 'show':
      case 'hide-toggle': {
        setEmergencyHide(ctx, io, action === 'hide-toggle' ? !playState.emergencyHide : action === 'hide');
        broadcastState();
        log.info(`緊急隱藏: ${playState.emergencyHide ? '隱藏' : '顯示'}`);
        return { ok: true, message: playState.emergencyHide ? 'hidden' : 'visible' };
      }

      case 'offset-plus':
      case 'offset-minus': {
        if (!playState.currentTrack) {
          return { ok: false, message: 'no track playing' };
        }
        const trackId = playState.currentTrack.id;
        let delta = Number(params.ms);
        // 這裡夾住的是「單次按鍵」的跳動幅度（避免參數誤填造成一按跳很誇張），跟下面
        // 「調整後總偏移」的上限（MAX_OFFSET_MS）是兩回事，不要合併成同一個常數。
        if (!isFinite(delta) || delta <= 0) delta = 100;
        delta = Math.min(10000, delta);
        if (action === 'offset-minus') delta = -delta;

        const currentOffset = trackOffsets.get(trackId) || 0;
        const newOffset = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, currentOffset + delta));
        trackOffsets.set(trackId, newOffset);
        playState.currentOffset = newOffset;
        io.emit('offset:update', { trackId, offset: newOffset });
        broadcastState();
        persistState();
        log.info(`Offset: ${currentOffset}ms → ${newOffset}ms`);
        return { ok: true, message: `offset=${newOffset}ms` };
      }

      case 'offset-reset': {
        if (!playState.currentTrack) {
          return { ok: false, message: 'no track playing' };
        }
        const trackId = playState.currentTrack.id;
        trackOffsets.delete(trackId);
        // 與面板 offset:reset 相同：只取消這首尚未送出的社群偏移回饋。
        const pending = ctx.lyricOffsetSyncTimers?.get(trackId);
        if (pending) {
          clearTimeout(pending);
          ctx.lyricOffsetSyncTimers.delete(trackId);
        }
        const fileOffset = lrcDefaultOffset(playState.currentTrack);
        if (fileOffset) trackOffsets.set(trackId, fileOffset);
        playState.currentOffset = fileOffset;
        io.emit('offset:update', { trackId, offset: fileOffset });
        broadcastState();
        persistState();
        log.info('Offset 重置');
        return { ok: true, message: 'offset=0ms' };
      }

      case 'metronome-toggle': {
        playState.metronomeEnabled = !playState.metronomeEnabled;
        io.emit('metronome:update', playState.metronomeEnabled);
        broadcastState();
        persistState();
        log.info(`前奏倒數: ${playState.metronomeEnabled ? '啟用' : '停用'}`);
        return { ok: true, message: playState.metronomeEnabled ? 'metronome on' : 'metronome off' };
      }

      case 'style': {
        const style = typeof params.name === 'string' ? params.name.slice(0, 50) : '';
        if (!style) return { ok: false, message: 'missing style name' };
        playState.style = style;
        // 跟 socket 的 style:change 一致：切換 preset 時清掉上一個風格的微調，
        // 否則上一個風格的覆蓋值會殘留在新風格上。
        playState.styleOverrides = {};
        io.emit('style:change', style);
        io.emit('style:override', playState.styleOverrides);
        broadcastState();
        persistState();
        log.info(`切換風格: ${style}`);
        return { ok: true, message: `style=${style}` };
      }

      case 'state': {
        return { ok: true, message: 'state', state: getPublicState() };
      }

      default:
        return { ok: false, message: `unknown action: ${action}` };
    }
  };
}

module.exports = { createDeckCommands };
