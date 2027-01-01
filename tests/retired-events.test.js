'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createRetiredEventCleanup } = require('../server/services/retired-event-cleanup');

function fixture(t, saved = true) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-retired-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  if (saved) {
    fs.writeFileSync(path.join(directory, 'halloween-cauldron.json'), JSON.stringify({ schemaVersion:1, rewardIds:{ candy:'reward-001' }, votes:{ candy:123 } }));
    fs.writeFileSync(path.join(directory, 'moon-event.json'), '{archive data is deliberately not read}');
  }
  return directory;
}

test('retired production socket wiring loads no archived campaign modules even with an old clock', () => {
  const stdout = execFileSync(process.execPath, ['-e', `
    Date.now=()=>Date.parse('2026-09-01');
    require('./server/routes/socket-handler');
    const s=require('./server/services/retired-seasonal-events');
    const handlers={};s.registerHalloweenEventHandlers({}, {clientType:'controller',on:(name,fn)=>handlers[name]=fn});
    let reply;handlers['halloween:donate']({name:'x',amount:1},r=>reply=r);
    console.log('RESULT:'+JSON.stringify({active:s.halloweenEvent.isActive(),reply,
      loaded:Object.keys(require.cache).filter(p=>/[/\\\\](?:seasonal-event|moon-event|halloween-event|halloween-interactions|halloween-cauldron)\\.js$/.test(p))}));
  `], { cwd:path.join(__dirname,'..'), encoding:'utf8' });
  const r=JSON.parse(stdout.split('RESULT:')[1].split('\n')[0]);
  assert.equal(r.active,false);assert.deepEqual(r.reply,{ok:false,inactive:true});assert.deepEqual(r.loaded,[]);
});

test('cleanup only pauses saved rewards and refunds paginated outstanding redemptions without writing archives', async t => {
  const directory=fixture(t), file=path.join(directory,'halloween-cauldron.json'), before=fs.readFileSync(file);
  const calls=[], refunds=[]; let page=0;
  const twitch={auth:{userId:'channel'},requireRedemptionAuthorization:async()=>{},
    helix:async(url,options)=>{calls.push({url,options});if(options) return {ok:true};
      return {ok:true,json:async()=>++page===1?{data:[{id:'pending-001'}],pagination:{cursor:'page-two'}}:{data:[{id:'pending-002'}],pagination:{}}};},
    updateRewardRedemptionStatus:async(r,status)=>{assert.equal(page,2,'collect all pages before changing filtered results');refunds.push({...r,status});return {confirmed:true};}};
  const cleanup=createRetiredEventCleanup({twitch,directory});t.after(()=>cleanup.stop());
  await Promise.all([cleanup.run(),cleanup.run()]);
  assert.equal(calls.length,3);assert.deepEqual(calls[0].options,{method:'PATCH',body:{is_paused:true}});
  assert.ok(calls[2].url.includes('after=page-two'));
  assert.deepEqual(refunds.map(r=>r.id),['pending-001','pending-002']);assert.ok(refunds.every(r=>r.rewardId==='reward-001'&&r.status==='CANCELED'));
  assert.deepEqual(fs.readFileSync(file),before);assert.deepEqual(fs.readdirSync(directory).sort(),['halloween-cauldron.json','moon-event.json']);
  assert.equal(await cleanup.handleRedemption({reward:{id:'unrelated-001'},id:'pending-003'}),false);
});

test('failed or unconfirmed cleanup retries and stop cancels its timer', async t => {
  const directory=fixture(t), callbacks=new Map();let next=0, attempt=0;
  const timers={setTimeout:fn=>{callbacks.set(++next,fn);return next;},clearTimeout:id=>callbacks.delete(id)};
  const twitch={auth:{userId:'channel'},requireRedemptionAuthorization:async()=>{},
    helix:async(_url,options)=>options?{ok:true}:{ok:true,json:async()=>({data:[{id:'pending-001'}]})},
    updateRewardRedemptionStatus:async()=>({confirmed:++attempt>1})};
  const cleanup=createRetiredEventCleanup({twitch,directory,timers});
  await cleanup.run();assert.equal(callbacks.size,1);await cleanup.run();assert.equal(callbacks.size,0);assert.equal(attempt,2);
  assert.equal(await cleanup.handleRedemption({reward:{id:'reward-001'},id:'pending-002',status:'FULFILLED'}),true);
  cleanup.stop();await cleanup.run();assert.equal(attempt,2);assert.equal(callbacks.size,0);
});

test('an unused campaign causes no Twitch requests or timers', async t => {
  const directory=fixture(t,false);
  const cleanup=createRetiredEventCleanup({directory,twitch:{requireRedemptionAuthorization:()=>{throw Error('unexpected network');}},
    timers:{setTimeout:()=>{throw Error('unexpected timer');},clearTimeout(){}}});
  cleanup.start();await cleanup.run();assert.equal(cleanup.hasRewards(),false);cleanup.stop();
});

function authCleanup(t, fetchRefresh) {
  const directory = fixture(t), timers = new Set(), refunds = [];
  const sharedId = require.resolve('../server/services/twitch-service/shared');
  const authId = require.resolve('../server/services/twitch-service/authorization');
  const savedShared = require.cache[sharedId], savedMethods = require.cache[authId];
  const scope = 'channel:manage:redemptions';
  const valid = () => ({ accessToken: 'fixture', refreshToken: 'fixture', userId: 'channel',
    scopes: [scope], expiresAt: Date.now() + 3600000 });
  let methods, refreshes = 0;
  // Exercise the real refresh/ensure/require methods, replacing only their I/O.
  try {
    require.cache[sharedId] = { id: sharedId, loaded: true, exports: {
      OAUTH_TOKEN: 'token', OAUTH_VALIDATE: 'validate', REDEMPTION_SCOPE: scope, log: { warn() {}, info() {} },
      fetchOAuth: async url => {
        if (url === 'validate') return { ok:true, json:async()=>({ user_id:'channel', scopes:[scope] }) };
        assert.equal(url, 'token');
        const [status, body] = await fetchRefresh(++refreshes);
        return { ok:status >= 200 && status < 300, status, json:async()=>body };
      },
    } };
    delete require.cache[authId];
    methods = require(authId);
  } finally {
    if (savedMethods) require.cache[authId] = savedMethods; else delete require.cache[authId];
    if (savedShared) require.cache[sharedId] = savedShared; else delete require.cache[sharedId];
  }
  const twitch = Object.assign(Object.create(methods), {
    config:{twitchClientId:'fixture'}, auth:{ ...valid(), expiresAt:1 }, authStore:{ save(){} },
    disconnectEventSub(){this.connectionState='authorization_required';},
    helix:async(_url,options)=>options ? {ok:true} : {ok:true,json:async()=>({data:[{id:'pending-001'}]})},
    updateRewardRedemptionStatus:async(r,status)=>{ refunds.push([r.id,status]); return {confirmed:true}; },
  });
  const cleanup = createRetiredEventCleanup({ twitch, directory, timers:{
    setTimeout(fn, ms) { assert.ok([20000,40000,80000,160000,300000].includes(ms)); const timer={fn,ms}; timers.add(timer); return timer; },
    clearTimeout(timer) { timers.delete(timer); },
  } });
  t.after(()=>cleanup.stop());
  async function tick(n=1) {
    for (let i=0; i<n && timers.size; i++) {
      const [timer]=timers; timers.delete(timer); timer.fn();
      await new Promise(resolve=>setImmediate(resolve));
    }
  }
  return { twitch, cleanup, timers, refunds, valid, tick, refreshes:()=>refreshes };
}

test('expired campaign cleanup waits for a new login after a definitive refresh rejection', async t => {
  for (const status of [400,401]) {
    const f=authCleanup(t, async()=>[status,{message:'Invalid refresh token'}]);
    f.cleanup.start(); await f.tick(48);
    assert.equal(f.refreshes(),1); assert.equal(f.timers.size,0); assert.deepEqual(f.refunds,[]);
    // Saving admin settings also notifies status without changing the login.
    for (let i=0; i<8; i++) await f.cleanup.onTwitchStatus({authorized:true,connected:true});
    await f.cleanup.onTwitchStatus({authorized:true,connected:false});
    assert.equal(f.refreshes(),1); assert.equal(f.timers.size,0);
    f.twitch.auth=f.valid(); f.twitch.authNeedsReauth=false; // The validated login replaces the rejected credentials.
    await f.cleanup.onTwitchStatus({authorized:true,connected:false});
    await f.cleanup.onTwitchStatus({authorized:true,connected:true});
    assert.deepEqual(f.refunds,[['pending-001','CANCELED']]);
  }
});

test('temporary refresh failures still retry and refund without a manual reconnect', async t => {
  const f=authCleanup(t, async i=>{
    if(i===1) throw new Error('synthetic network timeout');
    return [[429,{}],[503,{message:'Invalid refresh token'}],[401,{message:'unauthorized'}],
      [200,{access_token:'new',refresh_token:'new',expires_in:3600}]][i-2];
  });
  f.cleanup.start(); await f.tick(5);
  assert.equal(f.refreshes(),5); assert.equal(f.timers.size,0); assert.deepEqual(f.refunds,[['pending-001','CANCELED']]);
});

test('missing login or redemption scope does not poll before a connected login resumes cleanup', async t => {
  for (const state of ['signed out','missing scope','missing refresh token']) {
    const f=authCleanup(t,async()=>{throw Error('unexpected request');});
    f.twitch.auth=state==='signed out' ? null : state==='missing scope' ? {...f.valid(), scopes:[]} : {...f.valid(), expiresAt:1, refreshToken:null};
    await f.cleanup.run(); assert.equal(f.timers.size,0); assert.equal(f.refreshes(),0);
    f.twitch.auth=f.valid(); f.twitch.authNeedsReauth=false; await f.cleanup.run(); assert.deepEqual(f.refunds,[['pending-001','CANCELED']]);
  }
});

test('an old refresh rejection cannot strand cleanup for a login replaced during the request', async t => {
  let finish, began;
  const started=new Promise(resolve=>{began=resolve;});
  const f=authCleanup(t,()=>new Promise(resolve=>{finish=resolve;began();}));
  const old=f.cleanup.run(); await started;
  f.twitch.auth=f.valid(); const fresh=f.cleanup.run(); // status fired while old cleanup was in flight
  finish([400,{message:'Invalid refresh token'}]); await Promise.all([old,fresh]);
  assert.equal(f.timers.size,0); // New login queued one immediate pass.
  assert.equal(f.refreshes(),1); assert.deepEqual(f.refunds,[['pending-001','CANCELED']]);
});
test('a switched broadcaster owns the next scan, never the old pending redemption',async t=>{
  const f=authCleanup(t,()=>assert.fail('unexpected refresh'));
  f.twitch.auth=f.valid();
  let finish,begin;
  const started=new Promise(r=>{begin=r});
  f.twitch.helix=async(url,options)=>{
    if(options)return {ok:true};
    if(url.includes('broadcaster_id=channel')){
      begin();await new Promise(r=>{finish=r});
      return {ok:true,json:async()=>({data:[{id:'previous-001'}]})};
    }
    return {ok:true,json:async()=>({data:[{id:'current-001'}]})};
  };
  const first=f.cleanup.run();await started;
  f.twitch.auth={...f.valid(),userId:'second'};
  const current=f.cleanup.onTwitchStatus({authorized:true,connected:true});
  finish();await Promise.all([first,current]);
  assert.deepEqual(f.refunds,[['current-001','CANCELED']]);
  const settle=require('../server/services/twitch-service/settlement');
  const service={auth:f.valid(),async requireRedemptionAuthorization(){this.auth.userId='second'},
    helix:()=>assert.fail('must never send for a changed broadcaster')};
  await assert.rejects(settle.updateRewardRedemptionStatus.call(service,{id:'previous-001',rewardId:'reward-001'},'CANCELED','channel'),/切換/);
});

test('an event racing a scan shares the same cancellation and a different failed event is retried',async t=>{
  const f=authCleanup(t,()=>assert.fail('unexpected refresh'));
  f.twitch.auth=f.valid();
  const calls=[];
  let finish,begin;
  const started=new Promise(r=>{begin=r});
  f.twitch.updateRewardRedemptionStatus=async({id},status,owner)=>{
    assert.equal(owner,'channel'); calls.push(id);
    if(id==='pending-002')throw Error('timeout');
    begin();await new Promise(r=>{finish=r});
    return {confirmed:true};
  };
  const scan=f.cleanup.run();await started;
  const event=id=>f.cleanup.handleRedemption({id,reward:{id:'reward-001'},broadcaster_user_id:'channel'});
  const live=event('pending-001');await event('pending-002');
  finish();await Promise.all([scan,live]);
  assert.deepEqual(calls,['pending-001','pending-002']);
  assert.equal(f.timers.size,1);
  f.twitch.helix=async(url,options)=>options?{ok:true}:{ok:true,json:async()=>({data:[{id:'pending-002'}]})};
  f.twitch.updateRewardRedemptionStatus=async({id})=>{calls.push(id);return {confirmed:true}};
  await f.tick();
  assert.deepEqual(calls,['pending-001','pending-002','pending-002']);
  assert.equal(f.timers.size,0);
});
