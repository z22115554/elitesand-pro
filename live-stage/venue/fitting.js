'use strict';
// Private calibration scene. No access to the programme texture or performer.
window.StageFitting=(()=>{
 const T=THREE,V=(...p)=>new T.Vector3(...p),F=StageFixtures;
 function frame(cfg,scene,cam,crop){
   const [height,y,yaw,d]=crop,spin=yaw*Math.PI/180;
   cam.position.set(Math.sin(spin)*d,y+.04*d,Math.cos(spin)*d);
   cam.fov=2*Math.atan(height/(2*d))*180/Math.PI;
   cam.lookAt(0,y,0);cam.updateProjectionMatrix();cam.updateMatrixWorld()
 }
 function check(m){
   // Directional clearance measured in the actual model, with the singer
   // at the calibrated origin. Ignore loose lighting and authored LED planes.
   const cast=new T.Raycaster(),p=V(0,1.36,0),limits=[];
   cast.near=.02;cast.far=22;
   for(const yaw of [-42,-28,-14,0,14,28,42]){
     const r=yaw*Math.PI/180;
     cast.set(p,V(Math.sin(r),.06,Math.cos(r)).normalize());
     const h=cast.intersectObjects(m.actors,false)[0];
     limits.push(h?Math.max(.1,h.distance-.35):20)
   }
   let bound=3;
   if(limits[3]<2.2)throw Error('歌手前方有遮擋，請調整站位或朝向');
   while(bound>0&&Math.min(...limits.slice(3-bound,4+bound))<2.6)bound--;
   const reach=Math.max(2,Math.min(...limits.slice(3-bound,4+bound)));
   return {angle:bound*14,reach}
 }
 function open(canvas,m,changed){
   const gpu=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'low-power'});
   gpu.setSize(880,495,false);gpu.outputColorSpace=T.SRGBColorSpace;
   gpu.toneMapping=T.ACESFilmicToneMapping;gpu.toneMappingExposure=1.2;
   const room=new T.Scene(),camera=new T.PerspectiveCamera(46,16/9,.025,250);
   room.background=new T.Color(0x060818);
   const light=new T.DirectionalLight(0xffe1b8,1.9);light.position.set(3,6,3);
   room.add(new T.HemisphereLight(0xfff2ff,0x8491ce,1.28),light);
   // A two-metre focus mark, visible only on the fitting monitor.
   const mark=new T.Group(),mat=new T.MeshBasicMaterial({color:0xffdc86,transparent:true,opacity:.72});
   const post=new T.Mesh(new T.CylinderGeometry(.011,.011,2,8),mat);
   post.position.y=1;mark.add(post);
   for(const [y,r] of [[0,.37],[1.48,.17],[2,.12]]){
     const rim=new T.Mesh(new T.TorusGeometry(r,.015,8,44),mat);
     rim.position.y=y+.021;rim.rotation.x=Math.PI/2;mark.add(rim)
   }
   room.add(mark);
   let rig,tool='view',start=0,loop=0,angle=0,range=1,drag=null,elapsed=0,solo=-1,dirty=true,last=-1;
   const wide=()=>[8.65*range,2.9,angle,15*range];
   let seats,house,warming,until=0;
   // Link programs in parallel without blocking the on-air loop. Closing
   // the private monitor cancels polling without touching the live renderer.
   function warm(){
     warming=null;
     if(!gpu.extensions.has('KHR_parallel_shader_compile'))return;
     const materials=gpu.compile(room,camera);
     warming=Array.from(materials,m=>gpu.properties.get(m).currentProgram).filter(Boolean);
     gpu.getContext().flush();until=performance.now()+3500
   }
   function detach(){
     if(!seats)return;
     seats.dispose();
     house.removeFromParent();
     house.traverse(o=>{o.geometry?.dispose();o.material?.dispose()});
     if(window.LiveHall)LiveHall.register('fitting',null);else delete HouseCrowd.halls.fitting;
     seats=house=null
   }
   function rebuild(){
     rig?.release();F.align(m,m.config);
     if(!m.config.hall)detach();
     else if(!seats&&window.HouseCrowd){
       const plan={edge:5,head:.1,bow:.006};
       if(window.LiveHall)LiveHall.register('fitting',plan);else HouseCrowd.halls.fitting=plan;
       let seed=202701;
       house=new T.Group();room.add(house);
       seats=HouseCrowd.build(house,'fitting',()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),true)
     }
     rig=StageFixtureLight.create(m);room.add(rig.root);
     rig.draw(0,null,1,solo,true);
     warm();dirty=true
   }
   function paint(time){
     loop=requestAnimationFrame(paint);
     if(document.hidden||(!dirty&&time-last<50))return;
     if(warming&&time<until&&warming.some(p=>p.program&&!p.isReady()))return;
     warming=null;last=time;dirty=false;
     const t=time/1000;elapsed=start?t-start:0;
     const crop=!start?wide():elapsed<2?[1.45,1.48,0,4]:elapsed<4?[2.66,1.08,-8,6.5]:
       elapsed<8?[9-(elapsed-4)*1.42,2.2-(elapsed-4)*.23,(elapsed-6)*10,16-(elapsed-4)*2.4]:wide();
     if(elapsed>=10){start=0;changed('end')}
     mark.visible=!start||elapsed<8;
     frame(m.config,room,camera,crop);
     seats?.preview(t,camera);
     rig.draw(t,null,1,solo,true);
     gpu.render(room,camera)
   }
   const mouse=new AbortController(),watch=(type,fn)=>canvas.addEventListener(type,fn,{signal:mouse.signal});
   watch('wheel',e=>{e.preventDefault();range=Math.max(.22,Math.min(4,range*Math.exp(e.deltaY*.001)));start=0});
   watch('pointerdown',e=>{drag={x:e.clientX,angle};canvas.setPointerCapture(e.pointerId)});
   watch('pointermove',e=>{if(drag&&tool==='view'){angle=drag.angle+(e.clientX-drag.x)*.22;start=0}});
   watch('pointercancel',()=>drag=null);
   watch('pointerup',e=>{
     if(!drag)return;
     drag=null;
     if(tool==='view'||start)return;
     const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
     ray.setFromCamera({x:(e.clientX-r.x)*2/r.width-1,y:1-(e.clientY-r.y)*2/r.height},camera);
     const hit=ray.intersectObject(m.root,true)[0];
     if(!hit)return changed('miss');
     const p=m.offset.worldToLocal(hit.point.clone());
     if(tool==='floor')m.config.floor=p.toArray();
     if(tool==='detail')m.config.detail=p.toArray();
     if(tool==='front'){
       p.sub(V(...m.config.floor));
       if(Math.hypot(p.x,p.z)<.001)return changed('miss');
       m.config.yaw=-Math.atan2(p.x,p.z)*180/Math.PI
     }
     if(tool==='screen'){
       const i=m.candidates.indexOf(hit.object);
       if(i<0)return changed('uv');
       m.config.screen=i
     }
     rebuild();changed('picked')
   });
   rebuild();loop=requestAnimationFrame(paint);
   return {
     aim:key=>{tool=key;start=0;canvas.style.cursor=key==='view'?'grab':'crosshair'},
     trial(){if(start){start=0;return false}start=performance.now()/1000;angle=0;range=1;return true},
     channels:()=>rig.control.lampKeys.slice(),solo:n=>solo=n,reset:()=>{angle=0;range=1;start=0},rebuild,
     photo(){
       if(gpu.getContext().isContextLost())throw Error('舞台載入失敗');
       const c=document.createElement('canvas');c.width=240;c.height=135;
       const previous=mark.visible;mark.visible=false;
       frame(m.config,room,camera,[8,2.7,0,14]);gpu.render(room,camera);
       c.getContext('2d').drawImage(canvas,0,0,240,135);mark.visible=previous;
       return c.toDataURL('image/jpeg',.82)
     },
     close(){
       mouse.abort();cancelAnimationFrame(loop);detach();rig.release();mat.dispose();
       mark.children.forEach(c=>c.geometry.dispose());
       gpu.dispose();gpu.forceContextLoss();canvas.replaceWith(canvas.cloneNode())
     }
   }
 }
 return {open,check}
})();
