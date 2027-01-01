'use strict';
// One operator. PVW contains a draft. It must never mutate the on-air pose, even
// when the green and red buses point to the same physical camera.
const FlyDesk=(()=>{
 const slotsKey='live-stage.memories.v2';
 const loadedKeyInputs=new Set();
 const state={drafts:{},pending:null,preview:null,program:null,record:false,editKey:false,interlude:false};
 const optsForMemory=['transition','seconds','opacity','keySrc','keyBlend','light','wall','led','ledSrc','showPalette','fx','atmosphere','typeStyle','wallSrc'];
 const names=['疊影','前景','歌詞','外部'];
 const memory=Array(8).fill(null);
 const buffer=paper(W,H),mat=paper(W,H),inset=paper(W,H);
 const videos=()=>window.DeskMedia;
 const waiting=()=>!bus.level&&!bus.run;
 function okCue(){
   if(session.play||!waiting()){notice('先完成目前轉場或回放');return false}
   return true
 }

 function adjust(a,trim){
   if(!trim)return a;
   const h=clamp(a.h*trim.zoom,Math.min(.4,a.h),Math.max(8,a.h));
   if(trim.pan||a.freeAim){
     const target=panTarget(a.target||[0,a.y,0],a,-trim.dx*(trim.panHeight||h)*ratio*.5,trim.dy);
     return {...a,h,target,y:target[1],freeAim:true,roll:trim.level?0:clamp(a.roll+trim.roll,-.52,.52)}
   }
   // Eye compensation can exceed one frame on an off-centre Live2D input.
   // Clamp only the operator's offset, preserving the optical centre on zoom.
   const x=a.eyeAnchor?a.x*a.h/h+clamp(trim.dx,-.86,.86):clamp(a.x+trim.dx,-.86,.86);
   const p={...a,h,x,y:clamp(a.y+trim.dy,-.3,2.54),
      roll:trim.level?0:clamp(a.roll+trim.roll,-.52,.52)};
   p.side=Math.abs(p.x)<.18?0:Math.sign(p.x);
   if(trim.dx){p.inkSide=p.x<0?-1:1;p.inkMargin=960*(1+Math.abs(p.x))-285/p.h-52}
   return p
 }
 function preview(a,t,base){
   if(state.pending)a=poseFor(state.pending.rig,t,base);
   return adjust(a,state.preview)
 }
 function chosen(isPreview){
   state.pending=null;
   if(isPreview){state.preview=null;layers.preview='raw';$('pvMode').value='raw'}
   else state.program=null;
   update()
 }
 function reset(){state.drafts={};state.program=state.preview=state.pending=null;state.interlude=false;state.editKey=false;if($('cover')){press('cover',false);print('cover','全螢幕插播')}update()}
 function staged(i,f=1){
   const orig=layers.fx[i],next=state.drafts[i];
   if(!next||!f)return orig;
   if(f===1)return {...orig,...next};
   return {...orig,...Object.fromEntries(Object.keys(next).map(k=>[k,mix(orig[k],next[k],f)]))}
 }
 function stagePosition(){
   const i=layers.index,l=layers.fx[i];
   return state.drafts[i]??={x:l.x,y:l.y,scale:l.scale}
 }
 function applyPosition(i){
   if(state.drafts[i]){Object.assign(layers.fx[i],state.drafts[i]);delete state.drafts[i]}
 }
 function finish(change){
   for(let i=0;i<4;i++)applyPosition(i);
   if(!change)return;
   const p=state.pending;
   [state.program,state.preview]=[state.preview,state.program];
   if(!p)return;
   busRig.set(bus.pg,copy(p.rig));
   Object.assign(opts,p.settings);
   if(p.show)globalThis.ProShow?.recall(p.show);
   resolveShowWall();
   layers.fx=copy(p.fx);
   layers.me=copy(p.me);
   bus.key=!!layers.fx[0].value;layers.next=baseLayers().next;
   layers.auxPG=p.aux;bus.transition=opts.transition;state.pending=null;
   syncControls();readLayer();update();
   if((opts.led&&!channels.includes(opts.ledSrc))||(opts.wall==='feed'&&!channels.includes(opts.wallSrc)))
     notice('記憶中的螢幕機位已不存在，請重新選擇螢幕來源。');
   return true // The confirmed memory rig now owns PGM.
 }
 function save(i){
   if(!okCue())return;
   const fx=copy(layers.fx);
   fx.forEach((l,j)=>{delete l.fade;l.value=opacityOf(j,0)});
   const settings=Object.fromEntries(optsForMemory.map(k=>[k,opts[k]]));
   if(bus.mode==='auto'&&bus.autoKey>0)settings.keySrc=bus.autoSrc;
   memory[i]={cam:bus.pg,rig:copy(programRig(bus.pg,audio.currentTime)),trim:copy(state.program),
     settings,show:globalThis.ProShow?.memory(),fx,me:copy(layers.me),aux:layers.auxPG};
   state.record=false;
   try{localStorage.setItem(slotsKey,JSON.stringify(memory));notice('已儲存 M'+(i+1)+' · CAM '+(bus.pg+1))}
   catch{notice('已暫存記憶，瀏覽器無法寫入本機')}
   update()
 }
 function recall(i){
   const p=memory[i];if(!p||!okCue())return;
   if(!hasStill&&[1,3].some(j=>p.fx[j].value>0&&p.fx[j].alpha>0&&p.fx[j].src==='still')){
     notice('這個記憶格用到定格畫面，請先按「擷取 PGM」再叫用。');return
   }
   if(!channels.includes(p.cam)||p.aux==='me'&&!mixReady(p.me,id=>channels.includes(id))||
      !p.fx.every((l,j)=>!l.value||l.src!=='media'||videos()?.get(j)||j===3&&videos()?.hasPage())||
      p.fx[0].value&&p.fx[0].src!=='media'&&!channels.includes(p.settings.keySrc)||
      p.fx.some((l,j)=>l.value&&j>0&&typeof l.src==='number'&&!channels.includes(l.src))||
      p.aux==='still'&&!hasStill){notice('記憶來源尚未就緒，請先補齊機位或外部素材');return}
   if(dispatch.once)dispatch.once=false;
   state.drafts={};assignCamera(true,p.cam);
   state.pending=copy(p);state.pending.slot=i;state.preview=copy(p.trim);
   layers.auxPV=p.aux;layers.preview='raw';layers.next=baseLayers().next;
   bus.transition=p.settings.transition;readLayer();update();invalidate();
   if($('memoryMode').value==='auto')take(true)
 }
 function mixReady(me,available){
   const {mode,src,level}=me||{};
   if(!Array.isArray(src))return false;
   // A mix at either stop uses just one input. Hidden quad slots do not block PIP.
   if(mode==='mix')return (level===1||available(src[0]))&&(level===0||available(src[1]));
   return available(src[0])&&available(src[1])&&(mode!=='quad'||available(src[2])&&available(src[3]))
 }
 function update(){
   if(!$('memPads'))return;
   for(const [i,b] of [...$('memPads').children].entries()){
     const p=memory[i];
     b.disabled=!p&&!state.record;
     b.title=state.record?'儲存目前 PGM 至 M'+(i+1):p?'CAM '+(p.cam+1)+' · '+p.settings.seconds+' 秒':'尚未儲存';
     b.classList.toggle('hasCue',!!p);press(b,state.pending?.slot===i)
   }
   press('memStore',state.record);print('memStore',state.record?'選記憶格':'儲存');
   press('deskRescue',rescueBust.active);
   print('deskRescue',rescueBust.active?'解除固定':'固定半身');
   for(const b of $('speedRack').children)press(b,+(state.pending?.settings.seconds??opts.seconds)===+b.dataset.speed);
   if(typeof $('keyTune').showPopover==='function'&&$('keyTune').matches(':popover-open'))syncTools()
 }
 function cancelPending(){
   if(state.pending){state.pending=null;bus.transition=opts.transition;update()}
 }
 function removedCamera(i,move){
   const p=state.pending;
   if(!p||session.play)return;
   const keep=id=>id!==i;
   const usesRemoved=
     p.cam===i||
     p.aux==='me'&&!mixReady(p.me,keep)||
     p.fx[0]?.value>0&&p.fx[0].src!=='media'&&p.settings.keySrc===i||
     p.fx.some((l,j)=>j>0&&l.value>0&&typeof l.src==='number'&&l.src===i)||
     p.settings.led&&p.settings.ledSrc===i||
     p.settings.wall==='feed'&&p.settings.wallSrc===i;
   if(!usesRemoved){
     // Only the loaded preview follows physical cameras. The saved slot is immutable.
     p.cam=move(p.cam);
     for(const k of ['keySrc','ledSrc','wallSrc'])if(Number.isInteger(p.settings[k]))p.settings[k]=move(p.settings[k],0);
     for(const layer of p.fx)if(Number.isInteger(layer.src))layer.src=move(layer.src,0);
     if(Array.isArray(p.me?.src))p.me.src=p.me.src.map(id=>move(id,0));
     return
   }
   state.pending=null;
   if(layers.auxPV===p.aux)layers.auxPV='';
   if(p.trim&&Object.keys(p.trim).every(k=>state.preview?.[k]===p.trim[k]))state.preview=null;
   if(layers.next[0]){bus.run=null;bus.level=0}
   if(bus.transition===p.settings.transition)bus.transition=opts.transition;
   update()
 }
 function source(i,l){
   if(l.src==='media')return videos()?.get(i);
   if(l.src==='still')return hasStill?stillBus.canvas:null;
   return null
 }
 function overlay(c,image,l,amount){
   if(!image||amount<=.001||image.readyState<2)return;
   c.save();c.globalCompositeOperation=({screen:'screen',add:'lighter',normal:'source-over'})[l.blend]||c.globalCompositeOperation;
   const crop=clamp((l.crop||0)/100,0,.45),edge=clamp((l.feather||0)/100,0,.44);
   if(crop||edge){
     const x=W*crop,y=H*crop;
     mat.clearRect(0,0,W,H);mat.drawImage(image,0,0,W,H);
     mat.save();mat.globalCompositeOperation='destination-in';
     for(const vert of [true,false]){
       const g=mat.createLinearGradient(0,0,vert?0:W,vert?H:0);
       const f=Math.max(.00001,Math.min(.49-crop,edge));
       for(const [u,v] of [[crop,0],[crop+f,1],[1-crop-f,1],[1-crop,0]])g.addColorStop(u,'rgba(0,0,0,'+v+')');
       mat.fillStyle=g;mat.fillRect(0,0,W,H)
     }
     mat.restore();image=mat.canvas
   }
   pasteLayer(c,image,l,amount);c.restore()
 }
 function paint(c,i,l,t,poses,amount,settings=opts,preview=false){
   if(!amount||i===2)return;
   let image=source(i,l);
   if(!image&&typeof l.src==='number'){
      const p=poses[i===0?settings.keySrc:l.src];if(!p)return;
      const pin=l.pin===true;feedCamera(t,p,inset,!pin);
      if(!pin){blit(keyFill,inset.canvas);shadeKey(p,frameLook.blend);image=keyFill.canvas}else image=inset.canvas
   }
   overlay(c,image,l,amount)
 }
 // Pack K1 and K2 into the first mix. K4 stays in output space above the
 // transition, with K3 lyrics drawn last. No input can point back to output.
 function memoryFeed(t,poses){
   const p=state.pending;
   if(!p)return;
   for(let j=0;j<2;j++){
     const l=p.fx[j];paint(B,j,l,t,poses,l.value*(j===0?p.settings.opacity:l.alpha)/100,p.settings,true)
   }
 }
 function output(c,t,poses,a,look,f,preview=false){
   const delta=state.pending?(preview?1:f):0;
   const pending=state.pending;
   const p=staged(3,preview?1:f),q=pending?.fx[3];
   if(!preview&&state.interlude&&!rescueBust.active&&!window.TalkCamera?.active)overlay(c,videos()?.get(4),{scale:100,x:0,y:0},1);
   const strength=artLevel(3,f)*(1-delta);
   paint(c,3,p,t,poses,strength);
   if(delta)paint(c,3,q,t,poses,q.value*q.alpha/100*delta,pending.settings);
   if(!preview)videos()?.syncPage(((p.src==='media'?strength:0)+(q?.src==='media'?delta*q.value*q.alpha/100:0))*(1-bus.fade),delta>.5?q:p);
   const lyric=delta>.5?pending.fx[2]:staged(2,preview?1:f);
   const alpha=mix(artLevel(2,f),pending?pending.fx[2].value*pending.fx[2].alpha/100:0,delta);
   const top=preview?null:videos()?.top();
   if(alpha>.001&&opts.lyrics){
      if(alpha>=.999&&!lyric.x&&!lyric.y&&lyric.scale===100&&!lyric.feather&&!lyric.crop&&lyric.mask==='none'){
         drawDSK(top||c,t,a,f,look)
      }else{
         buffer.clearRect(0,0,W,H);drawDSK(buffer,t,a,f,look);overlay(top||c,buffer.canvas,lyric,alpha)
      }
   }
 }
 function pvEvents(){
   const pv=$('pv');
   const blank=()=>({zoom:1,dx:0,dy:0,roll:0,level:false});
   const prep=()=>{
     if(!okCue())return false;
     if(bus.mode==='auto')takeover();
     if(state.editKey){layers.preview='full';$('pvMode').value='full'}
     else{state.preview??=blank();layers.preview='raw';$('pvMode').value='raw'}
     return true
   };
   let start;
   pv.oncontextmenu=e=>e.preventDefault();
   pv.onpointerdown=e=>{
     if(start||![0,2].includes(e.button)||!okCue())return;
     const r=pv.getBoundingClientRect();
     const song=track,paused=audio.paused,pg=bus.pg,cam=bus.pv,mode=bus.mode,
       pending=state.pending,aux=layers.auxPV,view=layers.preview,key=state.editKey,index=layers.index;
     start={id:e.pointerId,x:e.clientX,y:e.clientY,alt:e.button===2,w:Math.min(r.width,r.height*16/9),
       current:()=>track===song&&audio.paused===paused&&bus.pg===pg&&bus.pv===cam&&bus.mode===mode&&
         state.pending===pending&&layers.auxPV===aux&&layers.preview===view&&state.editKey===key&&(!key||layers.index===index)};
     pv.setPointerCapture(e.pointerId);e.preventDefault()
   };
   pv.onpointermove=e=>{
     if(!start||e.pointerId!==start.id)return;
     if(start.current){
       // A click only selects/focuses the canvas. Take over only for a drag on the same preview.
       if(Math.max(Math.abs(e.clientX-start.x),Math.abs(e.clientY-start.y))<3)return;
       if(!start.current()||!prep()){start=null;return}
       start.current=null;start.ref=copy(state.preview);start.l=copy(staged(layers.index));
       if(!state.editKey)start.height=previewBase()
     }
     const dx=(e.clientX-start.x)/start.w,dy=(e.clientY-start.y)*16/9/start.w;
     if(state.editKey){
       const l=stagePosition();
       l.x=clamp(start.l.x+100*dx,-100,100);l.y=clamp(start.l.y+100*dy,-100,100)
     }else if(state.preview&&start.ref){
       if(start.alt){state.preview.roll=clamp(start.ref.roll+dx*.91,-.52,.52);state.preview.level=false}
       else{
         state.preview.pan=true;
         // Keep horizontal trim in the original NDC units for scene memories.
         // Anchor its scale when the drag begins so a zoom cannot move the target.
         state.preview.panHeight=start.height;
         const oldX=start.ref.dx*(start.ref.panHeight||start.height)/start.height;
         state.preview.dx=clamp(oldX+2*dx,-32,32);
         state.preview.dy=clamp(start.ref.dy+dy*start.height,-12,12)
       }
     }
     invalidate()
   };
   pv.onlostpointercapture=e=>{if(start&&e.pointerId!==start.id)return;start=null;readLayer()};
   pv.addEventListener('wheel',e=>{
      e.preventDefault();if(!prep())return;
      const amount=Math.exp(clamp(e.deltaY,-180,180)*.0013);
      if(state.editKey){const l=stagePosition();l.scale=clamp(l.scale/amount,5,300);readLayer()}
      else state.preview.zoom=clamp(state.preview.zoom*amount,.17,6);
      invalidate()
   },{passive:false});
   function previewBase(){return snapshot(state.pending?.rig||programRig(bus.pv,audio.currentTime),audio.currentTime).h*(state.preview?.zoom||1)}
   on('zeroRoll',()=>{state.editKey=false;if(prep()){state.preview.roll=0;state.preview.level=true;invalidate()}});
   on('resetPv',()=>{state.preview=null;invalidate()});
   pv.title='拖曳平移 · 滾輪縮放 · 右鍵橫拖調整傾角'
 }

 function syncTools(){
   const i=layers.index,l=layers.fx[i];
   if(i>3)return;
   for(const k of ['blend','crop','feather'])if(document.activeElement!==$('key-'+k))$('key-'+k).value=l[k]??(k==='blend'?'normal':0);
   press('posKey',state.editKey);press('pipKey',!!l.pin);
   $('pipKey').hidden=i!==0;$('lyricGear').hidden=i!==2;
   $('keySrc').hidden=i===2;$('mediaIn').hidden=i===2;
   $('keySrc').disabled=l.src==='media';
   if(l.src==='media'){
     if(!$('keySrc').querySelector('[value="media"]'))$('keySrc').append(new Option('已載入外部來源','media'));
     $('keySrc').value='media'
   }
   $('lyricRow').hidden=i!==2;
   $('posKey').textContent=state.editKey?'結束定位':'PVW 定位';
 }
 function openKey(i){
   if(!okCue())return;
   const pop=$('keyTune');
   if(pop.matches(':popover-open'))pop.hidePopover();
   state.editKey=false;selectKeyLayer(i,i!==2||opacityOf(i)<.01);
   layers.preview='full';$('pvMode').value='full';
   $('mediaIn').replaceChildren();
   if(i!==2)videos()?.mount($('mediaIn'),i);
   print('keyHeading','KEY '+(i+1)+' · '+names[i]);syncTools();
   pop.showPopover();
   const rect=$('kSlot'+i).getBoundingClientRect();
   pop.style.left=Math.max(6,Math.min(innerWidth-pop.offsetWidth-9,rect.right-pop.offsetWidth*.63))+'px';
   pop.style.top=Math.max(5,rect.top-pop.offsetHeight-7)+'px'
 }
 function init(){
   try{
     const saved=JSON.parse(localStorage.getItem(slotsKey));
     if(Array.isArray(saved))saved.slice(0,8).forEach((p,i)=>{
       if(p&&Number.isInteger(p.cam)&&Array.isArray(p.rig?.keys)&&p.rig.keys.length&&p.rig.keys.every(k=>k.v?.length===(p.rig.aimMode?10:7)&&k.v.every(Number.isFinite))&&p.fx?.length===6&&p.settings&&p.me)memory[i]=p
     })
   }catch{}
   $('pvMode').before(Object.assign(el('button','0°','stripBtn'),{id:'zeroRoll',title:'預覽傾角回正'}),Object.assign(el('button','復位','stripBtn'),{id:'resetPv',title:'還原預覽構圖'}));
   pvEvents();
   $('fx').after(Object.assign(el('div'),{id:'speedRack'}));
   const seconds=$('seconds'),applyDeskSeconds=seconds.onchange;
   function setSeconds(v){
     // A recalled memory is a PVW draft; only a desk edit recompiles and saves the show.
     if(state.pending)state.pending.settings.seconds=v;
     else if(v!==opts.seconds){seconds.value=String(v);applyDeskSeconds.call(seconds)}
     update();invalidate()
   }
   for(const [v,n] of [[.15,'快'],[.5,'中'],[1.5,'慢']]){
     const b=el('button',n+' '+v+'s');b.dataset.speed=v;
     b.onclick=()=>{if(waiting())setSeconds(v)};$('speedRack').append(b)
   }
   const keys=$('keys'),pop=el('div');pop.id='keyTune';pop.popover='manual';
   pop.innerHTML='<div class="controlTitle"><b id="keyHeading"></b><button id="keyTuneClose" aria-label="關閉圖層細項">關閉</button></div><div id="mediaIn"></div><div class="tuneRow"><button id="posKey">PVW 定位</button><button id="pipKey">子畫面</button><button id="lyricGear">歌詞樣式</button><select id="key-blend" aria-label="混合模式"><option value="normal">正常</option><option value="screen">濾色</option><option value="add">加亮</option></select></div><div class="tuneRow"><label>裁切<input id="key-crop" type="range" min="0" max="40"></label><label>羽化<input id="key-feather" type="range" min="0" max="40"></label></div>';
   document.body.append(pop);
   pop.prepend(keys.querySelector('.slider'));pop.prepend(keys.querySelector('.keyQuickBar'));
   pop.prepend(pop.querySelector('.controlTitle'));
   $('dsk').parentElement.id='lyricRow';pop.append($('lyricRow'));
   $('led').parentElement.id='ledRow';$('layerWork').append($('ledRow'));
   const mediaRow=el('div');mediaRow.id='coverRow';mediaRow.innerHTML='<b>總輸出</b><div id="coverIn"></div><button id="cover" disabled>全螢幕插播</button>';
   $('layerWork').append(mediaRow);videos()?.mount($('coverIn'),4);
   on('cover',()=>{state.interlude=!state.interlude;if(state.interlude)videos()?.restart(4);press('cover',state.interlude);print('cover',state.interlude?'回到舞台':'全螢幕插播');invalidate()});
   window.addEventListener('deskmediachange',e=>{
     const {index:i,ready}=e.detail;
     if(i===4){if(!ready&&state.interlude)$('cover').click();$('cover').disabled=!ready;return}
     if(![0,1,3].includes(i))return;
     const retired=!ready&&loadedKeyInputs.delete(i);
     if(ready)loadedKeyInputs.add(i);
     const p=state.pending;
     // A retired input cannot arm a later replacement via an idle recalled copy.
     // Leave storage, transitions already in progress and unrelated layers alone.
     if(retired&&p?.fx[i].src==='media'&&p.fx[i].value&&!bus.run&&!bus.level&&!session.play){
        p.fx[i].src=i?1:p.settings.keySrc;p.fx[i].value=0
     }
     layers.fx[i].src=ready?'media':(i?1:opts.keySrc);
     if(!ready)setLayer(i,0);readLayer();syncTools();invalidate()
   });
   for(const prop of ['blend','crop','feather'])$('key-'+prop).oninput=e=>{
     layers.fx[layers.index][prop]=prop==='blend'?e.target.value:+e.target.value;invalidate()
   };
   on('keyTuneClose',()=>pop.hidePopover());
   const bar=pop.querySelector('.controlTitle');
   bar.onpointerdown=e=>{
     if(e.target.closest('button'))return;
     const r=pop.getBoundingClientRect();bar.setPointerCapture(e.pointerId);
     bar.onpointermove=ev=>{
       pop.style.left=clamp(r.left+ev.clientX-e.clientX,0,innerWidth-r.width)+'px';
       pop.style.top=clamp(r.top+ev.clientY-e.clientY,0,innerHeight-r.height)+'px'
     };bar.onlostpointercapture=()=>bar.onpointermove=null
   };
   document.addEventListener('pointerdown',e=>{
      if(!pop.matches(':popover-open')||pop.contains(e.target)||e.target.closest('#keyBusStrip')||state.editKey&&e.target===$('pv'))return;
      pop.hidePopover()
   },true);
   document.addEventListener('keydown',e=>{if(e.code==='Escape'&&pop.matches(':popover-open'))pop.hidePopover()});
   $('pv').addEventListener('dblclick',()=>{state.editKey=false;if(pop.matches(':popover-open'))pop.hidePopover()});
   on('lyricGear',()=>{pop.hidePopover();window.openLyricControls()});
   on('posKey',()=>{
     state.editKey=!state.editKey;
     if(state.editKey){
        const i=layers.index;
        if(bus.mode==='auto')takeover();
        layers.next[i+1]=opacityOf(i,0)<.5;
        if(!layers.next.some(Boolean))layers.next[0]=true;
        layers.preview='full';readLayer();invalidate();
        notice('拖曳 PVW 或滾輪縮放，CUT 或 AUTO 送出')
     }
     syncTools()
   });
   on('pipKey',()=>{const l=layers.fx[0];l.pin=!l.pin;
      if(l.pin){l.prePinAlpha=opts.opacity;opts.opacity=100}else opts.opacity=l.prePinAlpha??33;
      l.alpha=opts.opacity;
      Object.assign(l,l.pin?{scale:31,x:31,y:-30}:{scale:100,x:0,y:0});readLayer();syncTools();invalidate()});
   pop.addEventListener('toggle',()=>{if(!pop.matches(':popover-open'))state.editKey=false});
   for(const [j,n] of names.entries()){
      const b=$('kPvw'+j);
      b.firstChild.textContent='K'+(j+1)+' '+n;
      b.title='預覽與調整 KEY '+(j+1)+' · '+n;
      b.onclick=()=>openKey(j)
   }
   const controls=el('div');controls.id='memHeader';
   controls.innerHTML='<b>情境記憶</b><select id="memoryMode" aria-label="記憶叫用方式"><option value="pv">送 PVW</option><option value="auto">直接 AUTO</option></select><button id="memStore">儲存</button><button id="deskRescue" title="鎖定固定半身救場，音樂不中斷">固定半身</button>';
   const pads=el('div');pads.id='memPads';keys.append(controls,pads);
   memory.forEach((_,i)=>{const b=el('button','M'+(i+1));b.onclick=()=>state.record?save(i):recall(i);pads.append(b)});
   on('memStore',()=>{state.record=!state.record;update()});
   on('deskRescue',()=>{toggleRescueBust();update()});
   $('keys').querySelector('h2').textContent='圖層';
   const sizePanel=()=>{
     if(view!=='pro')return;
     // The KEY detail editor is fixed and may have been dragged to another edge.
     // Keep its existing position whenever there is still room after resizing.
     if(pop.matches(':popover-open')){
       const r=pop.getBoundingClientRect();
       const x=clamp(r.left,0,Math.max(0,innerWidth-r.width));
       const y=clamp(r.top,0,Math.max(0,innerHeight-r.height));
       if(x!==r.left)pop.style.left=x+'px';
       if(y!==r.top)pop.style.top=y+'px'
     }
     const space=Math.max(177,innerHeight-$('sources').getBoundingClientRect().bottom-23);
     const work=$('workFloat'),keys=$('keys').getBoundingClientRect();
     work.style.maxHeight=space+'px';
     if(keys.width)work.style.setProperty('--work-width',Math.min(keys.width,innerWidth-keys.left-12)+'px');
     if(work.style.left&&!work.hidden){
       work.style.left=clamp(work.offsetLeft,8,Math.max(8,innerWidth-work.offsetWidth-8))+'px';
       work.style.top=clamp(work.offsetTop,8,Math.max(8,innerHeight-work.offsetHeight-8))+'px'
     }
   };
   const ro=new ResizeObserver(sizePanel);ro.observe($('deck'));ro.observe($('keys'));ro.observe($('workFloat'));window.addEventListener('resize',sizePanel);
   $('deskRescue').addEventListener('click',()=>{if(rescueBust.active){state.interlude=false;press('cover',false);print('cover','全螢幕插播')}});
   $('pvMode').addEventListener('change',()=>{state.editKey=false});
   $('autoBack').textContent='交還自動';
   $('buses').querySelector('h2').textContent='訊號切換';
   seconds.onchange=()=>setSeconds(+seconds.value);
   $('play').title='播放 / 暫停（專業模式 P）';$('take').title='自動轉場（專業模式空白鍵）';
   $('memStore').title='再選 M1 至 M8，儲存目前播出的機位、圖層、燈光和轉場';
   update()
 }
 return {init,state,staged,applyPosition,adjust,preview,chosen,reset,finish,output,memoryFeed,paint,overlay,cancelPending,removedCamera,update}
})();
