'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {once}=require('node:events');
const express=require('express');
const isolated=require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env,isolated.env);
after(isolated.cleanup);
const {createYouTubeSources}=require('../server/services/youtube-sources');
const {activity}=require('../server/services/youtube-sources/streamelements');
const {createRouter}=require('../server/routes/api/audience');
const {options}=require('../server/services/youtube-sources/settings');

const folder=()=>fs.mkdtempSync(path.join(isolated.env.ELITESAND_DATA_DIR,'sources-'));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const token='stream-test-secret';
const connect={action:'connect',source:'streamelements',token};
const topic='channel.activities', room='alpha';
function frame(type='superchat',data={currency:'USD',amount:2.75}) {
  return {id:'msg-1',type:'message',topic,ts:'2026-12-10T04:30:00Z',
    data:{type,provider:'youtube',channel:room,data:{displayName:'Ada',...data}}};
}

test('StreamElements scopes activities to a YouTube room and distinguishes purchases from recipients',()=>{
  const item=activity(frame(),room);
  assert.equal(item.event.amount,2.75);
  assert.equal(item.event.currency,'USD');
  assert.equal(item.event.name,'Ada');
  assert.equal(item.event.source,'youtube');
  assert.equal(activity(frame('supersticker',{amountMicros:750000,currency:'eur'}),room).event.amount,.75);
  assert.equal(activity(frame('sponsor',{months:9}),room).event.months,9);
  assert.equal(activity(frame('sponsor',{}),room).event.key,'newSponsorEvent');
  assert.equal(activity(frame('communityGiftPurchase',{count:10}),room).event.count,10);
  assert.equal(activity(frame('sponsor',{giftMembershipsCount:5}),room).event.count,5);
  const replay=frame();replay.data.isReplay=true;
  assert.equal(activity(replay,room).test,true);
  const other=frame();other.data.provider='twitch';
  for (const invalid of [other,{...frame(),room:'beta'},{...frame(),topic:'other'},frame('sponsor',{isGift:true}),
    frame('superchat',{amount:1}),frame('superchat',{currency:'USD',amount:-1}),frame('communityGiftPurchase',{count:1.5}),
    frame('subscriber'),frame('tip'),{...frame(),ts:'?'}]) assert.equal(activity(invalid,room),undefined);
  assert.equal(activity(frame(),'beta'),undefined);
});

function setup(t,extras={}) {
  const sockets=[],events=[];
  class WebSocket {
    constructor(url){this.url=url;sockets.push(this);}
    send(value){this.req=JSON.parse(value);}
    receive(frame){this.onmessage({data:JSON.stringify(frame)});}
    close(){this.closed=true;}
  }
  const directory=extras.directory||folder();
  const source=createYouTubeSources({directory,storage:null,WebSocket,onEvent:(...v)=>events.push(v),...extras});
  t.after(source.close);
  function welcome(error) {
    const s=sockets.at(-1);
    assert.equal(s.url,'wss://astro.streamelements.com/');
    s.receive({type:'welcome'});
    assert.deepEqual(s.req.data,{topic,token,token_type:'apikey'});
    s.receive({type:'response',nonce:'wrong',data:{topic,room}});
    assert.equal(source.status().state,'connecting');
    s.receive({type:'response',nonce:s.req.nonce,error,data:{topic,room}});
    return s;
  }
  return {sockets,directory,source,events,welcome};
}

test('sources serialize changes, reject stale traffic, isolate test IDs and never expose credentials',async t=>{
  const {source,events,sockets,welcome}=setup(t);
  await source.ready;
  assert.throws(()=>source.command({...connect,remember:true}),{code:'STORE_UNAVAILABLE'});
  source.command(connect);
  assert.throws(()=>source.command(connect),{code:'YOUTUBE_BUSY'});
  assert.throws(()=>source.command({action:'install',source:'onecomme'}),{code:'YOUTUBE_BUSY'});
  sockets[0].receive(frame());
  assert.equal(events.length,0);
  const s=welcome();
  s.receive(frame());s.receive(frame());
  const demo=frame();demo.data.data.isTest=true;s.receive(demo);
  assert.equal(events.length,2);
  assert.deepEqual(events.map(v=>v[1].test),[false,true]);
  assert.equal(source.status().lastTest,true);
  assert.ok(!JSON.stringify(source.status()).includes(token));
  s.receive({type:'reconnect',data:{url:'wss://invalid.example'}});
  assert.equal(source.status().state,'retrying');
  assert.equal(s.closed,true);
  source.command({stop:true});
  s.receive({...frame(),id:'after-stop'});
  assert.equal(events.length,2);
  source.command(connect);
  welcome('err_unauthorized');
  assert.equal(source.status().code,'auth');
  assert.equal(source.status().state,'error');
  source.command(connect);
  welcome('rate_limit_exceeded');
  assert.equal(source.status().code,'limited');
});

test('only successful subscriptions are persisted, restored and explicitly forgotten',async t=>{
  const storage={probe:async()=>true,encrypt:v=>Buffer.from(v),decrypt:b=>b.toString()};
  const {directory,source,welcome}=setup(t,{storage});
  await source.ready;
  source.command({...connect,remember:true});
  assert.deepEqual(fs.readdirSync(directory),[]);
  welcome();
  await flush();
  assert.equal(source.status().remembered,true);
  for(const f of fs.readdirSync(directory))assert.ok(!fs.readFileSync(path.join(directory,f),'utf8').includes(token));
  source.close();
  const b=setup(t,{directory,storage});
  await b.source.ready;
  b.welcome();
  assert.equal(b.source.status().state,'live');
  b.source.command({action:'stop'});
  assert.equal(b.source.status().remembered,false);
  assert.deepEqual(fs.readdirSync(directory),[]);
});

test('disconnect while a vault write is pending cannot resurrect the stored connection',async t=>{
  let finish;
  const storage={probe:async()=>true,encrypt:()=>new Promise(resolve=>{finish=resolve;})};
  const {directory,source,welcome}=setup(t,{storage});
  await source.ready;
  source.command({...connect,remember:true});welcome();
  source.command({action:'stop'});
  finish(Buffer.from('stale'));await flush();
  assert.equal(source.status().state,'idle');
  assert.deepEqual(fs.readdirSync(directory),[]);
});

test('only known settings survive, with no host, file, program or plugin override',()=>{
  assert.deepEqual(options({source:'onecomme',host:'elsewhere',path:'bad',url:'bad',script:'bad'}),
    {source:'onecomme',port:11180,remember:false});
  for(const body of [null,{source:'other'},{source:'onecomme',port:65536},{source:'streamerbot',port:0},
    {source:'streamerbot',password:'test\n'},{...connect,tokenType:'guess'},{...connect,token:'abc d efgh'},
    {source:'manual',videoId:'bad',apiKey:token}]) assert.throws(()=>options(body),{code:'INVALID_YOUTUBE'});
});

test('local YouTube route rejects non-JSON and foreign Host, supports the existing manual controls',async t=>{
  let started=0;
  const {source}=setup(t,{fetch:async()=>{started++;return {ok:true,status:200,json:async()=>({items:[]})};}});
  await source.ready;
  const app=express().use(express.json()).use(createRouter({audience:{youtube:source},show:{}}));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+'/youtube';
  async function request(body,code,headers={}) {
    const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});
    assert.equal(response.status,code);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const data=await response.json();
    assert.ok(!JSON.stringify(data).includes(token));
    return data;
  }
  await request(connect,403,{'content-type':'text/plain'});
  await new Promise((resolve,reject)=>{
    const req=require('node:http').request(url,{method:'POST',headers:{'Content-Type':'application/json',Host:'example.invalid'}},r=>{
      r.resume();if(r.statusCode===403) resolve();else reject(Error('non-local host accepted'));
    });
    req.on('error',reject);
    req.end(JSON.stringify(connect));
  });
  await request({action:'install',source:'manual'},400);
  const r=await request({videoId:'12345678901',apiKey:token},200);
  assert.equal(r.source,'manual');
  assert.equal(started,1);
  assert.equal((await request({stop:true},200)).state,'idle');
});
