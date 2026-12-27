
'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createPlayerQueue}=require('../server/services/player-mode-queue');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8').replace(/\r\n/g,'\n');
const ui=read('public/js/player-mode.js'), srv=read('server/services/player-mode.js');
const store=read('server/services/library-store.js'), route=read('server/routes/handlers/player-mode.js');
const html=read('public/index.html'), css=read('public/css/player-mode.css'), i18n=require('../public/js/i18n');
const cut=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);assert.ok(x>=0&&y>x,a);return s.slice(x,y);};
const match=(s,re)=>{const result=s.match(re);assert.ok(result,re);return result[0]};
const copy=x=>JSON.parse(JSON.stringify(x));
const ownedDirs=[];
test.after(()=>{for(const dir of ownedDirs) fs.rmSync(dir,{recursive:true,force:true});});
const keyShort='playerMode.status.localAudioUnavailable', keyDetail='playerMode.status.checkLocalAudio';
function fixture(name) {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'player-local-audio-'+name+'-'));ownedDirs.push(folder);
  const A={id:'A',filename:'synth-a.wav',title:'Local Song A',duration:1,playCount:3,lastPlayed:1};
  const B={id:'B',filename:'synth-b.wav',title:'Local Song B',duration:1,playCount:2,lastPlayed:1};
  const C={id:'C',filename:'synth-c.wav',title:'Local Song C',duration:1,playCount:1,lastPlayed:1};
  const disk=Object.fromEntries([A,B,C].map(row=>[row.id,row]));
  const events=[],wire=[],notices=[],plays=[],loads=[],jobsStarted=[],paused=[],usableVideo=new Set();
  const node=()=>({textContent:'',title:'',innerHTML:'',style:{setProperty(){}},querySelectorAll(sel){return this.children.flatMap(n=>n.children.filter(v=>v.dataset.statusKey && sel==='[data-status-key]'));},classList:{values:new Set(),toggle(k,value){if(value) this.values.add(k);else this.values.delete(k);},contains(k){return this.values.has(k);}},dataset:{},children:[],disabled:false,
    append(...v){this.children.push(...v)},replaceChildren(...v){this.children=v},get childElementCount(){return this.children.length;},
    on:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},addEventListener(k,fn){this.on[k]=fn}});
  for(const id of ['pm-now-state','pm-lyrics-status','pm-list','pm-play']) assert.ok(html.includes('id="'+id+'"'),id);
  const queue=createPlayerQueue({random:()=>.5});
  const realLibrary=vm.runInNewContext(cut(store,'function audioExists(', '/**\n * 音檔遺失')+cut(store,'function getLibrary()', '/**\n * 媒體庫面板')+'\n({audioExists,getLibrary})',
    {fs,path,DOWNLOADS_DIR:folder,library:disk});
  const makeWav=row=> {
    const content=Buffer.alloc(46);content.write('RIFF',0);content.writeUInt32LE(38,4);content.write('WAVEfmt ',8);content.writeUInt32LE(16,16);content.writeUInt16LE(1,20);content.writeUInt16LE(1,22);content.writeUInt32LE(8000,24);content.writeUInt32LE(16000,28);content.writeUInt16LE(2,32);content.writeUInt16LE(16,34);content.write('data',36);content.writeUInt32LE(2,40);
    fs.writeFileSync(path.join(folder,row.filename),content);
  };
  [A,B,C].forEach(makeWav);
  const stateContext={queue,mode:'player',playback:{started:false,isPlaying:false,wantPlay:false,currentTime:0},outputSocketId:null,playlists:[],autoplay:false,
    requestMode:'review',playGen:0, libraryStore:{...realLibrary,peekEntry:id=>disk[id],getEntry:id=>disk[id],readLyricLevel:()=> 'none'},
    memory:new Map(),libraryRomanized:null,lyricsPending:new WeakSet(),ctx:{playState:{}},now:()=>10,
    lyricLevelOf:()=> 'none',lrcDefaultOffset:()=>0,findNeverPlayMatch:()=>null,cache:{usage:()=>({bytes:0}),get:key=>usableVideo.has(key)?{meta:{}}:null,has:key=>usableVideo.has(key),readLyrics:()=>({}),readLyricLevel:()=> 'none'},
    toControl(e,p){events.push([e,copy(p)]);if(e==='player:state'||e==='player:now') front.handlers.get(e)(copy(p));else notices.push([e,copy(p)]);},
    toReadOnly(){},syncRecommendations(){},scheduleSave(){},emitDisplayState(){},recommendationsPanel:()=>({items:[]}),continueWithRecommendation:()=>null};
  const s=vm.createContext({...stateContext, isDeepStrictEqual:require('node:util').isDeepStrictEqual});
  vm.runInContext([match(srv,/^const MAX_TITLE = .*;$/m),match(srv,/^const VIDEO_ID_RE = .*;$/m),
    cut(srv,'function clip(','function itemFromVideoId('),
    cut(srv,'  function lyricsFor(','  // ═══════════════════════ 廣播'),
    cut(srv,'  function panelState(','  /** OBS 要的歌曲資料'),
    cut(srv,'  function stopPlayback(','  /** 面板送來的項目'),
    cut(srv,'  function next(', '  function prev('),
    cut(srv,'  function toggle(', '  function seek('),
    cut(srv,'  function libraryItems(', '  /**\n   * 搜尋結果之類清單外的歌'),
    'Object.assign(globalThis, {normalizeItem, playKey, next, toggle, libraryItems, emitState, emitNow, nowPayload});'].join('\n'),s);
  const routes=new Map();
  const routeFns=['play','next','toggle','library:list'].map(event=>route.split('\n').find(l=>l.includes("on('player:"+event+"',")));
  assert.ok(routeFns.every(Boolean));
  vm.runInNewContext(routeFns.join('\n'),{on:(name,fn)=>routes.set(name,fn),obj:x=>x||{}});
  function request(event,data={},callback) {
    const res=copy(routes.get(event)(s,data));wire.push([event,copy(data),res]);callback?.(res);return res;
  }
  const els={state:node(),lyricsStatus:node(),swap:node(),offsetValue:node(),offsetReset:node(),play:node(),next:node(),repeat:node(),shuffle:node(),prev:node(),list:node(),viewTitle:node(),viewSub:node()};
  const front=vm.createContext({handlers:new Map(),state:null,mode:'player',now:null,AbortController,loadedKey:null,audioReady:false,startPending:null,mayRecoverOutput:false,pauseVersion:0,audioGeneration:0,
    seeking:false,lastPreviewKey:'',builtKey:'',jobs:new Map(),known:new Map(),view:{kind:'queue'},viewItems:[],queueFilter:'',els,ICONS:{play:'▶',pause:'⏸'},
    audio:{paused:true,volume:1,src:'',pause(){paused.push(this.src);this.paused=true},removeAttribute(){this.src='';},load(){if(this.src)loads.push(this.src)},play(){plays.push(this.src);return Promise.resolve();}},
    t:(k,v)=>i18n.t(k,v),window:{AppShared:{queueYouTubeImport(url){jobsStarted.push(url);return new Promise(()=>{});}}}, screen:{querySelectorAll:()=>[],classList:{toggle(){}}},
    document:{createElement:node}, SocketClient:{getId:()=> 'synthetic',on(name,fn){front.handlers.set(name,fn)},sendWithCallback:request},
    renderAlignAvailability(){}, renderOutSub(){},renderPreview(){}, switcher:{fromServer(){}},renderAll(){front.renderList();},
    renderNow(){front.renderNowState();front.renderTransport();},requestStart(){assert.fail('modeled canplay not dispatched');},renderQueueTools(){}, accountPlaylistTitle:()=>'',iconButton:()=>node()
  });
  vm.runInContext([
    cut(ui,'  function send(','  function fmtBytes('),cut(ui,'  function el(','  function iconButton('),
    cut(ui,'  function stopAudio(','  async function requestStart('),
    cut(ui,'  function ownsOutput(','  audio.addEventListener'),
    cut(ui,'  function reconcile()', '  function absorbState('),
    cut(ui,'  function absorbState(', "  SocketClient.on('player:mode'"),
    cut(ui,'  function statusFor(', '  /** 佇列搜尋框'),
    cut(ui,'  function renderIndexCell(', '  async function playFromView('),
    cut(ui,'  async function playFromView(', '  async function enqueue('),
    cut(ui,'  function renderNowState(', '  let shownTrackKey'),
    cut(ui,'  function renderTransport(', '  function renderProgress('),
    cut(ui,'  function renderOutput(', "  screen.querySelectorAll('[data-pm-offset]').forEach((button) => {\n    button.addEventListener"),
    cut(ui,"  els.play.addEventListener('click',","  els.shuffle.addEventListener('click',"),
  ].join('\n'),front);
  const id=x=>'lib:'+x.id;
  const list=request('player:library:list').items;assert.deepEqual(list.map(x=>x.key),[id(A),id(B),id(C)]);
  queue.setItems(list.map(s.normalizeItem),id(A)); s.emitState();s.emitNow();
  assert.equal(els.lyricsStatus.textContent,i18n.t('playerMode.lyrics.none'));
  return {A,B,C,id,front,els,queue,wire,events,notices,plays,loads,jobsStarted,paused,request,
    reselect(rows,current) { queue.setItems(rows.map(s.normalizeItem),current); s.emitState();s.emitNow(); },
    reportActive() { Object.assign(s.playback,{started:true,isPlaying:true,wantPlay:true});s.outputSocketId='synthetic';front.audio.paused=false;s.emitState();s.emitNow(); },
    pulse(){s.emitState();s.emitNow();},
    cacheVideo(id){usableVideo.add(id);},
    remove(row){fs.unlinkSync(path.join(folder,row.filename));},restore:makeWav,
    clickRow(i){return els.list.children[i].children[1].on.click();},
    now(){return copy(s.nowPayload());}, settle:()=>new Promise(setImmediate)};
}

test('selecting a queued local song after its audio disappears does not promise a download',async()=>{
  const x=fixture('baseline-disappeared');
  x.remove(x.B);
  await x.clickRow(1);await x.settle();
  assert.deepEqual(x.wire.at(-1),['player:play',{key:x.id(x.B)},{ok:true,key:x.id(x.B)}]);
  assert.equal(x.now().status,'waiting');assert.equal(x.now().ready,false);assert.equal(x.now().audioUrl,null);
  assert.equal(x.front.state.playback.wantPlay,true);
  assert.equal(x.els.state.textContent,i18n.t(keyDetail));
  assert.equal(x.els.state.classList.contains('is-local-audio-unavailable'),true);
  assert.match(html, /id="pm-now-state"[^>]*role="status"/);
  assert.ok(/\.pm-now-state\.is-local-audio-unavailable\s*\{[^}]*white-space:\s*normal/.test(css));
  assert.equal(x.els.lyricsStatus.textContent,i18n.t(keyShort));
  assert.equal(x.els.list.children[1].children[4].children[0]?.textContent,i18n.t(keyShort));
  assert.equal(x.els.list.children[1].children[4].title,i18n.t(keyDetail));
  assert.equal(x.els.play.disabled,false);
  assert.deepEqual(x.loads,[ '/api/player/audio/lib%3AA' ]);
  assert.deepEqual(x.plays,[]);assert.deepEqual(x.jobsStarted,[]);assert.deepEqual(x.notices,[]);
  assert.deepEqual(x.queue.items().map(r=>r.key),[x.id(x.A),x.id(x.B),x.id(x.C)]);
  await x.els.play.on.click();await x.els.play.on.click();
  assert.equal(x.front.state.playback.wantPlay,true);
  assert.equal(x.els.lyricsStatus.textContent,i18n.t(keyShort));
  assert.deepEqual(x.wire.slice(-2).map(v=>[v[0],v[1].playing]),[['player:toggle',false],['player:toggle',true]]);
  assert.deepEqual(x.loads,[ '/api/player/audio/lib%3AA' ]);
});

test('the ordinary retry by selecting B after local reattachment and ordinary Next are unchanged',async()=>{
  const x=fixture('baseline-restored');x.remove(x.B);await x.clickRow(1);
  x.restore(x.B);await x.clickRow(1);await x.settle();
  assert.equal(x.now().ready,true);assert.equal(x.now().key,x.id(x.B));assert.equal(x.front.loadedKey,x.id(x.B));
  assert.equal(x.els.lyricsStatus.textContent,i18n.t('playerMode.lyrics.none'));assert.deepEqual(x.jobsStarted,[]);
  assert.equal(x.els.state.classList.contains('is-local-audio-unavailable'),false);
  await x.els.next.on.click();await x.settle();
  assert.equal(x.now().ready,true);assert.equal(x.now().key,x.id(x.C));assert.equal(x.front.loadedKey,x.id(x.C));
  assert.deepEqual(x.queue.items().map(r=>r.key),[x.id(x.A),x.id(x.B),x.id(x.C)]);
});

test('a missing different row updates its badge without stopping or reloading active local audio',()=>{
  const x=fixture('still-playing-A');x.reportActive();x.remove(x.B);
  const before=[...x.loads], beforePaused=[...x.paused], beforeWire=x.wire.length;
  x.pulse();
  assert.equal(x.now().key,x.id(x.A));
  assert.equal(x.front.audio.paused,false);assert.deepEqual(x.loads,before);assert.deepEqual(x.paused,beforePaused);
  assert.equal(x.wire.length,beforeWire);
  assert.equal(x.els.state.textContent,'');
  assert.equal(x.els.list.children[1].children[4].children[0]?.textContent,i18n.t(keyShort));
});

test('a ready local source only waiting for media canplay is not classified as missing',()=>{
  const x=fixture('local-canplay');
  assert.equal(x.front.audioReady,false);assert.equal(x.now().ready,true);
  assert.equal(x.now().audioUrl,'/api/player/audio/lib%3AA');
  assert.notEqual(x.els.state.textContent,i18n.t(keyDetail));assert.equal(x.els.state.classList.contains('is-local-audio-unavailable'),false);
  assert.equal(x.els.list.children[0].children[4].children[0]?.textContent,i18n.t('playerMode.status.ready'));
});

test('the download hint, in-flight job, and cached ready state remain for a nonlocal source',async()=>{
  const x=fixture('nonlocal');
  const item={key:'yt:Synth123456',title:'Inert download fixture'};
  const routeOnly='https://www.youtube.com/watch?v=Synth123456';
  x.reselect([item],item.key);
  assert.equal(x.els.lyricsStatus.textContent,i18n.t('playerMode.lyrics.waiting'));
  assert.equal(x.els.state.textContent,'');
  await x.clickRow(0);
  assert.deepEqual(x.jobsStarted,[routeOnly],'this records an inert adapter call, with no network');
  assert.equal(x.els.lyricsStatus.textContent,i18n.t('playerMode.lyrics.waiting'));
  assert.equal(x.front.statusFor(x.now()).text,i18n.t('playerMode.status.waiting'));
  x.front.jobs.delete(item.key);x.cacheVideo('Synth123456');x.pulse();
  assert.equal(x.now().ready,true);assert.equal(x.els.lyricsStatus.textContent,i18n.t('playerMode.lyrics.none'));
  assert.equal(x.els.state.classList.contains('is-local-audio-unavailable'),false);
});

test('incomplete legacy, conflicting, pending, failed, and blocked projections retain their existing display',()=>{
  const {front}=fixture('guard-controls');
  const lib={key:'lib:unknown-synthetic',source:'library'};
  for (const item of [
    {...lib,status:'pending'},
    {...lib,status:'waiting',audioUrl:'/api/player/audio/lib%3Aother'},
    {...lib,status:'waiting',ready:true},
    {...lib,status:'waiting',source:undefined},
    {...lib,status:'waiting',key:'yt:Synth123456'},
    {...lib,status:'waiting',key:'lib:'},
    {...lib},
  ]) assert.equal(front.statusFor(item).text,'');
  assert.equal(front.statusFor({...lib,status:'failed',reason:'synthetic'}).text,i18n.t('playerMode.status.failed',{reason:'synthetic'}));
  assert.equal(front.statusFor({...lib,status:'blocked'}).text,i18n.t('playerMode.status.blocked'));
  assert.equal(front.statusFor({...lib,status:'ready'}).text,i18n.t('playerMode.status.ready'));
  front.jobs.set(lib.key,{phase:'downloading',percent:40});
  assert.equal(front.statusFor({...lib,status:'waiting'}).text,i18n.t('playerMode.status.downloading',{percent:40}));
});

test('guide text names the existing Songs control in every supported locale',()=>{
  const values=[];
  try {
    for(const locale of i18n.LOCALES) {
      i18n.setLocale(locale,{persist:false,updateQuery:false});
      const brief=i18n.t(keyShort), detail=i18n.t(keyDetail);
      assert.notEqual(brief,keyShort,locale);
      assert.notEqual(detail,keyDetail,locale);
      assert.notEqual(brief,i18n.t('playerMode.lyrics.waiting'),locale);
      assert.ok(detail.includes(i18n.t('playerMode.view.library')),locale);
      values.push(detail);
    }
    assert.equal(new Set(values).size,5);
  } finally { i18n.setLocale('zh-TW',{persist:false,updateQuery:false}); }
});
