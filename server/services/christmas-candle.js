const { FADE_MS, volumeAt } = require('../../public/js/christmas-volume');

function createChristmasCandle({ isActive, isPlaying, settings, publish, now = Date.now, timers = globalThis }) {
  let effect = null;
  let timer = null;
  let availableAt = 0;
  let sequence = 0;

  function snapshot() {
    return effect ? { ...effect, serverTime: now() } : null;
  }

  function cancel() {
    if (!effect) return false;
    timers.clearTimeout(timer);
    availableAt = now() + settings().cooldown * 1000;
    effect = null;
    publish(null);
    return true;
  }

  function trigger(name = '') {
    if (!isActive() || !isPlaying()) return { ok: false, reason: 'idle' };
    const time = now();
    if (effect && time >= effect.holdUntil + FADE_MS) cancel();
    const { volume, duration } = settings();
    if (!effect && time < availableAt) return { ok: false, reason: 'cooldown' };
    const hold = duration * 1000;
    const who = String(name).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
    if (!effect) {
      effect = { id: ++sequence, from: 1, level: volume / 100, fadeStart: time, holdUntil: time + FADE_MS + hold, name: who };
    } else if (time <= effect.holdUntil) {
      effect = { ...effect, holdUntil: effect.holdUntil + hold, name: who };
    } else {
      effect = { ...effect, from: volumeAt(effect, time), fadeStart: time, holdUntil: time + FADE_MS + hold, name: who };
    }
    timers.clearTimeout(timer);
    timer = timers.setTimeout(cancel, effect.holdUntil + FADE_MS - time);
    timer?.unref?.();
    publish(snapshot());
    return { ok: true };
  }

  return { trigger, cancel, snapshot };
}

module.exports = { createChristmasCandle };
