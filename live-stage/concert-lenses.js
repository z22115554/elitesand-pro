'use strict';
// Both the desk and the director sample these takes against the song clock.
// Poses are [frame height, aim height, yaw, elevation, radius, screen x, bank].
globalThis.ConcertLenses=(()=>{
 const moves=[
   ['trussReveal','燈架揭幕',2.5],['longLens','長焦遠攝',2.5],['dollyZoom','推拉變焦',3],
   ['pullFocus','前景移焦',3.2],['floorRush','貼地仰拍',2.5],['skyJib','越頂搖臂',3.8],
   ['whipPan','甩鏡接力',1.7],['hiddenCut','遮擋藏切',2.8],['longHand','長焦微手持',2.8],
   ['stillHold','定機長鏡',1.5],['lyricPass','歌詞接力',3],['lockedArc','定幅環繞',2.8]
 ];
 const titles=new Map(moves);
 const minSeconds=Object.fromEntries(moves.map(([id,,seconds])=>[id,seconds]));
 const choices=moves.map(([id,title])=>[id,title]);
 // Only the lead-in and hold stretch with a long take. A whip or
 // occlusion should be measured in fractions of a second, not bars.
 const interval=(id,duration)=>id==='whipPan'?Math.round(clamp(215/duration,4,144)):
   Math.round(clamp(305/duration,5,155));
 function retime(rig,seconds){
   const id=rig.concertLens,keys=rig.keys;
   if(id!=='whipPan'&&id!=='hiddenCut'||keys.length!==(id==='whipPan'?4:6))return;
   const old=interval(id,rig.seconds),next=interval(id,seconds);
   if(keys[1].at!==500-old||keys.at(-2).at!==500+old)return;
   // Leave operator-recorded and hand-positioned timing alone.
   if(keys[0].at!==0||keys.at(-1).at!==1000||id==='hiddenCut'&&(keys[2].at!==499||keys[3].at!==500))return;
   keys[1].at=500-next;keys.at(-2).at=500+next
 }
 function build(id,shot,sign,variation=.5){
   if(!titles.has(id))return null;
   const duration=Math.max(.01,shot.end-shot.start);
   const v=clamp(variation),side=sign<0?-1:1;
   const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg),bank=Math.min(10,rollCapFor());
   const [top,width,depth]=stageClearance[track.world.scene]||[8,10,16];
   const keys=[];
   const key=(at,h,y,yaw,elev,d,x=0,roll=0)=>{
     const radius=Math.min(d,depth-.98,13.9);
     const angle=Math.min(cap,Math.asin(Math.min(1,(width-.98)/radius))/rad);
     const up=Math.asin(Math.min(.64,(top-.98-y)/radius))/rad;
     const down=Math.asin((.16-y)/radius)/rad;
     const row=[h,y,side*clamp(yaw,-angle,angle),clamp(elev,down,up),radius,side*x,
       h<1.12?0:side*clamp(roll,-bank,bank)];
     keys.push({at,v:row.map((n,i)=>limitAxis(n,i))})
   };
   const rig={name:titles.get(id),choice:id,concertLens:id,keys,seconds:duration,curve:'ease',
     cueClock:{start:shot.start,duration},after:'hold',stationary:true,edited:false};
   switch(id){
     case 'trussReveal':
       key(0,3.52,1.13,30+8*v,2,6.43,.22);
       key(315,2.98,1.09,6,0,5.76,.26);
       key(1000,1.66+.5*v,1.39,-18-14*v,-3,4.24,.35);
       rig.curve='glide';break;
     case 'longLens':{
       const d=11.2+2.6*v;
       key(0,2.55,1.13,-11+6*v,7,d,-.34);
       key(1000,1.63+.31*v,1.41,6+8*v,4,d-.7,-.15);
       rig.curve='glide';break
     }
     case 'dollyZoom':{
       // Zoom compensates travel. The singer's position, size and eyeline
       // stay locked while the perspective of the set opens or compresses.
       const h=1.44+.78*v,y=2.14-h*.48;
       const near=2.92+v,far=9.4+2.2*v;
       key(0,h,y,8,0,v<.5?near:far,.24);
       key(1000,h,y,8,0,v<.5?far:near,.24);
       break
     }
     case 'pullFocus':
       key(0,2.02,1.31,16+8*v,1,5.4,.34);
       key(530,1.91,1.32,17+8*v,1,5.27,.34);
       key(1000,1.39,1.51,23+8*v,1,4.68,.26);
       rig.aperture=9.4;break;
     case 'floorRush':
       // Clear the audience, touch down inside the stage lip, then tilt up.
       key(0,4.67,1.14,-22-13*v,2,8.15,-.22,-4);
       key(395,3.25,1.06,-11,-1,4.8,-.13,1.4);
       key(664,2.79,.94,7,-15,3.03,0,2.2);
       key(1000,1.74+.32*v,1.36,20+16*v,-14,2.62,.18);
       rig.curve='glide';break;
     case 'skyJib':
       key(0,7.2+.72*v,1.98,-21-8*v,8,12.9,-.06,-2);
       key(452,5.62,1.75,-1,33,8.52,.04,3);
       key(820,2.76,1.11,24,16,4.98,.18,1.8);
       key(1000,1.67+.31*v,1.39,33,3,3.43,.27);
       rig.curve='glide';break;
     case 'whipPan':{
       const dt=interval(id,duration);
       key(0,1.73,1.36,-17,1,4.28,-.36);
       key(500-dt,1.62,1.42,-25,0,3.92,-.51,-3);
       key(500+dt,3.65,1.19,35,-4,6.88,.34,6);
       key(1000,2.62+.7*v,1.09,22+8*v,-2,5.23,.16);
       break
     }
     case 'hiddenCut':{
       // Two cameras pass behind a PA column. Cut between the adjacent
       // centre keys, where both views are completely occluded.
       const dt=interval(id,duration);
       key(0,3.96+.26*v,1.21,39,6,7.3,-.29);
       key(500-dt,3.4,1.18,24,2,6.58,-.22);
       key(499,3.1,1.17,2,0,6.17,0);
       key(500,1.42,1.5,-4,0,3.78,0);
       key(500+dt,1.38,1.53,-25,0,3.59,.29);
       key(1000,1.16+.17*v,1.64,-30-7*v,-2,3.37,.33);
       rig.curve='linear';break
     }
     case 'longHand':
       key(0,1.34,1.53,12+7*v,2,9.31,.37);
       key(1000,1.06+.16*v,1.65,16+6*v,1,8.73,.3);
       rig.handheld=.35+.32*v;rig.curve='linear';break;
     case 'stillHold':{
       const h=v<.33?1.25:v<.66?2.54:4.61;
       key(0,h,h<2?1.58:1.14,5+16*v,h>3?7:0,h*2.53,.07+.33*v);
       break
     }
     case 'lyricPass':
       key(0,1.36,1.52,-8,2,3.91,.25);
       // Frame the actual display for the middle of the pass. A side PV
       // needs negative space, a physical wall needs headroom and width.
       if(typeof showHasWall!=='undefined'&&showHasWall){
         const y=clamp(.6*stageProfile().wallPos.y,1.75,2.04);
         key(334,4.48+.48*v,y,-12,-2,6.32,.19);
         key(642,4.53+.48*v,y,3,-1,6.48,.09)
       }else if(opts.led&&stageProfile().sides){
         key(334,6.52+.42*v,1.91,-5,1,7.23,.05);
         key(642,6.61+.42*v,2,6,1,7.65,.04)
       }else{
         key(334,3.02+.58*v,1.19,11,6,6.32,.49);
         key(642,3.14+.58*v,1.29,26,8,6.48,.5)
       }
       key(1000,1.65,1.43,35-9*v,1,4.07,.29);
       rig.curve='glide';break;
     case 'lockedArc':{
       const h=2.23+.45*v;
       key(0,h,1.11,-40,2,5.12,.16);
       key(1000,h,1.11,39,2,5.12,.16);
       break
     }
   }
   return rig
 }
 function pose(out,rig,u,t,frame){
   const id=rig.concertLens;
   if(!id||rig.aimMode||rig.house||track.world.scene==='studio')return out;
   if(id==='floorRush'&&frame&&(!rig.mount||rig.mount==='free')){
     out.elev=Math.max(frame[3]*rad,Math.asin(clamp((.14-out.y)/out.d,-1,0)))
   }
   if(id==='whipPan'){
     // Shutter length tracks the signed camera velocity, even after retiming.
     const du=.018/rig.seconds;
     const a=interp(rig,u-du),b=interp(rig,u+du);
     out.shutter=Math.min(.074,Math.abs((b[2]-a[2])*rad*.32+(b[5]-a[5])*.5)*.444)
   }
   if(id==='pullFocus'&&!(rig.focusDist>0)){
     const f=smooth(.08,.47,Math.max(u,u*rig.seconds/4.7));
     out.focusDist=mix(1.14,out.d,f);
     out.bokehBoost=.48+.33*(1-f)
   }
   if(id==='trussReveal'||id==='hiddenCut'||id==='pullFocus'){
     out.foreground=id;
     out.frontPhase=u
   }
   return out
 }
 // Reference each practical to a fixed key, never to the moving camera.
 // Reuse its geometry within one venue. The normal scenery teardown owns
 // every mesh and material, including after a lost WebGL context.
 const props=new WeakMap();
 function makeProp(id){
   const group=new T.Group();
   const dark=new T.MeshBasicMaterial({color:0x121522});
   const metal=new T.MeshStandardMaterial({color:0x526073,roughness:.32,metalness:.43});
   const rim=new T.MeshBasicMaterial({color:0x9da8c8});
   const box=new T.BoxGeometry();
   const part=(g,m,x,y,z,sx,sy,sz)=>{
     const obj=new T.Mesh(g,m);
     obj.position.set(x,y,z);obj.scale.set(sx,sy,sz);group.add(obj);
     return obj
   };
   if(id==='pullFocus'){
     // A small, seven-emitter footlight on a stand.
     const housing=new T.CylinderGeometry(.5,.5,1,24);
     const lamp=new T.MeshBasicMaterial({color:new T.Color(3.8,2.08,.70)});
     part(box,metal,0,-3,-.04,.043,6,.05);
     part(housing,metal,0,0,-.09,.41,.15,.41).rotation.x=PI/2;
     part(housing,dark,0,0,-.014,.368,.03,.368).rotation.x=PI/2;
     for(let i=0;i<7;i++){
       const a=i*PI/3,x=i?.116*cos(a):0,y=i?.116*sin(a):0;
       part(housing,rim,x,y,.006,.10,.02,.10).rotation.x=PI/2;
       part(housing,lamp,x,y,.016,.076,.019,.076).rotation.x=PI/2
     }
   }else if(id==='trussReveal'){
     for(const side of [-1,1]){
       part(box,metal,side*.224,0,0,.046,8,.062);
       part(box,rim,side*.236,0,.032,.006,8,.006)
     }
     for(let i=-4;i<=4;i++)part(box,metal,0,.4*i,0,.026,.60,.034).rotation.z=(i%2?1:-1)*.84;
     part(box,dark,-.22,0,.026,.087,8,.023)
   }else{
     // Dark speaker baffle and two illuminated edge strips.
     part(box,dark,0,0,-.10,2.32,8,.2);
     for(const s of [-1,1]){
       part(box,metal,s*1.13,0,.008,.069,8,.046);
       part(box,rim,s*1.096,0,.03,.01,8,.008)
     }
   }
   group.visible=false;
   return group
 }
 function foreground(root,a){
   const id=a.foreground;
   if(!id)return;
   const rig=a.take,u=a.frontPhase;
   const cut=id==='hiddenCut',lamp=id==='pullFocus';
   if(cut&&(u<.29||u>.71)||id==='trussReveal'&&u>.51||lamp&&u>.81)return;
   const v=cut?rig.keys.find(k=>k.at===(u<.5?499:500))?.v:rig.keys[0].v;
   if(!v)return;
   let pool=props.get(root);
   if(!pool){pool=new Map();props.set(root,pool)}
   let obj=pool.get(id);
   if(!obj){obj=makeProp(id);root.add(obj);pool.set(id,obj)}
   const [h,y,yaw,tilt,d,x]=v;
   const distance=lamp?1.14:cut?.74:1.06,size=h*distance/d;
   const az=yaw*rad,el=tilt*rad;
   // This rail starts beside the truss. Let it leave at the near edge
   // without sweeping the singer's face as the wider stage is revealed.
   const windowShot=rig.soloLens==='trussWindow';
   const screen=windowShot?Math.sign(x)*.71:lamp?-Math.sign(x)*.62:cut?0:x;
   const offset=(screen-x)*ratio*size*.5,run=(d-distance)*cos(el);
   obj.rotation.y=az;
   obj.position.set(run*sin(az)+offset*cos(az),y+(d-distance)*sin(el)-(lamp?.16*size:0),run*cos(az)-offset*sin(az));
   obj.scale.setScalar(size);
   obj.visible=true;
   return obj
 }
 return {choices,minSeconds,retime,has:id=>titles.has(id),build,pose,foreground}
})();
