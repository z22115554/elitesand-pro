'use strict';
/**
 * 歌手監看器：記錄主播唱歌時的表情與聲音數值，用來判斷這些訊號夠不夠準、能不能拿來影響導播。
 * 獨立小工具，不屬於聲嶼本體，也不會改到直播畫面：
 *   聲嶼以唯讀身分連線，VTube Studio 只讀不寫，資料只存在這台電腦。
 *
 *   node tools/singer-monitor/server.js [--port 3177] [--app http://127.0.0.1:3000] [--vts ws://127.0.0.1:8001] [--data 資料夾] [--no-open]
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { WebSocketServer } = require('ws');
const { VtsReader } = require('./vts');
const { AppLink } = require('./app-link');
const { createSense, DEFAULTS } = require('./detect');
const { parse, analyse } = require('./analyse');

const ROOT = path.resolve(__dirname, '../..');
const PAGES = { '/': 'record.html', '/report': 'report.html', '/style.css': 'style.css' };
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const CUES = new Set(['open', 'closed', 'chat', 'lyrics']);
const ID = /^\d{8}-\d{6}$/;

function voiceFrames(input, now) {
  if (!Array.isArray(input) || input.length > 200) return [];
  return input.filter((f) => Array.isArray(f) && f.length === 5 && f.every(Number.isFinite) && Math.abs(f[0] - now) < 10000);
}

function start(options = {}) {
  const port = options.port ?? 3177;
  const data = options.data || path.join(ROOT, '.local', 'singer-monitor');
  fs.mkdirSync(data, { recursive: true });
  const vts = new VtsReader({ url: options.vts, tokenFile: path.join(data, 'vts-token.json') });
  const app = new AppLink({ url: options.app });
  let sense = createSense(), recording = null, mic = null, lastVoice = 0, recent = [];

  const file = (id, ext) => path.join(data, id + ext);
  const write = (record) => { recording?.stream.write(JSON.stringify(record) + '\n'); };
  function feed(record) {
    write(record);
    for (const e of sense.push(record)) recent.push({ ...e, lag: record.r - e.at });
    if (recent.length > 40) recent = recent.slice(-40);
  }
  const songRecord = () => ({ k: 'song', t: Date.now(), r: Date.now(), song: app.song });
  const clockRecord = (c = app.clock) => ({ k: 'clock', r: Date.now(), ...c });
  vts.on('face', (f) => feed({ k: 'face', r: Date.now(), ...f }));
  app.on('song', () => write(songRecord()));
  app.on('clock', (c) => write(clockRecord(c)));

  function record(on) {
    if (on === !!recording) return;
    if (!on) { const { stream, id } = recording; recording = null; stream.end(); return id; }
    const d = new Date(), two = (n) => String(n).padStart(2, '0');
    const id = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
    recording = { id, since: Date.now(), stream: fs.createWriteStream(file(id, '.jsonl'), { flags: 'wx' }) };
    recording.stream.on('error', (e) => { console.error('寫入紀錄失敗：', e.message); recording = null; });
    write({ k: 'meta', v: 1, t: Date.now(), r: Date.now(), mic: mic?.label, detect: DEFAULTS });
    write(songRecord()); write(clockRecord({ ...app.clock, t: Date.now(), pos: app.position() }));
  }

  const send = (res, code, body, type = 'application/json') => {
    res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const hosts = () => { const p = server.address().port; return [`127.0.0.1:${p}`, `localhost:${p}`]; };
  const readMarks = (id) => { try { return JSON.parse(fs.readFileSync(file(id, '.marks.json'), 'utf8')); } catch { return {}; } };
  const server = http.createServer((req, res) => {
    if (!hosts().includes(req.headers.host)) return send(res, 403, { error: 'host' });
    const url = new URL(req.url, 'http://127.0.0.1'), id = url.searchParams.get('id');
    if (req.method === 'POST') {
      if (!hosts().some((h) => req.headers.origin === `http://${h}`)) return send(res, 403, { error: 'origin' });
      if (url.pathname !== '/api/mark' || !ID.test(id || '')) return send(res, 404, { error: 'not found' });
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 2000) req.destroy(); });
      req.on('end', () => {
        try {
          const { event, verdict } = JSON.parse(body), marks = readMarks(id);
          if (!/^eyes@\d+$/.test(event) || ![null, 'right', 'wrong'].includes(verdict)) throw new Error('bad mark');
          if (verdict) marks[event] = verdict; else delete marks[event];
          fs.writeFileSync(file(id, '.marks.json'), JSON.stringify(marks));
          send(res, 200, { ok: true });
        } catch { send(res, 400, { error: 'bad request' }); }
      });
      return;
    }
    if (PAGES[url.pathname]) return send(res, 200, fs.readFileSync(path.join(__dirname, PAGES[url.pathname])), TYPES[path.extname(PAGES[url.pathname])]);
    if (url.pathname === '/worklet.js') return send(res, 200, fs.readFileSync(path.join(ROOT, 'public/js/practice/pitch-detector-worklet.js')), TYPES['.js']);
    if (url.pathname === '/api/sessions') {
      return send(res, 200, fs.readdirSync(data).filter((f) => f.endsWith('.jsonl')).map((f) => ({ id: f.slice(0, -6), bytes: fs.statSync(path.join(data, f)).size, live: f.slice(0, -6) === recording?.id })).sort((a, b) => (a.id < b.id ? 1 : -1)));
    }
    if (url.pathname === '/api/session' && ID.test(id || '') && fs.existsSync(file(id, '.jsonl'))) {
      return send(res, 200, { id, ...analyse(parse(fs.readFileSync(file(id, '.jsonl'), 'utf8')), readMarks(id)) });
    }
    send(res, 404, { error: 'not found' });
  });

  const wss = new WebSocketServer({ server, path: '/live', maxPayload: 64 * 1024, verifyClient: ({ req }) => hosts().includes(req.headers.host) && hosts().some((h) => req.headers.origin === `http://${h}`) });
  wss.on('connection', (ws) => {
    ws.on('error', () => {});
    ws.on('close', () => { if (mic?.ws === ws) mic = null; });
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      const now = Date.now();
      if (m.k === 'mic') mic = m.on ? { ws, label: String(m.label || '').slice(0, 120) } : (mic?.ws === ws ? null : mic);
      // 開了兩個分頁時只收最後按下收音的那一個，否則同一段聲音會記兩次
      else if (m.k === 'voice' && mic?.ws === ws) { const f = voiceFrames(m.f, now); if (f.length) { lastVoice = now; feed({ k: 'voice', r: now, f }); } }
      else if (m.k === 'cue' && (m.name === null || CUES.has(m.name))) write({ k: 'cue', t: now, r: now, name: m.name });
      else if (m.k === 'record') { const id = record(m.on === true); if (id) ws.send(JSON.stringify({ k: 'saved', id })); }
      else if (m.k === 'vts-allow') vts.allowAgain();
    });
  });
  const timer = setInterval(() => {
    if (!wss.clients.size) return;
    const s = sense.state(), line = app.song?.lines.findLast((l) => l.t <= app.position() + app.song.offset / 1000);
    const message = JSON.stringify({ k: 'status', vts: vts.state, found: vts.found, eyes: vts.eyes, rtt: vts.rtt, app: app.state,
      song: app.song && { title: app.song.title, artist: app.song.artist, line: line?.text || '', pos: app.position(), playing: app.clock.playing },
      mic: !!mic && Date.now() - lastVoice < 1000, sense: s, events: recent, recording: recording && { id: recording.id, ms: Date.now() - recording.since } });
    recent = [];
    for (const c of wss.clients) if (c.readyState === 1) c.send(message);
  }, 100);

  const stop = () => new Promise((resolve) => {
    clearInterval(timer); record(false); vts.stop(); app.stop();
    for (const c of wss.clients) c.terminate();
    server.close(resolve);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => { vts.start(); app.start(); resolve({ port: server.address().port, data, stop }); });
  });
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

if (require.main === module) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
  start({ port: arg('port') && Number(arg('port')), app: arg('app'), vts: arg('vts'), data: arg('data') }).then(({ port, data, stop }) => {
    const url = `http://127.0.0.1:${port}/`;
    console.log(`歌手監看器：${url}\n紀錄存在：${data}\n按 Ctrl+C 結束`);
    if (!process.argv.includes('--no-open')) openBrowser(url);
    for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => stop().then(() => process.exit(0)));
  }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? '這個連接埠已經有程式在用。監看器可能已經開著，或用 --port 換一個。' : e.message);
    process.exit(1);
  });
}
module.exports = { start };
