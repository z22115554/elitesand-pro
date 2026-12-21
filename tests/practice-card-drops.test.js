'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createPublisher, editions } = require('../server/services/practice-card-drops');
const rules = require('../server/services/practice-cards-data.gen');
const sqlite = process.getBuiltinModule?.('node:sqlite');
const endpoint = 'https://cards.example';
const user = { client_id: 'test', user_id: '21', login: 'test', expires_in: 300 };
const makeCard = (index = 0) => ({
  id: randomUUID(), opened: true, trackId: 'private-track', eventId: 'private-event',
  spec: rules.makeSpec({
    source: 'practice', sample: false, song: '夜行頻率', score: 97.4, singer: '聲嶼', stats: [72,91,85],
    createdAt: '2026-12-01T01:23:45Z', seriesId: rules.SERIES[index].id, editionId: 'ST', number: 4,
  }),
});

test('opaque WebP accepts Chromium ICC exports, strips profiles, rejects inconsistent frames and alpha', async () => {
  const { opaqueWebp } = await import('../cloudflare/cards-worker/src/index.mjs');
  const image = Buffer.from('RIFF0000WEBPVP8X00000000000000ICCP0000testVP8 0000', 'ascii');
  const file = Buffer.concat([image, Buffer.from([0,0,0,157,1,42,144,0,208,0])]);
  file.writeUInt32LE(file.length-8, 4);
  file.writeUInt32LE(10, 16);
  file.writeUInt32LE(32, 20);
  file.writeUIntLE(143, 24, 3);
  file.writeUIntLE(207, 27, 3);
  file.writeUInt32LE(4, 34);
  file.writeUInt32LE(10, 46);
  const encode = () => file.toString('base64');
  const simple = opaqueWebp(encode(), true);
  assert.equal(Buffer.from(simple, 'base64').toString('ascii', 8, 16), 'WEBPVP8 ');
  assert.equal(opaqueWebp(simple, true), simple);
  assert.throws(() => opaqueWebp(encode(), false));
  file[24]++;
  assert.throws(() => opaqueWebp(encode(), true));
  file[24]--;
  file[20] |= 16;
  assert.throws(() => opaqueWebp(encode(), true));
});

async function session(send, identity = user) {
  let ms = 0;
  const publisher = createPublisher({ endpoint, clientId: 'test', now: () => ms, request: async (url, init) => {
    if (url.startsWith(endpoint + '/')) return send(new Request(url, init));
    const result = {
      device: { device_code: 'private-code', user_code: 'code', expires_in: 300 },
      token: { access_token: 'private-token' }, validate: identity, revoke: {},
    }[url.split('/').pop()];
    assert.ok(result);
    return Response.json(result);
  } });
  const pending = await publisher.handle('bind');
  assert.equal(pending.code, 'code');
  assert.equal(JSON.stringify(pending).includes('private'), false);
  ms += 6000;
  const bound = await publisher.handle('bind');
  assert.equal(bound.bound, true);
  assert.equal(JSON.stringify(bound).includes('private'), false);
  return publisher;
}

test('publishing is opt-in and binding is independent of local performance and Twitch chat', async () => {
  const pub = createPublisher({ endpoint: '', clientId: '', request: assert.fail });
  assert.equal(pub.status().configured, false);
  await assert.rejects(pub.handle('publish', {}, {}), { status: 401 });
  await assert.rejects(pub.handle('bind'), { status: 503 });
  await assert.rejects(session(assert.fail, { ...user, client_id: 'another' }), { status: 401 });
  const linked = await session(assert.fail);
  assert.equal((await linked.handle('unbind')).bound, false);
  await assert.rejects(linked.handle('publish', {}, {}), { status: 401 });
});

test('Twitch polling respects provider backoff and cannot restart a cancelled or expired grant', async () => {
  let ms = 0;
  const requests = [];
  const pub = createPublisher({ endpoint, clientId: 'test', now: () => ms, request: async url => {
    const action = url.split('/').pop();
    requests.push(action);
    return Response.json(action === 'device'
      ? { device_code: 'private', user_code: 'ABCD', expires_in: 30, interval: 7 }
      : { message: 'slow_down' });
  } });
  const poll = () => pub.handle('bind', { poll: true });
  assert.equal((await pub.handle('bind')).pollAfterMs, 7000);
  ms = 5000;
  assert.equal((await poll()).pollAfterMs, 2000);
  ms = 7000;
  assert.equal((await poll()).pollAfterMs, 12000);
  ms = 30000;
  assert.equal((await poll()).code, undefined);
  await pub.handle('bind');
  await pub.handle('unbind');
  assert.equal((await poll()).code, undefined);
  assert.deepEqual(requests, ['device', 'token', 'device']);
});

test('card binding opens Twitch once, keeps a fallback link and polls through PinAuth without publishing', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-practice-cards.js'), 'utf8');
  const code = source.slice(source.indexOf('async function manageDrop'), source.indexOf('function updateTheatreObsButton'));
  const url = 'https://www.twitch.tv/activate?public=true&device-code=ABCD';
  for (const mode of ['desktop', 'browser', 'blocked']) {
    let content, nextPoll;
    const opens = [], calls = [];
    const tab = { location: { replace: href => opens.push(href) } };
    const dialog = { showModal() { this.open = true; }, append() {}, setAttribute() {}, addEventListener() {} };
    const manage = require('node:vm').runInNewContext(code + '\nmanageDrop', {
      document: { body: { appendChild() {} } },
      el(tag, cls, text) {
        if (tag === 'dialog') return dialog;
        if (cls === 'pc-drop-content') {
          content = { replaceChildren(...items) { this.items = items; }, append() {} };
          return content;
        }
        return { tag, text };
      },
      makeBtn: (label, click) => ({ label, click }), t: key => key,
      setTimeout(fn, ms) { nextPoll = { fn, ms }; }, clearTimeout() { nextPoll = null; },
      window: { ElitesandShell: mode === 'desktop', open(href) {
        if (href) opens.push(href);
        else if (mode === 'browser') return tab;
        return null;
      } },
      PinAuth: { fetchWithPin: async (path, options) => {
        const action = path.split('/').pop();
        calls.push(action);
        if (action === 'bind') return Response.json(JSON.parse(options.body).poll
          ? { bound: true, login: 'test' }
          : { code: 'ABCD', pollAfterMs: 7000, verificationUri: 'https://invalid.example' });
        return Response.json({});
      } },
    });
    await manage('card-id');
    assert.deepEqual(opens, []);
    await content.items.find(x => x.label === 'dropBind').click();
    assert.equal(content.items.find(x => x.tag === 'strong').text, 'ABCD');
    assert.equal(content.items.find(x => x.tag === 'a').href, url);
    if (mode === 'browser') assert.equal(tab.opener, null);
    assert.equal(nextPoll.ms, 7000);
    await nextPoll.fn();
    assert.deepEqual(opens, [url]);
    assert.deepEqual(calls, ['status', 'bind', 'bind', 'lookup']);
    assert.equal(nextPoll, null);
  }
});

test('opened performances alone can issue, all designs keep the original score and family', () => {
  const card = makeCard();
  assert.throws(() => editions({ ...card, opened: false }));
  assert.throws(() => editions({ ...card, spec: { ...card.spec, sample: true } }));
  for (const [i] of rules.SERIES.entries()) {
    const values = editions(makeCard(i));
    assert.equal(new Set(values.map(s => s.seriesId)).size, 3);
    for (const s of values) {
      const j = rules.SERIES.findIndex(d => s.seriesId === d.id);
      assert.equal(Math.min(3, Math.floor(i/3)), Math.min(3, Math.floor(j/3)));
      assert.equal(s.grade, 'UR');
      assert.equal(s.score, 97.4);
      assert.equal(s.number, 0);
      assert.equal(s.editionId, 'ST');
    }
  }
});

test('public payload never includes original portrait or profile and rejects missing baked artwork', async () => {
  const card = makeCard();
  card.portrait = { name: 'private-name', assetId: 'private-file', signature: '聲嶼' };
  const store = { get: () => card };
  const pub = await session(async req => {
    const raw = await req.text();
    assert.doesNotMatch(raw, /private|assetId|trackId|eventId/);
    assert.equal(JSON.parse(raw).cards[0].spec.signature, '聲嶼');
    return Response.json({ state: 'active', id: 'a'.repeat(40), expires: Date.now() + 900000 });
  });
  await assert.rejects(pub.handle('publish', { minutes: 15 }, store), { status: 400 });
  const materials = Object.fromEntries(editions(card).map(s => [s.seriesId, { print: 'UklGRaaa', depth: 'UklGRbbb', stamp: 'private', original: 'private' }]));
  const result = await pub.handle('publish', { minutes: 15, materials }, store);
  assert.match(result.qr, /^data:image\/png;base64,/);
  assert.equal(result.url, endpoint + '/?drop=' + 'a'.repeat(40));
});

function webpFrame(width, height, size = 30) {
  const b = Buffer.alloc(size);
  b.write('RIFF');
  b.writeUInt32LE(size - 8, 4);
  b.write('WEBPVP8 ', 8);
  b.writeUInt32LE(size - 20, 16);
  b.set([157,1,42], 23);
  b.writeUInt16LE(width, 26);
  b.writeUInt16LE(height, 28);
  return b.toString('base64');
}

test('autographed editions require a bounded opaque stamp and fit in a single publish', async () => {
  const { opaqueWebp } = await import('../cloudflare/cards-worker/src/index.mjs');
  const card = makeCard();
  card.portrait = { autographId: 'private-hand', signature: '聲嶼' };
  const art = { print: webpFrame(950, 1330, 446250), depth: webpFrame(144, 208, 36000) };
  const stamp = webpFrame(400, 120, 30000);
  assert.equal(opaqueWebp(stamp, 'stamp'), stamp);
  assert.throws(() => opaqueWebp(art.depth, 'stamp'));
  assert.throws(() => opaqueWebp(webpFrame(400, 120, 30002), 'stamp'));
  const pub = await session(async req => {
    const raw = await req.text();
    assert.ok(Buffer.byteLength(raw) <= 2097152);
    assert.doesNotMatch(raw, /private|autographId/);
    assert.ok(JSON.parse(raw).cards.every(c => c.art.stamp === stamp));
    return Response.json({ state: 'active', id: 'b'.repeat(40), expires: Date.now() + 300000 });
  });
  const materials = Object.fromEntries(editions(card).map(s => [s.seriesId, art]));
  const publish = () => pub.handle('publish', { minutes: 5, materials }, { get: () => card });
  await assert.rejects(publish(), { status: 400 });
  art.stamp = stamp + 'aaaa';
  await assert.rejects(publish(), { status: 413 });
  art.stamp = stamp;
  await publish();
  art.print = webpFrame(950, 1330, 468750);
  await assert.rejects(publish(), { status: 413 });
});

test('legacy and autographed prints retain a single verified object through claim and backup', { skip: !sqlite }, async t => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const worker = createWorker(() => 'creator', () => {}, () => {});
  const env = environment(t);
  const objects = new Map();
  env.ART = {
    head: name => objects.has(name),
    put: (name, bytes) => objects.set(name, bytes),
    get: name => Response.json(JSON.parse(new TextDecoder().decode(objects.get(name)))),
  };
  const pub = await session(req => worker.fetch(req, env));
  const viewer = fs.readFileSync(path.join(__dirname, '../cloudflare/cards-worker/viewer/viewer.js'), 'utf8');
  const { decodeArt, encodeArt } = require('node:vm').runInNewContext(
    viewer.slice(viewer.indexOf('async function decodeArt'), viewer.indexOf("$('export').onclick")) + '\n;({decodeArt, encodeArt})',
    { crypto: require('node:crypto').webcrypto, TextEncoder, Blob, atob, FileReader: class {
      async readAsDataURL(blob) {
        this.result = 'data:image/webp;base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
        this.onload();
      }
    } });
  for (const signed of [false, true]) {
    const card = makeCard();
    card.portrait = { signature: '聲嶼', autographId: signed ? 'private-hand' : undefined };
    const art = { print: webpFrame(720, 1040), depth: webpFrame(144, 208) };
    if (signed) art.stamp = webpFrame(400, 120);
    const materials = Object.fromEntries(editions(card).map(s => [s.seriesId, art]));
    const { url } = await pub.handle('publish', { minutes: 5, materials }, { get: () => card });
    const id = new URL(url).searchParams.get('drop');
    const claim = await worker.fetch(new Request(endpoint + '/v1/drops/' + id + '/claim', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guest: 'a'.repeat(32) }),
    }), env);
    assert.equal(claim.status, 200);
    const received = await claim.json();
    const hash = require('node:crypto').createHash('sha256').update(JSON.stringify(art)).digest('hex');
    assert.equal(received.payload.art, hash);
    assert.deepEqual(received.materials, art);
    const decoded = await decodeArt(hash, received.materials);
    const backup = await encodeArt(decoded);
    assert.equal(JSON.stringify(backup), JSON.stringify(art));
    const restored = await decodeArt(hash, backup);
    assert.equal(restored.stamp instanceof Blob, signed);
    await assert.rejects(decodeArt(hash, { ...backup, stamp: art.depth }), /驗證失敗/);
  }
  assert.equal(objects.size, 2);
});

function environment(t) {
  const sql = new sqlite.DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(fs.readFileSync(path.join(__dirname, '../cloudflare/cards-worker/schema.sql'), 'utf8'));
  const DB = { prepare(query) {
    const stmt = sql.prepare(query);
    return { bind(...args) { return { first: () => stmt.get(...args), run: () => stmt.run(...args) }; } };
  } };
  return { sql, DB, CARD_SIGNING_KEY: 'unit-test-only-'.repeat(4) };
}

test('concurrent publication, repeat guest claims, proof, owner isolation and early close', { skip: !sqlite }, async t => {
  const { createWorker, default: production } = await import('../cloudflare/cards-worker/src/index.mjs');
  const env = environment(t);
  const card = makeCard();
  const worker = createWorker(req => req.headers.get('Authorization') === 'Bearer private-token' ? 'creator' : 'another', () => {}, () => {});
  const pub = await session(req => worker.fetch(req, env));
  const invoke = (url, data) => worker.fetch(new Request(endpoint + url, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {}), env);
  const act = action => pub.handle(action, { minutes: 15, id: card.id }, { get: () => card });
  assert.equal((await production.fetch(new Request(endpoint + '/v1/publish/' + card.id), env)).status, 403);
  const capabilities = await worker.fetch(new Request(endpoint + '/v1/publish/' + card.id, {
    headers: { Authorization: 'Bearer private-token' },
  }), env);
  assert.deepEqual(await capabilities.json(), { state: 'new', artPools: true });
  const [first, retry] = await Promise.all([act('publish'), act('publish')]);
  assert.equal(first.url, retry.url);
  assert.equal((await act('lookup')).expires, first.expires);
  const route = '/v1/drops/' + new URL(first.url).searchParams.get('drop');
  const claim = guest => invoke(route + '/claim', { guest });
  const meta = await (await invoke(route)).json();
  assert.equal(meta.song, card.spec.song);
  assert.equal(meta.cards, undefined);
  assert.equal((await claim('invalid')).status, 400);
  const one = await (await claim('1'.repeat(32))).json();
  assert.deepEqual(await (await claim('1'.repeat(32))).json(), one);
  assert.notEqual((await (await claim('2'.repeat(32))).json()).payload.spec.mintId, one.payload.spec.mintId);
  assert.equal(one.payload.spec.source, 'audience');
  assert.equal(one.payload.spec.number, 0);
  assert.equal(env.sql.prepare('SELECT COUNT(*) AS n FROM drops').get().n, 1);
  assert.equal((await (await invoke('/v1/publish/' + card.id + '/close', {})).json()).state, 'new');
  assert.equal((await invoke(route)).status, 200);
  assert.equal((await act('close')).state, 'closed');
  assert.equal((await act('publish')).state, 'closed');
  assert.equal((await claim('3'.repeat(32))).status, 410);
  assert.equal((await (await invoke('/v1/verify', one)).json()).valid, true);
  one.payload.spec.score = 100;
  assert.equal((await (await invoke('/v1/verify', one)).json()).valid, false);
});

test('signed links, rate limits and human validation reject before any database access', async () => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const { network, eventId, signingKey } = await import('../cloudflare/cards-worker/src/guard.mjs');
  const worker = createWorker();
  const budget = { limit: () => ({ success:true }) };
  const env = { PUBLIC_HOST: 'cards.example', PER_NETWORK:budget, PER_LOCATION:budget, CLAIMS:budget,
    TURNSTILE_SECRET:'test-only', TURNSTILE_SITEKEY:'test-only', CARD_SIGNING_KEY: 'a'.repeat(40), DB:{prepare:assert.fail} };
  const id = await eventId(await signingKey(env), 'account', randomUUID());
  const url = endpoint + '/v1/drops/' + id;
  const req = ip => new Request(url, { headers: { 'CF-Connecting-IP': ip } });
  assert.equal(network(req('2001:db8:1:2::3')), network(req('2001:db8:1:2::ac:12')));
  assert.equal((await worker.fetch(new Request(endpoint + '/v1/drops/' + '0'.repeat(40)),env)).status,404);
  assert.equal((await worker.fetch(new Request(url + '/claim', {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({guest:'1'.repeat(32)})}),env)).status,403);
  assert.equal((await worker.fetch(req('127.0.0.1'),{...env, PER_NETWORK:{limit:()=>({success:false})}})).status,429);
});

test('concurrent guests share network budget, retries cannot redraw and limits roll back atomically', { skip: !sqlite }, async t => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const env = environment(t);
  const worker = createWorker(()=>'creator',()=>{},()=>{});
  const pub = await session(req => worker.fetch(req,env));
  const card = makeCard();
  const issued = await pub.handle('publish', { minutes:5 }, { get:()=>card });
  const url = endpoint + '/v1/drops/' + new URL(issued.url).searchParams.get('drop') + '/claim';
  const claim = (n, peer='192.0.2.1') => worker.fetch(new Request(url, {
    method:'POST', headers:{'Content-Type':'application/json','CF-Connecting-IP': peer},
    body:JSON.stringify({guest:String(n).padStart(32,'0')}),
  }),env);
  const first = await claim(1);
  assert.equal(first.status,200);
  const races = await Promise.all(Array.from({length:9},(_,i)=>claim(i+2)));
  assert.equal(races.filter(r=>r.status === 200).length,3);
  assert.equal(races.filter(r=>r.status === 429).length,6);
  assert.deepEqual(await (await claim(1)).json(), await first.json());
  assert.equal((await claim(1)).status,200);
  assert.equal((await claim(1)).status,429);
  env.sql.exec("UPDATE counters SET n=ceiling WHERE scope LIKE 'event/%'");
  assert.equal((await claim(88,'192.0.2.2')).status,429);
  env.sql.exec("UPDATE counters SET n=4 WHERE scope LIKE 'event/%';UPDATE counters SET n=ceiling WHERE scope LIKE 'day/%'");
  assert.equal((await claim(89,'192.0.2.3')).status,429);
  assert.equal(env.sql.prepare('SELECT count(*) n FROM redemptions').get().n,4);
  assert.equal(env.sql.prepare("SELECT n FROM counters WHERE scope LIKE 'event/%'").get().n,4);
  env.sql.exec("UPDATE counters SET n=ceiling WHERE scope LIKE 'publisher/%'");
  await assert.rejects(pub.handle('publish', { minutes:5 }, { get:()=> makeCard() }),{status:429});
});

test('expired drops cannot be reopened and an expired receipt can still be verified', { skip: !sqlite }, async t => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const env = environment(t);
  const worker = createWorker(() => 'creator', () => {}, () => {});
  const pub = await session(req => worker.fetch(req, env));
  const card = makeCard();
  const publish = () => pub.handle('publish', { minutes: 5 }, { get: () => card });
  const route = endpoint + '/v1/drops/' + new URL((await publish()).url).searchParams.get('drop');
  const guest = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ guest: 'a'.repeat(32) }) };
  const receipt = await (await worker.fetch(new Request(route + '/claim', guest), env)).json();
  env.sql.exec('UPDATE drops SET expires=1');
  await worker.scheduled(null, env);
  assert.equal((await publish()).state, 'expired');
  assert.equal((await worker.fetch(new Request(route + '/claim', guest), env)).status, 410);
  assert.equal((await (await worker.fetch(new Request(endpoint + '/v1/verify', { ...guest, body: JSON.stringify(receipt) }), env)).json()).valid, true);
});

test('issuer dashboard counts tickets once, bounds concurrent claims and hides other channels', { skip: !sqlite }, async t => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const env = environment(t);
  const worker = createWorker(r => r.headers.has('Authorization') ? 'twitch:21' : 'twitch:42', () => {}, () => {});
  const act = req => worker.fetch(req, env);
  const pub = await session(act);
  const manage = (action, dropId) => pub.handle(action, { login:'test', dropId });
  const card = makeCard();
  const publish = claimLimit => pub.handle('publish', { minutes: 15, claimLimit }, { get:()=>card });
  await assert.rejects(publish(501), {status:400});
  await assert.rejects(manage('end', 'wrong'), {status:400});
  await assert.rejects(pub.handle('stop',{login:'other'}), {status:409});
  const { url } = await publish(10);
  const id = new URL(url).searchParams.get('drop');
  const claim = n => act(new Request(endpoint+'/v1/drops/'+id+'/claim', {
    method:'POST', headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.'+n},
    body:JSON.stringify({guest:String(n).padStart(32,'0')}),
  }));
  const first = await (await claim(1)).json();
  const batch = await Promise.all(Array.from({length:100}, (_,i)=>claim(i+2)));
  assert.equal(batch.filter(r=>r.status===200).length,9);
  assert.equal(batch.filter(r=>r.status===429).length,91);
  assert.deepEqual(await (await claim(1)).json(),first);
  const data = await manage('history');
  assert.equal(data.claimed,10);
  assert.equal(data.published,1);
  assert.equal(data.history[0].cap,10);
  assert.equal(data.history[0].song,card.spec.song);
  assert.doesNotMatch(JSON.stringify(data),/guest|network|ticket|profile|private|signature/);
  const foreign = await act(new Request(endpoint+'/v1/manage/stop',{method:'POST'}));
  assert.deepEqual((await foreign.json()).history,[]);
  await act(new Request(endpoint+'/v1/manage/end',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}));
  assert.equal((await manage('history')).history[0].state,'active');
  assert.equal((await manage('end',id)).history[0].state,'closed');
  env.sql.exec('DELETE FROM redemptions; DELETE FROM counters');
  assert.equal((await manage('history')).history[0].claimed,10);
  assert.equal((await claim(80)).status,410);
});

test('emergency stop blocks in-flight and new uploads, preserves collections, and resume keeps old links closed', { skip: !sqlite }, async t => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const env = environment(t);
  const worker = createWorker(()=>'twitch:21',()=>{},()=>{});
  const pub = await session(req=>worker.fetch(req,env));
  const manage = action => pub.handle(action,{login:'test'});
  const publish = () => pub.handle('publish',{minutes:5},{get:()=>makeCard()});
  await publish();
  await publish();
  const past = Date.now()-1000;
  const stopped = await manage('stop');
  assert.equal(stopped.paused,true);
  assert.equal(stopped.history.filter(x=>x.state==='closed').length,2);
  await assert.rejects(publish(),{status:409});
  assert.equal((await manage('resume')).paused,false);
  assert.throws(()=>env.sql.prepare("INSERT INTO drops(id,issuer,payload,created,expires) VALUES('late','twitch:21','[]',?,?)")
    .run(past,past+30000),/channel_stopped/);
  assert.equal((await manage('history')).history.filter(x=>x.state==='active').length,0);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal((await publish()).state,'active');
  env.sql.exec("UPDATE counters SET n=ceiling WHERE scope LIKE 'channel/%'");
  const item=(await manage('history')).history.find(x=>x.state==='active');
  const claim=()=>worker.fetch(new Request(endpoint+'/v1/drops/'+item.id+'/claim',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({guest:'0'.repeat(32)})}),env);
  assert.equal((await claim()).status,200);
  env.sql.exec("UPDATE counters SET n=ceiling WHERE scope LIKE 'channel/%'");
  const refused=await worker.fetch(new Request(endpoint+'/v1/drops/'+item.id+'/claim',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({guest:'1'.repeat(32)})}),env);
  assert.equal(refused.status,429);
  assert.equal((await manage('history')).history.find(x=>x.id===item.id).claimed,1);
});

function poolCards() {
  const base = editions(makeCard());
  return [0, 1].flatMap(i => base.map((spec, frame) => ({
    spec: { ...spec, signature: i ? 'hidden' : 'base' },
    variant: { pool: 'b'.repeat(32), slot: String(i).repeat(32), weight: i ? 5 : 95, limit: i ? 2 : 0, hidden: !!i },
    art: { print: webpFrame(950,1330,30 + frame*2), depth: webpFrame(144,208),
      ...(i ? { stamp: webpFrame(400,120) } : {}) },
  })));
}

async function poolFixture(t) {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const worker = createWorker(req => req.headers.get('Authorization') || 'twitch:21', () => {}, () => {});
  const env = environment(t);
  const objects = new Map();
  env.ART = {
    head: name => objects.has(name),
    put: (name, bytes) => objects.set(name, bytes),
    get: name => objects.has(name) ? new Response(objects.get(name)) : null,
  };
  const post = (route, body, owner = 'twitch:21', ip = '192.0.2.1') => worker.fetch(new Request(endpoint + route, {
    method: 'POST', headers: { Authorization: owner, 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }),env);
  const publish = (cards, issuer) => post('/v1/publish/' + randomUUID(), { minutes: 5, cards }, issuer);
  const claim = (id, guest, ip) => post('/v1/drops/' + id + '/claim', { guest }, undefined, ip);
  // Pick known HMAC intervals, without depending on lucky random test runs.
  const { signingKey, sign } = await import('../cloudflare/cards-worker/src/guard.mjs');
  const key = await signingKey(env);
  let sequence = 0;
  async function guestFor(id, rare, frame = null) {
    for (let i = 0; i < 5000; i++) {
      const guest = (++sequence).toString(16).padStart(32,'0');
      const mint = await sign(key, 'guest/' + id + '/' + guest);
      if ((parseInt(mint.slice(0,8),16) / 4294967296 >= 0.95) === rare &&
          (frame === null || parseInt(mint.slice(8,16),16)%3 === frame)) return guest;
    }
    assert.fail('Test guest not found');
  }
  return { env, worker, objects, post, publish, claim, guestFor };
}

test('art pool rejects invalid sets before storing prints and never changes an active slot cap', { skip: !sqlite }, async t => {
  const { env, objects, publish } = await poolFixture(t);
  for (const mutate of [
    c => c.pop(), c => c.push(...c,...c,...c),
    c => delete c[1].variant, c => delete c[4].art,
    c => c[4].spec.seriesId = c[3].spec.seriesId, c => c[3].spec.grade = 'LR',
    c => c[4].variant.weight++, c => c[2].art.stamp = webpFrame(400,120),
    c => c.forEach(x => x.variant.slot = '0'.repeat(32)),
    c => c.slice(3).forEach(x => x.variant.pool = 'a'.repeat(32)),
    c => c.forEach(x => x.variant.hidden = true), c => c.forEach(x => x.variant.hidden = 0),
    c => c.forEach(x => x.variant.limit = 2), c => c.forEach(x => x.variant.limit = -1),
    c => c.forEach(x => x.variant.weight = 0), c => c.forEach(x => x.variant.weight = 1001),
    c => c.forEach(x => x.variant.pool = 'profile/private'), c => c[0].art.depth = c[0].art.print,
  ]) {
    const cards = poolCards();
    mutate(cards);
    assert.equal((await publish(cards)).status,400);
  }
  assert.equal(objects.size,0);
  assert.equal(env.sql.prepare('SELECT count(*) n FROM counters').get().n,0);
  assert.equal((await publish(poolCards())).status,200);
  const changed = poolCards();
  for (const c of changed.slice(3)) c.variant.limit = 4;
  assert.equal((await publish(changed)).status,400);
  assert.equal(env.sql.prepare('SELECT count(*) n FROM drops').get().n,1);
  assert.equal((await publish(changed,'twitch:55')).status,200);
});

test('one portrait per guest, independent frame and shared numbered stock across drops', { skip: !sqlite }, async t => {
  const { env, worker, objects, post, publish, claim, guestFor } = await poolFixture(t);
  const cards = poolCards();
  const ids = [];
  for (const issuer of ['twitch:21','twitch:21','twitch:55']) {
    const res = await publish(cards,issuer);
    assert.equal(res.status,200);
    ids.push((await res.json()).id);
  }
  assert.equal(objects.size,6);
  const meta = await worker.fetch(new Request(endpoint + '/v1/drops/' + ids[0]),env);
  assert.doesNotMatch(await meta.text(),/hidden|variant|weight|slot|stamp/);
  const guests = await Promise.all([0,1,0,1,0,1].map(i => guestFor(ids[i],true)));
  const draws = await Promise.all(guests.map(async (guest,i) => {
    const res = await claim(ids[i%2],guest,'192.0.2.'+(10+i));
    assert.equal(res.status,200);
    return res.json();
  }));
  const serials = draws.map(r => r.payload.spec.variant.number).sort();
  assert.deepEqual(serials,[0,0,0,0,1,2]);
  for (const [i, card] of draws.entries()) {
    const v = card.payload.spec.variant;
    assert.deepEqual(Object.keys(v).sort(),['hidden','limit','number','pool','slot']);
    assert.equal(v.hidden,!!v.number);
    assert.equal(card.payload.spec.signature,v.hidden ? 'hidden' : 'base');
    assert.equal(!!card.materials.stamp,v.hidden);
    assert.doesNotMatch(JSON.stringify(card),/weight|assetId|profileId|claimLimit/);
    assert.deepEqual(await (await claim(ids[i%2],guests[i])).json(),card);
  }
  // Independent streams can reuse a pool name and slot without sharing stock.
  const guest = await guestFor(ids[2],true,2);
  const result = await (await claim(ids[2],guest)).json();
  assert.equal(result.payload.spec.variant.number,1);
  assert.equal(result.payload.spec.seriesId,cards[2].spec.seriesId);
  assert.deepEqual(result.materials,cards[5].art);
  const { payload, signature } = result;
  assert.equal((await (await post('/v1/verify',{ payload,signature })).json()).valid,true);
  const code = await (await post('/v1/show/code',{ payload,signature })).json();
  const show = await (await post('/v1/show/redeem',code,'twitch:55')).json();
  assert.deepEqual(show.spec.variant,payload.spec.variant);
  payload.spec.variant.number++;
  assert.equal((await (await post('/v1/verify',{ payload,signature })).json()).valid,false);
  // An ordinary 95% result leaves the second limited copy untouched.
  const regular = await (await claim(ids[2],await guestFor(ids[2],false,1))).json();
  assert.equal(regular.payload.spec.variant.number,0);
  assert.deepEqual(regular.materials,cards[1].art);
  env.sql.exec('UPDATE redemptions SET created=1; UPDATE drops SET expires=1');
  await worker.scheduled(null,env);
  assert.equal(env.sql.prepare('SELECT count(*) n FROM art_draws').get().n,0);
  assert.equal(env.sql.prepare('SELECT sum(issued) n FROM art_stock').get().n,3);
});

test('art draw rolls back with budget and an R2 retry cannot reroll the last copy', { skip: !sqlite }, async t => {
  const { env, publish, claim, guestFor } = await poolFixture(t);
  const { id } = await (await publish(poolCards())).json();
  const guest = await guestFor(id,true);
  env.sql.exec("INSERT INTO counters VALUES('event/'||(SELECT id FROM drops),500,500,1)");
  assert.equal((await claim(id,guest)).status,429);
  assert.equal(env.sql.prepare('SELECT count(*) n FROM art_draws').get().n,0);
  assert.equal(env.sql.prepare('SELECT sum(issued) n FROM art_stock').get().n,0);
  env.sql.exec("DELETE FROM counters WHERE scope LIKE 'event/%'");
  const fetchPrint = env.ART.get;
  env.ART.get = () => null;
  assert.equal((await claim(id,guest)).status,503);
  env.ART.get = fetchPrint;
  assert.equal((await (await claim(id,guest)).json()).payload.spec.variant.number,1);
  assert.equal((await claim(id,guest)).status,200);
  assert.equal((await claim(id,guest)).status,429);
  assert.equal(env.sql.prepare('SELECT sum(issued) n FROM art_stock').get().n,1);
});

test('art pool deadline only shortens new links and expired campaigns cost no upload', { skip: !sqlite }, async t => {
  const { objects, post } = await poolFixture(t);
  const send = poolEndsAt => post('/v1/publish/' + randomUUID(), {
    minutes: 5, cards: poolCards(), poolEndsAt,
  });
  const now = Date.now();
  assert.equal((await send(now-1)).status,410);
  assert.equal((await send('later')).status,400);
  assert.equal(objects.size,0);
  assert.equal((await (await send(now+60000)).json()).expires,now+60000);
  const full = await (await send(now+3600000)).json();
  assert.ok(full.expires >= now+300000 && full.expires <= Date.now()+300000);
});

test('batch verification preserves order, bounds each batch, and never touches D1', async () => {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const { signingKey, sign } = await import('../cloudflare/cards-worker/src/guard.mjs');
  const worker = createWorker(assert.fail, assert.fail, () => {});
  const env = { DB:{prepare:assert.fail}, CARD_SIGNING_KEY:'batch-test-only-'.repeat(3) };
  const key = await signingKey(env);
  const payload = { spec: { song:'測試' } };
  const card = { payload, signature:await sign(key, 'card/' + JSON.stringify(payload)) };
  const post = cards => worker.fetch(new Request(endpoint+'/v1/verify/batch', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({cards}),
  }),env);
  assert.equal((await post([])).status,400);
  assert.equal((await post(Array(21).fill(card))).status,400);
  assert.deepEqual((await (await post(Array(20).fill(card))).json()).valid, Array(20).fill(true));
  assert.deepEqual((await (await post([card, {...card, payload:{}}, null, card])).json()).valid,[true,false,false,true]);
});

test('metadata, claims, backup, shows and dashboard each have distinct fixed budgets', async () => {
  const { limit } = await import('../cloudflare/cards-worker/src/guard.mjs');
  const groups = [];
  const allow = { limit: () => ({success:true}) };
  const env = {PUBLIC_HOST:'cards.example', PER_NETWORK:allow, CLAIMS:allow,
    PER_LOCATION:{ limit: ({key}) => { groups.push(key); return {success:true}; } }};
  for (const route of ['/drops/a','/drops/b','/drops/a/claim','/verify/batch','/show/code','/show/result',
    '/show/redeem','/manage/stop','/manage/history','/publish/a']) {
    await limit(new Request(endpoint+'/v1'+route,{method:route.endsWith('claim')?'POST':'GET'}),env);
  }
  assert.equal(groups[0],groups[1]);
  assert.equal(new Set(groups).size,groups.length-1);
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const denied = await createWorker().fetch(new Request(endpoint+'/v1/verify/batch', {method:'POST'}),
    {...env,PER_NETWORK:{limit:()=>({success:false})}});
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get('Retry-After'),'60');
});

test('last admission invalidates active metadata, permits retry and distinguishes exhaustion from throttle', { skip: !sqlite }, async t => {
  const { env, worker, post, claim } = await poolFixture(t);
  const cache = new Map();
  const saved = globalThis.caches;
  globalThis.caches = {default:{
    put: (key,res) => cache.set(key,res), match: key => cache.get(key)?.clone(), delete: key => cache.delete(key),
  }};
  t.after(() => { if (saved === undefined) delete globalThis.caches; else globalThis.caches=saved; });
  const publishUrl = '/v1/publish/'+randomUUID();
  const {id} = await (await post(publishUrl, {minutes:5,cards:poolCards(),claimLimit:1})).json();
  const route = endpoint+'/v1/drops/'+id;
  const meta = () => worker.fetch(new Request(route), env);
  assert.equal((await (await meta()).json()).state,'active');
  assert.equal(cache.size,1);
  const receipt = await (await claim(id,'1'.repeat(32))).json();
  assert.equal((await (await meta()).json()).state,'full');
  const lookup = await worker.fetch(new Request(endpoint+publishUrl,{headers:{Authorization:'twitch:21'}}),env);
  assert.equal((await lookup.json()).full,true);
  const next = await worker.fetch(new Request(route+'/claim', {
    method:'POST',headers:{'Content-Type':'application/json','X-Card-Status':'1'},
    body:JSON.stringify({guest:'2'.repeat(32)}),
  }),env);
  assert.equal(next.status,409);
  assert.deepEqual(await next.json(),{error:'full'});
  assert.deepEqual(await (await claim(id,'1'.repeat(32))).json(),receipt);
  assert.equal((await post('/v1/manage/end',{id})).status,200);
  assert.equal((await meta()).status,410);
  assert.equal((await (await meta()).json()).error,'closed');
  const second = await (await post('/v1/publish/'+randomUUID(), {minutes:5,cards:poolCards()})).json();
  const again = () => worker.fetch(new Request(endpoint+'/v1/drops/'+second.id),env);
  assert.equal((await again()).status,200);
  await post('/v1/manage/stop',{});
  assert.equal((await again()).status,410);
});

test('issuer-only stock and reports preserve aggregate counts across retries, expiry and schema upgrades', { skip: !sqlite }, async t => {
  const {env,publish,claim,post,guestFor} = await poolFixture(t);
  const pool = 'b'.repeat(32), cards = poolCards(), grade=cards[0].spec.grade;
  const from = Date.now()-1000, to = Date.now()+60000;
  const a = await (await publish(cards)).json(), b = await (await publish(cards)).json();
  await publish(cards,'twitch:55');
  const rare = await guestFor(a.id,true);
  for(const [id,g] of [[a.id,rare],[a.id,rare],[a.id,await guestFor(a.id,false)],[b.id,await guestFor(b.id,true)]]) {
    assert.equal((await claim(id,g)).status,200);
  }
  const inventory = channel => post('/v1/manage/inventory',{pool},channel).then(r=>r.json());
  const report = channel => post('/v1/manage/report',{from,to},channel).then(r=>r.json());
  const stock = await inventory();
  assert.deepEqual(stock.slots.sort((x,y)=>x.cap-y.cap),[
    {slot:'0'.repeat(32),cap:0,issued:1},{slot:'1'.repeat(32),cap:2,issued:2},
  ]);
  assert.ok((await inventory('twitch:55')).slots.every(s=>s.issued===0));
  const stats = await report();
  assert.equal(stats.events,2);
  assert.equal(stats.claimed,3);
  assert.equal(stats.grades[grade],3);
  assert.deepEqual(stats.songs,[{song:cards[0].spec.song,claimed:3,events:2}]);
  assert.equal(stats.hidden,2);
  assert.equal(stats.limited,2);
  assert.equal(stats.partial,false);
  assert.equal((await report('twitch:55')).claimed,0);
  assert.equal((await post('/v1/manage/report',{from:0,to})).status,400);
  assert.equal((await post('/v1/manage/inventory',{pool:'bad'})).status,400);
  env.sql.exec("DELETE FROM redemptions; UPDATE drops SET payload='[]';");
  env.sql.exec(fs.readFileSync(path.join(__dirname,'../cloudflare/cards-worker/schema.sql'),'utf8'));
  assert.deepEqual(await report(),stats);
  assert.deepEqual((await inventory()).slots.sort((x,y)=>x.cap-y.cap),stock.slots);
  env.sql.exec('DELETE FROM drop_metrics');
  assert.equal((await report()).partial,true);
});

test('additive migration keeps prior drops, signatures, current stock and download tickets', { skip: !sqlite }, async t => {
  const {env,publish,claim,post,guestFor} = await poolFixture(t);
  const source = fs.readFileSync(path.join(__dirname,'../cloudflare/cards-worker/schema.sql'),'utf8');
  const split = source.indexOf('-- Additive upgrade');
  assert.ok(split>0);
  const old = new sqlite.DatabaseSync(':memory:');
  t.after(()=>old.close());
  old.exec(source.slice(0,split));
  env.DB.prepare = query => {
    const stmt = old.prepare(query);
    return { bind(...args) { return { first:()=>stmt.get(...args), run:()=>stmt.run(...args) }; } };
  };
  const {id} = await (await publish(poolCards())).json();
  const guest = await guestFor(id,true);
  const receipt = await (await claim(id,guest)).json();
  assert.equal(receipt.payload.spec.variant.number,1);
  old.exec(source.slice(split));
  old.exec(source.slice(split));
  assert.equal((await (await post('/v1/verify',receipt)).json()).valid,true);
  assert.deepEqual(await (await claim(id,guest)).json(),receipt);
  assert.equal((await (await claim(id,await guestFor(id,true))).json()).payload.spec.variant.number,2);
  const summary = await (await post('/v1/manage/report',{from:Date.now()-60000})).json();
  assert.equal(summary.claimed,2);
  assert.equal(summary.partial,true);
});
