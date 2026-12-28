'use strict';

/**
 * 播放模式的播放佇列（純邏輯：不碰檔案、socket、直播狀態）。
 *
 * 跟直播的播放清單（playState.playlist）完全分開：播放模式只動這一份。
 * 每一首用 key 辨識（'yt:<影片 id>' 或 'lib:<歌曲庫 id>'），同一個 key 只會出現一次。
 *
 * 規則（tests/player-mode-queue.test.js 逐條驗證）：
 * - next/prev：照播放順序（開隨機時是打亂後的順序）走；循環全部時頭尾相接，不循環時走到底就停。
 * - 單曲循環只影響「播完自動接下一首」，手動按下一首照樣換歌。
 * - 黑名單的歌一律跳過、不算失敗。
 * - 失敗（下載不到、無法播放）的歌：自動接歌時輪到它，也算一次失敗；連續三次失敗就停，
 *   不會把整份清單一路試到底。成功開始播放一首就歸零；使用者自己點歌也歸零。
 */

const REPEAT_MODES = Object.freeze(['off', 'all', 'one']);
const MAX_CONSECUTIVE_FAILURES = 3;
const MAX_ITEMS = 2000;

function createPlayerQueue({ random = Math.random, now = Date.now, isStillBlacklisted = null } = {}) {
  let items = [];
  let index = -1;
  let order = [];
  let shuffle = false;
  let repeat = 'off';
  let failures = 0;
  const marks = new Map(); // key -> { status: 'blocked' | 'failed', reason }

  function keyAt(i) { return i >= 0 && i < items.length ? items[i].key : null; }

  function rebuildOrder() {
    order = items.map((_, i) => i);
    if (!shuffle) return;
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (index >= 0) {
      order.splice(order.indexOf(index), 1);
      order.unshift(index);
    }
  }

  function position() { return index >= 0 ? order.indexOf(index) : -1; }

  function isBlocked(i) {
    const mark = marks.get(keyAt(i));
    if (mark?.status !== 'blocked') return false;
    if (!isStillBlacklisted || !Number.isFinite(mark.expiresAt) || now() < mark.expiresAt) return true;
    // A temporary match may have expired while the queue was open. Up-next is
    // also a read-only preview, so recheck only this row without changing marks.
    return isStillBlacklisted(items[i]);
  }

  /** 從目前位置往 delta 方向找下一首可以輪到的歌（只跳過黑名單；失敗的歌交給呼叫端計次後再跳）。 */
  function peek(delta, { auto = false } = {}) {
    if (!items.length) return -1;
    if (auto && repeat === 'one' && index >= 0 && !isBlocked(index)) return index;
    let p = position();
    if (p < 0) p = delta > 0 ? -1 : order.length;
    for (let step = 0; step < order.length; step++) {
      p += delta;
      if (p >= order.length || p < 0) {
        if (repeat === 'off' && index >= 0) return -1;
        p = (p + order.length) % order.length;
      }
      const i = order[p];
      if (!isBlocked(i)) return i;
    }
    return -1;
  }

  function sanitizeItem(item) {
    if (!item || typeof item !== 'object' || typeof item.key !== 'string' || !item.key) return null;
    return { ...item };
  }

  return {
    REPEAT_MODES,
    MAX_CONSECUTIVE_FAILURES,

    /** 換成一份新的清單（點了歌單裡的一首＝整份歌單變成佇列，從那首開始）。 */
    setItems(nextItems, startKey = null) {
      const seen = new Set();
      items = [];
      for (const raw of Array.isArray(nextItems) ? nextItems : []) {
        const item = sanitizeItem(raw);
        if (!item || seen.has(item.key)) continue;
        seen.add(item.key);
        items.push(item);
        if (items.length >= MAX_ITEMS) break;
      }
      for (const key of [...marks.keys()]) if (!seen.has(key)) marks.delete(key);
      index = startKey ? items.findIndex((item) => item.key === startKey) : -1;
      rebuildOrder();
      return index;
    },

    /** 加到最後面；已經在佇列裡就不重複加，回傳它的位置。 */
    append(raw) {
      const item = sanitizeItem(raw);
      if (!item) return -1;
      const existing = items.findIndex((it) => it.key === item.key);
      if (existing >= 0) return existing;
      if (items.length >= MAX_ITEMS) return -1;
      items.push(item);
      if (shuffle) order.push(items.length - 1);
      else order = items.map((_, i) => i);
      return items.length - 1;
    },

    /** 插在目前這首後面（「立刻播放」用）。 */
    insertNext(raw) {
      const item = sanitizeItem(raw);
      if (!item) return -1;
      const existing = items.findIndex((it) => it.key === item.key);
      if (existing >= 0) return existing;
      if (items.length >= MAX_ITEMS) return -1;
      const at = index >= 0 ? index + 1 : items.length;
      items.splice(at, 0, item);
      const shiftedOrder = order.map((i) => (i >= at ? i + 1 : i));
      if (shuffle) {
        const p = position() >= 0 ? shiftedOrder.indexOf(index) : -1;
        shiftedOrder.splice(p + 1, 0, at);
        order = shiftedOrder;
      } else {
        order = items.map((_, i) => i);
      }
      return at;
    },

    /**
     * 插在目前這首後面（照播放順序）。skipWhile：目前這首後面連續符合的先跳過，插在它們後面
     * （觀眾點歌「直接插歌」用：後點的排在先點的後面）。沒有目前歌曲時插在最前面（下一個輪到的位置）。
     */
    insertAfterCurrent(raw, { skipWhile = null } = {}) {
      const item = sanitizeItem(raw);
      if (!item) return -1;
      const existing = items.findIndex((it) => it.key === item.key);
      if (existing >= 0) return existing;
      if (items.length >= MAX_ITEMS) return -1;
      let q = position() + 1;
      if (typeof skipWhile === 'function') while (q < order.length && skipWhile(items[order[q]])) q += 1;
      if (!shuffle) {
        items.splice(q, 0, item);
        order = items.map((_, i) => i);
        return q;
      }
      items.push(item);
      order.splice(q, 0, items.length - 1);
      return items.length - 1;
    },

    /** 照播放順序，這首再過幾首輪到（1＝下一首；不在佇列回 -1）。 */
    playDistance(key) {
      const i = items.findIndex((it) => it.key === key);
      if (i < 0) return -1;
      const p = order.indexOf(i);
      const here = position();
      return here >= 0 ? (p - here + order.length) % order.length : p + 1;
    },

    updateItem(key, patch) {
      const item = items.find((it) => it.key === key);
      if (!item || !patch || typeof patch !== 'object') return false;
      Object.assign(item, patch, { key });
      return true;
    },

    removeKey(key) {
      const i = items.findIndex((it) => it.key === key);
      if (i < 0) return false;
      const wasCurrent = i === index;
      items.splice(i, 1);
      marks.delete(key);
      if (wasCurrent) index = -1;
      else if (index > i) index -= 1;
      // 刪歌只移除這首、修正索引，不要洗掉已經走過的隨機播放順序。
      order = order.filter((at) => at !== i).map((at) => (at > i ? at - 1 : at));
      return true;
    },

    /** 使用者自己選一首：失敗計數歸零。 */
    jumpTo(key) {
      const i = items.findIndex((it) => it.key === key);
      if (i < 0) return null;
      index = i;
      failures = 0;
      if (marks.get(key)?.status === 'failed') marks.delete(key);
      if (shuffle) rebuildOrder();
      return items[i];
    },

    current() { return index >= 0 ? items[index] : null; },
    currentIndex() { return index; },
    items() { return items.slice(); },
    size() { return items.length; },
    has(key) { return items.some((it) => it.key === key); },

    /**
     * 往下一首走。auto＝播完自動接（單曲循環時重播同一首）；afterFailure＝這首失敗了要跳走
     * （單曲循環也不能原地重試）。回傳新的目前歌曲，走不下去回 null（目前歌曲不變）。
     */
    next({ auto = false, afterFailure = false } = {}) {
      const i = afterFailure && repeat === 'one'
        ? (() => { repeat = 'all'; const r = peek(1, { auto: false }); repeat = 'one'; return r; })()
        : peek(1, { auto });
      if (i < 0 || (afterFailure && i === index)) return null;
      index = i;
      if (!auto) failures = 0;
      return items[index];
    },

    prev() {
      const i = peek(-1, { auto: false });
      if (i < 0) return null;
      index = i;
      failures = 0;
      return items[index];
    },

    /** 預先下載用：播完這首會接哪一首（單曲循環時就是自己；黑名單跳過）。 */
    upNext() {
      const i = peek(1, { auto: true });
      return i >= 0 ? items[i] : null;
    },

    stop() { index = -1; },

    markBlocked(key, reason = '', expiresAt) {
      const mark = { status: 'blocked', reason: String(reason || '') };
      if (Number.isFinite(expiresAt)) mark.expiresAt = expiresAt;
      marks.set(key, mark);
    },
    unmark(key) { marks.delete(key); },

    /** 記一次失敗；回傳 { stop } —— 連續第三次就該停下來。 */
    markFailed(key, reason = '', { count = true } = {}) {
      marks.set(key, { status: 'failed', reason: String(reason || '') });
      if (count) failures += 1;
      return { failures, stop: failures >= MAX_CONSECUTIVE_FAILURES };
    },
    markStarted(key) {
      failures = 0;
      if (marks.get(key)?.status === 'failed') marks.delete(key);
    },
    mark(key) { return marks.get(key) || null; },
    failures() { return failures; },
    resetFailures() { failures = 0; },

    setShuffle(value) {
      const enabled = value === true;
      // Another panel can still be waiting for the first enable's snapshot.
      if (shuffle && enabled) return true;
      shuffle = enabled;
      rebuildOrder();
      return shuffle;
    },
    setRepeat(value) { repeat = REPEAT_MODES.includes(value) ? value : 'off'; return repeat; },
    shuffle() { return shuffle; },
    repeat() { return repeat; },

    snapshot() {
      return { items: items.map((item) => ({ ...item })), currentKey: keyAt(index), shuffle, repeat };
    },
    restore(snap) {
      if (!snap || typeof snap !== 'object') return;
      shuffle = snap.shuffle === true;
      repeat = REPEAT_MODES.includes(snap.repeat) ? snap.repeat : 'off';
      this.setItems(snap.items, typeof snap.currentKey === 'string' ? snap.currentKey : null);
    },
  };
}

module.exports = { createPlayerQueue, REPEAT_MODES, MAX_CONSECUTIVE_FAILURES, MAX_ITEMS };
