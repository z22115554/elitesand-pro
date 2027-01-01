'use strict';
// Real angles of a 3D performer. More cameras around the model send their own
// Spout2 pictures: one from behind for the view of the house from on stage, and
// one at each side of the front for the shots from that side, three-way splits
// included. Walls, eye close-ups and every other shot keep the main picture.
// Warudo uses fixed physical viewpoints. The original follow mode remains
// available for flat sources, and VTube Studio never enters the 3D path.
(function(){
 const size=96,edge=96,tall=2.01,staleMs=1500,fadeAfterMs=600,fade=.5,preRoll=.8;
 const views=['left','right','back'];
 const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
 // Coarse alpha of one frame: where the head and the feet are in it.
 function measureView(grid){
   let top=size,bottom=-1,clear=0;
   for(let y=0,i=3;y<size;y++)for(let x=0;x<size;x++,i+=4){
     const a=grid[i];
     if(a<32)clear++;
     if(a>=edge){if(y<top)top=y;bottom=y}
   }
   if(bottom<top)return null;
   const end=Math.min(bottom,top+Math.max(2,Math.floor((bottom-top+1)*.28)));
   let sum=0,weight=0;
   for(let y=top;y<=end;y++)for(let x=0;x<size;x++){
     const a=grid[4*(y*size+x)+3];
     if(a>=edge){sum+=(x+.5)*a;weight+=a}
   }
   let feet=0,mass=0;
   for(let y=Math.max(top,bottom-4);y<=bottom;y++)for(let x=0;x<size;x++){
     const a=grid[4*(y*size+x)+3];
     if(a>=edge){feet+=(x+.5)*a;mass+=a}
   }
   return {opaque:!clear,topV:top/size,footV:(bottom+1)/size,footU:feet/mass/size,headU:sum/weight/size}
 }
 // All cameras look at the same person. Take the height and the place on stage from
 // the front picture of the same moment, so a raised arm or a step changes nothing
 // and the other cameras need no exact set-up. From behind, left and right swap.
 function fitView(seen,front,aspect,behind){
   const span=Math.max(.16,seen.footV-seen.topV);
   const height=(front?clamp(front.tall,.6*tall,1.6*tall):tall)/span;
   const lean=behind?seen.headU-.5:.5-seen.headU;
   return {height,centreU:front?clamp(.5+lean+front.headX/(height*aspect),.2,.8):.5}
 }
 // A shot that opens with the picture shows it at once. When it arrives during the
 // shot, the outline lights up into it, and it darkens again before it is given up.
 function nextLevel(level,ageMs,seconds,opening){
   const goal=ageMs<fadeAfterMs?1:0;
   if(opening)return goal;
   const step=Math.min(.25,Math.max(0,seconds))/fade;
   return goal>level?Math.min(goal,level+step):Math.max(goal,level-step)
 }
 // One camera for the whole shot, whatever its lens does on the way. The side cameras
 // stand about 25 degrees round, so they win once a path keeps clear of the centre.
 // Eye inserts are framed on the points of the front picture.
 function pickView(rig){
   if(!rig||rig.emptyStage)return null;
   if(rig.house)return 'back';
   if(rig.eyes||rig.studioPortrait||rig.choice==='facesTight')return null;
   const yaws=(rig.extent||rig.keys||[]).map(k=>k.v[2]);
   if(!yaws.length)return null;
   const low=Math.min(...yaws),high=Math.max(...yaws),near=Math.min(Math.abs(low),Math.abs(high));
   return low*high>0&&near>=7&&near+(high-low)/2>=14?low>0?'right':'left':null
 }
 // A picture that arrives or stops in the middle of a shot from the side would make
 // the performer jump. Such a shot opens with what is there and stays with it.
 function holdView(take,fresh,at,still){
   if(!fresh)take.on=false;
   else if(!take.on&&(at-take.at>300||still))take.on=true;
   take.at=at;
   return take.on
 }
 // Fixed cameras share a stage centre, scale and horizon. Constrain the lens,
 // never the performer's blocking inside the incoming frame.
 const degree=Math.PI/180;
 function fixedLens(a,view){
   if(a.emptyStage)return a;
   if(a.house&&view!=='back')return {...a,emptyStage:true,view:null};
   const yaw=(view==='left'?-25:view==='right'?25:0)*degree;
   return {...a,yaw,elev:0,view}
 }
 // World heading is measured from +Z towards +X. A house shot is a half
 // turn, not a reflected front shot. The stage applies roll and lens shift.
 function cameraSample(a,time){
   const yaw=a.yaw+(a.house?Math.PI:0),c=Math.cos(a.elev)*a.d;
   const [x,y,z]=a.target||[0,a.y,0];
   return {time,yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw))/degree,elevation:a.elev/degree,
     roll:a.roll/degree,shift:a.x,house:!!a.house,distance:a.d,height:a.h,
     position:[x+Math.sin(yaw)*c,y+Math.sin(a.elev)*a.d,z+Math.cos(yaw)*c],target:[x,y,z]}
 }
 function matchesFrame(sample,f){
   if(!f||!Number.isFinite(f.time)||Math.abs(sample.time-f.time)>.0005||
      !Number.isFinite(f.yaw)||!Number.isFinite(f.elevation)||Math.abs(f.elevation-sample.elevation)>.1||
      Math.abs(Math.atan2(Math.sin((f.yaw-sample.yaw)*degree),Math.cos((f.yaw-sample.yaw)*degree)))>.1*degree)return false;
   const pos=f.position;
   return Number.isFinite(f.planeHeight)&&f.planeHeight>0&&f.planeHeight<=32&&
     Number.isFinite(f.footV)&&f.footV>=0&&f.footV<=1&&
     (f.footU===undefined||Number.isFinite(f.footU)&&f.footU>=0&&f.footU<=1)&&
     (pos===undefined||Array.isArray(pos)&&pos.length===3&&pos.every(v=>Number.isFinite(v)&&Math.abs(v)<=100))
 }
 // Capture one signal per take. Once lost, do not reintroduce that view,
 // even after a reconnect, or let the front turn up under a side lens.
 function selectTake(state,requested,fresh,generation){
   if(!state.open){
     state.open=true;state.view=fresh?requested:null;state.generation=generation
   }
   if(state.view&&(!fresh||state.generation!==generation))state.lost=true;
   return state
 }
 if(typeof window==='undefined'&&typeof module==='object'){
   module.exports={measureView,fitView,nextLevel,pickView,holdView,fixedLens,cameraSample,matchesFrame,selectTake};
   return
 }
 let lost=false,shown=null;
 const playing=()=>typeof audio!=='undefined'&&!!audio&&!audio.paused;
 const setStatus=(cam,next)=>{
   if(cam.status===next)return;
   cam.status=next;
   window.dispatchEvent(new Event('view-camera-change'))
 };
 function drop(cam){
   if(!cam.tex)return;
   const old=cam.tex,recent=performance.now()-cam.usedAt<1000;
   cam.tex=null;
   if(cam.mesh){if(shown===cam.mesh)hide();cam.mesh.material.map=null}
   old.dispose();
   if(recent&&typeof dirty==='boolean')dirty=true
 }
 function forget(cam){
   drop(cam);
   cam.generation++;cam.fixedFit=null;
   cam.seq=cam.seen=cam.goal=null;cam.frameSize='';cam.heights.length=0;cam.lastAt=0
 }
 function connect(cam){
   forget(cam);
   cam.live=false;cam.startedAt=performance.now();
   // Exports from one 3D app share a format. Only its main sender can be named.
   const main=window.PerformerSource.getSpoutInput(),warudo=/^warudo/i.test(main.name);
   cam.streamId=window.StageGpu.receiveView(cam.view,cam.name,main.alpha!=='auto'?main.alpha:warudo?'premultiplied':'auto');
   setStatus(cam,'waiting')
 }
 function disconnect(cam){
   window.StageGpu?.receiveView?.(cam.view);
   cam.streamId=null;cam.live=false;
   forget(cam);
   setStatus(cam,'off')
 }
 function uses(shot,view,t){
   const paths=window.ProCamera?.warm?.(shot,t)||shot.splitRigs||[shot.rig];
   return paths.some(rig=>pickView(rig)===view)
 }
 // Known ahead from the running order, so the picture is already moving on the cut.
 function soon(view){
   if(typeof plan==='undefined'||!plan?.length)return false;
   const t=(typeof audio==='undefined'?0:audio?.currentTime)||0;
   if(typeof bus!=='undefined'&&typeof programRig==='function'){
     for(const i of [bus.pg,bus.pv]){
       const rig=programRig(i,t);
       if(rig?.cameraTake&&window.ProCamera?.components(rig.cameraTake).some(p=>pickView(p)===view))return true
     }
   }
   return plan.some(s=>s.end>t&&s.start<t+preRoll&&uses(s,view,t))
 }
 function pace(cam,value){
   if(cam.live===value)return;
   cam.live=value;
   window.StageGpu.paceView(cam.view,value)
 }
 function sync(cam){
   const source=window.PerformerSource,at=performance.now();
   const next=!!cam.name&&!lost&&!!window.StageGpu?.receiveView&&!!source?.externalSpout&&source.getSpoutInput().name!==cam.name;
   if(next!==cam.wanted){
     cam.wanted=next;
     if(next)connect(cam);else disconnect(cam)
   }
   if(!cam.wanted)return;
   if(cam.tex&&at-cam.lastAt>staleMs){forget(cam);setStatus(cam,'waiting')}
   // The receiver gives up after repeated errors. Try again at a gentle pace.
   if(!cam.tex&&at-Math.max(cam.startedAt,cam.lastAt)>10000)connect(cam);
   // Every camera at full rate costs the programme a frame or two per second. Run
   // only what is on a screen or comes up next.
   pace(cam,at-cam.usedAt<400||soon(cam.view))
 }
 function frontView(){
   if(typeof player==='undefined'||!player?.visible)return null;
   const s=window.PerformerSource.getState(),b=s.bounds;
   if(!s.ready||!b?.found||b.placeholder)return null;
   const {width,height}=player.geometry.parameters,h=player.scale.y*height,w=player.scale.x*width;
   return {tall:(b.footV-b.topV)*h,headX:(b.faceU-.5)*w+player.position.x}
 }
 function measure(cam,grid,w,h){
   const seen=cam.seen=measureView(new Uint8Array(grid.buffer||grid,grid.byteOffset||0,grid.byteLength));
   if(!seen||seen.opaque)return;
   // A raised hand can graze the top. Reject a clipped stance or a tiny
   // silhouette, not natural upper-body motion inside a calibrated view.
   if(isFixed()&&(seen.footV>=1||seen.footV-seen.topV<.16||seen.footU<.025||seen.footU>.975)){
     cam.fixedFit=null;cam.heights.length=0;cam.goal=null;
     return
   }
   const fit=fitView(seen,frontView(),w/h,cam.view==='back'),{heights}=cam;
   heights.push(fit.height);
   if(heights.length>7)heights.shift();
   fit.height=heights.slice().sort((a,b)=>a-b)[heights.length>>1];
   cam.goal={...fit,footV:seen.footV};
   // A centred wide, unmirrored camera records its own steps and turns.
   // Never recalculate its floor or scale from an arm raised during a song.
   if(!cam.fixedFit&&seen.footV-seen.topV>=.16&&seen.topV>0&&seen.footV<1)
     cam.fixedFit={height:fit.height,footV:seen.footV,centreU:.5}
 }
 function put(cam,frame,w,h){
   // This project's Three revision uses width/height to allocate its texture.
   if(!frame.width)Object.defineProperties(frame,{width:{value:w},height:{value:h}});
   if(cam.tex&&cam.tex.image?.displayWidth===w&&cam.tex.image.displayHeight===h){
     const old=cam.tex.image;
     cam.tex.image=frame;
     try{old.close()}catch{}
   }else{
     drop(cam);
     const tex=cam.tex=new THREE.Texture(frame);
     tex.colorSpace=THREE.NoColorSpace;
     tex.minFilter=tex.magFilter=THREE.LinearFilter;
     tex.generateMipmaps=false;tex.flipY=true;
     tex.addEventListener('dispose',({target})=>{
       const img=target.image;
       if(img){target.image=null;try{img.close()}catch{}}
     })
   }
   cam.tex.needsUpdate=true
 }
 function accept(cam,m){
   const f=m.frame,w=f.displayWidth,h=f.displayHeight,grid=m.grid?.byteLength===4*size*size;
   // Imports may finish out of order. Never step back to an older pose.
   if(!cam.wanted||m.streamId!==cam.streamId||!Number.isInteger(m.seq)||cam.seq!==null&&((m.seq-cam.seq)|0)<=0||
      !(w>0&&h>0&&w<=8192&&h<=9216&&w*h<=33554432)||!grid&&cam.frameSize!==w+'x'+h){f.close();return}
   cam.seq=m.seq;
   if(grid){
     if(cam.frameSize!==w+'x'+h){cam.generation++;cam.fixedFit=null;cam.heights.length=0;cam.goal=null;cam.frameSize=w+'x'+h}
     measure(cam,m.grid,w,h)
   }
   // A solid background would stand on the stage as a board.
   if(!cam.seen||cam.seen.opaque||!cam.goal){
     f.close();drop(cam);cam.generation++;cam.fixedFit=null;
     setStatus(cam,cam.seen?.opaque?'opaque':'waiting');
     cam.lastAt=performance.now();
     return
   }
   put(cam,f,w,h);
   cam.lastAt=performance.now();
   setStatus(cam,'ready');
   if(cam.lastAt-cam.usedAt<1000&&typeof dirty==='boolean')dirty=true
 }
 function build(cam,cast){
   cam.mesh?.removeFromParent();cam.mesh?.geometry.dispose();cam.mesh?.material.dispose();
   const mesh=cam.mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:cam.tex,fog:false,side:THREE.DoubleSide,
     transparent:true,alphaTest:.045,depthWrite:true,depthTest:true}));
   illuminateSinger(mesh.material,cam.view==='back');
   mesh.material.forceSinglePass=player.material.forceSinglePass;
   mesh.renderOrder=player.renderOrder;mesh.visible=false;
   cast.add(mesh)
 }
 // Called for each view of the stage. Returns the flat to show, or nothing.
 function pose(view,cast,shot){
   const cam=cams[view];
   if(!cam)return null;
   const at=performance.now(),opening=at-cam.usedAt>300,behind=view==='back';
   cam.usedAt=at;
   if(cam.wanted)pace(cam,true);
   const age=at-cam.lastAt,ready=!!cam.tex&&!!cam.goal&&player.visible&&age<(behind?staleMs:fadeAfterMs);
   if(behind){
     if(!ready){cam.level=0;cam.levelAt=at;return null}
     cam.level=nextLevel(cam.level,age,(at-cam.levelAt)/1000,opening);cam.levelAt=at
   }else{
     const key=shot||cam;
     let take=cam.takes.get(key);
     if(!take)cam.takes.set(key,take={on:false,at:-1e9});
     if(!holdView(take,ready,at,!playing()))return null
   }
   if(cam.mesh?.parent!==cast)build(cam,cast);
   const {mesh,tex,goal,now}=cam;
   if(mesh.material.map!==tex){
     const first=!mesh.material.map;
     mesh.material.map=tex;
     if(first)mesh.material.needsUpdate=true
   }
   const dt=Math.min(10,(at-cam.easedAt)/1000),ease=tau=>now.height?1-Math.exp(-dt/tau):1;
   cam.easedAt=at;
   const quick=ease(.2),slow=ease(1.2);
   now.centreU+=(goal.centreU-now.centreU)*slow;
   now.footV+=(goal.footV-now.footV)*quick;
   now.height+=(goal.height-now.height)*quick;
   const width=now.height*tex.image.displayWidth/tex.image.displayHeight;
   // From upstage the lens looks at the reverse of the flat. Turn that picture over
   // once more, so what the camera behind saw on its left is on the left again.
   mesh.scale.set(behind?-width:width,now.height,1);
   mesh.position.set((now.centreU-.5)*width,(now.footV-.5)*now.height,0);
   mesh.material.color.copy(player.material.color);
   mesh.material.opacity=player.material.opacity;
   mesh.userData.lit=cam.level*cam.level*(3-2*cam.level);
   return mesh
 }
 let synchronizedSource=null,locks=new WeakMap(),preferenceName='',fixed=false;
 function fixedFor(name){
   if(!name)return false;
   if(preferenceName!==name){
     preferenceName=name;
     let value;
     try{value=localStorage.getItem('live-stage.fixed-view.'+name)}catch{}
     fixed=value==='1'||value!=='0'&&/^warudo/i.test(name)
   }
   return fixed
 }
 function setFixed(name,enabled){
   if(!name||name.length>239)return false;
   try{localStorage.setItem('live-stage.fixed-view.'+name,enabled?'1':'0')}catch{return false}
   preferenceName='';locks=new WeakMap();
   if(typeof dirty==='boolean')dirty=true;
   return true
 }
 function isFixed(){
   const input=window.PerformerSource;
   return !!input?.externalSpout&&fixedFor(input.getSpoutInput().name)
 }
 // A monitor render cannot start, extend or re-arm an on-air take. Both
 // sides of a dissolve stay on air until the outgoing one actually leaves.
 let frameNo=0,onAir=true;
 function programPass(active,begin=false){
   if(begin)frameNo++;
   onAir=active
 }
 function fitLens(a,view,confine){
   const p=fixedLens(a,view);
   if(!confine||p.emptyStage)return p;
   const fits=q=>!q.emptyStage&&!!q.house===!!p.house&&Math.abs(p.yaw-q.yaw)<.00001&&Math.abs(p.elev-q.elev)<.00001;
   const full=confine(p);
   if(fits(full)||full.emptyStage)return full;
   // Hit the aisle or the rake? Move the eye along its ray. A venue
   // angle cap never fits a wider physical camera, even at minimum throw.
   const tryAt=d=>confine({...p,d,h:p.fixedFocal?p.h*d/p.d:p.h});
   let lo=Math.min(p.d,1.5),hi=p.d,best=tryAt(lo);
   if(!fits(best))return {...full,emptyStage:true};
   for(let i=0;i<9;i++){
     const d=(lo+hi)/2,q=tryAt(d);
     if(fits(q)){best=q;lo=d}else hi=d
   }
   return best
 }
 function select(a,talk,confine){
   if(a.emptyStage)return null;
   if(synchronizedSource){
     const input=window.PerformerSource;
     if(!input||input.externalSpout||!/^VTubeStudioSpout\d*$/i.test(input.getState?.()?.sender||''))
       return {pose:a,paired:true}
   }
   if(!isFixed())return null;
   const requested=a.house?'back':talk?null:a.view;
   const cam=cams[requested];
   if(!cam)return {pose:fitLens(a,null,confine)};
   const at=performance.now(),age=at-cam.lastAt;
   cam.usedAt=at;
   if(cam.wanted)pace(cam,true);
   const fresh=!!cam.tex&&!!cam.fixedFit&&age<fadeAfterMs;
   const key=a.take||cam;
   let take=onAir&&locks.get(key);
   if(!take||take.requested!==requested||take.frame<frameNo-1||!frameNo&&at-take.at>staleMs){
     take={requested};
     if(onAir)locks.set(key,take)
   }
   take.at=at;take.frame=frameNo;
   const candidate=fresh?fitLens(a,requested,confine):null;
   selectTake(take,requested,fresh&&!candidate.emptyStage,cam.generation);
   const pose=take.view?candidate||fitLens(a,take.view,confine):fitLens(a,null,confine);
   if(take.lost)pose.emptyStage=true;
   return {pose,cam:take.view&&!take.lost?cam:null,opacity:clamp((fadeAfterMs-age)/260,0,1)}
 }
 // Paired renderers supply one already projected, unmirrored frame per
 // render pass, including each split column and both sides of transitions.
 // The caller owns the texture. No cached frame is substituted on a miss.
 function pair(a,time){
   const sample=cameraSample(a,time);
   let frame;
   try{frame=synchronizedSource(sample)}catch{return null}
   return matchesFrame(sample,frame)&&frame.texture?.isTexture&&frame.texture.image?frame:null
 }
 const projected={front:{view:'front',tex:null},back:{view:'back',tex:null}};
 const centre=[0,0,0];
 function project(binding,cast,a){
   if(a.emptyStage||!player.visible||!player.material.map)return null;
   const {cam,frame}=binding;
   const source=projected[a.house?'back':'front'];
   const tex=binding.paired?frame?.texture:cam?cam.tex:player.material.map;
   if(!tex?.isTexture||!tex.image)return null;
   if(source.mesh?.parent!==cast)build(source,cast);
   const mesh=source.mesh,fit=cam?.fixedFit;
   const height=frame?.planeHeight??fit?.height??player.geometry.parameters.height*player.scale.y;
   const width=cam||frame?height*(tex.image.displayWidth||tex.image.width)/(tex.image.displayHeight||tex.image.height):
     player.geometry.parameters.width*player.scale.x;
   if(!(width>0&&height>0&&Number.isFinite(width)))return null;
   if(mesh.material.map!==tex){
     if(!mesh.material.map)mesh.material.needsUpdate=true;
     mesh.material.map=tex
   }
   const root=frame?.position||centre;
   const u=frame?(frame.footU??.5):(fit?.centreU??(.5-player.position.x/width));
   const v=frame?.footV??(fit?.footV??(.5+player.position.y/height));
   // Only the projection surface uses the lens basis. Translate the root in
   // world axes AFTER the pivot offset, so a step never orbits the stage.
   mesh.rotation.set(-a.elev,a.yaw+(a.house?Math.PI:0),0,'YXZ');
   mesh.scale.set(width,height,1);
   mesh.position.set((.5-u)*width,(v-.5)*height,0).applyQuaternion(mesh.quaternion);
   mesh.position.x+=root[0];mesh.position.y+=root[1];mesh.position.z+=root[2];
   mesh.material.color.copy(player.material.color);
   mesh.material.opacity=player.material.opacity*(cam?binding.opacity:1);
   mesh.userData.lit=1;
   // All live views share one floor reference. A 2D sender cannot tell
   // a lateral step from a change in depth. Only paired motion has world Z.
   const feet=!frame&&window.PerformerSource?.getBounds?.()?.footU;
   const floor=Number.isFinite(feet)?player.position.x+(feet-.5)*player.geometry.parameters.width*player.scale.x:0;
   mesh.userData.floorX=root[0]+floor;
   mesh.userData.floorZ=root[2];
   mesh.userData.lift=root[1];
   mesh.userData.bodyYaw=Number.isFinite(frame?.bodyYaw)?frame.bodyYaw*degree:0;
   return mesh
 }
 function show(mesh){
   if(shown===mesh)return;
   hide();
   shown=mesh;mesh.visible=true;player.visible=false
 }
 function hide(){
   if(!shown)return;
   shown.visible=false;shown=null;
   player.visible=!!player.material.map
 }
 const cams={};
 for(const view of views){
   const key='live-stage.'+view+'-sender';
   let name='';
   try{name=localStorage.getItem(key)||''}catch{}
   cams[view]={view,key,name,wanted:false,streamId:null,live:false,status:'off',tex:null,mesh:null,seq:null,frameSize:'',
     generation:0,fixedFit:null,lastAt:0,startedAt:0,usedAt:-1e9,easedAt:0,level:0,levelAt:0,seen:null,heights:[],goal:null,
     now:{height:0,footV:0,centreU:.5},takes:new WeakMap()}
 }
 const all=fn=>views.forEach(view=>fn(cams[view]));
 addEventListener('message',e=>{
   const m=e.data;
   if(e.source!==window||e.origin!==location.origin||m?.type!=='elitesand-view-frame'||!(m.frame instanceof VideoFrame))return;
   if(views.includes(m.view))accept(cams[m.view],m);
   else m.frame.close()
 });
 const surface=document.getElementById('stage');
 surface?.addEventListener('webglcontextlost',()=>{lost=true;all(sync)});
 surface?.addEventListener('webglcontextrestored',()=>{lost=false});
 addEventListener('stage-surface-replaced',()=>{
   lost=false;
   const next=document.getElementById('stage');
   if(next===surface)return;
   next?.addEventListener('webglcontextlost',()=>{lost=true;all(sync)});
   next?.addEventListener('webglcontextrestored',()=>{lost=false})
 });
 addEventListener('pagehide',e=>{
   if(e.persisted)return;
   clearInterval(timer);
   all(cam=>{if(cam.wanted){cam.wanted=false;disconnect(cam)}})
 });
 const timer=setInterval(()=>all(sync),200);
 window.ViewCameras={
   views,pick:pickView,pose,show,hide,select,pair,project,programPass,fixedFor,setFixed,isFixed,
   setSynchronizedSource(fn){
     if(fn!==null&&typeof fn!=='function')throw TypeError('Expected a frame provider or null');
     if(fn===synchronizedSource)return;
     synchronizedSource=fn;
     locks=new WeakMap()
   },
   sender:view=>cams[view].name,
   setSender(view,value){
     const cam=cams[view],next=typeof value==='string'&&value.length<=239?value:'';
     try{if(next)localStorage.setItem(cam.key,next);else localStorage.removeItem(cam.key)}catch{return false}
     if(next===cam.name)return true;
     cam.name=next;
     if(cam.wanted){cam.wanted=false;disconnect(cam)}
     sync(cam);
     return true
   },
   getState(view){
     const {name,status,live,tex,seq,frameSize,lastAt,now,level}=cams[view];
     return {sender:name,status,live,ready:!!tex,seq,size:frameSize,ageMs:lastAt?Math.round(performance.now()-lastAt):null,
       height:now.height,centreU:now.centreU,level,shown:!!shown&&(shown===cams[view].mesh||!!tex&&shown.material.map===tex)}
   }
 }
})();
