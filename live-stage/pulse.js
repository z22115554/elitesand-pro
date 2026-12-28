'use strict';
// Keep the grid with its song, not with a camera / style preset.
let pulseStorageKey='',pulseState=pulseChoice('auto'),setSongPulseMode;
function pulseSetting(){return {...pulseState}}
function initPulseSource(){
 const {meta,beatmap}=songSource;
 const data=beatmap.energy;
 let hash=2166136261;
 for(let i=0;i<data.length;i++)hash=Math.imul(hash^Math.round(data[i]),16777619);
 pulseStorageKey='livepv.switcher.pulse.'+encodeURIComponent(meta.id||'local')+'.'+beatmap.duration+'.'+(hash>>>0);
 pulseState=pulseChoice(params.get('meter'));
 if(!params.has('demo')&&!params.has('meter')){
   try{pulseState=pulseChoice(JSON.parse(localStorage.getItem(pulseStorageKey)))}catch{}
 }
}
function refreshPulseLetters(){
 if(track.musicOnly||!pv)return;
 const {bpm,beats}=track.audio;
 // JIZURA merges its per-section plans and attaches a cached audio object.
 // Read the merged object through one synchronous adapter lookup. Restore
 // cutAt before seeking so the normal attachAudio path rebuilds beat events.
 const cutAt=J.cutAt;
 let pulsePV;
 try{
   J.cutAt=function(p,t){pulsePV=p;return cutAt(p,t)};
   pv.debugCutAt(audio.currentTime)
 }finally{J.cutAt=cutAt}
 if(!pulsePV)return;
 const source=pulsePV.__jzAudio;
 if(source){
   source.bpm=bpm;source.beats=beats.slice();
   pulsePV.__jzAudio=null
 }
 for(const cut of pulsePV.cuts)if(cut.layout==='esBeatGrid'&&cut.params)cut.params.beat=track.beat;
 for(const rec of authored){
   rec.modeLevel=-1;
   styleLetter(rec,opts.fx)
 }
 preparedLevel=opts.fx;
 pv.onSeek(audio.currentTime*1000,ctxt)
}
function initPulseUI(){
 const roots=[$('pulsePanel'),$('proPulsePanel')].filter(Boolean);
 if(!roots.length)return;
 const css=el('style');
 css.textContent=`
 .pulseGrid{display:grid;gap:7px;min-width:0;margin:10px 0 15px}
 .pulseGrid .pulseRow{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
 .pulseGrid .pulseRow>b{font-size:13px;font-weight:500;color:var(--dim)}
 .pulseGrid .pulseRow>small{margin-left:auto;color:var(--a);font-size:12px}
 .pulseGrid .seg button,.pulseGrid .pulseRow button{font-size:13px;min-height:32px;padding:4px 6px}
 .pulseGrid .pulsePair{display:grid;grid-template-columns:46px minmax(0,1fr) 74px}
 .pulseGrid .pulseRow input[type=number]{min-width:0;width:100%;font:13px Mono,monospace;padding:4px 5px;min-height:32px}
 .pulseGrid .pulseRow button[data-pulse=tap]{touch-action:manipulation;min-width:74px}
 .pulseGrid .pulseRow button[data-pulse=reset]{padding-right:0}
 .pulseGrid .pulseRow span{min-width:41px;font:12px Mono,"Microsoft JhengHei",sans-serif;color:var(--dim)}
 .pulseGrid .pulseRow output{font-size:11.5px;color:var(--dim);min-width:0}
 .pulseGrid .pulseRow output[data-note]{color:var(--a)}
 .pulseGrid input[data-custom]{border-color:#79632e;color:var(--a)}
 #proPulsePanel{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));column-gap:10px}
 #proPulsePanel .pulseHead{grid-column:1/-1;grid-row:1}
 #proPulsePanel .pulseHead small{margin-left:7px}
 #proPulsePanel .pulseInfo{grid-column:1/-1;grid-row:1;justify-self:end}
 #proPulsePanel .pulseInfo button{margin-left:6px!important}
 @media(min-width:971px) and (max-width:1160px),(min-width:561px) and (max-width:740px){
    #proPulsePanel{grid-template-columns:repeat(2,minmax(0,1fr))}
    #proPulsePanel .seg{grid-column:1/-1}
 }
 @media(max-width:560px){
    #proPulsePanel{grid-template-columns:minmax(0,1fr)}
    #proPulsePanel .pulseInfo{grid-row:auto;justify-self:stretch}
    #proPulsePanel .pulseInfo button{margin-left:auto!important}
 }
 `;
 document.head.append(css);
 let taps=[],tapTimer;
 const modes=[['auto','自動'],['original','原速'],['half','半速'],['double','倍速']];
 const remarks={manual:'手動',original:'原速',half:'半速',double:'倍速',drift:'已校正拍點',phrasing:'半速 · 依樂句',accents:'半速 · 依重音',fastVocal:'倍速 · 依節奏',raw:'自動'};
 function draw(message=''){
   const {rawBpm,bpm,pulse}=track.audio;
   for(const panel of roots){
     for(const node of panel.querySelectorAll('[data-mode-choice]'))press(node,node.dataset.modeChoice===pulseState.mode);
     const field=panel.querySelector('[data-pulse=bpm]');
     field.value=bpm;field.toggleAttribute('data-custom',pulseState.mode==='manual');
     panel.querySelector('[data-pulse=shift]').value=pulseState.shift;
     panel.querySelector('small').textContent=bpm+' BPM';
     const out=panel.querySelector('output');
     out.toggleAttribute('data-note',!!message);
     out.textContent=message||('原始 '+rawBpm+' · '+remarks[pulse.reason])
   }
 }
 function write(next,keepTaps=false){
   clearTimeout(tapTimer);
   if(!keepTaps)taps=[];
   pulseState=pulseChoice(next);
   makeShow();refreshPulseLetters();drawWave();syncControls();
   if(bus.mode==='auto')follow(audio.currentTime);
   if($('scoring')?.open){listCues();chooseCue(atShot(audio.currentTime),false)}
   invalidate();draw();
   if(params.has('demo'))return;
   if(params.has('meter')){
     params.delete('meter');
     const url=new URL(location);url.searchParams.delete('meter');
     try{history.replaceState(null,'',url)}catch{}
   }
   try{
     if(pulseState.mode==='auto'&&!pulseState.shift)localStorage.removeItem(pulseStorageKey);
     else localStorage.setItem(pulseStorageKey,JSON.stringify(pulseState))
   }catch{draw('此曲設定僅本次有效')}
 }
 // Quick, basic and professional controls must use the same song grid and pending TAP.
 setSongPulseMode=mode=>write({mode,shift:pulseState.shift});
 function tap(e){
   const now=e.timeStamp;
   const playing=!audio.paused;
   // The tap cadence is wall time; the stored grid and playback position are song time.
   const speed=audio.playbackRate,rate=playing&&Number.isFinite(speed)&&speed>0?speed:1;
   if(taps.length&&(taps.at(-1).rate!==rate||now-taps.at(-1).now>2100||now-taps.at(-1).now<154||taps.at(-1).playing!==playing))taps=[];
   taps.push({now,playing,rate,time:audio.currentTime});
   if(taps.length>10)taps.shift();
   clearTimeout(tapTimer);
   if(taps.length<3){draw('再點 '+(3-taps.length)+' 拍');return}
   const intervals=taps.slice(1).map((v,i)=>v.now-taps[i].now);
   const median=intervals.slice().sort((a,b)=>a-b)[Math.floor(intervals.length/2)];
   const clean=intervals.filter(x=>Math.abs(x-median)<median*.24);
   if(clean.length<2){draw('拍點不穩，請繼續點拍');return}
   const bpm=Math.round(6000000*clean.length/(clean.reduce((a,b)=>a+b,0)*rate))/100;
   if(bpm<30||bpm>360){draw('請在 30–360 BPM 內點拍');return}
   const next={mode:'manual',bpm,shift:pulseState.shift};
   if(playing){
     // Preserve the tapped phase, including taps near the wrap at the beat edge.
     const beat=60/bpm,first=songSource.beatmap.beats?.[0]||0;
     const angles=taps.map(v=>(v.time-first)*2*Math.PI/beat);
     const sum=fn=>angles.reduce((s,a)=>s+fn(a),0);
     next.shift=Math.round(1000*beat*Math.atan2(sum(Math.sin),sum(Math.cos))/(2*Math.PI))
   }
   draw('點拍 '+bpm+' BPM');
   // Rebuild once when tapping stops. A full re-plan on every tap adds jitter.
   tapTimer=setTimeout(()=>write(next,true),Math.max(460,median*1.3))
 }
 function align(){
   const {period,origin}=track.audio.pulse;
   const delta=audio.currentTime-origin;
   write({...pulseState,shift:Math.round(1000*(delta-period*Math.round(delta/period)))})
 }
 for(const panel of roots){
   panel.classList.add('pulseGrid');
   panel.innerHTML=`
   <div class="pulseRow pulseHead"><b>單曲節拍</b><small></small></div>
   <div class="seg" aria-label="節拍倍率" role="group"></div>
   <div class="pulseRow pulsePair"><span>BPM</span>
     <input type="number" aria-label="手動 BPM" min="30" max="360" step="0.01" data-pulse="bpm">
     <button type="button" data-pulse="tap" title="連點三次以上，播放中同時校準相位">點拍 TAP</button>
   </div>
   <div class="pulseRow pulsePair"><span>偏移 ms</span>
     <input type="number" aria-label="拍點偏移毫秒" min="-2000" max="2000" step="1" data-pulse="shift">
     <button type="button" data-pulse="align" title="把目前播放時間設為拍點">對齊此拍</button>
   </div>
   <div class="pulseRow pulseInfo"><output aria-live="polite"></output><button type="button" class="link" data-pulse="reset" style="margin-left:auto">重設</button></div>`;
   const get=name=>panel.querySelector('[data-pulse='+name+']');
   for(const [mode,title] of modes){
     const b=el('button',title);b.type='button';b.dataset.modeChoice=mode;
     b.title='只調整導播與文字拍點，歌曲與歌詞時間保持原速';
     b.onclick=()=>setSongPulseMode(mode);panel.querySelector('.seg').append(b)
   }
   for(const key of ['bpm','shift']){
     const field=get(key);
     field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();field.blur()}};
     field.onchange=()=>{
       const value=field.valueAsNumber;
       if(!Number.isFinite(value)||value<+field.min||value>+field.max){draw(key==='bpm'?'範圍 30–360 BPM':'範圍 ±2000 ms');return}
       write(key==='bpm'?{...pulseState,mode:'manual',bpm:value}:{...pulseState,shift:value})
     }
   }
   get('tap').onclick=tap;
   get('tap').onkeydown=e=>{
     if(e.code==='Space'||e.code==='Enter'){
       e.stopPropagation();e.preventDefault();
       if(!e.repeat)tap(e)
     }
   };
   get('align').onclick=align;get('reset').onclick=()=>write('auto')
 }
 draw()
}
