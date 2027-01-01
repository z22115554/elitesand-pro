'use strict';
// 以「歌詞預覽」的唯讀身分連到聲嶼：伺服器不接受這個身分的任何操作，也不會把它算成 OBS 來源。
// 專案沒有 socket.io-client，這裡只實作收事件要用到的最小協定。
const { WebSocket } = require('ws');
const { EventEmitter } = require('node:events');

const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
function lyricLines(lines) {
  if (!Array.isArray(lines)) return [];
  // 聲嶼的歌詞時間是毫秒，這裡一律用秒
  return lines.map((l) => ({ t: num(l?.time, NaN) / 1000, d: num(l?.duration) / 1000, text: String(l?.text ?? '').slice(0, 200) }))
    .filter((l) => Number.isFinite(l.t) && l.text.trim()).slice(0, 2000);
}

class AppLink extends EventEmitter {
  constructor({ url = 'http://127.0.0.1:3000', retryMs = 3000 }) {
    super();
    this.url = `${url.replace(/^http/, 'ws').replace(/\/$/, '')}/socket.io/?EIO=4&transport=websocket`;
    this.retryMs = retryMs; this.state = 'offline'; this.closed = false;
    this.song = null; this.clock = { t: 0, pos: 0, playing: false, rate: 1 };
  }
  set(state) { if (state !== this.state) { this.state = state; this.emit('state', state); } }
  start() {
    if (this.closed) return;
    const ws = this.ws = new WebSocket(this.url, { handshakeTimeout: 2200, maxPayload: 32 * 1024 * 1024, perMessageDeflate: false, followRedirects: false });
    ws.on('error', () => {});
    ws.on('close', () => { this.set('offline'); if (!this.closed) this.retry = setTimeout(() => this.start(), this.retryMs); });
    ws.on('message', (raw) => {
      const s = raw.toString();
      if (s[0] === '0') ws.send('40{"clientType":"display-preview"}');
      else if (s[0] === '2') ws.send('3');
      else if (s.startsWith('40')) { this.set('ready'); ws.send('42["client:type","display-preview"]'); }
      else if (s.startsWith('44')) ws.close();
      // 其他事件（音訊頻譜等）一秒幾十次，先看名字再解析
      else if (/^42\["(?:play:(?:track|toggle|stop|seek)|lyrics:(?:sync|romanized)|offset:update|speed:update|state:recovery)"/.test(s)) {
        try { const [name, data] = JSON.parse(s.slice(2)); this.receive(name, data); } catch { /* 格式不符就略過 */ }
      }
    });
  }
  position(now = Date.now()) {
    const c = this.clock;
    return this.song ? c.pos + (c.playing ? (now - c.t) / 1000 * c.rate : 0) : 0;
  }
  tick(patch, now = Date.now()) {
    const pos = this.position(now);
    this.clock = { ...this.clock, t: now, pos, ...patch };
    this.emit('clock', { ...this.clock });
  }
  load(track, offset) {
    this.song = track ? { id: String(track.id ?? ''), title: String(track.title ?? ''), artist: String(track.artist ?? ''),
      offset: num(offset), lines: lyricLines(track.parsedLyrics) } : null;
    this.emit('song', this.song);
  }
  receive(name, d) {
    if (name === 'state:recovery') {
      const age = d?.playbackAgeMs >= 0 && d.playbackAgeMs <= 30000 ? d.playbackAgeMs / 1000 : 0;
      const rate = num(d?.playbackRate, 1) || 1, playing = d?.isPlaying === true;
      const track = d?.currentTrack;
      if ((track?.id ?? null) !== (this.song?.id ?? null)) {
        this.load(track && { ...track, parsedLyrics: track.parsedLyrics }, d.currentOffset);
      }
      this.tick({ pos: num(d?.currentTime) + (playing ? age * rate : 0), playing, rate });
    } else if (name === 'play:track') { this.load(d, d?.offset); this.tick({ pos: 0, playing: d?.autoplay !== false }); }
    else if (name === 'play:toggle') this.tick({ playing: d?.playing === true });
    else if (name === 'play:stop') { this.load(null); this.tick({ pos: 0, playing: false }); }
    else if (name === 'play:seek') { if (Number.isFinite(d)) this.tick({ pos: Math.max(0, d) }); }
    else if (name === 'speed:update') { const rate = num(typeof d === 'object' ? d?.rate : d, 1); if (rate > 0) this.tick({ rate }); }
    // 只有原始歌詞的歌，逐行時間會晚一步才送來
    else if (name === 'lyrics:romanized') { if (this.song && Array.isArray(d?.parsedLyrics)) { this.song.lines = lyricLines(d.parsedLyrics); this.emit('song', this.song); } }
    else if (name === 'offset:update') { if (this.song && d?.trackId === this.song.id) { this.song.offset = num(d.offset); this.emit('song', this.song); } }
    else if (name === 'lyrics:sync' && Number.isFinite(d?.currentTime)) {
      // 送到直播的聲音可能延後（streamDelayMs），主播耳機聽到的仍是 currentTime，所以只記下來、不套用
      this.tick({ pos: d.currentTime, delay: num(d.streamDelayMs) });
    }
  }
  stop() { this.closed = true; clearTimeout(this.retry); this.ws?.terminate(); }
}
module.exports = { AppLink, lyricLines };
