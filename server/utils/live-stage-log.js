'use strict';
// Only bounded counters, enums and a local playback offset cross the support
// boundary. Validate again at export, even if a file was replaced on disk.
const fs = require('node:fs');
const path = require('node:path');
const file = 'live-stage.jsonl';
const words = s => new Set(s.trim().split(/\s+/));
const events = words('open ready close exit failed timeout disconnected child-error restore-start restore-ready restore-error '
  + 'wait track track-error play pause seek ended clock-lost clock-recovered transport transport-result preview '
  + 'gpu-ready gpu-adapter gpu-error input-source renderer-gone renderer-error renderer-hang renderer-ready load-error '
  + 'consent role framing control control-result backup resize resize-ready resize-error obs-state obs-error '
  + 'receive input-size input-stall input-resumed input-error import-error transfer-error receiver-error performer '
  + 'scene-start scene-ready scene-error scene-black scene-recovered surface-lost surface-restored surface-replaced '
  + 'monitor-open monitor-close monitor-error pgm-start pgm-error pgm-stall pgm-resumed bridge-ready bridge-error render-stats io-stats final overflow');
const enums = {
  scene: words('abyss aurora celestia foundry glacier kagura lumen nocturne noel philharmonic pocket shore studio tidal vermilion'),
  target: words('host desk output capture gpu obs vts pvw multiview left right back'),
  action: words('play pause select seek allowVtsChanges fitFullBody stability naturalChat retryStability auto quality restore connect disconnect create add enter return'),
  mode: words('spout camera video image default static file chat show off'),
  phase: words('off source connecting authorize denied offline chat face model sampling framing manual fixed settling conflict unsupported release idle checking adjusting ready retry'),
  source: words('none quiet gpu gpu-fixed blocked followed ready'),
  status: words('idle waiting connecting live empty stale stalled retrying disconnected error closed context-lost'),
  reason: words('timeout unavailable rejected invalid busy startup closed context-lost context-restored context-replaced webgl shader gpu '
    + 'uncaught rejection script resource crashed killed oom launch-failed integrity-failure abnormal-exit clean-exit '
    + 'no-texture size copy import transfer bitmap ack port restore pending cancelled auth offline model edge '
    + 'surface-replaced empty-frame build-failed render-failed model-failed recovery-failed black blank exception render build verify failed unknown'),
};
const numbers = words('session seq song songMs seekMs clockAgeMs durationMs elapsedMs request code line width height attempts reads busy skips '
  + 'sent cancelled released errors empty pending held osr pgm rxMs maxReadMs maxGapMs maxRenderMs maxTransferMs '
  + 'framesSent framesDropped latePublished missedSlots pulses adjustments nativeErrors openFails formatFails lockFails submitted acked deferred full outstanding '
  + 'rejected received packets gpuSeq ageMs fps spoutFps dropped count latencyMs beats lyrics');
const flags = words('playing enabled authorized reused active safe manual planted auto connected receiving output exists canReturn matched followed ready ok visible idle webgl');
function clean(event, data) {
  if (!events.has(event)) return null;
  const row = { event };
  if (!data || typeof data !== 'object') return row;
  for (const [k,v] of Object.entries(data)) {
    if (numbers.has(k) && Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER) row[k] = Math.round(v);
    else if (flags.has(k) && typeof v === 'boolean') row[k] = v;
    else if (Object.hasOwn(enums,k) && enums[k].has(v)) row[k] = v;
    else if (k === 'preset' && typeof v === 'string' && /^(?:auto|original|\d{3,4}(?:-fit)?)$/.test(v)) row[k] = v;
  }
  return row;
}

// Serialized asynchronous appends in the parent keep disk I/O off both the GPU
// and the audio paths. A dead child cannot erase the last successful report.
function writer(dir, limit = 2 * 1024 * 1024) {
  let pending = Promise.resolve(), queued = 0, dropped = 0;
  const dest = path.join(dir,file);
  async function size(name) {
    try {
      const st = await fs.promises.lstat(name);
      if (!st.isFile() || st.isSymbolicLink()) throw Error('Invalid stage log');
      return st.size;
    } catch (e) { if (e.code !== 'ENOENT') throw e; return -1; }
  }
  function write(line) {
    if (queued >= 128) { dropped++; return; }
    queued++;
    pending = pending.then(async () => {
      await fs.promises.mkdir(dir,{recursive:true});
      if (await size(dest) + Buffer.byteLength(line) > limit) {
        const previous = dest + '.1';
        if (await size(previous) >= 0) await fs.promises.rename(previous,dest + '.2');
        await fs.promises.rename(dest,previous);
      }
      await fs.promises.appendFile(dest,line,{mode:0o600});
    }).catch(() => { dropped++; }).finally(() => { queued--; });
  }
  return { write, flush: () => pending, lost() {
    if (queued >= 127) return 0;
    const n = dropped; dropped = 0; return n;
  } };
}
function session(sink, now = Date.now) {
  const start = now();
  let seq = 0, song = 0, scene, clock, lastClock, stale = false;
  function record(event, data = {}) {
    const entry = clean(event,data);
    if (!entry) return;
    const at = now();
    if (entry.scene) scene = entry.scene;
    const dropped = sink.lost();
    if (dropped) record('overflow',{count:dropped});
    const row = { ...entry, at:new Date(at).toISOString(), session:start, seq:++seq, song, scene };
    if (clock) {
      row.songMs = Math.round(clock.time*1000);
      row.clockAgeMs = Math.max(0,at-lastClock);
      row.playing = clock.playing;
    }
    sink.write(JSON.stringify(row)+'\n');
  }
  function playback(packet) {
    if (packet.type === 'clock') {
      const at = now(), before = clock;
      const predicted = before && before.time + (before.playing ? (at-lastClock)*before.rate/1000 : 0);
      clock = packet; lastClock = at;
      if (stale) { stale = false; record('clock-recovered'); }
      if (before && Math.abs(clock.time-predicted) > .5) record('seek');
      if (!before || clock.playing !== before.playing) record(clock.playing ? 'play' : 'pause');
    } else if (packet.type === 'track') {
      clock = null; stale = false; song++;
      const {beatmap,lyrics} = packet.source;
      record('track',{durationMs:beatmap.duration*1000,beats:beatmap.beats.length,lyrics:lyrics.length});
    } else if (packet.type === 'wait' || packet.type === 'ended') {
      record(packet.failed ? 'track-error' : packet.type,{idle:packet.idle});
      clock = null; stale = false;
    } else if (packet.type === 'preview') record('preview',{visible:packet.visible});
  }
  return {record,playback,check() {
    if (!stale && clock?.playing && now()-lastClock > 2500) { stale = true; record('clock-lost'); }
  }};
}
function supportLines(dir, tailFile, io = fs) {
  try {
    const lines = [];
    for (const suffix of ['.1','']) {
      const name = path.join(dir,file+suffix);
      try {
        const st = io.lstatSync(name);
        if (!st.isFile() || st.isSymbolicLink()) continue;
      } catch { continue; }
      for (const raw of tailFile(name, 96*1024, io).split('\n')) {
        if (!raw || raw.length > 2048) continue;
        try {
          const data = JSON.parse(raw), row = clean(data.event,data);
          if (row && Number.isSafeInteger(row.session) && Number.isSafeInteger(row.seq) &&
              typeof data.at === 'string' && new Date(data.at).toISOString() === data.at)
            lines.push(JSON.stringify({at:data.at,...row}));
        } catch { /* partial line at either end */ }
      }
    }
    return lines;
  } catch { return []; }
}
function excerpt(lines, maxChars) {
  // Preserve the most recent faults even after long stretches of healthy video.
  const keep = new Set();
  let left = maxChars;
  for (const faultsOnly of [true,false]) {
    for (let i=lines.length-1; i>=0; i--) {
      const line = lines[i];
      if (keep.has(i) || line.length+1 > left) continue;
      if (faultsOnly && (!/error|lost|black|stall|failed|timeout|gone|hang|overflow|"ok":false/.test(line) || left < maxChars/2)) continue;
      keep.add(i); left -= line.length+1;
    }
  }
  return lines.filter((_,i) => keep.has(i));
}
module.exports = { clean, writer, session, supportLines, excerpt };
