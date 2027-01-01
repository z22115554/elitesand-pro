'use strict';
// The centre IMAG wall is a curved LED cabinet fixed to the stage. Only its texture
// updates. All cameras see the same feed, including the preview and multiview.
if(typeof wallChoices!=='undefined'&&Array.isArray(wallChoices)){
 if(!wallChoices.some(([k])=>k==='imag'))wallChoices.push(['imag','即時特寫']);
 if(!wallChoices.some(([k])=>k==='media'))wallChoices.push(['media','自訂媒體']);
}
window.StageWallMedia=(()=>{
 const state={fit:'cover',brightness:1};
 const wake=()=>{if(typeof invalidate==='function')invalidate()};
 return {
   get fit(){return state.fit},
   get brightness(){return state.brightness},
   setFit(mode){
     if(mode!=='cover'&&mode!=='contain')return state.fit;
     state.fit=mode;wake();return state.fit
   },
   setBrightness(val){
     const n=Number(val);
     if(!Number.isFinite(n))return state.brightness;
     state.brightness=clamp(n,.2,1.5);wake();return state.brightness
   },
   clear(){
     window.DeskMedia?.clear(5);wake()
   },
   getState(){
     const meta=window.DeskMedia?.meta?.(5)||null;
     return {fit:state.fit,brightness:state.brightness,ready:!!window.DeskMedia?.get(5),meta}
   }
 }
})();
let backdrop=null,frameLook=null,ledOverlay=null;
function buildLedOverlay(){
 if(ledOverlay)return ledOverlay;
 const w=1200,h=500,g=paper(w,h);
 // Subtle physical 4px pixel-pitch mask with delicate RGB diode feel.
 g.fillStyle='rgba(0,2,14,0.20)';
 for(let y=0;y<h;y+=4)g.fillRect(0,y,w,1);
 g.fillStyle='rgba(0,2,14,0.14)';
 for(let x=0;x<w;x+=4)g.fillRect(x,0,1,h);
 // Faint horizontal scanline sheen alternating across diode rows.
 g.fillStyle='rgba(255,255,255,0.022)';
 for(let y=1;y<h;y+=8)g.fillRect(0,y,w,1);
 // Touring LED cabinet seams (12 x 4 modular panels).
 g.fillStyle='rgba(2,4,16,0.42)';
 for(let x=100;x<w;x+=100)g.fillRect(x,0,1.2,h);
 for(let y=125;y<h;y+=125)g.fillRect(0,y,w,1.1);
 g.fillStyle='rgba(195,212,255,0.045)';
 for(let x=101;x<w;x+=100)g.fillRect(x,0,.8,h);
 for(let y=126;y<h;y+=125)g.fillRect(0,y,w,.7);
 // Gentle curved-cabinet vignette & diagonal anti-glare sheen.
 const sheen=g.createLinearGradient(0,0,w,h);
 sheen.addColorStop(0,'rgba(255,255,255,0.045)');
 sheen.addColorStop(.32,'rgba(255,255,255,0)');
 sheen.addColorStop(.68,'rgba(255,255,255,0.028)');
 sheen.addColorStop(1,'rgba(255,255,255,0)');
 g.fillStyle=sheen;g.fillRect(0,0,w,h);
 const vig=g.createRadialGradient(w*.5,h*.5,h*.36,w*.5,h*.5,w*.58);
 vig.addColorStop(0,'rgba(0,0,0,0)');
 vig.addColorStop(1,'rgba(2,3,12,0.34)');
 g.fillStyle=vig;g.fillRect(0,0,w,h);
 ledOverlay=g.canvas;
 const clearStill=()=>{if(backdrop)backdrop.still=null};
 ledOverlay.addEventListener('contextlost',clearStill);ledOverlay.addEventListener('contextrestored',clearStill);
 return ledOverlay
}
function isMediaReady(src){
 if(!src)return false;
 if(typeof HTMLVideoElement!=='undefined'&&src instanceof HTMLVideoElement)return src.readyState>=2&&src.videoWidth>0&&src.videoHeight>0;
 if(typeof HTMLImageElement!=='undefined'&&src instanceof HTMLImageElement)return src.complete&&src.naturalWidth>0&&src.naturalHeight>0;
 if(typeof VideoFrame!=='undefined'&&src instanceof VideoFrame)return src.displayWidth>0&&src.displayHeight>0;
 return (src.width>0||src.videoWidth>0)&&(src.height>0||src.videoHeight>0)
}
function mediaDimensions(src){
 if(typeof HTMLVideoElement!=='undefined'&&src instanceof HTMLVideoElement)return [src.videoWidth,src.videoHeight];
 if(typeof HTMLImageElement!=='undefined'&&src instanceof HTMLImageElement)return [src.naturalWidth,src.naturalHeight];
 if(typeof VideoFrame!=='undefined'&&src instanceof VideoFrame)return [src.displayWidth,src.displayHeight];
 return [src.videoWidth||src.naturalWidth||src.width||0,src.videoHeight||src.naturalHeight||src.height||0]
}
function drawWallStandby(c,cue){
 const a=cue?.ld?.left||[.2,.4,.9],b=cue?.ld?.right||[.9,.62,.28];
 const g=c.createLinearGradient(0,0,1200,500);
 g.addColorStop(0,'rgba('+Math.round(a[0]*52)+','+Math.round(a[1]*52)+','+Math.round(a[2]*68)+',1)');
 g.addColorStop(.5,'#090a14');
 g.addColorStop(1,'rgba('+Math.round(b[0]*52)+','+Math.round(b[1]*52)+','+Math.round(b[2]*68)+',1)');
 c.fillStyle=g;c.fillRect(0,0,1200,500);
 c.strokeStyle='rgba(233,185,73,0.18)';c.lineWidth=1.5;
 c.strokeRect(24,24,1152,452);
 c.fillStyle='rgba(237,235,228,0.34)';
 c.font='600 22px Mono,"Microsoft JhengHei",sans-serif';
 c.textAlign='center';c.textBaseline='middle';
 c.fillText('LED WALL STANDBY',600,250)
}
function drawExternalMedia(c,src,fit,cue){
 if(!isMediaReady(src)){drawWallStandby(c,cue);return}
 const [sw,sh]=mediaDimensions(src);
 if(!(sw>0&&sh>0)){drawWallStandby(c,cue);return}
 const dw=1200,dh=500,srcAspect=sw/sh,dstAspect=dw/dh;
 c.fillStyle='#05050b';c.fillRect(0,0,dw,dh);
 c.save();
 c.imageSmoothingEnabled=true;
 if('imageSmoothingQuality' in c)c.imageSmoothingQuality='high';
 if(fit==='contain'){
   let w=dw,h=dw/srcAspect;
   if(h>dh){h=dh;w=dh*srcAspect}
   c.drawImage(src,(dw-w)*.5,(dh-h)*.5,w,h)
 }else{
   let sx=0,sy=0,cw=sw,ch=sh;
   if(srcAspect>dstAspect){cw=sh*dstAspect;sx=(sw-cw)*.5}
   else{ch=sw/dstAspect;sy=(sh-ch)*.5}
   c.drawImage(src,sx,sy,cw,ch,0,0,dw,dh)
 }
 c.restore()
}
// Direct performer texture access: zero extra 3D render pass, zero mirror recursion.
function releaseImagRaw(){
 const canvas=backdrop.imagRaw.ctx.canvas;
 canvas.width=canvas.height=0;
 backdrop.imagRaw=null
}
function getPerformerDrawable(){
 const tex=typeof player!=='undefined'&&player?.material?.map;
 const img=tex?.image;
 if(img?.data&&(img.data instanceof Uint8Array||img.data instanceof Uint8ClampedArray)&&img.width>0&&img.height>0){
   const raw=backdrop.imagRaw??={ctx:paper(img.width,img.height),version:-1};
   const {canvas}=raw.ctx;
   if(canvas.width!==img.width||canvas.height!==img.height){
     canvas.width=img.width;canvas.height=img.height;raw.version=-1
   }
   if(raw.version!==tex.version||raw.id!==tex.id){
     const bytes=img.data instanceof Uint8ClampedArray?img.data:new Uint8ClampedArray(img.data.buffer,img.data.byteOffset,img.data.byteLength);
     try{raw.ctx.putImageData(new ImageData(bytes,img.width,img.height),0,0)}catch{return null}
     raw.version=tex.version;raw.id=tex.id
   }
   return {source:canvas,width:img.width,height:img.height}
 }
 if(backdrop.imagRaw)releaseImagRaw();
 if(!img||!isMediaReady(img))return null;
 const [w,h]=mediaDimensions(img);
 return w>0&&h>0?{source:img,width:w,height:h}:null
}
function drawImagFeed(c,cue,feed){
 const dw=1200,dh=500;
 const left=cue?.ld?.left||[.22,.56,1],right=cue?.ld?.right||[1,.38,.52],back=cue?.ld?.back||[.06,.08,.18];
 const rgb=(v,a)=>'rgba('+Math.round(clamp(v[0])*255)+','+Math.round(clamp(v[1])*255)+','+Math.round(clamp(v[2])*255)+','+clamp(a)+')';
 const bg=c.createLinearGradient(0,0,dw,dh);
 bg.addColorStop(0,rgb(left,.28));bg.addColorStop(.5,rgb(back,.92));bg.addColorStop(1,rgb(right,.28));
 c.fillStyle='#05060e';c.fillRect(0,0,dw,dh);
 c.fillStyle=bg;c.fillRect(0,0,dw,dh);
 if(feed){
   c.save();c.globalAlpha=.46;c.drawImage(feed.image,0,0,dw,dh);c.restore()
 }
 const drawable=getPerformerDrawable();
 if(!drawable){drawWallStandby(c,cue);return}
 const st=window.PerformerSource?.getState?.();
 const b=st?.smooth?.valid?st.smooth:st?.bounds;
 const topV=b?.found??true?clamp(b?.topV??.03,0,.6):0;
 const footV=b?.found??true?clamp(b?.footV??.98,.3,1):1;
 const hFrac=Math.max(.22,footV-topV);
 const faceU=clamp(b?.faceU??b?.footU??.5,.15,.85);
 const {source,width:sw,height:sh}=drawable;
 // Crisp upper-body/face IMAG crop anchored to live silhouette bounds.
 const cropH=clamp(sh*hFrac*.64,sh*.22,sh);
 const cropY=clamp(sh*(topV-hFrac*.065),0,sh-cropH);
 const panelW=760,panelH=dh,px=(dw-panelW)*.5;
 const panelAspect=panelW/panelH;
 let cropW=cropH*panelAspect;
 if(cropW>sw){cropW=sw}
 const cropX=clamp(sw*faceU-cropW*.5,0,sw-cropW);
 const drawAspect=cropW/cropH;
 const destW=drawAspect<panelAspect?panelH*drawAspect:panelW;
 const destH=drawAspect<panelAspect?panelH:panelW/drawAspect;
 const destX=(dw-destW)*.5,destY=(dh-destH)*.5;
 // Soft centre luminance halo so the portrait separates cleanly from the LED wings.
 const halo=c.createRadialGradient(dw*.5,dh*.44,40,dw*.5,dh*.5,440);
 halo.addColorStop(0,rgb(left,.22));halo.addColorStop(.55,rgb(right,.10));halo.addColorStop(1,'rgba(0,0,0,0)');
 c.fillStyle=halo;c.fillRect(0,0,dw,dh);
 c.save();
 c.beginPath();c.rect(px,0,panelW,panelH);c.clip();
 // Stage colour grade kept subtle to preserve natural skin tones.
 c.filter='contrast(1.07) saturate(1.08)';
 try{c.drawImage(source,cropX,cropY,cropW,cropH,destX,destY,destW,destH)}catch{}
 c.filter='none';
 // Edge-only stage rim tint (never washes the face).
 c.globalCompositeOperation='screen';
 const rimL=c.createLinearGradient(px,0,px+panelW*.34,0);
 rimL.addColorStop(0,rgb(left,.30));rimL.addColorStop(1,rgb(left,0));
 c.fillStyle=rimL;c.fillRect(px,0,panelW*.34,panelH);
 const rimR=c.createLinearGradient(px+panelW,0,px+panelW*.66,0);
 rimR.addColorStop(0,rgb(right,.30));rimR.addColorStop(1,rgb(right,0));
 c.fillStyle=rimR;c.fillRect(px+panelW*.66,0,panelW*.34,panelH);
 c.globalCompositeOperation='source-over';
 // Soft feather along the IMAG window flanks into the curved LED wings.
 const fadeL=c.createLinearGradient(px,0,px+95,0);
 fadeL.addColorStop(0,'rgba(4,5,14,0.88)');fadeL.addColorStop(1,'rgba(4,5,14,0)');
 c.fillStyle=fadeL;c.fillRect(px,0,95,panelH);
 const fadeR=c.createLinearGradient(px+panelW,0,px+panelW-95,0);
 fadeR.addColorStop(0,'rgba(4,5,14,0.88)');fadeR.addColorStop(1,'rgba(4,5,14,0)');
 c.fillStyle=fadeR;c.fillRect(px+panelW-95,0,95,panelH);
 c.restore();
 // Subtle arena IMAG wing trim lines.
 c.fillStyle=rgb(left,.42);c.fillRect(px-1,0,2,panelH);
 c.fillStyle=rgb(right,.42);c.fillRect(px+panelW-1,0,2,panelH)
}
function buildWall(){
 if(backdrop?.parent===scenery)return backdrop;
 if(backdrop?.imagRaw)releaseImagRaw();
 const panel=paper(1200,500),map=texture(panel.canvas);
 reusable.push(map);
 const kit=scenery.userData.stageKit;
 if(kit)return backdrop={panel,map,parent:scenery,...StageLibrary.wall(kit,map)};
 const screen=CentreScreens.build(map),{group}=screen;
 scenery.add(group);
 const wp=stageProfile().wallPos;
 group.position.set(0,wp.y,wp.z);group.scale.setScalar(wp.s||1);
 // The wall is drawn before the stage cue is evaluated. Read its current fader at render time.
 const light=scenery.userData.screenLight;
 group.traverse(o=>{if(o.isMesh)o.onBeforeRender=()=>{
   const wc=frameLook?.wc,house=light?light.value:1;
   const hideFeed=scenery.userData.cameraEmpty&&['live','feed','imag'].includes(frameLook?.wall);
   screen.gain.value=hideFeed?0:wc==='auto'?house:wc==='media'||wc==='imag'?window.StageWallMedia.brightness:1;
   screen.trim.value=wc==='auto'?house:1;
   for(const k of ['strip','frame','shell'])screen[k].color.copy(screen.base[k]).multiplyScalar(screen.trim.value)
 }});
 const wall=backdrop={panel,map,group,parent:scenery,screen};
 const clearStill=()=>{wall.still=null};
 panel.canvas.addEventListener('contextlost',clearStill);panel.canvas.addEventListener('contextrestored',clearStill);
 return wall
}
// One programme clock and one texture for all the surfaces, including multiview.
// The LD score is sampled by song time, never by the current camera or frame count.
window.LiveVJ=(()=>{
 const modes=['eclipseVortex','shutterGrid','monolithText','radialSunburst','kaleidoPrism','starfieldWarp'];
 const legacy=['silk','tunnel','bars'];
 const allModes=[...legacy,...modes];
 const integrated=()=>track.world.scene==='tidal'||track.world.scene==='lumen';
 const width=1024,height=512;
 let canvas,map,stamp,owner,cloud;
 const frac=n=>n-Math.floor(n);
 const rand=i=>frac(sin(i*127.1+37.82)*43758.5453);
 const css=(v,a=1)=>'rgba('+v.map(x=>Math.round(clamp(x)*255)).join(',')+','+clamp(a)+')';
 function sample(t,cue,request=frameLook?.wc||opts.wall,shot=frameLook?.shot){
   const enabled=track?.world?.scene!=='studio'&&request!=='off'&&!quickTweaks.lessFx;
   if(!enabled||!cue?.ld||(!opts.fx&&request==='auto'))return {mode:'off',active:false};
   const {ld,energy,sec:section}=cue,plan=ld.plan;
   const parts=sourceShots?.parts||[],part=parts.findLast(p=>p.start<=t);
   const count=label=>parts.reduce((n,p)=>n+(p.start<=t&&p.label===label?1:0),0);
   const phrase=plan.phrases?.find(p=>p.start<=t&&t<p.end&&p.section===section);
   const songSeed=track.world.seed>>>0,slot=phrase?.index||0;
   const chorus=section==='chorus',pre=section==='pre_chorus',slow=['ballad','minimal'].includes(plan.style);
   const intro=section==='intro',bridge=section==='bridge'||section==='ochisabi';
   const beat=(t-(track.zero||0))/cue.beat,dt=Math.max(0,t-(part?.start||0));
   const u=clamp(dt/Math.max(.01,(part?.end||1)-(part?.start||0)));
   const tail=section==='outro',cutaway=['interlude','solo','rap'].includes(section);
   const turn=phrase?.chorus||0;
   // Keep the same feed across the tiny lead between an analysed interlude
   // boundary and its first quantised laser hit.
   const bladeSection=cutaway&&part&&plan.events.some(e=>e.effect==='emeraldBlades'&&
     e.start<part.end&&e.end>part.start);
   const choose=(list,offset=0)=>list[(songSeed+offset)%list.length];
   // A restrained verse, a single accelerating build and a different accent
   // every LD phrase. A one-beat freeze does not switch media twice.
   let mode;
   if(allModes.includes(request))mode=request;
   else if(ld.effect==='iceLattice')mode='monolithText';
   else if(bladeSection||tail)mode='starfieldWarp';
   else if(ld.effect==='whiteMatrix'||ld.effect==='checkerBeat')mode='shutterGrid';
   else if(ld.effect==='eclipsePillars')mode='eclipseVortex';
   else if(bridge)mode='kaleidoPrism';
   else if(intro)mode=choose(['starfieldWarp','silk']);
   else if(pre)mode=choose(['tunnel','starfieldWarp'],count('verse'));
   else if(chorus){
     const pair=slow?['eclipseVortex','kaleidoPrism']:['radialSunburst','eclipseVortex'];
     const last=slot>0&&phrase.end>=part?.end-.01;
     if(last)mode=choose(pair,turn+1);
     else if(slot%2)mode=slow?'starfieldWarp':'monolithText';
     else mode=choose(pair,turn+slot/2)
   }else if(cutaway)mode=choose(['monolithText','tunnel','shutterGrid'],count(section)-1);
   else mode=choose(['starfieldWarp','silk'],Math.max(1,count('verse')));
   // A scrolling song title behind another moving line reads as a
   // second lyric. Retain the pulse and palette without spelling it out.
   if(mode==='monolithText'&&request==='auto'&&frameLook?.active&&
      (frameLook.wall==='text'||frameLook.wings||frameLook.type!=='sub'&&opts.lyrics&&opts.lyricLayout!=='single'))
     mode='shutterGrid';
   const pro=shot&&window.ProShow?.read(session.play?.shot||shot,t);
   const speed=clamp(pro?.vjSpeed??1,.25,2),gain=clamp(pro?.vjEnergy??1,0,2);
   const basePower=clamp((chorus?.78:pre?.22+.53*u:bridge?.13:intro?.22:cutaway?.55:tail?.25*(1-u):.26)
     +.18*energy)*(opts.fx===2?1:.79)*(slow?.84:1);
   const power=clamp(basePower*gain);
   // Apply speed relative to the current section. The musical clock used to
   // select a look stays untouched, including when seeking or scrubbing a Cue.
   const visualBeat=beat+(speed-1)*dt/cue.beat;
   const clock=pre?dt*(.44+.94*u)*speed:visualBeat*(chorus?.41:cutaway?.32:bridge||tail?.095:.155);
   const palette=cue.showPalette||ld.palette;
   const {left:primary,right:secondary,back}=ld;
   const accent=clamp(cue.hit)*(.27+.73*power)*Math.min(1,gain);
   return {mode,active:true,primary,secondary,back,section,beat:visualBeat,power,clock,accent,palette,gain,speed};
 }
 function current(t,cue=singerLighting.cue,look=frameLook){
   if(!look||track.world.scene==='studio'||look.wc==='off')return 'off';
   const {wall}=look;
   const explicitLive=look.wc==='live'||look.wc==='feed';
   if(wall==='text'||wall==='imag'||wall==='media'||(wall==='live'||wall==='feed')&&(explicitLive||!look.hasKey&&!look.emptyStage))return wall;
   if(wall==='off'&&!integrated())return 'off';
   if(track.world.scene==='tidal'&&cue?.ld?.effect==='magentaOutro'&&look.wc==='auto')return 'off';
   return sample(t,cue,look.wc,look.shot).mode
 }
 function bloom(c,x,y,r,col,a){
   const g=c.createRadialGradient(x,y,0,x,y,r);
   g.addColorStop(0,css(col,a));g.addColorStop(.48,css(col,a*.36));g.addColorStop(1,css(col,0));
   c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
 }
 function ring(c,r,col,a,w){
   c.lineWidth=w;c.strokeStyle=css(col,a);c.beginPath();c.arc(0,0,r,0,tau);c.stroke()
 }
 // Draw the filament field only when the gel changes. The rotating layers
 // then cost two texture copies instead of re-generating noise per pixel.
 function filaments(s){
   if(cloud?.palette===s.palette)return cloud;
   const layers=[s.primary,s.secondary].map((rgb,layer)=>{
     const g=paper(768,768);g.translate(384,384);
     g.globalCompositeOperation='lighter';
     for(let i=0;i<240;i++){
       const j=i+layer*360,k=rand(j),dust=rand(j+19),p=tau*(i%4)/4+1.26*rand(j+7);
       const r=36+136*k*k;
       g.beginPath();
       for(let q=0;q<=28;q++){
         const a=p+q*.088;
         const d=r+q*6.2+13*sin(p*3+q*.39)+5*sin(q*.87+j)+24*sin(4*k+q*.14);
         g.lineTo(d*cos(a),d*sin(a))
       }
       g.lineWidth=i%6===0?12+27*dust:.34+2*dust*dust;
       g.strokeStyle=css(rgb,i%6===0?.024:.06+.32*k*dust);
       g.stroke()
     }
     return g.canvas
   });
   return cloud={palette:s.palette,layers}
 }
 function vortex(c,s){
   const {primary:a,secondary:b,clock:f,power:p,accent:k,beat}=s;
   const {layers}=filaments(s);
   for(let i=0;i<2;i++){
     c.save();c.rotate(f*(i?.51:.32)+.24*sin(f*.56+i));
     const scale=1+.09*sin(f*.89+2*i)+k*.08;
     c.scale(scale,scale);c.globalAlpha=i?.84:.96;
     c.drawImage(layers[i],-384,-384);c.restore()
   }
   bloom(c,0,0,195,b,.32);bloom(c,0,0,94,a,.66);
   for(let i=0;i<2;i++){
     const q=frac(beat/2+i*.5),r=52+q*(176+92*p);
     ring(c,r,i?a:b,(1-q)*(.56+.31*p),1.5+2*(1-q));
     ring(c,r+4,i?a:b,(1-q)*.11,8)
   }
   c.save();c.globalCompositeOperation='source-over';
   c.fillStyle='#010204';c.beginPath();c.arc(0,0,40+k*8,0,tau);c.fill();c.restore();
   ring(c,41+k*8,[1,1,1],.83,2.4)
 }
 function shutters(c,s){
   const {primary:a,secondary:b,beat,clock:f,accent:k}=s;
   const n=s.section==='chorus'?24:16,step=width/n;
   for(let j=0;j<n;j++){
     const x=-512+j*step,dist=abs((j+.5)/n-.5)*2;
     const u=frac(beat*.5-.46*dist);
     const open=.08+.85*pow(sin(u*PI),.75);
     const color=(j%4<2)?a:b;
     c.fillStyle=css(color,.085+.19*open);c.fillRect(x,-256,step*open,512);
     for(let r=-6;r<6;r++){
       const y=r*43,h=42*open*(.28+.72*pow(.5+.5*cos(2.5*f+dist*5+(r+.5)*.88),2));
       const bright=rand(j+34*r+1000);
       c.fillStyle=css(color,.09+.61*open*bright);
       c.fillRect(x,y,step-2,h);c.fillStyle=css([1,1,1],.12+bright**3*(.36+.27*k));
       c.fillRect(x,y,step-2,1+k*1.5)
     }
   }
 }
 function monolith(c,s){
   const {primary:a,secondary:b,clock:f,accent:k}=s;
   const title=String(track.meta?.title||track.phrases?.[0]?.text||'').trim();
   if(!title||window.StageHost?.lyricsHidden)return;
   c.textAlign='center';c.textBaseline='middle';c.font='900 154px "Yu Gothic","Microsoft JhengHei",sans-serif';
   const w=clamp(c.measureText(title).width,154,427),step=w+46;
   for(let row=-2;row<=2;row++){
     const mid=row===0;
     const x=mid?42*sin(.78*f):step*(frac(f*.133*(row<0?-1:1))-.5);
     const offset=row*148+8*cos(f*.8);
     c.lineWidth=mid?1.6:2.7;
     c.strokeStyle=css(mid?[1,1,1]:a,mid?.56:.53);
     c.fillStyle=css(mid?a:b,mid?.39+.22*k:.067);
     for(let j=-4;j<=4;j++){
       const px=x+j*step;
       if(abs(px)-w/2>512)continue;
       c.fillText(title,px,offset,w);c.strokeText(title,px,offset,w)
     }
   }
 }
 function rays(c,s){
   const {primary:a,secondary:b,clock:f,power:p,accent:k}=s;
   c.rotate(.16*f+.036*k);
   const count=112;
   const spectrum=[a,b,[1,1,1]].map(col=>{
     const g=c.createLinearGradient(0,0,537,0);
     g.addColorStop(0,css(col,0));g.addColorStop(.29,css(col,.91));g.addColorStop(.66,css(col,.36));g.addColorStop(1,css(col,0));return g
   });
   for(let j=0;j<count;j++){
     c.rotate(tau/count);
     const r=rand(j+1),v=rand(j+12),h=24+(.5+.5*sin(f*1.4+j))*(1-p*.62)*119;
     const d=124+r*352+k*118,w=(j%4===0?17:5)*(.46+v);
     c.fillStyle=spectrum[j%13===0?2:j%4<2?0:1];
     c.globalAlpha=.21+.66*v+.1*k;
     c.beginPath();c.moveTo(h,0);c.lineTo(d,-w);c.lineTo(d*.91,w*.33);c.closePath();c.fill()
   }
   c.globalAlpha=1;bloom(c,0,0,182+72*k,a,.38)
 }
 function prism(c,s){
   const {primary:a,secondary:b,clock:f,power:p,accent:k}=s;
   const angle=PI/6;
   c.rotate(.18*f);
   for(let j=0;j<12;j++){
     c.rotate(angle);
     c.save();if(j%2)c.scale(1,-1);
     for(let i=0;i<6;i++){
       const h=19+77*i+27*sin(f*1.2+i*.93)+k*16;
       const w=h*.265,d=75+29*cos(f+i);
       const col=i%2?b:a,g=c.createLinearGradient(h-14,-w,h+d,w);
       g.addColorStop(0,css(col,.54));g.addColorStop(.52,css(col,.034));
       g.addColorStop(.61,css(col,.32+.27*p));g.addColorStop(1,css([1,1,1],.53));
       c.fillStyle=g;c.lineWidth=1.16;c.strokeStyle=css(i%2?a:b,.58);
       c.beginPath();c.moveTo(h-d*.36,0);c.lineTo(h,w);c.lineTo(h+d,w*.34);
       c.lineTo(h+d*.31,-w);c.closePath();c.fill();c.stroke()
     }
     c.restore()
   }
 }
 function stars(c,s){
   const {primary:a,secondary:b,clock:f,power:p,accent:k}=s;
   const colors=[a,b,[1,1,1]].map(col=>css(col));
   c.rotate(.059*f);
   for(let i=0;i<382;i++){
     const q=frac(rand(i)+f*.228),theta=rand(i+429)*tau;
     const d=13+576*q**2,tail=d*(.024+p*p*.31+k*.076);
     const x=cos(theta),y=sin(theta),v=rand(i+785);
     c.lineWidth=.6+2.4*q*v;c.strokeStyle=colors[i%8===0?2:i%2];
     c.globalAlpha=(.19+.81*v)*smooth(.03,.42,q)*smooth(1,.85,q)*clamp(1.2+2*p-i/137);
     c.beginPath();c.moveTo(x*d,y*d);c.lineTo(x*(d-tail),y*(d-tail));c.stroke()
   }
   c.globalAlpha=1;bloom(c,0,0,148,b,.27+.32*k)
 }
 // The three waves share their phase across all 44 ribbons. Expand the
 // angle sums once per column so the inner loop only combines samples.
 const silkWave=new Float64Array(131*5);
 // Bound the cost of long strokes on the measured ANGLE paths.
 // Keep the direct path for unknown renderers and non-D3D11 contexts.
 const silkBasis=new WeakMap(),directSilk={};
 function silkPath(ctx){
   if(!ctx)return directSilk;
   if(silkBasis.has(ctx))return silkBasis.get(ctx);
   let path=directSilk;
   try{
     const ext=ctx.getExtension('WEBGL_debug_renderer_info');
     const gpu=ext&&ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL);
     if(/\b(?:Direct3D11|D3D11)\b/i.test(gpu)){
       if(/\bIntel\b.*\bU?HD Graphics\b/i.test(gpu))path={diagonal:true};
       else if(/\bNVIDIA\b.*\bRTX\b/i.test(gpu)){
         const ink=paper(width,height),image=ink?.createImageData(width,height);
         if(image)path={layer:{ink,image,pixels:new Uint32Array(image.data.buffer),y:new Float64Array(131)}}
       }
     }
   }catch{}
   silkBasis.set(ctx,path);
   return path
 }
 const silkWidth=i=>i%11===0?1.9:1.05;
 // Area of a unit pixel above a straight edge. Integrate the clamped
 // height across one column, including both triangular end cases. Flat
 // edges always return before division by the vertical span.
 function silkArea(mid,span){
   const lo=mid-span*.5,hi=mid+span*.5;
   if(lo>=1)return 1;
   if(hi<=0)return 0;
   if(lo>=0&&hi<=1)return mid;
   if(lo<0)return hi<=1?hi*hi/(2*span):(hi-.5)/span;
   const rest=1-lo;
   return 1-rest*rest/(2*span)
 }
 // Every segment spans exactly eight columns. Accumulate coverage into
 // one reusable additive layer instead of caching hundreds of changing
 // path masks in the driver. Uint8ClampedArray saturates overlapping RGB.
 function silkStroke({image,y},radius,r,g,b){
   const data=image.data;
   for(let x=0,j=1;x<width;x+=8,j++){
     const slope=(y[j+1]-y[j])*.125,span=Math.abs(slope);
     const half=radius*Math.sqrt(1+slope*slope);
     let center=y[j]+height*.5+slope*.5;
     for(let col=x;col<x+8;col++,center+=slope){
       const top=center-half,bottom=center+half;
       const first=Math.max(0,Math.floor(top-span*.5)),end=Math.min(height,Math.ceil(bottom+span*.5));
       for(let row=first;row<end;row++){
         const k=(row*width+col)*4;
         const a=silkArea(bottom-row,span)-silkArea(top-row,span);
         data[k]+=a*r;data[k+1]+=a*g;data[k+2]+=a*b
       }
     }
   }
 }
 function silk(c,a,b,f,p){
   for(let x=-520,j=0;x<=520;x+=8){
     const r=.006*x-f*.81,s=.0094*x+f*.42;
     silkWave[j++]=104*sin(r);silkWave[j++]=104*cos(r);
     silkWave[j++]=(45+p*45)*cos(s);silkWave[j++]=(45+p*45)*sin(s);
     silkWave[j++]=154*cos(.008*x+f*.76)
   }
   // Undo the optional transform at each point and compensate its scale.
   // The caller saves/restores the context around every effect.
   const {diagonal,layer:cached}=silkPath(typeof gl==='undefined'?null:gl);
   const layer=cached?.ink.isContextLost?.()?null:cached;
   if(layer)layer.pixels.fill(0xff000000); // opaque black on D3D11
   if(diagonal)c.transform(1,1,-1,1,0,0);
   for(let i=0;i<44;i++){
     const u=i/43,r=cos(1.5*u),s=sin(1.5*u),v=cos(2*u),w=sin(2*u);
     const color=blend(a,b,u),alpha=i%11===0?.75:.29;
     if(!layer){
       c.beginPath();c.lineWidth=silkWidth(i)*(diagonal?Math.SQRT1_2:1);
       c.strokeStyle=css(color,alpha)
     }
     for(let x=-520,j=0,k=0;x<=520;x+=8,j+=5){
       const y=silkWave[j]*r+silkWave[j+1]*s+silkWave[j+2]*v+silkWave[j+3]*w+silkWave[j+4]*(u-.5);
       if(layer)layer.y[k++]=y;
       else if(diagonal)c.lineTo((x+y)*.5,(y-x)*.5);
       else c.lineTo(x,y)
     }
     if(layer){
       const rgb=color.map(channel=>Math.round(clamp(channel)*255)*alpha);
       silkStroke(layer,silkWidth(i)*.5,rgb[0],rgb[1],rgb[2])
     }else c.stroke()
   }
   if(layer){
     layer.ink.putImageData(layer.image,0,0);
     c.drawImage(layer.ink.canvas,-width*.5,-height*.5)
   }
 }
 function classic(c,s,t){
   const {mode,primary:a,secondary:b,clock:f,power:p,accent:k}=s;
   if(mode==='tunnel'){
     c.translate(sin(f*.44)*85,cos(f*.39)*40);
     for(let i=0;i<27;i++){
       const u=frac(i/27+f*.104),r=24+u*u*656;
       c.save();c.rotate(.62*cos(f*.38+2.1*u));
       c.lineWidth=1.2+3*u;c.strokeStyle=css(i%3?a:b,(.15+.78*u)*smooth(1,.9,u));
       c.beginPath();for(let j=0;j<=8;j++)c.lineTo(cos(j*PI/4)*r,sin(j*PI/4)*r*.77);
       c.stroke();c.restore()
     }
   }else if(mode==='bars'){
     const {energy,energyRate}=track.audio;
     for(let j=-50;j<50;j++){
       const v=energy[Math.floor(Math.max(0,t-abs(j+.5)*.026)*energyRate)]/255||0;
       const h=12+(189*v+71*k)*(.77+.23*sin(j*.21+f)),color=j<0?a:b;
       const g=c.createLinearGradient(0,69-h,0,102);
       g.addColorStop(0,css(color,.86));g.addColorStop(1,css(color,.08));
       c.fillStyle=g;c.fillRect(j*10.24,69-h,7,h);
       c.fillStyle=css(color,.83);c.fillRect(j*10.24,61-h,7,2);
       c.fillStyle=css(color,.11);c.fillRect(j*10.24,77,7,h*.47)
     }
   }else silk(c,a,b,f,p)
 }
 const draw={eclipseVortex:vortex,shutterGrid:shutters,monolithText:monolith,
   radialSunburst:rays,kaleidoPrism:prism,starfieldWarp:stars};
 function ensureFeed(){
   if(owner!==scenery){
     owner=scenery;canvas=paper(width,height);map=texture(canvas.canvas);
     map.generateMipmaps=false;map.minFilter=T.LinearFilter;map.anisotropy=1;reusable.push(map);stamp=null
   }
 }
 // Prime the first canvas upload during loading, once per measured context.
 // Do not sample a cue, advance the clock or mark a live frame as cached.
 function prepareSilk(){
   if(owner===scenery||!(opts.wall==='silk'||opts.wall==='auto'&&opts.fx&&integrated()))return;
   const path=silkPath(gl);
   if(!path.layer||path.primed||path.layer.ink.isContextLost?.())return;
   ensureFeed();
   canvas.save();canvas.translate(width*.5,height*.5);canvas.globalCompositeOperation='lighter';
   silk(canvas,inkA,inkB,0,0);
   canvas.restore();renderer.initTexture(map);
   path.primed=true
 }
 function feed(t,cue,request){
   const s=sample(t,cue,request);
   if(!s.active)return null;
   ensureFeed();
   // At exactly zero gain the final opaque black fill covers this feed.
   // Retain the first draw on a mode/palette change (including the filament cache).
   const key=s.gain===0?'black/'+s.mode+'/'+s.palette:
     [t,window.StageHost?.lyricsHidden===true,s.mode,s.palette,s.section,s.power,s.gain,s.clock,s.accent].join('/');
   if(stamp===key)return map;
   stamp=key;
   const c=canvas,{mode,primary:a,secondary:b,back,clock:f,power:p,accent:k}=s;
   c.fillStyle='#000';c.fillRect(0,0,width,height);
   c.save();c.translate(512,256);c.globalCompositeOperation='lighter';
   bloom(c,0,0,610,back,.48);
   bloom(c,316*cos(f*.41),122*sin(f*.6),324,a,.11+.16*p);
   bloom(c,-356*cos(f*.41),-112*sin(f*.6),368,b,.10+.10*p);
   c.save();(draw[mode]||classic)(c,s,t);c.restore();
   if(mode!=='shutterGrid'&&mode!=='starfieldWarp'){
     c.fillStyle='#fff';
     for(let i=0;i<114;i++){
       const x=rand(i+34)*1024-512,y=512*frac(rand(i)-f*(.011+.008*rand(i+740)))-256;
       const r=.6+1.3*rand(i+200);
       c.globalAlpha=.26+.24*sin(f*1.13+i);c.fillRect(x,y,r,r)
     }
   }
   c.restore();
   const veil=.60-.42*p-.08*k;
   c.fillStyle=css([0,0,0],s.gain<1?1-(1-veil)*s.gain:veil-.11*(s.gain-1));c.fillRect(0,0,width,height);
   map.needsUpdate=true;
   return map
 }
 return {feed,sample,current,modes,allModes,integrated,prepareSilk}
})();
const wallFill=paper(W,H);
// The curved LED wall is fixed in stage coordinates. Content is anchored to physical
// screen zones — never shifted or re-centered to chase the active PGM camera.
function updateWall(t,poses){
 const look=frameLook,mode=look.wall;
 // The native screens take all nine explicit VJ feeds. An automatic "silk"
 // can also be the generic cabinet chosen by the song's original layout.
 const native=LiveVJ.integrated()&&LiveVJ.allModes.includes(look.wc);
 if(backdrop?.imagRaw&&(mode!=='imag'||track.world.scene==='studio'||native))releaseImagRaw();
 // A set piece hanging where the cabinet mounts flies out for the whole show.
 if(scenery.userData.centrepiece)scenery.userData.centrepiece.value=mode==='off'?0:1;
 if(mode==='off'||track.world.scene==='studio'||native||scenery.userData.stageKit&&!showHasWall){
   HazeWall.set(null,false);
   if(backdrop){backdrop.group.visible=false;backdrop.still=null}return
 }
 const wall=buildWall(),{group,panel:c,map,screen}=wall;group.visible=true;HazeWall.set(stageProfile().wallPos,true,mode==='text'&&look.active);
 const clockPose=camera(t);
 const cue=LiveLighting.score(t,clockPose,look);
 const feed=mode==='media'?null:LiveVJ.feed(t,cue);
 // Graphics leave the unlit mesh open. A camera or a file is a solid picture.
 screen.clock.value=t;screen.mesh.value=mode==='media'||mode==='imag'||mode==='live'||mode==='feed'?0:mode==='text'?.55:1;
 // Only a loaded local image has immutable pixels. The cabinet's lights and
 // clock above still update every frame, but don't re-upload the same 1200x500
 // image and LED grid for each camera or song frame.
 const media=mode==='media'?window.DeskMedia?.get(5):null,fit=mode==='media'?window.StageWallMedia.fit:null;
 const url=typeof HTMLImageElement!=='undefined'&&media instanceof HTMLImageElement&&isMediaReady(media)?media.currentSrc:'';
 const still=typeof url==='string'&&url.startsWith('blob:')&&!c.isContextLost?.();
 const prev=wall.still;
 if(still&&prev?.media===media&&prev.url===url&&prev.fit===fit&&prev.w===media.naturalWidth&&prev.h===media.naturalHeight&&
    prev.canvasW===c.canvas.width&&prev.canvasH===c.canvas.height)return;
 wall.still=null;
 c.fillStyle='#000';c.fillRect(0,0,1200,500);
 if(mode==='media'){
   drawExternalMedia(c,media,fit,cue)
 }else if(mode==='imag'){
   drawImagFeed(c,cue,feed)
 }else{
   if(feed){
     c.save();c.globalAlpha=['live','feed','text'].includes(mode)?.41:.83;
     c.drawImage(feed.image,0,0,1200,500);c.restore()
   }
   const explicitWall=look.wc==='live'||look.wc==='feed';
   const suppressLive=!explicitWall&&(look.hasKey||look.emptyStage);
   if(!suppressLive&&(mode==='live'||mode==='feed'&&poses[opts.wallSrc])){
      const p=mode==='feed'?poses[opts.wallSrc]:poseFor(shotTemplate(2,'facesStill'),t,clockPose);
      feedCamera(t,p,wallFill,true);
      const subject=(1+p.x)*.5;
      c.save();
      if(mode==='feed'){
         const scale=500*ratio;
         c.drawImage(wallFill.canvas,(1200-scale)/2,0,scale,500)
      }else{
         // Fixed physical centre IMAG framing inside the 1200x500 LED cabinet.
         const scale=820;
         const y=215-(.5-(1.74-p.y)/p.h)*scale/ratio;
         c.drawImage(wallFill.canvas,600-subject*scale,y,scale,scale/ratio)
      }
      c.restore()
   }else if(mode==='text'&&look.active&&look.art){
      c.fillStyle='#05051d75';c.fillRect(0,0,1200,500);
      if(look.type!=='sub'&&look.line){
         drawWallType(c,look)
      }else{
         c.drawImage(look.art,237,4,726,408)
      }
   }
 }
 c.drawImage(buildLedOverlay(),0,0);
 map.needsUpdate=true;
 if(still&&!c.isContextLost?.())wall.still={media,url,fit,w:media.naturalWidth,h:media.naturalHeight,canvasW:c.canvas.width,canvasH:c.canvas.height}
}
function stageTypography(a,t){
 const look=frameLook;
 lettering.round.visible=lettering.tail.visible=headline.mark.visible=false;
 if(!look?.talk)lettering.project?.(a,t,look);
 if(!look?.spatial||!look.active||!look.line)return;
 if(spatialLetters.has(look.type))return;
 const front=look.type==='orbit';
 const {round,rowCanvas:r,map}=lettering,{wordCanvas:c,mark,type}=headline;
 const style=LiveLyrics.state;
 if(front){
    if(lettering.prev!==look.line.text||lettering.lyricVersion!==LiveLyrics.revision){
       lettering.lyricVersion=LiveLyrics.revision;
       r.clearRect(0,0,2048,192);r.font=LiveLyrics.font(600,103);r.fillStyle=style.text||'#fffbea';r.textAlign='center';
       r.letterSpacing=style.spacing*1.03+'px';
       const str=look.line.text+'　·　';r.fillText(str.repeat(Math.max(1,Math.floor(20/str.length))),1024,134,1990);
       lettering.prev=look.line.text;map.needsUpdate=true
    }
    round.visible=true;round.position.y=.94+.09*sin(t*.69)+style.pvHeight*.012;
    round.scale.y=style.pvSize/100;
    round.rotation.set(.1,a.yaw+.56-1.19*look.u,.09,'YXZ');round.material.opacity=.82*look.alpha;
 }else{
    const safe=resolveSafeBillboard('mark',a,look);
    if(!safe)return;
    const word=look.focus;
    if(headline.last!==word||headline.lyricVersion!==LiveLyrics.revision){
       headline.lyricVersion=LiveLyrics.revision;
       c.clearRect(0,0,2048,512);c.font=LiveLyrics.font(750,438);c.letterSpacing=style.spacing*4.38+'px';
       c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.fillText(word,1024,273,1950);
       type.needsUpdate=true;headline.last=word
    }
    mark.visible=true;
    const pos=V(safe.x,safe.baseY,-safe.depth).applyQuaternion(lens.quaternion);
    pos.y+=a.y;
    mark.position.copy(pos);
    mark.quaternion.copy(lens.quaternion);
    mark.scale.setScalar(safe.size*(.76+.065*look.u));mark.scale.x*=3.6;
    mark.children.forEach((m,i)=>{m.material.opacity=(i===0?.54:.12)*look.alpha;m.material.color.set(i===0?(style.accent||0xffedcc):0x352449)})
 }
}
const gels={warm:'#ff893c',blue:'#409aff',violet:'#be66ff',show:'#8664ff'};
function wash(c,a,t){
 const light=frameLook?.light;
 if(!gels[light])return;
 // Gentle coherent ambient atmosphere only — directional beams come from real 3D fixtures.
 const fast=light==='show',boost=(fast?.085+a.energy*.045+a.pulse*.03:.075)*(.88+.12*sin(t*.45));
 c.save();c.globalCompositeOperation='screen';
 for(const s of [-1,1]){
    const x=W*(.5+s*.42),y=H*-.08;
    c.globalAlpha=boost;
    const glow=c.createRadialGradient(x,y,0,x,y,.68*H);
    const color=fast&&s===1?'#22ddff':gels[light];
    glow.addColorStop(0,color);glow.addColorStop(.55,color+'38');glow.addColorStop(1,color+'00');
    c.fillStyle=glow;c.fillRect(0,0,W,H)
 }
 c.restore()
}
// Fixed physical screen typography centred on the 1200x500 LED panel.
function drawWallType(c,look){
 const {line,focus,time}=look;
 const feature=look.route==='centre',u=look.screenU??look.u;
 const style=LiveLyrics.state;
 const ink=style.accent||(look.light==='warm'?'#ffcc94':'#b2e5ff');
 c.save();c.translate(600,235);
 c.textAlign='center';c.textBaseline='middle';
 const entry=smooth(-.12,.15,time-line.time/1000);
 c.globalAlpha=(feature?1:.82)*entry;
 if(feature){
   // The cabinet stays fixed. A single oblique title lands between two
   // moving rails; keep the vertical margins inside the LED aperture.
   c.transform(1,-.083,-.11,1,0,28*(1-entry));
   c.fillStyle=ink+'99';
   for(const d of [-1,1]){
     c.fillRect(-460,d*126,920,2);
     c.fillRect(d*(410-u*734)-32,d*126-5,64,10)
   }
 }
 c.font=LiveLyrics.font(800,268);
 c.lineWidth=1.9;c.strokeStyle=ink+'79';c.strokeText(focus,24-48*u,-6,797);
 const text=line.text;
 const px=clamp(878/Math.max(3,[...text].length),43,feature?184:96);
 c.font=LiveLyrics.font(feature?900:680,px);c.letterSpacing=style.spacing*px/100+'px';
 const width=Math.min(886,c.measureText(text).width);
 c.shadowBlur=15;c.shadowColor='#100e30';
 c.fillStyle=style.text||'#edecff';c.fillText(text,0,7,886);
 c.save();c.beginPath();c.rect(-width/2-3,-118,(width+6)*u,256);c.clip();
 c.fillStyle=style.progress||'#ffde9f';if(style.follow!=='off')c.fillText(text,0,7,886);c.restore();
 if(feature){c.restore();return}
 c.shadowBlur=0;
 c.strokeStyle=ink+'7f';c.beginPath();c.moveTo(-421,102);c.lineTo(421,102);c.stroke();
 c.translate(-421+842*u,102);c.rotate(Math.PI/4);c.fillStyle='#fff4d5';c.fillRect(-7,-7,14,14);
 c.restore()
}
