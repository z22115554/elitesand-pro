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

test('only bound chat shows sync a public command, never other settings or a second grant', async t => {
  const { createCardShows } = require('../server/services/practice-card-shows');
  const { attachShows } = require('../server/routes/practice-cards');
  const seen = [];
  const publisher = await session(async req => {
    seen.push([new URL(req.url).pathname, req.method, req.headers.get('Authorization'), await req.json()]);
    return Response.json({ok:true});
  });
  const io = { to:()=>({emit(){}}) };
  const shows = attachShows(io,{playState:{}},publisher,()=>({}),deps=>createCardShows({
    ...deps, initial:{}, schedule:()=>null, cancel(){} }));
  t.after(()=>shows.dispose());
  const sync = () => new Promise(resolve=>setImmediate(resolve));
  shows.tick();
  shows.update({enabled:true});
  shows.update({enabled:false,chatCommand:'!Carta'});
  shows.update({trigger:'points',enabled:true});
  await sync();
  assert.deepEqual(seen,[]);
  shows.update({trigger:'both',rewardTitle:'private',subOnly:false});
  shows.update({sound:true,confirm:false});
  await sync();
  assert.deepEqual(seen,[['/v1/manage/show-command','POST','Bearer private-token',{command:'!Carta'}]]);
  shows.update({chatCommand:'!nueva'});
  shows.update({chatCommand:'!álbum'});
  await sync();
  shows.update({chatCommand:'!秀卡'});
  await sync();
  assert.deepEqual(seen.map(entry=>entry[3]),[{command:'!Carta'},{command:'!álbum'},{command:'!秀卡'}]);
  shows.update({chatCommand:'!pending'});
  await publisher.handle('unbind');
  shows.update({chatCommand:'!local'});
  await sync();
  assert.equal(seen.length,3);
});

test('a fresh session using the original command clears an earlier custom viewer hint only after opting in', async () => {
  const sent = [];
  const pub = await session(async req => { sent.push(await req.json()); return Response.json({ok:true}); });
  await pub.syncShowCommand(null);
  assert.deepEqual(sent, []);
  await pub.syncShowCommand('!秀卡');
  await pub.syncShowCommand('!秀卡');
  await pub.syncShowCommand('!カード');
  await pub.syncShowCommand(null);
  await pub.syncShowCommand(null);
  assert.deepEqual(sent, [{command:'!秀卡'}, {command:'!カード'}, {command:'!秀卡'}]);
});

test('an old Worker or a failed command hint cannot break a binding or create a retry loop', async () => {
  for (const status of [404,401,503,0]) {
    let calls = 0;
    const pub = await session(async () => {
      calls++;
      if (!status) throw Error('offline');
      return Response.json({error:'unsupported'}, {status});
    });
    await pub.syncShowCommand('!carta');
    await pub.syncShowCommand('!carta');
    if (status === 404) await pub.syncShowCommand('!otro');
    assert.equal(calls,1);
    assert.equal(pub.status().bound,true);
  }
});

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

test('Only the current single-card form can finish preparation and publish its composed materials', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/app-practice-cards.js'), 'utf8');
  const code = source.slice(source.indexOf('async function manageDrop'), source.indexOf('function updateTheatreObsButton'));
  const defer = () => { let ok, fail; const promise = new Promise((r,j) => { ok=r; fail=j; }); return {promise,ok,fail}; };
  async function scenario({ phase, pool=false, step='keep', fail=false, publishError=false }) {
    const wait=defer(), started=defer(), errors=[], calls=[], progress=[], panels=[];
    let linked=true, first=true, content;
    class Elem {
      constructor(tag, ...nodes) { this.tag=tag; this.nodes=nodes; this.style={}; }
      setAttribute() {} addEventListener() {} focus() {}
      append(...nodes) { this.nodes.push(...nodes); }
      replaceChildren(...nodes) { this.nodes=nodes; }
      set textContent(v) { this.nodes=[v]; }
      showModal() { this.open=true; }
      close() { this.open=false; }
      reportValidity() { return true; }
    }
    const el=(tag,cls,...nodes)=>{
      const n=new Elem(tag,...nodes);
      if(tag==='dialog')panels.push(n);
      if(cls==='pc-drop-content'){content=n;panels.at(-1).content=n;}
      return n;
    };
    const makeBtn=(label,op)=>Object.assign(el('button',''),{label,async click(){try{await op(this);}catch(e){errors.push(e.message);}}});
    const walk=n=>n instanceof Elem?[n,...n.nodes.flatMap(walk)]:[];
    const button=(label,node=content)=>walk(node).find(x=>x.label===label);
    async function pending(where) {
      if(first&&phase===where){first=false;started.ok();await wait.promise;}
    }
    const ctx={el,makeBtn,makeSelect:()=>({value:'15'}),t:k=>k,asset(){},
      rpc:async(_,{id})=>{await pending('prepare');return {song:id,grade:'N'};},
      window:{ElitesandShell:{},PracticeCardEngine:{async audienceMaterials(){await pending('compose');return {};}},
        PracticeArtPool:{async compose(_engine,_data,_asset,report){await pending('compose');const active=report(1,1);progress.push(active);return active?{}:null;}}},
      document:{body:{appendChild(){}}},setTimeout:()=>1,clearTimeout(){},
      PinAuth:{async fetchWithPin(url,options) {
        const a=url.split('/').pop(),id=JSON.parse(options.body).id;calls.push([a,id]);
        if(a==='unbind')linked=false;if(a==='bind')linked=true;
        const auth={bound:linked,login:linked?'local-fixture':''};
        const reply=a==='lookup'?{state:'new',variants:[],...(pool?{artPool:{name:'pool',entries:[]}}:{})}
          :a==='publish'?(publishError?{error:'confirmed test failure'}:{state:'done'}):auth;
        return {ok:!(a==='publish'&&publishError),json:async()=>reply};
      }}};
    const manage=require('node:vm').runInNewContext(code+'\nmanageDrop',ctx);
    let work=manage('card-A');
    if(phase==='compose'){await work;work=button('dropStart').click();}
    await started.promise;
    if(step==='unlink'||step==='relink'){
      await button('dropUnbind').click();
      if(step==='relink')await button('dropBind').click();
    }else if(step==='close/new'){
      panels[0].close();await manage('card-B');
    }
    const before=calls.length;
    if(fail)wait.fail(Error('local material failure'));else wait.ok();
    await work;
    const done=calls.slice(before).map(([a,id])=>a+':'+id),has=(label)=>!!button(label);
    if(step!=='keep'){
      assert.deepEqual(done,[],'superseded local work must not initiate any new action');
      assert.deepEqual(errors,[]);
      if(step==='unlink'){assert.ok(has('dropBind'));assert.ok(!has('dropStart'));}
      if(step==='relink'||step==='close/new'){
        assert.ok(has('dropStart'));assert.ok(!has('dropBind'));
        const id=step==='relink'?'card-A':'card-B';await button('dropStart').click();
        assert.deepEqual(calls.filter(([a])=>a==='publish'),[['publish',id]]);
      }
      if(pool&&phase==='compose'&&!fail)assert.equal(progress[0],false,'stop rendering the obsolete pool');
    }else if(fail){
      if(phase==='prepare'){assert.ok(content.nodes.includes('local material failure'));assert.ok(!has('dropStart'));}
      else{assert.deepEqual(errors,['local material failure']);assert.ok(has('dropStart'));}
      assert.equal(calls.filter(([a])=>a==='publish').length,0);
    }else if(phase==='compose'){
      assert.deepEqual(done,['status:card-A','publish:card-A']);assert.equal(errors.length,0);
      assert.ok(content.nodes.includes(publishError?'confirmed test failure':'dropDone')||
        walk(content).some(n=>n.nodes.includes('dropDone')));
    }else assert.ok(has('dropStart'));
  }
  for(const phase of ['prepare','compose'])for(const pool of [false,true]){
    for(const step of ['unlink','relink','close/new'])for(const fail of [false,true])await scenario({phase,pool,step,fail});
    for(const fail of [false,true])await scenario({phase,pool,fail});
  }
  await scenario({phase:'compose',publishError:true});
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
  const fromBrowser = await createWorker().fetch(new Request(endpoint+'/v1/manage/show-command', {
    method:'POST',headers:{Origin:endpoint},
  }),env);
  assert.equal(fromBrowser.status,403);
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

test('identical simultaneous host publication uses one upload attempt and one publication', { skip: !sqlite }, async t => {
  const env = environment(t);
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const worker = createWorker(() => 'twitch:21', () => {}, () => {});
  const card = makeCard();
  const requests = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const pub = await session(async req => {
    if (req.method === 'POST' && req.url.endsWith('/v1/publish/' + card.id)) {
      requests.push(await req.clone().text());
      await gate;
    }
    return worker.fetch(req, env);
  });
  const express = require('express');
  const app = express();
  app.use(express.json());
  const { mountPracticeCardRoutes } = require('../server/routes/practice-cards');
  mountPracticeCardRoutes(app, () => ({ get: () => card }), pub);
  const server = await new Promise(resolve => {
    const h = app.listen(0, '127.0.0.1', () => resolve(h));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const local = 'http://127.0.0.1:' + server.address().port + '/api/practice-cards/drop/';
  const post = async (action, body) => {
    const response = await fetch(local + action, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const wait = () => new Promise(resolve => setImmediate(resolve));
  // Both HTTP requests reach the registered route while the first remote
  // request is deliberately held open.
  let entered = 0;
  const handle = pub.handle;
  pub.handle = (...args) => {
    if (args[0] === 'publish') entered++;
    return handle(...args);
  };
  const input = { id:card.id, minutes:15, claimLimit:30 };
  const a = post('publish',input), b = post('publish',{...input});
  const deadline = Date.now() + 2000;
  while (entered < 2 && Date.now() < deadline) await wait();
  release();
  assert.equal(entered, 2);
  const [one,two] = await Promise.all([a,b]);
  assert.equal(one.url, two.url);
  const manager = await pub.handle('history',{login:'test'});
  assert.equal(manager.history.length,1);
  assert.equal(manager.published,1);
  assert.equal(requests.length,1);
  // An explicit later request goes through the existing Worker lookup and
  // does not consume a fresh publication when the original link is known.
  assert.equal((await post('publish',input)).url,one.url);
  assert.equal(requests.length,2);
  assert.equal((await pub.handle('history',{login:'test'})).published,1);
});

test('publication sharing never retains failures or crosses explicit different requests and control actions', async () => {
  const card = makeCard();
  const other = makeCard();
  const requests = [], controls=[];
  const pub = await session(req => {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/v1/publish/') && req.method === 'POST' && !url.pathname.endsWith('/close')) {
      return new Promise(resolve => requests.push({ url:url.pathname, req, resolve }));
    }
    controls.push([req.method, url.pathname]);
    if (url.pathname.startsWith('/v1/manage/')) return Response.json({ history: [] });
    return Response.json({ state:'closed', id:'a'.repeat(40), expires:1000000 });
  });
  const store = { get:id => id === card.id ? card : other };
  const base = { id:card.id, minutes:15, claimLimit:20 };
  const publish = input => pub.handle('publish', input, store);
  const ok = () => Response.json({ state:'active', id:'a'.repeat(40), expires:1000000 });
  const a = publish(base), b = publish({...base});
  assert.equal(requests.length,1);
  requests[0].resolve(new Response(null,{status:502}));
  const failed = await Promise.allSettled([a,b]);
  assert.deepEqual(failed.map(r=>r.status), ['rejected','rejected']);
  const c = publish(base);
  assert.equal(requests.length,2,'an explicit retry sends a new request');
  const d = publish({...base,claimLimit:21});
  const e = publish({...base,minutes:60});
  const f = publish({...base,id:other.id});
  assert.equal(requests.length,5,'different caps, durations and cards are independent');
  await pub.handle('lookup', {id:card.id},store);
  assert.deepEqual(controls[0],['GET','/v1/publish/'+card.id]);
  await pub.handle('close',{id:card.id},store);
  const g = publish(base);
  assert.equal(requests.length,6,'a request after closing must not join an earlier publication');
  await pub.handle('stop',{login:'test'});
  await pub.handle('resume',{login:'test'});
  const h = publish(base);
  assert.equal(requests.length,7,'explicit controls supersede any pending sharing');
  assert.deepEqual(controls.slice(1),[
    ['POST','/v1/publish/'+card.id+'/close'],['POST','/v1/manage/stop'],['POST','/v1/manage/resume'],
  ]);
  const portraitCard = { ...card, portrait: { signature:'Fixture' } };
  const art = { print:webpFrame(720,1040), depth:webpFrame(144,208) };
  const materials = Object.fromEntries(editions(portraitCard).map(spec=>[spec.seriesId, art]));
  const changed = structuredClone(materials);
  changed[Object.keys(changed)[0]].print=webpFrame(950,1330);
  const i = pub.handle('publish',{...base,materials},{get:()=>portraitCard});
  const j = pub.handle('publish',{...base,materials:changed},{get:()=>portraitCard});
  assert.equal(requests.length,9,'different baked images must be independent requests');
  for (const p of requests.slice(1)) p.resolve(ok());
  await Promise.all([c,d,e,f,g,h,i,j]);
  assert.equal(requests.length,9,'late results never send another publication');
});

test('pending publication sharing is not carried across a host account rebind', async () => {
  let ms=0, account=0;
  const sent=[];
  const pub=createPublisher({endpoint,clientId:'test',now:()=>ms,request:async (url,init)=>{
    if (url.startsWith(endpoint + '/')) {
      const body=init.body;
      return new Promise(resolve=>sent.push({body,resolve}));
    }
    const token={device:{device_code:'fixture-code',user_code:'CODE',expires_in:300},
      token:{access_token:'fixture-session-' + account},validate:{...user,user_id:String(account+1),login:'fixture-'+account},
      revoke:{}}[url.split('/').pop()];
    return Response.json(token);
  }});
  async function bind() {
    await pub.handle('bind');
    ms+=6000;
    assert.equal((await pub.handle('bind')).bound,true);
  }
  const card=makeCard();
  const input={id:card.id,minutes:5};
  const store={get:()=>card};
  await bind();
  const a=pub.handle('publish',input,store);
  await pub.handle('unbind');
  account++;
  await bind();
  const b=pub.handle('publish',input,store);
  assert.equal(sent.length,2);
  const old=assert.rejects(a,{status:409});
  sent[0].resolve(Response.json({state:'active',id:'a'.repeat(40),expires:1000000}));
  sent[1].resolve(Response.json({state:'active',id:'b'.repeat(40),expires:1000000}));
  await old;
  assert.ok((await b).url.endsWith('b'.repeat(40)));
  assert.equal(pub.status().login,'fixture-1');
  assert.equal(sent.length,2);
});

test('a shared upload obeys real Worker stop and resume while its already reserved print is pending', {skip:!sqlite}, async t=>{
  const env=environment(t);
  const {createWorker}=await import('../cloudflare/cards-worker/src/index.mjs');
  const worker=createWorker(()=> 'twitch:21',()=>{},()=>{});
  let started, release;
  const entered=new Promise(resolve=>{started=resolve});
  const until=new Promise(resolve=>{release=resolve});
  t.after(release);
  const prints=new Map();
  env.ART={
    head:async key=>prints.has(key),
    put:async(key,bytes)=>{started();await until;prints.set(key,bytes)},
  };
  const card=makeCard();
  card.portrait={signature:'Fixture'};
  const material={print:webpFrame(720,1040),depth:webpFrame(144,208)};
  const input={id:card.id,minutes:5,materials:Object.fromEntries(editions(card).map(s=>[s.seriesId, material]))};
  let uploads=0;
  const pub=await session(req=>{
    if(req.url.endsWith('/v1/publish/'+card.id)&&req.method==='POST') uploads++;
    return worker.fetch(req,env);
  });
  const manage=action=>pub.handle(action,{login:'test'});
  const publish=()=>pub.handle('publish',input,{get:()=>card});
  const pending=Promise.allSettled([publish(),publish()]);
  await Promise.race([entered,new Promise((_,reject)=>{
    const timer=setTimeout(()=>reject(Error('fixture upload not reached')),2000);
    timer.unref();
  })]);
  assert.equal((await manage('history')).published,1);
  assert.equal((await manage('stop')).paused,true);
  assert.equal((await manage('resume')).paused,false);
  release();
  const rejected=await pending;
  assert.deepEqual(rejected.map(r=>[r.status,r.reason?.status]),[['rejected',409],['rejected',409]]);
  assert.equal(uploads,1);
  assert.equal((await manage('history')).history.length,0);
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal((await publish()).state,'active','only explicit new publication after resume can succeed');
  assert.equal(uploads,2);
  const history=await manage('history');
  assert.equal(history.published,2,'original failed reserved upload still counts by existing policy');
  assert.equal(history.history.length,1);
});

const runtime = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'card-drops-test-'));

for (const k of ['DATA','AI_DATA','DOWNLOADS','LOGS']) process.env['ELITESAND_'+k+'_DIR'] = path.join(runtime,k.toLowerCase());

test.after(()=>fs.rmSync(runtime,{recursive:true,force:true}));

test('a report whose body finishes after an account switch cannot reach the new control room or OBS', {skip:!sqlite,timeout:15000}, async t=>{
  const express=require('express'), {once}=require('node:events'), http=require('node:http');
  const {Server}=require('socket.io');
  const {io:client}=require(path.join(path.dirname(require.resolve('socket.io')),'../client-dist/socket.io.js'));
  const {ROOM,EVENT}=require('../server/services/practice-overlay');
  const showsService=require('../server/services/practice-card-shows');
  let shows;
  // Route-local synthetic show manager, no application journal or real OBS.
  // Other publication tests may already have loaded this module; isolate its
  // captured dependency for this test and restore the earlier module afterwards.
  const routePath=require.resolve('../server/routes/practice-cards');
  const previousRoute=require.cache[routePath];
  delete require.cache[routePath];
  t.after(()=>{
    if(previousRoute)require.cache[routePath]=previousRoute;
    else delete require.cache[routePath];
  });
  t.mock.method(showsService,'getCardShows',()=>shows);
  const {mountPracticeCardRoutes,attachShows,registerPracticeCards}=require(routePath);
  const {createWorker}=await import('../cloudflare/cards-worker/src/index.mjs');
  const env=environment(t);
  const a={...user,user_id:'21',login:'fixture-a'},b={...user,user_id:'22',login:'fixture-b'};
  const worker=createWorker(req=>req.headers.get('Authorization')==='Bearer fixture-a'?'twitch:21':'twitch:22',()=>{},()=>{});
  const now=Date.now();
  let clock=now,identity=a,delay,afterHandle,holdUnauthorized,malformed=false,httpError=0;
  const publisher=createPublisher({endpoint,clientId:'test',now:()=>clock,request:async(url,init)=>{
    if(!url.startsWith(endpoint+'/')){
      const data={device:{device_code:'fixture-device',user_code:'FIXTURE',expires_in:300},
        token:{access_token:identity.login},validate:identity,revoke:{}}[url.split('/').pop()];
      assert.ok(data);return Response.json(data);
    }
    const response=await worker.fetch(new Request(url,init),env);
    if(url.endsWith('/v1/manage/report')){
      if(holdUnauthorized){
        const d=holdUnauthorized;holdUnauthorized=null;
        await new Promise(resolve=>d.started(resolve));
        return new Response(null,{status:401});
      }
      if(httpError){const status=httpError;httpError=0;return new Response(null,{status})}
      if(malformed){malformed=false;return new Response('{',{status:200})}
    }
    if(!delay||!url.endsWith(delay.path||'/v1/manage/report'))return response;
    const d=delay;delay=null;
    const bytes=new Uint8Array(await response.arrayBuffer());
    let controller;
    const body=new Response(new ReadableStream({start(c){controller=c}}),{status:response.status,headers:response.headers});
    const json=body.json.bind(body);
    body.json=()=>{
      d.started(()=>{controller.enqueue(bytes);controller.close()});
      return json();
    };
    return body;
  }});
  const handle=publisher.handle;
  t.mock.method(publisher,'handle',async(action,input,store)=>{
    const data=await handle(action,input,store);
    if(action==='report'&&afterHandle){
      const d=afterHandle;afterHandle=null;
      await new Promise(resolve=>d.started(resolve));
    }
    return data;
  });
  const cards=[makeCard(),makeCard()];
  cards[0].spec.song='First synthetic channel';cards[1].spec.song='Second synthetic channel';
  let expireBeforeCache=false;
  const countLocal=()=>{if(expireBeforeCache){expireBeforeCache=false;clock+=300001}return 0};
  const store={get:id=>cards.find(c=>c.id===id),summary:()=>({settings:{}}),
    state:()=>{countLocal();return {records:[]}},countPerformances:countLocal};
  const app=express();app.use(express.json());mountPracticeCardRoutes(app,()=>store,publisher);
  const server=http.createServer(app),io=new Server(server,{serveClient:false}),clients=[];
  shows=attachShows(io,{playState:{}},publisher,()=>store,deps=>showsService.createCardShows({
    ...deps,now:()=>clock,schedule:()=>null,cancel(){},
  }));
  let cached=0;
  const cache=shows.cacheReport;
  shows.cacheReport=(...args)=>{cached++;return cache(...args)};
  t.after(async()=>{clients.forEach(c=>c.disconnect());await new Promise(resolve=>io.close(resolve));await shows.dispose()});
  io.on('connection',socket=>{
    if(socket.handshake.auth.source){socket.join(ROOM);shows.connect(socket);socket.on('disconnect',()=>shows.disconnect(socket))}
    else {socket.clientType='controller';registerPracticeCards(io,socket,()=>store,shows)}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const local='http://127.0.0.1:'+server.address().port;
  for(const source of [false,true]){
    const c=client(local,{autoConnect:false,transports:['websocket'],forceNew:true,reconnection:false,auth:{source}});
    clients.push(c);const connected=once(c,'connect');c.connect();await connected;
  }
  const [panel,source]=clients, reports=[];
  source.on(EVENT,event=>{if(event.type==='card-report')reports.push(event.report)});
  const post=async(action,body={})=>{
    const res=await fetch(local+'/api/practice-cards/drop/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    return {status:res.status,data:await res.json()};
  };
  const bind=async next=>{
    identity=next;
    assert.equal((await post('bind')).data.code,'FIXTURE');
    clock+=6000;
    assert.equal((await post('bind',{poll:true})).data.login,next.login);
  };
  const switchTo=async next=>{assert.equal((await post('unbind')).data.bound,false);await bind(next)};
  const publish=async(card,guests)=>{
    const {status,data}=await post('publish',{id:card.id,minutes:5});
    assert.equal(status,200);
    const route='/v1/drops/'+new URL(data.url).searchParams.get('drop')+'/claim';
    for(const guest of guests){
      const res=await worker.fetch(new Request(endpoint+route,{method:'POST',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({guest})}),env);
      assert.equal(res.status,200);
    }
  };
  const range={from:now-60000,to:now+60000};
  const read=who=>post('report',{...range,login:who.login});
  const project=id=>panel.timeout(2500).emitWithAck('practice-card:project-report',{id});
  async function projectAndRead(id){
    const event=once(source,EVENT);
    assert.equal((await project(id)).ok,true);
    const [message]=await event;assert.equal(message.type,'card-report');
    return message.report;
  }
  const normal=async(who,song,count)=>{
    const res=await read(who);assert.equal(res.status,200);
    assert.equal(res.data.claimed,count);assert.equal(res.data.songs[0].song,song);
    assert.equal((await projectAndRead(res.data.reportId)).songs[0].song,song);
    return res.data.reportId;
  };
  await bind(a);await publish(cards[0],['1'.repeat(32)]);
  const old=await normal(a,cards[0].spec.song,1);
  await switchTo(b);await publish(cards[1],['2'.repeat(32),'3'.repeat(32)]);
  await normal(b,cards[1].spec.song,2);
  assert.equal((await project(old)).ok,false);
  await switchTo(a);
  for(const [next,stage] of [[b,'body'],[b,'body'],[b,'afterHandle'],[a,'afterHandle'],[null,'body']]) {
    const before=cached,forwarded=reports.length,previous=identity;
    const started=new Promise(resolve=>{
      if(stage==='body')delay={started:resolve};
      else afterHandle={started:resolve};
    });
    const pending=read(identity);
    const release=await started;
    try {
      if(next)await switchTo(next);else assert.equal((await post('unbind')).data.bound,false);
    } finally {release()}
    const res=await pending;
    if(res.status===200 && previous===a && next===b && before===2){
      // Baseline: the regular old report was mistakenly labelled with B's
      // current identity and was accepted by the real socket projection route.
      assert.equal(res.data.songs[0].song,cards[0].spec.song);
      assert.equal((await projectAndRead(res.data.reportId)).songs[0].song,cards[0].spec.song);
      t.diagnostic('Baseline projected the first synthetic channel report after binding the second channel.');
    }
    assert.equal(res.status,409,'a completed old-session report must be rejected');
    assert.equal(res.data.reportId,undefined);
    assert.equal(cached,before);
    assert.equal(reports.length,forwarded);
  }
  await bind(b);await normal(b,cards[1].spec.song,2);
  // A management request (with no report-cache guard) must independently
  // reject a completed body from a retired binding.
  for(const next of [b,a]){
    const started=new Promise(resolve=>{delay={started:resolve,path:'/v1/manage/history'}});
    const history=post('history',{login:b.login});
    const release=await started;
    try {await switchTo(next)} finally {release()}
    assert.equal((await history).status,409);
  }
  const healthy=await post('history',{login:a.login});
  assert.equal(healthy.status,200);
  assert.equal(healthy.data.history.length,1);
  assert.equal(healthy.data.history[0].song,cards[0].spec.song);
  const before=cached;
  const unauthorized=new Promise(resolve=>{holdUnauthorized={started:resolve}});
  const stale=read(a);
  const release=await unauthorized;
  try {await switchTo(b)} finally {release()}
  assert.equal((await stale).status,409);
  assert.equal((await post('status')).data.login,b.login);
  malformed=true;assert.equal((await read(b)).status,502);
  httpError=503;assert.equal((await read(b)).status,502);
  httpError=401;assert.equal((await read(b)).status,401);
  assert.equal((await post('status')).data.bound,false);
  assert.equal(cached,before);
  await bind(b);
  await normal(b,cards[1].spec.song,2);
  const beforeExpiry=cached;
  expireBeforeCache=true;
  const expired=await read(b);
  assert.equal(expired.status,409);
  assert.equal(expired.data.reportId,undefined);
  assert.equal(cached,beforeExpiry);
  assert.equal((await post('status')).data.bound,false);
  await bind(b);
  await normal(b,cards[1].spec.song,2);
});
