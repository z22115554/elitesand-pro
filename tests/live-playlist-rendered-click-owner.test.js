'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const src=read('public/js/app-playlist.js');
const app=read('public/js/app.js');
const server=read('server/routes/handlers/playlist.js');
const PlaylistState=require('../public/js/playlist-state.js');
const cut=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i!==-1&&j>i,a);return s.slice(i,j);};
const row=(id,entryId,title=id)=>({id,entryId,title,artist:'synth',duration:180});
const live=row('playing','entry-live','現播');
const a=row('song-a','entry-a','曲目甲');
const b=row('song-b','entry-b','曲目乙');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({rows=[live,a,b],active=live,playing=false}={}){
  const events=new Map(), socket=new Map(), frames=[], asks=[], plays=[], toasts=[], clears=[];
  let stops=0;
  const preps=[],pickers=[],removals=[];
  function node(){
    const classes=new Set();
    return {dataset:{},children:[],textContent:'',setAttribute(){}, querySelector:()=>null,
      classList:{contains:x=>classes.has(x)}, closest(s){return (s==='.playlist-item')?this:null;},
      addEventListener:(event,handler)=>events.set(event,handler),
      replaceChild(n,old){const i=this.children.indexOf(old);this.children[i]=n;},
      removeChild(n){this.children.splice(this.children.indexOf(n),1);},
      appendChild(n){this.children.push(n);},get lastChild(){return this.children.at(-1);},
      set innerHTML(v){this.markup=v;this.children.length=0;},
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
    applyPitchAndSpeed(){},updateOffsetDisplay(){},stopPlayback(){stops++;},
  };
  const ctx=vm.createContext({dom,AppShared:shared,state:shared.state,PlaylistState,
    requestAnimationFrame(cb){frames.push(cb);return frames.length;},
    SocketClient:{on:(e,h)=>socket.set(e,h),send(){assert.fail('unexpected outbound fire-and-forget');},
      sendWithCallback(event,data,ack){
        if(event==='playlist:remove-row'){removals.push(data.entryId);ack({ok:true});return;}
        assert.equal(event,'playlist:update');assert.equal(data.length,0);clears.push(event);ack({ok:true});}},
    window:{LivePrep:{select:(id,entryId)=>preps.push([id,entryId])},
      LyricPicker:{open:track=>pickers.push([track.id,track.entryId])},
      PanelConfirm:{request(opts){ return new Promise(resolve=>asks.push({opts,resolve})); }}},
    document:{createElement:node},t:(k,v)=>v?k+': '+v.title:k,
    formatTime:String,escapeHtml:String,panelClickPayload:null,extrasSourceByRow:new WeakMap(),
    playlistExtrasMarkup:()=>'',playlistItemMarkup:t=>t.title,playlistArtistText:t=>t.artist||'',
    reconcileSelectedTracks(){},isTrackPlayed:()=>false,trackMatchesFilter:()=>true,
    syncPlaylistTools(){},normalizeFilterText:s=>s,schedulePlaylistMarqueeUpdate(){},renderLyricsPreview(){},
    marqueeObserver:null,visibleMarqueeRows:new Set(),forgetMarqueeRow(){},
  });
  vm.runInContext([
   cut(app,'  let playlist = [];','  // 對外暴露當前歌曲'),
   cut(app,"  Object.defineProperty(AppShared.state, 'playlist',", '  // 跨模組會呼叫到'),
   cut(src,'  let remainingEstimate =','  // 搜尋／篩選與批次選取'),
   cut(src,"  let playlistFilterQuery = '';",'  function normalizeFilterText('),
   cut(src,'  function setSelectionMode(','  // ── 拖曳排序'),
   cut(src,'  function setMarqueeText(','  // ── 清單搜尋'),
   'AppShared.renderPlaylist = renderPlaylist;',
   cut(src,'  function performClearPlaylist()','  // 一鍵清除整個播放清單'),
   cut(app,"  SocketClient.on('state:sync'",'  // Phase 5: 歌詞更新（手動覆蓋後）'),
  ].join('\n'),ctx);
  function publish(arr,current=active){
    socket.get('playlist:update')(arr.map(t=>({...t})));
    socket.get('state:sync')({playlist:arr.map(t=>({...t})),currentTrack:current,isPlaying:playing});
  }
  const serverState={ playlist:rows.map(row=>({...row})),currentTrack:active };
  const nodeCtx={
    playState:serverState, MAX_PLAYLIST_SIZE:2000, onPlaylistChanged:()=>{},
    io:{},ctx:{
      getPublicPlaylist:()=>serverState.playlist.map(t=>({...t})), emitSetlist(){},persistState(){},
      broadcastState(){socket.get('state:sync')({playlist:serverState.playlist.map(t=>({...t})),currentTrack:serverState.currentTrack,isPlaying:playing});},
    },
    emitToAccessRooms(_io,name,data){socket.get(name)(data);},
  };
  vm.runInNewContext(cut(server,'function publishPlaylistChange(','function insertPlaylistRows(')
    + cut(server,'  function applyDragMove(','  function twitchPlacementInput('),nodeCtx);
  function move(from,to) {
    const order=serverState.playlist.map(row=>row.entryId?'e:'+row.entryId:'s:'+row.id);
    nodeCtx.applyDragMove({order,from,to},result=>{assert.equal(result.ok,true);});
  }
  function frame(){for(const cb of frames.splice(0))cb();}
  publish(rows);frame();
  return {publish,move,frame,dom,frames,asks,plays,toasts,shared,clears,preps,pickers,removals,stopCount:()=>stops,
    click(target){events.get('click')({target,stopPropagation(){}});},
  };
}
test('plain Live row click before repaint loads the displayed occurrence, not the newer row at the old index',()=>{
 const f=fixture(),node=f.dom.playlist.children[1];
 assert.equal(node.markup,a.title);
 f.move(1,2);
 assert.equal(f.dom.playlist.children[1],node);
 assert.equal(f.shared.state.playlist[1].id,b.id);
 assert.equal(f.frames.length,1);
 f.click(node);
 assert.deepEqual(f.plays,[[a.id,a.entryId,2,false,true]]);
});
test('an active-song switch asks for the clicked row, and existing confirmation still follows it across another reorder',async()=>{
 const f=fixture({playing:true}),node=f.dom.playlist.children[1];
 f.move(1,2);
 f.click(node);
 assert.match(f.asks[0].opts.summary,/曲目甲/);
 f.move(2,1);f.asks[0].resolve(true);await settle();
 assert.deepEqual(f.plays,[[a.id,a.entryId,1,false,true]]);
});
test('two queue occurrences of one song cannot be swapped just because their title and song ID match',()=>{
 const encore=row(a.id,'entry-encore',a.title), f=fixture({rows:[live,a,encore]}),node=f.dom.playlist.children[1];
 f.publish([live,encore,a]);
 f.click(node);
 assert.deepEqual(f.plays,[[a.id,a.entryId,2,false,true]]);
 f.frame();
 assert.equal(f.dom.playlist.children[1],node,'same-song row nodes are intentionally reused');
 f.click(node);
 assert.deepEqual(f.plays.at(-1),[a.id,encore.entryId,1,false,true]);
});
test('old clicked row that was removed is not silently replaced by its neighbor',()=>{
 const f=fixture(),node=f.dom.playlist.children[1];
 f.publish([live,b]);
 f.click(node);
 assert.deepEqual(f.plays,[]);
});
test('legacy rows without entries still load after repaint; a stale unidentified row is not inferred across an old snapshot',()=>{
 const first=row('legacy-a',null,'舊甲'),second=row('legacy-b',null,'舊乙');
 const f=fixture({rows:[live,first,second]});
 const before=f.dom.playlist.children[1];
 f.publish([live,second,first]);f.click(before);
 assert.deepEqual(f.plays,[]);
 f.frame();f.click(f.dom.playlist.children[1]);
 assert.deepEqual(f.plays,[[second.id,null,1,false,true]]);
});
test('normal selection and existing confirmation cancel are unchanged; clear never loads a song from old DOM',async()=>{
 const f=fixture({playing:true});
 f.click(f.dom.playlist.children[1]);
 assert.match(f.asks[0].opts.summary,/曲目甲/);
 f.asks[0].resolve(false);await settle();
 assert.deepEqual(f.plays,[]);
 f.click(f.dom.playlist.children[1]);
 f.asks[1].resolve(true);await settle();
 assert.deepEqual(f.plays,[[a.id,a.entryId,1,false,true]]);
 const g=fixture(),stale=g.dom.playlist.children[1];
 g.publish([],null);
 g.click(stale);
 assert.equal(g.shared.state.playlist.length,0);
 assert.deepEqual(g.plays,[]);
 const local=fixture(),prior=local.dom.playlist.children[1];
 const result=await local.shared.clearPlaylist();
 assert.equal(result.ok,true);
 assert.deepEqual(local.clears,['playlist:update']);
 assert.equal(local.stopCount(),1);
 assert.equal(local.shared.state.playlist.length,0);
 local.click(prior);
 assert.deepEqual(local.plays,[]);
});

test('duplicate entry IDs are not treated as unique, with either one song or separate songs',()=>{
 for(const collision of [row(a.id,a.entryId,a.title), row(b.id,a.entryId,b.title)]){
  const f=fixture({rows:[live,a,collision]});
  f.click(f.dom.playlist.children[1]);
  assert.deepEqual(f.plays,[]);
 }
});
test('a confirmation never uses a different occurrence when clicked row is removed or made ambiguous afterwards',async()=>{
 for(const newRows of [[live,b],[live,a,row(b.id,a.entryId,b.title)]]){
  const f=fixture({playing:true});
  f.click(f.dom.playlist.children[1]);
  assert.match(f.asks[0].opts.summary,/曲目甲/);
  f.publish(newRows);
  f.asks[0].resolve(true);await settle();
  assert.deepEqual(f.plays,[]);
 }
});
test('same-position refreshed identity is still clickable and legacy unchanged captured row still works',()=>{
 const f=fixture(),oldRow=f.dom.playlist.children[1];
 f.publish([live,{...a,title:'updated title'},b]);
 f.click(oldRow);
 assert.deepEqual(f.plays,[[a.id,a.entryId,1,false,true]]);
 const legacy=row('legacy',null,'合成舊列'),g=fixture({rows:[live,legacy,b]});
 g.click(g.dom.playlist.children[1]);
 assert.deepEqual(g.plays,[[legacy.id,null,1,false,true]]);
});

function clickLyrics(f,node) {
  const badge={dataset:{lyricsFix:node.dataset.index},closest(sel){return sel==='[data-lyrics-fix]'?this:node.closest(sel);}};
  f.click(badge);
}

test('Live lyric badge follows its painted row through reorder without loading a live track',()=>{
  const f=fixture(),node=f.dom.playlist.children[1];
  assert.equal(node.markup,a.title);
  f.move(1,2);
  assert.equal(f.dom.playlist.children[1],node);
  assert.equal(f.shared.state.playlist[1].entryId,b.entryId);
  assert.equal(f.frames.length,1);
  clickLyrics(f,node);
  f.frame();
  clickLyrics(f,f.dom.playlist.children[2]);
  clickLyrics(f,f.dom.playlist.children[1]);
  const exact=[[a.id,a.entryId],[a.id,a.entryId],[b.id,b.entryId]];
  assert.deepEqual(f.preps,exact);
  assert.deepEqual(f.pickers,exact);
  assert.deepEqual(f.plays,[]);
  assert.equal(f.shared.state.currentTrackIndex,0);
});

test('a lyric badge on one of two occurrences of the same song follows that occurrence',()=>{
  const encore=row(a.id,'entry-encore',a.title), f=fixture({rows:[live,a,encore]});
  const node=f.dom.playlist.children[1];
  f.move(1,2);
  clickLyrics(f,node);
  assert.deepEqual(f.preps,[[a.id,a.entryId]]);
  assert.deepEqual(f.pickers,[[a.id,a.entryId]]);
  assert.deepEqual(f.plays,[]);
});

test('a removed, ambiguous or unidentifiable painted lyric row cannot open a different song',()=>{
  const wrongSameId={...b,entryId:a.entryId};
  const legacy=row(a.id,undefined,a.title);
  for (const [initial,after] of [
    [[live,a,b],[live,b]],
    [[live,a,b],[live,a,wrongSameId]],
    [[live,legacy,b],[live,b,legacy]],
  ]) {
    const f=fixture({rows:initial}),node=f.dom.playlist.children[1];
    f.publish(after);
    clickLyrics(f,node);
    assert.deepEqual(f.preps,[]);
    assert.deepEqual(f.pickers,[]);
    assert.deepEqual(f.plays,[]);
  }
});

function clickRemove(f,node) {
  f.click({dataset:{remove:node.dataset.index},closest(sel){return sel==='.pi-remove'?this:node.closest(sel);}});
}

test('remove confirms the displayed song when another panel reorders before repaint',async()=>{
  const f=fixture({playing:true}), node=f.dom.playlist.children[1];
  f.move(1,2);
  assert.equal(node.markup,a.title);
  assert.equal(f.shared.state.playlist[1].entryId,b.entryId);
  clickRemove(f,node);
  assert.match(f.asks[0].opts.title,/曲目甲/);
  f.asks[0].resolve(false);await settle();
  assert.deepEqual(f.removals,[]);
  assert.deepEqual(f.plays,[]);
});

test('remove follows the clicked occurrence even with identical titles and a second move during confirmation',async()=>{
  const encore=row(a.id,'entry-encore',a.title);
  const f=fixture({rows:[live,a,encore],playing:true}), node=f.dom.playlist.children[1];
  f.move(1,2);
  clickRemove(f,node);
  f.move(2,1);
  f.frame();
  f.asks[0].resolve(true);await settle();
  assert.deepEqual(f.removals,[a.entryId]);
  assert.equal(f.shared.state.currentTrackIndex,0);
  assert.deepEqual(f.plays,[]);
  assert.equal(f.stopCount(),0);
});

test('remove warns without prompting for a missing, ambiguous, reused or stale legacy row',()=>{
  const legacy=row(a.id,null,a.title);
  for(const [initial,after] of [
    [[live,a,b],[live,b]],
    [[live,a,b],[live,a,{...a}]],
    [[live,a,b],[live,{...b,entryId:a.entryId}]],
    [[live,legacy,b],[live,b,legacy]],
  ]){
    const f=fixture({rows:initial}), node=f.dom.playlist.children[1];
    f.publish(after);
    clickRemove(f,node);
    assert.equal(f.asks.length,0);
    assert.deepEqual(f.toasts,[['playlist.removeRow.changed','warning']]);
    assert.deepEqual(f.removals,[]);
    assert.deepEqual(f.plays,[]);
  }
});
