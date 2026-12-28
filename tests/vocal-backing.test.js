'use strict';
// 修音讓觀眾聽到的歌聲晚一點，伴奏要跟著晚。這裡會改到使用者的 OBS，所以重點是「一定還得回去」。
const test = require('node:test');
const assert = require('node:assert/strict');
const {create,candidates,isPanel} = require('../public/js/vocal-backing');

const settle = async () => { for (let i=0;i<200;i++) await Promise.resolve(); };
const PANEL = '聲嶼 Elitesand Pro 控制面板:Chrome_WidgetWin_1:Elitesand Pro.exe';
const app = (name,offset=0,extra={}) => ({name,kind:'wasapi_process_output_capture',window:PANEL,offset,...extra});
const desktop = (name,offset=0,extra={}) => ({name,kind:'wasapi_output_capture',offset,...extra});

function fakeObs(...inputs) {
  const obs = {up:true,inputs,writes:[],requests:0,before:null,slot:null,full:false};
  // 真的 OBS：偏移從 0 改走時只有數字變，聲音要等「上一次的值」不是 0 才會跟著動
  obs.play = () => { for (const i of obs.inputs) { i.last ??= i.offset; i.heard ??= i.offset; if (i.offset !== i.last) { if (i.last !== 0) i.heard = i.offset; i.last = i.offset; } } };
  obs.play();
  obs.get = name => inputs.find(i => i.name === name);
  obs.request = async (type,data) => {
    obs.requests++;
    if (!obs.up) throw Error('offline');
    if (type === 'GetSourceFilterKindList') return {sourceFilterKinds:[]};
    if (type === 'GetInputList') return {inputs:obs.inputs.map(i => ({inputUuid:'id-'+i.name,inputName:i.name,inputKind:i.kind,unversionedInputKind:i.kind}))};
    if (type === 'GetPersistentData') return {slotValue:JSON.parse(obs.slot)};
    if (type === 'SetPersistentData') { if (obs.full) throw Error('disk full'); obs.slot = JSON.stringify(data.slotValue); return {}; }
    const i = obs.inputs.find(x => 'id-'+x.name === data.inputUuid);
    if (!i) throw Object.assign(Error('missing'),{code:600});
    if (type === 'GetInputSettings') return {inputSettings:{window:i.window}};
    if (type === 'GetInputMute') return {inputMuted:!!i.muted};
    if (type === 'GetInputAudioSyncOffset') return {inputAudioSyncOffset:i.offset};
    assert.equal(type,'SetInputAudioSyncOffset');
    const value = data.inputAudioSyncOffset;
    assert.ok(value >= -950 && value <= 20000,'OBS 會拒絕 '+value);
    if (obs.before) obs.before(i,value);
    if (value !== 1) obs.writes.push([i.name,value]); // 1 是讓 OBS 真的生效的過渡值
    i.offset = value;
    return {};
  };
  return obs;
}
function rig(obs,{own=false}={}) {
  const timers = new Map();
  let id = 0;
  const dual = {on:own,playing:true,sent:[]};
  const b = create({
    request:obs.request,connected:()=>obs.up,
    dual:{enabled:()=>dual.on,active:()=>dual.playing,set:ms=>{ if (dual.sent.at(-1)!==ms) dual.sent.push(ms); }},
    pause:async()=>obs.play(),later:(fn,ms)=>{ timers.set(++id,{fn,ms}); return id; },cancel:t=>timers.delete(t),
  });
  return {b,dual,timers,
    journal:()=>JSON.parse(obs.slot)?.journal ?? [],
    async go(ms,onAir=true) { b.update(ms,onAir); await settle(); obs.play(); },
    async pass(ms) { for (const [t,x] of [...timers]) if (x.ms===ms) { timers.delete(t); x.fn(); } await settle(); obs.play(); },
    async off() { b.update(0,false); await settle(); await this.pass(2500); }};
}


function filterObs(offset=20) {
  const obs = fakeObs(desktop('桌面',offset));
  const sourceUuid = 'id-桌面', original = obs.request;
  obs.filters=[];
  obs.pulses=[];
  obs.request=async(type,data)=>{
    if (type==='GetSourceFilterKindList') return {sourceFilterKinds:['elitesand_backing_delay']};
    if (!type.includes('SourceFilter')) return original(type,data);
    assert.equal(data.sourceUuid,sourceUuid);
    if (type==='GetSourceFilterList') return {filters:obs.filters};
    if (type==='CreateSourceFilter') {
      if (obs.rejectCreate) throw Error('unavailable');
      assert.equal(data.filterSettings.target_uuid,sourceUuid);
      assert.equal(data.filterKind,'elitesand_backing_delay');
      assert.equal(obs.filters.length,0);
      obs.filters.push({...data,filterEnabled:true});
      if (obs.hold) await obs.hold.promise;
      return {};
    }
    assert.equal(data.filterName,obs.filters[0]?.filterName);
    if (type==='SetSourceFilterSettings') {
      assert.equal(data.overlay,true);
      obs.pulses.push(data.filterSettings.delay_ms);
    } else {
      assert.equal(type,'RemoveSourceFilter');
      assert.equal(obs.pulses.at(-1),0);
      obs.filters=[];
    }
    return {};
  };
  return obs;
}

test('新版 OBS 只用伴奏濾鏡，續期不累加，關修音與自己調過的偏移互不干涉',async()=>{
  for (const base of [0,20,-35]) {
    const obs=filterObs(base), r=rig(obs);
    await r.go(35,false);
    assert.deepEqual(obs.pulses,[]);
    await r.go(35);
    assert.equal(r.b.state().way,'obs');
    assert.equal(obs.get('桌面').offset,base);
    obs.get('桌面').offset=71;
    await r.pass(2000);
    assert.deepEqual(obs.pulses,[35,35]);
    await r.go(0,true);
    assert.deepEqual(obs.pulses,[35,35,0]);
    assert.equal(obs.filters.length,0);
    assert.equal(obs.get('桌面').offset,71);
    assert.deepEqual(obs.writes,[]);
    assert.deepEqual(r.journal(),[]);
  }
});

test('OBS 重新連線沿用同一個濾鏡，切雙路時卸下，切回只補一次',async()=>{
  const obs=filterObs(), r=rig(obs);
  await r.go(35);
  r.b.refresh(true); await settle();
  assert.equal(obs.filters.length,1);
  r.dual.on=true;await r.go(35);
  assert.equal(r.dual.sent.at(-1),35);
  assert.equal(obs.filters.length,0);
  r.dual.on=false;await r.go(35);
  assert.equal(r.dual.sent.at(-1),0);
  assert.equal(obs.filters.length,1);
  r.b.leave();await settle();
  assert.equal(obs.pulses.at(-1),0);
  const next=rig(obs);
  next.b.refresh(true);await settle();
  assert.equal(obs.filters.length,0);
  assert.deepEqual(next.journal(),[]);
  assert.deepEqual(obs.writes,[]);
});

test('遲到的建立回應、同名其他濾鏡、使用者停用及建立失敗都不強制改偏移',async()=>{
  const obs=filterObs(),r=rig(obs);
  obs.hold=Promise.withResolvers();
  await r.go(35);assert.equal(obs.filters.length,1);
  await r.go(0,true);
  obs.hold.resolve();await settle();
  assert(!obs.pulses.includes(35));
  assert.equal(obs.filters.length,0);
  const other=filterObs(), q=rig(other);
  other.filters.push({filterName:'Elitesand Pro · 35 ms',filterKind:'gain_filter',filterSettings:{}});
  await q.go(35);
  assert.equal(q.b.state().way,'manual');
  assert.deepEqual(other.pulses,[]);
  assert.equal(other.filters.length,1);
  assert.deepEqual(other.writes,[]);
  const bad=filterObs(), z=rig(bad);bad.rejectCreate=true;
  await z.go(35);
  assert.equal(z.b.state().way,'manual');
  assert.deepEqual(bad.writes,[]);
  bad.rejectCreate=false;await z.pass(2000);
  assert.equal(bad.filters.length,1);
  bad.filters[0].filterEnabled=false;
  await z.pass(2000);
  assert.equal(z.b.state().way,'manual');
  assert.deepEqual(bad.pulses,[35]);
});

test('舊外掛還原負偏移期間中斷，重開後不再次扣除',async()=>{
  const obs=fakeObs(desktop('桌面',-35)),r=rig(obs);
  await r.go(35);
  obs.before=(_,ms)=>{if(ms===-35){obs.before=null;throw Error('gone')}};
  await r.off();
  assert.equal(obs.get('桌面').offset,1);
  const again=rig(obs);
  again.b.refresh(true);await settle();
  assert.equal(obs.get('桌面').offset,-35);
  assert.deepEqual(again.journal(),[]);
});

test('只認得聲嶼自己的視窗', () => {
  assert.ok(isPanel(PANEL));
  assert.ok(isPanel('Elitesand Pro Control Panel:Chrome_WidgetWin_1:electron.exe'));
  assert.ok(!isPanel('Elitesand Pro - YouTube:Chrome_WidgetWin_1:chrome.exe'));
  assert.ok(!isPanel('Other#3A app:Chrome_WidgetWin_1:electron.exe'));
  assert.ok(!isPanel(undefined));
  const [a,d,m] = [{id:1,app:true},{id:2,app:false},{id:3,app:false,muted:true}];
  assert.deepEqual(candidates([a,d]),[a]);
  assert.deepEqual(candidates([{...a,muted:true},d,m]),[d],'靜音的來源觀眾聽不到');
  assert.deepEqual(candidates([m]),[m]);
});

test('OBS：在原本的偏移上加，關掉修音就回到原值，其他來源不碰', async () => {
  const obs = fakeObs(app('伴奏',120),desktop('桌面',0),{name:'麥克風',kind:'wasapi_input_capture',offset:0});
  const r = rig(obs);
  await r.go(35);
  assert.deepEqual(obs.writes,[['伴奏',155]]);
  assert.deepEqual([r.b.state().way,r.b.state().names,r.b.state().shared],['obs',['伴奏'],false]);
  await r.go(35); await r.pass(15000);
  assert.equal(obs.writes.length,1,'沒有變化就不重寫，重寫會讓觀眾聽到跳動');
  await r.off();
  assert.deepEqual(obs.writes,[['伴奏',155],['伴奏',120]]);
  assert.deepEqual(r.journal(),[]);
  assert.equal(r.b.state().way,'none');
});

test('原值是 0 時，聲音要真的跟著晚，不能只有數字變', async () => {
  for (const base of [0,-35,60]) {
    const obs = fakeObs(desktop('桌面',base)), r = rig(obs);
    await r.go(35);
    assert.equal(obs.get('桌面').heard,base+35);
    await r.off();
    assert.deepEqual([obs.get('桌面').heard,obs.get('桌面').offset],[base,base]);
  }
  // 停在過渡值就被關掉，也要回到 0
  const obs = fakeObs(desktop('桌面',0)), r = rig(obs);
  obs.before = (i,value) => { if (value === 35) { obs.before = null; throw Error('gone'); } };
  await r.go(35);
  assert.equal(obs.get('桌面').offset,1);
  rig(obs).b.refresh(true); await settle();
  assert.equal(obs.get('桌面').offset,0);
});

test('歌聲還沒真的送到觀眾前不動 OBS；引擎短暫重啟不來回跳', async () => {
  const obs = fakeObs(desktop('桌面',0)), r = rig(obs);
  await r.go(35,false);
  assert.deepEqual([r.b.state().way,r.b.state().live,obs.writes.length],['obs',false,0]);
  await r.go(35);
  assert.equal(r.b.state().shared,true);
  await r.go(0,false); await r.go(35,false); await r.go(35);
  await r.pass(2500);
  assert.deepEqual(obs.writes,[['桌面',35]]);
  await r.go(0,false); await r.pass(2500);
  assert.equal(obs.get('桌面').offset,0);
});

test('完全沒用到修音時，連上 OBS 只查一次有沒有要還原的', async () => {
  const obs = fakeObs(desktop('桌面')), r = rig(obs);
  await r.go(0,false); r.b.refresh(true); await settle(); r.b.leave(); await settle();
  assert.equal(obs.requests,1);
  await r.pass(15000);
  assert.equal(obs.requests,1);
  assert.equal(r.timers.size,0);
});

test('多個桌面音訊要使用者選一次並記住；選「都不是」就完全不動', async () => {
  const obs = fakeObs(desktop('喇叭',10),desktop('耳機',20)), r = rig(obs);
  await r.go(35);
  assert.equal(r.b.state().way,'choose');
  assert.deepEqual(r.b.state().options.map(o=>o.name),['喇叭','耳機']);
  assert.equal(obs.writes.length,0);
  r.b.choose('id-耳機'); await settle();
  assert.deepEqual(obs.writes,[['耳機',55]]);
  r.b.choose('id-喇叭'); await settle();
  assert.deepEqual([obs.get('喇叭').offset,obs.get('耳機').offset],[45,20]);
  await r.off();
  const later = rig(obs);
  await later.go(35);
  assert.deepEqual([obs.get('喇叭').offset,obs.get('耳機').offset],[45,20]);
  later.b.choose('none'); await settle();
  assert.deepEqual([later.b.state().way,obs.get('喇叭').offset],['manual',10]);
  obs.get('耳機').muted = true;
  await later.pass(15000);
  assert.deepEqual([obs.get('喇叭').offset,later.b.state().options.length],[10,1],'剩一個也尊重「都不是」，並留著選單');
});

test('聲嶼被強制關掉：下次連上 OBS 就還原，不管停在哪一步', async () => {
  // 寫入前當掉、寫入後當掉、還原前當掉、還原後當掉
  for (const step of ['before-set','after-set','before-undo','after-undo']) {
    const obs = fakeObs(desktop('桌面',80)), first = rig(obs);
    let frozen = null;
    const freeze = () => { frozen = obs.slot; };
    const die = when => { obs.before = (i,value) => { obs.before = null; if (when==='after') i.offset = value; freeze(); throw Error('gone'); }; };
    if (step==='before-set') die('before');
    if (step==='after-set') die('after');
    await first.go(35);
    if (step==='before-undo') die('before');
    if (step==='after-undo') die('after');
    if (step.endsWith('undo')) await first.off();
    assert.ok(frozen,step);
    obs.slot = frozen;
    const next = rig(obs);
    next.b.refresh(true); await settle();
    assert.equal(obs.get('桌面').offset,80,step);
    assert.deepEqual(next.journal(),[],step);
  }
});

test('正常關閉時當場還原，下次啟動不會多扣一次', async () => {
  const obs = fakeObs(desktop('桌面',80)), r = rig(obs);
  await r.go(35);
  r.b.leave(); await settle();
  assert.equal(obs.get('桌面').offset,80);
  await r.go(35,false); await r.go(35); await r.go(0,false);
  assert.equal(obs.get('桌面').offset,80,'結束途中引擎停下，不可又加回去');
  await r.go(35);
  await r.pass(15000);
  assert.equal(obs.get('桌面').offset,115,'沒有真的關閉就繼續對齊');
  r.b.leave(); await settle();
  const next = rig(obs);
  next.b.refresh(true); await settle();
  assert.deepEqual([obs.get('桌面').offset,next.journal()],[80,[]]);
  // 關閉那一刻的指令沒送到，也要能補還原
  const again = rig(obs);
  await again.go(35);
  obs.before = () => { obs.before = null; throw Error('socket closed'); };
  again.b.leave(); await settle();
  assert.equal(obs.get('桌面').offset,115);
  const last = rig(obs);
  last.b.refresh(true); await settle();
  assert.deepEqual([obs.get('桌面').offset,last.journal()],[80,[]]);
});

test('補償期間使用者自己改了偏移：保留他的調整，不蓋回舊值', async () => {
  const obs = fakeObs(desktop('桌面',0)), r = rig(obs);
  await r.go(35);
  obs.get('桌面').offset = 95;
  await r.pass(15000);
  r.b.leave(); await settle();
  assert.equal(obs.get('桌面').offset,95,'關閉時不確定就留給下次處理');
  await r.pass(15000);
  await r.off();
  assert.equal(obs.get('桌面').offset,60);
  for (const [base,value] of [[50,50],[50,0]]) {
    const o = fakeObs(desktop('桌面',base)), q = rig(o);
    await q.go(35);
    o.get('桌面').offset = value;
    await q.pass(15000);
    assert.equal(o.get('桌面').offset,value,'使用者拿掉後不再加回去');
    await q.off();
    assert.equal(o.get('桌面').offset,value);
    assert.deepEqual(q.journal(),[]);
  }
});

test('OBS 斷線、沒存檔就重開、換場景集合', async () => {
  const obs = fakeObs(desktop('桌面',40)), r = rig(obs);
  await r.go(35);
  obs.up = false; r.b.refresh(false); await settle();
  assert.equal(r.b.state().way,'offline');
  obs.get('桌面').offset = 40;
  obs.up = true; r.b.refresh(true); await settle();
  assert.equal(obs.get('桌面').offset,75,'重開後沒了就補回來');
  const kept = obs.inputs;
  obs.inputs = [desktop('另一套',5)];
  await r.pass(15000);
  assert.equal(obs.inputs[0].offset,40);
  assert.equal(r.journal().length,2,'不在目前場景集合的來源，紀錄要留著');
  await r.off();
  assert.equal(obs.inputs[0].offset,5);
  obs.inputs = kept;
  r.b.refresh(true); await settle();
  assert.deepEqual([obs.get('桌面').offset,r.journal()],[40,[]]);
});

test('雙路輸出只走聲嶼自己的觀眾路，切換時兩邊不會同時延後', async () => {
  const obs = fakeObs(desktop('桌面',0)), r = rig(obs,{own:true});
  await r.go(35);
  assert.deepEqual([r.dual.sent.at(-1),obs.writes.length,r.b.state().way],[35,0,'dual']);
  r.dual.playing = false; await r.go(35);
  assert.equal(r.b.state().way,'manual','這首歌退回單路時不可說已對齊');
  r.dual.on = false; await r.go(35);
  assert.deepEqual([r.dual.sent.at(-1),obs.get('桌面').offset],[0,35]);
  r.dual.on = r.dual.playing = true; await r.go(35);
  assert.deepEqual([r.dual.sent.at(-1),obs.get('桌面').offset],[35,0]);
  await r.off();
  assert.equal(r.dual.sent.at(-1),0);
});

test('接近上限、讀不到或存不了紀錄時都不會亂寫', async () => {
  const high = fakeObs(desktop('桌面',19990)), r = rig(high);
  await r.go(35); await r.off();
  assert.deepEqual(high.writes,[['桌面',20000],['桌面',19990]]);
  const obs = fakeObs(desktop('桌面',0)), f = rig(obs);
  obs.full = true;
  await f.go(35);
  assert.deepEqual([obs.writes.length,f.b.state().way],[0,'manual']);
  obs.full = false;
  await f.pass(15000);
  assert.deepEqual([obs.writes,f.b.state().way],[[['桌面',35]],'obs'],'恢復後自己補上');
  const none = fakeObs({name:'瀏覽器',kind:'browser_source',offset:0}), q = rig(none);
  await q.go(35);
  assert.deepEqual([none.writes.length,q.b.state().way],[0,'manual']);
});
