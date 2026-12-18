'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { createPracticeCards, MAX_PORTRAIT_BYTES } = require('../server/services/practice-cards');
const rules = require('../server/services/practice-cards-data.gen');
const scoring = require('../public/js/practice/practice-scoring');

function collection(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-cards-'));
  const start = () => createPracticeCards({ dir, random: () => 0, ...options });
  let store = start();
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { dir, store, reopen() { store.close(); store = start(); return store; } };
}
function take(eventId, score = 84.99) {
  return {
    eventId, trackId: 'song-id', song: '夜行頻率',
    result: { source: 'mic', scope: { type: 'full' }, score, key: 2, scoreMode: 'strict',
      tiers: { PERFECT: 7, GREAT: 1, GOOD: 1, MISS: 1 }, lines: 10, maxCombo: 6,
      tech: { VIBRATO: 2, SLIDE: 3 }, pitchTrace: [123, 234, 345] },
  };
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6jyFcAAAAASUVORK5CYII=', 'base64');

for (const backend of ['default', 'json']) {
  test(backend + ': official draws persist across restarts and reveal once', t => {
    const c = collection(t, backend === 'json' ? { sqlite: null } : {});
    const s = c.store;
    assert.equal(s.summary().settings.enabled, false);
    assert.throws(() => s.issue(take('x')), { code: 'DISABLED' });
    s.update({ singer: '雲音', enabled: true, obs: true, depth: 150, mode: 'manual' });
    const { card } = s.issue(take('x'));
    const db = backend === 'default' && process.getBuiltinModule?.('node:sqlite');
    assert.ok(fs.existsSync(path.join(c.dir, db ? 'collection.db' : 'collection.json')));
    assert.equal(card.grade, 'SSR');
    assert.equal(card.spec.score, 85);
    assert.equal(card.spec.scoreMode, 'strict');
    assert.equal(card.spec.maxCombo, 6);
    assert.equal(card.spec.key, '+2');
    assert.equal(card.spec.singer, '雲音');
    assert.equal(card.spec.sample, false);
    assert.deepEqual(card.spec.stats, [70, 90, 60]);
    assert.deepEqual(card.spec.badges, ['vibrato', 'slide']);
    assert.equal(card.spec.tech.VIBRATO, 2);
    assert.equal(JSON.stringify(card).includes('pitchTrace'), false);
    assert.equal(card.opened, false);
    const restored = c.reopen();
    assert.deepEqual(restored.issue(take('x', 99)), { card, reused: true });
    assert.equal(restored.state().settings.depth, 150);
    assert.equal(restored.state().records[0].spec, undefined);
    assert.equal(restored.state().records[0].portrait, undefined);
    assert.equal(restored.summary().pending, 1);
    assert.equal(restored.summary().owned, 0);
    assert.deepEqual(restored.open(card.id), { ...card, opened: true });
    assert.equal(restored.open(card.id).opened, true);
    assert.equal(restored.summary().pending, 0);
    assert.throws(() => restored.open('fake'), { code: 'NOT_FOUND' });
    const final = c.reopen();
    assert.equal(final.summary().owned, 1);
    assert.equal(final.get(card.id).opened, true);
    const next = final.issue(take('y', 99)).card;
    assert.notEqual(next.id, card.id);
    assert.equal(next.spec.number, 2);
    assert.equal(next.spec.grade, 'LR');
    assert.ok(next.spec.achievements.some(a => a.includes('升級')));
    assert.ok(next.spec.achievements.some(a => a.includes('最佳')));
    assert.deepEqual(final.state().records.map(r => r.eventId), ['y', 'x']);
  });
}

test('perfect lines and full combo do not replace the duration-weighted practice score', t => {
  const { store } = collection(t);
  store.update({ enabled: true });
  // Four seconds at 100% and one at 86% score 97.2, still a PERFECT line.
  const profile = scoring.PROFILES.relaxed;
  const note = (start, duration, credit) => ({
    line: 0, start, end: start + duration, grace: 0, seen: duration, voiced: duration,
    hit: (duration - scoring.RULE.detectLag) * profile.coverage * credit,
    signedCentsSum: 0, absoluteCentsSum: 0,
  });
  const [line] = scoring.lineFeedback({ lines: [{}], notes: [note(0, 4, 1), note(4, 1, 0.86)] }, profile);
  assert.equal(scoring.tierOf(line.score / 100), 'PERFECT');
  const input = take('perfect-lines', line.score);
  Object.assign(input.result, { scoreMode: 'relaxed', lines: 29, maxCombo: 29, tiers: { PERFECT: 29 } });
  const { spec } = store.issue(input).card;
  assert.equal(spec.score, 97.2);
  assert.equal(spec.grade, 'UR');
  assert.deepEqual(spec.stats, [100, 100, 100]);
  assert.ok(spec.badges.includes('fullcombo'));
  const { PERFECT, GOOD, GREAT } = scoring.RULE.tiers;
  assert.deepEqual(rules.PRACTICE_RATE_HINTS.map(text => Number(text.match(/\d+/)[0])),
    [PERFECT, GOOD, GREAT].map(n => n * 100));
});

test('a GOOD or skipped line can break combo without a MISS', () => {
  for (const tiers of [{ GOOD: 1, PERFECT: 2 }, { PERFECT: 3 }]) {
    const result = { lines: 3, maxCombo: 2, tiers };
    assert.equal(rules.statsFromPractice(result)[1], 100);
    assert.equal(rules.badgesFromPractice(result).includes('fullcombo'), false);
  }
});

test('partial, loop, demo, test and invalid results never use a draw', t => {
  const { store } = collection(t);
  store.update({ enabled: true });
  for (const patch of [{ source: 'demo' }, { scope: undefined }, { scope: { type: 'partial' } },
    { scope: { type: 'range' } }, ...[null, '90', 101, -1, NaN, Infinity].map(score => ({ score }))]) {
    const event = take('x');
    Object.assign(event.result, patch);
    assert.throws(() => store.issue(event));
  }
  assert.throws(() => store.issue({ ...take('sample'), test: true }));
  assert.throws(() => store.issue(take('')));
  assert.equal(store.state().records.length, 0);
  assert.equal(store.issue(take('zero', 0)).card.grade, 'N');
});

test('immutable cropped artwork and signatures survive profile edits and deletion', t => {
  const c = collection(t), s = c.store;
  assert.equal(s.assetPath('../collection.db'), null);
  assert.throws(() => s.putAsset(png, 'image/jpeg'));
  assert.throws(() => s.putAsset(Buffer.alloc(MAX_PORTRAIT_BYTES + 1), 'image/png'));
  const { assetId } = s.putAsset(png, 'image/png');
  assert.equal(s.putAsset(png, 'image/png').assetId, assetId);
  const profile = s.saveProfile({ name: '夏服', assetId, signature: '聲嶼', x: 7, overrides: {
    [rules.SERIES[0].id]: { x: 29, zoom: 1.5 }, bogus: { x: 88 },
  } });
  assert.equal(profile.overrides.bogus, undefined);
  s.update({ enabled: true, profileId: profile.id });
  const { card } = s.issue(take('first'));
  assert.deepEqual(card.portrait, { assetId, name: '夏服', signature: '聲嶼', zoom: 1.5, x: 29, y: 0 });
  s.saveProfile({ id: profile.id, name: '新衣', overrides: {} });
  assert.equal(s.issue(take('second')).card.portrait.x, 7);
  s.removeProfile(profile.id);
  assert.equal(s.summary().settings.profileId, '');
  assert.equal(s.issue(take('third')).card.portrait, null);
  const reopened = c.reopen();
  assert.deepEqual(reopened.open(card.id).portrait, card.portrait);
  assert.deepEqual(fs.readFileSync(reopened.assetPath(assetId)), png);
});

test('handwritten and text signatures coexist, snapshot at issue, clear independently and survive recovery', t => {
  const c = collection(t), s = c.store;
  const {assetId} = s.putAsset(png,'image/png');
  for (const bad of [assetId, '../other.png', 'f'.repeat(64)+'.png', false]) {
    assert.throws(()=>s.saveProfile({name:'墨',assetId,autographId:bad}),/手寫簽名/);
  }
  const header = Buffer.from(png);
  header.writeUInt32BE(600,16);
  header.writeUInt32BE(180,20);
  const autographId = s.putAsset(header,'image/png').assetId;
  const profile = s.saveProfile({name:'墨',signature:'Voice',assetId,autographId});
  s.update({enabled:true,profileId:profile.id});
  const {card} = s.issue(take('signed'));
  assert.equal(s.saveProfile({id:profile.id,signature:''}).autographId,autographId);
  assert.equal(s.issue(take('ink-only')).card.portrait.signature,'');
  s.saveProfile({id:profile.id,autographId:null,signature:'Text'});
  assert.equal(s.issue(take('text-only')).card.portrait.autographId,undefined);
  s.removeProfile(profile.id);
  const restored = c.reopen();
  const opened = restored.open(card.id);
  assert.equal(opened.portrait.autographId,autographId);
  assert.equal(opened.portrait.signature,'Voice');
  const shown = restored.showCard({spec:{...opened.spec,source:'audience'},art:true});
  assert.equal(shown.portrait.autographId,autographId);
});

test('five repeats force an unowned design on the next draw, even for sealed packs', t => {
  const c = collection(t);
  c.store.update({ enabled: true, pool: '2' });
  for (let i = 0; i <= 5; i++) {
    const { card } = c.store.issue(take(String(i)));
    assert.equal(card.spec.seriesId, rules.SERIES[6].id);
  }
  assert.equal(c.store.summary().dry, 5);
  const next = c.reopen();
  assert.notEqual(next.issue(take('new')).card.spec.seriesId, rules.SERIES[6].id);
  assert.equal(next.summary().dry, 0);
});

test('limited pool only applies during the selected window and never changes an existing pack', t => {
  const start = '2027-02-01T00:00:00.000Z', end = '2027-03-01T00:00:00.000Z';
  let clock = Date.parse(start) - 1;
  const { store } = collection(t, { now: () => clock });
  assert.equal(rules.SERIES.length, 41);
  assert.throws(() => store.update({ startAt: end, endAt: start }));
  store.update({ enabled: true, pool: '3', startAt: start, endAt: end });
  assert.equal(store.issue(take('before')).card.spec.seriesId, rules.SERIES[0].id);
  clock++;
  const limited = store.issue(take('active')).card;
  assert.equal(limited.spec.seriesId, rules.SERIES[9].id);
  clock = Date.parse(end);
  assert.equal(store.issue(take('after')).card.spec.seriesId, rules.SERIES[0].id);
  assert.deepEqual(store.open(limited.id).spec, limited.spec);
});

test('OBS layout offset and scale clamp safely and persist across restarts', t => {
  const c = collection(t);
  const s = c.store;
  assert.deepEqual({ x: s.summary().settings.obsX, y: s.summary().settings.obsY, scale: s.summary().settings.obsScale }, { x: 0, y: 0, scale: 100 });
  const updated = s.update({ obsX: 28.44, obsY: -99, obsScale: 250 });
  assert.deepEqual({ x: updated.obsX, y: updated.obsY, scale: updated.obsScale }, { x: 28.4, y: -50, scale: 140 });
  const clampedLow = s.update({ obsX: -120, obsScale: 10 });
  assert.deepEqual({ x: clampedLow.obsX, scale: clampedLow.obsScale }, { x: -50, scale: 40 });
  const reopened = c.reopen();
  assert.equal(reopened.summary().settings.obsX, -50);
  assert.equal(reopened.summary().settings.obsScale, 40);
});
