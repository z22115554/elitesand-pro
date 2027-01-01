'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);

const D = require('../public/js/alert-design');
const C = require('../public/js/alert-convert');
const catalog = require('../public/alert-show/catalog.json');
const official = require('../public/alert-show/official.json');
const kits = require('../public/js/alert-motif-data');
const store = require('../server/services/alert-designs');
const { createOverlayShow } = require('../server/services/overlay-show');

test('variable labels distinguish custom events, subscriptions and mapped fields in all locales', () => {
  const { LOCALES, catalogs } = require('../public/js/i18n');
  const key = D.Events.variableKey;
  const mapped = { event:'follow', visualEvent:'gift', eventMap:{ count:{value:'1'} } };
  assert.equal(key('count', mapped), key('count', 'gift'));
  assert.equal(key('amount', 'custom'), key('amount', 'superchat'));
  for (const locale of LOCALES) {
    const label = (id, event) => catalogs[locale]['alertDesign.' + key(id, event).replace(/^alertDesign\./, '')];
    for (const [id, event] of [['count','custom'], ['amount','custom'], ['months','membership']]) {
      assert.ok(label(id, event), locale + ' ' + id);
    }
    assert.notEqual(label('count', 'custom'), label('count', 'gift'));
    assert.notEqual(label('months', 'membership'), label('months', 'resub'));
  }
});

function native(event, template = D.choices(event, catalog)[0]) {
  // Version-1 designs predate visualEvent, eventMap and splitParts.
  return { version: 1, event, tier: template.tier, variant: template.index, duration: template.dur, layers: [] };
}
function checkVisuals(expected, actual, context) {
  for (const key of ['tier', 'variant', 'duration', 'base', 'sound', 'audio']) {
    assert.deepEqual(actual[key], expected[key], context + ' ' + key);
  }
  assert.equal(actual.layers.length, expected.layers.length, context + ' layer count');
  assert.deepEqual(D.assets(actual), D.assets(expected), context + ' asset references');
  assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(actual)), catalog), actual, context + ' normalization');
}

test('every native and authored official alert can switch to every registered event and back', () => {
  const sources = D.events.flatMap(event => D.choices(event, catalog).map(template => ({
    id: [event, template.tier, template.index].join('-'), design: native(event, template),
  }))).concat(official);
  assert.equal(new Set(sources.map(s => s.id)).size, sources.length);
  assert(sources.length >= 105);
  assert.deepEqual([...D.Events.native].sort(), ['donation', 'follow', 'gift', 'raid', 'resub', 'sub']);
  assert.deepEqual([...D.events].sort(), [...D.Events.native,'bits','reward','firstChat','chat','custom',
    'membership','superchat','hype','poll','prediction','goal','milestone','credits','twitchGoal'].sort());
  for (const { id, design } of sources) {
    const snapshot = structuredClone(design);
    const original = D.normalize(design, catalog);
    for (const event of D.events) {
      const label = id + ' → ' + event;
      const converted = C.convert(design, event, {}, catalog);
      assert.equal(converted.event, event, label);
      assert.equal(converted.visualEvent, event === original.event ? undefined : original.event, label);
      checkVisuals(original, converted, label);
      const restored = C.convert(converted, original.event, {}, catalog);
      assert.equal(restored.event, original.event, label);
      assert.equal(restored.visualEvent, undefined, label);
      assert.equal(restored.eventMap, undefined, label);
      assert.deepEqual(restored, original, label + ' → original');
    }
    assert.deepEqual(design, snapshot, id + ' source mutated');
  }
});

test('the editable edition of each stock alert keeps all motif slots and its own soundtrack', () => {
  for (const origin of D.events) for (const template of D.choices(origin, catalog)) {
    const sound = template.tier + ':' + template.index;
    const kit = kits.find(k => k.sound === sound);
    const original = C.layered(origin, template, kit, catalog);
    assert.equal(original.base.visible, false);
    assert.equal(original.sound.source, sound);
    assert.deepEqual(original.layers.map(l => l.brush.params.slot), kit.slots);
    for (const event of D.events) {
      const label = origin + ' ' + sound + ' → ' + event;
      const converted = C.convert(original, event, {}, catalog);
      assert.equal(converted.event, event, label);
      assert.equal(converted.visualEvent || converted.event, origin, label);
      assert.equal(converted.base.visible, false, label);
      assert.deepEqual(converted.sound, original.sound, label);
      assert.deepEqual(converted.layers, original.layers, label);
      assert.deepEqual(C.convert(converted, origin, {}, catalog), original, label + ' → original');
    }
  }
});

function customized() {
  const asset = (digit, ext) => digit.repeat(64) + '.' + ext;
  return D.normalize({
    ...native('raid', D.choices('raid', catalog).find(v => v.tier === 'r4' && v.index === 0)),
    title: 'Hi {name}', caption: '{name} / {viewers}',
    portrait: asset('a', 'png'), mascot: asset('b', 'webp'),
    base: { x: 945, y: 545, angle: 7, opacity: 85 },
    layers: [
      { type: 'text', uid: 7, text: '{name} / {viewers}', fontAsset: asset('c', 'woff2'), x: 246, delay: 0.1 },
      { type: 'video', asset: asset('d', 'webm'), speed: 1.4 },
      { type: 'effect', effect: 'component', component: 9 },
    ],
    components: [{ id: 9, name: 'Panel', duration: 3, layers: [
      { type: 'image', asset: asset('e', 'jpg') }, { type: 'text', text: '{viewers}' },
    ] }],
    cues: [{ at: 1, track: 2, caption: 'Go {viewers}' }],
    sound: { asset: asset('f', 'mp3'), volume: 46, fadeIn: 0.3 },
    audio: [{ source: 'd4:10', label: 'Stock', volume: 55, delay: 1.5, fadeOut: 0.2 },
      { asset: asset('1', 'ogg'), offset: 0.5, loop: true, envelope: [{ at: 0, value: 6 }, { at: 1, value: 80 }] }],
    code: { enabled: false, html: '<span>{name}</span>', js: 'return event.viewers;' },
  }, catalog);
}

test('custom remaps use live target values, preserve media and track settings, and restore the visual origin', () => {
  const original = customized();
  assert.equal(D.assets(original).length, 7);
  const sub = C.convert(original, 'resub', { viewers: { field: 'months' } }, catalog);
  assert.deepEqual(sub.eventMap.viewers, { field: 'months' });
  for (const months of [6, 24]) {
    const values = D.values({ eventType: 'resub', months, name: 'Mika', design: sub });
    assert.equal(values.months, months);
    assert.equal(values.viewers, months);
    assert.equal(D.expand(sub.layers[0].text, values), 'Mika / ' + months);
    assert.equal(D.expand(sub.components[0].layers[1].text, values), String(months));
  }
  const follow = C.convert(sub, 'follow', { viewers: { value: '1' } }, catalog);
  assert.equal(follow.visualEvent, 'raid');
  assert.equal(D.values({ eventType: 'follow', name: 'Mika', design: follow }).viewers, 1);
  const restored = C.convert(follow, 'raid', {}, catalog);
  assert.equal(restored.visualEvent, undefined);
  assert.equal(restored.eventMap, undefined);
  assert.equal(D.values({ eventType: 'raid', n: 123, design: restored }).viewers, 123);
  for (const item of [sub, follow, restored]) {
    checkVisuals(original, item, item.event);
    for (const field of ['layers', 'components', 'cues', 'code']) assert.deepEqual(item[field], original[field]);
  }
  sub.layers[0].x = 800;
  sub.audio[1].volume = 0;
  assert.deepEqual(original, customized());
});

test('v1 documents still reject accidental tier changes and mappings cannot replace live event fields', () => {
  const visual = native('donation');
  const cross = { ...visual, event: 'resub', visualEvent: 'donation' };
  assert.throws(() => D.normalize({ ...visual, event: 'resub' }, catalog));
  assert.throws(() => D.normalize({ ...cross, visualEvent: 'other' }, catalog));
  assert.throws(() => D.normalize({ ...cross, variant: 999 }, catalog));
  for (const eventMap of [
    { months: { value: '99' } }, { message: { value: 'replacement' } }, { name: { value: 'fake' } },
    { viewers: { field: 'count' } }, { viewers: { field: 'name' } }, { viewers: { value: '-2' } },
    { viewers: { field: 'months', value: 1 } },
  ]) assert.throws(() => D.normalize({ ...cross, eventMap }, catalog));
  const converted = D.normalize({ ...cross, eventMap: { amount: { field: 'months' } } }, catalog);
  const values = D.values({ design: converted, eventType: 'resub', months: 24, message: 'Hi', amountText: 'stale' });
  assert.equal(values.amount, '24');
  assert.equal(values.message, 'Hi');
  assert.equal(values.months, 24);
  const views = C.convert(native('raid'), 'donation', { viewers: { field: 'amount' } }, catalog);
  assert.equal(D.values({ design: views, eventType: 'donation', amountText: 'NT$1,280' }).viewers, 1280);
  assert.throws(() => C.convert(visual, 'unknown', {}, catalog));
  assert.throws(() => C.convert(visual, 'raid', { viewers: { value: 7 } }, catalog));
});

test('chained conversions keep the original artwork and remove generated fields on return', () => {
  const raw = { ...native('raid'), base: { visible: false }, layers: [
    { type: 'text', text: '{name} {viewers} {count} {amount} {months} {message}' },
  ] };
  const toGift = C.convert(raw, 'gift', {}, catalog);
  const toSub = C.convert(toGift, 'resub', {}, catalog);
  const toRaid = C.convert(toSub, 'raid', {}, catalog);
  assert.equal(toGift.eventMap.viewers.field, 'count');
  assert.equal(toSub.visualEvent, 'raid');
  assert.equal(toSub.eventMap.viewers.field, 'months');
  assert.equal(toSub.eventMap.count.field, 'months');
  const live = D.values({ design: toSub, eventType: 'resub', n: 999, months: 8, name: 'Mika', message: 'Hello' });
  assert.equal(live.viewers, 8);
  assert.equal(live.count, 8);
  assert.equal(live.message, 'Hello');
  assert.deepEqual(toRaid, D.normalize(raw, catalog));

  const stock = native('raid');
  const copy = C.convert(stock, 'resub', {}, catalog);
  copy.eventCopy = { title: 'Thanks {name}', detail: '{months}' };
  const gift = C.convert(copy, 'gift', {}, catalog);
  assert.deepEqual(gift.eventMap, { viewers: { field: 'count' } });
  assert.deepEqual(C.convert(gift, 'raid', {}, catalog), D.normalize(stock, catalog));
});

test('converted designs survive storage, ZIP import and both live and test playback without routing by visual tier', async () => {
  const root = path.join(isolated.env.ELITESAND_DATA_DIR, 'cross-event');
  const db = store.createStore(root);
  const { asset } = db.upload(fs.readFileSync(path.join(__dirname, '../public/img/live-stage/guide/obs-tools.png')));
  const sent = [];
  const service = createOverlayShow({
    designs: db, emit: (key, msg) => { if (key === 'overlay-show:play') sent.push(msg); },
    store: { load: () => ({ alerts: { giftEnabled: true, subEnabled: true, followEnabled: true },
      donations: { enabled: true, minTwd: 1 }, raid: { enabled: true, mode: 'card' } }) },
    timers: { setTimeout() {}, clearTimeout() {} },
  });
  for (const event of D.events) {
    const from = event === 'donation' ? 'sub' : 'donation';
    const original = { ...native(from), portrait: asset };
    const converted = C.convert(original, event, {}, catalog);
    const saved = db.save({ name: 'Copy ' + event, design: converted, apply: true }).item;
    const restored = store.createStore(root);
    assert.deepEqual(restored.resolveDesign(event), converted);
    const imported = db.importPackage(await restored.exportPackage(saved.id)).item;
    assert.notEqual(imported.id, saved.id);
    assert.deepEqual(imported.design, converted);
    assert.equal(db.list().active[event], saved.id);
    function checkPlay() {
      const played = sent.shift();
      assert(played, event);
      assert.equal(played.kind, event === 'donation' ? 'donation' : 'alert');
      assert.equal(played.durationMs, Math.round(original.duration * 1000));
      assert.equal(played.payload.eventType, event);
      assert.equal(played.payload.tier, original.tier);
      assert.equal(played.payload.variant, original.variant);
      assert.equal(played.payload.design.event, event);
      assert.equal(played.payload.design.portrait, asset);
      service.skip();
      return played.payload;
    }
    assert(service.test('alert', { designId: saved.id, name: 'Mika', count: 17, months: 6 }));
    checkPlay();
    const input = { eventId: event, name: 'Mika', count: 17, months: 6, message: 'Hi' };
    const result = event === 'raid' ? service.handleRaid({ ...input, viewers: 17, fromName: input.name })
      : event === 'donation' ? service.handleDonation({ ...input, amount: 100, currency: 'TWD', anonymous: true })
      : D.Events.native.includes(event) ? service.handleSupport({ ...input, type: event })
      : service.handleAudience({ ...input, type:event, live:{progress:35} });
    assert(result.ok, event);
    const payload = checkPlay();
    if (event === 'raid' || event === 'gift') assert.equal(payload.n, 17);
    if (event === 'resub') assert.equal(payload.months, 6);
    if (event === 'donation') {
      assert.equal(payload.name, '');
      assert.equal(payload.anonymous, true);
      assert.match(payload.amountText, /100/);
    }
  }
});

test('event wording suggestions are optional, localized and confined to display text', () => {
  const raw = native('raid');
  raw.code = { enabled: false, js: 'return "RAID";' };
  raw.layers = [{ type: 'text', label: 'RAID', text: 'RAID' }];
  const design = D.normalize(raw);
  const matches = C.captions(design).get('RAID');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].key, 'text');
  assert.equal(C.wording('RAID', 'raid', 'follow', '歡迎！'), 'FOLLOW');
  assert.equal(C.wording('大レイド!', 'raid', 'gift', 'ギフト'), 'ギフト');
  assert.equal(C.wording('{name} is raiding', 'raid', 'sub', 'New subscriber'), '{name}');
  assert.equal(C.wording('Starry night', 'raid', 'gift', 'Gift'), 'Starry night');
  for (const [event, line] of [['follow','¡Nuevo seguidor!'],['gift','Suscripción de regalo'],
    ['sub','¡Nueva suscripción!'],['resub','Renovación'],['donation','¡Gracias por tu donación!']]) {
    assert.equal(C.wording(line, event, 'raid', '¡Llega una raid!'), '¡Llega una raid!');
  }
  assert.equal(C.wording('Cielo estrellado', 'follow', 'raid', '¡Raid!'), 'Cielo estrellado');
  const copy = C.convert(design, 'follow', { viewers: { value: '0' } });
  assert.equal(copy.layers[0].text, 'RAID');
  assert.equal(copy.code.js, raw.code.js);
  assert.equal(D.values({ design: copy, eventType: 'follow', n: 500 }).viewers, 0);
  copy.eventCopy = { title: 'Hello', unit: 'friend', byline: '{name}', detail: '{viewers}' };
  assert.equal(D.normalize(copy).eventCopy.unit, 'friend');
});
