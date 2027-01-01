'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sqlite = process.getBuiltinModule?.('node:sqlite');

async function setup(t) {
  const { createWorker } = await import('../cloudflare/cards-worker/src/index.mjs');
  const { signingKey, sign, eventId, check } = await import('../cloudflare/cards-worker/src/guard.mjs');
  const sql = new sqlite.DatabaseSync(':memory:');
  t.after(() => sql.close());
  const schema = fs.readFileSync(path.join(__dirname, '../cloudflare/cards-worker/schema.sql'), 'utf8');
  sql.exec(schema);
  sql.exec(schema); // existing deployments can apply the same schema safely
  const env = { CARD_SIGNING_KEY: 'unit-test-only-'.repeat(4), DB: { prepare(query) {
    const stmt = sql.prepare(query);
    return { bind(...args) { return { first: () => stmt.get(...args), run: () => stmt.run(...args) }; } };
  } } };
  const worker = createWorker(req => {
    const auth = req.headers.get('Authorization');
    check(auth, 401);
    return auth.slice(7);
  }, () => {}, () => {});
  const key = await signingKey(env);
  const owner = 'twitch:42';
  const drop = await eventId(key, owner, 'song1');
  const post = (url, body, token) => worker.fetch(new Request('https://cards.example/v1/' + url, {
    method:'POST', headers:{ 'Content-Type':'application/json', 'CF-Connecting-IP':'192.0.2.1',
      ...(token ? { Authorization:'Bearer ' + token } : {}) }, body:JSON.stringify(body),
  }), env);
  const spec = { source:'audience', sample:false, song:'演唱', score:96 };
  sql.prepare('INSERT INTO drops(id,issuer,payload,created,expires) VALUES(?,?,?,?,?)')
    .run(drop, owner, JSON.stringify([{spec}]), Date.now(), Date.now()+60000);
  const receipt = await (await post('drops/'+drop+'/claim', {guest:'1'.repeat(32)})).json();
  const signed = async payload => ({ payload, signature: await sign(key,'card/' + JSON.stringify(payload)) });
  const code = (body=receipt) => post('show/code', body);
  const redeem = (value, token=owner) => post('show/redeem', {code:value}, token);
  return { post, sql, owner, receipt, code, redeem, signed, cleanup: () => worker.scheduled(null,env) };
}

test('show command hints follow the authenticated issuer, including existing receipts and unspent codes', { skip: !sqlite }, async t => {
  const {post,sql,owner,code,cleanup} = await setup(t);
  const update = (command,token=owner) => post('manage/show-command',{command,issuer:owner},token);
  const issue = async () => (await code()).json();
  assert.equal((await update('!carta',null)).status,401);
  assert.equal((await update('!carta','channel:42')).status,401);
  for (const bad of ['bad','!','!a b','!a!b','!<script>','!'+'a'.repeat(20),42])
    assert.equal((await update(bad)).status,400);
  assert.equal((await update('!otro','twitch:55')).status,200);
  const original = await issue();
  assert.equal(original.command,undefined);
  assert.equal((await update('!carta')).status,200);
  assert.deepEqual(await issue(),{...original,command:'!carta'});
  assert.equal((await update('!Álbum_2')).status,200);
  assert.deepEqual(await issue(),{...original,command:'!Álbum_2'});
  assert.equal((await update('!秀卡')).status,200);
  assert.deepEqual(await issue(),original);
  await update('!nuevo');
  sql.exec('UPDATE show_commands SET expires=1');
  assert.deepEqual(await issue(),original);
  await cleanup();
  assert.equal(sql.prepare('SELECT count(*) n FROM show_commands').get().n,0);
  sql.exec('DROP TABLE show_commands');
  assert.deepEqual(await issue(),original);
  await cleanup();
});

test('old signed audience receipt can show after cleanup, only once and only on original channel', { skip: !sqlite }, async t => {
  const { sql, owner, receipt, code, redeem, cleanup } = await setup(t);
  sql.exec('UPDATE drops SET closed=1,expires=1');
  await cleanup();
  assert.equal(sql.prepare('SELECT payload FROM drops').get().payload, '[]');
  const before = Date.now();
  const results = await Promise.all([code(),code(),code()]);
  const [a,b,c] = await Promise.all(results.map(r => r.json()));
  assert.match(a.code,/^[A-HJ-NP-Z2-9]{8}$/);
  assert.ok(a.expires >= before + 180000 && a.expires <= Date.now() + 180000);
  assert.deepEqual(a,b);
  assert.deepEqual(b,c);
  assert.equal(sql.prepare('SELECT count(*) n FROM show_codes').get().n,1);
  assert.equal((await redeem(a.code,null)).status,401);
  assert.equal((await redeem(a.code,'twitch:77')).status,404);
  assert.equal((await redeem('bad')).status,400);
  const race = await Promise.all([redeem(a.code),redeem(a.code)]);
  assert.deepEqual(race.map(r=>r.status).sort(), [200,404]);
  assert.deepEqual(await race.find(r=>r.ok).json(),{ ...receipt.payload, art:null, issuer:owner });
  assert.equal((await redeem(a.code)).status,404);
  assert.equal((await code()).status,429);
});

test('show rejects forged or sample receipts and does not send artwork or signature', { skip: !sqlite }, async t => {
  const { receipt, code, redeem, signed } = await setup(t);
  const { payload } = receipt;
  assert.equal((await code({ ...receipt, payload:{...payload, art:'fake'} })).status,403);
  assert.equal((await code(await signed({...payload,demo:true}))).status,403);
  assert.equal((await code(await signed({...payload,spec:{...payload.spec,sample:true}}))).status,403);
  assert.equal((await code(await signed({...payload,spec:{...payload.spec,source:'preview'}}))).status,403);
  const card = { ...payload, art:'a'.repeat(64) };
  const request = await code({ ...await signed(card), materials:{print:'private'} });
  const result = await redeem((await request.json()).code);
  assert.deepEqual(await result.json(),{...card,issuer:'twitch:42'});
});

test('show codes expire before scheduled cleanup, card, network and global budgets roll back atomically', { skip: !sqlite }, async t => {
  const { sql, code, redeem, cleanup } = await setup(t);
  const issued = await (await code()).json();
  sql.exec('UPDATE show_codes SET expires=1');
  assert.equal((await redeem(issued.code)).status,404);
  await cleanup();
  assert.equal(sql.prepare('SELECT count(*) n FROM show_codes').get().n,0);
  for (const scope of ['show/card/%','show/network/%','show/day/%']) {
    sql.prepare("UPDATE counters SET n=ceiling WHERE scope LIKE ?").run(scope);
    assert.equal((await code()).status,429);
    assert.equal(sql.prepare('SELECT count(*) n FROM show_codes').get().n,0);
    sql.prepare("UPDATE counters SET n=1 WHERE scope LIKE ?").run(scope);
    assert.equal(sql.prepare("SELECT sum(n) n FROM counters WHERE scope LIKE 'show/%'").get().n,3);
  }
  assert.equal((await code()).status,200);
});

test('show results are channel scoped and a grade refusal leaves the proof valid', {skip:!sqlite}, async t => {
  const {post,sql,owner,receipt,code}=await setup(t);
  const ticket=(await (await code()).json()).code;
  const state=async()=> (await post('show/status',receipt)).json();
  const feedback=(s,user=owner)=>post('show/result',{code:ticket,state:s,position:2},user);
  assert.equal((await post('show/redeem',{code:ticket,minGrade:'LR'},owner)).status,422);
  assert.equal((await feedback('card','twitch:45')).status,200);
  assert.equal((await state()).state,'pending');
  assert.equal((await feedback('card')).status,200);
  assert.equal((await state()).state,'card');
  assert.equal((await post('show/redeem',{code:ticket},owner)).status,200);
  await feedback('queued');
  assert.equal((await state()).position,2);
  // A long song outlasts the three-minute code. Playback can still finish,
  // while the expired proof stays unusable for redemption.
  sql.prepare('UPDATE show_codes SET expires=?').run(Date.now()-60000);
  assert.equal((await post('show/redeem',{code:ticket},owner)).status,404);
  await feedback('shown');
  await feedback('queued');
  assert.equal((await state()).state,'shown');
  assert.equal((await post('show/status',{...receipt,signature:'b'.repeat(64)})).status,403);
  sql.exec('UPDATE show_codes SET expires=1');
  assert.equal((await post('show/status',receipt)).status,410);
});
