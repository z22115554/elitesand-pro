'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'card-show-twitch-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const { TwitchService } = require('../server/services/twitch-service');
const { install, createShowReward } = require('../server/services/practice-card-twitch');

const config = { title: '直播秀卡', cost: 70 };
const chat = { chatter_user_id: '42', broadcaster_user_id: '21', chatter_user_name: '觀眾', message: { text: '！秀卡 abcd2345' } };
const point = { id: 'redemption', status: 'unfulfilled', user_id: '42', broadcaster_user_id: '21',
  reward: { id: 'dedicated', title: config.title }, user_input: 'ABCD2345', user_name: '觀眾' };

function fixture(t, dir, realShows) {
  const directory = dir || fs.mkdtempSync(path.join(root, 'reward-'));
  const calls = [], submissions = [], decisions = [];
  const settings = { enabled: true, trigger: 'both', rewardTitle: config.title, subOnly: false };
  const state = { settings, bound: true, paused: false };
  const shows = realShows || {
    settings: () => settings,
    matchesChannel: id => id === '21',
    snapshot: () => state,
    onChange(handler) { this.sync = handler; return () => {}; },
    async submit(input) { submissions.push(input); return { ok: true }; },
  };
  const twitch = Object.assign(Object.create(TwitchService.prototype), {
    auth: { userId: '21' }, seenRedemptions: new Map(), rewardSubscriptionReady: true,
    rewardSettings: { rewardId: 'song', title: '點歌', enabled: false },
    async requireRedemptionAuthorization() {},
    async helix(url, { method, body }) {
      calls.push({ url, method, body });
      return Response.json({ data: method === 'GET' ? [] : [{ id: 'dedicated' }] });
    },
    async updateRewardRedemptionStatus({ id }, status) {
      decisions.push([id, status]);
      return { confirmed: true, status };
    },
  });
  twitch.setChatInterceptor(event => event.message.text === '!treat');
  twitch.setRedemptionInterceptor(event => event.reward.id === 'retired');
  const bridge = install(twitch, { shows, directory });
  return { twitch, shows, bridge, settings, submissions, calls, decisions, state, directory };
}

test('chat uses Twitch identity and subscriber badges, ignores shared rooms and mirrored point requests', async t => {
  const { twitch, submissions, settings } = fixture(t);
  assert.equal(await twitch.chatInterceptor({ message: { text: '!treat' } }), true);
  assert.equal(await twitch.chatInterceptor({ message: { text: '!點歌' } }), false);
  for (const patch of [
    { source_broadcaster_user_id: '22' }, { broadcaster_user_id: '22' }, { channel_points_custom_reward_id: 'dedicated' },
    { message: { text: '!秀卡 ABCDO123' } }, { chatter_user_id: 'user' },
  ]) await twitch.handleChatMessage({ ...chat, ...patch });
  settings.subOnly = true;
  await twitch.handleChatMessage(chat);
  await twitch.handleChatMessage({ ...chat, badges: [{ set_id: 'founder' }] });
  assert.deepEqual(submissions, [{ source: 'chat', subscriber: true, channelId: '21', code: 'ABCD2345', userId: '42', displayName: '觀眾' }]);
});

test('a controller save takes effect in the running Twitch bridge only after persistence succeeds', async t => {
  const { EventEmitter } = require('node:events');
  const { createCardShows } = require('../server/services/practice-card-shows');
  const { registerPracticeCards } = require('../server/routes/practice-cards');
  const codes = [];
  let writable = false;
  const shows = createCardShows({
    initial: {enabled:true}, save:() => writable, owner:()=>'twitch:21', playing:()=>true, online:()=>true,
    schedule:()=>null, cancel(){}, stop(){},
    redeem(code) {
      codes.push(code);
      return {spec:{source:'audience',sample:false,mintId:'1'.repeat(32),grade:'SR',song:'Song'}};
    },
  });
  const f = fixture(t,null,shows);
  t.after(async () => { await f.bridge.shutdown(); await shows.dispose(); });
  const panel = Object.assign(new EventEmitter(),{clientType:'controller'});
  registerPracticeCards({},panel,()=>({}),shows);
  const save = () => new Promise(resolve=>panel.emit('practice-card:show-update',{chatCommand:'!carta'},resolve));
  const message = {...chat,message:{text:'!CARTA abcd2345'}};
  assert.equal((await save()).ok,false);
  assert.equal(await f.twitch.chatInterceptor(message),false);
  writable = true;
  assert.equal((await save()).data.settings.chatCommand,'!carta');
  await f.twitch.handleChatMessage(message);
  assert.deepEqual(codes,['ABCD2345']);
  assert.equal(shows.snapshot().queue[0].displayName,'觀眾');
});

test('a renamed chat command matches one token, keeps the legacy spelling, and never bypasses permissions', async t => {
  const f = fixture(t);
  t.after(() => f.bridge.shutdown());
  const send = (text, patch = {}) => f.twitch.chatInterceptor({ ...chat, message: { text }, ...patch });
  f.settings.chatCommand = '!Carta';
  for (const text of ['!cart ABCD2345','!Carta2 ABCD2345','!CartaABCD2345','!Carta: ABCD2345',
    '!秀卡片 ABCD2345','!challenge ABCD2345','ABCD2345','go !carta ABCD2345']) {
    assert.equal(await send(text), false, text);
  }
  for (const text of ['!carta','!carta ABCD2345 extra','!carta ABC DO123','!carta ABCD2340']) {
    assert.equal(await send(text), true);
  }
  for (const patch of [{channel_points_custom_reward_id:'dedicated'}, {channel_points_animation_id:'1'},
    {source_broadcaster_user_id:'77'}, {broadcaster_user_id:'22'}, {chatter_user_id:'bad'}]) {
    await send('!carta ABCD2345', patch);
  }
  f.settings.trigger = 'points';
  await send('!carta ABCD2345');
  f.settings.trigger = 'chat';
  f.settings.subOnly = true;
  await send('!carta ABCD2345');
  await send('!秀卡 ABCD2345');
  assert.equal(f.submissions.length, 0);
  await send('  ！ＣＡＲＴＡ　abcd2345 ', {badges:[{set_id:'subscriber'}]});
  await send('!秀卡 ABCD2346', {chatter_user_id:'21'});
  f.settings.chatCommand = '!Álbum-2';
  assert.equal(await send('!carta ABCD2347'), false);
  await send('!a\u0301lbum-2\tabcd2347', {badges:[{set_id:'founder'}]});
  assert.deepEqual(f.submissions.map(s => s.code), ['ABCD2345','ABCD2346','ABCD2347']);
});

test('points accept a bare code and both command spellings, but refund unrelated prefixes', async t => {
  const f = fixture(t);
  t.after(() => f.bridge.shutdown());
  f.settings.chatCommand = '!carta';
  assert.equal((await createShowReward(config)).ok, true);
  for (const [id,user_input] of [['a','ABCD2345'],['b','！Carta abcd2346'],['c','!秀卡 ABCD2347'],
    ['d','!cartas ABCD2348'],['e','!cartaABCD2349']]) {
    await f.twitch.handleRewardRedemption({...point,id,user_input});
  }
  assert.deepEqual(f.submissions.map(s => s.code), ['ABCD2345','ABCD2346','ABCD2347']);
  assert.deepEqual(f.decisions,[['d','CANCELED'],['e','CANCELED']]);
  for (const entry of f.submissions) await entry.settle(true);
});

test('one dedicated Twitch reward is created disabled and reused after restart, no other reward is touched', async t => {
  const f = fixture(t);
  assert.equal((await createShowReward({ title: '點歌', cost: 1 })).ok, false);
  assert.equal((await createShowReward(config)).ok, true);
  assert.equal(f.calls[0].method, 'POST');
  assert.equal(f.calls[0].body.is_enabled, false);
  assert.equal(f.calls[0].body.should_redemptions_skip_request_queue, false);
  assert.equal(f.calls[0].body.is_user_input_required, true);
  assert.equal(await f.twitch.redemptionInterceptor({ ...point, reward: { ...point.reward, id: 'manual' } }), false);
  assert.equal(await f.twitch.redemptionInterceptor({ ...point, reward: { ...point.reward, id: 'song' } }), false);
  assert.equal(await f.twitch.redemptionInterceptor({ ...point, reward: { id: 'retired' } }), true);
  await f.bridge.shutdown();
  assert.equal(f.calls.at(-1).body.is_paused, true);
  const again = fixture(t, f.directory);
  assert.equal((await createShowReward(config)).ok, true);
  assert.ok(again.calls.every(c => c.method !== 'POST'));
  again.twitch.auth.userId = '22';
  assert.equal((await createShowReward(config)).ok, false);
  assert.equal(await again.twitch.redemptionInterceptor(point), false);
});

test('concurrent redemptions settle once and only after the queue finishes', async t => {
  const f = fixture(t);
  await createShowReward(config);
  await Promise.all([point, point].map(p => f.twitch.handleRewardRedemption(p)));
  assert.equal(f.submissions.length, 1);
  assert.equal(f.submissions[0].source, 'points');
  assert.equal(f.decisions.length, 0);
  await Promise.all([f.submissions[0].settle(true), f.submissions[0].settle(false)]);
  await f.twitch.handleRewardRedemption({ ...point, id: 'deny', user_input: '!秀卡 abcd2345' });
  await f.submissions[1].settle(false);
  assert.deepEqual(f.decisions, [['redemption', 'FULFILLED'], ['deny', 'CANCELED']]);
});

for (const phase of ['before-add', 'lookup', 'queued', 'loading', 'visible', 'visible-interrupted', 'own-cancel']) {
  test('external Twitch card refund keeps the right show and settlement state: '+phase, async t => {
    const {createCardShows} = require('../server/services/practice-card-shows');
    let now=10000, singing=true, lookups=0, sequence=0;
    const gate=Promise.withResolvers(), entered=Promise.withResolvers(), renders=[], stops=[];
    const shows=createCardShows({ initial:{enabled:true,confirm:false,trigger:'both',rewardTitle:config.title},now:()=>now,
      schedule:()=>null,cancel(){}, owner:()=>'twitch:21',playing:()=>singing,online:()=>true,
      async redeem(code) {
        const mint=code==='ABCD2345'?'1':'2';lookups++;
        if (phase==='lookup' && mint==='1') {entered.resolve();await gate.promise;}
        return {spec:{source:'audience',sample:false,mintId:mint.repeat(32),grade:'UR',song:mint}};
      }, present:({session,card},ack)=>renders.push({session,mint:card.spec.mintId[0],ack}), stop:id=>stops.push(id)});
    const f=fixture(t,null,shows);
    f.twitch.pendingRequests=new Map();f.twitch.settlingRequests=new Set();f.twitch.seenNotifications=new Map();
    const send=(type,status,e={})=>f.twitch.handleWebSocketMessage(JSON.stringify({
      metadata:{message_type:'notification',message_id:String(++sequence)},
      payload:{subscription:{type:'channel.channel_points_custom_reward_redemption.'+type}, event:{...point,status,...e}}}));
    assert.equal((await f.bridge.create(config)).ok,true);
    if (phase==='before-add') await send('update','canceled');
    const admission=send('add','unfulfilled');
    if (phase==='lookup') {await entered.promise;await send('update','canceled');gate.resolve();}
    await admission;
    const advance=ms=>{now+=ms;shows.tick();};
    if (phase==='loading'||phase.startsWith('visible')) {
      singing=false;shows.tick();advance(2001);
      assert.equal(renders.length,1);if(phase.startsWith('visible'))renders[0].ack();
    }
    if (phase==='queued') {
      const other={id:'other',user_id:'43',user_input:'CDEF2345'};
      await send('add','unfulfilled',other);
      for (const extra of [{reward:{id:'song'}},{broadcaster_user_id:'99'},{id:'unknown'}]) await send('update','canceled',extra);
      await send('update','fulfilled');
      assert.deepEqual(shows.snapshot().queue.map(x=>x.song),['1','2']);
    }
    if (phase==='own-cancel') {
      const finish=f.twitch.updateRewardRedemptionStatus;
      f.twitch.updateRewardRedemptionStatus=async (info,status)=>{await send('update','canceled');return finish(info,status);};
      shows.action({action:'remove',id:shows.snapshot().queue[0].id});
      await Promise.resolve();await f.bridge.sync();
    }
    await send('update','canceled');await send('update','canceled');await f.bridge.sync();
    assert.deepEqual(shows.snapshot().queue.map(x=>x.song),phase==='queued'?['2']:[],phase);
    if (phase==='loading') {renders[0].ack();assert.deepEqual(stops,[renders[0].session]);}
    if (phase.startsWith('visible')) {assert.equal(stops.length,0);assert.ok(shows.snapshot().active);}
    if (phase==='visible-interrupted') {singing=true;shows.tick();assert.equal(shows.snapshot().queue.length,0);}
    singing=false;shows.tick();advance(2001);
    if(phase==='queued') renders.find(r=>r.mint==='2').ack();
    advance(8000);await Promise.resolve();await f.bridge.sync();
    if (phase==='visible-interrupted') assert.equal(renders.length,1,'a later song must not requeue the already refunded show');
    assert.equal(lookups,phase==='before-add'?0:phase==='queued'?2:1,phase);
    assert.equal(shows.countShows(0,now+1),['visible','queued'].includes(phase)?1:0,phase);
    assert.deepEqual(f.decisions,phase==='queued'?[['other','FULFILLED']]:phase==='own-cancel'?[['redemption','CANCELED']]:[],phase);
    const saved=JSON.parse(fs.readFileSync(path.join(f.directory,'practice-card-reward.json'),'utf8'));
    assert.deepEqual(saved.pending,{});await shows.dispose();await f.bridge.shutdown();
  });
}

test('rejected, invalid, paused, sub-only and failed point submissions get refunded, not queued twice', async t => {
  const f = fixture(t);
  await createShowReward(config);
  await f.twitch.handleRewardRedemption({ ...point, id: 'bad', user_input: 'abc' });
  f.settings.subOnly = true;
  await f.shows.sync();
  assert.equal(f.calls.findLast(c => c.method === 'PATCH').body.is_paused, true);
  await f.twitch.handleRewardRedemption({ ...point, id: 'sub' });
  f.settings.subOnly = false;
  f.state.paused = true;
  await f.twitch.handleRewardRedemption({ ...point, id: 'paused' });
  f.state.paused = false;
  assert.equal(f.submissions.length, 0);
  f.shows.submit = async () => ({ ok: false });
  await f.twitch.handleRewardRedemption({ ...point, id: 'full' });
  f.shows.submit = async () => { throw Error(); };
  await f.twitch.handleRewardRedemption({ ...point, id: 'error' });
  assert.deepEqual(f.decisions, ['bad', 'sub', 'paused', 'full', 'error'].map(id => [id, 'CANCELED']));
});

test('restart refunds interrupted queues and retries completed decisions without retaining codes', async t => {
  const f = fixture(t);
  await createShowReward(config);
  await f.twitch.handleRewardRedemption(point);
  await f.twitch.handleRewardRedemption({ ...point, id: 'complete' });
  f.twitch.updateRewardRedemptionStatus = async () => { throw Error(); };
  await f.submissions[1].settle(true);
  assert.ok(!fs.readFileSync(path.join(f.directory, 'practice-card-reward.json'), 'utf8').includes(point.user_input));
  await f.bridge.shutdown().catch(() => {});
  const again = fixture(t, f.directory);
  await again.bridge.sync();
  assert.deepEqual(again.decisions, [['redemption', 'CANCELED'], ['complete', 'FULFILLED']]);
  await again.twitch.handleRewardRedemption(point);
  assert.equal(again.submissions.length,0);
  assert.equal(again.decisions.length,2);
});

test('one unconfirmed refund survives restart without blocking other refunds or replaying a reward', async t => {
  const f = fixture(t);
  await createShowReward(config);
  for (const id of ['lost','next']) await f.twitch.handleRewardRedemption({...point,id});
  const b = fixture(t,f.directory);
  const settle = b.twitch.updateRewardRedemptionStatus;
  b.twitch.updateRewardRedemptionStatus = (item,status) => item.id === 'lost'
    ? {status:'UNKNOWN',confirmed:false} : settle(item,status);
  await b.bridge.sync();
  assert.deepEqual(b.decisions,[['next','CANCELED']]);
  const pending = () => JSON.parse(fs.readFileSync(path.join(f.directory,'practice-card-reward.json'),'utf8')).pending;
  assert.deepEqual(Object.keys(pending()),['lost']);
  await b.twitch.handleRewardRedemption({...point,id:'lost'});
  assert.equal(b.submissions.length,0);
  b.twitch.updateRewardRedemptionStatus=settle;
  await b.bridge.sync();
  assert.deepEqual(b.decisions,[['next','CANCELED'],['lost','CANCELED']]);
  assert.deepEqual(pending(),{});
  await b.bridge.shutdown();
});

test('missing management scope or a duplicate title cannot claim a manual Twitch reward', async t => {
  const f = fixture(t);
  f.shows.matchesChannel = () => false;
  assert.equal((await createShowReward(config)).ok, false);
  f.shows.matchesChannel = () => true;
  f.twitch.rewardSubscriptionReady = false;
  assert.equal((await createShowReward(config)).ok, false);
  assert.equal(f.calls.length, 0);
  f.twitch.rewardSubscriptionReady = true;
  f.twitch.helix = async () => Response.json({ message: 'private' }, { status: 400 });
  const response = await createShowReward(config);
  assert.equal(response.ok, false);
  assert.ok(!response.reason.includes('private'));
  assert.equal(await f.twitch.redemptionInterceptor(point), false);
});

test('reconnecting refunds missed events but preserves shows accepted before a disconnect', async t => {
  const f = fixture(t);
  await createShowReward(config);
  await f.twitch.handleRewardRedemption(point);
  f.twitch.rewardSubscriptionReady = false;
  await f.bridge.sync();
  f.twitch.helix = async (url, { method }) =>
    Response.json({ data: method === 'GET' ? [{ id: point.id }, { id: 'missed' }] : [] });
  f.twitch.rewardSubscriptionReady = true;
  await f.bridge.sync();
  assert.deepEqual(f.decisions, [['missed', 'CANCELED']]);
  await f.submissions[0].settle(true);
  assert.deepEqual(f.decisions[1], ['redemption', 'FULFILLED']);
});

const savedPending = f => JSON.parse(fs.readFileSync(path.join(f.directory, 'practice-card-reward.json'), 'utf8')).pending;

test('one failed refund does not lose the other redemptions missed while disconnected', async t => {
  const f = fixture(t);
  await createShowReward(config);
  f.twitch.rewardSubscriptionReady = false;
  await f.bridge.sync();
  const settle = f.twitch.updateRewardRedemptionStatus;
  f.twitch.updateRewardRedemptionStatus = async (item, status) => {
    if (item.id === 'a') throw Error('offline');
    return settle(item, status);
  };
  f.twitch.helix = async (url, { method }) =>
    Response.json({ data: method === 'GET' ? [{ id: 'a' }, { id: 'b' }, { id: 'c' }] : [] });
  f.twitch.rewardSubscriptionReady = true;
  await f.bridge.sync();
  assert.deepEqual(f.decisions, [['b', 'CANCELED'], ['c', 'CANCELED']]);
  assert.deepEqual(Object.keys(savedPending(f)), ['a'], 'the failed one stays on disk for the retry');
  f.twitch.updateRewardRedemptionStatus = settle;
  await f.bridge.sync();
  assert.deepEqual(f.decisions.at(-1), ['a', 'CANCELED']);
  assert.deepEqual(savedPending(f), {});
  await f.bridge.shutdown();
});

test('a failed or malformed lookup of missed redemptions is asked again until it succeeds, then left alone', async t => {
  const f = fixture(t);
  await createShowReward(config);
  f.twitch.rewardSubscriptionReady = false;
  await f.bridge.sync();
  const replies = [
    () => Promise.reject(Error('offline')), () => Response.json({}, { status: 503 }),
    () => new Response('<html>'), () => Response.json({}), () => Response.json({ data: [{ id: 'missed' }] }),
  ];
  let lookups = 0;
  f.twitch.helix = async (url, { method }) => method === 'GET' ? replies[lookups++]() : Response.json({ data: [] });
  f.twitch.rewardSubscriptionReady = true;
  for (let i = 1; i <= 4; i++) {
    await f.bridge.sync();
    assert.equal(lookups, i);
    assert.deepEqual(f.decisions, []);
  }
  await f.bridge.sync();
  assert.deepEqual(f.decisions, [['missed', 'CANCELED']]);
  await f.bridge.sync();
  assert.equal(lookups, 5, 'no polling once the list was read');
  await f.bridge.shutdown();
});

test('a disconnect shorter than a slow settlement still looks up missed redemptions', async t => {
  const f = fixture(t);
  await createShowReward(config);
  await f.twitch.handleRewardRedemption(point);
  const gate = Promise.withResolvers(), settle = f.twitch.updateRewardRedemptionStatus;
  f.twitch.updateRewardRedemptionStatus = async (item, status) => {
    if (item.id === point.id) await gate.promise;
    return settle(item, status);
  };
  const done = f.submissions[0].settle(true);
  f.twitch.helix = async (url, { method }) => Response.json({ data: method === 'GET' ? [{ id: 'missed' }] : [] });
  f.twitch.rewardSubscriptionReady = false;
  const dropped = f.bridge.sync();
  f.twitch.rewardSubscriptionReady = true;
  const back = f.bridge.sync();
  gate.resolve();
  await Promise.all([done, dropped, back]);
  assert.deepEqual(f.decisions, [['redemption', 'FULFILLED'], ['missed', 'CANCELED']]);
  await f.bridge.shutdown();
});

test('a reward deleted on Twitch can be rebuilt and reports the redemptions nobody can confirm', async t => {
  const f = fixture(t);
  await createShowReward(config);
  const settle = f.twitch.updateRewardRedemptionStatus;
  let mode = 'offline';
  f.twitch.updateRewardRedemptionStatus = async (item, status) => {
    if (mode === 'offline') throw Error('offline');
    return item.id === 'lost' ? { status: 'UNKNOWN', confirmed: false } : settle(item, status);
  };
  await f.twitch.handleRewardRedemption({ ...point, id: 'lost', user_input: 'bad' });
  await f.twitch.handleRewardRedemption({ ...point, id: 'known', user_input: 'bad' });
  let refused = true;
  f.twitch.helix = async (url, { method }) => {
    if (method === 'POST') return refused ? Response.json({}, { status: 400 }) : Response.json({ data: [{ id: 'rebuilt' }] });
    if (method === 'GET') return Response.json({ data: [] });
    return Response.json({ data: [{ id: 'rebuilt' }] }, { status: url.includes('id=dedicated') ? 404 : 200 });
  };
  assert.equal((await createShowReward(config)).ok, false, 'a network failure is not proof that a redemption is gone');
  assert.deepEqual(Object.keys(savedPending(f)), ['lost', 'known']);
  mode = 'online';
  assert.equal((await createShowReward(config)).ok, false);
  assert.deepEqual(Object.keys(savedPending(f)), ['lost'], 'keep the record until a new reward exists');
  refused = false;
  assert.deepEqual(await createShowReward(config), { ok: true, unconfirmed: 1 });
  assert.deepEqual(savedPending(f), {});
  assert.deepEqual(await createShowReward(config), { ok: true });
  await f.bridge.shutdown();
});
