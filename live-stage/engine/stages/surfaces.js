'use strict';
// A single, prefiltered indoor reflection rig for the desk. Authoring and
// playout share immutable texture data; each venue owns its contact field
// and lamp uniforms. Nothing here renders another view of the scene.
window.StageSurfaces=(()=>{
 const T=window.THREE;
 function room(){
   const raw=atob(window.StageRoomMap),pixels=new Uint16Array(336*256*4);
   const lut=Uint16Array.from({length:256},(_,i)=>T.DataUtils.toHalfFloat(8*(i/255)**2));
   let index=0;
   for(const [top,w,h] of [[0,192,128],[128,96,64],[192,336,32]]){
     for(let y=top;y<top+h;y++)for(let x=0;x<w;x++){
       const i=(y*336+x)*4;
       for(let c=0;c<3;c++)pixels[i+c]=lut[raw.charCodeAt(index++)];
       pixels[i+3]=0x3c00
     }
   }
   const map=new T.DataTexture(pixels,336,256,T.RGBAFormat,T.HalfFloatType);
   map.minFilter=map.magFilter=T.LinearFilter;
   map.mapping=T.CubeUVReflectionMapping;map.colorSpace=T.LinearSRGBColorSpace;
   map.name='House PMREM';map.needsUpdate=true;
   return map
 }
 // Mip-filtered micro-normal and grain. The same point on the deck keeps
 // its finish through a cut, unlike noise keyed to gl_FragCoord.
 function satin(){
   let seed=21519;
   const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   const data=new Uint8Array(128*128*4);
   for(let y=0;y<128;y++){
     const line=random();
     for(let x=0;x<128;x++){
       const n=(y*128+x)*4;
       data[n]=255*random();data[n+1]=255*(.7*random()+.3*line);
       data[n+2]=255*(.55*random()+.45*line);data[n+3]=255
     }
   }
   const tex=new T.DataTexture(data,128,128);
   tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
   tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
   tex.name='Brushed grain';tex.needsUpdate=true;
   return tex
 }
 const atlas=room(),grain=satin();

 // Rasterise near-floor supports at load time. Grouped models often put
 // the entire truss in one mesh, so never shade its whole bounding box.
 // A bounded sample also covers sets without UVs, without a shadow pass.
 const W=192,H=144,scale=9;
 function contacts(root){
   const data=new Uint8Array(W*H*4),p=new T.Vector3(),model=new T.Matrix4();
   const box=new T.Box3(),span=new T.Vector3();
   let budget=65536;
   function stamp(x,z,rx,rz,power){
     x=x*scale+W*.5;z=z*scale+H*.69;
     const x0=Math.max(0,Math.floor(x-rx-3)),x1=Math.min(W-1,x+rx+3);
     const y0=Math.max(0,Math.floor(z-rz-3)),y1=Math.min(H-1,z+rz+3);
     for(let j=y0;j<=y1;j++){
       const v=Math.max(0,Math.abs(j+.5-z)-rz);
       for(let i=x0;i<=x1;i++){
         const u=Math.max(0,Math.abs(i+.5-x)-rx),d=u*u+v*v;
         const a=power*Math.max(0,1-d*.11)/(1+d*.56);
         const at=(j*W+i)*4+3;
         if(a>data[at])data[at]=a
       }
     }
   }
   // Project fixed emissive trim near the deck into the spare RGB channels.
   // A stage built as one mesh per material can contain many separate strips.
   // Interpolate their edges rather than flooding an object's AABB with light.
   const a=new T.Vector3(),b=new T.Vector3();
   let edgeBudget=4096,sampleBudget=8192;
   function bounce(g,source){
     const pos=g.attributes.position,idx=g.index,em=source.emissive;
     const count=idx?idx.count:pos.count;
     const stride=3*Math.max(1,Math.ceil(count/3072));
     for(let k=0;k+2<count&&edgeBudget>0&&sampleBudget>0;k+=stride){
       --edgeBudget;
       for(let t=0;t<3;t++){
         const j=k+t,l=k+(t+1)%3;
         a.fromBufferAttribute(pos,idx?idx.getX(j):j).applyMatrix4(model);
         b.fromBufferAttribute(pos,idx?idx.getX(l):l).applyMatrix4(model);
         if(Math.min(a.y,b.y)<-.025||Math.max(a.y,b.y)>1.3)continue;
         const steps=Math.min(192,Math.ceil(scale*Math.max(Math.abs(b.x-a.x),Math.abs(b.z-a.z))));
         if(steps<1)continue;
         for(let s=0;s<=steps&&sampleBudget>0;s++){
           --sampleBudget;
           p.lerpVectors(a,b,s/steps);
           const x=p.x*scale+W*.5,z=p.z*scale+H*.69;
           const gain=Math.min(255,source.emissiveIntensity*225/(1.+p.y*p.y*3.));
           for(let y=Math.max(0,Math.floor(z-3));y<Math.min(H,z+3);y++)
           for(let u=Math.max(0,Math.floor(x-3));u<Math.min(W,x+3);u++){
             const i=(y*W+u)*4,d=(u+.5-x)**2+(y+.5-z)**2;
             const f=gain*Math.max(0,1.-d*.1)/(1.+d*.36);
             data[i]=Math.max(data[i],Math.min(255,f*em.r));
             data[i+1]=Math.max(data[i+1],Math.min(255,f*em.g));
             data[i+2]=Math.max(data[i+2],Math.min(255,f*em.b))
           }
         }
       }
     }
   }
   root.updateMatrixWorld(true);
   root.traverseVisible(o=>{
     if(!o.isMesh||o.isSkinnedMesh||o.material?.transparent||o.material?.isMeshBasicMaterial||
       o.userData.finish===3||o.userData.esPart==='screen'||o.userData.esPart==='lens')return;
     const g=o.geometry,pos=g.attributes.position;
     if(!pos?.count)return;
     // Reuse bounds the GLB loader / stage builder already owns. Avoid
     // an unbounded first-use computeBoundingBox on an imported mesh.
     if(!g.boundingBox&&pos.count<=512)g.computeBoundingBox();
     const count=o.isInstancedMesh?o.count:1;
     for(let i=0;i<count;i++){
       if(o.isInstancedMesh){o.getMatrixAt(i,model);model.premultiply(o.matrixWorld)}
       else model.copy(o.matrixWorld);
       const m=o.material,em=m?.emissive;
       if(em&&Math.max(em.r,em.g,em.b)*m.emissiveIntensity>.18){
         if(!m.emissiveMap&&(!g.boundingBox||box.copy(g.boundingBox).applyMatrix4(model).min.y<1.3))bounce(g,m);
         continue
       }
       if(g.boundingBox){
         box.copy(g.boundingBox).applyMatrix4(model);
         if(box.min.y>.26||box.max.y<.055||box.min.z>5||box.max.z< -11||
            box.min.x>11||box.max.x< -11)continue;
         box.getSize(span);
         if(span.x<2.3&&span.z<2.3&&span.y>.065&&box.min.y>-.24&&box.min.y<.105){
           box.getCenter(p);
           stamp(p.x,p.z,span.x*scale*.41,span.z*scale*.41,202*(1-Math.max(0,box.min.y)*6));
           continue
         }
       }
       if(budget<=0)continue;
       const stride=Math.max(1,Math.ceil(pos.count/Math.min(3072,budget)));
       for(let k=0;k<pos.count;k+=stride){
         --budget;p.fromBufferAttribute(pos,k).applyMatrix4(model);
         if(p.y<.055||p.y>.37||Math.abs(p.x)>11||p.z>5||p.z< -11)continue;
         stamp(p.x,p.z,0,0,162*(1-p.y*2.42))
       }
     }
   });
   const tex=new T.DataTexture(data,W,H,T.RGBAFormat);
   tex.minFilter=tex.magFilter=T.LinearFilter;tex.name='Deck contact';tex.needsUpdate=true;
   return tex
 }

 // Three's own CubeUV sampling matches the native metallic/roughness path.
 const lookup=`
 #define ENVMAP_TYPE_CUBE_UV
 #define CUBEUV_TEXEL_WIDTH (1./336.)
 #define CUBEUV_TEXEL_HEIGHT (1./256.)
 #define CUBEUV_MAX_MIP 6.0
 #include <cube_uv_reflection_fragment>
 uniform sampler2D esRoom;
 `;
 const optics=`
 uniform sampler2D esGrain,esContact;
 uniform vec3 esLamp[2],esColour[2];
 vec4 esFootprint(vec3 p){
   vec2 uv=p.xz*vec2(9./192.,9./144.)+vec2(.5,.69);
   vec2 edge=smoothstep(vec2(0.),vec2(.03),min(uv,1.-uv));
   vec4 field=texture2D(esContact,uv)*edge.x*edge.y;
   field.a=1.-.67*field.a*(1.-smoothstep(.045,.30,abs(p.y)));
   return field;
 }
 // The mirror direction intersects the actual lamp bank. A broad lobe
 // along the throw and a short one across it produce the brushed streak.
 vec3 esStreak(vec3 p,vec3 r,float rough){
   vec3 light=vec3(0.);
   for(int i=0;i<2;i++){
     vec3 d=esLamp[i]-p;
     float distance2=max(.01,dot(d,d));
     d*=inversesqrt(distance2);
     float across=d.x*r.z-d.z*r.x;
     float miss=max(0.,1.-dot(r,d))+2.*across*across;
     float spread=.011+.20*rough*rough;
     float lobe=spread/(spread+miss);
     light+=esColour[i]*(lobe*lobe)*(1./(1.+.008*distance2));
   }
   return light;
 }
 `;
 const material=lookup+optics+`
 // Preserve the hand-painted base, dimmer and projector mask of each set.
 // dry removes the reflection, but does not detach equipment from the floor.
 vec3 esDeck(vec3 c,vec3 p,float rough,float amount){
   vec3 micro=texture2D(esGrain,p.xz*vec2(.53,.91)).rgb-.5;
   vec3 v=normalize(cameraPosition-p);
   vec3 n=normalize(vec3(micro.x*.042,1.,micro.y*.078));
   vec3 ray=reflect(-v,n);
   float fres=1.-clamp(dot(n,v),0.,1.);
   float gloss=clamp(rough+.14*micro.z,.16,.92);
   vec3 fill=textureCubeUV(esRoom,ray,gloss).rgb;
   vec3 glint=esStreak(p,ray,gloss);
   vec3 tone=clamp(c*1.65,vec3(0.),vec3(.65));
   float catchLight=amount*min(1.6,sheen)*(.24+.76*fres*fres);
   // Zero input remains black, including a manually muted deck.
   float gate=min(1.,dot(max(c,vec3(0.)),vec3(4.)));
   c*=1.+micro.z*.096;
   c+=catchLight*gate*(fill*(.21+.28*tone)+glint*(.57+.34*tone))*(1.+micro.z*.58);
   return c*esFootprint(p).a;
 }
 vec3 esMetal(vec3 c,vec3 n,vec3 v,float rough){
   float unresolved=clamp(length(fwidth(n))*.73,0.,1.);
   vec3 r=reflect(-v,n);
   vec3 fill=textureCubeUV(esRoom,r,mix(rough,.78,unresolved)).rgb;
   float fres=1.-clamp(abs(dot(v,n)),0.,1.);
   vec3 tint=clamp(c*1.6,vec3(.045),vec3(.83));
   float gate=min(1.,dot(max(c,vec3(0.)),vec3(5.)));
   // Tinted brass still reflects a warm source at normal incidence.
   fill/=1.+.22*fill;
   vec3 rim=fill*(tint*.58+vec3(.036+.17*fres*fres));
   return c*.91+gate*(rim+.046*(esColour[0]+esColour[1])*tint);
 }
 `;
 function create(){
   const lamps=[new T.Vector3(),new T.Vector3()],colors=[new T.Vector3(),new T.Vector3()];
   const weights=[0,0];
   const uniforms={esRoom:{value:atlas},esGrain:{value:grain},esContact:{value:null},
     esLamp:{value:lamps},esColour:{value:colors}};
   function reset(){
     for(let i=0;i<2;i++){lamps[i].set(0,0,0);colors[i].set(0,0,0);weights[i]=0}
   }
   function add(p,r,g,b,power){
     if(!(power>0)||p.y<.28)return;
     const i=p.x<0?0:1;
     weights[i]+=power;
     lamps[i].x+=p.x*power;lamps[i].y+=p.y*power;lamps[i].z+=p.z*power;
     colors[i].x+=r*power;colors[i].y+=g*power;colors[i].z+=b*power
   }
   function finish(){
     for(let i=0;i<2;i++)if(weights[i]){
       lamps[i].multiplyScalar(1/weights[i]);
       colors[i].multiplyScalar(1.35/(1.2+weights[i]))
     }
   }
   function venue(U){
     reset();
     for(let i=0;i<6;i++){
       const p=U.src.value[i],c=U.lightCol.value[i];
       add(p,c.x,c.y,c.z,p.w)
     }
     finish()
   }
   function bake(root){uniforms.esContact.value=contacts(root)}
   function dispose(){uniforms.esContact.value?.dispose()}
   return {uniforms,bake,dispose,reset,add,finish,venue}
 }

 // Work on shared-per-rig copies. Switches, preview rebuilds and wall
 // replacement must leave the author's materials and texture ownership intact.
 function imported(m){
   const field=create(),copies=new Map(),saved=[],screens=new Set([...m.screens,...m.activeScreens]);
   field.bake(m.root);
   const sheen={value:.36},master={value:1};
   function finish(source){
     const emission=source?.emissive;
     // Many authors give dark lacquer a low emissive floor. Keep that
     // pedestal, while excluding actual luminaires and mapped displays.
     const selfLit=emission&&Math.max(emission.r,emission.g,emission.b)*source.emissiveIntensity>.18;
     if(!source?.isMeshStandardMaterial||source.transparent||source.transmission>0||
        source.envMap||source.emissiveMap||selfLit)return source;
     if(copies.has(source))return copies.get(source);
     const mat=source.clone();
     mat.envMap=atlas;mat.envMapIntensity=1.18;
     mat.onBeforeCompile=shader=>{
       Object.assign(shader.uniforms,field.uniforms,{esSheen:sheen,esMaster:master});
       shader.fragmentShader=optics+'\nuniform float esSheen,esMaster;\n'+shader.fragmentShader
       .replace('#include <lights_fragment_maps>',`#include <lights_fragment_maps>
         iblIrradiance*=esMaster;
         radiance*=esMaster;
         #ifdef USE_CLEARCOAT
           clearcoatRadiance*=esMaster;
         #endif`)
       .replace(
         '#include <aomap_fragment>',`
         vec3 esP=cameraPosition-vViewPosition*mat3(viewMatrix);
         vec3 esN=normal*mat3(viewMatrix);
         vec3 esV=normalize(cameraPosition-esP);
         vec3 esDetail=texture2D(esGrain,esP.xz*vec2(.53,.91)).rgb-.5;
         float esFloor=smoothstep(.74,.96,esN.y)*(1.-smoothstep(.05,.38,abs(esP.y)));
         vec4 esField=esFootprint(esP);
         float esOcclusion=mix(1.,esField.a,smoothstep(.42,.95,esN.y));
         float esWeight=esFloor*esSheen;
         vec3 esRay=reflect(-esV,esN);
         #ifndef USE_NORMALMAP
           esRay.xz+=esDetail.xy*vec2(.038,.071);
         #endif
         #ifndef USE_ROUGHNESSMAP
           reflectedLight.indirectSpecular*=1.+.22*esDetail.z*esFloor;
         #endif
         vec3 esShine=esStreak(esP,esRay,roughnessFactor);
         float esGlance=1.-saturate(dot(esN,esV));
         reflectedLight.indirectSpecular*=mix(1.,clamp(esSheen*1.7,0.,1.35),esFloor);
         reflectedLight.indirectSpecular+=esWeight*esShine*(.14+.57*esGlance*esGlance)*(1.-.6*roughnessFactor);
         reflectedLight.indirectDiffuse+=diffuseColor.rgb*.21*(esColour[0]+esColour[1])*(1.-metalnessFactor);
         reflectedLight.indirectDiffuse+=esField.rgb*esMaster*(.036+.065*esWeight)*(1.-smoothstep(.21,1.28,abs(esP.y)));
         reflectedLight.indirectDiffuse*=esOcclusion;
         reflectedLight.indirectSpecular*=esOcclusion;
         reflectedLight.directDiffuse*=mix(1.,esOcclusion,.54);
         #include <aomap_fragment>
         `)
     };
     copies.set(source,mat);return mat
   }
   m.scene.traverse(o=>{
     if(!o.isMesh||screens.has(o)||o.userData.esPart==='lens'||o.userData.esPart==='screen')return;
     const old=o.material,next=Array.isArray(old)?old.map(finish):finish(old);
     if(next!==old){saved.push([o,old]);o.material=next}
   });
   return {...field,sheen,master,dispose(){
     for(const [o,old] of saved)o.material=old;
     for(const mat of copies.values())mat.dispose();
     field.dispose()
   }}
 }
 return {create,imported,material}
})();
