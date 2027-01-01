'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-audience-'));
process.env.ELITESAND_DATA_DIR = path.join(root, 'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root, 'downloads');
process.env.ELITESAND_LOGS_DIR = path.join(root, 'logs');
test.after(() => require('../server/utils/safe-remove').safeRemove(root));

const shared = require('../server/services/twitch-service/shared');
const { REQUIRED_SCOPES, FOLLOW_SCOPE } = shared;
const deviceForms = [], originalOAuth = shared.fetchOAuth;
shared.fetchOAuth = async (url, {body}) => {
  deviceForms.push(Object.fromEntries(body));
  return { ok:true, json:async () => url === shared.OAUTH_DEVICE
    ? {device_code:'test-device',user_code:'test-user',verification_uri:'https://example.invalid',expires_in:600}
    : {access_token:'test-token'} };
};
const { TwitchService } = require('../server/services/twitch-service');
shared.fetchOAuth = originalOAuth;

const optional = ['bits:read','channel:read:hype_train','channel:read:goals','channel:read:polls','channel:read:predictions'];
const store = { load:() => [], save:() => true };
const timers = {setTimeout:() => 1, clearTimeout(){}};
const when = '2026-01-03T00:00:01.000Z';
const later = '2026-01-03T00:02:00.000Z';
const reply = data => ({ok:true,json:async () => ({data})});
const add = 'channel.channel_points_custom_reward_redemption.add';
const chat = 'channel.chat.message';
function fixture(t, {enabled, scopes, callback, fail, api, follow} = {}) {
  const events = [], subscriptions = [], requests = [], raids = [], support = [];
  const service = new TwitchService({
    config:{twitchClientId:'fixture'}, timers, pendingStore:store, sessionStore:store, historyStore:store, refundStore:store,
    authStore:{load:() => ({userId:'42',scopes:scopes || [...REQUIRED_SCOPES,...optional],accessToken:'private'}),
      clear:() => true, save:() => true},
    onAudienceEvent:callback === null ? null : callback || (event => events.push(event)),
    isAudienceEnabled:type => !enabled || enabled.has(type),
    isFollowEnabled:() => !!follow?.value,
    onStreamOnline(){}, onStreamOffline(){}, onRaid:e=>raids.push(e), onSupport:e=>support.push(e),
  });
  t.after(() => service.stop());
  service.setManagedRewardPaused = service.reconcileRewardRedemptions = service.refreshLiveState = async () => {};
  service.helix = async (url, { body } = {}) => {
    if (url === '/eventsub/subscriptions') {
      subscriptions.push(body);
      if (body.type === fail) return {ok:false,status:403,json:async () => ({message:'private error'})};
      return reply([]);
    }
    requests.push(url);
    return api ? api(url) : reply([]);
  };
  let n=0;
  const send = (kind, payload, id) => service.handleWebSocketMessage(JSON.stringify({
    metadata:{message_type:kind,message_id:id || 'm'+(++n), message_timestamp:when}, payload,
  }));
  const notify = (type, fields, id) => send('notification',{
    subscription:{type}, event:{broadcaster_user_id:'42', ...fields},
  },id);
  return {service, events, subscriptions, requests, support, raids, send, notify,
    welcome:() => send('session_welcome',{session:{id:'s'+(++n)}}),
    revoke:type => send('revocation',{subscription:{type,status:'authorization_revoked'}})};
}

test('device authorization only adds enabled capabilities, retaining one scope list for the whole device flow', async t=>{
  const enabled = new Set(), follow = {value:false};
  const {service,welcome,requests,subscriptions} = fixture(t,{scopes:REQUIRED_SCOPES,enabled,follow});
  await welcome();
  const count = subscriptions.length;
  enabled.add('bits').add('poll').add('firstChat').add('reward');
  follow.value=true;
  let refreshed=0;
  service.refreshToken=async()=>{refreshed++;};
  await service.syncAudienceSubscriptions();
  const status = service.status();
  assert.deepEqual(status.missingScopes,[]);
  assert.equal(status.audience.bits.state,'authorization_required');
  assert.equal(status.audience.hype.state,'off');
  assert.equal(status.audience.firstChat.ready,true);
  assert.equal(status.audience.reward.ready,true);
  assert.equal(status.subscriptionState,'ready');
  assert.equal(refreshed,0);
  assert.equal(subscriptions.length,count);
  assert.deepEqual(requests,[]);
  service.pollDeviceAuthorization=()=>{};
  service.saveValidatedToken=async()=>{};
  service.connectEventSub=()=>{};
  await service.beginAuthorization();
  const expected=[...REQUIRED_SCOPES,FOLLOW_SCOPE,'bits:read','channel:read:polls'].join(' ');
  assert.equal(deviceForms.at(-1).scopes,expected);
  enabled.clear();
  follow.value=false;
  await TwitchService.prototype.pollDeviceAuthorization.call(service);
  assert.equal(deviceForms.at(-1).scope,expected);
  const absent=fixture(t,{callback:null});
  await absent.welcome();
  assert.deepEqual(absent.service.audienceScopes(),[]);
  assert.deepEqual(absent.requests,[]);
  assert.ok(!absent.subscriptions.some(s=>s.type==='channel.bits.use'));
});

test('optional subscriptions are scoped to our channel, idempotent and reuse chat and the managed reward subscription',async t=>{
  const enabled = new Set(['chat','firstChat','reward']);
  const f=fixture(t,{enabled,scopes:[...REQUIRED_SCOPES,...optional,FOLLOW_SCOPE]});
  await f.welcome();
  assert.deepEqual(f.requests,[]);
  for(const feature of ['bits','hype','poll','prediction','twitchGoal'])enabled.add(feature);
  await Promise.all([f.service.syncAudienceSubscriptions(), f.service.syncAudienceSubscriptions()]);
  const topics=f.subscriptions.map(x=>x.type);
  assert.equal(new Set(topics).size,topics.length);
  assert.ok(topics.includes(chat)&&topics.includes(add)&&topics.includes('channel.follow'));
  for(const prefix of ['hype_train','poll','goal','prediction']){
    for(const phase of ['begin','progress','end',...(prefix==='prediction'?['lock']:[])]){
      const sub=f.subscriptions.find(x=>x.type==='channel.'+prefix+'.'+phase);
      assert.equal(sub.version,prefix==='hype_train'?'2':'1');
      assert.deepEqual(sub.condition,{broadcaster_user_id:'42'});
      assert.equal(sub.transport.method,'websocket');
    }
  }
  assert.ok(topics.includes('channel.cheer')&&topics.includes('channel.bits.use'));
  assert.equal(f.requests.length,4);
  assert.ok(f.requests.includes('/hypetrain/status?broadcaster_id=42'));
  assert.ok(f.requests.includes('/goals?broadcaster_id=42'));
  assert.ok(Object.values(f.service.status().audience).every(s=>s.ready));
  enabled.delete('hype');
  await f.service.syncAudienceSubscriptions();
  await f.notify('channel.hype_train.begin',{id:'train'});
  assert.equal(f.events.length,0);
  enabled.add('hype');
  await f.service.syncAudienceSubscriptions();
  assert.equal(f.requests.length,5);
  assert.equal(f.subscriptions.length,topics.length);
});

test('Cheer, anonymous Cheer and Power-ups are counted once without exposing sender IDs',async t=>{
  const f=fixture(t);
  const cheer={user_name:'Visible',user_id:'private-id',message:'Cheer100 Hi',bits:100};
  await f.notify('channel.cheer',cheer,'same');
  await f.notify('channel.cheer',cheer,'same');
  await f.notify('channel.bits.use',{...cheer,type:'cheer'});
  await f.notify('channel.cheer',{...cheer,is_anonymous:true,user_name:'private-name'});
  await f.notify('channel.bits.use',{...cheer,type:'power_up',power_up:{type:'gigantify_an_emote'},message:{text:'wow'}});
  await f.notify('channel.bits.use',{...cheer,type:'custom_power_up',custom_power_up:{title:'Spotlight',reward_id:'private'}});
  await f.notify('channel.bits.use',{...cheer,user_id:'42',type:'power_up'});
  await f.notify('channel.cheer',{...cheer,broadcaster_user_id:'foreign'});
  await f.notify('channel.cheer',{...cheer,bits:0});
  assert.deepEqual(f.events.map(x=>[x.key,x.amount,x.count,x.name,x.anonymous]),[
    ['cheer',100,100,'Visible',false],['cheer',100,100,'',true],
    ['power_up',100,100,'Visible',false],['custom_power_up',100,100,'Visible',false],
  ]);
  assert.equal(f.events[2].message,'wow');
  assert.equal(f.events[3].title,'Spotlight');
  assert.doesNotMatch(JSON.stringify(f.events),/private|user_id/);
  assert.ok(f.events.every(e=>e.at===Date.parse(when)&&e.source==='twitch'));
});

test('read-only observation precedes existing interceptors and never handles reward updates or replayed reconciliation',async t=>{
  const f=fixture(t), seen=[];
  f.service.setRedemptionInterceptor((e,id)=>{seen.push([e.id,id]);return true;});
  f.service.setChatInterceptor(e=>{seen.push(e.message.text);return true;});
  const claim={id:'claim',user_name:'A',reward:{id:'action',title:'Wave',cost:250},user_input:'Hello',redeemed_at:when};
  await f.notify(add,claim,'add:1');
  await f.notify(add,claim,'add:2');
  await f.notify('channel.channel_points_custom_reward_redemption.update',{...claim,status:'fulfilled'});
  await f.service.handleRewardRedemption({...claim,id:'recover'},'recover');
  await f.notify(chat,{chatter_user_id:'10',chatter_user_name:'A',message:{text:'!song'}});
  assert.deepEqual(seen,[['claim','add:1'],['claim','add:2'],['recover','recover'],'!song']);
  assert.deepEqual(f.events.map(x=>x.type),['reward','chat']);
  assert.deepEqual(f.events[0],{source:'twitch',type:'reward',eventId:'claim',name:'A',key:'action',title:'Wave',
    amount:250,count:1,message:'Hello',at:Date.parse(when)});
  assert.equal(f.service.pendingRequests.size,0);
  assert.equal(f.service.refundRetries.size,0);
  assert.equal(f.service.seenRedemptions.size,0);
});

test('firstChat is per viewer and live session, excluding self and shared-chat guests',async t=>{
  const f=fixture(t);
  f.service.setChatInterceptor(()=>true);
  const message={chatter_user_id:'55',chatter_user_name:'Vivi',message:{text:'hello'}};
  f.service.ensureRequestSession();
  await f.notify(chat,message);
  await f.notify('stream.online',{started_at:when});
  await f.notify(chat,{...message,message_id:'chat1'});
  await f.notify(chat,{...message,message_id:'chat1'});
  await f.notify(chat,{...message,chatter_user_id:'42'});
  await f.notify(chat,{...message,chatter_user_id:'57',source_broadcaster_user_id:'99'});
  await f.notify('stream.online',{started_at:when});
  await f.notify(chat,message);
  f.service.disconnectEventSub();
  await f.welcome();
  await f.notify(chat,message);
  await f.notify('stream.offline',{});
  await f.notify('stream.online',{started_at:later});
  await f.notify(chat,message);
  assert.deepEqual(f.events.map(x=>x.type),['chat','firstChat','chat','chat','chat','firstChat','chat']);
  assert.deepEqual(f.events.filter(x=>x.type==='firstChat').map(x=>x.startedAt),[Date.parse(when),Date.parse(later)]);
  assert.doesNotMatch(JSON.stringify(f.events),/chatter_user|source_broadcaster/);
});

test('activities preserve status, choice totals, ties and the official prediction answer',async t=>{
  const f=fixture(t);
  const train={id:'h',level:3,progress:200,goal:300,total:1500,started_at:when,expires_at:later,
    top_contributions:[{user_name:'A',user_id:'private',total:200},{is_anonymous:true,user_name:'private',total:400}]};
  await f.notify('channel.hype_train.begin',train);
  await f.notify('channel.hype_train.progress',{...train,progress:220});
  await f.notify('channel.hype_train.end',{id:'h',level:3,total:1600,ended_at:later});
  await f.notify('channel.hype_train.progress',train);
  assert.deepEqual(f.events.map(x=>x.phase),['begin','progress','end']);
  assert.deepEqual(f.events[0].leaders,[{name:'A',value:200}]);
  assert.equal(f.events.at(-1).target,300);
  assert.equal(f.events.at(-1).current,220);
  await f.notify('channel.goal.begin',{id:'g',type:'new_bit',description:'Next',current_amount:5,target_amount:20});
  assert.equal(f.events.at(-1).key,'new_bit');
  const choices=[{title:'A',votes:8},{title:'B',votes:8},{title:'C',votes:5}];
  await f.notify('channel.poll.end',{id:'p',title:'Q',choices,status:'completed'});
  assert.equal(f.events.at(-1).winner,'A / B');
  assert.equal(f.events.at(-1).total,21);
  assert.deepEqual(f.events.at(-1).choices.map(x=>!!x.won),[true,true,false]);
  const outcomes=[{id:'a',title:'A',channel_points:43,top_predictors:[{user_id:'private'}]},{id:'b',title:'B',channel_points:1}];
  await f.notify('channel.prediction.progress',{id:'r',outcomes,locks_at:later});
  await f.notify('channel.prediction.lock',{id:'r',outcomes,locked_at:later});
  assert.equal(f.events.at(-1).phase,'lock');
  await f.notify('channel.prediction.end',{id:'r',outcomes,status:'resolved',winning_outcome_id:'b'});
  assert.equal(f.events.at(-1).winner,'B');
  assert.equal(f.events.at(-1).choices[1].won,true);
  assert.doesNotMatch(JSON.stringify(f.events),/private|top_predictors/);
});

test('reconnect restores current activities independently, closes missing goals silently and never replays old wins',async t=>{
  let second=false;
  const goal = id=>({id,type:'follow',description:id,created_at:when,current_amount:3,target_amount:19,broadcaster_id:'42'});
  const f=fixture(t,{api:url=>{
    if(url.startsWith('/hypetrain/'))return reply([{current:{id:'train',level:4,total:500,progress:50,goal:300,expires_at:later},all_time_high:{level:8}}]);
    if(url.startsWith('/goals?'))return reply(second?[goal('a')]:[goal('a'),goal('b')]);
    if(url.startsWith('/polls?'))return reply([{id:'old',status:'COMPLETED'},{id:'running',status:'ACTIVE',started_at:when,duration:60}]);
    return reply([{id:'pred',status:'LOCKED'},{id:'old',status:'RESOLVED'}]);
  }});
  await f.welcome();
  assert.deepEqual(f.events.map(x=>x.activityId).sort(),['a','b','pred','running','train']);
  assert.equal(f.events.find(x=>x.activityId==='running').expiresAt,Date.parse(when)+60000);
  assert.equal(f.events.find(x=>x.activityId==='pred').phase,'lock');
  assert.equal(f.events.find(x=>x.activityId==='a').startedAt,Date.parse(when));
  assert.ok(f.events.every(x=>x.recovery&&x.phase!=='begin'));
  f.events.length=0;
  second=true;
  f.service.disconnectEventSub();
  await f.welcome();
  assert.deepEqual(f.events.filter(x=>x.phase==='end').map(x=>x.activityId),['b']);
  assert.equal(f.events.filter(x=>x.phase==='progress').length,3);
  assert.ok(f.events.every(x=>x.recovery));
});

test('late REST snapshots cannot overwrite a newer goal or cross sockets',async t=>{
  let resolve, signal;
  const started = new Promise(done=>{signal=done;});
  const f=fixture(t,{enabled:new Set(['twitchGoal']),api:()=>new Promise(done=>{resolve=done;signal();})});
  const welcome=f.welcome();
  await started;
  await f.notify('channel.goal.progress',{id:'a',current_amount:30});
  resolve(reply([{id:'a',current_amount:10},{id:'b',current_amount:20}]));
  await welcome;
  assert.deepEqual(f.events.map(x=>[x.activityId,x.current]),[['a',30],['b',20]]);
  let resume, announce;
  const waiting=new Promise(done=>{announce=done;});
  const g=fixture(t,{enabled:new Set(['twitchGoal']),api:()=>new Promise(done=>{resume=done;announce();})});
  const stale=g.welcome();
  await waiting;
  g.service.disconnectEventSub();
  resume(reply([{id:'stale'}]));
  await stale;
  assert.deepEqual(g.events,[]);
});

test('optional subscription errors, revocations and callback failures do not tear down core chat, rewards or raid',async t=>{
  const f=fixture(t,{fail:'channel.hype_train.begin',api:async()=>{throw Error('private snapshot failure');},
    callback:e=>{if(e.type==='bits')throw Error('private');return Promise.reject(Error('private'));}});
  let legacy=0;
  f.service.setChatInterceptor(()=>{legacy++;return true;});
  f.service.setRedemptionInterceptor(()=>{legacy++;return true;});
  await f.welcome();
  await f.notify('channel.cheer',{user_name:'V',bits:1});
  await f.notify(add,{id:'claim',reward:{id:'reward'}});
  await f.notify(chat,{chatter_user_id:'10',chatter_user_name:'V',message:{text:'keyword'}});
  await f.notify('channel.raid',{from_broadcaster_user_name:'V',viewers:15});
  await f.revoke('channel.poll.end');
  await f.service.syncAudienceSubscriptions();
  const status=f.service.status();
  assert.equal(status.audience.poll.state,'revoked');
  assert.equal(status.audience.hype.state,'error');
  assert.equal(status.audience.bits.state,'ready');
  assert.equal(status.subscriptionState,'ready');
  assert.ok(status.connected&&status.authorized&&status.rewardSubscriptionReady);
  assert.equal(f.service.reconnectTimer,null);
  assert.equal(legacy,2);
  assert.equal(f.raids[0].viewers,15);
  assert.doesNotMatch(JSON.stringify(status),/private/);
  assert.equal(f.subscriptions.filter(s=>s.type==='channel.hype_train.begin').length,1);
});

test('read-only grants can observe redemptions without enabling the managed request or refund flow',async t=>{
  const f=fixture(t,{scopes:['user:read:chat','channel:read:redemptions','channel:manage:polls','channel:manage:predictions']});
  let intercepted=0;
  f.service.setRedemptionInterceptor(()=>{intercepted++;return true;});
  await f.welcome();
  assert.ok(f.service.status().audience.reward.ready);
  assert.equal(f.service.status().audience.reward.scope,'channel:read:redemptions');
  assert.ok(f.service.status().audience.prediction.ready);
  assert.ok(f.service.status().audience.poll.ready);
  assert.equal(f.service.status().rewardSubscriptionReady,false);
  assert.equal(f.subscriptions.filter(s=>s.type===add).length,1);
  await f.notify(add,{id:'claim',reward:{id:'r',cost:50},user_name:'V'});
  assert.equal(intercepted,0);
  assert.equal(f.events[0].key,'r');
  await f.revoke(add);
  await f.notify(add,{id:'second',reward:{id:'r'}});
  assert.equal(f.events.length,1);
  assert.equal(f.service.status().audience.reward.state,'revoked');
  assert.ok(f.service.status().connected);
});

test('an observer alone never expands consent or attempts OAuth retries on a stale token',async t=>{
  const f=fixture(t,{scopes:[...REQUIRED_SCOPES,'bits:read']});
  f.service.isAudienceEnabled=undefined;
  await f.welcome();
  assert.deepEqual(f.service.audienceScopes(),[]);
  assert.equal(f.service.status().audience.hype.enabled,false);
  await f.notify('channel.cheer',{bits:10,user_name:'V'});
  assert.equal(f.events.length,1);
  f.service.authNeedsReauth=true;
  let retry=0;
  f.service.refreshToken=async()=>{retry++;};
  const before=f.subscriptions.length;
  for(let i=0;i<4;i++)await f.service.syncAudienceSubscriptions();
  await f.notify('channel.cheer',{bits:20,user_name:'V'});
  assert.equal(f.events.length,1);
  assert.equal(f.service.status().audience.bits.state,'authorization_required');
  assert.equal(f.subscriptions.length,before);
  assert.equal(retry,0);
  assert.equal(f.service.reconnectTimer,null);
});

test('seamless EventSub handoff transfers optional subscriptions and first-chat memory without replay',async t=>{
  const f=fixture(t,{enabled:new Set(['firstChat','hype']),api:()=>reply([{current:{id:'train',level:2}}])});
  const old={close(){}}, next={close(){}};
  f.service.ws=old;
  f.service.setChatInterceptor(()=>true);
  await f.welcome();
  await f.notify('stream.online',{started_at:when});
  const viewer={chatter_user_id:'55',chatter_user_name:'V',message:{text:'hello'}};
  await f.notify(chat,viewer);
  const count=f.subscriptions.length;
  f.service.eventSubHandoff={from:old,ws:next,timer:1};
  f.service.completeEventSubHandoff({payload:{session:{id:'transferred'}}},next);
  await f.service.syncAudienceSubscriptions();
  await f.notify(chat,viewer);
  assert.equal(f.subscriptions.length,count);
  assert.equal(f.requests.length,1);
  assert.deepEqual(f.events.map(x=>x.type),['hype','firstChat']);
  assert.ok(f.service.status().audience.hype.ready);
});

test('changing a goal filter refreshes only that snapshot and supersedes an older request', async t => {
  const delayed = Promise.withResolvers(), started = Promise.withResolvers();
  let calls = 0;
  const f = fixture(t, { enabled: new Set(['twitchGoal','poll']), api: url => {
    if (!url.startsWith('/goals?')) return reply([]);
    if (++calls === 1) { started.resolve(); return delayed.promise; }
    return reply([{ id:'new', type:'follow', current_amount:42, target_amount:100 }]);
  } });
  const connecting = f.welcome();
  await started.promise;
  const before = f.subscriptions.length;
  const refreshed = f.service.syncAudienceSubscriptions('twitchGoal');
  delayed.resolve(reply([{ id:'stale', type:'new_bit', current_amount:9, target_amount:20 }]));
  await Promise.all([connecting, refreshed]);
  assert.deepEqual(f.events.map(e => [e.activityId, e.current, e.recovery]), [['new',42,true]]);
  assert.equal(f.subscriptions.length, before);
  assert.equal(f.requests.filter(url => url.startsWith('/polls?')).length, 1);
  assert.equal(calls, 2);
});

test('Twitch follow timestamps and chat notice IDs deduplicate redelivery across fresh sockets', async t => {
  const f = fixture(t, { enabled:new Set(), follow:{value:true}, scopes:[...REQUIRED_SCOPES, FOLLOW_SCOPE] });
  const follow = { user_id:'55', user_name:'Visitor', followed_at:when };
  const gift = { notice_type:'community_sub_gift', message_id:'community', chatter_user_name:'A',
    community_sub_gift:{ total:4 } };
  await f.welcome();
  await f.notify('channel.follow', follow);
  await f.notify('channel.chat.notification', gift);
  f.service.disconnectEventSub();
  await f.welcome();
  await f.notify('channel.follow', follow);
  await f.notify('channel.chat.notification', gift);
  await f.notify('channel.follow', { ...follow, followed_at:later });
  await f.notify('channel.chat.notification', { ...gift, message_id:'another' });
  await f.revoke('channel.follow');
  await f.notify('channel.follow', { ...follow, user_id:'other' });
  assert.deepEqual(f.support.map(s => s.type), ['follow','gift','follow','gift']);
  assert.equal(f.service.status().followSubscriptionReady, false);
  assert.ok(f.service.status().rewardSubscriptionReady);
});

test('a read-only grant never enters managed handlers, even before a switch or on a delayed update', async t => {
  const enabled = new Set();
  const f = fixture(t, { enabled, scopes:['user:read:chat','channel:read:redemptions'] });
  const seen = [];
  f.service.handleRewardRedemption = async () => seen.push('add');
  f.service.handleRewardRedemptionUpdate = async () => seen.push('update');
  await f.welcome();
  const reward = { id:'one', reward:{ id:'song' } };
  await f.notify(add, reward);
  enabled.add('reward');
  await f.service.syncAudienceSubscriptions();
  await f.notify(add, { ...reward, id:'two' });
  await f.notify(add.replace('.add','.update'), { ...reward, status:'canceled' });
  enabled.clear();
  await f.service.syncAudienceSubscriptions();
  await f.notify(add, { ...reward, id:'three' });
  assert.deepEqual(seen, []);
  assert.deepEqual(f.events.map(e => e.eventId), ['two']);
});

test('managed reward grants preserve the core revocation path whether or not an observer is installed', async t => {
  for (const callback of [null, () => {}]) {
    const f = fixture(t, { callback, scopes:REQUIRED_SCOPES });
    await f.welcome();
    await f.revoke(add);
    assert.equal(f.service.status().connected, false);
    assert.equal(f.service.status().authorized, false);
    assert.equal(f.service.status().subscriptionState, 'revoked');
  }
});

test('a transferred socket can finish a successful welcome without duplicating existing subscriptions', async t => {
  const f = fixture(t, { enabled:new Set(['bits']), follow:{value:true},
    scopes:[...REQUIRED_SCOPES, FOLLOW_SCOPE, 'bits:read'] });
  const old = { close(){} }, next = { close(){} };
  const started = Promise.withResolvers(), delayed = Promise.withResolvers();
  const subscribe = f.service.createSubscription.bind(f.service);
  f.service.ws = old;
  f.service.createSubscription = async (...args) => {
    await subscribe(...args);
    if (args[0] === 'channel.follow') { started.resolve(); await delayed.promise; }
  };
  const welcome = f.welcome();
  await started.promise;
  f.service.eventSubHandoff = { from:old, ws:next, timer:1 };
  f.service.completeEventSubHandoff({ payload:{ session:{ id:'next' } } }, next);
  delayed.resolve();
  await welcome;
  assert.equal(f.service.status().subscriptionState, 'ready');
  assert.ok(f.service.status().audience.bits.ready && f.service.status().followSubscriptionReady);
  assert.equal(f.subscriptions.filter(row => row.type === add).length, 1);
  assert.equal(f.subscriptions.find(row => row.type === 'channel.cheer').transport.session_id, 'next');
});

test('an obsolete activity cannot block a different active poll during reconnect', async t => {
  for (const previous of ['end','progress']) {
    const started = Promise.withResolvers(), delayed = Promise.withResolvers();
    const f = fixture(t, { enabled:new Set(['poll']), api:() => { started.resolve(); return delayed.promise; } });
    await f.notify('channel.poll.' + previous, { id:'old' });
    const welcome = f.welcome();
    await started.promise;
    await f.notify('channel.poll.' + (previous === 'end' ? 'progress' : 'end'), { id:'old' });
    delayed.resolve(reply([{ id:'current', status:'ACTIVE', title:'Next question' }]));
    await welcome;
    assert.deepEqual(f.events.filter(event => event.recovery).map(event => event.activityId), ['current']);
  }
});
