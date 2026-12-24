/**
 * 「直播｜播放」切換的狀態（public/js/player-mode.js 用；不碰 DOM，Node 測試也能直接載入）。
 *
 * createModeSwitch：使用者按切換鈕時「先照他要的換」（畫面與聲音立刻反應），同時通知伺服器。
 * 連點好幾下時永遠以最後一下為準：
 *   - 最新的要求還在路上時，伺服器廣播的模式先不理（那是前幾下的結果，照著換會來回閃）；
 *   - 等最後一個要求的回覆到了，才用伺服器說的模式收尾（失敗就退回伺服器的模式）。
 * 伺服器依序處理同一條連線的事件，所以最後一個回覆就是伺服器現在的模式。
 *
 * modeEffects：離開一個模式時要做的事（停掉那邊的聲音、BGM 讓路或恢復）。動畫不等這些，
 * 這些也不等動畫。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlayerModeSwitch = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MODES = ['live', 'player'];
  const norm = (mode) => (mode === 'player' ? 'player' : 'live');

  /**
   * @param {object} options
   * @param {'live'|'player'} [options.initial]
   * @param {(mode: string) => Promise<{ok: boolean, mode?: string, code?: string}>} options.send
   * @param {(mode: string, info: { from: string, cause: 'user'|'server'|'revert'|'initial' }) => void} options.apply
   * @param {(result: object) => void} [options.onError]
   * @param {(mode: 'live'|'player') => void} [options.onConfirmedMode]
   */
  function createModeSwitch({ initial = 'live', send, apply, onError, onConfirmedMode } = {}) {
    if (typeof send !== 'function' || typeof apply !== 'function') throw new Error('createModeSwitch 需要 send 與 apply');
    let shown = norm(initial);
    let serverMode = shown;
    let seq = 0;
    let waitingForLatest = false;
    let hasAuthoritativeMode = false;
    let confirmedWhileShown = false;
    let known = false; // 伺服器第一次告訴我們模式之前，畫面是用記住的模式先頂著

    function show(next, cause) {
      const mode = norm(next);
      if (mode === shown) return false;
      const from = shown;
      shown = mode;
      confirmedWhileShown = false;
      apply(mode, { from, cause });
      return true;
    }

    function notifyConfirmedMode() {
      if (!hasAuthoritativeMode || shown !== serverMode || confirmedWhileShown) return;
      confirmedWhileShown = true;
      onConfirmedMode?.(shown);
    }

    function request(next) {
      const mode = norm(next);
      if (!MODES.includes(next)) return Promise.resolve({ ok: false, code: 'INVALID_MODE' });
      const id = ++seq;
      waitingForLatest = true;
      show(mode, 'user');
      return Promise.resolve()
        .then(() => send(mode))
        .catch((error) => ({ ok: false, code: error?.code || 'FAILED' }))
        .then((result) => {
          if (id !== seq) return result; // 舊請求不能覆寫已確認的模式（例如跨重連逾時）
          waitingForLatest = false;
          const ok = !!(result && result.ok);
          if (ok && MODES.includes(result.mode)) {
            serverMode = result.mode;
            hasAuthoritativeMode = true;
          }
          known = known || ok;
          if (!ok) {
            onError?.(result || { ok: false });
            show(serverMode, 'revert');
          } else {
            show(serverMode, 'server');
          }
          notifyConfirmedMode();
          return result;
        });
    }

    /** 伺服器廣播（player:mode、player:state 裡的 mode）。 */
    function fromServer(mode) {
      if (!MODES.includes(mode)) return;
      serverMode = mode;
      hasAuthoritativeMode = true;
      if (waitingForLatest) return;
      const first = !known;
      known = true;
      show(mode, first ? 'initial' : 'server');
      notifyConfirmedMode();
    }

    return {
      request,
      fromServer,
      current: () => shown,
      serverMode: () => serverMode,
      pending: () => waitingForLatest,
      knowsServer: () => known,
    };
  }

  /**
   * 換模式時的副作用。env 由面板提供（測試給假的）：
   *   isLivePlaying() / pauseLive()：直播的播放器
   *   stopPlayerAudio() / cancelPlayerJobs()：播放模式自己的音訊與下載
   *   bgm：window.AppBgm（待機 BGM）
   */
  function modeEffects(from, to, env = {}) {
    if (from === to) return;
    if (to === 'player') {
      // 直播正在播就先停（伺服器也會送暫停，這裡是保險）；BGM 讓路。
      if (env.isLivePlaying?.()) env.pauseLive?.();
      env.bgm?.syncWithPlayback?.(true);
      return;
    }
    // 回到直播：播放模式的聲音與下載停掉；待機 BGM 照直播「暫停後」的規則恢復（同一段等待時間）。
    env.stopPlayerAudio?.();
    env.cancelPlayerJobs?.();
    env.bgm?.syncWithPlayback?.(false, 'pause');
  }

  return { createModeSwitch, modeEffects, MODES };
}));
