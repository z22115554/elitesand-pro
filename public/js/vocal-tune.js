// Live pitch correction for the voice sent to viewers. The engine does the DSP;
// this file only tells it which melody belongs to the song and what the singer
// hears right now. Without a melody the engine leaves the voice untouched.
(function(root, factory) {
  'use strict';
  if (typeof module === 'object') module.exports = factory();
  else if (root.electronVocal) root.VocalTune = factory();
})(globalThis, function() {
  'use strict';
  const modes = ['off','light','heavy'];
  const key = 'elitesand.vocal.tune.1';
  const chunk = 900 * 3;       // values per tune_melody message
  const maxCells = 360000;     // one hour of 10 ms cells

  // The reference was tuned with ties rounded to even; Math.round differs there.
  function nearest(x) {
    const low = Math.floor(x), rest = x - low;
    return rest < .5 || (rest === .5 && low % 2 === 0) ? low : low + 1;
  }

  // Practice guide contour (measured pitch every 20 ms, 0 = unvoiced) to flat
  // [start, length, cents] runs on 10 ms cells. Semitones follow the recording's
  // own tuning. Vibrato and slides must not flip between neighbouring notes.
  function melodyRuns(guide) {
    const contour = guide.contour, tuning = guide.tuning || 0, n = contour.length;
    const cells = Math.max(1, Math.round((guide.contourSeconds || .02) * 100));
    const pitch = i => i >= 0 && i < n && contour[i][1] > 0 ? contour[i][1] - tuning : 0;
    const notes = new Array(n).fill(0);
    let held = 0;
    for (let i = 0; i < n; i++) {
      if (!(contour[i][1] > 0)) { held = 0; continue; }
      const middle = [-2,-1,0,1,2].map(d => pitch(i + d)).sort((a,b) => a - b)[2];
      if (held === 0 || Math.abs(middle - held) > .62) held = nearest(middle);
      notes[i] = held;
    }
    // Blips under 80 ms are detection noise, not notes.
    for (let i = 0, j; i < n; i = j) {
      for (j = i; j < n && notes[j] === notes[i]; j++);
      if (notes[i] > 0 && j - i < 4) notes.fill(0, i, j);
    }
    // Keep a note through consonants and short breaths, up to 120 ms.
    for (let i = 0, last = 0, gap = 0; i < n; i++) {
      if (notes[i] > 0) { last = notes[i]; gap = 0; }
      else if (last > 0 && gap < 6) { gap++; notes[i] = last; }
      else last = 0;
    }
    const runs = [];
    for (let i = 0, j; i < n; i = j) {
      for (j = i; j < n && notes[j] === notes[i]; j++);
      const cents = Math.round((notes[i] + tuning) * 100);
      const start = i * cells, end = Math.min(j * cells, maxCells);
      if (notes[i] > 0 && cents >= 1 && cents <= 12700 && end > start) runs.push(start, end - start, cents);
    }
    return runs;
  }

  // Seconds of the song leaving the singer's headphones now. `lag` is what the
  // exclusive route adds after the player. null = no trustworthy position.
  function heardAt(s, lag = 0) {
    const now = s?.audioContext?.currentTime;
    if (!s?.valid || !Number.isFinite(now) || !Number.isFinite(s.effectiveContextTime) || !Number.isFinite(s.sourceTime)) return null;
    if (!s.playing) return s.sourceTime;
    const since = now - s.effectiveContextTime;
    if (since > 1) return null; // the player stopped reporting
    const late = (s.outputLatencySeconds || 0) + (s.dspLatencySeconds || 0) + lag;
    return s.sourceTime + (since - late) * (s.playbackRate || 1);
  }

  // invoke(cmd,args) -> {ok,result,error}; snapshot() -> player state;
  // load(trackId) -> guide reply, rejects with .code; prepare(trackId) builds one.
  function create({invoke, snapshot, subscribe, load, prepare, storage, talking = () => false, lag = () => 0,
    changed = () => {}, now = () => performance.now(), every = (fn,ms) => setInterval(fn,ms), cancel = id => clearInterval(id)}) {
    let mode = 'off';
    try {
      storage ??= globalThis.localStorage;
      const saved = storage?.getItem(key);
      if (modes.includes(saved)) mode = saved;
    } catch { /* Off is the safe default. */ }
    let live = false, supported = true, latencyMs = 0;
    let track = '', phase = '', progress = 0, playing = false, building = '';
    let melody = null, serial = 0;            // {id, runs, sent}
    let lookup = 0, retryAt = Infinity, uploading = false, uploadAt = 0;
    let sent = null, clockBusy = false, clockAgain = false;
    let timer = null, unsubscribe = null;
    const active = () => live && mode !== 'off' && supported;

    function show(next, percent = 0) {
      if (phase === next && progress === percent) return;
      phase = next;
      progress = percent;
      changed();
    }

    async function find() {
      const id = track, turn = ++lookup;
      retryAt = Infinity;
      if (!id) return show('');
      if (!phase) show('loading');
      let reply = null, code = '';
      try { reply = await load(id); }
      catch (e) { code = e?.code || 'error'; }
      if (turn !== lookup || id !== track) return;
      const status = reply?.status;
      if (status === 'ready' && Array.isArray(reply.guide?.contour)) {
        building = '';
        const runs = melodyRuns(reply.guide);
        melody = runs.length ? {id:++serial,runs,sent:false} : null;
        show(melody ? 'ready' : 'empty');
        return tick();
      }
      if (building === id || ['queued','processing','cancelling'].includes(status)) {
        retryAt = now() + 1500;
        return show('busy', Math.round(Number(reply?.job?.progress) || 0));
      }
      if (code === 'PRACTICE_VOCALS_REQUIRED') return show('vocals');
      if (code === 'GUIDE_NOT_FOUND' || status === 'missing' || status === 'cancelled') return show('missing');
      if (status === 'stale' || status === 'failed') return show(status);
      retryAt = now() + 5000;
      show('error');
    }

    async function upload() {
      const m = melody;
      if (!m || m.sent || uploading || now() < uploadAt) return;
      uploading = true;
      let ok = true;
      for (let i = 0; ok && i < m.runs.length; i += chunk) {
        const reply = await invoke('tune_melody', {melody:m.id,runs:m.runs.slice(i,i+chunk),first:i===0,last:i+chunk>=m.runs.length});
        ok = !!reply?.ok && melody === m && live;
      }
      uploading = false;
      if (ok) m.sent = true;
      else if (melody === m) uploadAt = now() + 1000;
      if (active()) tick();
    }

    function clock(s) {
      const position = heardAt(s, lag());
      return {melody:melody?.sent ? melody.id : 0, position:position ?? 0, rate:s?.playbackRate || 1, key:s?.pitchShift || 0,
        playing:!!s?.playing && position !== null && !talking()};
    }
    async function sendClock(s) {
      const next = clock(s);
      // Nothing to extrapolate while stopped, so one message is enough.
      if (sent && !next.playing && !sent.playing && next.melody === sent.melody) return;
      if (clockBusy) { clockAgain = true; return; }
      clockBusy = true;
      const at = now();
      const reply = await invoke('tune_clock', next).catch(() => null);
      clockBusy = false;
      sent = reply?.ok ? {...next,at} : null;
      if (clockAgain) { clockAgain = false; if (active()) sendClock(snapshot()); }
    }
    // Player events arrive about 40 times a second. Only a change is urgent.
    function moved(s) {
      if (!active()) return;
      const id = s?.valid && s.track ? String(s.track.id) : '';
      const next = clock(s);
      if (id !== track || !sent || next.playing !== sent.playing || next.key !== sent.key || next.rate !== sent.rate ||
          (next.playing && Math.abs(sent.position + (now() - sent.at) / 1000 * sent.rate - next.position) > .04)) tick(s);
    }

    function tick(s = snapshot()) {
      if (!active()) return;
      const id = s?.valid && s.track ? String(s.track.id) : '';
      const started = !!s?.playing && !playing;
      if (playing !== !!s?.playing) { playing = !!s?.playing; changed(); }
      if (id !== track) {
        track = id;
        melody = null;
        phase = '';
        find();
        changed();
      } else if (now() >= retryAt || (started && ['missing','stale','vocals','failed','error'].includes(phase))) find();
      upload();
      sendClock(s);
    }

    async function sendMode() {
      const reply = await invoke('set_tune', {mode}).catch(() => null);
      // Before the engine runs its sample rate, and so the delay, is unknown.
      if (live && reply?.ok && reply.result) latencyMs = reply.result.latencyMs || 0;
      return !!reply?.ok;
    }
    function follow() {
      const on = active();
      if (on && !timer) {
        sent = null;
        timer = every(tick, 250);
        unsubscribe = subscribe?.(moved) || null;
        tick();
      } else if (!on && timer) {
        cancel(timer);
        unsubscribe?.();
        timer = unsubscribe = null;
        track = phase = '';
        melody = null;
        playing = false;
        ++lookup;
      }
      changed();
    }

    return {
      state:() => ({mode,live,supported,phase,progress,track,playing,latencyMs,talking:talking()}),
      setMode(next) {
        if (!modes.includes(next) || next === mode) return;
        mode = next;
        try { storage?.setItem(key,mode); } catch { /* Lasts for this session. */ }
        if (live) sendMode().then(changed);
        follow();
      },
      // Every engine process starts with correction off and no melody. Set the
      // mode while nothing is playing yet, so going live never switches delay.
      async arm() {
        if (melody) melody.sent = false;
        latencyMs = 0;
        if (mode !== 'off') await sendMode();
      },
      setLive(on) {
        live = !!on;
        supported = true;
        if (!live) latencyMs = 0;
        follow();
      },
      // The engine's own report wins: repair whatever a restart or a lost
      // message left behind.
      observe(report) {
        if (!live) return;
        if (!!report !== supported) { supported = !!report; follow(); }
        if (!report) return;
        if (report.latencyMs !== latencyMs) { latencyMs = report.latencyMs || 0; changed(); }
        if (report.mode !== mode) sendMode();
        if (mode !== 'off' && melody?.sent && !uploading && report.melody !== melody.id) { melody.sent = false; upload(); }
      },
      refresh() { if (active() && track && phase !== 'ready' && phase !== 'busy') find(); },
      async build() {
        const id = track;
        if (!id || !prepare || building === id) return;
        building = id;
        show('busy');
        retryAt = now() + 1500;
        try { await prepare(id); }
        catch { if (building === id) building = ''; }
        if (building === id) building = '';
        if (id === track) find().then(() => { if (id === track && phase === 'missing') show('failed'); });
      },
    };
  }
  return {create,melodyRuns,heardAt};
});
