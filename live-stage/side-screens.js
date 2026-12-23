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
 const faceVertex='varying vec2 u;varying vec3 n,v;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}';
 const faceFragment=`varying vec2 u;varying vec3 n,v;uniform sampler2D map;uniform float open,gain;uniform vec3 seam;
 void main(){
   float y=abs(u.y-.5)*2.,edge=open*1.04;
   vec3 c=texture2D(map,u).rgb;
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
   const face=new T.ShaderMaterial({uniforms:{map:{value:map},open,gain,seam},vertexShader:faceVertex,fragmentShader:faceFragment});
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
   rig={parent:scenery,group,c,map,cabinets,lines,open,gain,power,seam,base,ornate,slot:null,wanted:false,from:0,at:0};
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
   const r=shot?.rig,[x,y,z,,s]=rig.slot,c=[side*x,y,z],reach=1.55*s;
   if(!r?.keys?.length)return false;
   return [r.keys[0].v,r.keys.at(-1).v].some(v=>{
     const e=lensAt(v,r.target),t=r.target||[0,v[1],0];
     const ax=[t[0]-e[0],t[1]-e[1],t[2]-e[2]],L=Math.hypot(...ax)||1,to=[c[0]-e[0],c[1]-e[1],c[2]-e[2]];
     const along=(to[0]*ax[0]+to[1]*ax[1]+to[2]*ax[2])/L,far=Math.hypot(...to);
     if(along<-reach)return false;
     const off=Math.sqrt(Math.max(0,far*far-along*along));
     // On the sightline before the subject, or close enough to fill a side.
     return along<L+.6&&off<reach||far<5.4&&off<reach+along*.42*(v[0]/v[4])*ratio
   })
 }
 function clearLens(){
   const shot=frameLook?.emptyStage?frameLook.shot:null;
   if(rig.shot===shot&&rig.shotSlot===rig.slot)return;
   rig.shot=shot;rig.shotSlot=rig.slot;
   for(const cab of rig.cabinets){
     const show=!shot||!blocks(shot,cab.side);
     cab.o.visible=show;
     for(const l of rig.lines)if(l.cab===cab)for(const m of [l.wire,l.mast,l.plate,l.lip])if(m)m.visible=show
   }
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
 function update(t,poses,keyed){
   const talk=frameLook?.talk,site=stageProfile().sides,on=!!(opts.led&&site&&!talk);
   if(!on&&(rig?.parent!==scenery||!rig.group.visible)){if(rig)rig.wanted=false;return}
   build();
   const now=performance.now()/1000,live=!audio.paused&&!talk;
   if(rig.wanted!==on){rig.from=rig.open.value;rig.at=live?now:-9;rig.wanted=on}
   // Song seeks and exports never show half an opening move.
   const u=live?clamp((now-rig.at)/(on?.72:.34)):1,k=u*u*(3-2*u);
   rig.open.value=mix(rig.from,on?1:0,k);
   if(!on&&u>=1){rig.group.visible=false;return}
   hang(cabinetOn()?site.wide||site.narrow:site.narrow);
   rig.group.visible=true;clearLens();
   const cue=track.world.scene==='studio'?null:LiveLighting.score(t,camera(t),frameLook);
   paintFeed(t,portraitPose(poses[opts.ledSrc],t),keyed,cue);
   const light=scenery.userData.screenLight?.value??1,energy=cue?.energy??.4,ld=cue?.ld;
   if(ld)tintA.setRGB(...ld.left.map((n,i)=>clamp(.5*(n+ld.right[i]))));else tintA.copy(rig.base);
   rig.seam.value.copy(rig.base).lerp(tintA,rig.ornate?.22:.55).multiplyScalar(.62+.38*energy);
   rig.gain.value=.70+.30*clamp(light);
   rig.power.value=(.10+.13*energy)*rig.open.value
 }
 return {update,get group(){return rig?.parent===scenery?rig.group:null},get rig(){return rig}}
})();
function updateScreens(t,poses,keyed){SideScreens.update(t,poses,keyed)}
