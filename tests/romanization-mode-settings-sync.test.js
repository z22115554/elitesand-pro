'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source={socket:read('public/js/socket-client.js'), style:read('public/js/app-style-sync.js'), app:read('public/js/app.js'), phone:read('public/js/controller.js'), output:read('public/js/display.js'), server:read('server/routes/handlers/playback.js'), index:read('public/index.html'), toast:read('public/js/app-toast-utils.js')};
function cut(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j);}
function fixture() {
  const callbacks=new Map(), writes=[], packets=[], errors=[], clients=[];
  const playState={romanizationMode:'original', currentTrack:{id:'one',entryId:'queue-one'}};
  const sender={on:(ev,fn)=>callbacks.set(ev,fn),emit(){throw Error('unexpected private reply');}};
  const io={emit:(ev,d)=>{packets.push([ev,d]);for(const c of clients)if(c.online)c.rx(ev,d);}};
  vm.runInNewContext(cut(source.server,"  socket.on('romanization:mode',", '  // ─── 緊急隱藏'),{socket:sender,io,playState,log:{info(){},warn(){}},persistState(){writes.push(playState.romanizationMode);}});
  const modes=['original','both','xieyin','full'];
  function node() {
    const handlers={}; let value=''; return {writes:0,options:modes.map(value=>({value})),handlers,
      get value(){return value;},set value(v){value=v;this.writes++;},addEventListener(e,cb){handlers[e]=cb;},choose(v){
      const previous=this.value; this.value=v;
      if (this.value!==previous) { this.handlers.change?.({type:'change', target:this}); return true; }
      return false;
    }};
  }
  function client(initial) {
    const c={online:true,...initial};
    const fake={emit:(e,d)=>{assert.equal(e,'romanization:mode');callbacks.get(e)(d);},onAny(cb){c.rx=cb;}};
    const ctx=vm.createContext({socket:fake, isConnected:true, listeners:{}, console:{warn(){},error:err=>{assert.fail(String(err));}}, ...initial});
    const dispatch=source.socket.match(/socket\.onAny\(\(event, \.\.\.args\) => emit\(event, \.\.\.args\)\);/)[0];
    vm.runInContext(cut(source.socket,'  function send(event, data)', '  /**\n   * 發送事件（帶 callback')+
      cut(source.socket,'  function on(event, callback)', '  function connected()')+
      dispatch+'; SocketClient = {on, send};',ctx);
    Object.assign(c,{ctx,setOnline(on){c.online=on;ctx.isConnected=on;}});
    clients.push(c);
    return c;
  }
  const select=node(), hidden=node();
  const desktop=client({dom:{romanizationMode:select,btnRomanization:hidden},showToast:(msg,tone)=>errors.push([msg,tone])});
  vm.runInContext(cut(source.style,"  dom.romanizationMode.addEventListener", '  // OBS URL')+
    "\nSocketClient.on('state:sync', function (state) {\n"+cut(source.app,'    if (state.romanizationMode)', '    if (typeof state.emergencyHide')+'});\n'+
    source.toast.match(/  SocketClient\.on\('operation:error', .*?\);/)[0],desktop.ctx);
  const target={};
  const phoneButtons=modes.map(mode=>({dataset:{mode},classList:{remove(){if(target.mode===mode)delete target.mode;},add(){target.mode=mode;},toggle(_c,active){if(active)target.mode=mode;}},listeners:{},addEventListener(e,cb){this.listeners[e]=cb;}}));
  const phone=client({document:{querySelectorAll(sel){assert.equal(sel,'.ctrl-mode-btn');return phoneButtons;}}});
  vm.runInContext(cut(source.phone,"  document.querySelectorAll('.ctrl-mode-btn').forEach", '  // ═══════════════════════════════════════════')+
    cut(source.phone,"  SocketClient.on('romanization:mode'", "  SocketClient.on('lyric-settings:update'"),phone.ctx);
  const seen=[];const display=client({KaraokeEngine:{setRomanizationMode(mode){seen.push(mode);}}});
  vm.runInContext(cut(source.output,"  SocketClient.on('romanization:mode'", '  // ─── 緊急隱藏'),display.ctx);
  function statePush(to=desktop){to.rx('state:sync',{romanizationMode:playState.romanizationMode});}
  statePush();
  const choosePhone=mode=>phoneButtons.find(button=>button.dataset.mode===mode).listeners.click();
  return {desktop,select,phone,target,display,seen,choosePhone,statePush,packets,writes,errors,playState};
}
test('formal Classic settings has a native select, not the hidden cycling tool',()=>{
  const html=cut(source.index,'<div id="classic-only-display-mode">','<div class="switch-row">');
  assert.match(html,/<select id="romanization-mode"/);assert.match(html,/<button id="btn-romanization" hidden>/);
  for(const value of ['original','both','xieyin','full']) assert.match(html,new RegExp('<option value="'+value+'"'));
});
test('a changed display mode from the phone can be reverted in one desktop selection',()=>{
  const f=fixture();
  f.choosePhone('xieyin');
  assert.equal(f.playState.romanizationMode,'xieyin');assert.equal(f.target.mode,'xieyin');
  assert.deepEqual(f.seen,['xieyin']);assert.deepEqual(f.writes,['xieyin']);assert.equal(f.playState.currentTrack.id,'one');
  assert.equal(f.select.value,'xieyin','received authoritative mode should be reflected on the desktop');
  assert.equal(f.select.choose('original'),true);
  assert.equal(f.playState.romanizationMode,'original');assert.equal(f.seen.at(-1),'original');
});
test('ordinary direct desktop choice still makes one controlled server write, playback does not switch',()=>{
  const f=fixture();assert.equal(f.select.choose('full'),true);
  assert.deepEqual(f.writes,['full']);assert.deepEqual(f.seen,['full']);assert.equal(f.target.mode,'full');assert.equal(f.playState.currentTrack.entryId,'queue-one');
  f.statePush();assert.equal(f.select.value,'full');assert.equal(f.packets.length,1);
});
test('disconnected native change gives the existing visible not-sent error, and reconnect uses server truth without replay',()=>{
  const f=fixture();
  f.desktop.setOnline(false);
  assert.equal(f.select.choose('both'),true);
  assert.equal(f.select.value,'both');assert.equal(f.playState.romanizationMode,'original');
  assert.deepEqual(f.writes,[]);assert.deepEqual(f.errors,[['伺服器未連線，操作沒有送出','error']]);
  f.choosePhone('full');
  assert.equal(f.seen.at(-1),'full');assert.equal(f.select.value,'both');
  f.desktop.setOnline(true);f.statePush();
  assert.equal(f.select.value,'full');assert.deepEqual(f.writes,['full']);
});
test('a later full server snapshot contains the current wanted setting, and ordinary explicit changes still work',()=>{
  const f=fixture();f.choosePhone('xieyin');f.choosePhone('full');f.statePush();
  assert.equal(f.select.value,'full');assert.equal(f.seen.at(-1),'full');
  assert.equal(f.select.choose('both'),true);f.statePush();
  assert.equal(f.select.value,'both');assert.deepEqual(f.writes,['xieyin','full','both']);
});
test('an authoritative delta accepts each real option and maps the legacy value without sending',()=>{
  const f=fixture();
  for(const mode of ['both','xieyin','full','original']){
    f.choosePhone(mode);
    assert.equal(f.select.value,mode);
  }
  const prior=[...f.writes];
  f.desktop.rx('romanization:mode','romanized');
  assert.equal(f.select.value,'both');
  assert.deepEqual(f.writes,prior,'server delta never dispatches change or persists another mode');
});
test('an invalid or unchanged delta neither writes the native select nor triggers another request',()=>{
  const f=fixture();
  const count=f.select.writes;
  for(const mode of ['original','',null,undefined,{},'not-an-option'])f.desktop.rx('romanization:mode',mode);
  assert.equal(f.select.value,'original');
  assert.equal(f.select.writes,count);
  assert.deepEqual(f.writes,[]);assert.deepEqual(f.packets,[]);
});
