'use strict';
// Use the installed JIZURA registry for automatic shows and per-line edits.
const PVVariety=(()=>{
 const longLayouts=['esStageVerse','esStageAnswer','esStageSpine','esStageCascade','esStageCoda'];
 // Keep the manual labels, but derive the available parts from the same engine
 // that will plan and paint them. Load after registering the word-wrap layouts.
 function extendLineChoices(options){
   const methods=options.inkStyle;
   const more=typeChoices.filter(([id])=>['sideWide','sideStrong','echo','pulse','orbit','mark','fly','solo'].includes(id));
   methods[1]=methods[1].concat(more.map(([id])=>id));
   methods[2]+='|'+more.map(([,title])=>title).join('|');
   for(const [name,ids] of Object.entries(parts)){
     const field=options[name];
     if(!field)continue;
     const names=field[2].split('|');
     const labels=new Map(field[1].map((id,i)=>[id,names[i]]));
     for(const id of ids){
       if(labels.has(id))continue;
       const title=PVLabels[name]?.[id]||J.registry(name)[id].name||id;
       labels.set(id,title.replaceAll('|','／'))
     }
     field[1]=[...labels.keys()];field[2]=[...labels.values()].join('|')
   }
 }
 // Break long Latin lines only at word boundaries. Chinese and Japanese text
 // can wrap between ideographs, with punctuation held against the previous word.
 function wrap(text,font,goal){
   const spans=[];
   for(const m of text.matchAll(/(?:[\p{Script=Latin}\p{M}\d]+(?:[’'-][\p{Script=Latin}\p{M}\d]+)*|[^\s])[、。？！…％\p{Pe}\p{Pf},.!?:;]*\s*/gu)){
      const token=m[0],width=J.measure({text:token,font,size:80,track:.02}).w;
      spans.push({token,width})
   }
   let width=spans.reduce((s,x)=>s+x.width,0);
   const n=Math.min(spans.length,goal),rows=[];
   let idx=0,k=0;
   for(let i=0;i<n;i++){
     const limit=width/(n-i),stop=spans.length-(n-i-1);
     let s='',w=0;
     while(idx<stop){
       const next=spans[idx];
       if(s&&i<n-1&&w+next.width*.5>=limit)break;
       s+=next.token;w+=next.width;idx++
     }
     rows.push({text:s.trim(),k});
     k+=Array.from(s.replace(/\s/g,'')).length;width-=w
   }
   return rows.length?rows:[{text,k:0}]
 }
 // All five layouts stay inside JIZURA's normal type, timing and accent pipeline.
 // Re-measure with the current typeface so editing the font never clips a line.
 for(const id of longLayouts)J.register('layout',id,{
   name:PVLabels.layout[id],tags:['editorial','calm','emotional'],w:1,
   fits:n=>n>=7,
   plan(rng,c,st){
     const font=rng.pick(J.fontsOf(st,['display','serif','body']));
     const count=c.n>52?4:c.n>30||id==='esStageCascade'?3:2;
     return {font,rows:wrap(c.text,font,count)}
   },
   render(env){
     const {W,H,cut,sc}=env,{rows,font}=cut.params;
     const left=id==='esStageSpine',stair=id==='esStageCascade',duo=id==='esStageAnswer';
     const last=rows.length-1;
     const scales=rows.map((r,i)=>id==='esStageCoda'&&i===last?1.4:duo&&i===0?1.2:1);
     const track=left?.045:.016;
     const widths=rows.map((r,i)=>J.measure({text:r.text,font,size:80,track}).w*scales[i]/80);
     const lineHeight=scales.reduce((a,x)=>a+x,0)+last*.29;
     const widthRatio=stair?.67:duo?.75:.83;
     const size=Math.min(H*.72/lineHeight,W*widthRatio/Math.max(.1,...widths));
     const span=Math.max(...widths)*size;
     let y=(H-size*lineHeight)/2,bb=null;
     rows.forEach(({text,k},i)=>{
       const w=widths[i]*size,h=size*scales[i],progress=i/Math.max(1,last);
       const x=left?(W-span)/2:stair?W*.055+(W*.89-w)*progress:duo?(i%2?W*.93-w:W*.07):(W-w)/2;
       const emphasis=id==='esStageCoda'&&i===last||duo&&i===0;
       const box=J.mainDraw(env,{text,font,size:h,x,y:y+h*.5,align:'left',track,
         color:emphasis?sc.accent:sc.fg,__esK0:k,mi:i});
       if(box)bb=J.unionBB(bb,box);
       y+=h+size*.29
     });
     const alpha=J.E.outCubic(env.pIn)*(1-J.E.inCubic(env.pOut));
     if(left){
       const x=(W-span)/2-.029*W,top=(H-size*lineHeight)/2;
       env.line([[x,top],[x,top+size*lineHeight*alpha]],sc.accent,W*.004,alpha,false)
     }else if(id==='esStageVerse'){
       const d=W*.092*alpha;
       env.line([[W*.5-d,y],[W*.5+d,y]],sc.accent,W*.003,alpha,false)
     }
     return bb
   }
 },'elitesand');

 const tables=window.JizuraPartTables;
 // Special cards and repeat marks have separate timing. These two tumble
 // layouts clip moving glyphs. Keep the live template's no-flash policy.
 const omit={
   layout:['knQuarterTurn','knTumble','wzAndon','esBeatGrid','title','interlude'],
   enter:['xgStrobe','hrJumpScare'],hold:['tyOutlineBlink','xkBlink'],exit:['knWordBlink'],
   decor:['esRepeatMark','esBackBigWord']
 };
 const parts={},costly={};
 const panels=new Set([...tables.COVER_LAYOUTS,'poster','xaPunchCard','ema','xaNutrition','xaReceipt',
   'ticket','searchBar','notification',...Object.keys(J.LAYOUTS).filter(id=>id.startsWith('xc'))]);
 for(const group of ['layout','enter','hold','exit','treat','decor']){
   const rows=group==='layout'?tables.OPTIN_LAYOUTS:tables.OPTIN_PARTS[group];
   const flags=new Map(rows);
   const reg=J.registry(group);
   parts[group]=Object.keys(reg).filter(id=>{
     const d=reg[id],needs=flags.get(id)||0;
     // Tags describe compatible moods. Even the neutral centre layout
     // carries 'horror'. Only exclude the actual opt-in packs.
     return !d.special&&!omit[group]?.includes(id)&&!/^(hr|hz)[A-Z]/.test(id)&&
       !(needs&(tables.OPTIN_FLASHY|tables.OPTIN_HORROR))
   });
   costly[group]=new Set(parts[group].filter(k=>flags.get(k)&tables.OPTIN_HEAVY))
 }
 // Rank once per song. An exponential draw lets quieter or less conventional
 // pieces still win, even in a large pool. Do not re-roll on a seek or a cut.
 function rotation(seed){
   const history=new Map();
   return (group,i,pool,prefer=[],motif)=>{
     if(!history.has(group))history.set(group,new Map());
     const seen=history.get(group);
     let best=-Infinity,id=null;
     for(const [index,key] of pool.entries()){
       const prev=seen.get(key),age=i-(prev?.at??-1000);
       if(age===1&&pool.length>1)continue;
       const weight=typeof prefer==='function'?prefer(key):prefer.includes(key)?2.6:1;
       const chance=J.r(seed,i,group.charCodeAt(0),group.length,index);
       const score=key===motif&&age>7?1:Math.log(1-chance)/weight*(1+(prev?.n||0)*3)-
         (age<4?.7:age<9?.13:0);
       if(score>best){best=score;id=key}
     }
     if(id)seen.set(id,{at:i,n:1+(seen.get(id)?.n||0)});
     return id
   }
 }
 const vertical=['columnsBig','vcols','halfVertical','tyCross','tyVRuler','tzHook','knReflow','genkou','wzNobori',
   'wzChikkan','esChunlian','tanzaku','kakejiku','noren','esEdgeFall','wzSenjafuda','hanko'];
 const latinSafe=['center','mixed','tyLineFocus','justified','quote','tyFullTrack','tyMargin','tyBaseline',
   'xaBlockquote','xaPullQuote','tyJustify','tzHorizon','xdSlowSpread','esEyeChart','esWordStory',...longLayouts];
 const swift=['center','mixed','tyLineFocus','tyScaleSteps','dropCap','justified','quote','xaBlockquote','tzHorizon',
   'xaSplitBaseline','tyBaseline','xaInitialPlate','tyMargin','tyJustify','tyFullTrack','tyKeySplit','tzAxis','tzWideOne',...longLayouts];
 const busy=['esHeroClose','esWordStory','esStepStack','knSlamStack','knReflow','knFlowSnap','kzGateSwing','kzRelay','kzHopSteps','xdTide','kzLineFeed','kzFoldOut'];
 const wordAware=new Set(['esSungFill','esSungLand','esSustainTail','esLongSwell','esOnsetRuler']);
 const softEn=['fadeStagger','riseMask','trackIn','wipe','waveIn','esGatherIn','esInkBloom','outlineFill','dropMask','trackOut','tyLineWipe','tyUnderLift','tyBracketOpen','xfUnderSweep','tzRuleSlide','strokeDraw','ripple'];
 const softHold=['still','breathe','float','trackBreathe','drift','sway','zoomSlow','shadowSway','windGust','knGapBreath','xkBuoy','xkParallax'];
 const softEx=['wipe','drift','shrink','riseOut','sinkMask','trackOutWide','esTailHold','waveOut','undraw','outlineOut','tyBracketClose','tyUnderSink','tzCondense'];
 const gentleMoves={enter:softEn,hold:softHold,exit:softEx};
 const timedOK=(id,timed)=>!wordAware.has(id)||!!timed;
 const compatible=(d,id)=>id==='none'||d.treat!==false&&(d.treat!=='safe'||J.TREAT[id]?.safe);
 function lineDesigns(song){
   const seed=song.world.seed,pick=rotation(seed),motifs=new Map();
   let lastPanel=-10;
   return song.lines.map((l,i)=>{
     const {mood,drive,dense}=song.expression.letters[i];
     const n=Array.from(l.text).length,glyphs=Array.from(l.text.replace(/\s/g,'')).length;
     const swiftLine=dense||l.duration<1300;
     const latin=(l.text.match(/[a-z]/gi)?.length||0)>n*.46;
     const hook=song.hooks.some(h=>l.time/1000>=h.start-.16&&l.time/1000<h.end);
     const gentle=['soft','fade'].includes(mood),hot=!gentle&&(hook||mood==='drive'||mood==='accent'||drive>.6);
     const timed=l.words?.filter(w=>w.duration>0).length>=3;
     const sustained=timed&&l.words.some(w=>w.duration>=550);
     const fit=parts.layout.filter(k=>{
       const d=J.LAYOUTS[k];
       if(d.fits&&(!d.fits(n)||glyphs!==n&&!d.fits(glyphs)))return false;
       if(latin&&vertical.includes(k))return false;
       if(longLayouts.includes(k)&&n<(latin?9:12))return false;
       return true
     });
     // A shirt, a player and a ticket are different layouts, but all put a
     // prop behind the text. Give the next phrase room for open typography.
     const layout=pick('layout',i,fit,k=>{
       const d=J.LAYOUTS[k],complex=d.busy||busy.includes(k);
       let w=d.tags?.includes(hot?'graphic':gentle?'emotional':'calm')?1.6:1;
       if(swiftLine)w*=swift.includes(k)?5:complex?.4:1;
       if(gentle&&complex)w*=.45;
       if(latin)w*=latinSafe.includes(k)?5:complex?.27:1;
       if(panels.has(k))w*=i-lastPanel<3?.025:hot?.72:.46;
       if(k==='tyVRuler'&&glyphs>7||k==='tyMargin'&&latin)w*=.32;
       return w
     },hook?motifs.get(l.text):null)||'center';
     if(!motifs.has(l.text))motifs.set(l.text,layout);
     if(panels.has(layout))lastPanel=i;
     const d=J.LAYOUTS[layout],crowded=lastPanel===i||d.busy||busy.includes(layout)||vertical.includes(layout);
     const quiet=gentle||crowded||swiftLine;
     // Avoid stacking expensive filters on the same frame. Any one of them
     // can be the featured effect, including on the normal motion setting.
     let heavy=costly.layout.has(layout);
     function next(group,motif){
       const reg=J.registry(group),slow=gentleMoves[group];
       const pool=parts[group].filter(k=>timedOK(k,timed)&&(!heavy||!costly[group].has(k))&&
         (sustained||k!=='esLongSwell'&&k!=='esSustainTail')&&
         (group!=='treat'||compatible(d,k))&&(k!=='esNextLine'||song.lines[i+1]));
       const id=pick(group,i,pool,k=>{
         const tags=reg[k].tags||[];
         if(quiet&&slow?.includes(k))return swiftLine?7:3;
         if(quiet&&tags.includes('calm'))return 2.3;
         if(hot&&(tags.includes('pop')||tags.includes('graphic')))return 1.65;
         return tags.includes('glitch')?(hot?.85:.24):1
       },motif);
       heavy||=costly[group].has(id);
       return id
     }
     const lead=timed&&!swiftLine&&!crowded&&J.r(seed,i,51)<.15;
     const enter=next('enter',lead?'esSungLand':null);
     const hold=next('hold'),exit=next('exit');
     const ornament=J.r(seed,i,63)<(crowded?.36:hot?.81:.62)?next('decor'):null;
     const plain=d.treat===false||J.r(seed,i,45)<(crowded?.46:ornament?.27:.1);
     const treat=plain?'none':next('treat')||'none';
     return {single:true,layout,hook,enter,hold,exit,treat,decor:ornament?[ornament]:[]}
   })
 }
 function motion(item,design,level,reduce){
   function move(group,salt){
     const id=design[group],soft=gentleMoves[group];
     if(!timedOK(id,item.__esTl)||!J.registry(group)[id]||reduce&&!soft.includes(id))return J.pick(soft,item.seed,salt);
     return id
   }
   item.enter=level===0?['fadeStagger','riseMask','wipe'][item.line%3]:move('enter',11);
   item.hold=level===0?'still':move('hold',23);
   item.exit=level===0?'sinkMask':move('exit',31)
 }

 const flat=['side','gleam','tide','print','peel','slats'];
 // Two additional margins for flat type in wide shots.
 const widePlain='sideWide',strongPlain='sideStrong';
 const wideEmphasis=['columnText',widePlain,'floor','halo','orbit',strongPlain,'mark'];
 // Compile independently of current playback and seek direction. The wall is
 // installed once per song by resolveShowWall; this only chooses its program.
 const programs=new WeakMap();
 function shotDesigns(list,sp,less){
   const {pvSize,pvHeight}=LiveLyrics.state;
   const key=[track.world.seed,track.world.scene,showSeed,sp.key,opts.fx,less,showHasWall,opts.wall,pvSize,pvHeight].join('|');
   const old=programs.get(list);
   if(old?.key===key)return old.rows;
   const seed=J.h(track.world.seed,showSeed,29),pick=rotation(seed);
   const {lyricPolicy:policy}=sp;
   const rows=list.map((s,i)=>{
     const a=s.arc,{part,index,lead,hook,quiet,last}=a;
     const stage=showHasWall;
     const salt=(track.world.seed>>>0)%997+showSeed*7+i*13+index*3;
     const wallPick=names=>names[salt%names.length];
     const frame=roleAt(s.rig,s.start+(s.end-s.start)*.46);
     const far=frame==='figures'||frame==='vistas',dense=s.feel.dense;
     const strong=opts.fx===2&&!less,story=policy==='typography';
     const screen=stage&&!s.key&&!lead&&far&&!less&&!quiet;
     const calm=dense||quiet||policy==='clean';
     let light='venue',wall=stage?'silk':'off',type='sub';
     if(part==='ochisabi'||part==='intro'||part==='bridge')light='blue';
     else if(part==='outro'||part==='pre_chorus'||part==='verse'&&index%2)light='warm';
     else if(part==='interlude')light='violet';
     else if(hook)light=sp.key==='rock'||last?'show':index%2?'warm':'violet';
     if(!opts.fx||policy==='sub'||track.world.scene==='studio')return {type,light,wall:'off'};
     if(s.emptyStage||s.split1x3||part==='ochisabi')return {type,light,wall};
     if(policy==='minimal')return {type:hook&&!lead?'gleam':'sub',light,wall};
     if(stage&&!less&&!s.key){
       if(part==='interlude')wall=wallPick(['silk','bars','tunnel']);
       if(hook)wall=screen&&frame==='vistas'?(last?'live':'text'):
         screen&&!last&&salt%3===0?'text':wallPick(['silk','silk','bars','tunnel']);
       if(!hook&&screen&&index&&salt%3===0)wall='live'
     }
     // Dense delivery needs one legible text plane. Open the wall on a
     // measured wide peak, with the existing clearance check as final arbiter.
     if(!less&&!s.key&&(!s.cueEdit||s.keepDesign)&&opts.typeStyle==='auto'&&opts.wall==='auto'){
       if(s.focus==='flow'&&!(s.transition==='glyph'&&s.length))
         return {type:pick('shot',i,['side','gleam','tide','print'],id=>id==='side'?1.6:1),light,wall:stage?'silk':'off'};
       if(s.focus==='lyrics')return {type:'side',light,wall:stage?'silk':'off'};
       if(s.focus==='room'&&screen)wall=salt%2?'live':'text'
     }
     const surface=opts.wall==='auto'?wall:opts.wall;
     const hasScreen=['live','text','feed'].includes(surface);
     const pool=less?['side','gleam','tide']:flat.slice();
     // Only spend a shot on a special if its secondary layer has a chance
     // to appear. Check the actual path, including dollies and crane moves.
     if(!less&&!s.key&&!hasScreen){
       const line=track.lines.findLastIndex(l=>l.time/1000<=s.start+.17);
       const end=s.end-s.length;
       const keys=s.rig.keys,side=Math.sign(keys[0].v[5]);
       const margin=keys.every(({v})=>v[5]*side>.18||v[0]<3.9);
       if(margin){
         if(line>0)pool.push('echo');
         pool.push('pulse')
       }
       for(let j=Math.max(1,line+1);j<track.lines.length;j++){
         const prev=track.lines[j-1],next=track.lines[j];
         if(prev.time/1000>end)break;
         if(next.time/1000<end+1.6&&next.time-prev.time-prev.duration<1300){
           pool.push('relay');break
         }
       }
       if(far||frame==='halves'){
         const look={shot:s,i,wall:surface};
         const fits=id=>spatialCanRenderForShot(id,null,look,true);
         if(fits('columnText'))pool.push('columnText');
         if(keys.every(({v})=>v[0]>=1.42)&&fits('mark'))pool.push('mark');
         if(far){
           pool.push(widePlain);
           if(strong)pool.push(strongPlain);
           if(keys.every(({v})=>v[0]>=2.55))pool.push('orbit');
           if(fits('halo'))pool.push('halo');
           if(fits('floor'))pool.push('floor');
           if(keys.every(({v})=>side*v[5]>.18))pool.push('fly');
           if(!lead&&(hook||story)&&!dense&&(strong||a.emphasis))pool.push('solo')
         }
       }
     }
     const fav=far&&(lead||a.emphasis||story)?wideEmphasis:hook?
       ['pulse','peel','slats','fly','print']:['echo','side','relay','tide'];
     const slot=pick('shot',i,pool,id=>{
       if(calm&&['solo','fly'].includes(id))return .45;
       if(['floor','mark','fly'].includes(id))return 3;
       if(id===widePlain||id===strongPlain)return .56;
       return fav.includes(id)?1.85:1
     });
     const insetY=slot===widePlain?695:slot===strongPlain?435:undefined;
     type=insetY?'side':slot;
     if(surface==='text'&&screen&&opts.wall==='auto')type='stage';
     if(s.transition==='glyph'&&s.length)type='mask';
     return {type,light,wall,insetY}
   });
   programs.set(list,{key,rows});
   return rows
 }
 function shot(s,i,sp,less){
   if(plan[i]===s)return shotDesigns(plan,sp,less)[i];
   // Saved takes may be previewed independently of the active song timeline.
   return shotDesigns([s],sp,less)[0]
 }
 function fallback(look){
   if(look.fc!=='auto')return 'gleam';
   const basics=typeof quickTweaks!=='undefined'&&quickTweaks.lessFx?['side','gleam','tide']:flat;
   const rows=programs.get(plan)?.rows;
   // Inset slots used to be independent from 'side'. Keep that distinction
   // so an obstructed projector on the next shot keeps its own fallback.
   const adjacent=[rows?.[look.i-1],rows?.[look.i+1]].filter(r=>r&&r.insetY==null);
   const allowed=basics.filter(id=>!adjacent.some(r=>r.type===id));
   return J.pick(allowed,track.world.seed,showSeed,look.i)
 }
 return {parts,timedOK,compatible,lineDesigns,motion,shot,fallback,extendLineChoices}
})();
