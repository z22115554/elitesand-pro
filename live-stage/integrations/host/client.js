'use strict';
function stageStandbySource() {
  return { meta: { id: 'standby', title: '待機', artist: '', duration: 60 }, lyrics: [],
    beatmap: { bpm: 100, beats: [], duration: 60, energyRate: 10, energy: Array(600).fill(32) } };
}
// Read-only view of the main panel's transport. Only interpolate between
// recent snapshots. Never create a second audio source or advance on pause.
(() => {
  const bridge = window.StageGpu;
  if (!bridge?.onPlayback) return;
  const audio = new EventTarget();
  let version, resolve, ended = false, stale = false;
  let clock = { time: 0, duration: 0, rate: 1, playing: false, stamp: 0 };
  const first = new Promise(ok => { resolve = ok; });
  let failedBlackVersion = null;
  async function reloadInBlack(nextVersion) {
    try { if (await bridge.reloadInBlack?.()) return; } catch {}
    // Keep transport disabled on the old song; only a later revision can retry the handoff.
    failedBlackVersion = nextVersion;
    if (typeof notice === 'function') notice('保留手動黑場，舞台未換歌。請在 OBS 確認畫面安全後重開導播台。');
  }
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
  let hasTrack = false, lyricsHidden = false;
  function setTrack(on) {
    if (on === hasTrack) return;
    hasTrack = on;
    window.dispatchEvent(new CustomEvent('stage-track-change', { detail: { hasTrack } }));
    // Both unloading and accepting the source again must repaint a paused program.
    if (window.ready) invalidate();
  }
  function wait(idle) {
    window.cancelPendingReplay?.();
    if (idle) setTrack(false);
    pause();
    if (!idle) return;
    // A host unload is not a TAKE; honor the same rescue interlock as TalkCamera.automatic().
    if (!version) {
      version = 'standby';
      clock.duration = 60;
      resolve(stageStandbySource());
    } else if (!ended && window.ready && window.TalkCamera?.settings?.auto && !window.LiveStageAPI?.isRescueBust?.()) {
      window.TalkCamera.set(true);
    }
  }
  async function transport(action, seconds) {
    if (!stale && action==='seek' && bridge.transport && hasTrack && version && !ended &&
        Number.isFinite(seconds) && seconds>=0 && seconds<=clock.duration) {
      try { return await bridge.transport(action,seconds,version); } catch {}
    } else if (!stale && bridge.transport && ['play', 'pause', 'select'].includes(action)) {
      try { return await bridge.transport(action); } catch {}
    }
    return { ok: false, action, error: '主控台尚未就緒。' };
  }
  window.StageHost = Object.freeze({
    active: true, explicitEnded: true, audio, transport,
    get hasTrack() { return hasTrack; },
    get lyricsHidden() { return lyricsHidden; },
    // Valid in this document only; not an acknowledgement of main transport.
    get hasCurrentSource() { return hasTrack && !!version && !stale; },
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
    if (!msg) return;
    if (stale && (!failedBlackVersion || msg.type !== 'track' || msg.version === failedBlackVersion || msg.version === version)) return;
    if (msg.type === 'preview') {
      if (msg.locale) window.StageLocale?.set(msg.locale);
      visible = msg.visible === true;
      generation++;
      prior = '';
      if (!visible) thumb = null;
      void report();
      return;
    }
    if (msg.type === 'lyrics') {
      if (lyricsHidden === (msg.hidden === true)) return;
      lyricsHidden = msg.hidden === true;
      generation++; // A thumbnail in flight still shows the previous state.
      prior = '';
      window.dispatchEvent(new Event('stage-lyrics'));
      return;
    }
    if (msg.type === 'wait') return wait(msg.idle);
    if (msg.type === 'track') {
      if (msg.version === version) { setTrack(true); return; }
      if (version) {
        stale = true; failedBlackVersion = null;
        window.cancelPendingReplay?.();
        window.dispatchEvent(new Event('stage-reload'));
        const reload = () => {
          if (bridge.manualBlackHandoff?.() || (typeof bus !== 'undefined' && bus.manualFtb === true && bus.ftb)) void reloadInBlack(msg.version);
          else location.reload();
        };
        // pagehide alone can be too late for Electron to receive the last
        // VideoFrame release, eventually exhausting the native texture pool.
        const pending = window.PerformerSource?.retireInput?.();
        if (pending) pending.then(reload, reload);
        else reload();
        return;
      }
      // Only this document's own accepted source can make its lyrics current.
      setTrack(true);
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
