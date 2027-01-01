'use strict';
// Offline adapter for the installed 2D JIZURA template. All tempos come from the local plan.
let pv,pvCanvas,cur=0,engineTimes,ctxt;
// Build the entire timed line exactly once. Camera changes, macros and seeks select a
// presentation at playback time without re-mounting the template or resetting its clock.
const pvBank={
 layouts:['mixed','tyLineFocus','kzFoldOut','tyScaleSteps','center','columnsBig','kzSagLine','vcols',
 'dropCap','xaSplitBaseline','staircase','kzLineFeed','halfVertical','esHeroClose','diag','esWordStory','kzWedge','kanjiFocus','tyBaseline'],
 enter:['fadeStagger','riseMask','trackIn','esGatherIn','wipe','slideL','zoom','waveIn','esInkBloom','slideR','outlineFill','dropMask','trackOut','esWordSlam','splitJoin','diagWipe','flipX','skewIn','pop','shutter','stamp','unroll','domino','blinds','springIn','rollIn','iris','randomOrder','fold','flipY'],
 hold:['breathe','float','trackBreathe','drift','sway','zoomSlow','still','pulse','wave','esLongSwell','heartbeat','tilt','hWave','rotateSlow','colorRun','stretchPulse'],
 exit:['wipe','sinkMask','riseOut','shrink','trackOutWide','esTailHold','drift','slideOutR','diagWipeOut','zoomFar','foldOut','splitApart','blindsClose','irisClose','flipOutX','waveOut'],
 treat:['none','none','underline','none','bracketsQuote','none','italic','esHeroBlock','bracketsQuote','outline','hardShadow','gradientV'],
 decor:['orbitDots','twinkle','sparks','dots','waveLine','bracketsJP','constellation','scribbleUnder','musicNotes','waveform','petals']
};
let authored=[];
const letterPlans=new WeakMap();
function styleLetter(c,level){
 const original=c.original;
 const reduce=!!quickTweaks.lessFx;
 if(!original||c.modeLevel===level&&c.reduce===reduce)return;
 c.modeLevel=level;c.reduce=reduce;
 const quiet=level===0;
 const item=c.cut,design=c.design;
 PVVariety.motion(item,design,level,reduce);
 item.treat=quiet||reduce?'none':original.treat;item.treatP=original.treatP;
 item.decor=quiet||reduce?[]:original.decor.slice(0,level);
 item.inDur=Math.min(item.dur*.32,level===2?.68:.48);
 if(item.enter==='esSungLand')item.inDur=Math.min(item.dur*.85,original.inDur||item.dur*.72);
 item.outDur=Math.min(item.dur*.21,level===2?.41:.28);
 item.__jzPulse=quiet?0:Math.min(.028,original.pulse||0);
 applyTextEdit(c)
}
function prepareLetters(level){
 if(preparedLevel===level&&authored[0]?.reduce===!!quickTweaks.lessFx)return;
 for(const a of authored)styleLetter(a,level);
 preparedLevel=level
}
let preparedLevel=-1;
async function mountPV(){
 const original=window.fetch;
 window.fetch=(url,...args)=>String(url).startsWith('/beatmap/')?Promise.resolve(new Response(JSON.stringify(track.audio))):original(url,...args);
 J.ensureFonts=async()=>{};
 window.__jzBeatmapAny=true;
 const planSong=J.plan,annotate=JizuraOriginal.annotate;
 const designs=PVVariety.lineDesigns(track);
 JizuraOriginal.annotate=(cuts,lines)=>{
   // The full-screen template spaces large cards across the whole frame.
   // Here the artwork is already confined to the shot's lyric margin.
   for(const cut of cuts){
     const saved=letterPlans.get(cut);
     if(saved&&saved.layout===designs[cut.line]?.layout&&cut.layout!==saved.layout){
       cut.layout=saved.layout;cut.params=saved.params
     }
   }
   annotate(cuts,lines);authored=[];preparedLevel=-1;
   // A plain LRC can lack word timings. Preserve the supplied line duration
   // when the template inserts a break before the singer has finished.
   for(let i=1;i<cuts.length;i++){
     const gap=cuts[i],last=cuts[i-1],l=track.lines[last.line];
     if(!l||gap.layout!=='interlude'||last.layout==='interlude'||last.layout==='title')continue;
     const end=Math.min(gap.end,(l.time+l.duration)/1000);
     if(end<=gap.start)continue;
     if(gap.end-end<.35){
        last.end=gap.end;cuts.splice(i--,1)
     }else{
        last.end=gap.start=end;gap.dur=gap.end-end
     }
     last.dur=last.end-last.start
   }
   for(const [i,cut] of cuts.entries()){
     const design=designs[cut.line];
     if(!design||cut.layout==='interlude')continue;
     const row=track.lines[cut.line],limit=cuts[i+1]?.start??track.meta.duration;
     const end=Math.min(limit,(row.time+row.duration)/1000);
     if(end>cut.end){cut.end=end;cut.dur=end-cut.start}
     cut.__jzNoGhost=true;
     const treat=PVVariety.timedOK(design.treat,cut.__esTl)&&PVVariety.compatible(J.LAYOUTS[cut.layout],design.treat)?design.treat:'none';
     const saved=letterPlans.get(cut);
     const treatP=treat===saved?.treat?saved.treatP:J.TREAT[treat]?.plan?.(J.rng(cut.seed),saved?.style)||{};
     const original={layout:cut.layout,params:cut.params,decor:cut.decor||[],pulse:cut.__jzPulse,treat,treatP,inDur:cut.inDur};
     authored.push({cut,design,original});
   }
   prepareLetters(opts.fx)
 };
 J.plan=function(project,audio){
   project.unify=false;
   project.overrides=Object.fromEntries(designs.map(({hook,...d},i)=>[i,d]));
   // Only the mixer may wipe the live picture. JIZURA retains glyph animation,
   // character styling and ornamentation inside its transparent fill.
   for(const k in project.enabled.trans)project.enabled.trans[k]=false;
   const result=planSong(project,audio);
   for(const cut of result.cuts){
     const {layout,params,treat,treatP}=cut;
     letterPlans.set(cut,{style:result.style,W:result.W,H:result.H,layout,params,treat,treatP})
   }
   result.events=result.events.filter(e=>['chroma','shake'].includes(e.type)&&opts.fx===2);
   return result
 };
 pv=LyricTemplates.get('jizura');
 ctxt={getLyrics:()=>track.lines,getTrackMeta:()=>track.meta,getCurrentTimeMs:()=>cur};
 pv.mount($('buffer'),ctxt);
 pvCanvas=document.querySelector('#jizura-root canvas');
 if(window.StageHost?.active&&window.StageGpu){
   prepareLiveType();
   prepareLyricCopies(pvCanvas)
 }
 await document.fonts.ready;await new Promise(resolve=>setTimeout(resolve,45));
 pv.onSeek(50,ctxt);engineTimes=pv.debugCuts();
 if(!engineTimes?.length)throw Error('無法安排歌詞時間軸');
 window.pvReady=true;
}
function feed(t,seek=false){
 cur=Math.round(t*1000);
 if(window.LiveLyrics?.prepare())seek=true;
 // onSeek in this template only forces a redraw at the supplied current
 // time. An explicit line edit must bypass the same-frame artwork cache,
 // without seeking audio or rebuilding the choreography.
 if(seek||lineArtworkDirty){pv.onSeek(cur,ctxt);lineArtworkDirty=false}
 else pv.onFrame(cur,ctxt);
 return pvCanvas
}
