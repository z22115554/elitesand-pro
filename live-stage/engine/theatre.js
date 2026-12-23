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
const rt=(f,s=0,depth=true)=>new T.WebGLRenderTarget(Math.round(W*f),Math.round(H*f),{samples:s,depthBuffer:depth});
const mirror=rt(.57),image=rt(1,params.has('lite')?0:Math.min(4,renderer.capabilities.maxSamples)),bloom=rt(.3,0,false),blur=rt(.3,0,false),bloomWideA=rt(.12,0,false),bloomWideB=rt(.12,0,false);
// Resolve scene depth with the colour target so focus also follows live seek and cut changes.
image.depthTexture=new T.DepthTexture(W,H,T.UnsignedIntType);
function texture(source){
 const o=new T.CanvasTexture(source);o.colorSpace=T.NoColorSpace;o.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return o
}
const HUD=texture(ctx.canvas);HUD.flipY=false;HUD.generateMipmaps=false;HUD.minFilter=T.LinearFilter;HUD.anisotropy=1;
const env={pixel:[1/W,1/H],ratio};
const postLens=new T.OrthographicCamera(-1,1,1,-1,.01,2);
function pass(src){
 const attrs={};for(const [,names] of (uniforms+src).matchAll(/uniform \w+ ([\w,]+);/g))for(let key of names.split(','))attrs[key]={value:null};
 const mat=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:'precision highp float;\n'+flatV,fragmentShader:'precision highp float;\n'+uniforms+src,uniforms:attrs,depthTest:false,depthWrite:false});
 const obj=new T.Mesh(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(new Float32Array(9),3)),mat);
 obj.frustumCulled=false;
 function draw(target,args,background=false){
    for(let key in attrs)attrs[key].value=args[key]??env[key]??0;
    if(background){
      // Draw the same full-screen triangle before the opaque scene in
      // the same MSAA render pass. It neither tests nor writes depth.
      if(!obj.parent){
        const group=new T.Group();
        group.renderOrder=-1000000;obj.renderOrder=-1000000;
        group.add(obj);environment.add(group)
      }
      obj.visible=true;
      return obj
    }
    renderer.setRenderTarget(target);renderer.render(obj,postLens);
 }
 draw.dispose=()=>{obj.geometry.dispose();mat.dispose()};
 return draw
}
const water=pass(waterF),filterGlow=pass(bloomF),grade=pass(gradeF);
const lampBokeh=pass(lampBokehF);
let scenery,world,atlas,player,cast,airFX,lettering,headline,lights,inkA,inkB,animated=[],reusable=[],marks=[],wordKey='',mapped=new Map();
const camera=t=>motionAt(track,t);
function cleanup(set){
 if(!set)return;
 const materials=new Set(),geos=new Set();
 set.traverse(o=>{if(o.geometry)geos.add(o.geometry);if(o.material)materials.add(o.material);if(o.isInstancedMesh)o.dispose()});
 for(const m of materials)m.dispose();for(const g of geos)g.dispose();set.removeFromParent()
}
function releaseScenery(){
 cleanup(scenery);for(let map of mapped.values())map.dispose();mapped.clear();
 for(const a of reusable)a.dispose();reusable=[];animated=[];marks=[];
 singerLighting.stage=null;scenery=null;
}
// The 3D surface is shared by every venue. Keep the last complete programme
// on air while it is unavailable, including when the transport is paused.
const stageOutput=(()=>{
 let lost=false,waiting=false,verify=false,replaced=false,reason='',timer,misses=0;
 let probe,awaitActor=false,actorHint;
 function report(event,why){
   window.StageDiagnostics?.report?.(event,{scene:track?.world?.scene,reason:why})
 }
 function bind(surface){
   surface.addEventListener('webglcontextlost',onLost);
   surface.addEventListener('webglcontextrestored',onRestore)
 }
 function releaseGPU(){
   // Remove dispose listeners while their original context is still current.
   // The shadow map is baked at construction and must be rendered again.
   releaseScenery();
   for(const item of [mirror,image,bloom,blur,bloomWideA,bloomWideB,water,filterGlow,grade,lampBokeh,HUD])item.dispose();
   player?.geometry.dispose();player?.material.dispose()
 }
 function onLost(e){
   e.preventDefault();
   if(lost)return;
   lost=waiting=true;
   awaitActor=awaitActor||!!player?.material.map?.userData.stageGPU;
   clearTimeout(actorHint);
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
 function resume(why){
   reason=why;waiting=false;
   if(!player)return;
   if(awaitActor)actorHint=setTimeout(()=>{
     if(awaitActor)notice('舞台已重建，正在等候 VTS 角色。請確認 Spout2 連線。')
   },2500);
   arrange();invalidate()
 }
 function stop(){
   waiting=true;report('scene-error','recovery-failed');
   notice('舞台畫面無法恢復，請重新開啟導播台')
 }
 // If the browser never restores WebGL, replace just the hidden drawing
 // surface once. Leave the desk, clock, live input and programme canvas intact.
 function replace(){
   if(replaced)return stop();
   replaced=true;
   try{
     const next=canvas.cloneNode(false),fresh=stageRenderer(next);
     if(!lost)releaseGPU();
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
   if(error)console.error('Stage rendering',error);
   if(lost||gl.isContextLost())return;
   report(why==='empty-frame'?'scene-black':'scene-error',why);
   waiting=true;
   clearTimeout(timer);timer=setTimeout(replace,0)
 }
 function begin(){
   report('scene-start');
   if(lost||gl.isContextLost())return false;
   if(waiting&&replaced){clearTimeout(timer);waiting=false;replaced=false}
   if(waiting)return false;
   verify=true;misses=0;
   return true
 }
 function holding(){
   if(waiting||gl.isContextLost())return true;
   if(awaitActor){
     const source=window.PerformerSource?.getState();
     awaitActor=source?.mode==='spout'&&!source.ready;
     if(!awaitActor)clearTimeout(actorHint);
   }
   return awaitActor
 }
 function accept(frame){
   if(gl.isContextLost())return false;
   if(!verify)return true;
   // The final 3D pass always writes opaque alpha. Check the camera before
   // keys, FTB and captions. A true blackout is still a valid opaque frame.
   if(!probe){
     const el=document.createElement('canvas');el.width=8;el.height=4;
     probe=el.getContext('2d',{willReadFrequently:true})
   }
   probe.globalCompositeOperation='copy';probe.drawImage(frame,0,0,8,4);
   const data=probe.getImageData(0,0,8,4).data;
   if(!data.some((v,i)=>i%4===3&&v>240)){
     if(++misses===1)invalidate();else failed('empty-frame');
     return false
   }
   verify=false;replaced=false;
   report('scene-ready');
   if(reason){report('scene-recovered',reason);reason=''}
   return true
 }
 bind(canvas);
 return {begin,holding,accept,failed}
})();
function arrange(){
 world=track.world;
 if(!stageOutput.begin())return;
 try{releaseScenery();buildScenery()}
 catch(error){stageOutput.failed('build-failed',error)}
}
function buildScenery(){
 scenery=new T.Group();environment.add(scenery);
 inkA=tint(world.hue,.64,.83);inkB=tint(world.warm,.67,.92);
 environment.fog=new T.FogExp2(0x10101b,.015);
 if(LiveStages.has(world.scene)){
   const performance=LiveStages.build(world.scene,scenery,renderer);
   reusable.push(performance);
   singerLighting.stage=performance.lights;
   if(world.scene!=='studio')polishedDeck();
   animated.push((t,a)=>performance.update(t,a.energy,!a.emptyStage,track.options.surface,frameLook?.intensity??1,singerLighting.cue));
   createDynamics();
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
 foundry:[0,0,0,22],abyss:[0,0,0,22],pocket:[0,0,0,20]
};
const floorLighting={};
function lighting(a,t){
 const w=world,m=a.m,prev=track.moves[Math.max(0,a.i-1)];
 let k=smooth(0,.7,t-a.s),level=mix(prev.color,m.color,k);
 let v=n=>mix(Math.min(1,prev.local[n]||0),Math.min(1,m.local[n]||0),k);
 const night=clamp(w.night-.1*level+.064*v('night')-.14*v('day'));
 const shine=tint((w.hue+7*level+360)%360,.31+.27*(1-night),.83);
 const warm=clamp(w.heat*.76+.19*level+.21*v('fire')-.13*v('wet'));
 const edge=blend(inkB,[1,.93,.77],.41);
 const fog=mul(blend(shine,edge,.26+.43*warm),.265+.48*(1-night));
 const sun=blend(edge,inkA,clamp(night*.24+.25*w.depth-.11*level));
 const indoor=['philharmonic','nocturne','foundry','abyss','pocket'].includes(w.scene);
 const [kind,gloss,waterEdge,fade]=decks[w.scene]||[0,0,0,22],reflect=({dry:0,soft:.098,glass:.51})[track.options.surface]??gloss;
 const daylight=['lumen','pocket'].includes(w.scene);
 const skyTop=daylight?blend(inkA,[.31,.66,.88],.6):mul(shine,.061+.315*(1-night));
 const horizon=daylight?blend([1,.788,.645],inkB,.14):mul(blend(shine,edge,warm*.77),.286+.45*(1-night));
 Object.assign(env,{t,focus:2*a.d/a.h,distanceTo:a.d,fire:a.fire,kick:a.pulse,phase:a.phase,anchor:a.x,
   total:track.meta.duration,tempo:track.drive,mirror:1,footlights:floorLighting[w.scene]||0,
   coolTint:inkA,hotTint:inkB,zenith:skyTop,air:horizon,
   haze:fog,rock:mul(shine,indoor?.048:.074),sunlight:sun,
   skyMix:[clamp(w.depth+.18*v('sky')),w.cloud*.78,w.city,night],
   skyBody:[w.slant*.59+.19,.205,indoor?0:daylight?.042:w.scene==='orrery'?.014:.055,.48-.43*w.depth],
   groundMix:[kind,reflect,waterEdge,fade],motion:w.scene==='metro'?1:w.scene==='drive'?2:w.scene==='ruin'?3:w.scene==='sail'?4:0});
 environment.fog.color.setRGB(...(daylight?blend(skyTop,horizon,.52):mul(fog,indoor?.24:.57)));
 environment.fog.density=LiveStages.has(world.scene)?.009:['metro','drive','platform'].includes(w.scene)?.019:indoor?.029:daylight?.033:.032;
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
 foundry:[7.61,8.1,15],abyss:[8.4,8.2,15],pocket:[6.3,6.75,14]
};
const venueMargin=.96;
function cameraInVenue(pose,scene){
 const yawLimit=42*rad;
 if(abs(pose.yaw)>yawLimit)pose={...pose,yaw:clamp(pose.yaw,-yawLimit,yawLimit)};
 const limits=stageClearance[scene];
 if(!limits||pose.emptyStage)return pose;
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
function polishedDeck(){
 const inverse={value:new T.Matrix4()},strength={value:0};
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
 scenery.userData.floorEcho=(pose,cue)=>{
   const mirrorMove=frameLook?.shot?.specialMove==='mirrorFloor';
   const glossVenue=['philharmonic','glacier','lumen','tidal','aurora'].includes(world.scene);
   surface.visible=!!cue&&!pose.emptyStage&&track.options.surface!=='dry'&&
     (mirrorMove?lens.position.y>2.2:lens.position.y>.35&&!cue.talk);
   if(!surface.visible)return;
   player.updateWorldMatrix(true,false);
   inverse.value.copy(player.matrixWorld).scale(V(player.geometry.parameters.width,player.geometry.parameters.height,1)).invert();
   const baseStrength=mirrorMove
     ? ({glass:.58,soft:.27}[track.options.surface]??.39)
     : ({glass:.34,soft:.16}[track.options.surface]??(glossVenue?.24:.17));
   const angleFade=mirrorMove?1:smooth(.35,1.35,lens.position.y);
   strength.value=player.material.opacity*baseStrength*angleFade;
 }
}
// The stage and the keyed performer sample exactly the same light records.
const singerLighting={
 stage:null,cue:null,dark:{value:0},blend:{value:0},
 lamps:{value:Array.from({length:6},()=>new T.Vector4())},
 aims:{value:Array.from({length:6},()=>new T.Vector4())},colors:{value:Array.from({length:6},()=>V())},
 left:{value:V()},right:{value:V()},key:{value:new T.Vector4()},follow:{value:new T.Vector4()},axis:{value:V()}
};
function updateSinger(cue){
 const l=singerLighting,rig=l.stage,a=cue?.choreo;
 l.dark.value=cue?.dark??0;
 l.blend.value=a&&rig?Math.max(.001,rig.showLight.value):0;
 if(!l.blend.value)return;
 const spot=scenery.userData.followSpot;
 if(!spot){l.blend.value=0;return}
 l.lamps.value=rig.src.value;l.aims.value=rig.dest.value;l.colors.value=rig.lightCol.value;
 l.follow.value.set(spot.origin.x,spot.origin.y,spot.origin.z,spot.power);
 l.axis.value.copy(spot.dir);
 const cfg=LiveStageDefaults.lighting;
 const level=a.mode==='outro'?(a.performerFade??a.tailFade):1;
 l.key.value.set(a.key*level,a.frame.mix,a.rim*level,a.mode==='bridge'?cfg.performer.bridgeTint:0);
 l.left.value.fromArray(cue.rimLeft).lerp(V(...cfg.optics.laserBreak.rimLeft),l.dark.value);
 l.right.value.fromArray(cue.rimRight).lerp(V(...cfg.optics.laserBreak.rimRight),l.dark.value)
}
function illuminateSinger(material){
 material.onBeforeCompile=shader=>{
   const {blend,lamps,aims,colors,left,right,key,follow,axis,dark}=singerLighting;
   const {performer, optics}=LiveStageDefaults.lighting;
   const cfg=optics.laserBreak;
   Object.assign(shader.uniforms,{liveWash:blend,liveOrigins:lamps,liveTargets:aims,liveColors:colors,
     liveDark:dark,rimPort:left,rimStarboard:right,sectionKey:key,followSource:follow,followAxis:axis,
     followRGB:{value:V(...performer.followColour)},followRadius:{value:performer.followRadius},
     knee:{value:performer.knee},ceiling:{value:performer.ceiling},
     edgeWidth:{value:cfg.edgeWidth},silhouetteKey:{value:cfg.key}});
   shader.vertexShader='varying vec3 stagePosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n stagePosition=(modelMatrix*vec4(transformed,1.)).xyz;');
   shader.fragmentShader=`varying vec3 stagePosition;
     uniform float liveWash,liveDark,edgeWidth,silhouetteKey,knee,ceiling,followRadius;
     uniform vec3 rimPort,rimStarboard,followAxis,followRGB;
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
       vec3 rim=mix(rimPort,rimStarboard,smoothstep(-.57,.57,l-rSide));
       vec3 low=diffuseColor.rgb*vec3(1.,.39,.49)*silhouetteKey+vec3(.018,.009,.019);
       float hair=1.+.18*spot*smoothstep(1.1,1.8,stagePosition.y);
       diffuseColor.rgb=mix(diffuseColor.rgb,low,liveDark)
          +rim*mix(sectionKey.z*hair,1.,liveDark)*(edge*.91+.16*(1.-soft));
       #endif
     }`);
 };
}
function render(t,a=camera(t),keyOnly=false){
 if(!frameLook?.talk)return renderStage(t,a,keyOnly);
 // Hold only the venue clock. The performer texture and the downstream
 // captions still receive their own live input and song time every frame.
 const gains=scenery.userData.lampGains,saved=gains?.slice();
 try{
   gains?.fill(1);
   return renderStage(1,{...a,i:0,s:0,m:track.moves[0],fire:0,pulse:0,energy:0,phase:0,lightSweep:0},keyOnly)
 }finally{
   if(saved)for(let i=0;i<saved.length;i++)gains[i]=saved[i]
 }
}
function renderStage(t,a,keyOnly){
 a=cameraInVenue(a,world.scene);
 const {yaw,elev,d,h,x,roll,y}=a;
 const tx=a.target?a.target[0]:0,ty=a.target?a.target[1]:y,tz=a.target?a.target[2]:0;
 lens.position.set(tx+sin(yaw)*cos(elev)*d,ty+sin(elev)*d,tz+cos(yaw)*cos(elev)*d);
 lens.fov=2*Math.atan(h/(2*d))/rad;lens.lookAt(tx,ty,tz);lens.rotateZ(roll);lens.updateMatrixWorld();
 lens.updateProjectionMatrix();lens.projectionMatrix.elements[8]=-x;lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert();
 const e=lens.matrixWorld.elements;
 env.R=e.slice(0,3);env.U=e.slice(4,7);env.N=e.slice(8,11);env.eye=lens.position.toArray();
 lighting(a,t);
 if(world.scene==='studio')cast.rotation.set(0,0,0);
 else cast.rotation.set(-elev*.56,yaw,0,'YXZ');
 player.material.color.setRGB(.975+.025*a.fire,.961,.97-.049*a.fire);
 const cue=singerLighting.cue=LiveStages.has(world.scene)?LiveLighting.score(t,a,frameLook):null;
 if(!frameLook?.talk)globalThis.ProShow?.applyBanks(scenery,frameLook?.shot,t);
 if(cue&&a.bokehBoost>=1)cue.lightStudy=true;
 for(const f of animated)f(t,a);
 updateSinger(cue);
 if(keyOnly){
   renderer.setRenderTarget(null);renderer.setClearColor(0,0);renderer.clear();
   scenery.visible=false;renderer.render(environment,lens);scenery.visible=true;
   return
 }
 scenery.userData.floorEcho?.(a,cue);
 const savedCast=cast.visible;
 if(a.emptyStage)cast.visible=false;
 airFX.time0.value=t;airFX.power0.value=a.fire;
 airFX.mode.value=world.weather==='rain'?1:world.weather==='petal'?2:world.weather==='snow'?3:0;
 stageTypography(a,t);
 const gel=gels[frameLook?.light];
 lights.rim.color.set(gel||0xafd6ff);
 lights.key.color.set(frameLook?.light==='warm'?0xffbf83:frameLook?.light==='blue'?0xbddeff:0xffe1ae);
 if(frameLook?.light==='show')lights.rim.intensity+=.35+1.26*a.pulse;
 const singlePass=params.get('fps')==='60'&&LiveStages.has(world.scene);
 if(!singlePass||world.scene!=='tidal'){
   renderer.setRenderTarget(mirror);renderer.setClearColor(0x000000,0);renderer.clear()
 }
 if(!LiveStages.has(world.scene)&&(env.groundMix[1]>.001||env.groundMix[2]>0)){
    const bits=[lettering.round,lettering.tail,headline.mark,lettering.show].filter(Boolean),saved=bits.map(o=>o.visible);
    for(const o of bits)o.visible=false;
    environment.scale.y=-1;renderer.render(environment,lens);environment.scale.y=1;
    bits.forEach((o,i)=>o.visible=saved[i]);
 }
 renderer.setRenderTarget(image);
 // The indoor TIDAL truss has an open back. Keep the same dark cyclorama
 // as the venue preview instead of projecting an outdoor horizon above it.
 let backdrop;
 if(world.scene==='tidal'){
   renderer.setClearColor(0x030516,1);renderer.clear();renderer.setClearColor(0,0)
 }else{
   renderer.clear();backdrop=water(image,{screenTex:mirror.texture},singlePass)
 }
 scenery.userData.studioWipe?.(lens,t,a);
 try{renderer.render(environment,lens)}
 finally{
   if(backdrop)backdrop.visible=false;
   cast.visible=savedCast
 }
 const studioWhite=world.scene==='studio'?1:0;
 filterGlow(bloom,{screenTex:image.texture,threshold:studioWhite?.985:.53,stepPx:[2.3/W,0]});
 filterGlow(blur,{screenTex:bloom.texture,threshold:0,stepPx:[0,4.5/H]});
 filterGlow(bloom,{screenTex:blur.texture,threshold:0,stepPx:[9/W,0]});
 filterGlow(blur,{screenTex:bloom.texture,threshold:0,stepPx:[0,9/H]});
 filterGlow(bloomWideA,{screenTex:image.texture,threshold:studioWhite?.995:.82,stepPx:[16/W,0]});
 filterGlow(bloomWideB,{screenTex:bloomWideA.texture,threshold:0,stepPx:[0,16/H]});
 filterGlow(bloomWideA,{screenTex:bloomWideB.texture,threshold:0,stepPx:[28/W,0]});
 filterGlow(bloomWideB,{screenTex:bloomWideA.texture,threshold:0,stepPx:[0,28/H]});
 // Caption graphics are keyed downstream, once per output frame.
 const beamFlare=frameLook?.talk?{gain:0,col:[1,1,1],pos:[.5,.5]}:computeBeamFlare(),optics=LiveStageDefaults.lighting.optics.flare;
 const sweepGain=Math.max(beamFlare.gain,a.lightSweep||0);
 const sweepCol=beamFlare.gain>=(a.lightSweep||0)?beamFlare.col:[1,.9,.72];
 const sweepPos=beamFlare.gain>=(a.lightSweep||0)?beamFlare.pos:[.2+.6*smooth(0,1,(t%6)/6),.38];
 // Low-res preview only pays for DOF on a lens explicitly pulling focus.
 const autoAp=params.has('lite')?0:Math.min(3.7,1.26+2.4/h);
 const ap=a.aperture??autoAp;
 const fDist=a.focusDist!=null&&a.focusDist>0?a.focusDist:a.d;
 const bBoost=a.bokehBoost!=null?a.bokehBoost:(ap>4.2?.85:.35);
 const lampPull=ap>0&&bBoost>1.001;
 if(lampPull)lampBokeh(bloom,{screenTex:image.texture,sceneDepth:image.depthTexture,
   planes:[lens.near,lens.far],aperture:ap,focusDist:fDist,bokehBoost:bBoost});
 grade(null,{
   screenTex:image.texture,flares:blur.texture,flaresWide:bloomWideB.texture,hud:HUD,sceneDepth:image.depthTexture,
   lampDisc:lampPull?bloom.texture:image.texture,
   planes:[lens.near,lens.far],aperture:ap,focusDist:fDist,bokehBoost:bBoost,studioWhite,
   flareGain:sweepGain,flarePos:sweepPos,flareCol:sweepCol,
   flareShape:[optics.streak,optics.bloom,optics.veil],breakLevel:cue?.dark??0});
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
 arrange()
}
