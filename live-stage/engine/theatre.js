'use strict';
const T=THREE,$=id=>document.getElementById(id);
const {sin,cos,PI,abs,sqrt,exp,pow,hypot}=Math,tau=PI*2,rad=PI/180;
const W=params.get('width')==='1920'?1920:params.has('lite')?768:1280,H=Math.round(W*9/16),ratio=W/H;
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x)),mix=(a,b,k)=>a+(b-a)*k;
const blend=(a,b,k)=>a.map((n,i)=>mix(n,b[i],k)),mul=(a,k)=>a.map(n=>n*k);
function smooth(a,b,x){x=clamp((x-a)/(b-a));return x*x*(3-2*x)}
function paper(w,h){let el=document.createElement('canvas');el.width=w;el.height=h;return el.getContext('2d')}
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Zaxis=V(0,0,1),Yaxis=V(0,1,0);
function stageRenderer(surface){
 const r=new T.WebGLRenderer({canvas:surface,alpha:true,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
 r.setSize(W,H,false);r.autoClear=false;r.outputColorSpace=T.LinearSRGBColorSpace;
 return r
}
let canvas=$('stage'),renderer=stageRenderer(canvas),gl=renderer.getContext();
const environment=new T.Scene(),lens=new T.PerspectiveCamera(45,ratio,.06,130);
const ctx=paper(W,H);
// Scene light is linear and unclamped until the grade, so stacked haze keeps its
// hue instead of burning to paper white. GPUs without float targets keep 8 bits.
const hdrType=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')?T.HalfFloatType:T.UnsignedByteType;
const rt=(f,s=0,depth=true,type=hdrType)=>new T.WebGLRenderTarget(Math.round(W*f),Math.round(H*f),{samples:s,depthBuffer:depth,type});
const isLite=params.has('lite');
const mirror=rt(.57,0,true,T.UnsignedByteType),image=rt(1,isLite?0:Math.min(4,renderer.capabilities.maxSamples)),bloom=rt(.3,0,false),blur=rt(.3,0,false),bloomWideA=isLite?null:rt(.12,0,false),bloomWideB=isLite?null:rt(.12,0,false);
// Resolve scene depth with the colour target so focus also follows live seek and cut changes.
image.depthTexture=new T.DepthTexture(W,H,T.UnsignedIntType);
const blackTex=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
blackTex.minFilter=T.NearestFilter;blackTex.magFilter=T.NearestFilter;blackTex.generateMipmaps=false;blackTex.needsUpdate=true;
function texture(source){
 const o=new T.CanvasTexture(source);o.colorSpace=T.NoColorSpace;o.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return o
}
const env={pixel:[1/W,1/H],ratio,R:[1,0,0],U:[0,1,0],N:[0,0,1],eye:[0,0,0],
 coolTint:[0,0,0],hotTint:[0,0,0],zenith:[0,0,0],air:[0,0,0],haze:[0,0,0],rock:[0,0,0],sunlight:[0,0,0],
 skyMix:[0,0,0,0],skyBody:[0,0,0,0],groundMix:[0,0,0,0]};
const postLens=new T.OrthographicCamera(-1,1,1,-1,.01,2);
function pass(src){
 const attrs={};for(const [,names] of (uniforms+src).matchAll(/uniform \w+ ([\w,]+);/g))for(let key of names.split(','))attrs[key]={value:null};
 const mat=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:'precision highp float;\n'+flatV,fragmentShader:'precision highp float;\n'+uniforms+src,uniforms:attrs,depthTest:false,depthWrite:false});
 const obj=new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(new Float32Array(9),3)),mat);
 obj.frustumCulled=false;
 function draw(target,args,background=false){
    for(let key in attrs)attrs[key].value=args[key]??env[key]??0;
    if(background){
      // Draw the same full-screen triangle in the same MSAA render pass, after
      // the opaque set and before anything see-through. It sits on the far plane,
      // so the sky and floor are only shaded where the set leaves them in view.
      if(!obj.parent){
        const group=new T.Group();
        group.renderOrder=1000000;obj.renderOrder=1000000;
        group.add(obj);environment.add(group)
      }
      mat.depthTest=true;
      obj.visible=true;
      return obj
    }
    mat.depthTest=false;
    renderer.setRenderTarget(target);renderer.render(obj,postLens);
 }
 draw.prepare=materials=>{
   renderer.compile(obj,postLens);
   materials?.add(mat)
 };
 draw.dispose=()=>{obj.geometry.dispose();mat.dispose()};
 return draw
}
const water=pass(waterF),filterGlow=pass(bloomF),grade=pass(gradeF);
const lampBokeh=pass(lampBokehF),enlargePass=pass(enlargeF),sharpenPass=pass(sharpenF);
// Only performance mode uses these two. Three allocates them on first use.
const lowPicture=rt(1,0,false),fullPicture=rt(1,0,false,T.UnsignedByteType);
let scenery,world,atlas,player,cast,airFX,lettering,headline,lights,inkA,inkB,animated=[],reusable=[],marks=[],wordKey='',mapped=new Map();
const camera=t=>motionAt(track,t);
// Rapid venue changes can retire a program before parallel linking finishes.
// Chromium still checks its status. Keep only those materials until Three's
// non-blocking completion check succeeds. The next scene can build at once.
function retireMaterials(materials){
 const owner=renderer.properties;
 function collect(){
   const active=owner===renderer.properties&&!gl.isContextLost();
   for(const material of materials){
     const programs=active&&owner.has(material)&&owner.get(material).programs;
     let pending=false;
     if(programs)for(const program of programs.values()){
       if(program.program&&program.isReady()===false){pending=true;break}
     }
     if(pending)continue;
     materials.delete(material);
     material.dispose()
   }
   if(materials.size)setTimeout(collect,16)
 }
 collect()
}
function cleanup(set){
 if(!set)return;
 const materials=new Set(),geos=new Set();
 set.traverse(o=>{
   if(o.geometry)geos.add(o.geometry);
   if(Array.isArray(o.material)){for(const m of o.material)if(m)materials.add(m)}
   else if(o.material)materials.add(o.material);
   if(o.isInstancedMesh)o.dispose()
 });
 retireMaterials(materials);
 for(const g of geos)g.dispose();
 set.removeFromParent()
}
function releaseScenery(){
 globalThis.StageLibrary?.release(scenery);
 cleanup(scenery);for(let map of mapped.values())map.dispose();mapped.clear();
 for(const a of reusable)a.dispose();reusable=[];animated=[];marks=[];
 singerLighting.stage=null;scenery=null;
}
// The 3D surface is shared by every venue. Keep the last complete programme
// on air while it is unavailable, including when the transport is paused.
const stageOutput=(()=>{
 // The small operator pictures never feed a take. Keep their depth and MSAA
 // separate so switching between PVW and programme cannot resize either.
 let monitorTarget=null;
 function monitorSurface(){
  if(!monitorTarget){
    monitorTarget=rt(.5,Math.min(2,renderer.capabilities.maxSamples));
    monitorTarget.depthTexture=new T.DepthTexture(monitorTarget.width,monitorTarget.height,T.UnsignedIntType)
  }
  return monitorTarget
 }
 let lost=false,waiting=false,verify=false,replaced=false,fetching=false,reason='',timer,misses=0;
 let probe,pendingProbe,awaitActor=false,actorHint,linking;
 function cancelProbe(){
   const pending=pendingProbe;pendingProbe=null;
   if(pending&&pending.gl===gl&&!gl.isContextLost())gl.deleteSync(pending.sync)
 }
 function report(event,why){
   window.StageDiagnostics?.report?.(event,{scene:track?.world?.scene,reason:why})
 }
 function bind(surface){
   surface.addEventListener('webglcontextlost',onLost);
   surface.addEventListener('webglcontextrestored',onRestore)
 }
 function releaseGPU(){
   cancelProbe();linking=null;
   // Remove dispose listeners while their original context is still current.
   // The shadow map is baked at construction and must be rendered again.
   releaseScenery();
   if(typeof LiveStages!=='undefined')LiveStages.releaseDepth?.(renderer);
   monitorTarget?.dispose();monitorTarget=null;
   for(const item of [mirror,image,bloom,blur,bloomWideA,bloomWideB,water,filterGlow,grade,lampBokeh,enlargePass,sharpenPass,lowPicture,fullPicture,blackTex])item?.dispose();
   player?.geometry.dispose();player?.material.dispose()
 }
 function holdActor(){
   awaitActor=awaitActor||!!player?.material.map?.userData.stageGPU;
   clearTimeout(actorHint);
 }
 function onLost(e){
   e.preventDefault();
   if(lost)return;
   lost=waiting=true;
   holdActor();
   report('scene-black','context-lost');
   clearTimeout(timer);timer=setTimeout(replace,1800);
   releaseGPU()
 }
 function onRestore(){
   if(!lost)return;
   clearTimeout(timer);
   lost=false;
   try{renderer.resetState();resume('context-restored')}
   catch(error){failed('recovery-failed',error)}
 }
 // Every live rebuild goes through requestVenue. Only its synchronous
 // commit may enter arrange; delayed mesh completions keep their generation.
 let committing=false;
 function commit(run){
   const prior=committing;committing=true;
   try{return run()}finally{committing=prior}
 }
 function requestVenue(place,apply,options){
   if(committing||!window.ready||!window.VenueChange?.select)return false;
   return window.VenueChange.select(place,(id,restore,job)=>commit(()=>{
     if(restore&&job.undo)return job.undo();
     if(!restore&&!job.undo&&typeof captureVenue==='function')job.undo=captureVenue();
     return apply(id)
   }),options)
 }
 function resume(why){
   reason=why;waiting=false;
   if(!player)return;
   if(awaitActor)actorHint=setTimeout(()=>{
     if(awaitActor)notice('舞台已重建，正在等候 VTS 角色。請確認 Spout2 連線。')
   },2500);
   // A lost context has no live surface to animate. The receiver holds
   // its last good picture until the replacement passes verification.
   commit(arrange);invalidate()
 }
 function stop(){
   waiting=true;report('scene-error','recovery-failed');
   window.VenueChange?.unavailable?.();
   notice('舞台畫面無法恢復，請重新開啟導播台')
 }
 // If the browser never restores WebGL, replace just the hidden drawing
 // surface once. Leave the desk, clock, live input and programme canvas intact.
 function replace(){
   if(replaced)return stop();
   replaced=true;
   try{
     const next=canvas.cloneNode(false),fresh=stageRenderer(next);
     if(!lost){
       // An empty frame or render error can replace a still-valid context.
       // Drain the live texture before the old renderer drops its listeners.
       holdActor();
       window.dispatchEvent(new Event('stage-surface-replacing'));
       releaseGPU();
     }
     canvas.removeEventListener('webglcontextlost',onLost);
     canvas.removeEventListener('webglcontextrestored',onRestore);
     renderer.dispose();
     canvas.replaceWith(next);
     canvas=next;renderer=fresh;gl=renderer.getContext();lost=false;
     bind(canvas);
     window.dispatchEvent(new Event('stage-surface-replaced'));
     resume('surface-replaced')
   }catch(error){console.error('Stage recovery',error);stop()}
 }
 function failed(why,error){
   cancelProbe();
   window.PerformerSource?.finishScene?.();
   if(error)console.error('Stage rendering',error);
   if(lost||gl.isContextLost())return;
   report(why==='empty-frame'?'scene-black':'scene-error',why);
   if(window.VenueChange?.staging&&window.VenueChange.failed()){
     verify=false;fetching=false;linking=null;return
   }
   waiting=true;
   clearTimeout(timer);timer=setTimeout(replace,0)
 }
 function begin(){
   cancelProbe();
   report('scene-start');
   if(lost||gl.isContextLost())return false;
   if(waiting&&replaced){clearTimeout(timer);waiting=false;replaced=false}
   if(waiting)return false;
   verify=true;misses=0;linking=null;
   window.PerformerSource?.prepareScene?.();
   return true
 }
 // Submit the expensive surfaces before building their geometry. Match the
 // coloured instance batch and plain meshes without uploading or drawing them.
 function primeSurfaces(batch,...plain){
   if(!verify||typeof program60==='undefined'||!program60||!renderer.extensions.has('KHR_parallel_shader_compile'))return;
   const group=new T.Group(),g=new T.BufferGeometry(),part=new T.InstancedMesh(g,batch,1);
   part.setColorAt(0,new T.Color());
   group.add(part,...plain.map(m=>new T.Mesh(g,m)));
   const until=performance.now()+3500;
   try{
     const materials=renderer.compile(group,lens,environment);
     const programs=Array.from(materials,m=>renderer.properties.get(m).currentProgram).filter(Boolean);
     gl.flush();
     linking={until,programs}
   }finally{part.dispose();g.dispose()}
 }
 // Procedural map shaders must link before their first offscreen draw too.
 // During a covered transition, drain these bakes one per frame before
 // checking the first programme picture. A replacement drops the queue.
 function deferMap(quad,camera,paint){
   if(!verify||!window.VenueChange?.staging||typeof program60==='undefined'||!program60||
      !renderer.extensions.has('KHR_parallel_shader_compile'))return false;
   const materials=renderer.compile(quad,camera);
   if(!linking)linking={programs:[],until:performance.now()+6500};
   for(const material of materials){
     const program=renderer.properties.get(material).currentProgram;
     if(program)linking.programs.push(program)
   }
   (linking.maps??=[]).push(paint);
   return true
 }
 // The sky is never drawn on some indoor sets. Queue it while the
 // outgoing stage is still playing, before drawing the first open set.
 function warmBackdrop(place){
   if(typeof program60==='undefined'||!program60||gl.isContextLost()||
      !renderer.extensions.has('KHR_parallel_shader_compile')||hasCyclorama(place)||!hasCyclorama())return;
   water.prepare();gl.flush()
 }
 function linkVenue(materials){
   // The courtyard's three heavy materials are submitted early. During
   // a covered change, wait for the remaining variants as well. Linking
   // starts while geometry is generated; do not charge that CPU time
   // against the driver's completion budget.
   if(!window.VenueChange?.staging)return;
   const programs=new Set(linking?.programs);
   for(const material of materials){
     const props=renderer.properties.get(material);
     // One material can have variants for both plain and instanced meshes.
     if(props.programs)for(const p of props.programs.values())programs.add(p);
     if(props.currentProgram)programs.add(props.currentProgram)
   }
   gl.flush();
   linking={programs:[...programs],maps:linking?.maps,until:performance.now()+6500,next:0}
 }
 function holding(){
   if(waiting||fetching||gl.isContextLost())return true;
   if(pendingProbe){
     // The 8x4 canvas holds the exact first camera, before the DSK. Let the
     // independent bridge continue while its GPU work retires. A slow driver
     // falls back to the normal checked read, never to an unchecked reveal.
     try{
       if(performance.now()<pendingProbe.until&&
          gl.getSyncParameter(pendingProbe.sync,gl.SYNC_STATUS)===gl.UNSIGNALED)return true;
       cancelProbe();
       checkProbe()
     }catch(error){failed('render-failed',error)}
     return true
   }
   // Keep processing input and desk commands while a cold driver links.
   // A replacement scene cancels the wait. Slow drivers fall back to drawing.
   if(verify&&linking){
     const start=performance.now();
     if(start<linking.until){
       // Three queries all active attributes and uniforms lazily. Do this
       // behind the bridge, a few milliseconds per frame, not in the first
       // live render. A context change or a newer venue drops this cursor.
       const {programs}=linking;
       let busy=programs.some(p=>p.program&&!p.isReady());
       if(!busy&&linking.next!=null){
         while(linking.next<programs.length){
           const p=programs[linking.next++];
           if(!p.program)continue;
           try{p.getUniforms()}
           catch(error){failed('build-failed',error);return true}
           if(performance.now()-start>=3){busy=true;break}
         }
       }
       if(busy){
         if(bus.blackRun?.to===0)bus.blackRun.start=nowSec();
         return true
       }
     }
     if(linking.maps?.length){
       try{linking.maps.shift()()}
       catch(error){failed('build-failed',error)}
       return true
     }
     linking=null
   }
   // An operator can still close to black while VTS starts. On the way
   // back, keep the current picture and start the fade with the first pose.
   if(window.PerformerSource?.holdingFirstFrame?.()&&!bus.ftb){
     if(bus.blackRun?.to===0)bus.blackRun.start=nowSec();
     return true
   }
   if(awaitActor){
     const source=window.PerformerSource?.getState();
     awaitActor=source?.mode==='spout'&&!source.ready&&!window.StageSafety?.covering();
     if(!awaitActor)clearTimeout(actorHint);
   }
   return awaitActor||!!(verify&&window.PerformerSource?.prepareScene?.())
 }
 function accept(frame){
   if(gl.isContextLost())return false;
   if(!verify)return true;
   if(pendingProbe)return false;
   // The final 3D pass always writes opaque alpha. Check the camera before
   // keys, FTB and captions. A true blackout is still a valid opaque frame.
   if(!probe){
     const el=document.createElement('canvas');el.width=8;el.height=4;
     probe=el.getContext('2d',{willReadFrequently:true})
   }
   probe.globalCompositeOperation='copy';probe.drawImage(frame,0,0,8,4);
   if(window.VenueChange?.coveredBuild&&gl.fenceSync){
     const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
     if(sync){
       pendingProbe={gl,sync,until:performance.now()+300};
       gl.flush();invalidate();return false
     }
   }
   return checkProbe()
 }
 function checkProbe(){
   const data=probe.getImageData(0,0,8,4).data;
   // An isolated opaque patch cannot certify a rebuilt venue. Check
   // every point in the existing probe without a second GPU readback.
   const full=window.VenueChange?.coveredBuild;
   const ready=full?data.every((v,i)=>i%4!==3||v>240):data.some((v,i)=>i%4===3&&v>240);
   if(!ready){
     if(++misses===1)invalidate();else failed('empty-frame');
     return false
   }
   verify=false;replaced=false;
   window.PerformerSource?.finishScene?.();
   window.VenueChange?.recovered?.();
   report('scene-ready');
   if(reason){report('scene-recovered',reason);reason=''}
   return true
 }
 bind(canvas);
 return {monitorSurface,requestVenue,begin,holding,accept,failed,primeSurfaces,deferMap,warmBackdrop,linkVenue,get verifying(){return verify},loading:on=>{fetching=on}}
})();
function arrange(){
 // Fail closed for a new or legacy caller that skipped the desk transaction.
 // Do this before touching world, importing a mesh or releasing any GPU state.
 if(stageOutput.requestVenue?.(track.world.scene,arrange,{force:true,from:world?.scene}))return;
 buildVenue()
}
function buildVenue(){
 world=track.world;
 if(StageMesh.pending(world.scene)){fetchModel(world.scene);return}
 const request=++modelRequest; // An already available venue now owns the output.
 stageOutput.loading(false);
 if(!stageOutput.begin())return;
 function build(){
   try{
     releaseScenery();
     const pieces=buildScenery(),slice=window.VenueChange?.coveredBuild;
     function advance(){
       if(request!==modelRequest||gl.isContextLost()||stageOutput.verifying===false){
         pieces?.return?.();return
       }
       try{
         const until=slice?performance.now()+9:Infinity;
         while(pieces?.next&&!pieces.next().done){
           if(slice&&performance.now()>=until){
             stageOutput.loading(true);
             requestAnimationFrame(advance);return
           }
         }
         stageOutput.loading(false);prepareStagePrograms();invalidate()
       }catch(error){stageOutput.loading(false);stageOutput.failed('build-failed',error)}
     }
     advance()
   }catch(error){stageOutput.failed('build-failed',error)}
 }
 // Allow the renderer to import every in-flight Spout texture BEFORE the
 // synchronous geometry build. Waiting at first draw alone strands the IPC
 // transfers and the host can reclaim a shared texture still in use.
 // Give the covered output a frame between planning and construction.
 if(!window.PerformerSource?.prepareScene?.()&&!window.VenueChange?.coveredBuild)return build();
 stageOutput.loading(true);
 const until=performance.now()+1800;
 requestAnimationFrame(function drained(){
   if(request!==modelRequest||gl.isContextLost())return;
   if(window.PerformerSource?.prepareScene?.()){
     if(performance.now()<until)return requestAnimationFrame(drained);
     stageOutput.loading(false);stageOutput.failed('build-failed');return
   }
   stageOutput.loading(false);build()
 })
}
// Queue the venue and its common post passes together while the desk is
// loading. Do not wait for linking, draw a preview or allocate another target.
// The renderer and the intermediate scene use the same linear colour space.
function prepareStagePrograms(){
 if(typeof program60==='undefined'||!program60||!renderer.extensions.has('KHR_parallel_shader_compile'))return;
 const opening=prepareStageEffects();
 // Scenery is already a child of the scene. Passing it as a second
 // light source doubles the light count and warms a different PBR shader.
 const materials=renderer.compile(environment,lens);
 // A GLB's stand-by poster and the programme wall use different shaders.
 // The first lyric can switch them after compile(), even during the reveal.
 const kit=scenery.userData?.stageKit;
 if(kit?.m.activeScreens.length&&showHasWall){
   buildWall();
   const panel=new T.Mesh(kit.m.activeScreens[0].geometry,kit.panels[0]);
   for(const mat of renderer.compile(panel,lens,environment))materials.add(mat)
 }
 // The sky only attaches to the scene at first draw. Track these passes
 // too, so their first getUniforms() cannot block the reveal.
 filterGlow.prepare(materials);
 grade.prepare(materials);
 if(!hasCyclorama())water.prepare(materials);
 if(globalThis.StageQuality?.sample().full===false){
   enlargePass.prepare(materials);sharpenPass.prepare(materials)
 }
 if(typeof stageOutput!=='undefined')stageOutput.linkVenue?.(materials);
 if(opening){
   // The venue owns this set. A cut or context replacement discards it
   // with the scenery, without a timer touching stale programs.
   const programs=lettering.pending=new Set();
   for(const material of materials){
     const program=renderer.properties.get(material).currentProgram;
     if(program)programs.add(program)
   }
 }
}
function hasCyclorama(scene=world.scene){return scene==='tidal'||scene==='celestia'||scene==='noel'}
// Each selection owns its completion, even when A → B → A shares one loader promise.
let modelRequest=0;
function fetchModel(scene){
 const request=++modelRequest;
 stageOutput.loading(true);
 return StageMesh.load(scene).then(()=>{
   if(request===modelRequest&&track.world.scene===scene){buildVenue();invalidate()}
 },error=>{
   if(request!==modelRequest||track.world.scene!==scene)return;
   stageOutput.loading(false);stageOutput.failed('model-failed',error)
 })
}
function buildScenery(){
 scenery=new T.Group();environment.add(scenery);
 inkA=tint(world.hue,.64,.83);inkB=tint(world.warm,.67,.92);
 environment.fog=new T.FogExp2(0x10101b,.015);
 if(LiveStages.has(world.scene))return assembleVenue();
 function* assembleVenue(){
   // A context loss or superseding request can cancel a sliced build
   // before the primed materials have become children of scenery.
   let primed,performance;
   function prime(...materials){
     primed=new Set(materials);stageOutput.primeSurfaces(...materials)
   }
   try{performance=yield* LiveStages.buildSteps(world.scene,scenery,renderer,prime,stageOutput.deferMap)}
   finally{if(!performance&&primed)retireMaterials(primed)}
   reusable.push(performance);
   singerLighting.stage=performance.lights;
   yield;
   if(world.scene!=='studio')polishedDeck();
   animated.push((t,a)=>performance.update(t,a.energy,!a.emptyStage,track.options.surface,frameLook?.intensity??1,singerLighting.cue));
   createDynamics();
   const crowd=HouseCrowd.build(scenery,world.scene,dice(world.seed^7041),isLite);
   if(crowd){reusable.push(crowd);animated.push(crowd.update);scenery.userData.house=crowd}
   return
 }
 atlas=workshop();reusable.push(atlas);
 environment.fog=new T.FogExp2(new T.Color(...mul(inkA,.28)),.044);
 construct();
}
// x material family, y gloss, z outer edge for open water, w outer edge for haze.
const decks={
 aurora:[0,0,0,23],philharmonic:[1,0,0,25],shore:[1,0,0,18],
 nocturne:[1,0,0,16],kagura:[1,0,0,21],lumen:[0,0,0,29],
 foundry:[0,0,0,22],abyss:[0,0,0,22],pocket:[0,0,0,20],noel:[1,0,0,22],celestia:[0,0,0,30]
};
const floorLighting={};
const indoorVenues=new Set(['philharmonic','nocturne','foundry','abyss','pocket']);
const daylightVenues=new Set(['lumen','pocket']);
const transitVenues=new Set(['metro','drive','platform']);
const surfaceReflect={dry:0,soft:.098,glass:.51};
const warmWhite=[1,.93,.77],daySkyTint=[.31,.66,.88],dayHorizonTint=[1,.788,.645];
const tmpEdge=[0,0,0],tmpShine=[0,0,0],tmpFogCol=[0,0,0];
const mix3=(out,a,b,k)=>{out[0]=a[0]+(b[0]-a[0])*k;out[1]=a[1]+(b[1]-a[1])*k;out[2]=a[2]+(b[2]-a[2])*k;return out};
const mul3=(out,a,k)=>{out[0]=a[0]*k;out[1]=a[1]*k;out[2]=a[2]*k;return out};
function tintInto(out,h,l=.63,s=.77){
 const a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return l-a*Math.max(-1,Math.min(k-3,9-k,1))};
 out[0]=f(0);out[1]=f(8);out[2]=f(4);return out
}
function lighting(a,t){
 const w=world,m=a.m,prev=track.moves[Math.max(0,a.i-1)];
 const k=smooth(0,.7,t-a.s),level=mix(prev.color,m.color,k);
 const pl=prev.local,ml=m.local;
 const vn=mix(Math.min(1,pl.night||0),Math.min(1,ml.night||0),k);
 const vd=mix(Math.min(1,pl.day||0),Math.min(1,ml.day||0),k);
 const vf=mix(Math.min(1,pl.fire||0),Math.min(1,ml.fire||0),k);
 const vw=mix(Math.min(1,pl.wet||0),Math.min(1,ml.wet||0),k);
 const vs=mix(Math.min(1,pl.sky||0),Math.min(1,ml.sky||0),k);
 const night=clamp(w.night-.1*level+.064*vn-.14*vd);
 tintInto(tmpShine,(w.hue+7*level+360)%360,.31+.27*(1-night),.83);
 const warm=clamp(w.heat*.76+.19*level+.21*vf-.13*vw);
 mix3(tmpEdge,inkB,warmWhite,.41);
 mix3(env.haze,tmpShine,tmpEdge,.26+.43*warm);
 mul3(env.haze,env.haze,.265+.48*(1-night));
 mix3(env.sunlight,tmpEdge,inkA,clamp(night*.24+.25*w.depth-.11*level));
 const indoor=indoorVenues.has(w.scene);
 const deck=decks[w.scene],kind=deck?deck[0]:0,gloss=deck?deck[1]:0,waterEdge=deck?deck[2]:0,fade=deck?deck[3]:22;
 const surf=surfaceReflect[track.options.surface],reflect=surf!==undefined?surf:gloss;
 const daylight=daylightVenues.has(w.scene);
 if(daylight){
   mix3(env.zenith,inkA,daySkyTint,.6);
   mix3(env.air,dayHorizonTint,inkB,.14);
   mix3(tmpFogCol,env.zenith,env.air,.52);
 }else{
   mul3(env.zenith,tmpShine,.061+.315*(1-night));
   mix3(env.air,tmpShine,tmpEdge,warm*.77);
   mul3(env.air,env.air,.286+.45*(1-night));
   mul3(tmpFogCol,env.haze,indoor?.24:.57);
 }
 mul3(env.rock,tmpShine,indoor?.048:.074);
 env.t=t;env.focus=2*a.d/a.h;env.distanceTo=a.d;env.fire=a.fire;env.kick=a.pulse;env.phase=a.phase;env.anchor=a.x;
 env.total=track.meta.duration;env.tempo=track.drive;env.mirror=1;env.footlights=floorLighting[w.scene]||0;
 env.coolTint=inkA;env.hotTint=inkB;
 const sm=env.skyMix;sm[0]=clamp(w.depth+.18*vs);sm[1]=w.cloud*.78;sm[2]=w.city;sm[3]=night;
 const sb=env.skyBody;sb[0]=w.slant*.59+.19;sb[1]=.205;sb[2]=indoor?0:daylight?.042:w.scene==='orrery'?.014:.055;sb[3]=.48-.43*w.depth;
 const gm=env.groundMix;gm[0]=kind;gm[1]=reflect;gm[2]=waterEdge;gm[3]=fade;
 env.motion=w.scene==='metro'?1:w.scene==='drive'?2:w.scene==='ruin'?3:w.scene==='sail'?4:0;
 environment.fog.color.setRGB(tmpFogCol[0],tmpFogCol[1],tmpFogCol[2]);
 environment.fog.density=LiveStages.has(world.scene)?.009:transitVenues.has(w.scene)?.019:indoor?.029:daylight?.033:.032;
 lights.rim.intensity=1.72+.44*level+.29*a.pulse;
 lights.key.position.set(3*sin(t*.1),6,3.7);
}
function computeBeamFlare(){
 // Use the active render camera, including manual moves and off-axis framing.
 return LiveLighting.computeBeamFlare(lens,window.stageBeams)
}
// Physical clearance inside enclosed venues so cameras never clip walls or ceilings.
const stageClearance={
 studio:[9,12,15],vermilion:[6.9,10.1,15],glacier:[7.45,8.1,15],tidal:[6.34,9.28,20.1],
 nocturne:[5.96,7.54,14],kagura:[4.22,4.75,14],lumen:[5.48,7.23,13.87],
 foundry:[7.61,8.1,15],abyss:[8.4,8.2,15],pocket:[6.3,6.75,14],noel:[7.4,9.8,15.5],
 celestia:[7.35,8.6,17]
};
const venueMargin=.96;
function cameraInVenue(pose,scene,orbit=false){
 const yawLimit=orbit?Math.PI:42*rad;
 if(abs(pose.yaw)>yawLimit)pose={...pose,yaw:clamp(pose.yaw,-yawLimit,yawLimit)};
 const local=globalThis.StageLibrary?.get(scene);
 if(local)pose=StageLibrary.constraint(pose,scene);
 if(globalThis.LiveHall?.enabled(scene))return LiveHall.confine(pose,scene);
 if(local)return pose;
 const limits=stageClearance[scene];
 if(pose.freeAim&&pose.target){
   // Limit the camera body inside the venue, never drag the aim back to the singer.
   const [top,side,depth]=limits||[14,16,24],{d,elev,yaw,target}=pose;
   const facing=pose.house?-1:1,run=facing*d*cos(elev);
   const offset=[run*sin(yaw),d*sin(elev),run*cos(yaw)];
   const tx=clamp(target[0]+offset[0],.24-side,side-.24)-offset[0];
   const ty=clamp(target[1]+offset[1],.14,top-.24)-offset[1];
   const tz=clamp(target[2]+offset[2],-depth+.24,depth-.24)-offset[2];
   return {...pose,y:ty,target:[tx,ty,tz]}
 }
 if(!limits||pose.emptyStage||pose.house)return pose;
 const {elev,yaw,y,d}=pose;
 const limit=Math.min((limits[0]-y)/Math.max(.01,sin(elev)),
   limits[1]/Math.max(.01,Math.abs(sin(yaw)*cos(elev))),limits[2]);
 const near=Math.max(1.5,limit-venueMargin);
 if(d<=near)return pose;
 const distance=near+venueMargin*(1-Math.exp(-(d-near)/venueMargin));
 return {...pose,d:distance,h:pose.fixedFocal?pose.h*distance/d:pose.h}
}
// Trace the reflected view ray into the billboard on polished decks. A
// feathered footprint and increasing roughness keep the image in the floor.
const _deckScale=V();
const glossVenueSet=new Set(['philharmonic','glacier','lumen','tidal','aurora','noel','celestia']);
function polishedDeck(){
 const inverse={value:new T.Matrix4()},strength={value:0};
 const shadowFoot={value:new T.Vector2()};
 const shadowAlpha={value:0},shadowDir={value:new T.Vector2(0,-1)},shadowYaw={value:new T.Vector2(1,0)},shadowLen={value:.75};
 const surface=new T.Mesh(new T.PlaneGeometry(3.6,4),new T.ShaderMaterial({
   transparent:true,depthWrite:false,uniforms:{face:{value:player.material.map},inverseSinger:inverse,strength},
   vertexShader:`varying vec3 floorPoint;void main(){
     vec4 p=modelMatrix*vec4(position,1.);floorPoint=p.xyz;
     gl_Position=projectionMatrix*viewMatrix*p;
   }`,
   fragmentShader:`varying vec3 floorPoint;
     uniform sampler2D face;uniform mat4 inverseSinger;uniform float strength;
     void main(){
       vec3 view=reflect(floorPoint-cameraPosition,vec3(0.,1.,0.));
       vec3 p=(inverseSinger*vec4(floorPoint,1.)).xyz;
       vec3 ray=mat3(inverseSinger)*view;
       if(ray.z>=-.001||p.z<0.)discard;
       vec2 uv=(p.xy-p.z*ray.xy/ray.z)+.5;
       if(min(uv.x,uv.y)<0.||max(uv.x,uv.y)>1.)discard;
       vec2 blur=vec2(.004,.001)*(.35+5.*uv.y);
       vec4 reflection=.36*texture2D(face,uv)+.16*(texture2D(face,uv+blur)+texture2D(face,uv-blur)
          +texture2D(face,uv+vec2(blur.x,-blur.y))+texture2D(face,uv+vec2(-blur.x,blur.y)));
       float falloff=1.-smoothstep(.08,1.,uv.y);
       gl_FragColor=vec4(reflection.rgb*.77,reflection.a*falloff*strength);
     }`
 }));
 surface.rotation.x=-Math.PI/2;surface.position.set(0,.011,1.5);
 surface.renderOrder=1;surface.visible=false;
 scenery.add(surface);
 // Soft directional contact shadow under the performer's feet on non-studio decks.
 const shadowMesh=new T.Mesh(new T.PlaneGeometry(3.4,3.8),new T.ShaderMaterial({
   transparent:true,depthWrite:false,
   uniforms:{alpha:shadowAlpha,lightDir:shadowDir,yawAxis:shadowYaw,shadowLen,shadowFoot},
   vertexShader:`varying vec2 floorXZ;uniform vec2 shadowFoot;void main(){
     vec4 p=modelMatrix*vec4(position,1.);floorXZ=p.xz-shadowFoot;
     gl_Position=projectionMatrix*viewMatrix*p;
   }`,
   fragmentShader:`varying vec2 floorXZ;
     uniform float alpha,shadowLen;uniform vec2 lightDir,yawAxis;
     void main(){
       vec2 yawPerp=vec2(-yawAxis.y,yawAxis.x);
       float cA=dot(floorXZ,yawAxis)/.37;
       float cB=dot(floorXZ,yawPerp)/.19;
       float sole=exp(-(cA*cA+cB*cB)*1.9);
       vec2 perpDir=vec2(-lightDir.y,lightDir.x);
       vec2 shift=floorXZ-lightDir*(.38*shadowLen);
       float sAlong=dot(shift,lightDir)/max(.32,.76*shadowLen);
       float sSide=dot(shift,perpDir)/.41;
       float castShade=exp(-(sAlong*sAlong+sSide*sSide)*1.45)*(1.-smoothstep(.15,1.25,dot(floorXZ,lightDir)));
       float a=clamp(sole*.56+castShade*.28,0.,.72)*alpha;
       if(a<.002)discard;
       gl_FragColor=vec4(.014,.011,.028,a);
     }`
 }));
 shadowMesh.rotation.x=-Math.PI/2;shadowMesh.position.set(0,.012,-.35);
 shadowMesh.renderOrder=2;shadowMesh.visible=false;
 scenery.add(shadowMesh);
 scenery.userData.floorEcho=(pose,cue,flat)=>{
   const mirrorMove=frameLook?.shot?.specialMove==='mirrorFloor';
   const showShadow=!!cue&&!pose.emptyStage&&player.visible;
   shadowMesh.visible=showShadow;
   if(showShadow){
     const kp=lights.key.position,kh=hypot(kp.x,kp.z);
     if(kh>.001)shadowDir.value.set(-kp.x/kh,-kp.z/kh);else shadowDir.value.set(0,-1);
     shadowLen.value=clamp(kh/Math.max(1.5,kp.y),.35,1.35);
     const {floorX=0,floorZ=0,lift=0,bodyYaw}=flat.userData;
     shadowFoot.value.set(floorX,floorZ);
     shadowMesh.position.set(floorX,.012,floorZ-.35);
     surface.position.set(floorX,.011,floorZ+1.5);
     const ry=bodyYaw??cast.rotation.y;
     shadowYaw.value.set(cos(ry),-sin(ry));
     shadowAlpha.value=flat.material.opacity*clamp(1-lift,0,1)*(1-.55*singerLighting.dark.value)*(mirrorMove?.72:1);
   }
   const glossVenue=glossVenueSet.has(world.scene);
   // A venue with a planar mirror already reflects the performer.
   surface.visible=showShadow&&!scenery.userData.mirrorActive?.()&&track.options.surface!=='dry'&&
     (mirrorMove?lens.position.y>2.2:lens.position.y>.35&&!cue.talk);
   if(!surface.visible)return;
   flat.updateWorldMatrix(true,false);
   surface.material.uniforms.face.value=flat.material.map;
   _deckScale.set(flat.geometry.parameters.width,flat.geometry.parameters.height,1);
   inverse.value.copy(flat.matrixWorld).scale(_deckScale).invert();
   const baseStrength=mirrorMove
     ? (track.options.surface==='glass'?.58:track.options.surface==='soft'?.27:.39)
     : (track.options.surface==='glass'?.34:track.options.surface==='soft'?.16:(glossVenue?.24:.17));
   const angleFade=mirrorMove?1:smooth(.35,1.35,lens.position.y);
   strength.value=player.material.opacity*baseStrength*angleFade;
 }
}
// The stage and the keyed performer sample exactly the same light records.
const singerLighting={
 stage:null,cue:null,dark:{value:0},blend:{value:0},
 lamps:{value:Array.from({length:6},()=>new T.Vector4())},
 aims:{value:Array.from({length:6},()=>new T.Vector4())},colors:{value:Array.from({length:6},()=>V())},
 left:{value:V()},right:{value:V()},wrapCool:{value:V()},wrapHot:{value:V()},wrapGain:{value:0},
 lowTint:{value:V(1,.39,.49)},
 key:{value:new T.Vector4()},follow:{value:new T.Vector4()},axis:{value:V()}
};
const _breakRimL=V(),_breakRimR=V();
let _breakRimReady=false;
function updateSinger(cue){
 const l=singerLighting,rig=l.stage,a=cue?.choreo;
 l.dark.value=cue?.dark??0;l.lowTint.value.set(1,.39,.49);
 l.blend.value=a&&rig?Math.max(.001,rig.showLight.value):0;
 if(!l.blend.value)return;
 const spot=scenery.userData.followSpot;
 if(!spot){l.blend.value=0;return}
 l.lamps.value=rig.src.value;l.aims.value=rig.dest.value;l.colors.value=rig.lightCol.value;
 l.follow.value.set(spot.origin.x,spot.origin.y,spot.origin.z,spot.power);
 l.axis.value.copy(spot.dir);
 const cfg=LiveStageDefaults.lighting;
 if(!_breakRimReady){
   _breakRimL.fromArray(cfg.optics.laserBreak.rimLeft);
   _breakRimR.fromArray(cfg.optics.laserBreak.rimRight);
   _breakRimReady=true;
 }
 const level=a.mode==='outro'?(a.performerFade??a.tailFade):1;
 l.key.value.set(a.key*level,a.frame.mix,a.rim*level,a.mode==='bridge'?cfg.performer.bridgeTint:0);
 l.left.value.fromArray(cue.rimLeft).lerp(_breakRimL,l.dark.value);
 l.right.value.fromArray(cue.rimRight).lerp(_breakRimR,l.dark.value);
 // Steady stage-colored ambient wrap for performer darks/edges (no beat strobe).
 const ct=env.coolTint,ht=env.hotTint,hz=env.haze;
 l.wrapCool.value.set(ct[0]*.65+hz[0]*.35,ct[1]*.65+hz[1]*.35,ct[2]*.65+hz[2]*.35);
 l.wrapHot.value.set(ht[0]*.6+hz[0]*.4,ht[1]*.6+hz[1]*.4,ht[2]*.6+hz[2]*.4);
 l.wrapGain.value=(frameLook?.talk?0:1)*level*(1-l.dark.value);
}
// In a picture taken from behind, stage left and stage right change sides.
function illuminateSinger(material,behind=false){
 material.onBeforeCompile=shader=>{
   const {blend,lamps,aims,colors,left,right,wrapCool,wrapHot,wrapGain,key,follow,axis,dark,lowTint}=singerLighting;
   const {performer, optics}=LiveStageDefaults.lighting;
   const cfg=optics.laserBreak;
   Object.assign(shader.uniforms,{liveWash:blend,liveOrigins:lamps,liveTargets:aims,liveColors:colors,
     liveDark:dark,lowTint,rimPort:behind?right:left,rimStarboard:behind?left:right,wrapCool,wrapHot,wrapGain,sectionKey:key,followSource:follow,followAxis:axis,
     followRGB:{value:V(...performer.followColour)},followRadius:{value:performer.followRadius},
     knee:{value:performer.knee},ceiling:{value:performer.ceiling},
     edgeWidth:{value:cfg.edgeWidth},silhouetteKey:{value:cfg.key}});
   shader.vertexShader='varying vec3 stagePosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n stagePosition=(modelMatrix*vec4(transformed,1.)).xyz;');
   shader.fragmentShader=`varying vec3 stagePosition;
     uniform float liveWash,liveDark,wrapGain,edgeWidth,silhouetteKey,knee,ceiling,followRadius;
     uniform vec3 lowTint,rimPort,rimStarboard,wrapCool,wrapHot,followAxis,followRGB;
     uniform vec4 sectionKey,followSource;
     uniform vec4 liveOrigins[6],liveTargets[6];
     uniform vec3 liveColors[6];\n`+shader.fragmentShader.replace('#include <map_fragment>',`
     #include <map_fragment>
     if(liveWash>0.){
       vec3 illumination=vec3(sectionKey.x)*mix(vec3(1.),vec3(.46,.76,1.5),sectionKey.w);
       vec3 p=stagePosition-followSource.xyz;
       float along=dot(p,followAxis),r=followRadius*max(.1,-along*followAxis.y/followSource.y);
       float spot=(1.-smoothstep(.38*r,r,length(p-along*followAxis)))*followSource.w;
       illumination+=spot*followRGB*(.055+.56*smoothstep(.65,1.52,stagePosition.y));
       for(int i=0;i<6;i++){
         vec3 axis=liveTargets[i].xyz-liveOrigins[i].xyz;
         vec3 q=stagePosition-liveOrigins[i].xyz;
         float h=dot(q,axis)/max(.0001,dot(axis,axis));
         vec3 offset=q-h*axis;
         float radius=max(.1,h*liveTargets[i].w);
         float falloff=(1.-smoothstep(.025,1.3,dot(offset,offset)/(radius*radius)))
                      *smoothstep(0.,.1,h)*(1.-smoothstep(1.02,1.22,h));
         illumination+=liveOrigins[i].w*liveColors[i]*falloff*sectionKey.y;
       }
       // C1 continuous soft shoulder, also for coincident beams during the hold.
       float headroom=ceiling-knee;
       illumination=min(illumination,vec3(knee))+headroom*(1.-exp(-max(illumination-knee,0.)/headroom));
       // Preserve colour in the high-albedo fabric and skin at convergence.
       vec3 high=max(diffuseColor.rgb*illumination-.79,0.);
       diffuseColor.rgb=min(diffuseColor.rgb*illumination,vec3(.79))+.21*(1.-exp(-high/.21));
       #ifdef USE_MAP
       vec2 du=vec2(edgeWidth,0.),dv=vec2(0.,edgeWidth*.565);
       float l=texture2D(map,vMapUv-du).a;
       float rSide=texture2D(map,vMapUv+du).a;
       float u=texture2D(map,vMapUv+dv).a;
       float b=texture2D(map,vMapUv-dv).a;
       float soft=texture2D(map,vMapUv-du*2.+dv).a*texture2D(map,vMapUv+du*2.+dv).a;
       float edge=smoothstep(.025,.86,diffuseColor.a-min(min(l,rSide),min(u,b)));
       float sideMix=smoothstep(-.57,.57,l-rSide);
       vec3 rim=mix(rimPort,rimStarboard,sideMix);
       // Subtle ambient stage wrap on darks and edges so skin tones stay clean.
       float baseLuma=dot(diffuseColor.rgb,vec3(.21,.72,.07));
       float darkMask=1.-smoothstep(.16,.62,baseLuma);
       float edgeWrap=clamp(edge*.7+(1.-soft)*.55,0.,1.);
       float floorBounce=(1.-smoothstep(0.,.92,stagePosition.y))*.45;
       vec3 wrapHue=mix(wrapCool,wrapHot,sideMix*.65+.15);
       vec3 ambientWrap=wrapHue*wrapGain*(darkMask*(.05+.10*edgeWrap)+floorBounce*.05*(1.-smoothstep(.42,.82,baseLuma)));
       vec3 low=diffuseColor.rgb*lowTint*silhouetteKey+vec3(.018,.009,.019);
       float hair=1.+.18*spot*smoothstep(1.1,1.8,stagePosition.y);
       diffuseColor.rgb=mix(diffuseColor.rgb+ambientWrap,low,liveDark)
          +rim*mix(sectionKey.z*hair,1.,liveDark)*(edge*.91+.16*(1.-soft));
       #endif
     }`);
 };
}
function render(t,a=camera(t),keyOnly=false,span=null,monitor=null){
 if(!frameLook?.talk)return renderStage(t,a,keyOnly,span,monitor);
 // The venue runs on the chat clock, or holds still with fixed lights. The performer
 // texture and downstream captions still receive live input and song time every frame.
 const gains=scenery.userData.lampGains,saved=gains?.slice();
 try{
   gains?.fill(frameLook.unlit&&track.world.scene!=='studio'?0:1);
   return renderStage(1+(frameLook.chat||0),{...a,i:0,s:0,m:track.moves[0],fire:0,pulse:0,energy:0,phase:0,lightSweep:0},keyOnly,null,monitor)
 }finally{
   if(saved)for(let i=0;i<saved.length;i++)gains[i]=saved[i]
 }
}
const waterArgs={screenTex:mirror.texture};
const glow1Args={screenTex:image.texture,threshold:.53,stepPx:[2.3/W,0]};
const glow2Args={screenTex:bloom.texture,threshold:0,stepPx:[0,4.5/H]};
const glow3Args={screenTex:blur.texture,threshold:0,stepPx:[9/W,0]};
const glow4Args={screenTex:bloom.texture,threshold:0,stepPx:[0,9/H]};
const wide1Args={screenTex:image.texture,threshold:.82,stepPx:[16/W,0]};
const wide2Args={screenTex:bloomWideA?bloomWideA.texture:blackTex,threshold:0,stepPx:[0,16/H]};
const wide3Args={screenTex:bloomWideB?bloomWideB.texture:blackTex,threshold:0,stepPx:[28/W,0]};
const wide4Args={screenTex:bloomWideA?bloomWideA.texture:blackTex,threshold:0,stepPx:[0,28/H]};
const lensPlanes=[0,0],flareShapeVec=[0,0,0];
const noFlare={gain:0,col:[1,1,1],pos:[.5,.5]};
const sweepFallbackCol=[1,.9,.72],sweepFallbackPos=[.5,.38];
const bokehArgs={screenTex:image.texture,sceneDepth:image.depthTexture,planes:lensPlanes,aperture:0,focusDist:0,bokehBoost:0};
const gradeArgs={screenTex:image.texture,flares:blur.texture,flaresWide:blackTex,sceneDepth:image.depthTexture,
 lampDisc:image.texture,planes:lensPlanes,aperture:0,focusDist:0,bokehBoost:0,lensTaps:16,grain:.006,studioWhite:0,mistGain:0,wideBloomGain:0,
 flareGain:0,flarePos:sweepFallbackPos,flareCol:sweepFallbackCol,flareShape:flareShapeVec,breakLevel:0};
const enlargeArgs={screenTex:lowPicture.texture},sharpenArgs={screenTex:fullPicture.texture,sharpness:.45,grain:.006};
// Performance mode draws and grades the 3D scene on a smaller raster with lighter edge
// smoothing, then enlarges it. Light, effects and layout stay. The captions are
// composited later at full size.
function fitQuality(){
 if(isLite)return true;
 const quality=globalThis.StageQuality?.sample(),full=quality?.full!==false,k=full?1:quality.scale;
 const w=Math.round(W*k),h=Math.round(H*k);
 if(image.width!==w){image.samples=Math.min(full?4:2,renderer.capabilities.maxSamples);image.setSize(w,h);lowPicture.setSize(w,h)}
 return full
}
// Split shots and the studio stand only copy a strip of each camera. Keep
// the original projection and full-sized targets. Allow room outside the
// strip for both horizontal bloom gathers, bilinear taps, DOF and upscaling.
function sceneStrip(span,aperture){
 const bloomReach=3.23*(wide1Args.stepPx[0]+wide3Args.stepPx[0])*W;
 const border=Math.max(bloomReach+48,5*aperture*H/720+16);
 const scale=image.width/W;
 const x=Math.max(0,Math.floor((span[0]-border)*scale));
 const end=Math.min(image.width,Math.ceil((span[1]+border)*scale));
 image.scissor.set(x,0,end-x,image.height);
 image.scissorTest=true
}
function renderStage(t,a,keyOnly,span,monitor=null){
 const sceneImage=monitor||image,fullQuality=!!monitor||fitQuality();
 const views=window.ViewCameras;
 const binding=views?.select?.(a,frameLook?.talk,p=>cameraInVenue(p,world.scene));
 a=binding&&!binding.paired?binding.pose:cameraInVenue(a,world.scene,!!binding?.paired);
 if(binding?.paired){
   binding.frame=views.pair(a,t);
   if(!binding.frame)a={...a,emptyStage:true}
 }
 const {yaw,elev,d,h,x,roll,y}=a;
 const tx=a.target?a.target[0]:0,ty=a.target?a.target[1]:y,tz=a.target?a.target[2]:0;
 // From upstage, looking past the singer at the house. The flat source shows its
 // reverse, which is the outline a person really has from behind.
 const facing=a.house?-1:1;
 lens.position.set(tx+facing*sin(yaw)*cos(elev)*d,ty+sin(elev)*d,tz+facing*cos(yaw)*cos(elev)*d);
 lens.fov=2*Math.atan(h/(2*d))/rad;lens.lookAt(tx,ty,tz);lens.rotateZ(roll);lens.updateMatrixWorld();
 lens.updateProjectionMatrix();lens.projectionMatrix.elements[8]=-x;lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
 const e=lens.matrixWorld.elements,lp=lens.position;
 const er=env.R,eu=env.U,en=env.N,ee=env.eye;
 er[0]=e[0];er[1]=e[1];er[2]=e[2];
 eu[0]=e[4];eu[1]=e[5];eu[2]=e[6];
 en[0]=e[8];en[1]=e[9];en[2]=e[10];
 ee[0]=lp.x;ee[1]=lp.y;ee[2]=lp.z;
 // The painted sky joins on the centre line. A quarter turn keeps the seam in the wings.
 if(a.house)for(const axis of [er,eu,en,ee]){const x=axis[0];axis[0]=axis[2];axis[2]=-x}
 lighting(a,t);
 if(binding||world.scene==='studio')cast.rotation.set(0,0,0);
 else cast.rotation.set(-elev*.56*facing,yaw,0,'YXZ');
 player.material.color.setRGB(.975+.025*a.fire,.961,.97-.049*a.fire);
 const cue=singerLighting.cue=LiveStages.has(world.scene)?LiveLighting.score(t,a,frameLook):null;
 if(!frameLook?.talk)globalThis.ProShow?.applyBanks(scenery,frameLook?.shot,t);
 if(cue&&a.bokehBoost>=1)cue.lightStudy=true;
 for(let i=0;i<animated.length;i++)animated[i](t,a);
 updateSinger(cue);
 // A 3D performer may send more cameras, with the real back and sides. The chat
 // camera keeps the picture that looks into the lens.
 window.ViewCameras?.hide();
 const angle=binding?views.project(binding,cast,a):
   a.view&&!a.emptyStage&&!frameLook?.talk&&!keyOnly&&views?.pose(a.view,cast,a.take)||null;
 if(binding&&!angle&&!a.emptyStage)a={...a,emptyStage:true};
 const foot=singerLighting.stage?.singerFoot?.value;
 if(foot){
   const {floorX=0,floorZ=0,lift=0}=angle?.userData||player.userData;
   foot.set(floorX,floorZ,a.emptyStage?0:clamp(1-lift,0,1)*(binding?angle.material.opacity:1))
 }
 if(a.house)scenery.userData.house?.backlight(singerLighting,angle?angle.userData.lit:0);
 if(keyOnly){
   renderer.setRenderTarget(null);renderer.setClearColor(0,0);renderer.clear();
   if(a.emptyStage)return;
   scenery.visible=false;
   if(angle)views.show(angle);
   try{renderer.render(environment,lens)}
   finally{scenery.visible=true;if(angle)views.hide()}
   return
 }
 scenery.userData.floorEcho?.(a,cue,angle||player);
 if(angle)window.ViewCameras.show(angle);
 const savedCast=cast.visible;
 if(a.emptyStage)cast.visible=false;
 scenery.userData.cameraEmpty=!!a.emptyStage;
 if(scenery.userData.sideEmpty)scenery.userData.sideEmpty.value=!!a.emptyStage;
 airFX.time0.value=t;airFX.height.value=sceneImage.height;airFX.power0.value=a.fire;
 airFX.mode.value=world.weather==='rain'?1:world.weather==='petal'?2:world.weather==='snow'?3:0;
 stageTypography(a,t);
 const gel=gels[frameLook?.light];
 lights.rim.color.set(gel||0xafd6ff);
 lights.key.color.set(frameLook?.light==='warm'?0xffbf83:frameLook?.light==='blue'?0xbddeff:0xffe1ae);
 if(frameLook?.light==='show')lights.rim.intensity+=.35+1.26*a.pulse;
 const venue=LiveStages.has(world.scene),singlePass=params.get('fps')==='60'&&venue;
 // Live venues supply their own floor reflections. The procedural background
 // used to sample an empty mirror, cleared at every camera change.
 waterArgs.screenTex=venue?blackTex:mirror.texture;
 if(!venue){
   renderer.setRenderTarget(mirror);renderer.setClearColor(0x000000,0);renderer.clear()
 }
 if(!venue&&(env.groundMix[1]>.001||env.groundMix[2]>0)){
    const bits=[lettering.round,lettering.tail,headline.mark,lettering.show].filter(Boolean),saved=bits.map(o=>o.visible);
    for(const o of bits)o.visible=false;
    environment.scale.y=-1;renderer.render(environment,lens);environment.scale.y=1;
    bits.forEach((o,i)=>o.visible=saved[i]);
 }
 if(scenery.userData.mirrorPass){
   const words=[lettering?.round,lettering?.tail,headline?.mark,lettering?.show].filter(Boolean);
   scenery.userData.mirrorPass(environment,lens,words)
 }
 let backdrop,foreground;
 try{
   if(span)sceneStrip(span,a.aperture??3.7);
   renderer.setRenderTarget(sceneImage);
   // The indoor TIDAL truss has an open back. Keep the dark cyclorama.
   // An indoor house seen from on stage closes the view in the same way.
   if(hasCyclorama()||globalThis.StageLibrary?.get(world.scene)||a.house&&scenery.userData.house?.indoors){
     renderer.setClearColor(0x030516,1);renderer.clear();renderer.setClearColor(0,0)
   }else{
     renderer.setClearColor(0,0);renderer.clear();backdrop=water(sceneImage,waterArgs,singlePass)
   }
   scenery.userData.studioWipe?.(lens,t,a);
   if(a.foreground)foreground=globalThis.ConcertLenses?.foreground(scenery,a);
   renderer.render(environment,lens)
 }
 finally{
   if(span){image.scissorTest=false;image.scissor.set(0,0,image.width,image.height)}
   if(foreground)foreground.visible=false;
   if(backdrop)backdrop.visible=false;
   cast.visible=savedCast;
   if(angle)window.ViewCameras.hide()
 }
 const studioWhite=world.scene==='studio'?1:0;
 const fxLevel=(typeof opts!=='undefined'&&opts)?opts.fx:1;
 const useWideBloom=!studioWhite&&!isLite&&fxLevel!==0&&bloomWideA&&bloomWideB;
 glow1Args.screenTex=wide1Args.screenTex=bokehArgs.screenTex=gradeArgs.screenTex=sceneImage.texture;
 bokehArgs.sceneDepth=gradeArgs.sceneDepth=sceneImage.depthTexture;
 glow1Args.threshold=studioWhite?.985:.53;
 filterGlow(bloom,glow1Args);
 filterGlow(blur,glow2Args);
 filterGlow(bloom,glow3Args);
 filterGlow(blur,glow4Args);
 if(useWideBloom){
   filterGlow(bloomWideA,wide1Args);
   filterGlow(bloomWideB,wide2Args);
   filterGlow(bloomWideA,wide3Args);
   filterGlow(bloomWideB,wide4Args);
 }
 // Caption graphics are keyed downstream, once per output frame.
 const beamFlare=frameLook?.talk?noFlare:computeBeamFlare(),optics=LiveStageDefaults.lighting.optics.flare;
 const lightSweep=a.lightSweep||0,useBeam=beamFlare.gain>=lightSweep;
 sweepFallbackPos[0]=.2+.6*smooth(0,1,(t%6)/6);
 const sweepGain=useBeam?beamFlare.gain:lightSweep;
 const sweepCol=useBeam?beamFlare.col:sweepFallbackCol;
 const sweepPos=useBeam?beamFlare.pos:sweepFallbackPos;
 // Low-res preview only pays for DOF on a lens explicitly pulling focus.
 const autoAp=isLite?0:Math.min(3.7,1.26+2.4/h);
 const ap=a.aperture??autoAp;
 const fDist=a.focusDist!=null&&a.focusDist>0?a.focusDist:a.d;
 const bBoost=a.bokehBoost!=null?a.bokehBoost:(ap>4.2?.85:.35);
 const lampPull=ap>0&&bBoost>1.001;
 lensPlanes[0]=lens.near;lensPlanes[1]=lens.far;
 if(lampPull){
   bokehArgs.aperture=ap;bokehArgs.focusDist=fDist;bokehArgs.bokehBoost=bBoost;
   lampBokeh(bloom,bokehArgs);
 }
 flareShapeVec[0]=optics.streak;flareShapeVec[1]=optics.bloom;flareShapeVec[2]=optics.veil;
 gradeArgs.flaresWide=useWideBloom?bloomWideB.texture:blackTex;
 gradeArgs.wideBloomGain=useWideBloom?1:0;
 gradeArgs.lampDisc=lampPull?bloom.texture:sceneImage.texture;
 gradeArgs.aperture=ap;gradeArgs.focusDist=fDist;gradeArgs.bokehBoost=bBoost;
 gradeArgs.studioWhite=studioWhite;gradeArgs.lensTaps=(studioWhite?32:16)/(fullQuality?1:2);
 gradeArgs.mistGain=studioWhite||fxLevel===0?0:(fxLevel===2?1:.72);
 gradeArgs.flareGain=sweepGain;gradeArgs.flarePos=sweepPos;gradeArgs.flareCol=sweepCol;
 gradeArgs.breakLevel=cue?.dark??0;
 gradeArgs.shutter=a.shutter||0;
 gradeArgs.grain=fullQuality?.006:0;
 if(!fullQuality){
   grade(lowPicture,gradeArgs);
   enlargePass(fullPicture,enlargeArgs)
 }
 const finish=fullQuality?grade:sharpenPass,args=fullQuality?gradeArgs:sharpenArgs;
 if(monitor){
   // WebGL's origin is at bottom left. The mixer copies the top-left rectangle.
   renderer.setViewport(0,H-monitor.height,monitor.width,monitor.height);
   try{return finish(null,args)}
   finally{renderer.setViewport(0,0,W,H)}
 }
 if(!span)return finish(null,args);
 // Only the final output has no further filter footprint. Give the 2D
 // compositor one neighbouring pixel at each edge for a scaled last column.
 const left=Math.max(0,span[0]-1),right=Math.min(W,span[1]+1);
 renderer.setScissor(left,0,right-left,H);renderer.setScissorTest(true);
 try{finish(null,args)}
 finally{renderer.setScissorTest(false);renderer.setScissor(0,0,W,H)}
}
async function init(){
 const img=new Image();img.src=portrait;await img.decode();
 const key=new T.DirectionalLight(0xffe1ae,2.15),rim=new T.DirectionalLight(0xafd6ff,2.1);
 rim.position.set(-5,5,-4);lights={key,rim};environment.add(new T.HemisphereLight(0xf5e7ff,0x685887,1.25),key,rim);
 cast=new T.Group();environment.add(cast);
 player=new T.Mesh(new T.PlaneGeometry(2.06*720/1279,2.06),new T.MeshBasicMaterial({map:texture(img),fog:false,side:T.DoubleSide,transparent:true,alphaTest:.045,depthWrite:true,depthTest:true}));
 illuminateSinger(player.material);
 // A billboard is a single plane with no overlapping transparent faces.
 if(params.get('fps')==='60')player.material.forceSinglePass=true;
 player.position.set(-.047,.981,0);player.renderOrder=9;cast.add(player);
 if(StageMesh.pending(track.world.scene)){world=track.world;await fetchModel(track.world.scene)}
 else arrange()
}
