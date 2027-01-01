'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const source = path.join(__dirname, '../server/routes/handlers/playlist.js');
const read = filename => fs.readFileSync(path.join(__dirname, '..', filename), 'utf8');

function server(currentEntry = 'a') {
  const a = { id: 'same', entryId: 'a', title: 'A', artist: 'Picker', filename: 'keep.ogg' };
  const b = { id: 'same', entryId: 'b', title: 'Encore', artist: 'Picker' };
  const extra = { id: 'new', entryId: 'new', title: 'Just requested', artist: 'Viewer' };
  let lyricReads = 0;
  Object.defineProperty(a, 'lyrics', { enumerable: true, get() { lyricReads++; return 'lyric'; } });
  const playlist = [a, extra, b];
  const current = { id: 'same', entryId: currentEntry, title: currentEntry === 'b' ? 'Encore' : 'A', artist: 'Picker' };
  const state = { playlist, currentTrack: current, isPlaying: true, currentTime: 73 };
  const session = { songs: [{ id: 'same', title: 'Old title', artist: 'Picker' }, { id: 'other', title: 'Other' }] };
  const events = [], routes = new Map(), writes = [];
  const real = createRequire(source);
  const mod = { exports: {} };
  vm.runInNewContext(fs.readFileSync(source, 'utf8'), { module: mod, require(name) {
    if (name.endsWith('/logger')) return { createLogger: () => ({ info() {}, warn() {} }) };
    if (name.endsWith('/library-store')) return {
      peekEntry: id => id === 'same' ? { title: 'A', artist: 'Picker' } : null,
      updateMeta: (id, value) => writes.push([id, value.title, value.artist]),
      getLibrarySummary: () => [],
    };
    if (name.includes('/services/')) return {};
    return real(name);
  } });
  const ctx = { playState: state, session, getPublicPlaylist: () => state.playlist.map(row => row.entryId),
    emitSetlist() { events.push('setlist'); }, broadcastState() { events.push('state'); }, persistState() { events.push('persist'); } };
  mod.exports({ to: room => ({ emit: name => events.push(room + ':' + name) }) }, { on: (name, fn) => routes.set(name, fn) }, ctx);
  function update(rows) {
    let result;
    routes.get('playlist:update')(rows, value => { result = value; });
    assert.equal(result?.ok, true);
    assert.deepEqual(Array.from(result.playlist), Array.from(state.playlist, row => row.entryId));
  }
  return { state, a, b, extra, current, session, events, writes, playlist, update, get lyricReads() { return lyricReads; }, call(body) {
    let result;
    assert.ok(routes.has('playlist:rename-row'), 'scoped server rename route');
    routes.get('playlist:rename-row')(body, value => { result = JSON.parse(JSON.stringify(value)); });
    return result;
  } };
}

test('renaming one row keeps an intervening request, defers lyric data, and updates matching live and history names', () => {
  const f = server();
  assert.deepEqual(f.call({ entryId: 'a', title: ' New title ', artist: ' New artist ' }), { ok: true });
  assert.equal(f.state.playlist, f.playlist);
  assert.deepEqual(f.state.playlist, [f.a, f.extra, f.b]);
  assert.equal(f.a.title, 'New title');
  assert.equal(f.a.filename, 'keep.ogg');
  assert.equal(f.b.title, 'Encore');
  assert.equal(f.current.title, 'New title');
  assert.equal(f.state.currentTime, 73);
  assert.equal(f.state.isPlaying, true);
  assert.equal(f.session.songs[0].title, 'New title');
  assert.equal(f.session.songs[1].title, 'Other');
  assert.deepEqual(f.writes, [['same', 'New title', ' New artist ']]);
  assert.deepEqual(f.events, ['access:control:library:list', 'access:control:playlist:update', 'access:read-only:playlist:update', 'setlist', 'state', 'persist']);
  assert.equal(f.lyricReads, 0);
});

test('a different playing occurrence is not renamed; missing rows and invalid input never write', () => {
  const f = server('b');
  assert.deepEqual(f.call({ entryId: 'removed', title: 'New', artist: '' }), { ok: false, code: 'PLAYLIST_ROW_MISSING' });
  assert.deepEqual(f.call({ entryId: 'a', title: '   ', artist: '' }), { ok: false, code: 'PLAYLIST_RENAME_INVALID' });
  assert.deepEqual(f.call({ entryId: 'a', title: 'New', artist: {} }), { ok: false, code: 'PLAYLIST_RENAME_INVALID' });
  assert.deepEqual(f.events, []);
  assert.deepEqual(f.writes, []);
  assert.deepEqual(f.call({ entryId: 'a', title: 'Valid', artist: '' }), { ok: true });
  assert.equal(f.current.title, 'Encore');
  assert.equal(f.a.artistConfidence, 0);
  assert.equal(f.a.needsArtistConfirmation, true);
});

const summary = ({ id, entryId, title, artist, performer }) => ({ id, entryId, title, artist, performer });

test('sorting or removing unchanged entries cannot undo a scoped rename through a different occurrence', () => {
  for (const entryId of ['a', 'b']) {
    const f = server('b');
    assert.deepEqual(f.call({ entryId, title: 'Correct', artist: 'Revised' }), { ok: true });
    const chosen = entryId === 'a' ? f.a : f.b, other = entryId === 'a' ? f.b : f.a;
    f.events.length = f.writes.length = 0;
    for (const rows of [[f.extra, f.a, f.b], [other, f.extra], [other], []]) {
      f.update(rows.map(summary));
      assert.deepEqual(Array.from(f.state.playlist, row => row.entryId), rows.map(row => row.entryId));
      assert.equal(f.session.songs[0].title, 'Correct');
      assert.equal(f.session.songs[0].artist, 'Revised');
    }
    assert.equal(chosen.title, 'Correct');
    assert.equal(other.title, entryId === 'a' ? 'Encore' : 'A');
    assert.deepEqual(f.writes, []);
    assert.equal(f.events.includes('access:control:library:list'), false);
    assert.equal(f.events.filter(e => e === 'persist').length, 4);
    assert.equal(f.lyricReads, 0);
  }
});

test('explicit name edits, legacy rows and ambiguous entry identities keep full-update name propagation', () => {
  for (const change of [{ title: 'Batch' }, { artist: 'New artist' }, { performer: 'New performer' },
    { entryId: undefined }, { entryId: 'added' }, { id: 'replacement' }]) {
    const f = server();
    f.update([{ ...summary(f.b), ...change }]);
    assert.equal(f.writes.length, 1);
    assert.equal(f.session.songs[0].title, change.title || 'Encore');
    assert.equal(f.session.songs[0].artist, change.artist || 'Picker');
    assert.equal(f.state.playlist[0].performer, change.performer || '');
  }
  for (const duplicatePrevious of [false, true]) {
    const f = server();
    if (duplicatePrevious) f.a.entryId = f.b.entryId;
    f.update((duplicatePrevious ? [f.b] : [f.b, f.b]).map(summary));
    assert.equal(f.session.songs[0].title, 'Encore');
    assert.ok(f.writes.length);
  }
});

test('desktop sends only precise entry and names; disconnect does not change client state or discard the draft', () => {
  const src = read('public/js/app-playlist.js');
  const a = src.indexOf('  function savePlaylistTrackName(');
  const b = src.indexOf('  // 歌曲準備度', a);
  const row = { id: 'a', entryId: 'row', title: 'Old' };
  const sends = [], notices = [];
  let closed = 0;
  const context = vm.createContext({
    state: { playlist: [row], currentTrackIndex: 0 },
    trackEditSave() {}, trackEditTitleInput: { value: 'Draft' }, trackEditArtistInput: { value: 'Singer' },
    closeTrackEditModal() { closed++; }, t: key => key, AppShared: { showToast: (...args) => notices.push(args) },
    SocketClient: { sendWithCallback: (...args) => sends.push(args) },
  });
  vm.runInContext(src.slice(a, b), context);
  context.savePlaylistTrackName(row, 'Draft', 'Singer');
  assert.equal(sends.length, 1);
  const [event, body, reply] = sends[0];
  assert.equal(event, 'playlist:rename-row');
  assert.deepEqual(JSON.parse(JSON.stringify(body)), { entryId: 'row', title: 'Draft', artist: 'Singer' });
  reply(null, { code: 'DISCONNECTED' });
  assert.deepEqual(notices, [['playlist.renameRow.notSent', 'warning']]);
  assert.equal(row.title, 'Old');
  assert.equal(context.trackEditTitleInput.value, 'Draft');
  assert.equal(closed, 0);

  context.savePlaylistTrackName(row, 'Draft', 'Singer');
  context.trackEditTitleInput.value = 'Newer draft';
  sends[1][2]({ ok: true });
  assert.equal(closed, 0);
  assert.equal(context.trackEditTitleInput.value, 'Newer draft');

  context.savePlaylistTrackName(row, 'Newer draft', 'Singer');
  context.trackEditSave = () => {};
  sends[2][2]({ ok: true });
  assert.equal(closed, 0);
});

test('remote rename follows the same player-mode restriction as a queue edit', () => {
  const { blocksLiveEventInPlayerMode } = require('../server/routes/handlers/player-mode');
  assert.equal(blocksLiveEventInPlayerMode('playlist:rename-row', [{}], 'remote'), true);
  assert.equal(blocksLiveEventInPlayerMode('playlist:rename-row', [{}], 'controller'), false);
});

const src=read('public/js/app-playlist.js');
const app=read('public/js/app.js');
const editServer=read('server/routes/handlers/playlist.js');
const PlaylistState=require('../public/js/playlist-state.js');
const {sanitizeTrack}=require('../server/utils/track-schema.js');
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i!==-1&&j>i,a);return s.slice(i,j);};
const row=(id,entryId,title=id)=>({id,entryId,title,artist:'synth',duration:180});
const live=row('playing','entry-live','現播');
const a=row('song-a','entry-a','曲目甲');
const b=row('song-b','entry-b','曲目乙');
function paintedEditFixture({rows=[live,a,b],active=live,playing=false}={}){
  const events=new Map(), socket=new Map(), frames=[], plays=[], toasts=[];
  const editControls=new Map(), receipt=[], serverActions=new Map(), writes=[];
  function editControl(id) {
    if(!editControls.has(id)){
      const handlers={};
      editControls.set(id,{hidden:true,value:'',focus(){},replaceChildren(...children){this.children=children;},
        addEventListener(name,fn){handlers[name]=fn;},click(){handlers.click();}});
    }
    return editControls.get(id);
  }
  function node(){
    const classes=new Set();
    return {dataset:{},children:[],textContent:'',setAttribute(){}, querySelector:()=>null,
      classList:{contains:x=>classes.has(x)}, closest(s){return (s==='.playlist-item')?this:null;},
      addEventListener:(event,handler)=>events.set(event,handler),
      replaceChild(n,old){const i=this.children.indexOf(old);this.children[i]=n;},
      removeChild(n){this.children.splice(this.children.indexOf(n),1);},
      appendChild(n){this.children.push(n);},get lastChild(){return this.children.at(-1);},
      set innerHTML(v){this.markup=v;this.children.length=0;
        const index=/class="pi-edit" data-edit="(\d+)"/.exec(v)?.[1];
        if(index!=null) this.edit={dataset:{edit:index},closest:s=>s==='.pi-edit'?this.edit:s==='.playlist-item'?this:null};},
    };
  }
  const dom={playlist:node(),romanizationMode:{}};
  const shared={state:{},isPlaying:()=>playing,
    showToast(message,severity){toasts.push([message,severity]);},
    playTrack(i,autoplay,options){
      const track=shared.state.playlist[i];
      if(!track)return; // Actual playTrack bounds-checks before acting.
      plays.push([track.id,track.entryId||null,i,autoplay,options.restoreInStandby]);
    },
    applyPitchAndSpeed(){},updateOffsetDisplay(){},stopPlayback(){assert.fail('Edit must not stop playback');},
  };
  const ctx=vm.createContext({paintRemainingTime(){},playlistArtistText:track=>track.performer||track.artist||'',dom,AppShared:shared,state:shared.state,PlaylistState,
    requestAnimationFrame(cb){frames.push(cb);return frames.length;},
    SocketClient:{on:(e,h)=>socket.set(e,h),send(){assert.fail('unexpected outbound fire-and-forget');},
      sendWithCallback(event,data,ack){
        assert.equal(event,'playlist:rename-row');
        receipt.push(data.entryId); return serverActions.get(event)(data,ack);}},
    window:{},
    document:{createElement:node,getElementById:editControl},t:(k,v)=>v?k+': '+v.title:k,
    formatTime:String,escapeHtml:String,panelClickPayload:null,extrasSourceByRow:new WeakMap(),
    safeHttpUrl:()=>'',playlistExtrasMarkup:()=>'',
    reconcileSelectedTracks(){},isTrackPlayed:()=>false,trackMatchesFilter:()=>true,
    syncPlaylistTools(){},normalizeFilterText:s=>s,schedulePlaylistMarqueeUpdate(){},renderLyricsPreview(){},
    marqueeObserver:null,visibleMarqueeRows:new Set(),forgetMarqueeRow(){},
  });
  vm.runInContext([
   cut(app,'  let playlist = [];','  // 對外暴露當前歌曲'),
   cut(app,"  Object.defineProperty(AppShared.state, 'playlist',", '  // 跨模組會呼叫到'),
   cut(src,"  let playlistFilterQuery = '';",'  function normalizeFilterText('),
   cut(src,'  function setSelectionMode(','  // ── 拖曳排序'),
   cut(src,'  const trackEditModal =','  // 歌曲準備度'),
   cut(src,'  function playlistItemMarkup(','  // 量測單一'),
   cut(src,'  function setMarqueeText(','  const pendingPlaylistRowRemovals'),
   'AppShared.renderPlaylist = renderPlaylist;',
   cut(app,"  SocketClient.on('state:sync'",'  // Phase 5: 歌詞更新（手動覆蓋後）'),
  ].join('\n'),ctx);
  function publish(arr,current=active){
    socket.get('playlist:update')(arr.map(t=>({...t})));
    socket.get('state:sync')({playlist:arr.map(t=>({...t})),currentTrack:current,isPlaying:playing});
  }
  const serverState={ playlist:rows.map(row=>({...row})),currentTrack:active && {...active} };
  const library=new Map(rows.map(row=>[row.id,{...row}])); const session={songs:rows.map(row=>({...row}))};
  const nodeCtx={
    playState:serverState, MAX_PLAYLIST_SIZE:2000, onPlaylistChanged:()=>{},
    io:{},ctx:{
      session,
      getPublicPlaylist:()=>serverState.playlist.map(t=>({...t})), emitSetlist(){},persistState(){},
      broadcastState(){socket.get('state:sync')({playlist:serverState.playlist.map(t=>({...t})),currentTrack:serverState.currentTrack,isPlaying:playing});},
    },
    sanitizeTrack,socket:{on:(name,fn)=>serverActions.set(name,fn)},emitToControlClients(){},
    libraryStore:{peekEntry:id=>library.get(id),updateMeta(id,meta){Object.assign(library.get(id),meta);writes.push(id);},getLibrarySummary:()=>[]},
    emitToAccessRooms(_io,name,data){socket.get(name)(data);},
  };
  vm.runInNewContext(cut(editServer,'function publishPlaylistChange(','function insertPlaylistRows(')
    + cut(editServer,'  function applyDragMove(','  function twitchPlacementInput(')
    + cut(editServer,'function syncNamesToLibrary(','// playlist:update')
    + cut(editServer,'function syncNamesToSession(','// 單曲唱完')
    + cut(editServer,"  socket.on('playlist:rename-row'", "  socket.on('playlist:add'"),nodeCtx);
  function move(from,to) {
    const order=serverState.playlist.map(row=>row.entryId?'e:'+row.entryId:'s:'+row.id);
    nodeCtx.applyDragMove({order,from,to},result=>{assert.equal(result.ok,true);});
  }
  function frame(){for(const cb of frames.splice(0))cb();}
  publish(rows);frame();
  function replaceRows(next){serverState.playlist=next.map(row=>({...row}));publish(next);}
  return {replaceRows,move,frame,dom,frames,plays,toasts,shared,
    editControl,serverState,library,session,receipt,writes,
    click(target){events.get('click')({target,stopPropagation(){}});},
  };
}


test('edit click before repaint saves the displayed entry, not another row with the same title and artist',()=>{
  const oldA={...a,title:'同樣歌名',artist:'同樣歌手',performer:'表演者A',artistCandidates:['候選甲']};
  const oldB={...b,title:'同樣歌名',artist:'同樣歌手',performer:'表演者B',artistCandidates:['候選乙']};
  const f=paintedEditFixture({rows:[live,oldA,oldB],playing:true});
  const painted=f.dom.playlist.children[1];
  assert.match(painted.markup,/表演者A/);
  assert.equal(painted.edit.dataset.edit,'1');
  f.move(1,2);
  assert.equal(f.frames.length,1);
  assert.equal(f.dom.playlist.children[1],painted);
  assert.equal(f.serverState.playlist[1].id,'song-b');
  f.click(painted.edit);
  assert.equal(f.editControl('track-edit-title').value,'同樣歌名');
  assert.equal(f.editControl('track-edit-artist').value,'同樣歌手');
  f.editControl('track-edit-title').value='改甲';
  f.editControl('track-edit-save').click();
  assert.deepEqual(f.receipt,['entry-a']);
  assert.deepEqual(f.editControl('track-edit-artist-candidates').children.map(option=>option.value),['候選甲']);
  assert.deepEqual(f.writes,['song-a']);
  assert.equal(f.serverState.playlist.find(row=>row.id==='song-a').title,'改甲');
  assert.equal(f.serverState.playlist.find(row=>row.id==='song-b').title,'同樣歌名');
  assert.equal(f.library.get('song-a').title,'改甲');
  assert.equal(f.library.get('song-b').title,'同樣歌名');
  assert.equal(f.session.songs.find(row=>row.id==='song-a').title,'改甲');
  assert.equal(f.session.songs.find(row=>row.id==='song-b').title,'同樣歌名');
  assert.equal(f.serverState.currentTrack.id,'playing');
  assert.deepEqual(f.plays,[]);
});

test('edit uses the specific occurrence when the exact same library song is queued twice',()=>{
  const encore={...a,entryId:'entry-encore'};
  const f=paintedEditFixture({rows:[live,a,encore],active:encore,playing:true});
  const painted=f.dom.playlist.children[1];
  f.move(1,2);
  f.click(painted.edit);
  f.editControl('track-edit-title').value='改第一列';
  f.editControl('track-edit-save').click();
  assert.deepEqual(f.receipt,['entry-a']);
  assert.equal(f.serverState.playlist.find(row=>row.entryId==='entry-a').title,'改第一列');
  assert.equal(f.serverState.playlist.find(row=>row.entryId==='entry-encore').title,a.title);
  assert.equal(f.serverState.currentTrack.entryId,'entry-encore');
  assert.equal(f.serverState.currentTrack.title,a.title);
  assert.deepEqual(f.plays,[]);
});

test('edit never opens from a missing, reused, or ambiguous displayed entry',()=>{
  for(const changed of [
    [live,b],                       // Moved away entirely
    [live,{...b,entryId:a.entryId}], // Entry reused by a different song
    [live,{...a},{...a}],           // Same song, duplicate occurrence identity
    [live,{...a},{...b,entryId:a.entryId}], // Same entry on two different tracks
  ]){
    const f=paintedEditFixture();
    const button=f.dom.playlist.children[1].edit;
    f.replaceRows(changed);
    f.click(button);
    assert.equal(f.editControl('track-edit-modal').hidden,true);
    assert.deepEqual(f.receipt,[]);
    assert.deepEqual(f.writes,[]);
  }
});

test('edit without a stable ID only opens for the unchanged painted legacy object, and still cannot send',()=>{
  const legacy={...a,entryId:undefined};
  const current=paintedEditFixture({rows:[live,legacy,b]});
  current.click(current.dom.playlist.children[1].edit);
  assert.equal(current.editControl('track-edit-modal').hidden,false);
  current.editControl('track-edit-title').value='舊資料';
  current.editControl('track-edit-save').click();
  assert.deepEqual(current.receipt,[]);
  assert.deepEqual(current.toasts,[['playlist.renameRow.notReady','warning']]);

  const stale=paintedEditFixture({rows:[live,legacy,b]});
  const painted=stale.dom.playlist.children[1];
  assert.equal(painted.dataset.playEntryId,'');
  // The new snapshot's same title/id does not prove that this is the same occurrence.
  stale.replaceRows([live,{...legacy},b]);
  stale.click(painted.edit);
  assert.equal(stale.editControl('track-edit-modal').hidden,true);
  assert.deepEqual(stale.receipt,[]);
  assert.deepEqual(stale.writes,[]);
});

test('edit at the same index and explicit Cancel retain the existing flow; removal after opening still prevents Save',()=>{
  const f=paintedEditFixture();
  const painted=f.dom.playlist.children[1];
  f.click(painted.edit);
  assert.equal(f.editControl('track-edit-title').value,'曲目甲');
  f.editControl('track-edit-title').value='忽略';
  f.editControl('track-edit-cancel').click();
  assert.deepEqual(f.receipt,[]);
  f.click(painted.edit);
  f.editControl('track-edit-title').value='改甲';
  f.editControl('track-edit-save').click();
  assert.deepEqual(f.receipt,['entry-a']);
  assert.deepEqual(f.writes,['song-a']);

  const removed=paintedEditFixture();
  removed.click(removed.dom.playlist.children[1].edit);
  removed.replaceRows([live,b]);
  removed.editControl('track-edit-title').value='不要改乙';
  removed.editControl('track-edit-save').click();
  assert.deepEqual(removed.receipt,[]);
  assert.deepEqual(removed.writes,[]);
  assert.equal(removed.editControl('track-edit-title').value,'不要改乙');
  assert.equal(removed.editControl('track-edit-modal').hidden,false);
});
