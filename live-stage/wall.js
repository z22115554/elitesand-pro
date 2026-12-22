'use strict';
// The centre IMAG wall is a curved LED cabinet fixed to the stage. Only its texture
// updates. All cameras see the same feed, including the preview and multiview.
let backdrop=null,frameLook=null;
function buildWall(){
 if(backdrop?.parent===scenery)return backdrop;
 const panel=paper(1200,500),map=texture(panel.canvas),group=new T.Group();
 reusable.push(map);scenery.add(group);
 const arc=(w,h,z,options)=>{
   const geo=new T.PlaneGeometry(w,h,52,1),v=geo.attributes.position;
   for(let i=0;i<v.count;i++)v.setZ(i,z+.041*v.getX(i)**2);
   geo.computeVertexNormals();
   const m=new T.Mesh(geo,new T.MeshBasicMaterial({fog:false,...options}));
   group.add(m);return m
 };
 const width=10.4,height=4.33;
 arc(width+.16,height+.16,-.052,{color:0x100f1c});
 arc(width,height,0,{map});
 for(const side of [-1,1]){
   arc(width+.07,.019,.008,{color:0x9eabec}).position.y=side*(height*.5+.024);
   const mast=new T.Mesh(new T.BoxGeometry(.08,.88,.12),new T.MeshBasicMaterial({color:0x242336}));
   mast.position.set(4.64*side,-height*.5-.4,.86);group.add(mast)
 }
 const wp=stageProfile().wallPos;
 group.position.set(0,wp.y,wp.z);
 // The wall is drawn before the stage cue is evaluated. Read its current fader at render time.
 const light=scenery.userData.screenLight;
 if(light)for(const screen of group.children){
   const base=screen.material.color.clone();
   screen.onBeforeRender=()=>{
     screen.material.color.copy(base).multiplyScalar(frameLook?.wc==='auto'?light.value:1)
   }
 }
 backdrop={panel,map,group,parent:scenery};return backdrop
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
   if(wall==='text'||(wall==='live'||wall==='feed')&&!look.hasKey&&!look.emptyStage)return wall;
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
   if(!title)return;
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
   }else{
     for(let i=0;i<44;i++){
       const u=i/43;c.beginPath();c.lineWidth=i%11===0?1.9:1.05;
       c.strokeStyle=css(blend(a,b,u),i%11===0?.75:.29);
       for(let x=-520;x<=520;x+=8)c.lineTo(x,104*sin(.006*x-f*.81+1.5*u)+
         (45+p*45)*cos(.0094*x+f*.42-2*u)+(u-.5)*154*cos(.008*x+f*.76));
       c.stroke()
     }
   }
 }
 const draw={eclipseVortex:vortex,shutterGrid:shutters,monolithText:monolith,
   radialSunburst:rays,kaleidoPrism:prism,starfieldWarp:stars};
 function feed(t,cue,request){
   const s=sample(t,cue,request);
   if(!s.active)return null;
   if(owner!==scenery){
     owner=scenery;canvas=paper(width,height);map=texture(canvas.canvas);
     map.generateMipmaps=false;map.minFilter=T.LinearFilter;map.anisotropy=1;reusable.push(map);stamp=null
   }
   const key=[t,s.mode,s.palette,s.section,s.power,s.gain,s.clock,s.accent].join('/');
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
 return {feed,sample,current,modes,allModes,integrated}
})();
const wallFill=paper(W,H);
// The curved LED wall is fixed in stage coordinates. Content is anchored to physical
// screen zones — never shifted or re-centered to chase the active PGM camera.
function updateWall(t,poses){
 const look=frameLook,mode=look.wall;
 // The native screens take all nine explicit VJ feeds. An automatic "silk"
 // can also be the generic cabinet chosen by the song's original layout.
 const native=LiveVJ.integrated()&&LiveVJ.allModes.includes(look.wc);
 if(mode==='off'||track.world.scene==='studio'||native){
   if(backdrop)backdrop.group.visible=false;return
 }
 const {group,panel:c,map}=buildWall();group.visible=true;
 const clockPose=camera(t);
 const cue=LiveLighting.score(t,clockPose,look),feed=LiveVJ.feed(t,cue);
 c.fillStyle='#000';c.fillRect(0,0,1200,500);
 if(feed){
   c.save();c.globalAlpha=['live','feed','text'].includes(mode)?.41:.83;
   c.drawImage(feed.image,0,0,1200,500);c.restore()
 }
 const suppressLive=look.hasKey||look.emptyStage;
 if((mode==='live'||mode==='feed')&&!suppressLive){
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
 c.fillStyle='#00011938';for(let y=0;y<500;y+=4)c.fillRect(0,y,1200,.85);
 for(let x=100;x<1200;x+=100)c.fillRect(x,0,1,500);
 map.needsUpdate=true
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
 const {line,focus,u,time}=look;
 const style=LiveLyrics.state;
 const ink=style.accent||(look.light==='warm'?'#ffcc94':'#b2e5ff');
 c.save();c.translate(600,235);
 c.textAlign='center';c.textBaseline='middle';
 c.globalAlpha=.82*smooth(-.12,.15,time-line.time/1000);
 c.font=LiveLyrics.font(800,268);
 c.lineWidth=1.9;c.strokeStyle=ink+'79';c.strokeText(focus,24-48*u,-6,797);
 const text=line.text;
 const px=clamp(878/Math.max(3,[...text].length),43,96);
 c.font=LiveLyrics.font(680,px);c.letterSpacing=style.spacing*px/100+'px';
 const width=Math.min(886,c.measureText(text).width);
 c.shadowBlur=15;c.shadowColor='#100e30';
 c.fillStyle=style.text||'#edecff';c.fillText(text,0,7,886);
 c.save();c.beginPath();c.rect(-width/2-3,-92,(width+6)*u,208);c.clip();
 c.fillStyle=style.progress||'#ffde9f';if(style.follow!=='off')c.fillText(text,0,7,886);c.restore();
 c.shadowBlur=0;
 c.strokeStyle=ink+'7f';c.beginPath();c.moveTo(-421,102);c.lineTo(421,102);c.stroke();
 c.translate(-421+842*u,102);c.rotate(Math.PI/4);c.fillStyle='#fff4d5';c.fillRect(-7,-7,14,14);
 c.restore()
}
