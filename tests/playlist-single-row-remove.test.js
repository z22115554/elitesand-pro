'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const {createRequire}=require('node:module');
const file = p => path.join(__dirname,'..',p);
const read = p => fs.readFileSync(file(p),'utf8');
const pl=read('public/js/app-playlist.js');
const appSource=pl.slice(pl.includes('  const pendingPlaylistRowRemovals') ? pl.indexOf('  const pendingPlaylistRowRemovals') : pl.indexOf('  async function removeTrack'),pl.indexOf('  // ── 清單搜尋'));
const rows=()=>[{id:'duplicate',entryId:'a',title:'A'},{id:'duplicate',entryId:'b',title:'B'},{id:'other',entryId:'c',title:'C'}];
const ids=list=>Array.from(list,x=>x.entryId);

function frontend({current=1, playlist=rows(), online=true, confirm=()=>true, canLoad=()=>true}={}){
  const sent=[], toasts=[], actions=[], warnings=[];
  const state={playlist,currentTrackIndex:current};
  const ctx=vm.createContext({
    window:{PanelConfirm:{request:confirm}}, t:key=>key,
    state, renderPlaylist:()=>actions.push(['render']),
    console:{warn:(...a)=>warnings.push(a)},
    AppShared:{
      showToast:(...a)=>toasts.push(a),
      playTrack:i=>{
        actions.push(['play',i]);
        if (!canLoad(state.playlist[i])) return false;
        state.currentTrackIndex=i;
      },
      stopPlayback:()=>actions.push(['stop']),
    },
    SocketClient:{connected:()=>online,sendWithCallback:(...a)=>{sent.push(a);if(!online)a[2](null,{code:'DISCONNECTED'});}},
  });
  vm.runInContext(appSource,ctx,{filename:'app-playlist.js'});
  return {state, sent, toasts, actions, warnings, remove:i=>ctx.removeTrack(i),
    sync(list,index){state.playlist=list;state.currentTrackIndex=index;}};
}

const src='server/routes/handlers/playlist.js';
function backend({current='b'}={}){
  const requireReal=createRequire(file(src));
  const routes=new Map(), events=[], m={exports:{}}, state={playlist:rows()};
  state.currentTrack=typeof current==='string'?state.playlist.find(t=>t.entryId===current):current;
  vm.runInNewContext(read(src),{module:m,require(name){
    if(name.endsWith('/logger'))return{createLogger:()=>({info(){},warn(){}})};
    if(name.endsWith('/socket-broadcast'))return{emitToAccessRooms(io,event,control,view){events.push([event,ids(control),ids(view)]);}};
    if(name.includes('/services/'))return{};
    return requireReal(name);
  }});
  m.exports({}, {on:(name,fn)=>routes.set(name,fn)},{
    playState:state,getPublicPlaylist:()=>state.playlist,getReadOnlyPlaylist:()=>[],
    emitSetlist:()=>events.push(['setlist:update']),broadcastState:()=>events.push(['state:sync']),
    persistState:()=>events.push(['persist']),reconcilePlaybackProgress:()=>events.push(['reconcile']),
  },{onPlaylistChanged:()=>events.push(['catalog'])});
  return {state,events, routes, remove(entryId){
    let ack;
    assert.ok(routes.has('playlist:remove-row'));
    routes.get('playlist:remove-row')({entryId},x=>{ack=JSON.parse(JSON.stringify(x));events.push(['ack']);});
    return ack;
  }};
}

test('non-current removal sends only the selected row; a late result cannot revert a fresh snapshot',async()=>{
  const f=frontend(); await f.remove(0);
  const [event,data,ack,options]=f.sent[0];
  const preview = ids(f.state.playlist), actions = f.actions.slice();
  const fresh=[{id:'new',entryId:'d'},rows()[1]]; f.sync(fresh,0);
  ack(null,{code:'TIMEOUT'});
  assert.equal(f.state.playlist,fresh);
  assert.equal(f.state.currentTrackIndex,0);
  assert.equal(event,'playlist:remove-row');
  assert.deepEqual(Object.keys(data),['entryId']);
  assert.equal(data.entryId,'a');
  assert.equal(options.reportTransportError,false);
  assert.deepEqual(preview,['a','b','c']);
  assert.deepEqual(actions,[]);
  assert.deepEqual(f.toasts,[['playlist.removeRow.unconfirmed','warning']]);
  assert.equal(f.sent.length,1);
});

test('server removes exactly one stable row against its latest state and does not expose a list in the ACK',()=>{
  const f=backend();
  f.state.playlist.unshift({id:'new',entryId:'d'});
  const active=f.state.currentTrack;
  assert.deepEqual(f.remove('a'),{ok:true});
  assert.deepEqual(ids(f.state.playlist),['d','b','c']);
  assert.equal(f.state.currentTrack,active);
  assert.deepEqual(f.events,[['reconcile'],['playlist:update',['d','b','c'],[]],['catalog'],['setlist:update'],['state:sync'],['persist'],['ack']]);
});

test('a row that became current, a missing row or invalid ID is not removed or broadcast',()=>{
  const fixtures=[['a','a','PLAYLIST_ROW_CURRENT'],[{id:'duplicate'},'a','PLAYLIST_ROW_CURRENT'],
    ['b','gone','PLAYLIST_ROW_MISSING'],['b',null,'PLAYLIST_ROW_INVALID']];
  for(const [current,target,code] of fixtures){
    const f=backend({current});
    assert.deepEqual(f.remove(target),{ok:false,code});
    assert.deepEqual(ids(f.state.playlist),['a','b','c']);
    assert.deepEqual(f.events,[['ack']]);
  }
});

test('two clicks on the same pending row are not sent twice; outcomes are explicit and logs contain no raw error',async()=>{
  const f=frontend(); await f.remove(0); await f.remove(0);
  assert.equal(f.sent.length,1);
  f.sent[0][2]({ok:false,code:'PLAYLIST_ROW_CURRENT',error:'raw input'});
  await f.remove(0);
  f.sent[1][2]({ok:false,code:'PLAYLIST_ROW_MISSING'});
  await f.remove(0);
  f.sent[2][2]({ok:false,error:'raw input'});
  assert.deepEqual(f.toasts,['becameCurrent','missing','rejected'].map(k=>['playlist.removeRow.'+k,'warning']));
  assert.deepEqual(f.warnings,['becameCurrent','missing','rejected'].map(k=>['[PlaylistRemoveRow]',k]));
});

test('offline does not remove or resume anything in the desktop queue',async()=>{
  const f=frontend({online:false}), before=f.state.playlist;
  await f.remove(0);
  assert.equal(f.state.playlist,before);
  assert.deepEqual(ids(before),['a','b','c']);
  assert.equal(f.state.currentTrackIndex,1);
  assert.deepEqual(f.actions,[]);
  assert.deepEqual(f.toasts,[['playlist.removeRow.notSent','warning']]);
});

test('cancel and moving the target during confirmation never act on a different row',async()=>{
  const f=frontend({confirm:()=>false}); await f.remove(0); assert.deepEqual(f.sent,[]);
  let approve; const moved=frontend({confirm:()=>new Promise(r=>{approve=r;})});
  const pending=moved.remove(0);
  const [a,b,c]=rows(); moved.sync([b,c,a],0); approve(true); await pending;
  assert.equal(moved.sent[0][1].entryId,'a');
});

test('existing current-song and legacy entry-less paths stay unchanged',async()=>{
  const current=frontend(); await current.remove(1);
  assert.deepEqual(current.actions,[['play',1],['render']]);
  assert.equal(current.sent[0][0],'playlist:update');
  assert.deepEqual(ids(current.state.playlist),['a','c']);
  const lone=frontend({playlist:[rows()[0]],current:0});await lone.remove(0);
  assert.deepEqual(lone.actions,[['stop'],['render']]);
  assert.equal(lone.sent[0][0],'playlist:update');
  const legacy=frontend({playlist:[{id:'a'},rows()[1]],current:1});await legacy.remove(0);
  assert.deepEqual(legacy.actions,[['render']]);
  assert.equal(legacy.sent[0][0],'playlist:update');
});

test('removing the current song retires its audio if the next or preceding row is missing',async()=>{
  for(const current of [0,2]) for(const audioRecovery of ['reimport','redownload']){
    const playlist=rows();
    Object.assign(playlist[1],{audioMissing:true,audioRecovery});
    const panel=frontend({playlist,current,canLoad:track=>!track.audioMissing});
    await panel.remove(current);
    assert.deepEqual(panel.actions,[['play',current===0?0:1],['stop'],['render']]);
    assert.equal(panel.state.currentTrackIndex,-1);
    assert.equal(panel.sent.length,1);
    const [event,queue,ack]=panel.sent[0];
    assert.equal(event,'playlist:update');
    assert.deepEqual(ids(queue),current===0?['b','c']:['a','b']);
    ack(null,{code:'TIMEOUT'});
    assert.equal(panel.state.currentTrackIndex,-1);
    assert.equal(panel.actions.length,3);
  }
});

test('a missing row that did load or an unrelated refusal does not add a stop',async()=>{
  for(const missing of [true,false]){
    const playlist=rows();
    playlist[1].audioMissing=missing;
    const panel=frontend({playlist,current:0,canLoad:()=>missing});
    await panel.remove(0);
    assert.deepEqual(panel.actions,[['play',0],['render']]);
  }
});

test('older playlist:remove callers keep entry ID and track ID semantics',()=>{
  const f=backend();f.routes.get('playlist:remove')({entryId:'a'});
  assert.deepEqual(ids(f.state.playlist),['b','c']);
  const g=backend();g.routes.get('playlist:remove')('duplicate');
  assert.deepEqual(ids(g.state.playlist),['c']);
});

test('new row removal stays behind the existing control-socket gate and all five UI languages exist',()=>{
  const sock=read('server/routes/socket-handler.js');
  const allow=sock.slice(sock.indexOf('const READ_ONLY_EVENTS'),sock.indexOf('const FONT_PROBE_REPORT_MIN_INTERVAL'));
  assert.doesNotMatch(allow,/playlist:remove-row/);
  assert.match(sock,/if \(!socket\.readOnly\) \{\s*registerPlaybackHandlers[\s\S]*?registerPlaylistHandlers/);
  const i18n=read('public/js/i18n.js');
  for(const k of ['notSent','unconfirmed','missing','becameCurrent','rejected']){
    const line=i18n.split('\n').find(l=>l.includes("'playlist.removeRow."+k+"':"));
    assert.ok(line);
    assert.equal(JSON.parse(line.slice(line.indexOf('['),line.lastIndexOf(']')+1)).length,6);
  }
});

test('active remove still advances once, but timeout does not rewind a newer song or resurrect the removed row',async()=>{
  const f=frontend();
  await f.remove(1);
  assert.deepEqual(f.actions,[['play',1],['render']]);
  const sent=f.sent[0];
  assert.equal(sent[0],'playlist:update');
  assert.deepEqual(ids(sent[1]),['a','c']);
  const fresh=[{id:'new',entryId:'fresh'},rows()[2]];
  f.sync(fresh,0);
  sent[2](null,{code:'TIMEOUT'});
  assert.equal(f.state.playlist,fresh);
  assert.equal(f.state.currentTrackIndex,0);
  assert.deepEqual(f.actions,[['play',1],['render']]);
  assert.equal(f.sent.length,1);
  assert.deepEqual(f.toasts,[['playlist.removeRow.unconfirmed','warning']]);
});

test('active remove of the last row still stops, and a rejected update does not fake an audio rollback',async()=>{
  const f=frontend({current:0,playlist:[rows()[0]]});
  await f.remove(0);
  f.sent[0][2]({ok:false,error:'raw detail not for display'});
  assert.deepEqual(f.actions,[['stop'],['render']]);
  assert.deepEqual(ids(f.state.playlist),[]);
  assert.equal(f.state.currentTrackIndex,-1);
  assert.deepEqual(f.toasts,[['playlist.removeRow.activeRejected','warning']]);
  assert.deepEqual(f.warnings,[['[PlaylistRemoveFallback]','activeRejected']]);
});

test('known offline before active removal does not jump, stop, or change the list',async()=>{
  for(const playlist of [rows(),[rows()[0]]]){
    const f=frontend({online:false,current:0,playlist});
    const old=ids(playlist);
    await f.remove(0);
    assert.equal(f.state.playlist,playlist);
    assert.deepEqual(ids(playlist),old);
    assert.deepEqual(f.actions,[]);
    assert.equal(f.sent.length,0);
    assert.deepEqual(f.toasts,[['playlist.removeRow.notSent','warning']]);
  }
});

test('legacy rollback only happens on explicit failure and when it still owns the entire preview',async()=>{
  for(const scenario of ['reject','timeout','insert','cursor']){
    const f=frontend({playlist:[{id:'legacy'},rows()[1]],current:1});
    await f.remove(0);
    if (scenario==='insert') f.state.playlist.push({entryId:'later'});
    if (scenario==='cursor') f.state.currentTrackIndex=-1;
    if (scenario==='timeout') f.sent[0][2](null,{code:'TIMEOUT'});
    else f.sent[0][2]({ok:false,error:'raw'});
    assert.equal(f.state.playlist[0].id,scenario==='reject'?'legacy':'duplicate');
    assert.equal(f.state.currentTrackIndex,scenario==='reject'?1:scenario==='cursor'?-1:0);
    if(scenario==='insert') assert.deepEqual(ids(f.state.playlist),['b','later']);
  }
});

test('active rejection carries a concrete five-language playback warning',()=>{
  const l=read('public/js/i18n.js').split('\n').find(l=>l.includes("'playlist.removeRow.activeRejected':"));
  assert.ok(l);
  assert.equal(JSON.parse(l.slice(l.indexOf('['),l.lastIndexOf(']')+1)).length,6);
});


test('confirm and ACK ordering never removes the wrong duplicate or rewinds a newer client queue', async () => {
  let seed = 0x71840d5f;
  const random = (bound) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % bound;
  };
  for (let trial = 0; trial < 100; trial++) {
    const start = Array.from({ length: 4 + random(13) }, (_, index) => ({
      id: 'song-' + (index % 2), entryId: 'row-' + index, title: 'Song ' + index,
    }));
    const targetIndex = 1 + random(start.length - 2);
    const target = start[targetIndex];
    const removeCurrent = trial % 2 === 0;
    let confirm;
    const panel = frontend({ playlist: start, current: removeCurrent ? targetIndex : 0,
      confirm: () => new Promise(resolve => { confirm = resolve; }) });
    const pending = panel.remove(targetIndex);
    const moved = start.slice();
    moved.splice(targetIndex, 1);
    const movedIndex = 1 + random(moved.length - 1);
    moved.splice(movedIndex, 0, target);
    moved.unshift({ id: 'fresh', entryId: 'fresh-' + trial, title: 'Added during confirmation' });
    panel.sync(moved, removeCurrent ? movedIndex + 1 : 1);
    confirm(true);
    await pending;
    assert.equal(panel.sent.length, 1);
    const [event, payload, ack] = panel.sent[0];
    const expected = moved.filter(row => row !== target);
    if (removeCurrent) {
      assert.equal(event, 'playlist:update');
      assert.deepEqual(ids(payload), ids(expected));
      assert.deepEqual(panel.actions, [['play', movedIndex + 1], ['render']]);
    } else {
      assert.equal(event, 'playlist:remove-row');
      assert.equal(payload.entryId, target.entryId);
      assert.deepEqual(panel.actions, []);
      const store = backend({ current: moved[1] });
      store.state.playlist = moved.slice();
      assert.deepEqual(store.remove(payload.entryId), { ok: true });
      assert.deepEqual(ids(store.state.playlist), ids(expected));
    }

    const synched = [...expected].reverse();
    panel.sync(synched, 0);
    if (trial % 3 === 0) ack(null, { code: 'TIMEOUT' });
    else if (trial % 3 === 1) ack({ ok: false, code: 'PLAYLIST_ROW_MISSING' });
    else ack({ ok: true });
    assert.equal(panel.state.playlist, synched);
    assert.equal(panel.state.currentTrackIndex, 0);
    assert.equal(panel.sent.length, 1);
  }
});
function moveUpdate(store, payload) {
  let result;
  store.routes.get('playlist:update')(payload, reply => { result = JSON.parse(JSON.stringify(reply)); });
  return result;
}

test('a stale desktop drag cannot discard an insertion, revive a removed row, or undo an intentional clear', () => {
  const order = ['e:a','e:b','e:c'];
  for (const mutate of [
    list => list.push({id:'new',entryId:'d'}),
    list => list.splice(1, 0, {id:'next',entryId:'next'}),
    list => list.splice(0, 1),
    list => list.splice(1, 1, {id:'duplicate',entryId:'readded'}),
    list => list.reverse(),
    list => list.splice(0),
  ]) {
    const f = backend();
    mutate(f.state.playlist);
    const expected = f.state.playlist.slice();
    assert.deepEqual(moveUpdate(f, {kind:'move-row',order,from:2,to:0}), {ok:false,code:'PLAYLIST_ORDER_CHANGED'});
    assert.deepEqual(f.state.playlist, expected);
    assert.deepEqual(f.events, []);
  }
  for (const legacy of [false,true]) {
    const f = backend();
    f.state.playlist = [0,1].map(n => ({id:'same',...(!legacy && {entryId:'collision'}), title:String(n)}));
    const key = legacy ? 's:same' : 'e:collision';
    assert.deepEqual(moveUpdate(f, {kind:'move-row',order:[key,key],from:1,to:0}), {ok:false,code:'PLAYLIST_ORDER_AMBIGUOUS'});
    assert.deepEqual(f.state.playlist.map(x=>x.title), ['0','1']);
    assert.deepEqual(f.events, []);
  }
  const f = backend();
  assert.equal(moveUpdate(f, []).ok, true); // explicit old-format clear is still a separate operation
  assert.deepEqual(ids(f.state.playlist), []);
});

test('successful moves use current server objects, not stale titles, files, loudness, or playback state', () => {
  const f = backend(), [a,b,c] = f.state.playlist;
  delete c.entryId; // legacy persisted row
  Object.assign(b, {title:'renamed', filename:'repaired.wav', loudnessLufs:-16.4});
  Object.assign(f.state, {isPlaying:true, currentTime:19, playedEntryIds:new Set(['a'])});
  const intent = {kind:'move-row',order:['e:a','e:b','s:other'],from:1,to:2};
  for (const bad of [{to:-1},{from:3},{to:1.5},{order:null},{order:['e:a','e:b','s:wrong']}]) {
    assert.equal(moveUpdate(f, {...intent,...bad}).ok, false);
  }
  assert.deepEqual(f.events, []);
  assert.deepEqual(moveUpdate(f, intent), {ok:true});
  assert.equal(f.state.playlist[0], a);
  assert.equal(f.state.playlist[1], c);
  assert.equal(f.state.playlist[2], b);
  assert.equal(f.state.currentTrack, b);
  assert.equal(f.state.currentTrack.title, 'renamed');
  assert.equal(f.state.currentTrack.filename, 'repaired.wav');
  assert.equal(f.state.currentTrack.loudnessLufs, -16.4);
  assert.equal(f.state.isPlaying, true);
  assert.equal(f.state.currentTime, 19);
  assert.deepEqual([...f.state.playedEntryIds], ['a']);
  assert.equal(f.events.filter(([name]) => name === 'persist').length, 1);
});

test('drag sends a guarded intent only from current rendered rows; no stale bulk retry or rollback on ambiguous ACK', () => {
  const state = {playlist:rows(), currentTrackIndex:1}, sent = [],toasts = [],requests = [];
  const key = track => track.entryId;
  const list = {children:state.playlist.map(track => ({dataset:{selectionKey:key(track)}})),addEventListener(){}};
  let drag;
  vm.runInNewContext(pl.slice(pl.indexOf('  // ── 拖曳排序'), pl.indexOf('  // 手動修改歌名/歌手')), {
    state, dom:{playlist:list}, getSelectionKey:key, selectionMode:false, t:x=>x,
    renderPlaylist(){}, SharedUtils:{attachRowDragReorder(h){drag=h;}},
    AppShared:{showToast:(key)=>toasts.push(key)},
    SocketClient:{connected:()=>true,send:e=>requests.push(e),sendWithCallback:(...args)=>sent.push(args)},
  });
  drag.onDragStart?.(); drag.onDrop(2,0);
  assert.equal(sent.length, 1);
  const [event, payload, ack] = sent[0];
  assert.equal(event, 'playlist:update');
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), {kind:'move-row',order:['e:a','e:b','e:c'],from:2,to:0});
  assert.deepEqual(ids(state.playlist), ['a','b','c']);
  drag.onDragStart?.(); state.playlist.unshift({id:'other',entryId:'latest'}); drag.onDrop(2,0);
  drag.onDragStart?.(); drag.onDrop(2,0); // state changed but the next render has not run yet
  ack(null, {code:'TIMEOUT'});
  assert.deepEqual(ids(state.playlist), ['latest','a','b','c']);
  assert.deepEqual(toasts, ['playlist.reorder.changed','playlist.reorder.changed','playlist.reorder.unconfirmed']);
  assert.deepEqual(requests, ['state:request','state:request','state:request']);
  assert.equal(sent.length, 1);
});

function cueFrontend(playlist, currentTrackIndex) {
  const state = { playlist, currentTrackIndex };
  let click, resolve, prompt, playing = true;
  const cues = [], warnings = [];
  const start = pl.indexOf("  dom.playlist.addEventListener('click',");
  const end = pl.indexOf("  dom.playlist.addEventListener('change',", start);
  const owner = pl.indexOf('  function indexOfRenderedPlayTarget(');
  vm.runInNewContext(pl.slice(owner, end), {
    dom: { playlist: { addEventListener(_event, handler) { click = handler; } } },
    state, selectionMode: false, t: (key, vars) => vars ? `${key}:${vars.title}` : key,
    window: { PanelConfirm: { request(options) {
      prompt = options;
      return new Promise(accept => { resolve = accept; });
    } } },
    AppShared: {
      isPlaying: () => playing,
      playTrack: (index, autoplay) => cues.push([state.playlist[index]?.entryId, autoplay]),
      showToast: (...args) => warnings.push(args),
    },
  });
  return {
    cues, warnings, get prompt() { return prompt; },
    begin(index) {
      const track = state.playlist[index];
      const dataset = { index, playEntryId: track.entryId, trackKey: String(track.id) };
      click({ target: { closest: selector => selector === '.playlist-item' ? { dataset } : null } });
    },
    async answer(value, updated, current, isPlaying = true) {
      state.playlist = updated;
      state.currentTrackIndex = current;
      playing = isPlaying;
      resolve(value);
      await new Promise(done => setImmediate(done));
    },
  };
}

test('the confirmed live switch follows the exact queue entry after a push and does not autoplay', async () => {
  const [a,b,c] = rows();
  const f = cueFrontend([a,b,c], 0);
  f.begin(1);
  assert.equal(f.prompt.summary, 'playlist.switchConfirm.summary:B');
  // The queue can replace every object and insert or move entries while the modal is open.
  await f.answer(true, [c,a,b].map(row => ({ ...row })), 1);
  assert.deepEqual(f.cues, [['b', false]]);
  assert.deepEqual(f.warnings, []);
});

test('removing the confirmed entry does not switch to another occurrence of the same song', async () => {
  const [a,b,c] = rows();
  const f = cueFrontend([c,b,a], 0);
  f.begin(1);
  await f.answer(true, [c,a], 0);
  assert.deepEqual(f.cues, []);
  assert.deepEqual(f.warnings, [['playlist.removeRow.missing', 'warning']]);
});

test('a newly playing entry is not interrupted by old confirmation; the selected entry is not restarted', async () => {
  const [a,b,c] = rows();
  for (const index of [1,2]) {
    const f = cueFrontend([a,b,c], 0);
    f.begin(1);
    await f.answer(true, [{...a},{...b},{...c}], index);
    assert.deepEqual(f.cues, []);
    assert.deepEqual(f.warnings, index === 2 ? [['playlist.switchConfirm.currentChanged', 'warning']] : []);
  }
});

test('cancelling never changes songs; a finished song does not block the requested cue', async () => {
  const [a,b,c] = rows();
  const f = cueFrontend([a,b,c], 0);
  f.begin(1);
  await f.answer(false, [a,b,c], 0);
  assert.deepEqual(f.cues, []);
  f.begin(1);
  await f.answer(true, [a,c,b], 1, false);
  assert.deepEqual(f.cues, [['b', false]]);
});

test('the empty playlist still notifies preparation tools after rendering the placeholder',()=>{
  const start=pl.indexOf('  function notifyPlaylistRendered()');
  const renderAt=pl.indexOf('  function renderPlaylist(');
  assert.ok(renderAt>=0);
  const end=pl.indexOf('  const pendingPlaylistRowRemovals',renderAt);
  assert.ok(end>renderAt);
  const captures=[], selectedTrackKeys=new Set(['previous-row']);
  const dom={playlist:{innerHTML:'<div>previous row</div>'},playlistCount:{textContent:'previous count'}};
  const state={playlist:[],currentTrackIndex:-1};
  const context=vm.createContext({
    state,dom,selectedTrackKeys,selectionMode:true,playlistFilterQuery:'',marqueeObserver:null,visibleMarqueeRows:new Set(),
    normalizeFilterText:String,reconcileSelectedTracks:()=>{},escapeHtml:String,
    t:(key,opts)=>opts?key+':'+opts.count:key,
    syncPlaylistTools:count=>captures.push(['tools',count]),
    CustomEvent:class {constructor(type){this.type=type;}},
    document:{dispatchEvent:event=>captures.push([event.type,dom.playlist.innerHTML,
      dom.playlistCount.textContent,selectedTrackKeys.size,context.selectionMode])},
  });
  const remainingAt=pl.indexOf('  let remainingEstimate =');
  const remainingEnd=remainingAt<0 ? -1 : pl.indexOf('  // 搜尋／篩選與批次選取',remainingAt);
  if (remainingAt>=0) assert.ok(remainingEnd>remainingAt);
  const remainingHelpers=remainingAt<0 ? '' : pl.slice(remainingAt,remainingEnd);
  vm.runInContext(remainingHelpers+pl.slice(start>=0?start:renderAt,end)+'\nrenderPlaylist()', context);
  assert.deepEqual(captures,[
    ['tools',0],
    ['playlist:rendered','\n        <div class="playlist-empty">playlist.empty</div>','playlist.count:0',0,false],
  ]);
});
