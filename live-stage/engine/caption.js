// DSK is downstream of the whole stage. A screen is free to use the same timed
// source while the foreground stays independent, including during a long dissolve.
// Emergency hide from the main panel. Keep the stage, singer and cameras on air
// and only take away what spells out the song.
const stageLyricsHidden=()=>typeof window!=='undefined'&&window.StageHost?.lyricsHidden===true;
function planFrame(t,a,keyed,keyPose,activeShot){
 const look=activeShot?sceneIntent(t,activeShot,atShot(t)):sceneIntent(t),hasKey=keyed>0;
 look.emptyStage=!!a.emptyStage;
 const front=Math.abs(a.yaw)<.59&&a.elev<.264&&a.elev>-.23;
 const wide=a.h>=2.55;
 if(look.wc==='auto'&&(!front||!wide)&&['live','text'].includes(look.wall))look.wall='silk';
 if(hasKey&&look.wc==='auto'&&['live','feed'].includes(look.wall))look.wall='silk';
 if(track.musicOnly||stageLyricsHidden()){look.active=false;return look}
 const i=track.lines.findLastIndex(l=>l.time/1000<=t+.17),line=track.lines[i];
 const cross=mixLevel();
 const mixing=smooth(.015,.34,cross)*smooth(.985,.66,cross);
 const focus=track.focal[i]||track.words[look.i]||[...track.meta.title].slice(0,2).join('');
 const level=look.fc==='auto'?Math.min(opts.fx,quickTweaks.lessFx?1:2):Math.max(opts.fx,1);
 prepareLetters(level);
 const art=feed(t,Math.abs(cur-t*1000)>280);
 const cut=pv.debugLastDrawn();
 const record=authored.find(r=>r.cut.start===cut?.start);
 const override=record?.cut.inkStyle;
 look.editedLine=!!record&&lineOverrides.has(lineToken(record.cut));
 if(override&&override!=='auto'&&look.type!=='sub'&&!liveLook&&!globalThis.ProShow?.read(look.shot,t).typeStyle&&
    !look.shot?.cueEdit?.showBase?.typeStyle){
   look.insetY=override==='sideWide'?695:override==='sideStrong'?435:undefined;
   look.type=look.insetY?'side':override
 }
 if((!cut||['interlude','title'].includes(cut.layout))&&look.wall==='text')look.wall='silk';
 if(!opts.lyrics||opts.lyricLayout==='single')look.type='sub';
 // Keep the original artwork and animation. Only explicit typography takes
 // may put a full-screen matte over the singer.
 if(look.type==='solo'&&look.fc==='auto'&&override!=='solo'){
   look.type='side';
   if(!a.inkSide&&!a.side)look.insetY=450
 }
 if(!wide&&look.type==='orbit')look.type='tide';
 if(look.type==='mark'&&a.h<1.42)look.type='pulse';
 if(look.type==='stage'&&look.wall!=='text'||look.type==='windowText')look.type='gleam';
 if(hasKey&&(['mark','orbit','solo','fly','pulse','relay'].includes(look.type)||spatialLetters.has(look.type)))look.type=PVVariety.fallback(look);
 if(spatialLetters.has(look.type)||['mark','orbit'].includes(look.type)){
   // Reserve wide space and obstacle-free world placement for 3D spatial text.
   // If the stage props/risers obstruct the effect, fall back cleanly to 2D kinetic typography.
   if((['floor','halo'].includes(look.type)&&a.h<2.36)||
      (look.type==='floor'&&a.y/a.d+sin(a.elev)<.15)||
      !spatialCanRenderForShot(look.type,a,look))look.type=PVVariety.fallback(look);
   else if(look.wc==='auto'&&['live','text','feed'].includes(look.wall))look.wall=showHasWall?'silk':'off'
 }
 const glyph=look.type==='mask'&&!look.shot?.cueEdit?.transition&&(bus.transition==='mix'||bus.transition==='glyph')&&
   (bus.mode==='auto'||session.play?.take.events[session.play.index]?.auto)&&cross>0;
 const u=line?clamp((t*1000-line.time)/Math.max(1,line.duration)):0;
 const alpha=line?smooth(-.16,.22,t-line.time/1000)*smooth(.16,-.23,t-(line.time+line.duration)/1000):0;
 const spatial=look.active&&(['orbit','mark'].includes(look.type)||spatialLetters.has(look.type))&&mixing<.25&&cross<.5;
 const d=record?.cut;
 const entry=d?clamp((t-d.start)/Math.max(.08,d.inDur*1.37)):1;
 const exit=d?clamp(1-(d.end-t)/Math.max(.08,d.outDur*1.34)):0;
 return {...look,art,focus,line,u,alpha,glyph,spatial,mixing,hasKey,keyPose,level,time:t,entry,exit,
   strength:1-.28*mixing,prev:track.lines[i-1]?.text,nextLine:track.lines[i+1]}
}
function sideShade(c,x,y,r,opacity){
 const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(4,5,22,'+opacity+')');g.addColorStop(1,'rgba(4,5,22,0)');
 c.fillStyle=g;c.fillRect(0,0,1920,1080)
}
// The optical shift is relative to the chosen target. Project the singer
// back into that frame before reserving space for a foreground lyric tile.
function freeCaptionPose(pose){
 const a=cameraInVenue(pose,world.scene);
 const [tx,ty,tz]=a.target,dir=a.house?-1:1;
 const along=dir*(tx*sin(a.yaw)+tz*cos(a.yaw));
 const side=dir*(tz*sin(a.yaw)-tx*cos(a.yaw)),up=1.32-ty;
 const height=along*sin(a.elev)+up*cos(a.elev);
 const depth=a.d+along*cos(a.elev)-up*sin(a.elev);
 if(depth<=.1)return {...a,inkSide:0,side:0};
 const h=a.h*depth/a.d;
 const x=a.x+2*(side*cos(a.roll)+height*sin(a.roll))/(h*ratio);
 const inkSide=Math.sign(Math.abs(x)>.08?x:a.x||1);
 return {...a,x,h,inkSide,inkMargin:960*(1+inkSide*x)-285/Math.max(.4,h)-52}
}
function drawArtwork(c,a,look,cut){
 if(a.freeAim&&!a.emptyStage)a=freeCaptionPose(a);
 const style=LiveLyrics.state;
 const {type,u,alpha,art,focus,prev}=look;
 const vertical=['vcols','columnsBig','esStepStack','halfVertical','tyVRuler'].includes(cut.layout);
 // When a stage surface already carries the full phrase, keep just the
 // spatial lettering and the lower sing-along caption. Respect explicit
 // per-line edits and retain the fill for keyword-only projections.
 const columnLine=type==='columnText'&&look.line&&!/^[\x00-\x7F\s]+$/.test(look.line.text);
 const fullLine=look.spatial&&(type==='halo'||columnLine)||look.wall==='text'&&look.active;
 if(fullLine&&!look.editedLine&&look.fc==='auto'&&opts.lyricLayout==='full')return;
 const hero=type==='solo',reserve=a.inkSide&&!look.hasKey&&!hero;
 const center=!reserve&&!a.side,s=reserve?a.inkSide:a.side||1;
 const emph=type==='pulse',flat=(type==='mark'||type==='orbit')&&look.spatial;
 // Keep the foreground at its original clear side of the stage even when
 // no lettering is projected into the 3D scene.
 const inset=spatialLetters.has(type)||type==='side'&&look.insetY!=null&&!look.hasKey;
 let w=hero?1500:center?(vertical?531:670):vertical?824:872;
 let cx=hero?960:center?960:s>0?509:1411,cy=hero?481:center?170:475;
 const screen=['text','live','feed'].includes(look.wall);
 if(!hero&&screen){
    // Place the fill in the lower negative space, below the wall, outside the
    // central singer. Leave the bottom band free for the sing-along caption.
    cx=center?(look.i%2?1490:430):s>0?462:1458;cy=682;w=vertical?650:754
 }
 if(inset&&!screen){
    const side=center?(look.i%2?-1:1):s;
    cx=960-side*(center?532:430);
    cy=type==='floor'?360:type==='halo'?310:(look.insetY??734);
    w=vertical?580:center?647:737
 }
 if(screen&&inset){
    cy=type==='floor'?516:731;w=vertical?536:654
 }
 if(look.hasKey){
    const left=a.x<look.keyPose.x?a:look.keyPose,right=left===a?look.keyPose:a;
    if(left.x*right.x<0){
       const x1=(1+left.x)*960+320/left.h,x2=(1+right.x)*960-320/right.h;
       cx=clamp((x1+x2)*.5,716,1204);cy=677;w=clamp(x2-x1+44,415,658)
    }else{cx=a.x>0?429:1491;cy=666;w=678}
 }
 if(a.take?.concertLens==='lyricPass'&&look.route==='front'&&reserve&&!screen&&!look.editedLine){
   // On stages without an LED wall the unoccupied half of the frame is
   // the lyric surface. The clearance clamp below still protects the face.
   const room=smooth(1.75,3.1,a.h);
   w*=.74+.39*room;
   cy-=58*room
 }
 w*=style.pvSize/100;
 // Wide arena views can centre a 16:9 lyric tile above the singer.
 // Allow for the animated rise as well as the image's transparent margins.
 if(center&&!hero&&!screen&&!inset&&look.shot?.rig?.arena)
    cy=Math.max(cy,Math.min(405,w*.335+18));
 if(reserve){
    const clear=Math.min(a.inkMargin,960*(1+s*a.x)-285/Math.max(.4,a.h)-52);
    // With no safe margin the single sing-along caption is still visible.
    if(clear<375&&opts.lyricLayout!=='art')return;
    const limit=clamp(clear,375,1000);
    w=Math.min(w,limit-92);
    cx=s>0?limit*.5:1920-limit*.5
 }
 c.save();c.globalAlpha=look.strength;
 if(style.pvHeight){
   const half=Math.min(414,w*9/32);
   cy=clamp(cy-style.pvHeight*10.8,half+14,Math.max(half+14,934-half))
 }
 if(hero){
    const g=c.createLinearGradient(0,0,1800,900);
    g.addColorStop(0,'#090918dc');g.addColorStop(1,'#161531b2');
    c.globalAlpha*=alpha;c.fillStyle=g;c.fillRect(0,0,1920,1080);
    c.globalAlpha*=.18;c.font=LiveLyrics.font(800,780);c.lineWidth=2;c.strokeStyle=style.accent||'#ffe9c8';
    c.textAlign='center';c.textBaseline='middle';c.strokeText(focus,960,525,1910);
    c.globalAlpha=look.strength;
 }else if(inset)sideShade(c,cx,cy,361,.41);
 else if(!flat||screen)sideShade(c,cx,cy,look.hasKey?396:screen?528:center?429:701,screen?.76:.59);
 if(type==='echo'&&prev&&!center&&!screen){
    c.save();c.translate(cx,cy-177-88*u);c.textAlign='center';c.font=LiveLyrics.font(600,59);
    c.globalAlpha*=.34*smooth(0,.13,u)*smooth(1,.53,u);c.fillStyle=style.text||'#fff2dc';c.fillText(prev,0,0,Math.min(w,769));c.restore()
 }
 if(emph&&!center&&!screen){
    c.save();const entry=1-(1-clamp(u*4))**3;
    c.translate(cx,cy-100);
    c.scale(.64+.42*entry,.64+.42*entry);c.textAlign='center';c.textBaseline='middle';c.font=LiveLyrics.font(800,316);
    c.globalAlpha*=alpha*.28;c.fillStyle=style.accent||'#ffe4af';c.fillText(focus,0,0,Math.min(w,767));c.restore()
 }
 if(type==='fly'){
    const k=smooth(0,.58,u);
    if(k<1){
       c.save();c.translate(cx-s*(1-k)*420,cy+314*k-159);c.rotate(-s*.13);
       c.scale(1+1.96*k,1+1.96*k);c.textAlign='center';c.textBaseline='middle';
       c.font=LiveLyrics.font(700,288);c.globalAlpha*=sin(k*PI)*.39;
       c.strokeStyle=style.accent||'#fff4d8';c.lineWidth=2;c.strokeText(focus,0,0,Math.min(w,878));c.restore()
    }
 }
 if(!flat||screen||opts.lyricLayout==='art'){
    const offset=emph&&!center&&!screen?87:0;
    // The vertical ruler uses a single narrow column in the middle of its
    // 16:9 surface. Enlarge that column within the existing safe margin.
    if(cut.layout==='tyVRuler'&&!hero&&!screen&&!look.hasKey&&!center&&type!=='relay'){
      c.save();
      const mid=cy+offset,room=Math.min(mid-12,922-mid);
      c.beginPath();c.rect(cx-w*.50,12,w,910);c.clip();
      drawInk(c,look,cx,mid,Math.max(w,Math.min(w*1.55,room*32/9)),false);
      c.restore()
    }else drawInk(c,look,cx,cy+offset,w,center||screen||look.hasKey)
 }
 c.restore()
}
// Song cards keep their own contrast guard. The subtitle stroke is painted
// under the fill, so a 2 px visible edge needs a 4 px centred canvas stroke.
function captionText(c,text,x,y,w,colour,white=false,subtitle=false){
 const dark=J.contrast(colour,'#101014')<3.5;
 const edge=subtitle?LiveLyrics.outlineWidth(white):white?3:dark?2:0;
 if(edge){
   c.save();c.lineJoin='round';if(!subtitle)c.shadowBlur=0;
   c.lineWidth=edge*2;c.strokeStyle=subtitle?LiveLyrics.outlineColour(colour):dark?'#fcfcfcd6':'#12101bd9';
   c.strokeText(text,x,y,w);
   // Cast the subtitle shadow behind the edge so the fill never tints it.
   if(subtitle)c.shadowBlur=0
 }
 c.fillStyle=colour;c.fillText(text,x,y,w);
 if(edge)c.restore()
}
function typeset(t,a,c,layout="full",look){
 c.setTransform(W/1920,0,0,H/1080,0,0);c.clearRect(0,0,1920,1080);
 if(track.musicOnly||!track.phrases.length||stageLyricsHidden())return;
 const style=LiveLyrics.state;
 const D=track.meta.duration;
 const i=track.phrases.findLastIndex(l=>t>=l.start-.16),l=track.phrases[i];
 const center=!a.side,cut=pv.debugLastDrawn(),alpha=clamp((t-.14)*1.8);
 const title=t<track.phrases[0].start-.23||t>track.phrases.at(-1).end+.65;
 const white=world.scene==='studio'&&look.type==='sub';
 const y=Math.round((white?1003:998)+(8-style.bottom)*10.8);
 c.save();c.textAlign='center';c.shadowBlur=10;c.shadowColor='#031023';
 if(title&&layout!=='single'){
   c.globalAlpha=alpha;
   if(white){
      c.shadowBlur=0;c.font=LiveLyrics.font(500,43*style.subSize/100);
      c.letterSpacing=(2+43*style.spacing/100)+'px';
      captionText(c,track.meta.title,960,y,1590,LiveLyrics.colour('text',true),true)
   }else{
      const tx=center?437:960,maxWidth=center?714:1480;
      if(center){
         const veil=c.createRadialGradient(tx,881,0,tx,881,464);
         veil.addColorStop(0,'#03031587');veil.addColorStop(1,'#03031500');
         c.fillStyle=veil;c.fillRect(0,411,917,669)
      }
      c.font=LiveLyrics.font(650,64);c.letterSpacing=style.spacing*.64+'px';
      captionText(c,track.meta.title,tx,921,maxWidth,style.text||'#fffbf3');
      c.font=LiveLyrics.font(500,29,'"Microsoft JhengHei",sans-serif');c.letterSpacing=style.spacing*.29+'px';
      captionText(c,track.meta.artist,tx,987,maxWidth*.92,style.accent||'#ffddac')
   }
 }else if(layout!=='single'&&look.type!=='sub'&&cut&&cut.layout!=='interlude'&&cut.layout!=='title'&&l&&t<l.end+.6){
   drawArtwork(c,a,look,cut)
 }
 c.restore();
 if(!l||title||t>=l.end+.35||layout==='art')return;
 const next=track.phrases[i+1]?.start??D+.35;
 c.save();c.globalAlpha=smooth(l.start-.16,l.start+.01,t)*smooth(Math.min(next-.16,l.end+.35),Math.min(next-.28,l.end+.11),t);
 const px=(white?43:47)*style.subSize/100;
 if(!white&&style.shade){
   const top=y-115-px,g=c.createLinearGradient(0,top,0,y+82);
   g.addColorStop(0,'#01031900');g.addColorStop(1,'rgba(2,6,27,'+style.shade/100+')');
   c.fillStyle=g;c.fillRect(0,top,1920,1080-top)
 }
 c.textAlign='left';c.font=LiveLyrics.font(white?500:600,px);
 c.letterSpacing=((white?2:3)+px*style.spacing/100)+'px';
 const full=c.measureText(l.text).width,w=Math.min(full,white?1590:1630);
 const left=style.align==='left'?145:style.align==='right'?1775-w:(1920-w)*.5;
 c.shadowBlur=white?0:7;c.shadowColor='#050516';
 const body=LiveLyrics.colour('text',white);
 captionText(c,l.text,left,y,w,body,white,true);
 if(!white||style.accent)for(const sign of [-1,1]){
   const x=left+(sign>0?w:0)+sign*29;
   c.fillStyle=LiveLyrics.colour('accent',white);c.fillRect(x,y-px*.38,sign*(white?42:85),1.5);
   c.save();c.translate(x,y-px*.38);c.rotate(.7854);c.fillRect(-4,-4,8,8);c.restore()
 }
 const follow=style.follow==='on'||(style.follow==='auto'&&(!white||style.progress));
 if(follow){
   let count=0,at=0,start=-1,k=0;
   for(const seg of l.words||[]){
     const elapsed=(t-l.start)*1000-seg.start;
     if(elapsed<=0)break;
     k=clamp(elapsed/Math.max(1,seg.duration));
     start=l.text.indexOf(seg.text,at);if(start<0)start=at;
     at=start+seg.text.length
   }
   if(start>=0){
     const x=c.measureText(l.text.slice(0,start)).width;
     count=x+(c.measureText(l.text.slice(0,at)).width-x)*k
   }
   if(!l.words?.length)count=full*clamp((t-l.start)/Math.max(.1,l.end-l.start));
   if(count>0){
      const progress=LiveLyrics.colour('progress',white),pad=5+LiveLyrics.outlineWidth(white);
      const fraction=clamp(count/Math.max(full,1));
      c.beginPath();c.rect(left-pad,y-1.25*px-pad,pad+w*fraction+(fraction===1?pad:0),px*1.9+pad*2);c.clip();
      c.shadowBlur=0;
      // Repaint the edge only when automatic contrast changes at the sing-along boundary.
      if(LiveLyrics.outlineColour(body)!==LiveLyrics.outlineColour(progress))captionText(c,l.text,left,y,w,progress,white,true);
      else{c.fillStyle=progress;c.fillText(l.text,left,y,w)}
   }
 }
 c.restore()
}
