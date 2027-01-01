'use strict';

// Time is always measured against the song. Only the ordered cut list and cue
// overrides are edited here. Rebuilding the plan must never retime the lyrics.
function timelineMonitor(t){
 if(timelineMonitor.paint)timelineMonitor.paint(t)
}
function initTimeline(){
 const panel=el('dialog');panel.id='timelineDesk';
 panel.setAttribute('aria-labelledby','tlTitle');
 panel.innerHTML=`
  <div class="tlHead">
   <h2 id="tlTitle">演出時間軸</h2><span id="tlSong" translate="no"></span>
   <small id="tlStats"></small>
   <button id="tlAdopt" title="保留每鏡走法、切點和演出設定，轉為可調整的 Cue">全曲轉 Cue</button>
   <button id="tlReroll" title="保留鎖定與手動指定的內容，重新編排其餘鏡頭">換一版演出</button>
   <button id="tlClose">回導播台</button>
  </div>
  <div class="tlInspect">
   <div class="tlPreview">
    <canvas id="tlView" width="800" height="450" title="播放或暫停"></canvas>
    <div class="tlTransport">
     <button id="tlPlay" class="primary" autofocus>播放</button>
     <output id="tlTime"></output><small id="tlTotal"></small>
     <button id="tlPrev" title="上一鏡 (Shift + ←)" aria-label="上一鏡"><svg viewBox="0 0 20 20"><path d="M5 4v12M15 4L7 10l8 6Z"/></svg></button>
     <button id="tlNext" title="下一鏡 (Shift + →)" aria-label="下一鏡"><svg viewBox="0 0 20 20"><path d="M15 4v12M5 4l8 6-8 6Z"/></svg></button>
     <button id="tlLoop" title="反覆試播選取的鏡頭">循環</button>
    </div>
   </div>
   <div id="tlTabs" class="seg">
    <button id="tlTracks">時間軸</button><button id="tlShotTab">鏡頭</button><button id="tlKeyTab">KEY 疊影</button>
   </div>
   <section id="tlShotPanel">
    <div class="tlGroup">
     <strong id="tlSelection"></strong>
     <button id="tlVary" title="保留取景手法和切點，改變鏡內的轉折與角度">換個走法</button>
     <button id="tlLock" title="鎖住這一鏡的時間、機位與演出設定 (L)">鎖定</button>
     <button id="tlReset" title="移除這一鏡的手動指定">還原自動</button>
    </div>
    <div id="tlEdits">
     <label>攝影機<select id="tl-cam"></select></label>
     <label>前景文字 PV<select id="tl-typeStyle"></select></label>
     <label>離場轉場<select id="tl-transition"></select></label>
     <label>轉場秒數<input id="tl-seconds" type="number" min="0.05" step="0.05" inputmode="decimal"></label>
     <label>背景 LED<select id="tl-wall"></select></label>
     <label>燈光<select id="tl-light"></select></label>
     <label>氣氛<select id="tl-atmosphere"></select></label>
     <button id="tlToScore">逐句與單鏡編排</button>
     <button id="tlShow">燈控與演出</button>
    </div>
   </section>
   <section id="tlKeyPanel">
    <div class="tlGroup">
     <strong>KEY 疊影</strong>
     <select id="tl-key" aria-label="自動疊影"></select>
    </div>
    <div class="tlTransport">
     <label for="tl-opacity">濃度</label><input id="tl-opacity" type="range" min="0" max="100">
     <output id="tlPercent"></output>
    </div>
    <div id="tlShape" title="左右拖曳四個節點調整淡入與淡出，拖曳上方節點也可調整濃度">
     <canvas id="tlGraph"></canvas>
     <div id="tlGraphTime"></div>
    </div>
    <div class="tlTransport">
     <small id="tlKeyStatus"></small>
     <button id="tlResetKey" class="link">重設曲線</button>
    </div>
   </section>
  </div>
  <div class="tlBar">
   <span>
    <button id="tlUndo" title="復原 (Ctrl+Z)" aria-label="復原"><svg viewBox="0 0 20 20"><path d="M3 9h10a4 4 0 0 1 0 8H9M8 4L3 9l5 5"/></svg></button>
    <button id="tlRedo" title="重做 (Ctrl+Shift+Z)" aria-label="重做"><svg viewBox="0 0 20 20"><path d="M17 9H7a4 4 0 0 0 0 8h4m1-13 5 5-5 5"/></svg></button>
   </span>
   <span>
    <button id="tlSplit" title="於播放頭切開這一鏡 (S)">分割</button>
    <button id="tlJoin" title="保留所選鏡頭設定，併入下一鏡 (M)">合併下鏡</button>
    <button id="tlReflow" title="按目前切鏡頻率重排，保留鎖定鏡頭與手動 Cue">重排切點</button>
   </span>
   <span>
    <button id="tlCopy" title="複製這一鏡的設定 (Ctrl+C)">複製</button>
    <button id="tlPaste" title="將複製的設定套用到所選鏡頭 (Ctrl+V)">貼上</button>
   </span>
   <span>
    <button id="tlSnap" title="分割或移動切點時吸附拍點。按住 Alt 暫時取消">吸附拍點</button>
    <button id="tlLocate" title="移至目前播放的鏡頭">定位</button>
   </span>
   <span class="tlZoom">
    <button id="tlZoomOut" aria-label="縮小">−</button>
    <input type="range" id="tlZoom" min="0" max="100" step="1" aria-label="時間軸縮放">
    <button id="tlZoomIn" aria-label="放大">＋</button>
    <button id="tlFit" title="縮放至完整歌曲">全曲</button>
   </span>
  </div>
  <div id="tlRack">
   <div id="tlNames"></div>
   <div id="tlScroll" tabindex="0" aria-label="多軌編排">
    <div id="tlSheet"></div>
   </div>
  </div>
  <div class="tlFoot"><small id="tlInfo" role="status"></small><small id="tlRange"></small></div>
 `;
 document.body.append(panel);
 const duration=track.meta.duration;
 const atmosphere=[['auto','跟隨段落'],['off','關閉'],['mist','薄霧'],['dust','微粒'],['rays','光束'],['laser','雷射光網'],['laserBreak','暗場綠雷射'],['confetti','彩紙']];
 const controls={
   cam:[],typeStyle:typeChoices,wall:wallChoices,light:lightChoices,atmosphere,
   transition:[['cut','CUT'],['glyph','字形遮罩'],...Object.entries(transitions)],
   key:[['on','要求配對'],['off','關閉']]
 };
 const labels={ruler:'時間',wave:'音樂',sections:'段落',line:'歌詞',cam:'攝影機',transition:'轉場',key:'KEY',typeStyle:'文字 PV',wall:'LED',light:'燈光',atmosphere:'氣氛'};
 const nameOf=(key,id)=>controls[key]?.find(x=>x[0]===id)?.[1]||'自動';
 const ss=x=>fmt(Math.max(0,x))+'.'+String(Math.floor(x*100+.0001)%100).padStart(2,'0');
 const round=x=>Math.round(x*1000)/1000;
 const row={},nodes=[],lines=[],sheet=$('tlSheet'),scroll=$('tlScroll'),preview=$('tlView').getContext('2d');
 for(const [k,label] of Object.entries(labels)){
   row[k]=el('div',undefined,'tlRow');row[k].dataset.track=k;sheet.append(row[k]);
   const name=el('div',label);name.dataset.track=k;$('tlNames').append(name)
   if(k==='line'&&!authored.length)name.hidden=row[k].hidden=true
 }
 const wave=el('canvas');row.wave.append(wave);
 const ruler=el('canvas');row.ruler.append(ruler);
 const head=el('div'),guide=el('div'),segment=el('div');
 head.id='tlHead';guide.id='tlGuide';guide.hidden=true;segment.id='tlSegment';
 sheet.append(segment,head,guide);
 let index=0,snap=true,loop=false,zoom=null,pps=10,clipboard=null,views=[];
 let undo=[],redo=[],anchor=null,action=null,graphState=null,followTime=true;
 const info=msg=>print('tlInfo',msg||'拖曳攝影機分界或轉場左緣調整時間'+(authored.length?'，雙擊歌詞編輯該句':''));
 const shot=()=>plan[index];
 const locked=i=>!!plan[i]?.cueEdit?.locked;
 const canMove=i=>i>0&&!locked(i)&&!locked(i-1);
 const distance=s=>s.end-s.start;
 const travel=s=>Math.max(.01,distance(s)-s.length);
 const pct=x=>x*100+'%';
 function envelope(s){
   return s.cueEdit?.keyEnvelope?.slice()||[.04,.27,.66,.97]
 }
 function snapTime(t,alt){
   if(!snap||alt)return t;
   const beats=track.audio.beats;
   if(!beats?.length)return track.zero+track.beat*Math.round((t-track.zero)/track.beat);
   let low=0,hi=beats.length-1;
   while(low<hi){const mid=(hi+low)>>1;if(beats[mid]<t)low=mid+1;else hi=mid}
   return low&&t-beats[low-1]<beats[low]-t?beats[low-1]:beats[low]
 }
 function seek(t){
   if(bus.mode!=='auto'||bus.locked||bus.frozen||bus.key||liveLook){setMacro(null);release()}
   audio.currentTime=clamp(t,0,duration);invalidate()
 }
 function center(t){scroll.scrollLeft=clamp(t*pps-scroll.clientWidth*.45,0,sheet.clientWidth)}
 function selectShot(i,t,locate=false){
   index=clamp(i,0,plan.length-1);
   const s=shot();
   if(t!=null)seek(clamp(t,s.start,Math.max(s.start,s.end-.001)));
   if(locate)center(audio.currentTime);
   updateSelection();invalidate()
 }
 // Picking a shot on a content row is an editor selection, not a hosted transport gesture.
 function selectContent(i,t){selectShot(i,window.StageHost?.active?null:t)}
 function step(d){
   const i=clamp(index+d,0,plan.length-1);
   locateTime(plan[i].start,true)
 }
 // Only explicit ruler/waveform gestures and navigation keys control the
 // main player. Editing a cut, undoing a change or selecting text must not.
 function locateTime(t,locate=false){
   const hosted=window.StageHost?.active;
   if(hosted&&(!deskHasSong()||deskSending))return;
   selectShot(atShot(t),t,locate);
   if(hosted){
     if(locate)center(t);
     deskCommand('seek',t)
   }
 }
 function capture(){
   const overrides=[...cuesByTime];
   let lastCam=-1;
   for(const [,edit] of overrides)for(const id of [edit?.cam,edit?.keySrc,edit?.lockedOriginal?.cam,edit?.lockedOriginal?.keySrc])
     if(Number.isInteger(id))lastCam=Math.max(lastCam,id);
   return {data:JSON.stringify({list:cues,overrides,seed:showSeed}),lastCam,index,t:audio.currentTime}
 }
 // Camera slots after a deletion refer to different rigs. Keep the contiguous
 // safe suffix of each history stack; a skipped undo step would jump states.
 timelineMonitor.removedCamera=i=>{
   for(const stack of [undo,redo]){
     const last=stack.findLastIndex(s=>s.lastCam>=i);
     if(last>=0)stack.splice(0,last+1)
   }
   if([clipboard?.cam,clipboard?.keySrc].some(id=>Number.isInteger(id)&&id>=i))clipboard=null
 };
 timelineMonitor.beginPatch=()=>{
   if(!panel.open)return;
   const before=capture();
   return ()=>{record(before);render()}
 };
 function record(before){
   anchor=capture().data;
   if(before.data===anchor)return;
   undo.push(before);
   // Keep a bounded history even for shows with many detailed locked paths.
   let chars=0;
   for(let i=undo.length-1;i>=0;i--){
     chars+=undo[i].data.length;
     if(i<undo.length-1&&(chars>8000000||undo.length-i>80)){undo.splice(0,i+1);break}
   }
   redo.length=0
 }
 function history(from,to){
   if(!from.length)return;
   audio.pause();to.push(capture());const prev=from.pop();
   const state=JSON.parse(prev.data);
   showSeed=state.seed;cues=state.list;cuesByTime.clear();
   for(const [t,v] of state.overrides)cuesByTime.set(t,v);
   rebuildShots();anchor=capture().data;index=clamp(prev.index,0,plan.length-1);
   seek(prev.t);render();center(prev.t);info(from===undo?'已復原':'已重做')
 }
 // Read the effective override before editing boundaries. Remap explicitly so
 // that shifting a cut cannot accidentally transfer its settings to a neighbour.
 function update(change,target=index,at=null){
   const before=capture(),edits=plan.map(s=>s.cueEdit?copy(s.cueEdit):{});
   change(edits);
   // A variation initially borrows the automatic transition and key. Once
   // they are edited, schedule the explicit Cue instead of that old exit.
   const prior=plan[target]?.cueEdit,after=edits[target];
   if(prior?.direction?.onlyMove&&after?.direction?.onlyMove&&
      ['key','transition','seconds'].some(k=>prior[k]!==after[k]))delete after.direction.onlyMove;
   const changedCuts=cues.length!==plan.length||cues.some((c,i)=>c[0]!==plan[i].start);
   if(changedCuts){
     cuesByTime.clear();
     edits.forEach((edit,i)=>{if(Object.keys(edit).length)cuesByTime.set(cues[i][0],edit)});
     cues=cutMap(cues.map(c=>c[0]))
   }else{
     // A lower cut frequency may temporarily group multiple saved cues.
     // Do not overwrite the inactive ones when another shot is edited.
     const s=plan[target];
     const edit=edits[target],write=Object.keys(edit).length>0;
     let anchor=null;
     for(const t of cuesByTime.keys())if(t>=s.start-.001&&t<s.end-.001){
       if(write)anchor=anchor==null?t:Math.max(anchor,t);
       else cuesByTime.delete(t)
     }
     if(write)cuesByTime.set(anchor??s.start,edit)
   }
   rebuildShots();index=clamp(target,0,plan.length-1);
   const s=shot(),t=audio.currentTime;
   seek(at??(t<s.start||t>=s.end?s.start+distance(s)*.33:t));
   record(before);render();info()
 }
 function assign(k,v){
   if(locked(index))return;
   update(edits=>{
     const edit=edits[index];
     if(v==null)delete edit[k];else edit[k]=v;
     if(k==='cam')delete edit.direction;
     if(k==='transition'&&edit.direction)delete edit.direction.studioWipe;
     if(k==='cam'&&v!=null&&edit.show?.motion){
       edit.show={...edit.show};delete edit.show.motion;delete edit.show.cameraTake;
       if(!Object.keys(edit.show).length)delete edit.show
     }
   });
   if(k==='key'&&v==='on'&&!shot().key)info('此鏡找不到可用的全身與半身配對，播出時會略過疊影')
 }
 function resolve(i){
   // Display the scheduled look independently of temporary live controls.
   const s=plan[i],at=s.start+.42*distance(s),look=sceneIntent(at,s,i,null);
   look.shot={...s,scoreOnly:true};
   const light=LiveLighting.score(at,{h:3},look);
   const wall=LiveVJ.current(at,light,look);
   return {effect:light?.ld?.effect,arena:light?.arena,settings:{cam:s.id,transition:s.length?s.transition:'cut',seconds:s.length,
     typeStyle:look.type==='side'&&look.insetY!=null?(look.insetY>600?'sideWide':'sideStrong'):look.type,
     light:look.light,wall,key:s.key?'on':'off',
     opacity:s.cueEdit?.opacity??opts.opacity,keyEnvelope:envelope(s),
     atmosphere:resolvedAtmosphere(s)}}
 }
 function captureShot(){return captureAt(index,shot())}
 function captureAt(i,s=plan[i]){
   const q=s.cueEdit,view={...views[i]};
   // A derived "rays" or "dust" label is not a manual atmosphere command.
   // Pinning it would also turn off the automatic LD score.
   if((q?.atmosphere||opts.atmosphere||'auto')==='auto')view.atmosphere='auto';
   if(q?.wall&&q.wall!=='auto')view.wall=q.wall;
   if(q?.show?.screenLyrics){
     view.wall=q.wall||opts.wall||'auto';
     view.typeStyle=q.typeStyle||opts.typeStyle||'auto'
   }
   Object.assign(view,globalThis.ProShow?.capture?.(s,i));
   const d=typeof captureDirection==='function'&&captureDirection(s);
   if(d){
     const next=plan[i+1];
     if(q?.direction?.studioWipe||s.rig.studioPortrait&&next?.rig.studioPortrait&&s.section!==next.section&&
        !s.length&&!q?.transition&&!q?.locked&&!next.cueEdit?.locked&&q?.cam==null&&next.cueEdit?.cam==null&&
        opts.autoCut==='style'&&!quickTweaks.lessFx)d.studioWipe=true;
     view.direction=d
   }
   return view
 }
 function lockShot(){
   const unlock=locked(index);
   update(edits=>{
     const old=edits[index];
     if(unlock){
       if(old.lockedOriginal)edits[index]=old.lockedOriginal;
       else {delete old.locked;delete old.lockedRig}
     }else{
       const view=captureShot();
       edits[index]={...old,...view,lockedOriginal:old,locked:true};
       if(!view.direction)edits[index].lockedRig=copy(shot().rig);
       else if(!old.direction||old.direction.onlyMove&&old.direction.seed===showSeed)view.direction.seed=showSeed
     }
   });
   info(unlock?'已解除鎖定':'已鎖定，換一版演出時保留這一鏡')
 }
 function split(alt){
   const i=atShot(audio.currentTime),s=plan[i],t=round(snapTime(audio.currentTime,alt));
   if(locked(i))return info('請先解除鎖定再分割');
   if(t-s.start<.5||s.end-t<.5)return info('切點須與兩端相距至少半秒，可按住 Alt 暫停吸附');
   update(edits=>{
     const cue=copy(cues[i]);cue[0]=t;
     cues.splice(i+1,0,cue);edits.splice(i+1,0,{})
   },i+1,t);
   info('已分割，右側新鏡頭交給自動導播')
 }
 function join(){
   if(!plan[index+1]||!canMove(index+1))return;
   update(edits=>{cues.splice(index+1,1);edits.splice(index+1,1)});
   info('已合併，保留前一鏡設定')
 }
 function reflow(){
   const kept=plan.filter(s=>s.cueEdit?.locked);
   const fixed=new Set([0]);
   for(const s of plan){
     if(s.cueEdit)fixed.add(s.start);
     if(s.cueEdit?.locked&&s.end<duration)fixed.add(s.end)
   }
   // Never move a lock boundary, or create a sliver between an automatic
   // cut and a hand-authored cue. Lyric and sound timestamps are unchanged.
   const pins=[...fixed],starts=sourceShots.starts.filter(t=>
     !kept.some(s=>s.start<t&&t<s.end)&&!pins.some(x=>Math.abs(x-t)<.5)
   );
   const ts=pins.concat(starts).sort((a,b)=>a-b);
   if(ts.length===cues.length&&ts.every((t,i)=>t===cues[i][0]))return info('已保留手動 Cue 與鎖定鏡頭，沒有其他切點可調整');
   const before=capture();
   cues=cutMap(ts);rebuildShots();index=atShot(audio.currentTime);
   record(before);render();center(audio.currentTime);
   info(editedStarts?'已重排其餘切點，保留手動 Cue 與鎖定鏡頭':'已恢復自動切鏡頻率')
 }
 function copyShot(){
   const q=shot().cueEdit;
   clipboard=copy({show:q?.show,showBase:q?.showBase,...captureShot()});
   // Copy held looks, never re-fire a momentary accent, flash or jet.
   if(clipboard.show){
     for(const key of ['spark','cryo','confetti','blinder'])if(clipboard.show[key]==='on')delete clipboard.show[key];
     if(clipboard.show.accent!=='off')delete clipboard.show.accent;
     if(clipboard.show.fire!=='off')delete clipboard.show.fire;
     if(clipboard.show.ld==='strobeFreeze')delete clipboard.show.ld;
     if(!Object.keys(clipboard.show).length)delete clipboard.show
   }
   $('tlPaste').disabled=locked(index);
   info('已複製第 '+(index+1)+' 鏡設定')
 }
 function pasteShot(){
   if(!clipboard||locked(index))return;
   update(edits=>{edits[index]=copy(clipboard)});
   info('已貼上機位與演出設定，保留原切點')
 }
 // The waveform and beat ruler are viewport-sized even for hour-long files.
 let axisFrame=0;
 function requestAxis(){
   if(axisFrame||!panel.open)return;
   axisFrame=requestAnimationFrame(()=>{axisFrame=0;if(panel.open)drawAxis()})
 }
 function canvas2d(c,w,h,scale=Math.min(2,devicePixelRatio||1)){
   c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
   c.style.width=w+'px';c.style.height=h+'px';
   const ctx=c.getContext('2d');ctx.scale(scale,scale);
   return ctx
 }
 function drawAxis(){
   const x=scroll.scrollLeft,w=scroll.clientWidth,h=row.wave.clientHeight,rh=row.ruler.clientHeight;
   const ctx=canvas2d(wave,w,h),r=canvas2d(ruler,w,rh);
   wave.style.left=ruler.style.left=x+'px';
   const {beats}=track.audio,{energy,energyRate:hz}=track.waveform||track.audio;
   const amplitude=(h-4)/(track.waveform?1:255);
   const from=x/pps,to=(x+w)/pps;
   const barsize=pps>=65?3:2;
   for(let j=0;j<w;j+=barsize){
     const start=Math.floor((x+j)*hz/pps),end=Math.ceil((x+j+barsize)*hz/pps);
     let peak=0;
     for(let k=start;k<end;k++)peak=Math.max(peak,energy[k]||0);
     const a=Math.max(1,peak*amplitude);
     ctx.fillStyle=track.hooks.some(s=>s.start<=(x+j)/pps&&s.end>(x+j)/pps)?'#d4a848':'#918b78';
     ctx.fillRect(j,(h-a)/2,barsize-1,a)
   }
   const tick=[.5,1,2,5,10,15,30,60,120,300,600,1200,1800].find(n=>n*pps>=69)||3600;
   r.font='11px Mono, monospace';r.textBaseline='middle';
   if(pps*track.beat>4){
     r.fillStyle='#56534a';
     for(const t of beats){
       if(t<from)continue;if(t>to)break;
       r.fillRect(Math.round(t*pps-x),rh-4,1,4)
     }
   }
   for(let t=Math.floor(from/tick)*tick;t<=to;t+=tick){
     const dx=Math.round(t*pps-x);
     r.fillStyle='#a8a59b';r.fillRect(dx,rh-9,1,9);r.fillText(tick<1?ss(t).slice(0,-1):fmt(t),dx+4,rh/2)
   }
 }
 function bounds(node,start,end){
   node.style.left=pct(start/duration);node.style.width=pct((end-start)/duration)
 }
 function scale(value,origin){
   const w=scroll.clientWidth,min=Math.max(.001,w/duration),max=Math.max(min,Math.min(235,4000000/duration));
   const cursor=audio.currentTime*pps-scroll.scrollLeft;
   const x=origin??(cursor>=0&&cursor<=w?cursor:w*.5),focus=(x+scroll.scrollLeft)/pps;
   if(value==null)value=max===min?0:100*Math.log(27/min)/Math.log(max/min);
   zoom=clamp(value,0,100);pps=min*Math.pow(max/min,zoom/100);
   sheet.style.width=Math.max(w,Math.round(pps*duration))+'px';
   pps=sheet.clientWidth/duration;
   $('tlZoom').value=zoom;$('tlZoomOut').disabled=zoom<=0;$('tlZoomIn').disabled=zoom>=100;
   scroll.scrollLeft=focus*pps-x;
   head.style.left=pct(audio.currentTime/duration);segment.style.top=row.cam.offsetTop+'px';requestAxis()
 }
 function clip(k,a,b,text=''){
   const c=el('div',undefined,'tlClip');bounds(c,a,b);row[k].append(c);
   c.append(el('span',text));c.title=text;
   return c
 }
 // Timeline line text is editable data, not a UI translation key. Keep
 // the text (including the full hover text) literal, and localize only
 // the editing instruction when the desk language changes.
 function lineTitle(c){
   const hint='雙擊編輯這句歌詞';
   const title=c.firstChild.textContent+'　·　'+(window.StageLocale?.t(hint)??hint);
   if(c.title!==title)c.title=title
 }
 window.addEventListener('stage-language-change',()=>{for(const c of lines)lineTitle(c)});
 function drawCurve(canvas,w,h,env,op,editor=false){
   const g=canvas2d(canvas,w,h);
   const x=t=>t*w,y=a=>h*(1-op*a/100);
   if(editor){
     g.fillStyle='#2d2c27';
     for(let i=0;i<4;i++){
       g.fillRect(0,h*i/4,w,1);g.fillRect(w*i/4,0,1,h)
     }
     g.font='11px Mono, monospace';g.fillStyle='#a8a59b';
     g.textAlign='left';g.fillText('100%',6,14);
     g.textAlign='right';g.fillText(travel(shot()).toFixed(2)+' s',w-6,14);
     if(h>150){
       g.textAlign='left';g.fillText('50%',6,h*.5-5);
       g.textAlign='right';g.fillText((travel(shot())*.5).toFixed(2)+' s',w*.5-6,14)
     }
   }
   const [a,b,c,d]=env.map(x);
   g.beginPath();g.moveTo(0,h);g.lineTo(a,h);
   g.bezierCurveTo(a+(b-a)/3,h,b-(b-a)/3,y(1),b,y(1));
   g.lineTo(c,y(1));
   g.bezierCurveTo(c+(d-c)/3,y(1),d-(d-c)/3,h,d,h);g.lineTo(w,h);
   g.fillStyle='#8fcb9b33';g.fill();g.lineWidth=editor?2:1.5;
   g.strokeStyle='#8fcb9b';g.stroke()
 }
 const cueFields={
   light:['ld','hall','accent','gobo','palette','section','sweep','master','haze','speed',
     ...Object.keys(ArenaLD.banks).filter(k=>k!=='fanPower')],
   atmosphere:['fan','fanPower','laser','spark','cryo','confetti','blinder','fire','dust','fog'],
   typeStyle:['screenLyrics'],
   wall:['vjSpeed','vjEnergy']
 };
 function showLabel(key,value){
   const p=window.ProShow;
   if(Number.isFinite(value))return p.titles[key]+' '+Math.round(value*100)+'%';
   const label=key==='palette'&&window.StagePalettes?.custom(value)?.label||
     p.catalog[key]?.find(([id])=>id===value)?.[1];
   if(!label)return '';
   return ['on','off'].includes(value)?p.titles[key]+' '+label:label
 }
 function render(){
   const scheduled=plan.map((_,i)=>resolve(i));
   views=scheduled.map(v=>v.settings);nodes.length=0;
   for(const k of Object.keys(labels).slice(2))row[k].replaceChildren();
   for(const s of sourceShots.parts){
     const c=clip('sections',s.start,s.end,sectionName[s.label]||s.label);
     c.classList.toggle('tlAccent',s.label==='chorus')
   }
   lines.length=0;
   for(const {cut} of authored){
     const c=clip('line',cut.start,Math.min(duration,cut.end),track.lines[cut.line].text);
     c.setAttribute('translate','no');lineTitle(c);
     if(lineOverrides.has(lineToken(cut)))c.classList.add('tlMark');
     lines.push(c)
   }
   for(const [i,s] of plan.entries()){
     const q=views[i];
     const cam=clip('cam',s.start,s.end,'CAM '+(s.id+1));
     const special=s.cueEdit?.show;
     const motion=special?.motion&&window.ProShow?.cameras().find(([k])=>k===special.motion);
     cam.append(el('small',motion?.[1]||motionNames[s.rig.choice]||s.rig.name));
     cam.title=ss(s.start)+'  '+camLabel(s.id)+' · '+cam.lastChild.textContent;
     if(locked(i)){cam.classList.add('tlLocked');cam.title+=' · 已鎖定'}
     else if(s.cueEdit)cam.classList.add('tlEdited');
     if(canMove(i)&&distance(s)+distance(plan[i-1])>=1){
       const handle=el('i');handle.dataset.cut=i;handle.title='拖曳調整切點';cam.append(handle)
     }
     nodes.push(cam);
     const exit=clip('transition',s.start,s.end,nameOf('transition',q.transition));
     if(s.length){
       const f=el('div',undefined,'tlTail');f.style.width=pct(s.length/distance(s));
       exit.prepend(f);exit.title+=' · '+s.length.toFixed(2)+' 秒';
       if(!locked(i)){
         const handle=el('i');handle.dataset.fade=i;handle.title='拖曳改變轉場秒數';f.append(handle)
       }
     }else exit.classList.add('tlQuiet');
     const key=clip('key',s.start,s.end);
     if(s.key){
       const c=el('canvas');
       drawCurve(c,180,44,q.keyEnvelope,q.opacity);
       c.style.width=pct(travel(s)/distance(s));c.style.height='100%';key.append(c);
       key.title='CAM '+(s.src+1)+' · '+q.opacity+'%';
       key.firstChild.textContent=key.title
     }else key.classList.add('tlQuiet');
     for(const k of ['typeStyle','wall','light','atmosphere']){
       const extras=(cueFields[k]||[]).filter(x=>special?.[x]!=null)
         .map(x=>showLabel(x,special[x])).filter(Boolean);
       const value=q[k],{effect,arena}=scheduled[i];
       const autoFields=k==='light'?['hall','accent','gobo']:k==='atmosphere'?['fan']:[];
       const automatic=autoFields.filter(x=>arena?.[x]&&arena[x]!=='off'&&special?.[x]==null)
         .map(x=>showLabel(x,arena[x])).filter(Boolean);
       if(k==='light'&&effect&&!special?.ld)automatic.unshift(showLabel('ld',effect));
       const pinned=s.cueEdit?.[k]&&s.cueEdit[k]!=='auto';
       if((extras.length||automatic.length)&&(k==='wall'||pinned))extras.unshift(nameOf(k,value));
       const text=[...extras,...automatic].join(' · ')||nameOf(k,value);
       const c=clip(k,s.start,s.end,text);
       if(extras.length)c.classList.add('tlMark');
       if(!extras.length&&!automatic.length&&(value==='off'||k==='typeStyle'&&track.musicOnly))c.classList.add('tlQuiet');
       if(s.cueEdit?.[k])c.classList.add('tlMark')
     }
   }
   updateSelection();requestAxis();invalidate()
 }
 function updateSelection(){
   const s=shot(),edit=s.cueEdit||{},f=views[index],frozen=locked(index);
   bounds(segment,s.start,s.end);
   nodes.forEach((node,i)=>node.classList.toggle('tlSelected',i===index));
   print('tlSelection','第 '+(index+1)+' 鏡　'+(sectionName[s.section]||s.section));
   print('tlShotTab','第 '+(index+1)+' 鏡');
   print('tlRange',ss(s.start)+' – '+ss(s.end)+'　 '+distance(s).toFixed(2)+' s');
   print('tlStats',plan.length+' 鏡　'+track.audio.bpm+' BPM');
   press('tlLock',frozen);print('tlLock',frozen?'解鎖':'鎖定');
   $('tlVary').hidden=!canVary(s);
   $('tlAdopt').disabled=!!(session.play||session.capture||plan.every((_,i)=>locked(i)));
   for(const [k,options] of Object.entries(controls)){
     const input=$('tl-'+k),name=k==='cam'?'CAM '+(s.id+1):k==='key'&&s.key?'半身':nameOf(k,f[k]);
     fill(input,[['','自動 · '+name],...options.filter(([k])=>k!=='auto')]);
     if(k==='atmosphere')LiveLighting.setOptions(input,track.world.scene);
     input.value=edit[k]!=null&&edit[k]!=='auto'?edit[k]:'';
     input.disabled=frozen||k==='typeStyle'&&track.musicOnly
   }
   $('tl-seconds').disabled=frozen||!plan[index+1]||!s.length;
   $('tl-seconds').value=s.length?round(s.length):'';
   $('tl-seconds').max=round(distance(s)*.4);
   $('tl-seconds').placeholder='直接切換';
   $('tlUndo').disabled=!undo.length;$('tlRedo').disabled=!redo.length;
   $('tlPaste').disabled=frozen||!clipboard;
   $('tlJoin').disabled=!plan[index+1]||!canMove(index+1);
   $('tlReflow').hidden=!editedStarts;
   $('tlPrev').disabled=!index;$('tlNext').disabled=index===plan.length-1;
   $('tlReset').disabled=frozen||!s.cueEdit;
   $('tl-opacity').disabled=frozen;
   $('tlResetKey').disabled=frozen||!edit.keyEnvelope&&edit.opacity==null;
   graphState={env:envelope(s),opacity:f.opacity};
   drawGraph()
 }
 function timeAt(e){return clamp((e.clientX-sheet.getBoundingClientRect().left)/pps,0,duration)}
 function positionGuide(t,text){
   guide.hidden=false;guide.style.left=pct(t/duration);
   guide.classList.toggle('tlReverse',t*pps-scroll.scrollLeft>scroll.clientWidth-105);
   guide.dataset.hint=text
 }
 sheet.onpointerdown=e=>{
   if(e.button!==0||action)return;
   const {cut,fade}=e.target.dataset,t=timeAt(e);
   if(cut!=null||fade!=null){
     const i=+(cut??fade),s=plan[i];
     const value=round(cut!=null?s.start:s.end-s.length);
     action={type:cut!=null?'cut':'fade',i,value,origin:value,x:e.clientX};
     positionGuide(value,ss(value));
   }else if(window.StageHost?.active&&e.target.closest('[data-track="ruler"],[data-track="wave"]')){
     action={type:'scrub',value:t};
     positionGuide(t,ss(t));scroll.focus({preventScroll:true})
   }else if(e.pointerType==='touch'){
     action={type:'tap',value:t};
   }else{
     action={type:'seek'};
     selectContent(atShot(t),t);
     scroll.focus({preventScroll:true})
   }
   sheet.setPointerCapture(e.pointerId)
 };
 sheet.onpointermove=e=>{
   if(!action||!sheet.hasPointerCapture(e.pointerId))return;
   const a=action,s=plan[a.i];
   if(a.type==='scrub'){
     a.value=timeAt(e);positionGuide(a.value,ss(a.value));return
   }
   if(a.type==='tap')return;
   if(a.type==='seek'){
     const t=timeAt(e);
     if(atShot(t)!==index)selectContent(atShot(t),t);else if(!window.StageHost?.active)seek(t);
     return
   }
   if(Math.abs(e.clientX-a.x)<2&&!a.moved)return;
   a.moved=true;
   const t=a.origin+(e.clientX-a.x)/pps;
   if(a.type==='cut'){
     a.value=round(clamp(snapTime(t,e.altKey),plan[a.i-1].start+.5,s.end-.5));
     positionGuide(a.value,ss(a.value))
   }else{
     const seconds=clamp(s.end-t,.05,distance(s)*.4);
     a.value=round(seconds);positionGuide(s.end-seconds,seconds.toFixed(2)+' s')
   }
 };
 function finishDrag(commit){
   const a=action;
   guide.hidden=true;action=null;
   if(!a||!commit||a.type==='seek')return;
   if(a.type==='scrub'){locateTime(a.value);return}
   if(a.type==='tap'){selectContent(atShot(a.value),a.value);return}
   if(!a.moved){selectContent(a.i,a.value);return}
   if(a.type==='cut'){
     update(()=>{
       const cue=cues[a.i];cue[0]=a.value;
     },a.i,a.value)
   }else{
     update(edits=>{edits[a.i].seconds=a.value;edits[a.i].transition=plan[a.i].transition},a.i,plan[a.i].end-a.value*.5)
   }
 }
 sheet.onpointerup=()=>finishDrag(true);
 sheet.onpointercancel=sheet.onlostpointercapture=()=>finishDrag(false);
 sheet.ondblclick=e=>{
   const bounds=row.line.getBoundingClientRect();
   if(!lines.length||e.clientY<bounds.top||e.clientY>=bounds.bottom)return;
   // Fast lyrics can overlap. Edit the clip the operator actually clicked.
   const clicked=lines.indexOf(e.target?.closest?.('.tlClip'));
   const t=timeAt(e),i=clicked>=0?clicked:authored.findLastIndex(({cut:c})=>t>=c.start&&t<c.end);
   if(i<0)return;
   panel.close();$('score').click();switchSheet(true);selectLine(i)
 };
 const shape=$('tlShape');
 const dots=['淡入起點','淡入完成','淡出起點','淡出完成'].map((label,i)=>{
   const b=el('button');shape.append(b);b.setAttribute('aria-label',label);
   b.onkeydown=e=>{
     if(!e.key.startsWith('Arrow'))return;
     e.preventDefault();e.stopPropagation();
     const dx=e.key==='ArrowLeft'?-.01:e.key==='ArrowRight'?.01:0;
     const dy=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0;
     changePoint(i,graphState.env[i]+dx,graphState.opacity+dy);
     commitCurve()
   };
   b.onpointerdown=e=>{
     if(e.button!==0)return;
     e.preventDefault();b.setPointerCapture(e.pointerId)
   };
   b.onpointermove=e=>{
     if(!b.hasPointerCapture(e.pointerId))return;
     const box=shape.getBoundingClientRect();
     changePoint(i,(e.clientX-box.left)/box.width,100*(1-(e.clientY-box.top)/box.height))
   };
   b.onpointerup=()=>commitCurve();
   b.onpointercancel=()=>updateSelection();
   return b
 });
 function drawGraph(){
   const s=shot(),{env,opacity}=graphState,w=shape.clientWidth,h=shape.clientHeight;
   drawCurve($('tlGraph'),w,h,env,opacity,true);
   $('tl-opacity').value=opacity;print('tlPercent',opacity+'%');
   for(const [i,b] of dots.entries()){
     b.style.left=pct(env[i]);b.style.top=pct(i===1||i===2?1-opacity/100:1);
     b.title=b.getAttribute('aria-label')+'　'+(env[i]*travel(s)).toFixed(2)+' 秒';
     b.disabled=locked(index)
   }
   print('tlKeyStatus',s.key?'全身 ＋ CAM '+(s.src+1)+' 半身':s.cueEdit?.key==='on'?'無合適半身配對':'本鏡未疊影');
   $('tlKeyStatus').classList.toggle('tlPaired',!!s.key)
 }
 function changePoint(i,x,y){
   const g=graphState;
   g.env[i]=round(clamp(x,i?g.env[i-1]+.02:0,i<3?g.env[i+1]-.02:1));
   if(i===1||i===2)g.opacity=clamp(Math.round(y),0,100);
   drawGraph();
   info(dots[i].title+'　·　'+g.opacity+'%')
 }
 function commitCurve(){
   if(locked(index))return;
   // A focus click or drag back to the original curve is not a manual Cue.
   const env=envelope(shot());
   if(graphState.opacity===views[index].opacity&&graphState.env.every((v,i)=>v===env[i]))return;
   update(edits=>{edits[index].keyEnvelope=graphState.env;edits[index].opacity=graphState.opacity})
 }
 for(const k of Object.keys(controls))$('tl-'+k).onchange=e=>{
   const v=e.target.value;
   if(k==='transition'){
     update(edits=>{
       const q=edits[index];
       if(q.direction)delete q.direction.studioWipe;
       if(v)q.transition=v;else delete q.transition;
       if(!v||v==='cut'||!q.seconds)delete q.seconds
     });
     if(v&&v!=='cut'&&!shot().length)info('相同機位或構圖重疊，將直接切換')
   }else assign(k,v===''?null:k==='cam'?+v:v)
 };
 $('tl-seconds').onchange=e=>{
   const v=e.target.valueAsNumber;
   if(!Number.isFinite(v))return assign('seconds',null);
   update(edits=>{
     const q=edits[index];
     q.seconds=round(clamp(v,.05,distance(shot())*.4));
     q.transition=shot().transition
   });
   if(shot().length<v-.001)info('轉場最長為鏡頭的 40%，構圖重疊時會略過 MIX')
 };
 $('tl-opacity').oninput=e=>{graphState.opacity=+e.target.value;drawGraph()};
 $('tl-opacity').onchange=e=>assign('opacity',+e.target.value);
 on('tlResetKey',()=>update(edits=>{delete edits[index].keyEnvelope;delete edits[index].opacity}));
 on('tlReset',()=>update(edits=>{edits[index]={}}));
 on('tlLock',lockShot);on('tlCopy',copyShot);on('tlPaste',pasteShot);
 on('tlUndo',()=>history(undo,redo));on('tlRedo',()=>history(redo,undo));
 on('tlSplit',e=>split(e.altKey));on('tlJoin',join);on('tlReflow',reflow);
 on('tlPrev',()=>step(-1));on('tlNext',()=>step(1));
 on('tlLocate',()=>{followTime=true;selectShot(atShot(audio.currentTime),null,true)});
 on('tlSnap',()=>press('tlSnap',snap=!snap));
 if(window.StageHost?.active){
   const button=$('tlLoop');
   button.disabled=true;
   button.textContent=button.title='循環試播（主控同步時不可用）';
 }else on('tlLoop',()=>{
   press('tlLoop',loop=!loop);
   if(loop){seek(shot().start);playSong()}
 });
 on('tlPlay',()=>{followTime=true;playPause()});on('tlView',()=>$('tlPlay').click());
 on('tlFit',()=>scale(0));on('tlZoomIn',()=>scale(zoom+10));on('tlZoomOut',()=>scale(zoom-10));
 $('tlZoom').oninput=e=>scale(+e.target.value);
 scroll.onscroll=requestAxis;
 scroll.onwheel=e=>{
   if(e.ctrlKey||e.metaKey){
     e.preventDefault();
     scale(zoom-Math.sign(e.deltaY)*4,e.clientX-scroll.getBoundingClientRect().left)
   }else if(scroll.scrollWidth>scroll.clientWidth){
     followTime=false;
     if(e.deltaY&&!e.deltaX){
       e.preventDefault();scroll.scrollLeft+=e.deltaY
     }
   }
 };
 // Materialise the whole programme in one undo step. Keep every hidden
 // timestamp under a grouped cue, every lock and the operator's show fields.
 function adoptShow(){
   if(session.play||session.capture)return info('請先結束錄製或回放');
   const before=capture(),next=new Map(cuesByTime);
   let count=0;
   for(const [i,s] of plan.entries()){
     if(locked(i))continue;
     const q=s.cueEdit||{},v=captureAt(i);
     if(!v.direction)return info('有鏡頭無法完整保存，未更動原編排');
     let time=s.start;
     for(const [t,old] of cuesByTime)if(old===s.cueEdit&&t>=s.start-.001&&t<s.end-.001)time=t;
     next.set(time,{...q,...v});
     count++
   }
   if(!count)return info('所有鏡頭已鎖定');
   if(!saveCuts(next))return info('本機儲存空間不足，未更動原編排');
   cuesByTime.clear();for(const [t,v] of next)cuesByTime.set(t,v);
   plan=schedule();release();syncControls();invalidate();
   record(before);render();
   info(params.has('demo')?'已轉為本次可編輯的 Cue':'全曲已轉為可編輯的 Cue，可逐鏡調整或復原')
 }
 function canVary(s){
   return !s.cueEdit?.show?.motion&&!s.key&&!s.inserts&&!s.split1x3&&!s.linkedMotion&&
     globalThis.ShotPlanner?.canVary?.(s.rig,s)
 }
 function varyShot(){
   const s=shot();
   if(!canVary(s))return;
   const view=captureShot(),d=view.direction;
   if(!d)return info('有鏡頭無法完整保存，未更動原編排');
   const old=s.cueEdit?.direction;
   // Reroll from the same source every time. Do not accumulate offsets.
   const base=old?.baseRig&&validShotRig(old.baseRig)&&old.start===s.start&&old.end===s.end?old.baseRig:d.rig;
   const version=(old?.variation||0)+1;
   const rig=ShotPlanner.variation(base,s,undefined,version);
   if(rig===base||!validShotRig(rig))return info('這一鏡保留原運動');
   d.rig=rig;d.baseRig=base;d.variation=version;
   if(!s.cueEdit||old?.onlyMove){d.seed=showSeed;d.onlyMove=true}
   update(edits=>{edits[index]={...edits[index],...view}});
   info('已更換鏡內走法，保留原切點')
 }
 on('tlAdopt',adoptShow);on('tlVary',varyShot);
 on('tlReroll',()=>{
   const before=capture();
   rerollShow();record(before);render();
   info('第 '+(showSeed+1)+' 版，保留已鎖定鏡頭與手動設定')
 });
 on('tlToScore',()=>{
   panel.close();
   const s=shot();
   if(!window.StageHost?.active&&atShot(audio.currentTime)!==index)seek(s.start+.38*distance(s));
   $('score').click();chooseCue(index,false)
 });
 on('tlClose',()=>panel.close());
 on('tlShow',()=>{
   panel.close();
   if(!window.StageHost?.active){audio.pause();seek(shot().start+Math.min(.16,.2*distance(shot())))}
   window.ShowConsole.toggle(true)
 });
 function tab(id){
   panel.dataset.tab=id;
   for(const button of $('tlTabs').children)press(button,button.id===id);
   if(id==='tlKeyTab')drawGraph()
 }
 for(const button of $('tlTabs').children)on(button.id,()=>tab(button.id));
 panel.onclose=()=>{
   loop=false;finishDrag(false);
   invalidate()
 };
 panel.onkeydown=e=>{
   if(e.target.matches('input,select,textarea'))return;
   // Space activates the focused toolbar button; away from a button it toggles playback.
   if(e.code==='Space'&&e.target.closest('button'))return;
   const ctrl=e.ctrlKey||e.metaKey;
   const handlers=ctrl?{KeyZ:e.shiftKey?'tlRedo':'tlUndo',KeyY:'tlRedo',KeyC:'tlCopy',KeyV:'tlPaste'}:
      {Space:'tlPlay',KeyL:'tlLock',KeyM:'tlJoin',KeyS:'tlSplit'};
   const id=handlers[e.code];
   if(id){
     e.preventDefault();
     if(!e.repeat){
       if(id==='tlSplit')split(e.altKey);else $(id).click()
     }
   }else if(!ctrl&&(e.code==='ArrowLeft'||e.code==='ArrowRight')){
     e.preventDefault();
     const d=e.code==='ArrowLeft'?-1:1;
     if(e.shiftKey)step(d);
     else{
       const t=clamp(audio.currentTime+d*track.beat,0,duration);
       locateTime(t)
     }
   }
 };
 on('timeline',()=>{
   if(session.play){notice('請先停止重播，再編輯歌曲時間軸');return}
   const current=capture().data;
   if(anchor!==current){undo=[];redo=[];clipboard=null;anchor=current}
   index=atShot(audio.currentTime);followTime=true;
   controls.cam=channels.map(i=>[i,camLabel(i)]);
   print('tlSong',track.meta.title);print('tlTotal','/ '+fmt(duration));
   press('tlSnap',snap);press('tlLoop',loop=false);
   info(session.capture?'錄製中，回跳將結束並儲存錄製':bus.mode==='auto'?'':'目前手動控制，定位或編輯將恢復自動導播');
   tab('tlTracks');panel.showModal();panel.scrollTop=0;scale(zoom);render();center(audio.currentTime);
   timelineMonitor(audio.currentTime)
 });
 new ResizeObserver(()=>{
   if(!panel.open)return;
   scale(zoom);
   if(followTime)center(audio.currentTime);
   drawGraph()
 }).observe(scroll);
 let currentLine;
 timelineMonitor.paint=t=>{
   if(!panel.open)return;
   const s=shot();
   if(loop&&!audio.paused&&!action&&(t>=s.end-.01||t<s.start-.01))seek(s.start);
   if(loop&&audio.ended){seek(s.start);playSong()}
   blit(preview,pg.canvas);
   print('tlPlay',audio.paused?'播放':'暫停');print('tlTime',ss(t));
   head.style.left=pct(t/duration);
   if(lines.length){
     const i=authored.findLastIndex(({cut:c})=>c.start<=t);
     const line=i>=0&&authored[i].cut.end>t?lines[i]:null;
     if(line!==currentLine){
       currentLine?.classList.remove('tlSung');line?.classList.add('tlSung');currentLine=line
     }
   }
   const p=(t-s.start)/travel(s);
   $('tlGraphTime').hidden=p<0||p>1;
   if(p>=0&&p<=1)$('tlGraphTime').style.left=pct(p);
   const x=t*pps-scroll.scrollLeft;
   if(!action&&!audio.paused&&followTime&&(x>scroll.clientWidth*.96||x<0))center(t)
 }
}
