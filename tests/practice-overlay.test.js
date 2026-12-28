'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPracticeOverlay, sanitizeStyle, sanitizeFrame, STYLE_DEFAULT, ROOM, EVENT } = require('../server/services/practice-overlay');

function fakeIo() {
  const sent = [];
  return { sent, to(room) { return { emit: (event, payload) => sent.push({ room, event, payload }) }; } };
}
function fakeSocket(id, clientType = 'controller') {
  const emitted = []; const joined = []; const relayed = [];
  return { id, clientType, emitted, joined, relayed,
    emit: (event, payload) => emitted.push({ event, payload }), join: (room) => joined.push(room),
    to: (room) => ({ emit: (event, payload) => relayed.push({ room, event, payload }) }) };
}
function tmpFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-overlay-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'practice-overlay.json');
}
const song = { key: 'k', title: '情歌', duration: 260, lines: [{ start: 1, end: 3, text: 'la', words: [{ text: 'la', start: 1, end: 3 }] }],
  notes: [{ start: 1, end: 2, midi: 69, line: 0, word: 0 }], contour: [[0, 69]] };
const frame = (t, playing = true) => ({ type: 'frame', clock: { playing, t }, trail: [{ t, raw: 69, ribbon: 69, bar: 69, ok: true, near: true, v: 0.5 }],
  notes: [[0, [[1, 1.2]], 0.2, 0.2, 0.2]], user: { t, midi: 69 }, score: { target: 90, unscorable: false }, events: [{ k: 'rating', tag: 'PERFECT', combo: 2 }] });

test('only the desktop controller may drive the overlay; read-only and remote clients are ignored', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo();
  for (const type of ['practice-overlay', 'display', 'remote', 'prompter']) {
    assert.equal(overlay.handle(io, fakeSocket('x', type), { type: 'song', song }), null, type);
  }
  assert.equal(io.sent.length, 0);
  assert.ok(overlay.handle(io, fakeSocket('a'), { type: 'song', song }));
  assert.deepEqual(io.sent.map((m) => [m.room, m.event, m.payload.type]), [[ROOM, EVENT, 'song']]);
});

test('song payload sent to OBS is bounded and drops the private pitch contour', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo();
  overlay.handle(io, fakeSocket('a'), { type: 'song', song: { ...song, notes: [...song.notes, { start: 'x' }, { start: 5, end: 4, midi: 60 }] } });
  const sent = io.sent[0].payload.song;
  assert.equal(sent.contour, undefined, 'contour is panel-only data');
  assert.equal(sent.notes.length, 1); assert.equal(sent.lines[0].words[0].text, 'la');
  assert.equal(overlay.handle(io, fakeSocket('a'), { type: 'song', song: { duration: 0 } }), null);
});

test('an idle second panel cannot pull the overlay back; a playing or seeking one takes over', async (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo();
  const a = fakeSocket('a'); const b = fakeSocket('b');
  overlay.handle(io, a, { type: 'song', song });
  assert.ok(overlay.handle(io, a, frame(10)));
  // b 閒置（沒在播）：被擋
  assert.equal(overlay.handle(io, b, frame(0, false)), null);
  assert.equal(overlay.getSnapshot().activeSocketId, 'a');
  // b 開始播：接手（等過每個面板 20ms 一包的頻率限制）
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(overlay.handle(io, b, frame(3)));
  assert.equal(overlay.getSnapshot().activeSocketId, 'b');
  // a 跳轉：搶回來
  overlay.handle(io, a, { type: 'seek', offset: 40 });
  assert.equal(overlay.getSnapshot().activeSocketId, 'a');
});

test('frames are rate limited per panel without losing data, and every field is clamped', async (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'song', song });
  assert.ok(overlay.handle(io, a, frame(1)));
  assert.equal(overlay.handle(io, a, frame(1.01)), null, 'second frame within 20ms is held back');
  // 唱完的最後一格常常緊接在前一格後面：要併進下一包送出，不能丟
  const last = { ...frame(1.02, false), score: { target: 88, unscorable: false, result: { score: 88, lines: 3, tiers: { PERFECT: 3 }, at: 1 } } };
  assert.equal(overlay.handle(io, a, last), null);
  const before = io.sent.filter((m) => m.payload.type === 'frame').length;
  await new Promise((resolve) => setTimeout(resolve, 30));
  const frames = io.sent.filter((m) => m.payload.type === 'frame');
  assert.equal(frames.length, before + 1, 'held frames go out together once');
  const merged = frames[frames.length - 1].payload;
  assert.deepEqual(merged.trail.map((p) => p.t), [1.01, 1.02], 'trail points from both frames are kept in order');
  assert.equal(merged.events.length, 2, 'rating events from both frames are kept');
  assert.equal(merged.clock.playing, false, 'latest clock wins');
  assert.equal(merged.score.result.score, 88, 'the final result survives');
  assert.equal(overlay.getSnapshot().score.result.score, 88, 'and is kept for an OBS refresh');
  const evil = sanitizeFrame({ clock: { playing: true, t: 1e9 }, trail: Array.from({ length: 500 }, (_, i) => ({ t: i, raw: 1e6, ok: 'yes' })),
    notes: Array.from({ length: 999 }, () => [1e9, [[0, 1]], 1e9, 1, 1]), events: [{ k: 'rating', tag: '<script>' }, { k: 'tag', g: { tag: 'VIBRATO', t: 1, midi: 69 } }],
    score: { target: 1e9 } });
  assert.equal(evil.clock.t, 1200); assert.equal(evil.trail.length, 120); assert.equal(evil.trail[0].raw, 140); assert.equal(evil.trail[0].ok, true);
  assert.equal(evil.notes.length, 64); assert.equal(evil.score.target, 100);
  assert.deepEqual(evil.events.map((e) => e.k), ['tag'], 'unknown rating tags are dropped');
});

test('style is sanitized, persisted on the server, fanned out to other panels and survives a restart', async (t) => {
  const file = tmpFile(t);
  const overlay = createPracticeOverlay({ file }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'style', style: { fx: 'grand', fill: '#5ec8ff', laneH: 999, bgOpacity: -5, pos: 'left', evil: 'x' } });
  const style = overlay.getStyle();
  assert.equal(style.fx, 'grand'); assert.equal(style.fill, '#5EC8FF'); assert.equal(style.laneH, 60); assert.equal(style.bgOpacity, 0);
  assert.equal(style.pos, 'bottom'); assert.equal(style.evil, undefined);
  assert.deepEqual(a.relayed.map((m) => m.event), ['practice:style'], 'other panels are told, the sender is not echoed');
  overlay.flush();
  const reloaded = createPracticeOverlay({ file });
  assert.equal(reloaded.getStyle().fx, 'grand');
  assert.deepEqual(sanitizeStyle({}), { ...STYLE_DEFAULT });
});

test('a newly connected OBS source gets style, song and clock; panel disconnect freezes the clock', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'song', song }); overlay.handle(io, a, frame(10));
  const obs = fakeSocket('obs', 'practice-overlay');
  overlay.greet(obs);
  assert.deepEqual(obs.joined, [ROOM]);
  assert.deepEqual(obs.emitted.map((m) => m.payload.type), ['style', 'song', 'frame']);
  assert.equal(obs.emitted[2].payload.clock.playing, true);
  io.sent.length = 0;
  overlay.disconnect(io, 'a');
  assert.equal(io.sent.length, 1);
  assert.equal(io.sent[0].payload.clock.playing, false, 'OBS stops instead of extrapolating forever');
  assert.ok(io.sent[0].payload.clock.t >= 10);
  assert.equal(overlay.getSnapshot().activeSocketId, null);
});

test('socket handler wires the overlay: PIN-exempt read-only type, controller-only events, disconnect hook', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes', 'socket-handler.js'), 'utf8');
  assert.match(source, /PIN_EXEMPT_CLIENT_TYPES = new Set\(\[[^\]]*'practice-overlay'/, 'rule 14: overlay must not need a PIN');
  assert.match(source, /if \(socket\.clientType === 'controller'\) \{\s*socket\.on\('practice:overlay'/);
  assert.match(source, /practiceOverlay\.disconnect\(io, socket\.id\)/);
  assert.match(source, /type === 'practice-overlay'\) \{[\s\S]{0,200}practiceOverlay\.greet\(socket\)/);
  // 疊加層是唯讀客戶端：它送出的 practice:* 事件會被 READ_ONLY_EVENTS 擋下
  const readOnly = source.match(/const READ_ONLY_EVENTS = new Set\(\[([\s\S]*?)\]\);/)[1];
  assert.doesNotMatch(readOnly, /practice:/);
});

const { sanitizeRecap } = require('../server/services/practice-overlay');
const recap = { takeId: 'take-a', trackId: 'track-a', score: 91.2, personalBest: true, previousDelta: 2.1, bestScore: 91.2,
  challenge: { challengeId: 'challenge-a', requester: '聽眾', targetScore: 90, achieved: true, rank: 2, participationCount: 3 } };

test('public recaps only reach the overlay room from the active controller and matching track', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'song', song: { ...song, trackId: 'track-a' } }); io.sent.length = 0;
  for (const type of ['practice-overlay', 'remote', 'display', 'prompter']) {
    assert.equal(overlay.handle(io, fakeSocket('a', type), { type: 'recap', recap }), null);
  }
  assert.equal(overlay.handle(io, fakeSocket('b'), { type: 'recap', recap }), null);
  assert.equal(overlay.handle(io, a, { type: 'recap', recap: { ...recap, trackId: 'old-song' } }), null);
  assert.ok(overlay.handle(io, a, { type: 'recap', recap }));
  assert.deepEqual(io.sent.map((m) => [m.room, m.event, m.payload.type]), [[ROOM, EVENT, 'recap']]);
});

test('public recap sanitizer bounds values and never forwards trace, metadata or nonfinite fabricated scores', () => {
  const out = sanitizeRecap({ ...recap, pitchTrace: [[1, 2]], score: Infinity, personalBest: 'true', previousDelta: -999, bestScore: NaN,
    takeId: 't'.repeat(500), challenge: { targetScore: 999, requester: '<img>'.repeat(500), rank: -1, participationCount: 1e9, secret: 'private' } });
  assert.equal(out.takeId.length, 128); assert.equal(out.score, null); assert.equal(out.personalBest, null);
  assert.equal(out.previousDelta, -100); assert.equal(out.bestScore, null); assert.equal(out.pitchTrace, undefined);
  assert.equal(out.challenge.targetScore, 100); assert.equal(out.challenge.requester.length, 80);
  assert.equal(out.challenge.rank, null); assert.equal(out.challenge.participationCount, 1000000); assert.equal(out.challenge.secret, undefined);
  assert.equal(sanitizeRecap({ takeId: {}, trackId: 'track-a' }), null);
  assert.equal(sanitizeRecap({ takeId: 'a', trackId: 'b', challenge: { targetScore: '90' } }).challenge, null);
});

test('recap survives result frame ordering and reconnect, and song, seek, clear reset it', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'song', song: { ...song, trackId: 'track-a' } });
  overlay.handle(io, a, { type: 'recap', recap });
  const final = { ...frame(200, false), score: { target: 91.2, result: { score: 91.2, at: 1 } } };
  overlay.handle(io, a, final);
  assert.equal(overlay.getSnapshot().recap.takeId, 'take-a', 'recap may precede result frame');
  const obs = fakeSocket('obs', 'practice-overlay'); overlay.greet(obs);
  assert.deepEqual(obs.emitted.map((m) => m.payload.type), ['style', 'song', 'frame', 'recap']);
  assert.equal(obs.emitted[3].payload.recap.takeId, 'take-a');
  overlay.handle(io, a, { type: 'seek', offset: 0 });
  assert.equal(overlay.getSnapshot().recap, null); assert.equal(overlay.getSnapshot().score, null);
  overlay.handle(io, a, { type: 'recap', recap });
  overlay.handle(io, a, { type: 'song', song: { ...song, trackId: 'track-b' } });
  assert.equal(overlay.getSnapshot().recap, null);
  assert.equal(overlay.handle(io, a, { type: 'recap', recap }), null, 'late old-song response cannot contaminate new song');
  overlay.handle(io, a, { type: 'recap', recap: { ...recap, trackId: 'track-b' } });
  overlay.handle(io, a, { type: 'clear' });
  assert.equal(overlay.getSnapshot().recap, null);
  assert.equal(overlay.handle(io, a, { type: 'recap', recap }), null);
});

test('a queued old frame cannot restore a cleared or changed song result', async (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'song', song });
  overlay.handle(io, a, frame(1)); overlay.handle(io, a, frame(2));
  overlay.handle(io, a, { type: 'clear' });
  const afterClear = io.sent.length;
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(io.sent.length, afterClear); assert.equal(overlay.getSnapshot().score, null);
  overlay.handle(io, a, { type: 'song', song });
  overlay.handle(io, a, frame(3)); overlay.handle(io, a, frame(4));
  overlay.handle(io, a, { type: 'song', song: { ...song, key: 'new' } });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(overlay.getSnapshot().score, null);
});

test('demo or unscorable final frames revoke recap claims and cannot be followed by a recap', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo(); const a = fakeSocket('a');
  overlay.handle(io, a, { type: 'song', song: { ...song, trackId: 'track-a' } });
  overlay.handle(io, a, { type: 'recap', recap });
  overlay.handle(io, a, { ...frame(200, false), score: { target: null, unscorable: true, result: { source: 'demo', score: 95 } } });
  assert.equal(overlay.getSnapshot().recap, null);
  assert.equal(overlay.handle(io, a, { type: 'recap', recap }), null);
  assert.ok(io.sent.some((m) => m.payload.type === 'recap' && m.payload.recap === null));
});

test('lyric text updates relay only from the active panel and reach late OBS sources', (t) => {
  const overlay = createPracticeOverlay({ file: tmpFile(t) }); const io = fakeIo();
  const lyricSong = { duration: 60, key: 'k', trackId: 'x', title: 't', notes: [], lines: [{ start: 1, end: 2, text: '后来', words: [{ text: '后来', start: 1, end: 2 }] }] };
  const lines = [{ text: '後來', words: ['後來'] }];
  assert.equal(overlay.handle(io, fakeSocket('a'), { type: 'lyrics', lines }), null, 'no song yet');
  overlay.handle(io, fakeSocket('a'), { type: 'song', song: lyricSong });
  io.sent.length = 0;
  assert.equal(overlay.handle(io, fakeSocket('b'), { type: 'lyrics', lines }), null, 'another panel cannot rewrite it');
  assert.equal(overlay.handle(io, fakeSocket('x', 'display'), { type: 'lyrics', lines }), null);
  assert.equal(io.sent.length, 0);
  overlay.handle(io, fakeSocket('a'), { type: 'lyrics', lines: [{ text: '後來', words: ['後來', 'extra'] }, { text: 'extra' }] });
  assert.equal(io.sent[0].payload.type, 'lyrics');
  assert.equal(io.sent[0].payload.lines.length, 1);
  assert.equal(overlay.getSnapshot().song.lines[0].text, '後來');
  assert.equal(overlay.getSnapshot().song.lines[0].words[0].text, '後來');
});

test('only an actually broadcast playing frame invokes the audience preemption hook', async t=>{
  const handler=fs.readFileSync(path.join(__dirname,'../server/routes/socket-handler.js'),'utf8');
  assert.match(handler,/onPlayingFrame: \(\) => cardShows\?\.practiceFramePlaying\?\.\(\)/);
  const io=fakeIo(),a=fakeSocket('a'),b=fakeSocket('b');
  let noticed=0;
  const overlay=createPracticeOverlay({file:tmpFile(t),onPlayingFrame(){
    assert.equal(io.sent.at(-1).event,EVENT);
    assert.equal(io.sent.at(-1).payload.clock.playing,true);
    noticed++;
  }});
  // No song/read-only/idle other panel/reset/private greet are not a broadcast
  // that removes the active audience card.
  assert.equal(overlay.handle(io,a,frame(1)),null);
  overlay.handle(io,a,{type:'song',song});
  overlay.handle(io,a,frame(1));
  assert.equal(noticed,1);
  overlay.greet(fakeSocket('obs','practice-overlay'));
  overlay.handle(io,fakeSocket('remote','remote'),frame(2));
  overlay.handle(io,b,frame(2,false));
  overlay.handle(io,a,{type:'seek',offset:10});
  assert.equal(noticed,1);
  // A coalesced playing frame is never emitted if replaced by a newer stopped
  // clock in that same pending packet.
  await new Promise(r=>setTimeout(r,25));
  overlay.handle(io,a,frame(3,false));
  overlay.handle(io,a,frame(3.01,true));
  overlay.handle(io,a,frame(3.02,false));
  await new Promise(r=>setTimeout(r,30));
  assert.equal(noticed,1);
  await new Promise(r=>setTimeout(r,25));
  overlay.handle(null,a,frame(4,true));
  assert.equal(noticed,1,'no room emission, no interruption');
  await new Promise(r=>setTimeout(r,25));
  overlay.handle(io,a,frame(5,true));
  assert.equal(noticed,2);
});
