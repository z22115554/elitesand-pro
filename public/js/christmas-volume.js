(function (root) {
  'use strict';

  const FADE_MS = 1500;
  function volumeAt(effect, time) {
    const { from, fadeStart, holdUntil } = effect;
    if (time < fadeStart + FADE_MS) {
      return from * (1 - Math.max(0, time - fadeStart) / FADE_MS);
    }
    if (time <= holdUntil) return 0;
    return Math.min(1, (time - holdUntil) / FADE_MS);
  }

  function createVolumeEffect({ read, apply, now = Date.now, timers = globalThis }) {
    let effect = null;
    let original = null;
    let timer = null;

    function cancel({ restore = true } = {}) {
      if (!effect) return false;
      timers.clearInterval(timer);
      timer = null;
      effect = null;
      if (restore) apply(original);
      original = null;
      return true;
    }

    function tick() {
      const time = now();
      if (time >= effect.holdUntil + FADE_MS) return cancel();
      // 設定值是音量百分比，上限為觸發當下音量。
      const floor = Math.min(original, effect.level);
      apply(floor + (original - floor) * volumeAt(effect, time));
    }

    function sync(next) {
      if (!next) return cancel();
      if (!effect || effect.id !== next.id) {
        cancel();
        original = read();
        timer = timers.setInterval(tick, 25);
      }
      const offset = now() - next.serverTime;
      effect = { ...next, fadeStart: next.fadeStart + offset, holdUntil: next.holdUntil + offset };
      tick();
    }

    return { sync, cancel, get id() { return effect?.id; } };
  }

  const api = { FADE_MS, volumeAt, createVolumeEffect };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChristmasVolume = api;
})(typeof window === 'object' ? window : globalThis);
