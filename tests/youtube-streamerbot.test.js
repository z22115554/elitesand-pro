'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const { WebSocketServer } = require('ws');
const { createStreamerBot } = require('../server/services/youtube-sources/streamerbot');

const topics = ['SuperChat','SuperSticker','NewSponsor','MemberMileStone','MembershipGift'];
const hello = {request:'Hello', info:{version:'1.0.7',source:'websocketServer'}};
const auth = {salt:'some-salt',challenge:'some-challenge'};
const at = '2025-10-01T12:14:15.002Z';
const time = Date.parse(at);

function frame(type, fields={}) {
  return {timeStamp:at, event:{source:'YouTube',type}, data:{
    eventId:'yt-' + type, publishedAt:at, broadcast:{id:'private-broadcast'},
    user:{id:'private-user-id',name:'Test\nviewer'}, isTest:false, ...fields,
  }};
}

function fixture() {
  const sockets=[], states=[], items=[], jobs=new Set();
  class Socket {
    constructor(url) { this.url=url; this.sent=[]; sockets.push(this); }
    send(raw) { this.sent.push(JSON.parse(raw)); }
    close() { this.closed=true; this.onclose({code:1000}); }
    push(payload) { this.onmessage({data:JSON.stringify(payload)}); }
    ack(patch={}) { this.push({id:this.sent.at(-1).id,status:'ok',...patch}); }
  }
  const client = createStreamerBot({
    WebSocket:Socket, now:()=>time, random:()=>0.5,
    timers:{
      setTimeout(fn,delay) { const job={fn,delay}; jobs.add(job); return job; },
      clearTimeout(job) { jobs.delete(job); },
    },
    onStatus:s=>states.push(s), onEvent:(event,meta)=>items.push({...meta,event}),
  });
  function advance() {
    assert.equal(jobs.size,1);
    const [job]=jobs;
    jobs.delete(job);
    job.fn();
    return job.delay;
  }
  function live(socket=sockets.at(-1)) {
    socket.push(hello);
    socket.ack({events:{YouTube:topics}});
    assert.equal(states.at(-1).state,'live');
    assert.equal(jobs.size,0);
    return socket;
  }
  return {client,states,items,jobs,sockets,advance,live};
}

test('Streamer.bot: local endpoint only, port validation and no arbitrary request fields', () => {
  const {client,sockets,states,jobs} = fixture();
  for (const port of [0,-1,1.2,65536,'8181','1234/other',NaN]) {
    client.start({port});
    assert.equal(states.at(-1).code,'invalid');
  }
  for (const password of [1234, 'a\nb', 'x'.repeat(4097)]) {
    client.start({password});
    assert.equal(states.at(-1).code,'invalid');
  }
  assert.equal(sockets.length,0);
  client.start({password:'secret',host:'example.test',endpoint:'/override',url:'wss://example.test'});
  const socket = sockets[0];
  assert.equal(socket.url,'ws://127.0.0.1:8080/');
  socket.push(hello);
  assert.deepEqual(socket.sent,[{id:socket.sent[0].id,request:'Subscribe',events:{YouTube:topics}}]);
  assert.equal(states.at(-1).state,'connecting');
  socket.push({status:'ok',id:'unrelated'});
  socket.push(frame('NewSponsor'));
  assert.equal(states.at(-1).state,'connecting');
  socket.ack({events:{YouTube:['NewSponsor']}});
  assert.equal(states.at(-1).code,'unsupported');
  assert.equal(jobs.size,0);
  assert.equal(socket.closed,true);
  client.start({port:8123,password:'secret'});
  assert.equal(sockets[1].url,'ws://127.0.0.1:8123/');
  sockets[1].push({...hello,authentication:{challenge:'abc'}});
  assert.equal(states.at(-1).code,'unsupported');
  assert.equal(sockets[1].sent.length,0);
  client.stop();
  assert.equal(jobs.size,0);
});

test('Streamer.bot: optional authentication, enforced close, wrong password and redacted state', () => {
  const {client,sockets,states,jobs} = fixture();
  const challenge = {...hello,authentication:auth};
  client.start();
  sockets[0].push(challenge);
  assert.equal(sockets[0].sent[0].request,'Subscribe');
  sockets[0].ack({events:{YouTube:topics}});
  assert.equal(states.at(-1).state,'live');
  client.start();
  sockets[1].push(challenge);
  sockets[1].onclose({code:4009});
  assert.equal(states.at(-1).state,'error');
  assert.equal(states.at(-1).code,'auth');
  assert.equal(jobs.size,0);
  const password=' 模擬連線 ';
  client.start({password});
  sockets[2].push(challenge);
  assert.equal(sockets[2].sent[0].request,'Authenticate');
  sockets[2].ack({status:'error',error:'debug ' + password});
  assert.equal(sockets[2].sent.length,1);
  assert.equal(states.at(-1).code,'auth');
  assert.equal(jobs.size,0);
  assert.ok(!JSON.stringify([states,...sockets.map(s=>s.sent)]).includes(password));
  assert.ok(!JSON.stringify(states).includes(auth.challenge));
});

test('Streamer.bot: five public support events, test deliveries isolated, no receipt or private fields', () => {
  const {client,items,live,sockets} = fixture();
  client.start();
  const socket = sockets[0];
  socket.push(hello);
  socket.push(frame('NewSponsor'));
  assert.equal(items.length,0);
  socket.ack();
  const gift = frame('MembershipGift',{tier:'Premium',count:'8'});
  socket.push({...gift,data:{...gift.data,isTest:true}});
  socket.push(gift);
  socket.push(gift);
  socket.push(frame('SuperChat',{message:'hello',currencyCode:'twd',microAmount:'25000000',decimalAmount:9,amount:'NT$25'}));
  socket.push(frame('SuperSticker',{currencyCode:'USD',decimalAmount:3.5,sticker:{alternativeText:'Thank you!'}}));
  socket.push(frame('NewSponsor',{levelName:'Member',user:null}));
  socket.push(frame('MemberMileStone',{months:14,levelName:'Crew',message:'Nice'}));
  assert.deepEqual(items.map(x => [x.test,x.event.type,x.event.key]),[
    [true,'gift','membershipGiftingEvent'],[false,'gift','membershipGiftingEvent'],
    [false,'superchat','superChatEvent'],[false,'superchat','superStickerEvent'],
    [false,'membership','newSponsorEvent'],[false,'membership','memberMilestoneChatEvent'],
  ]);
  assert.equal(items[1].event.count,8);
  assert.equal(items[1].event.title,'Premium');
  assert.equal(items[1].event.eventId,'yt-MembershipGift');
  assert.deepEqual(items[2].event,{source:'youtube',eventId:'yt-SuperChat',key:'superChatEvent',
    at:time,name:'Test viewer',anonymous:false,title:'NT$25',message:'hello',
    count:1,amount:25,currency:'TWD',months:0,type:'superchat'});
  assert.equal(items[3].event.amount,3.5);
  assert.equal(items[3].event.title,'Thank you!');
  assert.equal(items[4].event.anonymous,true);
  assert.equal(items[5].event.months,14);
  assert.equal(items[5].event.title,'Crew');
  assert.equal(items[5].event.message,'Nice');
  for (const bad of [
    null,{},frame('Chat'),frame('GiftMembershipReceived',{count:8}),
    {...gift,event:{source:'Twitch',type:'MembershipGift'},data:{count:7}},
    frame('MembershipGift',{eventId:'bad-count',count:1.2}),
    frame('MemberMileStone',{eventId:'bad-months',months:0}),
    frame('SuperChat',{eventId:'bad-amount',microAmount:0,decimalAmount:100,currencyCode:'USD'}),
    frame('SuperSticker',{eventId:'bad-currency',currencyCode:'$1',microAmount:12}),
    frame('NewSponsor',{eventId:'bad-gift',isGift:true}),
    frame('NewSponsor',{eventId:'bad-date',publishedAt:'not a date'}),
  ]) socket.push(bad);
  socket.onmessage({data:'{'});
  socket.onmessage({data:' '.repeat(320000)});
  assert.equal(items.length,6);
  assert.ok(!JSON.stringify(items).includes('private-'));
  client.start();
  const fresh = live();
  fresh.push(frame('NewSponsor',{eventId:'sim-test',isTest:true,publishedAt:'0001-01-01T00:00:00Z'}));
  assert.equal(items.at(-1).test,true);
  assert.equal(items.at(-1).event.at,time);
  assert.ok(!items.at(-1).event.eventId.startsWith('sim-'));
  client.stop();
});

test('Streamer.bot: bounded retries, ignored obsolete sockets, stable fallback IDs and immediate cancellation', () => {
  const {client,sockets,states,items,jobs,advance,live} = fixture();
  client.start();
  const original=sockets[0];
  assert.equal(advance(),10000);
  assert.equal(states.at(-1).nextAt,time+3000);
  original.push(hello);
  assert.equal(original.sent.length,0);
  assert.equal(advance(),3000);
  sockets[1].onerror();
  sockets[1].onclose({code:4009});
  assert.equal(states.at(-1).state,'retrying');
  assert.equal(advance(),6000);
  const old=live();
  const gift = frame('MembershipGift',{eventId:null,count:3});
  old.push(gift);
  old.onclose({code:1006});
  assert.equal(states.at(-1).code,'disconnected');
  assert.equal(advance(),3000);
  const fresh=live();
  old.push(frame('NewSponsor'));
  fresh.push({...gift,timeStamp:new Date(time+5000).toISOString()});
  assert.equal(items.length,1);
  assert.ok(items[0].event.eventId.startsWith('sb-'));
  fresh.push({...gift,data:{...gift.data,publishedAt:new Date(time+100).toISOString()}});
  assert.equal(items.length,2);
  fresh.onerror();
  assert.equal(jobs.size,1);
  client.stop();
  fresh.push(frame('NewSponsor'));
  assert.equal(items.length,2);
  assert.equal(jobs.size,0);
  assert.equal(states.at(-1).state,'waiting');
});

test('Streamer.bot: loopback WebSocket challenge response and request IDs precede event forwarding',
  {timeout:10000}, async t => {
    const server = new WebSocketServer({host:'127.0.0.1',port:0});
    await once(server,'listening');
    const states=[], requests=[];
    let accept, reject;
    const received = new Promise((resolve,fail) => { accept=resolve; reject=fail; });
    const client = createStreamerBot({
      onStatus:state=>states.push(state),
      onEvent:(event,meta)=>accept({event,meta}),
    });
    t.after(() => {
      client.stop();
      for (const socket of server.clients) socket.terminate();
      return new Promise(resolve=>server.close(resolve));
    });
    const password=' local 測試 ';
    const encode = text => createHash('sha256').update(Buffer.from(text)).digest('base64');
    server.on('connection',socket=>{
      const send = payload=>socket.send(JSON.stringify(payload));
      send({...hello,authentication:auth});
      socket.on('message',bytes=>{
        try {
          const data=JSON.parse(bytes);
          requests.push(data);
          if (requests.length===1) {
            assert.deepEqual(data,{request:'Authenticate',id:data.id,
              authentication:encode(encode(password + auth.salt) + auth.challenge)});
            send({status:'ok',id:data.id});
          } else {
            assert.equal(requests.length,2);
            assert.notEqual(data.id,requests[0].id);
            assert.deepEqual(data,{request:'Subscribe',id:data.id,events:{YouTube:topics}});
            send({status:'ok',id:data.id,events:data.events});
            send(frame('SuperChat',{microAmount:'9990000',currencyCode:'EUR',isTest:true}));
          }
        } catch (error) { reject(error); }
      });
    });
    client.start({port:server.address().port,password});
    const {event,meta}=await received;
    assert.equal(event.amount,9.99);
    assert.deepEqual(meta,{test:true});
    assert.equal(states.at(-1).state,'live');
    assert.ok(!JSON.stringify([states,requests]).includes(password));
  });
