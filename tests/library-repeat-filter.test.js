'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const panel=read('public/js/media-library.js');
const html=read('public/index.html');
const cut=(t,a,b)=>{const i=t.indexOf(a),j=t.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return t.slice(i,j);};
const tabsMarkup=cut(html,'<div id="lib-filter"','<div id="lib-batch"');
function fixture({n=100,sort='plays',mode='grid',filter='all',collection=false}={}){
 const counts={rows:0,replacements:0,pauses:0};
 const subscriptions=new Map(),windowEvents=new Map(),readRequests=[];
 let locale='zh-TW';
 const scroller={scrollTop:0,scrollHeight:9000,clientHeight:720};
 function el(tag){
  const classes=new Set(), kids=[], events={}, map={};
  let markup='';
  const x={tag,className:'',hidden:false,dataset:{},children:kids,style:{setProperty(){},getPropertyValue(){return '';}}, attrs:{},
   setAttribute(k,v){this.attrs[k]=String(v);},
   classList:{add(k){classes.add(k);},remove(k){classes.delete(k);},contains:k=>classes.has(k),toggle(k,on){if(on)classes.add(k);else classes.delete(k);}},
   appendChild(child){kids.push(child);child.parent=this;return child;},
   replaceChildren(...children){counts.replacements++;kids.splice(0,kids.length,...children);children.forEach(c=>{c.parent=this;});scroller.scrollTop=0;},
   get childNodes(){return kids;},
   querySelector(sel){return map[sel]||null;},
   set innerHTML(s){
    markup=s;
    if(s.includes('lib-separate-preview-transport')){
     for(const m of s.matchAll(/<(audio|button|input|span)[^>]*class="([^"]+)"[^>]*>/g)){
       const names=m[2].split(' ');const n=el(m[1]);for(const name of names)map['.'+name]=n;
     }
    }
    if(s==='')kids.length=0;
   },
   get innerHTML(){return markup;},
   addEventListener(k,cb){events[k]=cb;},fire(k,e={target:this}){return events[k]?.(e);},
   get nextElementSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1];},
   insertAdjacentElement(where,p){assert.equal(where,'afterend');const parent=this.parent;p.parent=parent;parent.children.splice(parent.children.indexOf(this)+1,0,p);},
   remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);},
   get isConnected(){return !!this.parent;},
   focus(){},
  };
  if(tag==='audio')Object.assign(x,{paused:true,currentTime:0,duration:186,play(){this.paused=false;return Promise.resolve();},pause(){counts.pauses++;this.paused=true;}});
  if(tag==='input')Object.assign(x,{min:'0',max:'100',value:'0'});
  return x;
 }
 const nodes={};
 for(const id of ['lib-filter','lib-count','lib-batch','lib-batch-count','lib-batch-queue','lib-batch-backing','lib-batch-clear','lib-batch-practice','lib-batch-word','lib-select-all','lib-refresh'])nodes[id]=el('div');
 const tabs=new Map(),badge=[];
 for(const m of tabsMarkup.matchAll(/data-filter="([^"]+)"/g)){
  const x=el('button');x.dataset.filter=m[1];x.getFake=()=>x;
  x.classList.toggle('is-active',m[1]==='all');x.setAttribute('aria-selected',m[1]==='all');
  const c=el('span');c.dataset.count=m[1];badge.push(c);
  tabs.set(m[1],x);
 }
 assert.equal(tabs.size,6);
 nodes['lib-filter'].querySelectorAll=(sel)=>sel==='[data-count]'?badge:[...tabs.values()];
 const listEl=el('div');
 listEl.querySelectorAll=sel=>sel==='.lib-separate-preview-panel audio'
   ?listEl.children.filter(c=>c.className==='lib-separate-preview-panel').flatMap(c=>[c.querySelector('.lib-separate-preview-vocals'),c.querySelector('.lib-separate-preview-instrumental')]):[];
 listEl.clientWidth=850;listEl.parentElement=scroller;listEl.getBoundingClientRect=()=>({top:-scroller.scrollTop});
 const list=Array.from({length:n},(_,i)=>({id:'s'+i,title:i%3?'合成曲 '+((i*1193)%n):'Song '+((i*983)%n),artist:'Artist '+(i%47),
   duration:186,hasLyrics:i%6!==1,lyricsType:i%7?'lrc':'krc',playCount:(i*23)%53,lastPlayed:0,
   separationStatus:i%2===0?'done':'none',...(i%2===0?{vocalsFile:'v.wav',instrumentalFile:'i.wav'}:{}),
   audioMissing:i%17===1,audioRecovery:i%3?'redownload':'local'}));
 const playlist=collection?{trackIds:list.slice(0,90).map(x=>x.id).reverse()}:null;
 const state=vm.createContext({window:{innerHeight:690,MissingAudio:{statusOf:item=>({key:'missing',kind:item.audioRecovery,text:'synthetic missing'})},addEventListener:(k,h)=>windowEvents.set(k,h)},AppShared:{},document:{getElementById:k=>nodes[k],createElement(tag){if(tag==='div')counts.rows++;return el(tag);}},
    getComputedStyle:()=>({overflowY:'auto'}),renderPlaylistChips(){},
    SocketClient:{connected:()=>true,on:(k,h)=>subscriptions.set(k,h),sendWithCallback:(event,arg,ack)=>readRequests.push({event,arg,ack})},
    missingBatchEl:el('div'),missingBatchState:null,
    cache:list,filterMode:'all',viewMode:mode,listEl,emptyEl:el('aside'),sortSelect:{},
    gridCols:1,VIRTUAL_ROW_STEP:76,VIRTUAL_ROW_GAP:8,GRID_GAP:12,GRID_MIN_CARD:190,GRID_CARD_HEIGHT:238,VIRTUAL_OVERSCAN_ROWS:20,VIRTUAL_MAX_ROWS:100,
    virtualStart:0,virtualEnd:0,restorePendingIds:new Map(),selectedIds:new Set(),practiceBatch:null,wordBatch:null,practiceBatchPreparing:false,backingBatchSubmitting:false,
    tx:(s,vars)=>locale+':'+s+(vars?' '+Object.values(vars).join('|'):''),tr:s=>s,escapeHtml:String,safeHttpUrl:()=>null,
    canReorderCollection:()=>false,fmtDuration:s=>s,fmtDate:s=>s,playlistButtonHtml:()=>'',getActivePlaylist:()=>playlist,
    renderMissingBatch(){},toast(){},console:{warn(){}},
  });
 const forms=cut(panel,"  const filterEl = document.getElementById('lib-filter');",'  // ─── 批次補回');
 const code=[
  "let viewCache=[]; const btnRefresh = document.getElementById('lib-refresh');",
  cut(panel,"  let searchQuery = '';",'  // 歌曲庫篩選'),
  'sortBy = '+JSON.stringify(sort)+';',
  cut(panel,'  function render(list)','  function sortView('),
  cut(panel,'  function layoutMetrics()','  let virtualStart'),
  cut(panel,'  function sortView(','  function scheduleVirtualRender('),
  cut(panel,'  function hasBacking(','  // ─── AI 人聲分離'),
  cut(panel,'  function separationStateOf(','  // 原生控制列'),
  cut(panel,'  function updateRangeFill(','  const pendingSeparationStarts'),
  forms,
  cut(panel,'  function refresh()','  const storageCard'),
  panel.match(/^  if \(btnRefresh\) btnRefresh\.addEventListener\('click', refresh\);$/m)[0],
  cut(panel,'  function renderMissingBatch()','  missingBatchEl.addEventListener('),
  cut(panel,"  SocketClient.on('library:list'","  SocketClient.on('connection-change'"),
  'applyView();'
 ].join('\n');
 vm.runInContext(code,state);
 function click(k){
  const t=tabs.get(k);assert.ok(t);
  nodes['lib-filter'].fire('click',{target:{closest:sel=>sel==='[data-filter]'?t:null}});
 }
 if(filter!=='all')click(filter);
 function audition(){
  const row=listEl.children.find(r=>r.dataset.id&&/lib-separate-preview/.test(r.innerHTML));
  assert.ok(row);
  state.togglePreview(list.find(x=>x.id===row.dataset.id),row);
  const pane=row.nextElementSibling;
  pane.querySelector('.lib-separate-preview-play').fire('click');
  const tracks=listEl.querySelectorAll('.lib-separate-preview-panel audio');
  assert.equal(tracks.length,2);
  tracks.forEach(track=>{assert.equal(track.paused,false);track.currentTime=14.25;});
  return {row,pane,tracks};
 }
 return {click,audition,counts,listEl,tabs,badge,scroller,list,readRequests,at:k=>vm.runInContext(k,state),
  update(list){subscriptions.get('library:list')(list);},
  translate(next){locale=next;windowEvents.get('i18n:change')();},
  refresh(){nodes['lib-refresh'].fire('click');},
  clear(){counts.rows=counts.replacements=counts.pauses=0;}};
}

test('reactivating the selected filter keeps both audition tracks mounted and playing',()=>{
 for(const mode of ['list','grid']){
  const f=fixture({mode,filter:'backing'}),p=f.audition();
  f.scroller.scrollTop=270;
  f.clear();f.click('backing');
  assert.equal(f.scroller.scrollTop,270);
  assert.equal(f.counts.pauses,0,'two tracks must not stop on a no-op filter click');
  assert.equal(f.counts.replacements,0);
  assert.ok(f.listEl.children.includes(p.pane));
  assert.deepEqual(p.tracks.map(x=>x.currentTime),[14.25,14.25]);
  assert.equal(f.tabs.get('backing').attrs['aria-selected'],'true');
 }
});
test('same All in a collection preserves the selected view and audition',()=>{
 const f=fixture({collection:true}),p=f.audition();
 const rows=Array.from(f.at('viewCache'),x=>x.id);
 f.clear();f.click('all');
 assert.ok(f.listEl.children.includes(p.pane));
 assert.deepEqual(Array.from(f.at('viewCache'),x=>x.id),rows);
 assert.equal(f.counts.replacements,0);
});
test('a different filter performs its existing actual row/audio update and tab-state writes',()=>{
 const f=fixture({filter:'backing'}),p=f.audition();
 f.scroller.scrollTop=270;
 f.clear();f.click('no-backing');
 assert.equal(f.scroller.scrollTop,270);
 assert.equal(f.counts.pauses,2);
 assert.equal(f.counts.replacements,1);
 assert.equal(f.listEl.children.includes(p.pane),false);
 assert.equal(f.tabs.get('backing').attrs['aria-selected'],'false');
 assert.equal(f.tabs.get('no-backing').attrs['aria-selected'],'true');
 assert.ok(f.at('viewCache.every(x=>x.separationStatus !== "done")'));
});
test('a real query and different filter build their normal results inside a collection; reactivation retains that view',()=>{
 const f=fixture({collection:true,sort:'title'});
 f.at('searchQuery = "Song"');
 f.at('applyView()');
 f.click('backing');
 assert.ok(f.at('viewCache.length>0 && viewCache.every(x=>x.title.startsWith("Song") && x.separationStatus==="done")'));
 const ordered=Array.from(f.at('viewCache'),x=>x.id);
 const first=f.listEl.children[0];
 f.click('backing');
 assert.ok(f.listEl.children[0]===first,'same rendered row is retained');
 assert.deepEqual(Array.from(f.at('viewCache'),x=>x.id),ordered);
 f.click('no-backing');
 assert.ok(f.at('viewCache.length>0 && viewCache.every(x=>x.title.startsWith("Song") && x.separationStatus==="none")'));
});
test('explicit Refresh, returned library data and locale updates still redraw under the current filter',()=>{
 assert.match(html,/<button id="lib-refresh"[^>]*>/);
 const f=fixture({filter:'backing'});
 f.refresh();
 assert.equal(f.readRequests.length,1);
 assert.equal(f.readRequests[0].event,'library:get');
 f.readRequests[0].ack([{...f.list[0],title:'Accepted refresh'}]);
 assert.deepEqual(Array.from(f.at('viewCache'),x=>x.title),['Accepted refresh']);
 f.update([{...f.list[0],title:'Accepted push'}]);
 assert.deepEqual(Array.from(f.at('viewCache'),x=>x.title),['Accepted push']);
 const row=f.listEl.children[0];
 f.translate('en');
 assert.ok(f.listEl.children[0]!==row,'language update is still a real render');
 assert.match(f.listEl.children[0].innerHTML,/en:library\.batch\.selectOne/);
 assert.equal(f.tabs.get('backing').attrs['aria-selected'],'true');
});
test('missing-audio action count keeps its existing full-library scope and reacts to new data',()=>{
 const f=fixture({collection:true});
 f.click('missing-audio');
 assert.equal(f.at('missingBatchEl.hidden'),false);
 const missing=f.list.filter(x=>x.audioMissing);
 const eligible=missing.filter(x=>x.audioRecovery==='redownload').length;
 assert.match(f.at('missingBatchEl.innerHTML'),new RegExp('missingAudio.batch.start '+eligible+'<'));
 f.update([{...f.list[1],audioMissing:true,audioRecovery:'redownload'}]);
 assert.match(f.at('missingBatchEl.innerHTML'),/missingAudio\.batch\.start 1</);
 f.click('all');
 assert.equal(f.at('missingBatchEl.hidden'),true);
});
