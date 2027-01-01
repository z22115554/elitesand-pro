'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {create,melodyRuns,heardAt} = require('../public/js/vocal-tune');

const guide = (values,tuning=0) => ({contourSeconds:.02,tuning,contour:values.map((m,i)=>[i*.02,m])});
const hold = (m,n) => Array(n).fill(m);
const settle = async () => { for (let i=0;i<20;i++) await Promise.resolve(); };

test('旋律：抖音留在同一個音、短於 80 毫秒的雜訊拿掉、短換氣補滿、調音偏差保留', () => {
  const vibrato = Array.from({length:50},(_,i)=>60+.45*Math.sin(i));
  assert.deepEqual(melodyRuns(guide(vibrato)),[0,100,6000]);
  assert.deepEqual(melodyRuns(guide([...hold(0,10),...hold(64,3),...hold(0,20)])),[]);
  // 60 ms 的子音不斷音；長停頓只沿用 120 ms
  assert.deepEqual(melodyRuns(guide([...hold(60,10),...hold(0,3),...hold(60,10),...hold(0,30),...hold(62,10)])),
    [0,58,6000, 106,20,6200]);
  assert.deepEqual(melodyRuns(guide(hold(60.2,20),.2)),[0,40,6020]);
  assert.deepEqual(melodyRuns(guide([])),[]);
});

test('旋律：每段照順序、不重疊、最長一小時、音分在引擎接受的範圍', () => {
  const values = Array.from({length:181000},(_,i)=>i%50<40?50+Math.floor(i/50)%30:0);
  const runs = melodyRuns(guide(values));
  let end = 0;
  for (let i=0;i<runs.length;i+=3) {
    assert.ok(runs[i]>=end && runs[i+1]>=1 && runs[i+2]>=1 && runs[i+2]<=12700);
    end = runs[i]+runs[i+1];
  }
  assert.ok(end<=360000);
});

test('播放位置：扣掉耳機與輸出延遲，暫停時用停下的位置，播放器沒有回報就不猜', () => {
  const s = {valid:true,playing:true,audioContext:{currentTime:10.2},effectiveContextTime:10,sourceTime:30,playbackRate:1.5,
    outputLatencySeconds:.04,dspLatencySeconds:.06};
  assert.ok(Math.abs(heardAt(s)-(30+.1*1.5))<1e-9);
  assert.ok(Math.abs(heardAt(s,.1)-30)<1e-9);
  assert.equal(heardAt({...s,playing:false}),30);
  assert.equal(heardAt({...s,effectiveContextTime:8}),null);
  assert.equal(heardAt({...s,valid:false}),null);
  assert.equal(heardAt(undefined),null);
});

function rig({replies={},saved={},melody=hold(60,20),...options}={}) {
  const calls = [], store = new Map(Object.entries(saved));
  let clock = 0, tick, moved;
  const player = {valid:false,playing:false,track:null,audioContext:{currentTime:0},effectiveContextTime:0,sourceTime:0,
    playbackRate:1,pitchShift:0,outputLatencySeconds:0,dspLatencySeconds:0};
  const loads = [];
  const tune = create({
    invoke:async (cmd,args)=>{ calls.push([cmd,args]); return replies[cmd]?.(args) ?? {ok:true,result:{latencyMs:35}}; },
    snapshot:()=>player, subscribe:fn=>{ moved=fn; return ()=>{ moved=null; }; },
    load:async id=>{ loads.push(id); return {status:'ready',guide:guide(melody)}; },
    storage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
    now:()=>clock, every:fn=>{ tick=fn; return 1; }, cancel:()=>{ tick=null; }, ...options,
  });
  return {tune,calls,store,player,loads,
    names:()=>calls.map(c=>c[0]), of:cmd=>calls.filter(c=>c[0]===cmd).map(c=>c[1]),
    async pass(ms) { clock+=ms; player.audioContext.currentTime+=ms/1000; tick?.(); await settle(); },
    async event() { moved?.(player); await settle(); },
    play(id,at=0) { Object.assign(player,{valid:true,playing:true,track:{id},sourceTime:at,effectiveContextTime:player.audioContext.currentTime}); }};
}
const saved = {'elitesand.vocal.tune.1':'light'};

test('預設關閉：引擎啟動、播放歌曲都不送任何修音指令', async () => {
  const r = rig();
  await r.tune.arm();
  r.tune.setLive(true);
  r.play('a');
  await r.pass(500);
  assert.deepEqual(r.calls,[]);
  assert.deepEqual(r.loads,[]);
  assert.equal(r.tune.state().mode,'off');
});

test('啟動前先設力道，開始後送旋律，旋律到齊才把時鐘指向它', async () => {
  const r = rig({saved});
  await r.tune.arm();
  assert.deepEqual(r.calls,[['set_tune',{mode:'light'}]]);
  r.play('a',12);
  r.tune.setLive(true);
  await settle();
  await r.pass(250);
  assert.deepEqual(r.loads,['a']);
  assert.deepEqual(r.of('tune_melody'),[{melody:1,runs:[0,40,6000],first:true,last:true}]);
  const clocks = r.of('tune_clock');
  assert.equal(clocks[0].melody,0);
  assert.equal(clocks.at(-1).melody,1);
  assert.ok(Math.abs(clocks.at(-1).position-12.25)<1e-9 && clocks.at(-1).playing);
  assert.equal(r.tune.state().phase,'ready');
});

test('暫停、跳轉、升降調、變速立刻通知，暫停後不重複送', async () => {
  const r = rig({saved});
  r.play('a');
  r.tune.setLive(true);
  await r.pass(250);
  const count = () => r.of('tune_clock').length, last = () => r.of('tune_clock').at(-1);
  let n = count();
  await r.event();
  assert.equal(count(),n,'沒有變化就等固定間隔');
  r.play('a',80);
  await r.event();
  assert.equal(last().position,80);
  r.player.pitchShift = -2;
  await r.event();
  assert.equal(last().key,-2);
  r.player.playbackRate = .9;
  await r.event();
  assert.equal(last().rate,.9);
  r.player.playing = false;
  await r.event();
  assert.equal(last().playing,false);
  n = count();
  await r.pass(250); await r.pass(250);
  assert.equal(count(),n);
});

test('時鐘只留一則在路上，回來後補送最新狀態', async () => {
  const waiting = [];
  const r = rig({saved,replies:{tune_clock:()=>new Promise(done=>waiting.push(()=>done({ok:true,result:{}})))}});
  r.play('a');
  r.tune.setLive(true);
  await settle();
  r.play('a',50); await r.event();
  r.play('a',90); await r.event();
  assert.equal(waiting.length,1);
  waiting.shift()(); await settle();
  assert.equal(r.of('tune_clock').at(-1).position,90);
  assert.equal(waiting.length,1);
});

test('換歌時上一首剩下的旋律不再送，晚到的查詢也不採用', async () => {
  const pending = {};
  const long = Array.from({length:40000},(_,i)=>50+Math.floor(i/10)%20);
  const blocked = [];
  const r = rig({saved,load:id=>new Promise(done=>{ pending[id]=done; }),
    replies:{tune_melody:()=>new Promise(done=>blocked.push(()=>done({ok:true,result:{}})))}});
  r.play('a');
  r.tune.setLive(true);
  await settle();
  r.play('b'); await r.event();
  pending.a({status:'ready',guide:guide(hold(70,20))}); await settle();
  assert.deepEqual(r.of('tune_melody'),[]);
  pending.b({status:'ready',guide:guide(long)}); await settle();
  assert.equal(r.of('tune_melody').length,1);
  assert.equal(r.of('tune_melody')[0].last,false);
  r.play('c'); await r.event();
  pending.c({status:'ready',guide:guide(hold(62,20))}); await settle();
  blocked.shift()(); await settle();
  await r.pass(1500);
  const next = r.of('tune_melody')[1];
  assert.deepEqual([next.first,next.runs],[true,[0,40,6200]]);
  assert.notEqual(next.melody,r.of('tune_melody')[0].melody);
});

test('引擎重啟後依引擎回報補送力道與旋律；舊引擎停止送並說明', async () => {
  const r = rig({saved});
  r.play('a');
  r.tune.setLive(true);
  await r.pass(250);
  r.calls.length = 0;
  r.tune.observe({mode:'light',melody:1,latencyMs:35});
  await settle();
  assert.deepEqual(r.of('set_tune'),[]);
  r.tune.observe({mode:'off',melody:0,latencyMs:0});
  await settle();
  assert.deepEqual(r.of('set_tune'),[{mode:'light'}]);
  assert.equal(r.of('tune_melody').length,1);
  r.tune.observe(undefined);
  r.calls.length = 0;
  await r.pass(250);
  assert.deepEqual(r.calls,[]);
  assert.equal(r.tune.state().supported,false);
});

test('講話時不修音；停止引擎後不再送', async () => {
  let talk = false;
  const r = rig({saved,talking:()=>talk});
  r.play('a');
  r.tune.setLive(true);
  await r.pass(250);
  assert.equal(r.of('tune_clock').at(-1).playing,true);
  talk = true;
  await r.pass(250);
  assert.equal(r.of('tune_clock').at(-1).playing,false);
  r.tune.setLive(false);
  r.calls.length = 0;
  await r.pass(250); await r.event();
  assert.deepEqual(r.calls,[]);
});

test('沒有旋律、缺人聲、歌詞改過各有狀態；建立完成後自動接上', async () => {
  let reply = () => { throw Object.assign(Error('x'),{code:'PRACTICE_VOCALS_REQUIRED'}); };
  let built = 0;
  const r = rig({saved,load:async()=>reply(),prepare:async()=>{ built++; reply=()=>({status:'ready',guide:guide(hold(60,20))}); }});
  r.play('a');
  r.tune.setLive(true);
  await settle();
  assert.equal(r.tune.state().phase,'vocals');
  reply = () => ({status:'stale'});
  r.tune.refresh(); await settle();
  assert.equal(r.tune.state().phase,'stale');
  reply = () => { throw Object.assign(Error('x'),{code:'GUIDE_NOT_FOUND'}); };
  r.tune.refresh(); await settle();
  assert.equal(r.tune.state().phase,'missing');
  r.tune.build();
  assert.equal(r.tune.state().phase,'busy');
  await settle();
  assert.equal(built,1);
  assert.equal(r.tune.state().phase,'ready');
  assert.equal(r.of('tune_melody').length,1);
});

test('選擇存在這台電腦；直播中關閉會通知引擎並停止送位置', async () => {
  const r = rig({saved});
  r.play('a');
  r.tune.setLive(true);
  await r.pass(250);
  r.tune.setMode('heavy'); await settle();
  assert.equal(r.store.get('elitesand.vocal.tune.1'),'heavy');
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'heavy'});
  r.tune.setMode('nonsense');
  r.tune.setMode('off'); await settle();
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'off'});
  r.calls.length = 0;
  await r.pass(250);
  assert.deepEqual(r.calls,[]);
});

const currentEngine = {mode:'light',latencyMs:35,harmony:'off',focus:false,melody:1};
const readyKey = data => ({status:'ready',result:{tonicPc:9,mode:'minor',confidence:'high',modulation:false,...data}});

function withChoruses() {
  const lines = ['行雲匆匆','百川入海','靜聽風聲','沿路向西','月影如霜','暮色漸遠','山中小路',
    '破曉時分','忘憂草原','燈火闌珊','沿路向西','月影如霜','暮色漸遠','山中小路','雨過天晴']
    .map((text,i)=>({text,start:i*3,end:i*3+2.5}));
  lines[6].end = 21.3; // the next verse still wins at 21
  lines[14].start = 54;
  lines[14].end = 56;
  lines[13].end = 48; // longer than the visual section estimate
  return {status:'ready',guide:{...guide(hold(60,3000)),lyricOffsetMs:500,lines}};
}

test('副歌和聲隨耳機聽到的位置進出，保留尾音，跳播、講話、暫停不殘留', async () => {
  let talk = false;
  const r = rig({saved,load:async()=>withChoruses(),loadKey:async()=>readyKey(),talking:()=>talk,lag:()=>.08});
  r.player.outputLatencySeconds=.02;
  r.player.playbackRate=1.5;
  r.player.pitchShift=-3;
  r.play('a',9.13); // heard at 8.98
  r.tune.setLive(true);
  await settle();
  r.tune.observe(currentEngine);
  r.tune.setHarmony('chorus-upper');
  await settle();
  const expect = (key,status,running=true) => {
    const c = r.of('tune_clock').at(-1);
    assert.deepEqual([c.majorPc,c.melody,c.playing,c.key,c.rate],[key,1,running,-3,1.5]);
    assert.equal(r.tune.state().chorus,status);
  };
  expect(-1,'waiting');
  assert.equal(r.tune.state().majorPc,0);
  // Smaller than the ordinary 40 ms seek threshold. Don't wait for the timer.
  r.play('a',9.16); await r.event();
  expect(0,'active');
  const n = r.of('tune_clock').length;
  for(let i=0;i<10;i++) {
    r.tune.observe({...currentEngine,harmony:'upper'});
    await r.event();
  }
  assert.equal(r.of('tune_clock').length,n);
  r.play('a',11.92); await r.event(); // a short breath
  expect(0,'active');
  r.play('a',21.16); await r.event();
  expect(-1,'waiting');
  r.play('a',47.9); await r.event();
  expect(0,'active');
  r.play('a',48.2); await r.event();
  expect(-1,'waiting');
  r.play('a',12); await r.event();
  expect(0,'active');
  talk=true; await r.event();
  expect(-1,'',false);
  talk=false; await r.event();
  expect(0,'active');
  r.player.playing=false; await r.event();
  expect(-1,'',false);
  r.play('a',15); await r.event();
  expect(0,'active');
  await r.pass(1100); // player clock stopped reporting
  expect(-1,'',false);
  assert.deepEqual(r.of('set_tune'),[{mode:'light',harmony:'upper',focus:false}]);
  assert.equal(r.of('tune_melody').length,1);
});

test('副歌辨識不足時只修主唱，可隨時改回全曲和聲，調性失效時不和聲', async () => {
  const song=withChoruses();
  let key=readyKey();
  const r=rig({saved,load:async id=>id==='a'?song:{status:'ready',guide:guide(hold(60,1000))},loadKey:async()=>key});
  r.tune.setHarmony('chorus-lower');
  r.play('a',12);
  r.tune.setLive(true);
  await settle();
  r.tune.observe(currentEngine);
  await r.event();
  const latest=()=>r.of('tune_clock').at(-1);
  assert.equal(r.of('set_tune').at(-1).harmony,'lower');
  assert.equal(latest().majorPc,0);
  key=readyKey({modulation:true});
  r.tune.refresh(); await settle();
  assert.equal(latest().majorPc,-1);
  assert.equal(r.tune.state().chorus,'');
  key=readyKey();
  song.guide.lines.forEach((l,i)=>{ l.text=''; });
  r.play('b',11); await r.event();
  r.play('a',12); await r.event();
  for(const id of ['a','b']){
    r.play(id,12); await r.event();
    assert.equal(r.tune.state().chorus,'missing');
    assert.equal(latest().majorPc,-1);
    assert.ok(latest().melody && latest().playing);
    r.tune.setHarmony('lower'); await settle();
    assert.equal(latest().majorPc,0);
    r.tune.setHarmony('chorus-lower'); await settle();
    assert.equal(latest().majorPc,-1);
  }
  r.tune.setLive(false);
  assert.equal(r.tune.state().harmony,'off');
});

test('副歌和聲隨歌曲重新判斷，不沿用舊曲段落或遲到的旋律', async () => {
  let finish;
  const r=rig({saved,loadKey:async()=>readyKey(),load:async id=>{
    if (id==='slow') return new Promise(resolve=>{finish=resolve;});
    const song=withChoruses();
    if(id==='b') song.guide.lines.forEach(l=>{l.start+=10;l.end+=10;});
    return song;
  }});
  r.play('a',12);
  r.tune.setLive(true);
  await settle();
  r.tune.observe(currentEngine);
  r.tune.setHarmony('chorus-upper'); await settle();
  assert.equal(r.tune.state().chorus,'active');
  r.play('slow',12); await r.event();
  assert.equal(r.of('tune_clock').at(-1).majorPc,-1);
  r.play('b',12); await r.event();
  finish(withChoruses()); await settle();
  assert.equal(r.tune.state().chorus,'waiting');
  assert.equal(r.of('tune_clock').at(-1).majorPc,-1);
  r.play('b',23); await r.event();
  assert.equal(r.tune.state().chorus,'active');
  assert.equal(r.of('tune_clock').at(-1).melody,2);
});

test('和聲只讀取已分析的可靠調性，小調用關係大調，播放移調不重算', async () => {
  const keys = [];
  let response = readyKey();
  const r = rig({saved,loadKey:async id=>{ keys.push(id); return response; }});
  r.play('a');
  r.player.pitchShift = -2;
  r.tune.setLive(true);
  await settle();
  r.tune.observe(currentEngine);
  assert.equal(r.tune.state().harmony,'off');
  assert.equal(r.tune.state().focus,false);
  assert.deepEqual(keys,[]);
  r.tune.setHarmony('upper');
  await settle();
  const latest = () => r.of('tune_clock').at(-1);
  assert.deepEqual(keys,['a']);
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'light',harmony:'upper',focus:false});
  assert.deepEqual([latest().melody,latest().majorPc,latest().key],[1,0,-2]);
  r.player.pitchShift = 3;
  await r.event();
  assert.deepEqual([latest().majorPc,latest().key],[0,3]);
  r.tune.setHarmony('lower');
  await settle();
  assert.equal(r.of('set_tune').at(-1).harmony,'lower');
  assert.deepEqual(keys,['a'],'換和聲方向時沿用同一首調性');
  assert.equal(latest().majorPc,0);
  for (const bad of [{confidence:'low'},{confidence:'none'},{modulation:true},{modulation:null},{tonicPc:12},
    {tonicPc:-1},{tonicPc:3.5},{mode:'other'}]) {
    response = readyKey(bad);
    r.tune.refresh();
    await settle();
    assert.equal(latest().majorPc,-1,JSON.stringify(bad));
    assert.equal(latest().melody,1);
  }
  response = {status:'processing'};
  r.tune.refresh();
  await settle();
  response = readyKey({mode:'major',tonicPc:11});
  r.play('a',4);
  await r.pass(1500);
  assert.equal(r.tune.state().majorPc,11);
  assert.equal(latest().majorPc,11);
  r.tune.setHarmony('off');
  await settle();
  assert.equal(latest().majorPc,-1);
  assert.equal(r.of('tune_melody').length,1);
});

test('查調不擋主唱，快速換歌與重查時忽略舊回覆，關修音或關台就收掉和聲', async () => {
  const pending = [];
  const r = rig({saved,loadKey:id=>new Promise(resolve=>pending.push({id,resolve}))});
  r.play('a');
  r.tune.setLive(true);
  await settle();
  r.tune.observe(currentEngine);
  r.tune.setHarmony('lower');
  r.tune.setFocus(true);
  await r.pass(250);
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'light',harmony:'lower',focus:true});
  assert.deepEqual(r.of('tune_clock').at(-1),{melody:1,position:.25,rate:1,key:0,majorPc:-1,playing:true});
  r.play('b'); await r.event();
  r.play('a'); await r.event();
  assert.deepEqual(pending.map(p=>p.id),['a','b','a']);
  pending[2].resolve(readyKey({tonicPc:2,mode:'major'}));
  pending[1].resolve(readyKey());
  pending[0].resolve(readyKey());
  await settle();
  assert.equal(r.of('tune_clock').at(-1).majorPc,2);
  r.tune.refresh();
  r.tune.setMode('off');
  pending[3].resolve(readyKey());
  await settle();
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'off',harmony:'off',focus:false});
  assert.equal(r.tune.state().majorPc,-1);
  r.tune.setMode('heavy');
  await settle();
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'heavy',harmony:'off',focus:true});
  r.tune.setHarmony('upper');
  r.tune.setLive(false);
  assert.equal(r.tune.state().harmony,'off');
  const reopened = rig({saved:Object.fromEntries(r.store)}).tune.state();
  assert.deepEqual([reopened.mode,reopened.harmony,reopened.focus],['heavy','off',true]);
});

test('舊引擎只送既有欄位，升級後可恢復且不會因缺欄位反覆重送', async () => {
  const r = rig({saved,loadKey:async()=>readyKey()});
  r.tune.setHarmony('upper');
  r.tune.setFocus(true);
  r.play('a');
  r.tune.setLive(true);
  await settle();
  const legacy = {mode:'light',latencyMs:35,melody:1};
  for (let i=0;i<3;++i) r.tune.observe(legacy);
  await r.pass(250);
  assert.equal(r.tune.state().extrasSupported,false);
  assert.equal(r.tune.state().harmony,'off');
  assert.deepEqual(r.of('set_tune'),[]);
  assert.equal(Object.hasOwn(r.of('tune_clock').at(-1),'majorPc'),false);
  r.tune.setMode('heavy');
  await settle();
  assert.deepEqual(r.of('set_tune'),[{mode:'heavy'}]);
  r.tune.observe({...currentEngine,mode:'heavy'});
  await settle();
  assert.equal(r.tune.state().extrasSupported,true);
  assert.deepEqual(r.of('set_tune').at(-1),{mode:'heavy',harmony:'off',focus:true});
});

test('伴奏避讓只在引擎跟到目前旋律時續期，說話、暫停、換歌、逾時、關閉都釋放', async () => {
  const events = [];
  let talk = false, delay, fail = false, wrong = false, block = false;
  const r = rig({saved,talking:()=>talk,onFollowing:value=>events.push(value),replies:{
    tune_clock:({melody})=>{
      const report = {ok:!fail,result:{following:true,melody:wrong ? 99 : melody}};
      return block ? new Promise(resolve=>{ delay=()=>resolve(report); }) : report;
    }}});
  r.play('a');
  r.tune.setLive(true);
  await settle();
  r.tune.observe(currentEngine);
  assert.ok(!events.includes(true));
  r.tune.setFocus(true);
  await r.pass(200);
  await r.pass(200);
  assert.deepEqual(events.slice(-2),[true,true]);
  assert.equal(r.tune.state().following,true);
  talk = true; await r.pass(100);
  assert.equal(events.at(-1),false);
  talk = false; wrong = true; await r.pass(100);
  assert.equal(events.at(-1),false);
  wrong = false; fail = true; await r.pass(100);
  assert.equal(events.at(-1),false);
  fail = false; await r.pass(100);
  assert.equal(events.at(-1),true);
  block = true;
  await r.pass(100);
  r.player.playing = false;
  await r.event();
  assert.equal(events.at(-1),false);
  block = false;
  delay(); await settle();
  assert.equal(events.at(-1),false);
  r.play('b');
  await r.event();
  assert.equal(events.at(-1),true);
  r.tune.setFocus(false);
  assert.equal(events.at(-1),false);
  r.tune.setFocus(true);
  await r.pass(100);
  assert.equal(events.at(-1),true);
  r.tune.setLive(false);
  assert.equal(events.at(-1),false);
});
