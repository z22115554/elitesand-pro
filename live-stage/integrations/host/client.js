'use strict';
// Read-only view of the main panel's transport. Only interpolate between
// recent snapshots. Never create a second audio source or advance on pause.
(() => {
  const bridge = window.StageGpu;
  if (!bridge?.onPlayback) throw Error('請從聲嶼控台啟動導播台。');
  const audio = new EventTarget();
  let version, resolve, ended = false, stale = false;
  let clock = { time: 0, duration: 0, rate: 1, playing: false, stamp: 0 };
  const first = new Promise(ok => { resolve = ok; });
  function time() {
    const delta = clock.playing ? Math.min(180, performance.now() - clock.stamp) * clock.rate / 1000 : 0;
    return Math.min(clock.duration, Math.max(0, clock.time + delta));
  }
  Object.defineProperties(audio, {
    currentTime: { get: time, set() {} }, duration: { get: () => clock.duration },
    paused: { get: () => !clock.playing }, ended: { get: () => ended },
    playbackRate: { get: () => clock.rate }, readyState: { get: () => version ? 4 : 0 },
    muted: { get: () => true, set() {} }, volume: { get: () => 0, set() {} }
  });
  audio.play = async () => {};
  audio.pause = () => {};
  function pause() {
    if (!clock.playing) return;
    clock.time = time();
    clock.playing = false;
    if (window.ready) audio.onpause?.();
  }
  let hasTrack = false, sectionsStatus = null;
  function setTrack(on) {
    if (on === hasTrack) return;
    hasTrack = on;
    window.dispatchEvent(new CustomEvent('stage-track-change', { detail: { hasTrack } }));
  }
  function wait(idle) {
    if (idle) setTrack(false);
    pause();
    if (!idle) return;
    if (!version) {
      version = 'standby';
      clock.duration = 60;
      resolve({ meta: { id: version, title: '待機', artist: '', duration: 60 }, lyrics: [],
        beatmap: { bpm: 100, beats: [], duration: 60, energyRate: 10, energy: Array(600).fill(32) } });
    } else if (!ended && window.ready && window.TalkCamera?.settings?.auto) {
      window.TalkCamera.set(true);
    }
  }
  async function transport(action, seconds) {
    if (!stale && action==='seek' && bridge.transport && hasTrack && version && !ended &&
        Number.isFinite(seconds) && seconds>=0 && seconds<=clock.duration) {
      try { return await bridge.transport(action,seconds,version); } catch {}
    } else if (!stale && bridge.transport && ['play', 'pause', 'select', 'download-sections', 'analyze-sections'].includes(action)) {
      try { return await bridge.transport(action); } catch {}
    }
    return { ok: false, action, error: '主控台尚未就緒。' };
  }
  window.StageHost = Object.freeze({
    active: true, explicitEnded: true, audio, transport,
    get hasTrack() { return hasTrack; },
    get sectionsStatus() { return sectionsStatus; },
    source: () => first,
  });
  // Only sample the already painted program. Drop a late JPEG on tab
  // changes. No reads of VTS frames, OBS credentials or the physical desktop.
  let visible = false, busy = false, generation = 0, thumb, prior = '';
  async function report() {
    if (stale || busy || !window.ready || !bridge.reportPreview) return;
    const s = window.StageControls?.getState(), p = window.PerformerSource?.getState();
    if (!s || !p) return;
    const vts = !!(p.mode === 'spout' && p.ready && p.gpuSeq && p.frameAgeMs != null && p.frameAgeMs < 1500);
    const data = {
      scene: track.world?.scene, name: track.stageName, vts,
      character: p.mode === 'spout' ? vts && !!p.bounds : p.mode !== 'default' && p.ready,
      width: vts ? p.sourceWidth || p.srcW : 0, height: vts ? p.srcH : 0,
      obs: s.obs.connected, output: s.obs.output, receiving: s.obs.receiving,
    };
    const key = JSON.stringify(data);
    if (!visible && prior === key) return;
    const ticket = generation;
    const pg = visible && document.getElementById('pg');
    if (pg?.width > 0 && pg.height > 0) {
      busy = true;
      try {
        if (!thumb) {
          thumb = document.createElement('canvas');
          thumb.width = 480;
          thumb.height = 270;
        }
        thumb.getContext('2d', { alpha: false }).drawImage(pg, 0, 0, thumb.width, thumb.height);
        const blob = await new Promise(done => thumb.toBlob(done, 'image/jpeg', .81));
        if (blob && blob.size < 96000 && ticket === generation) {
          const reader = new FileReader();
          data.image = await new Promise(done => {
            reader.onloadend = () => done(reader.result);
            reader.readAsDataURL(blob);
          });
        }
      } catch { /* The public connection status remains available. */ }
      finally { busy = false; }
    }
    if (ticket !== generation || stale) return;
    prior = key;
    bridge.reportPreview(data);
  }
  setInterval(report, 1200);
  bridge.onPlayback(msg => {
    if (stale || !msg) return;
    if (msg.type === 'preview') {
      if (msg.locale) window.StageLocale?.set(msg.locale);
      visible = msg.visible === true;
      generation++;
      prior = '';
      if (!visible) thumb = null;
      void report();
      return;
    }
    if (msg.type === 'sections-status') {
      sectionsStatus = { ...msg };
      window.dispatchEvent(new CustomEvent('stage-sections-status', { detail: sectionsStatus }));
      return;
    }
    if (msg.type === 'sections-update') {
      if (msg.version === version && Array.isArray(msg.sections) && msg.sections.length) {
        window.dispatchEvent(new CustomEvent('stage-sections-update', { detail: { version: msg.version, sections: msg.sections } }));
      }
      return;
    }
    if (msg.type === 'wait') return wait(msg.idle);
    if (msg.type === 'track') {
      setTrack(true);
      if (msg.version === version) return;
      if (version) { stale = true; location.reload(); return; }
      version = msg.version;
      clock.duration = msg.source.beatmap.duration;
      resolve(msg.source);
      return;
    }
    if (!version || msg.version !== version) return;
    if (msg.type === 'ended' && !ended) {
      pause();
      ended = true;
      clock.time = clock.duration;
      if (window.ready) {
        audio.onended?.();
        audio.dispatchEvent(new Event('ended'));
      }
      return;
    }
    if (msg.type !== 'clock') return;
    const before = clock.playing, prev = time();
    const delay = msg.playing ? Math.min(100, Math.max(0, Date.now() - msg.sentAt)) / 1000 : 0;
    ended = false;
    clock = { ...clock, time: msg.time + delay * msg.rate, playing: msg.playing, rate: msg.rate, stamp: performance.now() };
    if (window.ready) {
      if (before !== clock.playing) (clock.playing ? audio.onplay : audio.onpause)?.();
      if ((!clock.playing && prev !== clock.time) || Math.abs(prev - clock.time) > .4) audio.onseeked?.();
    }
  });
  setInterval(() => {
    if (clock.playing && performance.now() - clock.stamp > 1400) pause();
  }, 350);
})();
