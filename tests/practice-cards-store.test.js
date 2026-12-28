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

for (const backend of ['default','json']) test(backend + ': adding an older archive preserves real album order and oldest-pack actions', t => {
  let time=Date.UTC(2026,11,20);
  const config={now:()=>time,...(backend==='json'?{sqlite:null}:{})};
  const home=collection(t,config), old=collection(t,config);
  for(const c of [home,old]) c.store.update({enabled:true});
  const issue=(s,id)=>s.issue(take(id)).card.id;
  const newer=issue(home.store,'newer'), current=issue(home.store,'current');
  home.store.open(current);
  time=Date.UTC(2026,0,1);
  const first=issue(old.store,'first'), second=issue(old.store,'second');
  time=Date.UTC(2026,2,1);
  const opened=issue(old.store,'restored-open');old.store.open(opened);
  const archive=old.store.vault.pack(false);
  assert.equal(home.store.vault.unpack(archive,true).added,3);
  const source=fs.readFileSync(path.join(__dirname,'../public/js/app-practice-cards.js'),'utf8');
  const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j)};
  const code=part('  function bestByDesign(','  // ② 我的收藏')+part('  function updateNextPack()', "  ui('theatre-next')?.addEventListener")+
    `\nconst h=buildHelpers({getMeta:()=>({catalogue:[]})},fullState);renderPacksPage(root,{},fullState,h);
    updateNextPack();({opened:h.opened.map(c=>c.id),next:nextPack.id})`;
  const check=s=>{
    const fullState=s.state(),ids=fullState.records.map(c=>c.id);
    assert.deepEqual(ids,[current,newer,opened,second,first]);
    assert.equal(fullState.pending,3);assert.equal(fullState.owned,2);
    const calls=[],buttons={},noop=()=>{},button={classList:{toggle:noop}};
    const display=require('node:vm').runInNewContext(code,{fullState,nextPack:{current:first},ui:()=>button,
      el:noop,t:k=>k,makeBtn:(k,fn)=>{buttons[k]=fn},renderPaginatedGrid:noop,root:{appendChild:noop},
      playCardById:id=>calls.push(id),selectPage:noop});
    buttons.openOldest();assert.deepEqual(calls,[first]);
    assert.equal(display.next,second);assert.deepEqual(Array.from(display.opened),[current,opened]);
    assert.equal(s.get(first).opened,false);assert.equal(s.get(current).opened,true);
    assert.equal(fullState.records.find(c=>c.id===first).spec,undefined);
  };
  check(home.store);check(home.store);
  const s=home.reopen();check(s);
  assert.equal(s.vault.unpack(archive,true).added,0);check(s);
  time=Date.UTC(2026,11,21);const fresh=issue(s,'fresh');assert.equal(s.state().records[0].id,fresh);
  time=Date.UTC(2026,1,1);const between=issue(s,'clock-moved');
  assert.deepEqual(s.state().records.map(c=>c.id),[fresh,current,newer,opened,between,second,first]);
});

test('a legacy JSON album with an unknown timestamp keeps its original insertion ordering',t=>{
  let stamp=Date.UTC(2026,11,10);const c=collection(t,{sqlite:null,now:()=>stamp});c.store.update({enabled:true});
  c.store.issue(take('newer'));stamp-=86400000;c.store.issue(take('older'));c.store.issue(take('unknown'));
  const file=path.join(c.dir,'collection.json'),raw=JSON.parse(fs.readFileSync(file,'utf8'));
  raw.records.at(-1).createdAt='unknown';fs.writeFileSync(file,JSON.stringify(raw));
  assert.deepEqual(c.reopen().state().records.map(r=>r.eventId),['unknown','older','newer']);
});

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
  assert.deepEqual(card.portrait, {
    assetId, name: '夏服', signature: '聲嶼', zoom: 1.5, x: 29, y: 0,
    overrides: Object.fromEntries(rules.SERIES.slice(1, 3).map(s => [s.id, { zoom: 1, x: 7, y: 0 }])),
  });
  s.saveProfile({ id: profile.id, name: '新衣', overrides: {} });
  assert.equal(s.issue(take('second')).card.portrait.x, 7);
  s.removeProfile(profile.id);
  assert.equal(s.summary().settings.profileId, '');
  assert.equal(s.issue(take('third')).card.portrait, null);
  const reopened = c.reopen();
  assert.deepEqual(reopened.open(card.id).portrait, card.portrait);
  assert.deepEqual(fs.readFileSync(reopened.assetPath(assetId)), png);
});


test('ordinary audience editions keep their own local crops at issue, not a mutable profile', t => {
  const { editions } = require('../server/services/practice-card-drops');
  const c = collection(t, { sqlite: null }), s = c.store;
  const { assetId } = s.putAsset(png, 'image/png');
  const [a, b, d, elsewhere] = rules.SERIES;
  const base = { zoom: 1, x: 7, y: 13 };
  const first = { zoom: 1.5, x: 29, y: 13 }, second = { zoom: 2.1, x: -60, y: 13 };
  const profile = s.saveProfile({ name: '服裝', assetId, signature: 'S', ...base, overrides: {
    [a.id]: first, [b.id]: { ...second, y: 'invalid' }, [elsewhere.id]: { x: 95 }, bogus: { x: 81 },
  } });
  s.update({ enabled: true, profileId: profile.id });
  const { card } = s.issue(take('show'));
  assert.equal(card.spec.seriesId, a.id);
  assert.deepEqual(card.portrait, { name: '服裝', assetId, signature: 'S', ...first,
    overrides: { [b.id]: second, [d.id]: base } });
  s.open(card.id);
  s.saveProfile({ id: profile.id, x: 80, overrides: {} });
  s.removeProfile(profile.id);
  const restored = c.reopen();
  const original = restored.get(card.id);
  assert.deepEqual(original.portrait, card.portrait);
  const variants = editions(original);
  assert.deepEqual(variants.map(v => v.seriesId), [a.id, b.id, d.id]);
  // The public specs don't change with private local crop/asset data.
  assert.deepEqual(variants, editions({ ...original, portrait: { signature: 'S' } }));
  function shown(store, spec) {
    const { portrait } = store.showCard({ spec: { ...spec, source: 'audience' }, art: true });
    assert.equal(Object.hasOwn(portrait, 'overrides'), false);
    const { zoom, x, y } = portrait;
    return { zoom, x, y };
  }
  assert.deepEqual(variants.map(v => shown(restored, v)), [first, second, base]);

  // A pre-change card has no alternate crop snapshot. Keep its original
  // single pose, even when the editable profile no longer exists.
  const file = path.join(c.dir, 'collection.json');
  const legacy = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete legacy.records[0].portrait.overrides;
  fs.writeFileSync(file, JSON.stringify(legacy));
  const old = c.reopen();
  assert.deepEqual(variants.map(v => shown(old, v)), [first, first, first]);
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

test('performance report counts only local issue times without materializing the album', async t => {
  const t0 = Date.UTC(2026, 0, 1);
  let now = t0;
  const c = collection(t, { now: () => now, sqlite: null });
  const s = c.store;
  s.update({ enabled: true });
  assert.equal(s.countPerformances(t0, t0 + 10), 0);
  const first = s.issue(take('first')).card;
  s.open(first.id);
  s.issue(take('second'));
  assert.equal(s.issue(take('first')).reused, true);
  now = t0 + 10;
  s.issue(take('upper-bound'));

  const older = collection(t, { now: () => t0 - 1, sqlite: null }).store;
  older.update({ enabled: true });
  older.issue(take('older'));
  const backup = older.vault.pack(false);
  assert.equal(s.vault.unpack(backup, true).added, 1);
  assert.equal(s.vault.unpack(backup, true).added, 0);
  // An older JSON collection may contain an unreadable date. It was not
  // counted by the former Date.parse+range predicate; do not count it now.
  now = t0 + 12;
  s.issue(take('legacy'));
  const file = path.join(c.dir, 'collection.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.records.find(row => row.eventId === 'legacy').createdAt = 'unknown';
  fs.writeFileSync(file, JSON.stringify(data));
  const restored = c.reopen();
  const records = restored.state().records;
  for (const [from,to,n] of [[t0-1,t0,1],[t0,t0+10,2],[t0+10,t0+11,1],[t0,t0,0],[t0-10,t0+100,4]]) {
    assert.equal(records.filter(row => Date.parse(row.createdAt) >= from && Date.parse(row.createdAt) < to).length, n);
    assert.equal(restored.countPerformances(from,to), n);
  }
  // Exercise the actual report handler. Only the publisher reply is faked;
  // counting must not request the full renderer payload or mutate any cards.
  const { mountPracticeCardRoutes } = require('../server/routes/practice-cards');
  let report, reply;
  mountPracticeCardRoutes({
    post(route, ...handlers) { if (route === '/api/practice-cards/drop/:action') report = handlers.at(-1); },
    get() {},
  }, () => ({ countPerformances: restored.countPerformances, state() { assert.fail('album materialized'); } }),
    { captureBinding: () => () => true, async handle(action) { assert.equal(action, 'report'); return { claimed: 9 }; } });
  await report({ is: () => true, params: {action: 'report'}, body: { from: t0, to: t0 + 10 } },
    { set() {}, json(data) { reply = data; }, status() { return this; } });
  assert.equal(reply?.performances, 2);
  assert.equal(reply.claimed, 9);
  assert.deepEqual(restored.state().records, records);
});

function artworkFixture(s) {
  const assetId = s.putAsset(png, 'image/png').assetId;
  const other = s.putAsset(Buffer.concat([png, Buffer.from('alt')]), 'image/png').assetId;
  const ink = Buffer.from(png);
  ink.writeUInt32BE(600, 16);
  ink.writeUInt32BE(180, 20);
  const autographId = s.putAsset(ink, 'image/png').assetId;
  const base = s.saveProfile({ name: '常服', assetId, signature: 'A', x: 5 });
  const secret = s.saveProfile({ name: '雪夜', assetId: other, signature: 'B', autographId, x: 9,
    overrides: { [rules.SERIES[0].id]: { x: 15 }, [rules.SERIES[1].id]: { zoom: 2, y: 42 } } });
  const normal = { profileId: base.id, weight: 95, minGrade: 'N', series: 'all', hidden: false, limit: 0 };
  const rare = { profileId: secret.id, weight: 5, minGrade: 'SSR', series: '0', hidden: true, limit: 2 };
  const pool = { id: '', name: '冬夜', startAt: '', endAt: '', entries: [normal, rare] };
  return { base, secret, normal, rare, pool };
}

test('art pool validates the whole patch and keeps audience limits fixed across edits and restarts', t => {
  const c = collection(t), s = c.store;
  const { base, secret, normal, rare, pool } = artworkFixture(s);
  const before = s.summary();
  assert.equal(before.settings.artPool, null);
  const invalid = [
    { name: ' ' }, { id: 'a'.repeat(32) }, { startAt: 'not-a-date' },
    { startAt: '2027-01-01', endAt: '2026-12-01' }, { entries: [] }, { entries: [rare] },
    { entries: Array(7).fill(normal) }, { entries: [normal, normal] },
    ...[{ weight: 0 }, { weight: 0.1 }, { weight: 1001 }, { limit: -1 }, { limit: 501 }, { limit: 2.1 },
      { series: '4' }, { minGrade: 'XX' }, { hidden: 1 }, { profileId: 'unknown' }]
      .map(patch => ({ entries: [normal, { ...rare, ...patch }] })),
    ...[{ series: '0' }, { hidden: true }, { limit: 1 }, { minGrade: 'R' }]
      .map(patch => ({ entries: [{ ...normal, ...patch }] })),
  ];
  for (const patch of invalid) {
    assert.throws(() => s.update({ enabled: true, artPool: { ...pool, ...patch } }), { code: 'INVALID' });
  }
  assert.deepEqual(s.summary(), before);
  const saved = s.update({ artPool: pool }).artPool;
  assert.match(saved.id, /^[0-9a-f]{32}$/);
  assert.throws(() => s.removeProfile(base.id), /卡池/);
  assert.throws(() => s.removeProfile(secret.id), /卡池/);
  saved.entries[0].weight = 1;
  s.summary().settings.artPool.entries[1].weight = 1;
  assert.deepEqual(s.state().settings.artPool.entries, pool.entries);
  const revised = s.update({ artPool: saved }).artPool;
  assert.equal(revised.id, saved.id);
  assert.equal(revised.entries[0].weight, 1);
  const reduced = s.update({ artPool: { ...revised, entries: [normal] } }).artPool;
  const restored = c.reopen();
  assert.throws(() => restored.update({ artPool: { ...reduced, entries: [normal, { ...rare, limit: 0 }] } }), /限量/);
  assert.throws(() => restored.update({ artPool: { ...reduced, entries: [normal, { ...rare, limit: 5 }] } }), /限量/);
  const fresh = restored.update({ artPool: { ...pool, entries: [normal, { ...rare, limit: 5 }] } }).artPool;
  assert.notEqual(fresh.id, saved.id);
  assert.throws(() => restored.update({ artPool: saved }), /已變更/);
});

test('three regular outfits and one hidden limited portrait get independent weighted host draws', t => {
  const draws = [];
  const { store } = collection(t, { random: () => draws.shift() ?? 0 });
  const { base, normal, rare, pool } = artworkFixture(store);
  const outfits = ['禮服', '毛衣', '睡衣'].map((name, i) => {
    const profile = store.saveProfile({ name, assetId: base.assetId, x: i });
    return { ...normal, profileId: profile.id, weight: [35, 30, 30][i] };
  });
  store.update({ enabled: true, pool: '0', artPool: { ...pool, entries: [...outfits, rare] } });
  const choices = [[.349, '禮服'], [.35, '毛衣'], [.65, '睡衣'], [.95, '雪夜'], [.96, '雪夜'], [.99, '雪夜']];
  for (const [chance, name] of choices) {
    draws.push(0, 0, chance, 0);
    const { card } = store.issue(take(String(chance), 99));
    assert.equal(card.portrait.name, name);
    assert.equal(card.spec.variant.number, 0, 'The host does not consume limited viewer stock');
    assert.equal(card.artPool.entries.length, 4);
    assert.equal(card.spec.grade, 'LR');
  }
});

test('art selection uses eligible weights and the existing grade and design windows independently', t => {
  const startAt = '2027-01-01T00:00:00.000Z', endAt = '2027-02-01T00:00:00.000Z';
  let now = Date.parse(startAt) - 1;
  const draws = [];
  const { store } = collection(t, { now: () => now, random: () => draws.shift() ?? 0 });
  const { base, secret, pool } = artworkFixture(store);
  store.update({ enabled: true, profileId: base.id, pool: '0', artPool: { ...pool, startAt, endAt } });
  const before = store.issue(take('before')).card;
  assert.equal(before.portrait.name, base.name);
  assert.equal(before.artPool, undefined);
  now++;
  const at = (id, probability, score = 85) => {
    draws.push(0, 0, probability, 0);
    return store.issue(take(id, score)).card;
  };
  assert.equal(at('base', .9499).portrait.name, base.name);
  const hidden = at('rare', .95);
  assert.equal(hidden.portrait.name, secret.name);
  assert.equal(hidden.portrait.x, 15);
  assert.equal(hidden.spec.variant.number, 0);
  assert.equal(hidden.spec.variant.hidden, true);
  assert.equal(hidden.spec.variant.limit, 2);
  assert.equal(hidden.artPool.entries.length, 2);
  assert.equal(hidden.artPool.entries[1].slot, hidden.spec.variant.slot);
  const low = at('low', .9999, 84.9);
  assert.equal(low.grade, 'SR');
  assert.equal(low.artPool.entries.length, 1);
  assert.equal(low.portrait.name, base.name);
  store.update({ pool: '3' });
  const classic = at('classic', .9999);
  assert.equal(classic.spec.seriesId, rules.SERIES[9].id);
  assert.equal(classic.artPool.entries.length, 1);
  now = Date.parse(endAt);
  const after = store.issue(take('after')).card;
  assert.equal(after.spec.variant, undefined);
  assert.equal(after.spec.seriesId, rules.SERIES[9].id);
  assert.equal(after.portrait.name, base.name);
  assert.deepEqual(store.issue(take('rare', 30)), { card: hidden, reused: true });
});

for (const backend of ['default', 'json']) {
  test(backend + ': pause only affects future draws and never saves the current draft', t => {
    const c = collection(t, backend === 'json' ? { sqlite: null } : {});
    const s = c.store;
    const { base, pool, normal, rare } = artworkFixture(s);
    assert.throws(() => s.update({ artPoolPaused: true }), { code: 'INVALID' });
    const initial = s.update({ enabled: true, profileId: base.id, artPool: { ...pool, paused: true } });
    assert.equal(initial.artPool.paused, false);
    const sealed = s.issue(take('sealed')).card;
    assert.throws(() => s.update({ artPoolPaused: 'false' }), { code: 'INVALID' });
    assert.throws(() => s.update({ artPoolPaused: true, artPoolId: 'stale' }), { code: 'INVALID' });
    const paused = s.update({ artPoolPaused: true, artPool: null, enabled: false, singer: '草稿' });
    assert.deepEqual(paused, { ...initial, artPool: { ...initial.artPool, revision: initial.artPool.revision + 1, paused: true } });
    const restored = c.reopen();
    assert.deepEqual(restored.summary().settings, paused);
    const plain = restored.issue(take('paused')).card;
    assert.equal(plain.portrait.name, base.name);
    assert.equal(plain.spec.variant, undefined);
    assert.equal(plain.artPool, undefined);
    assert.deepEqual(restored.issue(take('sealed')), { card: sealed, reused: true });
    const revised = restored.update({ artPool: { ...paused.artPool, name: '修訂' } }).artPool;
    assert.equal(revised.paused, true);
    assert.throws(() => restored.update({ artPool: { ...revised, entries: [normal, { ...rare, limit: 3 }] } }), /限量/);
    assert.deepEqual(restored.update({ artPoolPaused: false }).artPool, { ...revised, revision: revised.revision + 1, paused: false });
    const active = c.reopen();
    const resumed = active.issue(take('resumed')).card;
    assert.equal(resumed.artPool.id, sealed.artPool.id);
    assert.deepEqual(resumed.artPool.entries, sealed.artPool.entries);
    assert.deepEqual(active.open(sealed.id), { ...sealed, opened: true });
    assert.deepEqual(active.get(plain.id), plain);
    active.update({ artPoolPaused: true });
    const fresh = active.update({ artPool: { ...active.summary().settings.artPool, id: '' } }).artPool;
    assert.notEqual(fresh.id, revised.id);
    assert.equal(fresh.paused, false);
  });

  test(backend + ': removed settings come from saved entries and stay out of frozen packs', t => {
    const c = collection(t, backend === 'json' ? { sqlite: null } : {});
    const s = c.store;
    const { pool, rare, normal, secret } = artworkFixture(s);
    const saved = s.update({ enabled: true, artPool: { ...pool, removed: [rare] } }).artPool;
    assert.deepEqual(saved.removed, []);
    const draft = { ...saved, entries: [normal], removed: [{ ...rare, limit: 0, hidden: false }] };
    draft.revision = s.update({ artPool: draft }).artPool.revision;
    const restored = c.reopen();
    assert.deepEqual(restored.summary().settings.artPool.removed, [rare]);
    const updated = restored.update({ artPool: draft }).artPool;
    const removed = updated.removed;
    draft.revision = updated.revision;
    assert.deepEqual(removed, [rare]);
    const card = restored.issue(take('removed')).card;
    assert.equal(Object.hasOwn(card.artPool, 'removed'), false);
    assert.equal(Object.hasOwn(card.artPool, 'paused'), false);
    assert.equal(JSON.stringify(card).includes(secret.id), false);
    assert.throws(() => restored.update({ artPool: { ...draft, entries: [normal, draft.removed[0]] } }), /限量/);
    const changed = { ...removed[0], weight: 8 };
    const back = restored.update({ artPool: { ...draft, entries: [normal, changed] } }).artPool;
    assert.deepEqual(back.removed, []);
    draft.revision = back.revision;
    assert.deepEqual(restored.update({ artPool: draft }).artPool.removed, [changed]);
    restored.removeProfile(secret.id);
    assert.deepEqual(c.reopen().summary().settings.artPool.removed, []);
  });

  test(backend + ': old limit-only metadata restores editable defaults and locks the original limit', t => {
    const c = collection(t, backend === 'json' ? { sqlite: null } : {});
    const { pool, normal, rare } = artworkFixture(c.store);
    const saved = c.store.update({ artPool: pool }).artPool;
    c.store.update({ artPool: { ...saved, entries: [normal] } });
    function legacy(meta) {
      delete meta.settings.artPool.paused;
      delete meta.settings.artPool.removed;
      return meta;
    }
    const dbFile = path.join(c.dir, 'collection.db');
    if (fs.existsSync(dbFile)) {
      const db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(dbFile);
      try {
        const meta = JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data);
        db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(legacy(meta)));
      } finally { db.close(); }
    } else {
      const file = path.join(c.dir, 'collection.json');
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      legacy(data.meta);
      fs.writeFileSync(file, JSON.stringify(data));
    }
    const restored = c.reopen();
    const current = restored.summary().settings.artPool;
    assert.equal(current.paused, false);
    assert.deepEqual(current.removed, [{ ...normal, profileId: rare.profileId, weight: 10, limit: rare.limit }]);
    assert.throws(() => restored.update({ artPool: { ...current, entries: [normal, { ...rare, limit: 0 }] } }), /限量/);
    assert.deepEqual(restored.update({ artPool: { ...current, entries: [normal, ...current.removed] } }).artPool.removed, []);
  });

  test(backend + ': show a different signed audience portrait after profile changes, no reroll or pool leaks', t => {
    const c = collection(t, { now: () => Date.UTC(2027, 0, 1), ...(backend === 'json' ? { sqlite: null } : {}) });
    const s = c.store;
    const { base, secret, pool } = artworkFixture(s);
    s.update({ enabled: true, artPool: pool });
    const host = s.issue(take('host')).card;
    assert.equal(host.portrait.assetId, base.assetId);
    const slot = host.artPool.entries[1].slot;
    assert.match(slot, /^[0-9a-f]{32}$/);
    const variant = { pool: host.artPool.id, slot, hidden: true, limit: 2, number: 1 };
    const spec = { ...host.spec, source: 'audience', seriesId: rules.SERIES[1].id, variant, signature: 'B' };
    assert.throws(() => s.showCard({ spec, art: true }));
    assert.equal(s.state().records[0].artPool, undefined);
    s.open(host.id);
    assert.equal(s.state().records[0].artPool, undefined);
    const stored = s.get(host.id);
    stored.artPool.entries[1].portrait.assetId = 'edited';
    s.saveProfile({ id: secret.id, assetId: base.assetId, autographId: null, signature: 'changed', overrides: {} });
    const next = s.issue(take('same-song-same-millisecond')).card;
    assert.equal(next.artPool.entries[1].slot, slot);
    assert.notEqual(next.spec.seed, host.spec.seed);
    s.open(next.id);
    s.update({ artPool: null });
    s.removeProfile(secret.id);
    s.removeProfile(base.id);
    const restored = c.reopen();
    assert.deepEqual(restored.get(host.id).artPool, host.artPool);
    const shown = restored.showCard({ spec, art: true });
    assert.deepEqual(shown.portrait, { assetId: secret.assetId, zoom: 2, x: 9, y: 42, autographId: secret.autographId });
    assert.equal(shown.spec.signature, 'B');
    assert.equal(shown.artPool, undefined);
    assert.equal(restored.showCard({ spec: { ...spec, seed: next.spec.seed }, art: true }).portrait.assetId, base.assetId);
    for (const patch of [{ pool: 'fake' }, { slot: 'fake' }, { limit: 99 }, { hidden: false }, { number: 3 }, { number: 0 }]) {
      assert.throws(() => restored.showCard({ spec: { ...spec, variant: { ...variant, ...patch } }, art: true }));
    }
    for (const patch of [{ variant: undefined }, { seriesId: rules.SERIES[4].id }, { score: 0 }, { seed: -1 }]) {
      assert.throws(() => restored.showCard({ spec: { ...spec, ...patch }, art: true }));
    }
  });
}

test('retrying a partially acknowledged new portrait keeps its saved identity and does not replace a newer editor', async t => {
  const vm = require('node:vm');
  const app = fs.readFileSync(require.resolve('../public/js/app-practice-cards'), 'utf8');
  const start = app.indexOf('    const saveProfile = async (activate)');
  const submit = app.slice(start,app.indexOf('    const saveBtn =',start));
  const {store} = collection(t,{sqlite:null});
  const {assetId} = store.putAsset(png,'image/png');
  const ids = [], activated = [], notices = [], draws = [];
  let phase='', delayed, owner, view=0, chosen='', online=true;
  function form(name) {
    const formOwner = owner = {id:''}, epoch = ++view;
    chosen = '';
    const input={value:name}, signature={value:''}, formCard={inert:false,get isConnected(){return view===epoch;}};
    const draft={assetId};
    const context={
      draft, formCard, nameInput:input, sigInput:signature, autograph:{save:async()=>null}, fromPool:false,
      demoState:{}, viewActive:true, activePage:'profiles', uploading:false,
      ownsEditor:()=>owner===formOwner && chosen===formOwner.id,
      get renderToken(){return view;},get profileEditor(){return owner;},set profileEditor(v){owner=v;},
      get editingProfileId(){return chosen;},set editingProfileId(v){chosen=v;},
      t:(key,vars)=>key+(vars?.name?':'+vars.name:''),
      notify:text=>notices.push(text),renderActivePage:async()=>draws.push(name),
      refreshFullState:async()=>{if(!online) throw Error('read failed');},
      rpc:async(action,data)=>{
        if(action==='save-profile') {
          ids.push(data.id || '');
          if(phase==='save') throw Error('write failed');
          const saved=store.saveProfile(data);
          if(phase==='wait') await new Promise(resolve=>{delayed=resolve;});
          return saved;
        }
        assert.equal(action,'update');
        activated.push(data.profileId);
        if(phase==='reject') throw Error('not confirmed');
        store.update(data);
        if(phase==='lost') throw Error('reply lost');
      }
    };
    vm.runInNewContext(submit+';globalThis.save=saveProfile;',context);
    return {save:context.save,draft,input,signature,formCard,formOwner};
  }
  const a=form('A');
  phase='save';
  await assert.rejects(a.save(true),/write failed/);
  assert.equal(a.draft.id, undefined);
  assert.equal(store.state().profiles.length,0);
  phase='reject';
  await assert.rejects(a.save(true),/profileActivationUnconfirmed:A/);
  const id=store.state().profiles[0].id;
  assert.equal(a.draft.id,id);
  assert.equal(store.state().settings.profileId,'');
  assert.equal(a.formCard.inert,false);
  assert.equal(owner,a.formOwner);
  a.signature.value='edited after failure';
  phase='lost';
  await assert.rejects(a.save(true),/profileActivationUnconfirmed:A/);
  assert.equal(store.state().settings.profileId,id); // Actual activation can succeed despite a missing reply.
  phase=''; online=false;
  await assert.rejects(a.save(true),/profileRefreshFailed:A/);
  online=true;
  await a.save(true);
  assert.deepEqual(ids,['','',id,id,id]);
  assert.equal(store.state().profiles.length,1);
  assert.equal(store.state().profiles[0].signature,'edited after failure');
  assert.deepEqual(activated,[id,id,id,id]); // Exactly one request per explicit activation attempt.

  const b=form('B');
  phase='wait';
  const saving=b.save(true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(typeof delayed,'function');
  const c=form('C');
  c.signature.value='unsaved C';
  const paints=draws.length;
  phase='';
  delayed();
  await saving;
  assert.equal(owner,c.formOwner);
  assert.equal(chosen,'');
  assert.equal(c.draft.id,undefined);
  assert.equal(c.signature.value,'unsaved C');
  assert.equal(draws.length,paints);
  assert.equal(store.state().settings.profileId,b.draft.id); // Original explicit B choice, not C.
  const sends=activated.length;
  await c.save(false);
  assert.equal(activated.length,sends);
  assert.equal(store.state().profiles.length,3);
  assert.equal(new Set([id,b.draft.id,c.draft.id]).size,3);
});
