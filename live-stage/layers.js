'use strict';
// Stage K1/K2 feed the output mix. K4 precedes K3, the two-part caption key.
// A preview reads blend weights without mutating any of the on-air latches.
const layerNames=['KEY 1','KEY 2','KEY 3','KEY 4','DSK 字效','DSK 字幕'];
function baseLayers(){
 return {index:0,next:[true,false,false,false,false,false,false],preview:'raw',lever:.5,
  fx:layerNames.map((_,i)=>({src:[2,1,'lyrics',3,0,0][i],value:i===2||i>=4?1:0,alpha:i===0?33:100,x:0,y:0,scale:100,mask:'none',duration:.8,ease:'ease'})),
  me:{mode:'pip',src:[0,2,3,1],level:.5},auxPG:'',auxPV:''}
}
let layers=baseLayers();
const auxBus=paper(W,H),stillBus=paper(W,H),auxFeed=paper(W,H),dskBuffer=paper(W,H),switchMatte=paper(W,H);
let hasStill=false,layerMoving=false;
function layerBusy(){return layerMoving}
function tickLayers(now){
 layerMoving=false;
 for(const l of layers.fx){
   if(!l.fade)continue;
   const u=clamp((now-l.fade.start)/l.duration),warp=cameraCurves[l.ease]?.warp;
   const x=warp?warp(u):l.ease==='linear'?u:smooth(0,1,u);
   l.value=mix(l.fade.from,l.fade.to,x);
   if(u===1)delete l.fade;else layerMoving=true
 }
}
function opacityOf(i,f=bus.level){
 const value=i===0&&bus.mode==='auto'?bus.autoKey:layers.fx[i].value;
 return layers.next[i+1]&&bus.mode!=='auto'?mix(value,value>=.5?0:1,f):value
}
function setLayer(i,value,fade=false){
 if(i===0&&bus.mode==='auto')takeover('manual',true);
 const l=layers.fx[i];
 if(fade&&l.duration>0){
   l.fade={start:nowSec(),from:l.value,to:value};layerMoving=true
 }else{delete l.fade;l.value=value}
 if(value&&i<4)FlyDesk.applyPosition(i);
 if(!i)bus.key=!!value;
 // A direct on-air command consumes an armed preview, avoiding reversal
 // on the next background cut.
 if(i<4&&layers.next[i+1]){layers.next[i+1]=false;if(!layers.next.some(Boolean))layers.next[0]=true}
 dirty=true
}
function finishLayers(){
 const change=layers.next[0];
 if(change)[layers.auxPG,layers.auxPV]=[layers.auxPV,layers.auxPG];
 for(const [i,l] of layers.fx.entries())if(layers.next[i+1])setLayer(i,l.value>=.5?0:1);
 return change
}
function resetManualLayers(){
 const prev=layers.preview,media=layers.fx.map(l=>l.src==='media');
 layers=baseLayers();layers.preview=prev;
 for(const i of [0,1,3])if(media[i])layers.fx[i].src='media';
 layerMoving=false;
 if(initDone)readLayer()
}
function mixLevel(){return bus.mode==='auto'||layers.next[0]?bus.level:0}
function artLevel(i,f){
 const l=layers.fx[i];return opacityOf(i,f)*(i===0?opts.opacity:l.alpha)/100
}
function pasteLayer(out,image,l,alpha){
 if(!alpha)return;
 out.save();out.globalAlpha=clamp(alpha);
 const w=W*l.scale/100,h=H*l.scale/100;
 out.translate((.5+l.x/100)*W,(.5+l.y/100)*H);
 if(l.mask&&l.mask!=='none'){
   out.beginPath();
   if(l.mask==='circle')out.arc(0,0,h*.455,0,tau);
   if(l.mask==='left')out.rect(-w/2,-h/2,w*.5,h);
   if(l.mask==='right')out.rect(0,-h/2,w*.5,h);
   if(l.mask==='scope')out.rect(-w/2,-h*.33,w,h*.66);
   out.clip()
 }
 out.drawImage(image,-w*.5,-h*.5,w,h);out.restore()
}
function paintLayers(out,t,poses,f,preview=false){
 for(let i=preview?0:1;i<2;i++){
   const l=FlyDesk.staged(i,f),alpha=artLevel(i,f);
   if(alpha<=.001)continue;
   if(l.src==='media'||l.pin||l.crop||l.feather||l.blend){
     FlyDesk.paint(out,i,l,t,poses,alpha);continue
   }
   const src=i===0?(bus.mode==='auto'?bus.autoSrc:opts.keySrc):l.src;
   if(src==='still'&&hasStill)pasteLayer(out,stillBus.canvas,l,alpha);
   // The output bus is never an input to an upstream key.
   else if(poses[src]){
      feedCamera(t,poses[src],keyFill,true);
      shadeKey(poses[src],frameLook.blend);pasteLayer(out,keyFill.canvas,l,alpha)
   }
 }
}
const plainCaption=i=>{const l=layers.fx[i];return l.scale===100&&!l.x&&!l.y&&l.mask==='none'};
// Submit the lyric slices before the stage fills the GPU queue. Use the
// otherwise idle subtitle buffer at native size for the plain full DSK.
// Never reuse a fill at another time or with a different camera or look.
let preparedDSK;
function prepareDSK(t,a,look){
 preparedDSK=null;
 if(!opts.lyrics||track.musicOnly||opts.lyricLayout!=='full'||!plainCaption(4)||!plainCaption(5)||
    artLevel(4,bus.level)!==1||artLevel(5,bus.level)!==1||!artLevel(2,bus.level))return;
 typeset(t,a,dskBuffer,'full',look);
 preparedDSK={t,a,look}
}
function drawDSK(out,t,a,f,look){
 if(!opts.lyrics||track.musicOnly)return;
 const art=opts.lyricLayout!=='single'?artLevel(4,f):0,sub=opts.lyricLayout!=='art'?artLevel(5,f):0;
 if(art===1&&sub===1&&plainCaption(4)&&plainCaption(5)){
   if(preparedDSK?.look===look&&preparedDSK.t===t&&preparedDSK.a===a){
     blit(out,dskBuffer.canvas,false);preparedDSK=null;return
   }
   typeset(t,a,ctx,'full',look);blit(out,ctx.canvas,false);return
 }
 if(art){typeset(t,a,ctx,'art',look);pasteLayer(out,ctx.canvas,layers.fx[4],art)}
 if(sub){typeset(t,a,dskBuffer,'single',look);pasteLayer(out,dskBuffer.canvas,layers.fx[5],sub)}
}
function makeAux(t,poses,monitor=true,needsB=true){
 const mode=layers.me.mode;
 const monitorMix=monitor&&(layers.preview==='me'||layers.preview==='quad'&&mode==='quad');
 if(program60){
   if(layers.auxPG!=='me'&&!(needsB&&layers.auxPV==='me')&&!monitorMix)return
 }else if(!monitorMix&&layers.auxPV!=='me'&&layers.auxPG!=='me'){
   let used=false;
   for(let i=0;i<4&&i<layers.fx.length;i++){
     const l=layers.fx[i];
     if((l.value||l.fade||layers.next[i+1])&&l.src==='me'){used=true;break}
   }
   if(!used)return
 }
 drawAux(t,poses,mode)
}
function drawAux(t,poses,activeMode){
 const {src,level}=layers.me,c=auxBus;
 c.fillStyle='#030306';c.fillRect(0,0,W,H);
 const show=(i,x,y,w,h,alpha=1)=>{
   const p=poses[src[i]]||poses[0];feedCamera(t,p,auxFeed);
   c.save();c.globalAlpha=alpha;
   const ratio=w/h;
   const cw=Math.min(W,H*ratio),ch=Math.min(H,W/ratio);
   c.drawImage(auxFeed.canvas,clamp((W-cw)*.5+p.x*W*.5,0,W-cw),(H-ch)*.5,cw,ch,x,y,w,h);c.restore()
 };
 if(activeMode==='quad'){
   for(let i=0;i<4;i++){
     const qx=(i%2)*W/2,qy=Math.floor(i/2)*H/2;
     show(i,qx,qy,W/2-2,H/2-2);
     c.fillStyle='rgba(10,10,9,.78)';c.fillRect(qx+8,qy+8,116,24);
     c.fillStyle='#e9b949';c.font='600 13px Mono,sans-serif';
     c.fillText('CAM '+((src[i]??i)+1),qx+16,qy+24)
   }
 }
 else if(activeMode==='split'){show(0,0,0,W*.5-1,H);show(1,W*.5+1,0,W*.5-1,H)}
 else{
   show(0,0,0,W,H);
   if(activeMode==='pip'){
      const size=.19+level*.32,x=W*(.975-size),y=H*.044;
      c.strokeStyle='#edd9a7';c.lineWidth=2;c.strokeRect(x-1,y-1,W*size+2,H*size+2);
      show(1,x,y,W*size,H*size)
   }else show(1,0,0,W,H,level)
 }
}
function routeSubmix(t,poses,monitor=true,needsB=true,keepProgram=false){
 makeAux(t,poses,monitor,needsB);
 if(!keepProgram){
   if(layers.auxPG==='me')blit(A,auxBus.canvas);
   else if(layers.auxPG==='still'&&hasStill)blit(A,stillBus.canvas)
 }
 if(needsB){
   if(layers.auxPV==='me')blit(B,auxBus.canvas);
   else if(layers.auxPV==='still'&&hasStill)blit(B,stillBus.canvas)
 }
 // A and B now contain their own copies of the routed mix. The scratch can
 // serve a different operator preview without changing either output.
 if(monitor&&layers.preview==='quad'&&layers.me.mode!=='quad')drawAux(t,poses,'quad')
}
let snapPreview,previewShot,previewPlan;
function preflightNext(t,now){
 if(view!=='pro'||layers.preview!=='next'||bus.mode!=='auto')return;
 const shot=plan[atShot(t)+1];
 if(!shot){previewShot=null;return}
 if(previewShot===shot&&previewPlan===plan&&thumbTime>=0)return;
 const hold={...bus},target=shot.start+Math.min(1.8,(shot.end-shot.start)*.43);
 snapPreview??=paper(W,H);
 try{
   follow(target);
   redraw(target,now,snapPreview);previewShot=shot;previewPlan=plan
 }finally{Object.assign(bus,hold)}
}
function drawPreview(t,poses,pgm,next){
 const mode=layers.preview;
 if(mode==='next'&&bus.mode==='auto'&&previewShot&&!dispatch.next){blit(pvw,snapPreview.canvas);return}
 if(mode==='raw'){
   blit(pvw,B.canvas);
   if(FlyDesk.state.pending)FlyDesk.output(pvw,t,poses,next,frameLook,1,true);
   return
 }
 if(mode==='clean'){blit(pvw,cleanFeed.canvas);return}
 if(mode==='me'||mode==='quad'){blit(pvw,auxBus.canvas);return}
 if(mode==='still'&&hasStill){blit(pvw,stillBus.canvas);return}
 const f=mode==='rehearse'?layers.lever:1,level=layers.next[0]?f:0;
 mixCameras(switchMatte,bus.transition,level);
 paintLayers(switchMatte,t,poses,f,true);
 const pose=level>.5?next:pgm,keyPose=poses[bus.mode==='auto'?bus.autoSrc:opts.keySrc];
 FlyDesk.output(switchMatte,t,poses,pose,{...frameLook,hasKey:!!keyPose&&opacityOf(0,f)>0,keyPose},f,true);
 blit(pvw,switchMatte.canvas)
}
// External pop-out PVW & second-screen Multiview monitors
const extMonitors={pvw:null,mv:null};
const monitorDom={pvName:null,pgName:null,pvMode:null};
const tallyDom={key1:null,layerToggle:null,layerInfo:null,layerWork:null,slots:[],pvws:[],airs:[],tabs:[],ties:[],lastTitle:'',lastInfo:'',lastKey1:'',lastAir:[]};
function activeMonitor(key){
 const m=extMonitors[key];
 if(!m)return null;
 if(m.win.closed){extMonitors[key]=null;return null}
 return m
}
function cachedMonitorEl(prop,id){
 const cur=monitorDom[prop];
 if(cur&&cur.isConnected!==false)return cur;
 return monitorDom[prop]=$(id)
}
const monitorFailureHint='獨立監看無法更新，請重新開啟監看視窗。';
function monitorContext(canvas){
 const ctx=canvas?.getContext('2d');
 if(!ctx)throw Error('Monitor canvas unavailable');
 return ctx
}
function monitorFailure(key,reason){
 try{window.StageDiagnostics?.report?.('monitor-error',{target:key==='pvw'?'pvw':'multiview',reason})}catch{}
 notice(monitorFailureHint)
}
function failedMonitor(key,w,reason){
 // An optional confidence window must never stop the programme renderer.
 // Do not retire a replacement window when a stale layout/copy fails.
 if(extMonitors[key]?.win!==w)return;
 extMonitors[key]=null;
 press(key==='pvw'?'popPVW':'popMultiview',false);
 try{if(!w.closed)w.close()}catch{}
 monitorFailure(key,reason)
}
// The detached monitor documents share the desk's language, not its DOM.
// Update labels in place so a language change preserves the live canvases.
const monitorText=s=>window.StageLocale?.t(s)??s;
function labelMonitor(m){
 if(!m||m.win.closed)return;
 const doc=m.win.document;
 const lang=window.StageLocale?.current()||'zh-TW';
 if(doc.documentElement.lang!==lang)doc.documentElement.lang=lang;
 const title=monitorText(m.cams?'聲嶼 Live Stage · 獨立多畫面監看（第二螢幕）':'聲嶼 Live Stage · 獨立 PVW 監看');
 if(doc.title!==title)doc.title=title;
 if(!m.cams)return;
 const barSpan=doc.querySelector('.bar span'),hint=monitorText('點機位送 PVW · Shift + 點機位直接切 PGM');
 if(barSpan&&barSpan.textContent!==hint)barSpan.textContent=hint;
 const std=doc.getElementById('mvModeStd'),stdText=monitorText('標準全覽');
 if(std&&std.textContent!==stdText)std.textContent=stdText;
 const cams=doc.getElementById('mvModeCams'),camsText=monitorText('純多機牆 ('+m.count+' 機最大)');
 if(cams&&cams.textContent!==camsText)cams.textContent=camsText;
 const big=doc.getElementById('mvModeBig'),bigText=monitorText('PVW / PGM 雙大監看');
 if(big&&big.textContent!==bigText)big.textContent=bigText;
 for(let i=0;i<m.cams.length;i++)monitorCamera(m.cams[i],rigs[i],lang);
}
function monitorCamera(tile,rig,lang=window.StageLocale?.current()||'zh-TW'){
 const raw=rig?.name||'',custom=!!rig?.customName;
 if(tile.lastRaw===raw&&tile.lastCustom===custom&&tile.lastLang===lang)return;
 tile.lastRaw=raw;tile.lastCustom=custom;tile.lastLang=lang;
 const shown=custom?raw:monitorText(raw);
 if(tile.name.textContent!==shown)tile.name.textContent=shown;
}
addEventListener('stage-language-change',()=>{
 labelMonitor(extMonitors.pvw);labelMonitor(extMonitors.mv);
 syncMonitorNames();
});
function openMonitor(key,button,open,init){
 const prev=extMonitors[key]?.win;
 if(prev&&!prev.closed){prev.focus();return}
 let w;
 try{
   w=open();
   if(!w||w.closed)throw Error('Monitor unavailable');
   init(w);
   w.addEventListener('pagehide',()=>{
     if(extMonitors[key]?.win===w){extMonitors[key]=null;press(button,false)}
   },{once:true});
   press(button,true);syncExternalMonitors();invalidate()
 }catch{
   extMonitors[key]=null;press(button,false);
   if(w&&!w.closed){
     try{w.close()}catch{}
     monitorFailure(key,'unavailable');return
   }
   notice(window.StageHost?.active?'無法開啟監看視窗，請重新開啟導播台再試。':'瀏覽器已封鎖監看視窗，請允許本頁開啟彈出視窗。')
 }
}
function openPopoutPVW(){
 openMonitor('pvw','popPVW',()=>window.open('','elitesand-pvw','width=960,height=580,resizable=yes'),renderPVW)
}
function renderPVW(w){
 w.document.head.innerHTML='<style>*{box-sizing:border-box}body{margin:0;background:#0a0a09;color:#edebe4;font:13px/1.4 sans-serif;display:grid;grid-template-rows:auto 1fr;height:100vh}.bar{display:flex;align-items:center;gap:10px;padding:6px 12px;background:#151513;border-bottom:1px solid #2a2a26}.bar b{color:#8fcb9b;font-family:monospace}.bar span{color:#a8a59b;font-size:12px}.wrap{display:grid;place-items:center;padding:8px;min-height:0}canvas{width:100%;height:100%;object-fit:contain;border:1px solid #8fcb9b;background:#000}</style>';
 w.document.body.innerHTML='<div class="bar"><b>PVW</b><span id="extPvName">預備畫面</span></div><div class="wrap"><canvas id="c"></canvas></div>';
 const c=w.document.getElementById('c');c.width=W;c.height=H;
 extMonitors.pvw={win:w,ctx:monitorContext(c),nameEl:w.document.getElementById('extPvName')};
 labelMonitor(extMonitors.pvw);
}
function renderMultiviewDOM(w,mode='std'){
 const n=channels.length;
 const cols=n<=6?3:4,rows=Math.ceil(n/cols);
 // Match exact 16:9 tile ratios between top PVW/PGM row and bottom CAM grid so there are zero giant black bars.
 const topRatio=1;
 const botRatio=rows===1?.65:rows===2?(cols===3?1.33:1.0):1.5;
 const gridRows=mode==='std'?'auto '+topRatio+'fr '+botRatio+'fr':'auto 1fr';
 w.document.head.innerHTML=`<style>
  *{box-sizing:border-box}
  body{margin:0;background:#070706;color:#edebe4;font:12px/1.25 "Noto Sans TC","Microsoft JhengHei",sans-serif;display:grid;grid-template-rows:${gridRows};gap:6px;padding:6px;height:100vh;overflow:hidden}
  .bar{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;padding:4px 10px;background:#151513;border:1px solid #2a2a26;border-radius:3px}
  .bar b{color:#e9b949;font-family:monospace;letter-spacing:.04em;margin-right:4px}
  .bar span{color:#a8a59b;font-size:11px;margin-right:auto}
  .bar button{background:#1c1c19;color:#edebe4;border:1px solid #3a3a34;border-radius:3px;padding:3px 10px;font-size:12px;cursor:pointer}
  .bar button.on{background:#e9b949;color:#151309;border-color:#e9b949;font-weight:700}
  .top{display:grid;grid-template-columns:1fr 1fr;gap:6px;min-height:0;min-width:0}
  .cams{display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));gap:6px;min-height:0;min-width:0}
  .box{position:relative;display:grid;place-items:center;border:2px solid #2a2a26;background:#030303;min-height:0;min-width:0;overflow:hidden;cursor:pointer;border-radius:2px}
  .box:hover{border-color:#87713c}
  .box.pg{border-color:#f0503c}
  .box.pv{border-color:#8fcb9b}
  .box.both{border-color:#f0503c;box-shadow:inset 0 0 0 2px #8fcb9b}
  canvas{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain;background:#000}
  .umd{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:6px;padding:3px 8px;background:linear-gradient(to top,rgba(5,5,5,.88),rgba(5,5,5,.58));font-family:monospace;font-size:12px;pointer-events:none}
  .umd b{color:#e9b949;font-weight:700}
  .umd em{font-style:normal;color:#edebe4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .umd i{margin-left:auto;font-style:normal;font-weight:700;padding:1px 5px;border-radius:2px;font-size:11px}
  .box.pg .umd b{color:#f0503c}.box.pg .umd i{background:#f0503c;color:#160906}
  .box.pv .umd b{color:#8fcb9b}.box.pv .umd i{background:#8fcb9b;color:#0b160d}
  .box.both .umd b{color:#f0503c}.box.both .umd i{background:#f0503c;color:#160906}
  .top .umd{top:0;bottom:auto;background:linear-gradient(to bottom,rgba(5,5,5,.86),rgba(5,5,5,.45));font-size:13px;padding:4px 10px}
 </style>`;
 const topHtml=mode==='cams'?'':`<div class="top">
   <div class="box pv"><canvas id="mvPv" width="${W}" height="${H}"></canvas><div class="umd"><b>PVW</b><em id="mvPvN"></em><i>PVW</i></div></div>
   <div class="box pg"><canvas id="mvPg" width="${W}" height="${H}"></canvas><div class="umd"><b>PGM</b><em id="mvPgN"></em><i>PGM</i></div></div>
 </div>`;
 const camsHtml=mode==='big'?'':`<div class="cams">${channels.map(i=>`<div class="box" id="mv${i}" data-c="${i}"><canvas id="mvC${i}" width="384" height="216"></canvas><div class="umd"><b>CAM ${i+1}</b><em id="mvN${i}"></em><i id="mvT${i}"></i></div></div>`).join('')}</div>`;
 w.document.body.innerHTML=`<div class="bar"><b>LIVE STAGE MULTIVIEW</b><span></span>
   <button id="mvModeStd" class="${mode==='std'?'on':''}"></button>
   <button id="mvModeCams" class="${mode==='cams'?'on':''}"></button>
   <button id="mvModeBig" class="${mode==='big'?'on':''}"></button>
 </div>${topHtml}${camsHtml}`;
 const cams=mode==='big'?[]:channels.map(i=>{
   const box=w.document.getElementById('mv'+i);
   box.onclick=e=>assignCamera(!e.shiftKey,i);
   return {box,ctx:monitorContext(w.document.getElementById('mvC'+i)),name:w.document.getElementById('mvN'+i),tag:w.document.getElementById('mvT'+i)}
 });
 const pvEl=w.document.getElementById('mvPv'),pgEl=w.document.getElementById('mvPg');
 extMonitors.mv={
   win:w,mode,count:n,
   pv:mode==='cams'?null:monitorContext(pvEl),pg:mode==='cams'?null:monitorContext(pgEl),
   pvN:w.document.getElementById('mvPvN'),pgN:w.document.getElementById('mvPgN'),
   cams
 };
 labelMonitor(extMonitors.mv);
 for(const layout of ['Std','Cams','Big']){
   w.document.getElementById('mvMode'+layout).onclick=()=>{
     if(rebuildMonitorLayout(w,layout.toLowerCase())){syncExternalMonitors();invalidate()}
   }
 }
}
function rebuildMonitorLayout(w,mode){
 if(extMonitors.mv?.win!==w)return false;
 try{renderMultiviewDOM(w,mode);return true}
 catch{failedMonitor('mv',w,'unavailable');return false}
}
function rebuildExternalMultiview(){
 if(extMonitors.mv&&!extMonitors.mv.win.closed){
   if(rebuildMonitorLayout(extMonitors.mv.win,extMonitors.mv.mode||'std'))invalidate()
 }
}
function openPopoutMultiview(){
 openMonitor('mv','popMultiview',()=>window.open('','elitesand-multiview','width=1440,height=840,resizable=yes'),renderMultiviewDOM)
}
// A new song reloads this page and closes its windows. Reopen the ones that were
// open, never one the operator closed. A second song may arrive before the first
// is ready, so an unused note stays until then.
const monitorNote='livepv.monitors.reopen';
let monitorsRestored=false;
addEventListener('stage-reload',()=>{
 if(!monitorsRestored)return;
 const open=key=>extMonitors[key]&&!extMonitors[key].win.closed;
 try{sessionStorage.setItem(monitorNote,JSON.stringify({pvw:!!open('pvw'),mv:open('mv')?extMonitors.mv.mode||'std':''}))}catch{}
});
addEventListener('stage-ready',()=>{
 monitorsRestored=true;
 let note;
 try{note=JSON.parse(sessionStorage.getItem(monitorNote));sessionStorage.removeItem(monitorNote)}catch{}
 if(!window.StageHost?.active||!note)return;
 if(note.pvw)openPopoutPVW();
 if(note.mv){
   openPopoutMultiview();
   if(['cams','big'].includes(note.mv)&&extMonitors.mv)rebuildMonitorLayout(extMonitors.mv.win,note.mv)
 }
},{once:true});
addEventListener('pagehide',()=>{
 for(const monitor of Object.values(extMonitors))if(monitor&&!monitor.win.closed)monitor.win.close()
});
function syncMonitorNames(){
 const preview=activeMonitor('pvw'),mv=activeMonitor('mv');
 if(!preview&&!mv)return;
 const pvNameEl=cachedMonitorEl('pvName','pvName');
 const pvText=pvNameEl?pvNameEl.textContent:'';
 if(preview){
   const pvModeEl=cachedMonitorEl('pvMode','pvMode');
   const modeText=pvModeEl?.selectedOptions?.[0]?.textContent;
   const full=monitorText(pvText)+' · '+monitorText(modeText);
   if(preview.lastName!==full){preview.lastName=full;preview.nameEl.textContent=full}
 }
 if(mv){
   if(mv.pvN){
     const shown=monitorText(pvText);
     if(mv.lastPvN!==shown){mv.lastPvN=shown;mv.pvN.textContent=shown}
   }
   if(mv.pgN){
     const pgNameEl=cachedMonitorEl('pgName','pgName');
     const shown=monitorText(pgNameEl?pgNameEl.textContent:'');
     if(mv.lastPgN!==shown){mv.lastPgN=shown;mv.pgN.textContent=shown}
   }
 }
}
// Only actual 60 Hz confidence-thumbnail writes opt in; legacy feeds copy as before.
// Surface lifetimes, backing dimensions and 2D context loss/restoration invalidate a copy.
const thumbFrames=new WeakMap();
let thumbSerial=0;
function thumbFrame(ctx){
 const c=ctx.canvas;
 let f=thumbFrames.get(ctx);
 if(!f){
   f={};thumbFrames.set(ctx,f);
   const reset=()=>{f.version=++thumbSerial};
   c.addEventListener('contextlost',reset);c.addEventListener('contextrestored',reset)
 }
 if(f.width!==c.width||f.height!==c.height){
   f.width=c.width;f.height=c.height;f.version=++thumbSerial
 }
 return f
}
function markMonitorThumb(ctx){thumbFrame(ctx).version=++thumbSerial}
function copyMonitorThumb(tile,feed){
 if(!thumbFrames.has(feed)){blit(tile.ctx,feed.canvas);tile.srcFrame=null;return}
 const src=thumbFrame(feed).version,dst=thumbFrame(tile.ctx).version;
 if(tile.srcFrame===src&&tile.dstFrame===dst)return;
 blit(tile.ctx,feed.canvas);tile.srcFrame=src;tile.dstFrame=dst
}
function syncExternalMonitors(){
 const preview=activeMonitor('pvw'),mv=activeMonitor('mv');
 if(!preview&&!mv)return;
 const pvwCanvas=pvw.canvas;
 if(preview)try{blit(preview.ctx,pvwCanvas)}
 catch{failedMonitor('pvw',preview.win,'render-failed')}
 if(mv)try{
   if(mv.count!==channels.length){rebuildMonitorLayout(mv.win,mv.mode);return}
   if(mv.pv)blit(mv.pv,pvwCanvas);
   if(mv.pg)blit(mv.pg,pg.canvas);
   const lang=window.StageLocale?.current()||'zh-TW';
   const cams=mv.cams,curPg=bus.pg,curPv=bus.pv;
   for(let i=0;i<cams.length;i++){
     const tile=cams[i];
     if(smallFeeds[i])copyMonitorThumb(tile,smallFeeds[i]);
     const isPg=curPg===i,isPv=curPv===i;
     const cls=isPg&&isPv?'box both':isPg?'box pg':isPv?'box pv':'box';
     if(tile.lastCls!==cls){
       tile.lastCls=cls;
       tile.box.className=cls;
       const tag=isPg&&isPv?'PGM/PVW':isPg?'PGM':isPv?'PVW':'';
       const disp=isPg||isPv?'':'none';
       if(tile.lastTag!==tag){tile.lastTag=tag;tile.tag.textContent=tag}
       if(tile.lastDisp!==disp){tile.lastDisp=disp;tile.tag.style.display=disp}
     }
     monitorCamera(tile,rigs[i],lang);
   }
 }catch{failedMonitor('mv',mv.win,'render-failed')}
}
function selectKeyLayer(i,alsoPreview=false){
 layers.index=clamp(i,0,layerNames.length-1);
 if(alsoPreview&&layers.index<4){
   if(bus.mode==='auto')takeover('manual',true);
   layers.next[layers.index+1]=!layers.next[layers.index+1];
   if(!layers.next.some(Boolean))layers.next[0]=true;
   if(layers.preview==='raw')layers.preview='full';
 }
 readLayer();invalidate()
}
function readLayer(){
 const index=layers.index,l=layers.fx[index];
 if($('keyPick'))$('keyPick').value=index;
 const list=channels.map(i=>[i,camLabel(i)]);
 const srcOptions=[...list,...(hasStill?[['still','定格庫']]:[])].filter(([k])=>index!==0||typeof k==='number');
 fill($('layerSrc'),srcOptions);
 const curSrc=index===0?opts.keySrc:l.src;
 $('layerSrc').value=curSrc;$('layerSrc').hidden=index===2||index>=4;
 // Sync main console quick KEY bar directly to whichever KEY 1-4 is currently selected
 const activeKeyIdx=index<4?index:0;
 const ak=layers.fx[activeKeyIdx];
 if($('keyEditBadge'))$('keyEditBadge').textContent='KEY '+(activeKeyIdx+1);
 if($('keySrc')){
   const mainOpts=[...list,...(activeKeyIdx>0?[...(hasStill?[['still','定格庫']]:[])]:[])];
   fill($('keySrc'),mainOpts);
   $('keySrc').value=activeKeyIdx===0?(bus.mode==='auto'&&bus.autoKey>0?bus.autoSrc:opts.keySrc):ak.src;
 }
 if($('opacity')){
   const opVal=activeKeyIdx===0?opts.opacity:ak.alpha;
   $('opacity').value=opVal;print('alpha',Math.round(opVal)+'%');
 }
 for(const key of ['alpha','mask','x','y','scale','duration','ease'])$('ly-'+key).value=index===0&&key==='alpha'?opts.opacity:l[key];
 for(let i=0;i<4;i++){
   const x=$('sub'+i);fill(x,list);x.value=layers.me.src[i];x.hidden=i>1&&layers.me.mode!=='quad'
 }
 $('subLayout').value=layers.me.mode;$('subMix').value=layers.me.level*100;
 $('pvMode').value=layers.preview;$('prevFader').value=layers.lever*100;
 $('prevFader').hidden=layers.preview!=='rehearse';
 $('stillPV').disabled=!hasStill;
 $('pvMode').querySelector('[value=still]').disabled=!hasStill;
 for(let i=0;i<7;i++)press('tie'+i,layers.next[i]);
 updateLayerTally()
}
function cacheTallyDom(){
 tallyDom.key1=$('key1');
 tallyDom.layerToggle=$('layerToggle');
 tallyDom.layerInfo=$('layerInfo');
 tallyDom.layerWork=$('layerWork');
 tallyDom.slots.length=4;tallyDom.pvws.length=4;tallyDom.airs.length=4;
 for(let i=0;i<4;i++){
   tallyDom.slots[i]=$('kSlot'+i);
   tallyDom.pvws[i]=$('kPvw'+i);
   tallyDom.airs[i]=$('kAir'+i);
 }
 tallyDom.tabs.length=6;tallyDom.ties.length=6;
 for(let i=0;i<6;i++){
   tallyDom.tabs[i]=$('kTab'+i);
   tallyDom.ties[i]=$('tie'+(i+1));
 }
 tallyDom.lastTitle=tallyDom.lastInfo=tallyDom.lastKey1='';
 tallyDom.lastAir.length=0
}
function updateLayerTally(){
 if(!tallyDom.layerWork||tallyDom.layerWork.isConnected===false)cacheTallyDom();
 const index=layers.index,l=layers.fx[index],v=opacityOf(index);
 const title=layerNames[index]+' '+Math.round(v*100)+'%';
 if(tallyDom.lastTitle!==title){tallyDom.lastTitle=title;print('layerToggle',title)}
 tallyDom.layerToggle?.classList.toggle('hot',v>0);
 if(layers.auxPG)print('pgName',layers.auxPG==='me'?'M/E 2':'STILL');
 if(layers.auxPV)print('pvName',layers.auxPV==='me'?'M/E 2':'STILL');
 // Always update the direct KEY 1-4 bus strip on the main console AND in the floating panel
 const activeKeyIdx=index<4?index:0;
 const activeLive=opacityOf(activeKeyIdx)>.01;
 if(tallyDom.key1){
   const kText=activeKeyIdx===0&&bus.autoKey>0?'自動 ON':'KEY '+(activeKeyIdx+1)+(activeLive?' ON':' OFF');
   if(tallyDom.lastKey1!==kText){tallyDom.lastKey1=kText;print('key1',kText)}
   press('key1',activeLive);
 }
 for(let i=0;i<4;i++){
   const live=opacityOf(i)>.01;
   const pvwArmed=!!layers.next[i+1];
   const slot=tallyDom.slots[i];
   if(slot){
     slot.classList.toggle('selected',activeKeyIdx===i);
     tallyDom.pvws[i].classList.toggle('pvw',pvwArmed);
     const airEl=tallyDom.airs[i];
     airEl.classList.toggle('live',live);
     const airText=live?'ON AIR':'OFF';
     if(tallyDom.lastAir[i]!==airText){tallyDom.lastAir[i]=airText;airEl.textContent=airText}
   }
   const tab=tallyDom.tabs[i];
   if(tab){
     tab.classList.toggle('selected',index===i);
     tab.classList.toggle('live',live);
     tab.classList.toggle('pvw',pvwArmed);
   }
 }
 for(let i=4;i<6;i++){
   const tab=tallyDom.tabs[i];
   if(tab){
     tab.classList.toggle('selected',index===i);
     tab.classList.toggle('live',opacityOf(i)>.01);
     tab.classList.toggle('pvw',!!layers.next[i+1]);
   }
 }
 if(tallyDom.layerWork&&!tallyDom.layerWork.hidden){
   const info=Math.round(index===0?opts.opacity:l.alpha)+'%';
   if(tallyDom.lastInfo!==info){tallyDom.lastInfo=info;print('layerInfo',info)}
   for(let i=0;i<6;i++)tallyDom.ties[i]?.classList.toggle('live',opacityOf(i)>.01)
 }
}
function initLayers(){
 // Build direct KEY 1-4 bus strip right in the main Pro console (#keyBusStrip)
 const strip=$('keyBusStrip');
 if(strip){
   strip.replaceChildren();
   for(let i=0;i<4;i++){
     const slot=el('div',undefined,'keySlot');slot.id='kSlot'+i;
     const selBtn=el('button',undefined,'kSel');selBtn.id='kPvw'+i;
     selBtn.title='選取 KEY '+(i+1)+' 編輯並切換 PVW 預覽（綠燈＝預覽中）';
     selBtn.innerHTML='<span>KEY '+(i+1)+'</span><i class="kDot"></i>';
     selBtn.onclick=()=>selectKeyLayer(i,true);
     const airBtn=el('button','OFF','kAir');airBtn.id='kAir'+i;
     airBtn.title='直接切換 KEY '+(i+1)+' 播出（紅燈＝已播出）';
     airBtn.onclick=()=>{
       layers.index=i;
       const cur=opacityOf(i);
       setLayer(i,cur>=.5?0:1,false);
       readLayer()
     };
     slot.append(selBtn,airBtn);strip.append(slot)
   }
 }
 if($('keyQuickFade'))on('keyQuickFade',()=>{
   const i=layers.index<4?layers.index:0,l=layers.fx[i];
   setLayer(i,(l.fade?.to??opacityOf(i))>=.5?0:1,true);readLayer()
 });
 if($('popPVW'))on('popPVW',openPopoutPVW);
 if($('popMultiview'))on('popMultiview',openPopoutMultiview);
 $('layerWork').innerHTML=`
 <div id="tieBar"><b>NEXT</b><span id="tieGroup" class="seg"></span><button id="tieReset">只切背景</button>
 <button id="rehearse">預演轉場</button><input hidden id="prevFader" type="range" aria-label="只在 PVW 推桿" min="0" max="100"></div>
 <div class="keyTabsBar"><b>選取圖層</b>${layerNames.map((n,i)=>'<button class="kTab" id="kTab'+i+'">'+n+'</button>').join('')}<select hidden id="keyPick" aria-label="選擇合成層"></select></div>
 <div><select id="layerSrc" aria-label="圖層訊號"></select>
 <button id="layerToggle"></button><button id="layerFade">淡入／出</button>
 <label>濃度 <input id="ly-alpha" type="range" min="0" max="100"></label><output id="layerInfo"></output></div>
 <details class="layerAdv"><summary>進階設定（位置、縮放、遮罩、淡入速度）</summary>
 <div><label>X <input id="ly-x" type="number" min="-100" max="100"> %</label>
 <label>Y <input id="ly-y" type="number" min="-100" max="100"> %</label>
 <label>縮放 <input id="ly-scale" type="number" min="5" max="300"> %</label>
 <select id="ly-mask" aria-label="圖層遮罩"><option value="none">無遮罩</option><option value="circle">圓形</option><option value="left">左側</option><option value="right">右側</option><option value="scope">寬銀幕</option></select>
 <label>時間 <input id="ly-duration" type="number" min="0" max="12" step=".1"> s</label>
 <select id="ly-ease" aria-label="圖層速度曲線"></select>
 <button id="lyHome">重設構圖</button></div></details>
 <div><b>M/E 2</b><select id="subLayout" aria-label="合成模式"><option value="pip">子母畫面</option><option value="split">左右分割</option><option value="quad">四分割</option><option value="mix">交叉混合</option></select>
 ${[0,1,2,3].map(i=>'<select id="sub'+i+'" aria-label="子畫面 '+(i+1)+'"></select>').join('')}
 <input type="range" id="subMix" aria-label="子畫面尺寸或混合量"><button id="subPV">送 PVW</button><button id="subQuadPV">四分割預覽</button><button id="stillStore">擷取 PGM</button><button id="stillPV">定格送 PVW</button></div>`;
 for(const [i,title] of ['BKGD',...layerNames].entries()){
    const b=el('button',title);b.id='tie'+i;
    b.onclick=()=>{
      if(bus.run||bus.level){notice('請先完成轉場');return}
      if(bus.mode==='auto')takeover();
      layers.next[i]=!layers.next[i];
      if(!layers.next.some(Boolean))layers.next[0]=true;
      readLayer();invalidate()
    };$('tieGroup').append(b)
 }
 for(let i=0;i<layerNames.length;i++){
   on('kTab'+i,()=>selectKeyLayer(i,false))
 }
 on('subQuadPV',()=>{layers.preview='quad';readLayer();invalidate()});
 on('tieReset',()=>{if(!bus.run&&!bus.level){layers.next=baseLayers().next;readLayer();invalidate()}});
 fill($('keyPick'),layerNames.map((n,i)=>[i,n]));
 fill($('ly-ease'),Object.entries(cameraCurves).filter(([id])=>id!=='smooth').map(([id,x])=>[id,x.title]));
 $('keyPick').onchange=e=>{layers.index=+e.target.value;readLayer()};
 $('pvMode').onchange=e=>{layers.preview=e.target.value;readLayer();invalidate()};
 $('layerSrc').onchange=e=>{
   const src=e.target.value;
   if(!layers.index){opts.keySrc=+src;syncControls()}
   else {
     window.DeskMedia?.preferLayerSource?.(layers.index,src,channels,hasStill);
     layers.fx[layers.index].src=isNaN(+src)?src:+src
   }
   invalidate()
 };
 for(const prop of ['alpha','x','y','scale','duration','mask','ease']){
    const node=$('ly-'+prop);
    node.oninput=()=>{
       if(node.value==='')return;
       const v=node.tagName==='SELECT'?node.value:clamp(+node.value,+node.min,+node.max);
       layers.fx[layers.index][prop]=v;
       if(prop==='alpha'&&!layers.index){opts.opacity=v;syncControls()}
       dirty=true
    };
    node.onchange=readLayer
 }
 on('lyHome',()=>{Object.assign(layers.fx[layers.index],{x:0,y:0,scale:100,mask:'none'});readLayer();invalidate()});
 const toggle=fade=>{
   const i=layers.index,l=layers.fx[i];
   if(i>=4&&(!opts.lyrics||opts.lyricLayout===(i===4?'single':'art'))){
     opts.lyrics=true;opts.lyricLayout='full';l.value=0;syncControls()
   }
   setLayer(i,(l.fade?.to??opacityOf(i))>=.5?0:1,fade);readLayer()
 };
 on('layerToggle',()=>toggle(false));on('layerFade',()=>toggle(true));
 on('rehearse',()=>{layers.preview=layers.preview==='rehearse'?'raw':'rehearse';readLayer();invalidate()});
 $('prevFader').oninput=e=>{layers.lever=e.target.value/100;dirty=true};
 for(let i=0;i<4;i++)$('sub'+i).onchange=e=>{layers.me.src[i]=+e.target.value;invalidate()};
 $('subMix').oninput=e=>{layers.me.level=e.target.value/100;dirty=true};
 $('subLayout').onchange=e=>{layers.me.mode=e.target.value;readLayer();invalidate()};
 const send=mode=>{
   if(bus.run||bus.level){notice('請先完成轉場');return}
   takeover();
   // Sending a new background supersedes the recalled cue, like choosing a PVW camera.
   if(FlyDesk.state.pending){FlyDesk.chosen(true);if(bus.transition!=='glyph')bus.transition=opts.transition}
   layers.auxPV=mode;layers.next[0]=true;layers.preview='raw';readLayer();invalidate()
 };
 on('subPV',()=>send('me'));on('stillPV',()=>send('still'));
 on('stillStore',()=>{blit(stillBus,pg.canvas);hasStill=true;readLayer();
   notice(session.capture?.still?'定格已更新；本段重播仍用先前的定格。要錄下新定格，請另錄一段。':'已擷取 PGM 至定格庫')});
 cacheTallyDom();
 readLayer()
}
