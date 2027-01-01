'use strict';
// A mirrored pair of portrait LED cabinets. Every venue owns its two safe
// hanging points in space.js: `narrow` for an open stage, `wide` clears the
// centre LED wall. The cabinets never travel, so nothing can sweep through a
// pillar or an instrument. Turning them on only opens the picture on the face.
const SideScreens=(()=>{
 const W0=1.9,H0=2.7,CW=512,CH=720,halves=[-1,1],ORDER=4.5;
 // body, metal, resting colour of the light seam, ornate mouldings
 const finishes={
   tech:[0x0c0e16,0x6d7a92,0x8fb8ff,false],
   ice:[0x0b1320,0x86a4c4,0x9fe2ff,false],
   gold:[0x1a0d0b,0xd9a552,0xffcf86,true],
   lacquer:[0x2a0d0c,0xc9963f,0xffb868,true],
   rust:[0x15100e,0x8d6146,0xff9a52,false],
   wood:[0x2b1710,0xc79a5c,0xffd79a,false],
   pop:[0x17403a,0xe9b04c,0xffdc92,false]
 };
 let rig=null;
 function outline(w,h,r){
   const s=new T.Shape(),x=w/2,y=h/2;
   s.moveTo(-x+r,-y);s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);
   s.lineTo(-x+r,y);s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);
   return s
 }
 function band(w,h,t,r,depth){
   const s=outline(w,h,r);s.holes.push(new T.Path(outline(w-2*t,h-2*t,Math.max(.01,r-t)).getPoints(6).reverse()));
   return new T.ExtrudeGeometry(s,{depth,bevelEnabled:true,bevelThickness:.012,bevelSize:.01,bevelSegments:2,curveSegments:6})
 }
 const faceVertex=`varying float wing,shade;varying vec2 u;varying vec3 n,v;uniform float reserve;
 void main(){
   wing=step(0.,modelMatrix[3].x);
   // One shared feed, but the panel behind a foreground lyric yields to it.
   // Use the projected cabinet centre so a moving camera can trade sides.
   vec4 centre=projectionMatrix*modelViewMatrix[3];
   shade=1.-.78*abs(reserve)*smoothstep(.06,.48,sign(reserve)*centre.x/max(.01,centre.w));
   u=uv;vec4 p=modelViewMatrix*vec4(position,1.);
   n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;
 }`;
 const faceFragment=`varying float wing,shade;uniform bool paired,emptyLens;varying vec2 u;varying vec3 n,v;uniform sampler2D map;uniform float open,gain;uniform vec3 seam;
 void main(){
   float y=abs(u.y-.5)*2.,edge=open*1.04;
   vec3 c=shade*texture2D(map,paired?vec2((u.x+wing)*.5,u.y):u).rgb;
   if(emptyLens&&!paired)c=seam*(.12+.55*pow(1.-y,2.)+.14*cos(21.*u.y+6.*u.x));
   // Pixel pitch dissolves to its mean before it can alias in a wide shot.
   vec2 q=u*vec2(128.,180.),w=fwidth(q);
   float fine=1.-smoothstep(.10,.30,max(w.x,w.y));
   vec2 g=abs(fract(q)-.5);
   c*=mix(.98,1.06*(1.-smoothstep(.28,.5,max(g.x,g.y))*.30),fine);
   vec2 cab=abs(fract(u*vec2(3.,4.)+.5)-.5)/vec2(3.,4.);
   c*=1.-.24*(1.-smoothstep(.0008,.0026,min(cab.x,cab.y*1.42)));
   vec2 k=(u-.5)*2.;c*=1.-.30*dot(k*k*k,k*k*k);
   float rim=pow(1.-abs(dot(normalize(n),normalize(v))),3.);
   c+=seam*rim*.10;
   float lit=1.-smoothstep(edge-.012,edge+.004,y);
   float front=open<.999?exp(-abs(y-edge)*46.)*smoothstep(0.,.06,open):0.;
   gl_FragColor=vec4((c*lit+(seam*.8+.35)*front)*gain+vec3(.006,.007,.012),1.);
 }`;
 const haloFragment=`varying vec2 u;uniform vec3 seam;uniform float power;
 void main(){vec2 p=abs(u-.5)*2.;vec2 d=max(p-vec2(.56,.68),0.)/vec2(.44,.32);
   float a=pow(max(0.,1.-length(d)),2.6);gl_FragColor=vec4(seam*a*power,1.);}`;
 function build(){
   if(rig?.parent===scenery)return rig;
   const site=stageProfile().sides;
   const [body,metal,tone,ornate]=finishes[site.finish]||finishes.tech;
   const group=new T.Group(),c=paper(CW,CH),map=texture(c.canvas);
   map.generateMipmaps=false;map.minFilter=T.LinearFilter;
   reusable.push(map);scenery.add(group);
   const seam={value:new T.Color(tone)},open={value:0},gain={value:1},power={value:0},base=new T.Color(tone);
   const face=new T.ShaderMaterial({uniforms:{map:{value:map},paired:{value:false},emptyLens:{value:false},reserve:{value:0},open,gain,seam},vertexShader:faceVertex,fragmentShader:faceFragment});
   scenery.userData.sideEmpty=face.uniforms.emptyLens;
   const strip=new T.MeshBasicMaterial({color:tone,fog:false,toneMapped:false});strip.color=seam.value;
   const shell=new T.MeshPhongMaterial({color:body,specular:0x2c3448,shininess:34,fog:false});
   const frame=new T.MeshPhongMaterial({color:metal,specular:0xfff0d0,shininess:58,fog:false});
   // Haze cones are additive and draw late. Drawn after them, a lit cabinet hides
   // the haze in front of it instead of slicing the cone along a hard edge.
   for(const m of [face,strip,shell,frame])m.transparent=true;
   const halo=new T.ShaderMaterial({uniforms:{seam,power},vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
     fragmentShader:haloFragment,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
   const G={
     body:new T.ExtrudeGeometry(outline(W0+.10,H0+.10,.07),{depth:.085,bevelEnabled:true,bevelThickness:.014,bevelSize:.012,bevelSegments:2,curveSegments:6}),
     face:new T.PlaneGeometry(W0,H0),frame:band(W0+.13,H0+.13,.036,.085,.034),
     seam:band(W0+.055,H0+.055,.013,.045,.006),halo:new T.PlaneGeometry(W0*1.92,H0*1.62),
     box:new T.BoxGeometry(),tube:new T.CylinderGeometry(1,1,1,14),ball:new T.SphereGeometry(1,16,10)
   };
   const cabinets=[-1,1].map(side=>{
     const o=new T.Group();group.add(o);
     const add=(g,m,x=0,y=0,z=0,sx=1,sy=1,sz=1,rx=0,rz=0)=>{const q=new T.Mesh(g,m);q.position.set(x,y,z);q.scale.set(sx,sy,sz);q.rotation.set(rx,0,rz);o.add(q);return q};
     const glow=add(G.halo,halo,0,0,-.13);glow.renderOrder=2;
     add(G.body,shell,0,0,-.105);add(G.face,face,0,0,.0);add(G.frame,frame,0,0,-.012);add(G.seam,strip,0,0,.012);
     const mount=[];
     const bar=y=>{
       for(const z of [-.13,-.03])mount.push(add(G.tube,frame,0,y,z,.014,W0*.86,.014,0,PI/2));
       for(let i=-4;i<=4;i++)mount.push(add(G.box,frame,i*W0*.1,y,-.08,.012,.018,.10));
     };
     if(ornate){
       for(const x of halves)for(const y of halves){
         add(G.ball,frame,x*(W0*.5+.045),y*(H0*.5+.045),.034,.042,.042,.03);
         add(G.box,frame,x*(W0*.5-.09),y*(H0*.5+.05),.03,.20,.022,.02);
         add(G.box,frame,x*(W0*.5+.05),y*(H0*.5-.11),.03,.022,.24,.02)
       }
       add(G.ball,frame,0,H0*.5+.062,.03,.13,.044,.03);add(G.ball,strip,0,H0*.5+.062,.056,.026,.026,.014);
       for(const x of halves)add(G.ball,frame,x*.17,H0*.5+.052,.028,.062,.026,.022)
     }else for(const x of halves){
       add(G.box,frame,x*(W0*.5+.105),0,-.045,.022,H0*.82,.05);
       add(G.box,strip,x*(W0*.5+.105),0,-.012,.010,H0*.78,.012)
     }
     return {o,side,mount,bar,add}
   });
   // Rigging in world units: a pair of steel lines, or one mast on a plate.
   const lines=[];
   for(const cab of cabinets){
     cab.bar(H0*.5+(ornate?.17:.12));
     if(site.mount==='stand'){
       const mast=new T.Mesh(G.tube,frame),plate=new T.Mesh(G.tube,shell),lip=new T.Mesh(G.tube,strip);
       group.add(mast,plate,lip);lines.push({cab,mast,plate,lip})
     }else for(const x of halves){
       const wire=new T.Mesh(G.tube,frame);group.add(wire);lines.push({cab,wire,x})
     }
   }
   group.traverse(o=>{if(o.isMesh&&o.material!==halo)o.renderOrder=ORDER});
   rig={parent:scenery,group,c,map,face,cabinets,lines,open,gain,power,seam,base,ornate,slot:null,wanted:false,from:0,at:0};
   return rig
 }
 const at=new T.Vector3();
 function hang(slot){
   if(rig.slot===slot)return;
   rig.slot=slot;
   const [x,y,z,yaw,s]=slot,site=stageProfile().sides;
   for(const {o,side} of rig.cabinets){
     o.position.set(side*x,y,z);o.rotation.y=-side*yaw;o.scale.setScalar(s);o.updateMatrixWorld(true)
   }
   for(const l of rig.lines){
     const {o,side}=l.cab;
     if(l.wire){
       at.set(l.x*W0*.36,H0*.5+(rig.ornate?.17:.12),-.08).applyMatrix4(o.matrix);
       const top=slot[5]??site.top??9.6;
       l.wire.position.set(at.x,(at.y+top)/2,at.z);l.wire.scale.set(.0095,top-at.y,.0095)
     }else{
       const foot=y-H0*.5*s;
       l.mast.position.set(side*x,(foot+.3)/2,z-.1);l.mast.scale.set(.052,foot+.3,.052);
       l.plate.position.set(side*x,.03,z-.1);l.plate.scale.set(.36,.05,.36);
       l.lip.position.set(side*x,.056,z-.1);l.lip.scale.set(.30,.004,.30)
     }
   }
 }
 // The cabinet shot is judged by what is actually mounted on this frame.
 const cabinetOn=()=>showHasWall&&!(LiveVJ.integrated()&&LiveVJ.allModes.includes(opts.wall))||!!(backdrop?.parent===scenery&&backdrop.group.visible);
 // A wide source would leave a tiny figure on a tall panel and an eye shot
 // would leave only a chin. Keep head and shoulders whatever the source does.
 function portraitPose(p,t){
   const q=p&&!p.emptyStage&&p.h<=1.75?p:poseFor(shotTemplate(2,'facesStill'),t,camera(t));
   if(q.h>=1.2)return {...q,roll:0};
   const k=1.2/q.h;
   return {...q,h:1.2,d:q.d*k,y:Math.min(q.y,1.60),roll:0}
 }
 // Scenic cutaways fly between the set pieces. Decide once per shot whether a
 // cabinet would stand in front of that lens, and leave that side out of it.
 const lensAt=(v,target)=>{
   const [,y,yaw,elev,d]=v,[tx,ty,tz]=target||[0,y,0],a=yaw*rad,b=elev*rad;
   return [tx+sin(a)*cos(b)*d,ty+sin(b)*d,tz+cos(a)*cos(b)*d]
 };
 function blocks(shot,side){
   const r=shot?.rig||shot,[x,y,z,,s]=rig.slot,c=[side*x,y,z],reach=1.55*s;
   if(!r?.keys?.length)return false;
   return [r.keys[0].v,r.keys.at(-1).v].some(v=>{
     const t=r.aimMode?v.slice(7,10):r.target||[0,v[1],0],e=lensAt(v,t);
     const ax=[t[0]-e[0],t[1]-e[1],t[2]-e[2]],L=Math.hypot(...ax)||1,to=[c[0]-e[0],c[1]-e[1],c[2]-e[2]];
     const along=(to[0]*ax[0]+to[1]*ax[1]+to[2]*ax[2])/L,far=Math.hypot(...to);
     if(along<-reach)return false;
     const off=Math.sqrt(Math.max(0,far*far-along*along));
     // On the sightline before the subject, or close enough to fill a side.
     return along<L+.6&&off<reach||far<5.4&&off<reach+along*.42*(v[0]/v[4])*ratio
   })
 }
 function clearLens(pose){
   const shot=frameLook?.emptyStage?pose?.take||frameLook.shot:null;
   if(rig.shot===shot&&rig.shotSlot===rig.slot)return;
   rig.shot=shot;rig.shotSlot=rig.slot;
   for(const cab of rig.cabinets){
     const show=!shot||!blocks(shot,cab.side);
     cab.o.visible=show;
     for(const l of rig.lines)if(l.cab===cab)for(const m of [l.wire,l.mast,l.plate,l.lip])if(m)m.visible=show
   }
 }
 // Use the sung words' timings, including rests and multi-character words.
 // The animation cue may lead the sing-along caption by a few frames.
 function sungFraction(l){
   const phrase=l.phrase;
   if(!phrase?.words?.length||phrase.text!==l.line.text)return l.u;
   const strip=s=>s.replace(/\s/g,'');
   const all=strip(phrase.text);
   if(!all.length)return l.u;
   const elapsed=(l.time-phrase.start)*1000;
   let pos=0;
   for(const w of phrase.words){
     if(elapsed<=w.start)break;
     const word=strip(w.text);
     if(!all.startsWith(word,pos))return l.u;
     const f=clamp((elapsed-w.start)/Math.max(1,w.duration));
     pos+=f*word.length;
     if(f<1)break
   }
   return clamp(pos/all.length)
 }
 // Route by shot and line, never by the instantaneous camera angle.
 function direct(l,request){
   const s=l.shot,pass=request==='chorusPass';
   if(request&&!pass){
     if(!l.active||!opts.lyrics||opts.lyricLayout==='single'||!l.line||!l.art||l.glyph||l.editedLine||
        !plainCaption(4)||artLevel(4,bus.level)!==1)return;
     if(request==='centre'){
       if(!['auto','text'].includes(l.wc)||artLevel(5,bus.level)!==1)return;
       l.type='stage';l.wall='text'
     }else if(request==='wings'||request==='echo'){
       if(!stageProfile().sides)return;
       const chars=Array.from(l.line.text.replace(/\s/g,''));
       if(!chars.length)return;
       l.type='sub';l.wings=chars;
       // Preserve word boundaries and shaping. A single glyph also belongs
       // on both boards. Reserve vertical typesetting for short CJK lines.
       if(chars.length>(request==='echo'?6:10)||!chars.every(ch=>/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]$/u.test(ch))){
         const words=l.line.text.trim().split(/\s+/);
         const units=words.length>1?words:chars;
         const half=Math.ceil(units.length/2),sep=words.length>1?' ':'';
         l.wingLines=request==='echo'||units.length===1?[l.line.text,l.line.text]:
           [units.slice(0,half).join(sep),units.slice(half).join(sep)]
       }
       if(l.wall==='text'&&l.wc==='auto')l.wall=showHasWall?'silk':'off'
     }else if(request==='front'){
       if(l.wall==='text'&&l.wc==='auto')l.wall=showHasWall?'silk':'off';
       if(l.type==='stage'||l.type==='sub')l.type='gleam'
     }else return;
     l.route=request;l.screenU=sungFraction(l);l.spatial=request==='front'&&l.spatial;
     return
   }
   if(!s||!pass&&(!s.rig?.arenaSweep||s.specialMove!=='chorusRelease'||s.cueEdit?.locked||s.rig.edited||
      l.fc!=='auto'||l.wc!=='auto')||pass&&(quickTweaks.lessFx||!opts.fx||!['auto','text'].includes(l.wc))||
      l.editedLine||l.hasKey||l.emptyStage||!l.active||
      !opts.lyrics||opts.lyricLayout!=='full'||!l.line||!l.art||l.glyph||
      !plainCaption(4)||artLevel(4,bus.level)!==1||artLevel(5,bus.level)!==1||
      !showHasWall&&(!opts.led||!stageProfile().sides))return;
   const start=pass&&s.specialMove!=='chorusRelease'?s.start:s.arc?.partObj?.start??s.start;
   const at=l.line.time/1000;
   // The PV feed leads the caption. Don't flash the incoming shot's first
   // line on these boards for the few frames before the cut.
   const tail=at>=s.end-(s.length||0)-.38||l.phrase&&l.time>l.phrase.end+.12&&l.line.text===l.phrase.text;
   // The downbeat belongs to the performer and the ports. Keep the
   // sing-along caption, then bring in the next line on the actual LED.
   if(at<start+.65||tail){
     l.route=tail?'tail':'strike';l.type='sub';
     if(['text','live','feed'].includes(l.wall))l.wall='silk'
   }else if(showHasWall){
     l.route='centre';l.wall='text';l.type='stage'
   }else{
     // Short vertical CJK phrases read as a left/right exchange. Keep long
     // lines, punctuation and scripts needing shaping on the original PV.
     const glyphs=Array.from(l.line.text.replace(/\s/g,''));
     if(glyphs.length<2||glyphs.length>8||!glyphs.every(ch=>/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー]$/u.test(ch)))return;
     l.route='wings';l.wings=glyphs;l.type='sub'
   }
   if(l.wings||l.route==='centre')l.screenU=sungFraction(l);
   l.spatial=false
 }
 function paintWings(l,cue){
   if(!rig.wings){
     const c=paper(CW*2,CH),map=texture(c.canvas);
     map.generateMipmaps=false;map.minFilter=T.LinearFilter;
     reusable.push(map);rig.wings={c,map}
   }
   const {c,map}=rig.wings,style=LiveLyrics.state;
   const chars=l.wings,split=Math.ceil(chars.length/2);
   const accent=style.progress||'#ffdc90',white=style.text||'#fffafa';
   const {ld}=cue;
   for(const side of [0,1]){
     const echo=l.route==='echo'||chars.length===1,a=side&&!echo?split:0,b=side||echo?chars.length:split;
     const tint=(side?ld?.right:ld?.left)||[.54,.25,.84];
     const rgb=tint.map(n=>Math.round(255*clamp(n))).join(',');
     const d=side?1:-1;
     c.save();c.translate(CW*side,0);c.beginPath();c.rect(0,0,CW,CH);c.clip();
     c.fillStyle='#070717';c.fillRect(0,0,CW,CH);
     const g=c.createLinearGradient(side*CW,0,(1-side)*CW,CH);
     g.addColorStop(0,'rgba('+rgb+',.78)');g.addColorStop(.52,'rgba('+rgb+',.19)');g.addColorStop(1,'rgba('+rgb+',.54)');
     c.fillStyle=g;c.fillRect(0,0,CW,CH);
     c.translate(CW*.5,CH*.5);c.transform(1,-.085,-.085,1,0,0);
     c.textAlign='center';c.textBaseline='middle';
     c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=3;c.font=LiveLyrics.font(900,632);
     c.strokeText(chars[a],d*(118-72*l.u),-22,650);
     const size=Math.min(338,582/(b-a));
     c.font=LiveLyrics.font(900,size);
     c.fillStyle=style.accent||'#fff2c4';
     c.fillRect(-d*193,-264,4,528);
     c.fillRect(-d*193-9,-264+506*l.screenU,22,22);
     if(l.wingLines){
       const text=l.wingLines[side],units=Array.from(text.replace(/\s/g,'')).length;
       const offset=echo||!side?0:chars.length-units;
       const sung=style.follow==='off'?0:clamp((l.screenU*chars.length-offset)/units);
       c.font=LiveLyrics.font(900,Math.min(185,Math.max(88,680/units)));
       c.rotate(-.17);
       const width=Math.min(365,c.measureText(text).width);
       c.fillStyle=white;c.fillText(text,0,0,width);
       if(sung>0){
         c.beginPath();c.rect(-width/2,-160,width*sung,320);c.clip();
         c.fillStyle=accent;c.fillText(text,0,0,width)
       }
     }else for(let i=a;i<b;i++){
       const enter=smooth(-.13,.13,l.time-l.line.time/1000-i*.026);
       const sung=style.follow==='off'?0:clamp(l.screenU*chars.length-i);
       const y=(i-(a+b-1)/2)*size+48*(1-enter);
       c.globalAlpha=enter;c.fillStyle=white;c.shadowColor='#050512';c.shadowBlur=24;
       c.fillText(chars[i],0,y,344);c.shadowBlur=0;
       if(sung>0){
         c.save();c.beginPath();c.rect(-180,y-size*.55,360,size*1.1*sung);c.clip();
         c.fillStyle=accent;c.fillText(chars[i],0,y,344);c.restore()
       }
     }
     c.restore()
   }
   map.needsUpdate=true
 }
 function paintFeed(t,p,keyed,cue){
   const {c}=rig,ld=cue?.ld;
   const L=ld?.left||[.30,.36,.86],R=ld?.right||[.72,.36,.70],B=ld?.back||[.07,.08,.20];
   const css=(v,k,a=1)=>'rgba('+v.map(n=>Math.round(255*clamp(n*k))).join(',')+','+a+')';
   const portrait=!program60||keyed<1;
   if(portrait)render(t,p,true);
   let g=c.createLinearGradient(0,0,CW,CH);
   g.addColorStop(0,css(L,.46));g.addColorStop(.5,css(B,1.5));g.addColorStop(1,css(R,.42));
   c.globalAlpha=1;c.fillStyle='#070812';c.fillRect(0,0,CW,CH);c.fillStyle=g;c.fillRect(0,0,CW,CH);
   c.save();c.globalCompositeOperation='lighter';
   // Slow diagonal light sheets, repeatable at any song time.
   for(let i=0;i<5;i++){
     const x=((i*.23+t*(.011+.004*i))%1.3-.15)*CW,w=34+26*i;
     g=c.createLinearGradient(x,0,x+w,0);g.addColorStop(0,css(i%2?R:L,0));g.addColorStop(.5,css(i%2?R:L,.30));g.addColorStop(1,css(i%2?R:L,0));
     c.setTransform(1,0,-.36,1,CH*.18,0);c.fillStyle=g;c.fillRect(x,0,w,CH)
   }
   c.setTransform(1,0,0,1,0,0);
   g=c.createRadialGradient(CW*.5,CH*.40,20,CW*.5,CH*.44,CW*.72);
   g.addColorStop(0,css(L.map((n,i)=>(n+R[i])*.5+.12),.46));g.addColorStop(1,'rgba(0,0,0,0)');
   c.fillStyle=g;c.fillRect(0,0,CW,CH);c.restore();
   if(keyed>0){
     const feed=LiveVJ.feed(t,cue);
     if(feed){c.save();c.globalAlpha=.8*keyed;c.drawImage(feed.image,330,0,364,512,0,0,CW,CH);c.restore()}
   }
   if(portrait){
     c.globalAlpha=1-keyed;
     const scale=CH/H;c.drawImage(canvas,CW*.5-(.5+p.x*.5)*W*scale,0,W*scale,CH);c.globalAlpha=1;
     g=c.createLinearGradient(0,CH*.74,0,CH);g.addColorStop(0,'rgba(5,6,16,0)');g.addColorStop(1,'rgba(5,6,16,.62)');
     c.fillStyle=g;c.fillRect(0,CH*.74,CW,CH*.26)
   }
   rig.map.needsUpdate=true
 }
 const tintA=new T.Color();
 function portraitReserve(a,l){
   if(!a||!l?.active||!opts.lyrics||opts.lyricLayout==='single'||l.fc!=='auto'||l.wc!=='auto'||
      l.hasKey||l.spatial||l.editedLine||l.shot?.cueEdit?.locked||l.wall==='text'||l.type==='sub'||
      l.emptyStage||!plainCaption(4)||!artLevel(4,bus.level))return 0;
   const side=a.inkSide||a.side;
   if(!side)return 0;
   return -side*smooth(5.8,3.6,a.h)*smooth(0,.7,l.alpha??0)*artLevel(4,bus.level)
 }
 function update(t,poses,keyed,pose){
   const talk=frameLook?.talk,site=stageProfile().sides,on=!!((opts.led||frameLook?.wings)&&site&&!talk);
   if(!on&&(rig?.parent!==scenery||!rig.group.visible)){if(rig)rig.wanted=false;return}
   build();
   const now=performance.now()/1000,live=!audio.paused&&!talk;
   if(rig.wanted!==on){rig.from=rig.open.value;rig.at=live?now:-9;rig.wanted=on}
   // Song seeks and exports never show half an opening move.
   const u=live?clamp((now-rig.at)/(on?.72:.34)):1,k=u*u*(3-2*u);
   rig.open.value=mix(rig.from,on?1:0,k);
   if(!on&&u>=1){rig.group.visible=false;return}
   hang(cabinetOn()?site.wide||site.narrow:site.narrow);
   rig.group.visible=true;clearLens(pose);
   const cue=track.world.scene==='studio'?null:LiveLighting.score(t,camera(t),frameLook);
   const paired=!!(on&&frameLook?.wings&&frameLook.active&&!stageLyricsHidden());
   if(paired)paintWings(frameLook,cue);
   else paintFeed(t,portraitPose(poses[opts.ledSrc],t),keyed,cue);
   rig.face.uniforms.paired.value=paired;
   rig.face.uniforms.reserve.value=paired||keyed?0:portraitReserve(pose,frameLook);
   rig.face.uniforms.map.value=paired?rig.wings.map:rig.map;
   const light=scenery.userData.screenLight?.value??1,energy=cue?.energy??.4,ld=cue?.ld;
   if(ld)tintA.setRGB(...ld.left.map((n,i)=>clamp(.5*(n+ld.right[i]))));else tintA.copy(rig.base);
   rig.seam.value.copy(rig.base).lerp(tintA,rig.ornate?.22:.55).multiplyScalar(.62+.38*energy);
   rig.gain.value=.70+.30*clamp(light);
   rig.power.value=(.10+.13*energy)*rig.open.value
 }
 return {direct,update,get group(){return rig?.parent===scenery?rig.group:null},get rig(){return rig}}
})();
function updateScreens(t,poses,keyed,pose){SideScreens.update(t,poses,keyed,pose)}
