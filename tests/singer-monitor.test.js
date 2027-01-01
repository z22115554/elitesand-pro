'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { WebSocket, WebSocketServer } = require('ws');
const { createSense } = require('../tools/singer-monitor/detect');
const { analyse, parse } = require('../tools/singer-monitor/analyse');
const { VtsReader } = require('../tools/singer-monitor/vts');
const { AppLink } = require('../tools/singer-monitor/app-link');
const { start } = require('../tools/singer-monitor/server');
const D = require('./helpers/practice-worklet-harness');

const face = (t, open, extra = {}) => ({ k: 'face', t, r: t + 10, rtt: 4, found: true, p: { EyeOpenLeft: open, EyeOpenRight: open, FaceAngleX: 0, FaceAngleY: 0, ...extra } });
const until = async (check, ms = 4000) => { const end = Date.now() + ms; while (!check()) { if (Date.now() > end) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 10)); } };
const only = (events, type) => events.filter((e) => e.type === type);

function feedFaces(sense, seconds, value) {
  const out = [];
  for (let i = 0; i < seconds * 10; i++) out.push(...sense.push(face(i * 100, ...value(i / 10))));
  return out;
}
// 走產品的音高偵測器，不自己造音高資料
function sing(seconds, frequency, envelope) {
  const d = D.detector(48000), sense = createSense(), events = [];
  d.push(D.signal(48000, seconds, frequency, { envelope, harmonics: [1, 0.5, 0.3], noise: 0.0004 }));
  for (const f of d.frames) events.push(...sense.push({ k: 'voice', f: [[f.time * 1000, f.f0, f.clarity, f.rms, f.localClarity]] }));
  return events;
}

test('eyes: a held closure counts, blinks and a wink do not', () => {
  const events = feedFaces(createSense(), 20, (t) => {
    if (t >= 10 && t < 12) return [0.05];
    if ((t + 1) % 3 < 0.2) return [0.05];                     // 眨眼
    if (t >= 15 && t < 17) return [0.8, { EyeOpenLeft: 0 }]; // 單眼
    return [0.8];
  });
  const [on, off, ...rest] = only(events, 'eyes');
  assert.equal(rest.length, 0);
  assert.equal(on.at, 10000); assert.ok(on.seen - on.at <= 600); assert.equal(off.at, 12000);
});

test('eyes: the threshold follows how open this person usually is, and half-closed is not closed', () => {
  for (const usual of [0.45, 1]) {
    const events = feedFaces(createSense(), 14, (t) => [t >= 6 && t < 8 ? usual * 0.55 : t >= 10 && t < 12 ? usual * 0.1 : usual]);
    assert.deepEqual(only(events, 'eyes').map((e) => e.at), [10000, 12000]);
  }
});

test('losing the face ends the state instead of holding it', () => {
  const sense = createSense();
  feedFaces(sense, 6, (t) => [t >= 4 ? 0 : 0.8]);
  assert.equal(sense.state().eyes, true);
  sense.push({ k: 'face', t: 6100, r: 6100, found: false, p: {} });
  assert.equal(sense.state().eyes, false);
  const silent = createSense();
  feedFaces(silent, 6, (t) => [t >= 4 ? 0 : 0.8]);
  const events = silent.push(face(9000, 0));   // 中間三秒沒有資料
  assert.equal(events.find((e) => e.type === 'eyes').phase, 'end');
});

test('head: turning away and looking down are reported, small sway is not', () => {
  const events = feedFaces(createSense(), 24, (t) => [0.8, t >= 10 && t < 12 ? { FaceAngleX: 20 } : t >= 16 && t < 18 ? { FaceAngleY: -18 } : { FaceAngleX: 6 * Math.sin(t) }]);
  assert.deepEqual(only(events, 'away').filter((e) => e.phase === 'start').map((e) => e.direction), ['+x', 'down']);
});

test('voice: a vibrato note is one hold and its release is known within 0.3 seconds', () => {
  const vibrato = (t) => 440 * 2 ** (0.6 * Math.sin(2 * Math.PI * 5.5 * t) / 12);
  const events = sing(4, vibrato, (t) => (t >= 0.5 && t < 2.8 ? 1 : 0));
  const hold = only(events, 'hold'), phrase = only(events, 'sing');
  assert.deepEqual(hold.map((e) => e.phase), ['start', 'end']);
  assert.deepEqual(phrase.map((e) => e.phase), ['start', 'end']);
  for (const e of [hold[1], phrase[1]]) { assert.ok(Math.abs(e.at - 2800) < 60, `${e.type} ${e.at}`); assert.ok(e.seen - e.at <= 230); }
});

test('voice: a consonant-length break stays inside the phrase, and a new pitch is a new note', () => {
  const events = sing(4, (t) => (t < 1.6 ? 330 : 440), (t) => (t < 0.4 || (t >= 1.6 && t < 1.7) || t >= 3 ? 0 : 1));
  assert.equal(only(events, 'sing').length, 2);
  assert.equal(only(events, 'hold').filter((e) => e.phase === 'start').length, 2);
});

test('report: guided closures are scored by themselves and idle mistakes are counted per minute', () => {
  const records = [{ k: 'meta', v: 1, t: 0, r: 0 }], cue = (t, name) => records.push({ k: 'cue', t, r: t, name });
  const closed = (t) => (t >= 10000 && t < 12500) || (t >= 15000 && t < 17500) || (t >= 60000 && t < 61500);
  for (let t = 0; t <= 80000; t += 100) {
    if (t === 5000) cue(t, 'open'); if (t === 9700) cue(t, 'closed'); if (t === 12200) cue(t, 'open');
    if (t === 14700) cue(t, 'closed'); if (t === 17200) cue(t, 'open'); if (t === 20000) cue(t, null);
    records.push(face(t, closed(t) ? 0 : 0.8));
  }
  const { checks, events } = analyse(records);
  assert.deepEqual([checks.eyes.right, checks.eyes.wrong, checks.eyes.unmarked, checks.eyes.guidedCaught], [2, 0, 1, 2]);
  assert.equal(checks.idle.wrong, 1);
  assert.ok(Math.abs(checks.idle.ms - 60000) < 200);
  const id = events.filter((e) => e.type === 'eyes')[2].id;
  assert.equal(analyse(records, { [id]: 'right' }).checks.idle.wrong, 0);
  // 同一個誤判發生在播歌的時候，要算進唱歌那一欄，而且沒標之前不能當作沒事
  const song = { k: 'song', t: 50000, r: 50000, song: { id: 'a', title: 'A', offset: 0, lines: [] } }, play = { k: 'clock', t: 50000, r: 50000, pos: 0, playing: true, rate: 1 };
  const i = records.findIndex((r) => r.t >= 50000), sung = [...records.slice(0, i), song, play, ...records.slice(i)];
  const before = analyse(sung).checks, after = analyse(sung, { [id]: 'wrong' }).checks;
  assert.deepEqual([before.idle.wrong, before.singing.n, before.singing.unmarked, after.singing.unmarked, after.singing.wrong], [0, 1, 1, 0, 1]);
  assert.equal(parse('{"k":"meta"}\n{"k":"fa').length, 1);
});

function fakeVts({ deny = false } = {}) {
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' }), asked = [];
  wss.on('connection', (ws) => ws.on('message', (raw) => {
    const m = JSON.parse(raw); asked.push(m);
    const reply = (messageType, data) => ws.send(JSON.stringify({ apiName: 'VTubeStudioPublicAPI', apiVersion: '1.0', requestID: m.requestID, messageType, data }));
    if (m.messageType === 'AuthenticationTokenRequest') deny ? reply('APIError', { errorID: 50, message: 'denied' }) : reply('AuthenticationTokenResponse', { authenticationToken: 'abc' });
    if (m.messageType === 'AuthenticationRequest') reply('AuthenticationResponse', { authenticated: m.data.authenticationToken === 'abc' });
    if (m.messageType === 'FaceFoundRequest') reply('FaceFoundResponse', { found: true });
    if (m.messageType === 'InputParameterListRequest') reply('InputParameterListResponse', { defaultParameters: [{ name: 'EyeOpenLeft', value: 0.71234567 }], customParameters: [{ name: 'Other', value: 1 }] });
  }));
  return new Promise((resolve) => wss.on('listening', () => resolve({ url: `ws://127.0.0.1:${wss.address().port}`, asked, close: () => { for (const c of wss.clients) c.terminate(); wss.close(); } })));
}

test('VTube Studio is only ever read, the grant is reused, and a refusal is not asked again', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'singer-')), tokenFile = path.join(dir, 'token.json');
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const vts = await fakeVts();
  for (let round = 0; round < 2; round++) {
    const reader = new VtsReader({ url: vts.url, tokenFile, intervalMs: 10 }); let seen;
    reader.on('face', (f) => { seen = f; }); reader.start();
    await until(() => seen); assert.deepEqual(seen.p, { EyeOpenLeft: 0.7123 });
    await assert.rejects(reader.ask('InjectParameterDataRequest', {}), /read-only/);
    reader.stop();
  }
  vts.close();
  const kinds = vts.asked.map((m) => m.messageType);
  assert.equal(kinds.filter((k) => k === 'AuthenticationTokenRequest').length, 1);
  assert.deepEqual([...new Set(kinds)].sort(), ['AuthenticationRequest', 'AuthenticationTokenRequest', 'FaceFoundRequest', 'InputParameterListRequest']);
  assert.ok(vts.asked.filter((m) => m.data?.pluginName).every((m) => m.data.pluginName.length >= 3 && m.data.pluginName.length <= 32));

  const refusing = await fakeVts({ deny: true });
  const reader = new VtsReader({ url: refusing.url, tokenFile: path.join(dir, 'none.json'), retryMs: 10 });
  reader.start(); await until(() => reader.state === 'denied'); await new Promise((r) => setTimeout(r, 80));
  assert.equal(refusing.asked.length, 1);
  reader.stop(); refusing.close();
});

test('the playback clock follows seek, pause, speed and song changes', () => {
  const link = new AppLink({}), at = (s) => Math.round(link.position(link.clock.t + s * 1000) * 100) / 100;
  link.receive('state:recovery', { currentTrack: { id: 'a', title: 'A', parsedLyrics: [{ time: 31380, duration: 4000, text: 'x' }] }, currentTime: 10, isPlaying: true, playbackRate: 1, playbackAgeMs: 500, currentOffset: 200 });
  assert.equal(at(2), 12.5); assert.deepEqual(link.song.lines, [{ t: 31.38, d: 4, text: 'x' }]); assert.equal(link.song.offset, 200);
  link.receive('speed:update', 0.5); link.receive('play:seek', 40); assert.equal(at(2), 41);
  link.receive('play:toggle', { playing: false }); link.receive('lyrics:sync', { currentTime: 50, streamDelayMs: 300 });
  assert.equal(at(5), 50); assert.equal(link.clock.delay, 300);
  link.receive('play:track', { id: 'b', autoplay: false }); assert.equal(at(1), 0); assert.equal(link.song.id, 'b');
  link.receive('play:stop'); assert.equal(link.song, null); assert.equal(link.position(), 0);
});

test('the local server records only the tab that owns the microphone and refuses other sites', async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'singer-')), dead = 'ws://127.0.0.1:9';
  const server = await start({ port: 0, data, vts: dead, app: 'http://127.0.0.1:9' }), host = `127.0.0.1:${server.port}`;
  t.after(async () => { await server.stop(); fs.rmSync(data, { recursive: true }); });
  const get = (headers) => new Promise((resolve) => http.get({ host: '127.0.0.1', port: server.port, path: '/api/sessions', headers }, (r) => { r.resume(); resolve(r.statusCode); }));
  assert.equal(await get({}), 200); assert.equal(await get({ host: 'evil.example' }), 403);
  await assert.rejects(new Promise((resolve, reject) => { const w = new WebSocket(`ws://${host}/live`, { origin: 'http://evil.example' }); w.on('open', resolve); w.on('error', reject); }));
  const tab = () => new Promise((resolve) => { const w = new WebSocket(`ws://${host}/live`, { origin: `http://${host}` }); w.inbox = []; w.on('message', (m) => w.inbox.push(JSON.parse(m))); w.on('open', () => resolve(w)); });
  const a = await tab(), b = await tab(), say = (w, m) => w.send(JSON.stringify(m)), last = (w) => w.inbox.findLast((m) => m.k === 'status');
  say(a, { k: 'mic', on: true, label: 'one' }); say(a, { k: 'record', on: true }); await until(() => last(a)?.recording);
  say(b, { k: 'mic', on: true, label: 'two' }); await until(() => last(b));
  const now = Date.now(); say(b, { k: 'voice', f: [[now, 220, 0.9, 0.1, 0.9], [now, 'x', 0, 0, 0]] }); await until(() => last(b).mic);
  say(a, { k: 'voice', f: [[now, 999, 0.9, 0.1, 0.9]] }); say(a, { k: 'cue', name: 'nonsense' }); say(a, { k: 'cue', name: 'chat' }); say(a, { k: 'record', on: false });
  await until(() => a.inbox.some((m) => m.k === 'saved'));
  const id = a.inbox.find((m) => m.k === 'saved').id, file = path.join(data, `${id}.jsonl`);
  await until(() => fs.readFileSync(file, 'utf8').includes('"cue"'));
  const records = parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(records.filter((r) => r.k === 'voice').map((r) => r.f[0][1]), [220]);
  assert.deepEqual(records.filter((r) => r.k === 'cue').map((r) => r.name), ['chat']);
  const mark = (origin, event) => fetch(`http://${host}/api/mark?id=${id}`, { method: 'POST', headers: { origin }, body: JSON.stringify({ event, verdict: 'right' }) }).then((r) => r.status);
  assert.equal(await mark('http://evil.example', 'eyes@1'), 403); assert.equal(await mark(`http://${host}`, '../x'), 400); assert.equal(await mark(`http://${host}`, 'eyes@1'), 200);
});
