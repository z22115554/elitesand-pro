'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {STEPS,view,blocked,absent} = require('../public/js/vocal-setup');

const ready = {code:'ready',scene:'直播',bridge:'ok',backup:'signal'};
const base = {plugin:'absent',running:false,mic:'',mics:[],tones:[],obs:{code:'offline'}};
const at = change => view({...base,...change});

test('每次只給一步，主鈕就是下一步，順序是先裝外掛再開 OBS',()=>{
  assert.deepEqual(STEPS,['plugin','voice','obs','send']);
  assert.equal(at({}).step,'plugin');
  assert.equal(at({}).main.id,'install');
  assert.match(at({}).text,/完全關閉 OBS/);
  const voice = at({plugin:'installed'});
  assert.equal(voice.step,'voice');
  assert.deepEqual([voice.main.id,voice.main.disabled],['start',true]);
  assert.equal(at({plugin:'installed',mic:'m'}).main.disabled,false);
  const on = {plugin:'installed',mic:'m',running:true};
  assert.equal(at({...on}).main.disabled,true);
  assert.deepEqual([at({...on,heard:true}).main.id,at({...on,heard:true}).main.disabled],['voice',false]);
  const open = at({...on,voiceOk:true});
  assert.deepEqual([open.step,open.main.disabled],['obs',true]);
  assert.equal(at({...on,voiceOk:true,obs:{...ready,bridge:'missing'},canWire:true}).main.id,'wire');
  const send = {...on,voiceOk:true,obs:ready,linked:true};
  assert.deepEqual([at(send).step,at(send).main.id,at(send).main.disabled],['send','send',false]);
  assert.equal(at({...send,linked:false}).main.disabled,true);
  assert.equal(at({...send,armed:true}).main.disabled,true);
  assert.equal(at({...send,armed:true,onAir:true}).main.id,'finish');
});

test('舊外掛可以更新或先用，已在運作的可攜版不會被叫去安裝',()=>{
  assert.match(at({plugin:'different'}).text,/舊版/);
  assert.equal(at({plugin:'different'}).alt.id,'keep');
  assert.equal(at({plugin:'different',keepOld:true}).step,'voice');
  assert.equal(at({plugin:'absent',obs:ready}).step,'voice');
  // 使用者自己按了更新：就算 OBS 正連著也要停在這一步。
  assert.equal(at({plugin:'different',updating:true,wasOld:true,obs:ready}).step,'plugin');
  const open = at({plugin:'obs_open',updating:true,wasOld:true,obs:ready});
  assert.ok(open.alert);
  assert.match(open.text,/還開著/);
  assert.equal(open.alt.id,'keep');
  assert.equal(at({plugin:'absent',updating:true,wasOld:true,legacy:true,obs:ready}).main.id,'manual');
});

test('失敗、沒聲音與場景問題都說明原因，並留一個能按的動作',()=>{
  for (const plugin of ['verify_failed','install_failed','missing','unavailable']) {
    const v = at({plugin});
    assert.ok(v.alert && v.text && !v.main.disabled,plugin);
  }
  assert.equal(at({plugin:'installed',scanError:'無法列出'}).main.id,'scan');
  const quiet = at({plugin:'installed',mic:'m',running:true,quiet:true});
  assert.ok(quiet.alert);
  assert.equal(quiet.alt.id,'stop');
  const on = {plugin:'installed',mic:'m',running:true,voiceOk:true};
  for (const code of ['multiple','no_scene','changed','outdated','live']) assert.ok(at({...on,obs:{code}}).text,code);
  assert.equal(at({...on,obs:{...ready,bridge:'conflict'}}).main.id,'check');
});

test('場景沒加聲嶼人聲時說出是哪個場景，並直接給加入的按鈕',()=>{
  const on = {plugin:'installed',mic:'m',running:true,voiceOk:true};
  const away = {...ready,scene:'遊戲',bridge:'inactive',here:'off',multi:true};
  const add = at({...on,obs:away,canAdd:true,scenes:true});
  assert.deepEqual([add.step,add.main.id,add.main.label,add.scenes],['obs','add','加到這個場景',true]);
  assert.match(add.text,/「遊戲」還沒加/);
  assert.equal(at({...on,obs:away,canAdd:true,more:2}).main.label,'加到勾選的場景');
  // 使用者在 OBS 自己關掉的，不替他打開。
  const hidden = {...away,here:'hidden'};
  assert.equal(at({...on,obs:hidden}).main.id,'check');
  assert.match(absent(hidden).text,/眼睛/);
  assert.equal(absent(hidden).go,undefined);
  // 舊外掛分不出沒加還是關掉，但知道觀眾聽不到，請使用者更新。
  const older = {...ready,scene:'遊戲',bridge:'inactive'};
  assert.equal(at({...on,obs:older}).main.id,'renew');
  assert.match(absent(older).text,/更新外掛後/);
  assert.ok(!at({...on,obs:{...ready,bridge:'missing'},canWire:true}).scenes);
});

test('送不出去時寫明原因；正常或處理中的狀態不佔畫面',()=>{
  assert.match(blocked('noObs','absent').text,/還沒裝/);
  assert.match(blocked('noObs','installed').text,/還沒接上/);
  for (const key of ['noBackup','mismatch','multipleSources','muted','locked']) assert.ok(blocked(key).text,key);
  for (const key of ['active','stable','pause','idle','bypass','released']) assert.equal(blocked(key),null,key);
});
