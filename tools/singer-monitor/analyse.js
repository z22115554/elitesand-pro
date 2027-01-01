'use strict';
// 把一份錄製紀錄重播一次，整理成報告要用的資料。判斷和錄製當下跑的是同一份 detect.js。
const { createSense, midi, quantile } = require('./detect');

const CLOSED = 'closed';
const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

function parse(text) {
  const records = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try { records.push(JSON.parse(line)); } catch { /* 錄到一半斷電，最後一行可能不完整 */ }
  }
  return records;
}

function analyse(records, marks = {}, options) {
  const sense = createSense(options);
  const meta = records.find((r) => r.k === 'meta') || {};
  const open = new Map(), events = [], face = [], voice = [], cues = [], songs = [], rtt = [], lags = { hold: [], sing: [] };
  let end = meta.t || 0, song = null, playing = false, lastVoice = -Infinity;
  const spans = [];   // 有歌在播的時段
  const setPlaying = (t, on) => {
    if (on === playing) return;
    playing = on;
    if (on) spans.push({ start: t, end: null }); else spans[spans.length - 1].end = t;
  };
  for (const r of records) {
    if (r.r) end = Math.max(end, r.r);
    if (r.k === 'song') {
      song = r.song ? { ...r.song, clock: [] } : null;
      const last = songs[songs.length - 1];
      if (song && last?.id === song.id) { last.offset = song.offset; last.lines = song.lines; song = last; }
      else if (song) songs.push(song);
      if (!song) setPlaying(r.t, false);
    } else if (r.k === 'clock') {
      song?.clock.push([r.t, r.pos, r.playing ? r.rate : 0]);
      setPlaying(r.t, !!song && r.playing);
    } else if (r.k === 'cue') {
      const last = cues[cues.length - 1];
      if (last && !last.end) last.end = r.t;
      if (r.name) cues.push({ name: r.name, start: r.t, end: null });
    }
    for (const e of sense.push(r)) {
      if (e.phase === 'start') {
        const x = { id: `${e.type}@${Math.round(e.at)}`, type: e.type, start: e.at, end: null, startLag: r.r - e.at, midi: e.midi, direction: e.direction };
        open.set(e.id, x); events.push(x);
      } else {
        const x = open.get(e.id);
        x.end = e.at; x.endLag = r.r - e.at; if (e.midi) x.midi = e.midi;
        lags[e.type]?.push(x.endLag);
        open.delete(e.id);
      }
    }
    if (r.k === 'face') {
      const s = sense.state();
      rtt.push(r.rtt);
      face.push([r.t, r.found && Number.isFinite(s.eyeRatio) ? +s.eyeRatio.toFixed(3) : null, r.found ? +(s.yaw || 0).toFixed(1) : null, r.found ? +(s.pitch || 0).toFixed(1) : null]);
    } else if (r.k === 'voice') {
      for (const f of r.f) if (f[0] - lastVoice >= 28) { lastVoice = f[0]; voice.push([f[0], f[1] > 0 && f[2] >= 0.75 ? +midi(f[1]).toFixed(2) : null, +(20 * Math.log10(Math.max(f[3], 1e-5))).toFixed(1)]); }
    }
  }
  for (const x of open.values()) x.end = end;
  if (spans.length && !spans[spans.length - 1].end) spans[spans.length - 1].end = end;
  if (cues.length && !cues[cues.length - 1].end) cues[cues.length - 1].end = end;

  // ── 閉眼：跟著做的段落知道答案；唱歌的段落要人標 ──
  const eyes = events.filter((e) => e.type === 'eyes');
  const closed = cues.filter((c) => c.name === CLOSED);
  const cueStart = cues[0]?.start, cueEnd = cues[cues.length - 1]?.end;
  // 人聽到指示到真的張眼會慢一點，留半秒
  const during = (e, c) => overlap(e.start, e.end, c.start, c.end + 500) >= 500;
  let right = 0, wrong = 0, unmarked = 0;
  for (const e of eyes) {
    const guided = cues.length && overlap(e.start, e.end, cueStart, cueEnd) > 0;
    e.verdict = guided ? (closed.some((c) => during(e, c)) ? 'right' : 'wrong') : (marks[e.id] || null);
    e.guided = !!guided;
    if (e.verdict === 'right') right++; else if (e.verdict === 'wrong') wrong++; else unmarked++;
  }
  // 沒在唱歌的時間：看聊天室、低頭看歌詞、講話
  const idle = cues.filter((c) => c.name === 'chat' || c.name === 'lyrics').map((c) => [c.start, c.end]);
  const busy = [...spans.map((s) => [s.start, s.end]), ...(cues.length ? [[cueStart, cueEnd]] : [])].sort((a, b) => a[0] - b[0]);
  let at = meta.t || 0;
  for (const [a, b] of [...busy, [end, end]]) { if (a - at > 5000) idle.push([at, a]); at = Math.max(at, b); }
  const idleMs = idle.reduce((s, [a, b]) => s + b - a, 0);
  const idleWrong = eyes.filter((e) => e.verdict !== 'right' && idle.some(([a, b]) => overlap(e.start, e.end, a, b) > 0)).length;
  // 邊看歌詞邊唱的誤判只有人看得出來，所以另外列出標成錯的和還沒標的
  const singing = eyes.filter((e) => !e.guided && spans.some((s) => overlap(e.start, e.end, s.start, s.end) > 0));
  const singingMs = spans.reduce((s, x) => s + x.end - x.start, 0), singingWrong = singing.filter((e) => e.verdict === 'wrong').length;
  const level = (name) => {
    const v = face.filter((f) => f[1] !== null && cues.some((c) => c.name === name && f[0] > c.start + 700 && f[0] < c.end)).map((f) => f[1]);
    return v.length ? quantile(v, 0.5) : null;
  };
  const stat = (v) => (v.length ? { n: v.length, p50: Math.round(quantile(v, 0.5)), p90: Math.round(quantile(v, 0.9)) } : null);
  const firstReady = face.findIndex((f) => f[1] !== null);   // 前三秒在認識平常睜眼的程度，不算漏掉
  const faceMs = face.length > 1 ? (face[face.length - 1][0] - face[0][0]) / (face.length - 1) : null;
  return {
    start: meta.t || 0, end, meta: { mic: meta.mic, version: meta.v }, events, face, voice, cues, songs, spans, idle,
    checks: {
      eyes: { right, wrong, unmarked, guidedAsked: closed.length, guidedCaught: closed.filter((c) => eyes.some((e) => during(e, c))).length,
        open: level('open'), closed: level(CLOSED), lyrics: level('lyrics'), chat: level('chat') },
      idle: { ms: idleMs, wrong: idleWrong, perMinute: idleMs >= 10000 ? idleWrong / (idleMs / 60000) : null },
      singing: { ms: singingMs, n: singing.length, wrong: singingWrong, unmarked: singing.filter((e) => !e.verdict).length, perMinute: singingMs >= 10000 ? singingWrong / (singingMs / 60000) : null },
      hold: stat(lags.hold), sing: stat(lags.sing),
      vts: { rtt: stat(rtt), everyMs: faceMs && Math.round(faceMs), lost: firstReady < 0 ? face.length : face.slice(firstReady).filter((f) => f[1] === null).length, n: face.length },
    },
  };
}
module.exports = { parse, analyse };
