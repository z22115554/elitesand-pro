'use strict';
// Stage coordinates are metres. Centre downstage is the origin; the house faces -Z.
const LiveStages=(()=>{
const T=THREE, {sin,cos,PI,sqrt,abs,pow}=Math, tau=2*PI, halves=[-1,1];
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const Q=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'));
const Y=V(0,1),Z=V(0,0,1);
const rgb=hex=>new T.Color((hex>>16&255)/255,(hex>>8&255)/255,(hex&255)/255);
const productions={};
// The depth-only program is identical across sets. Keep one material per
// renderer, never the stage's depth texture or its light transform.
const depthMaterials=new WeakMap();
function releaseDepth(renderer){
 depthMaterials.get(renderer)?.dispose();
 depthMaterials.delete(renderer)
}
const common=`
uniform float sec, level, singer, sheen, showLight, scenicLight;
uniform vec3 singerFoot;
float singerContact(vec2 p,vec2 core,vec2 halo,vec2 amount){
 vec2 delta=p-singerFoot.xy;
 vec2 q=delta*delta;
 return 1.-singer*singerFoot.z*dot(amount,exp(-vec2(dot(q,core),dot(q,halo))));
}
uniform vec3 direct, skylight, keylight, atmospheric;
uniform mat4 lightMatrix;
uniform sampler2D shadowMapStage;
uniform vec4 src[6], dest[6];
uniform vec3 lightCol[6];
#ifdef NORTHERN
uniform vec4 movers[12],targets[12];
uniform vec3 moverColors[12];
#endif
varying vec3 worldP, norm, ink, localP;
varying vec2 st;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float hash(vec2 v){
 vec3 a=fract(vec3(v.xyx)*vec3(.16551,.17719,.18247));
 a+=dot(a,a.yzx+19.791);
 return fract((a.x+a.z)*a.y);
}
#ifdef SAMPLED_NOISE
// Same cubic interpolation, with four random corners in one bilinear
// lookup. Avoid expanding hundreds of hash calls in a single material.
uniform sampler2D noiseField;
float noise(vec2 v){
 vec2 f=fract(v);f=f*f*(3.-2.*f);
 return textureLod(noiseField,(floor(v)+f+.5)/vec2(textureSize(noiseField,0)),0.).r;
}
#else
float noise(vec2 v){
 vec2 f=fract(v),i=floor(v);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
#endif
float fbm(vec2 v){
 float s=0.,a=.53;
 for(int i=0;i<5;i++){s+=a*noise(v);v=mat2(1.77,-1.15,1.15,1.77)*v+7.;a*=.49;}
 return s;
}
float pcf(vec3 p,vec3 n){
 vec3 q=(lightMatrix*vec4(p+n*.014,1.)).xyz*.5+.5;
 if(max(abs(q.x-.5),abs(q.y-.5))>.494||q.z<.0001)return 1.;
 float shade=0.;
 vec2 offs=vec2(0.00056,0.);
 for(int j=0;j<8;j++){
   shade+=smoothstep(-.00027,.00041,textureLod(shadowMapStage,q.xy+offs,0.).r-q.z+.00039);
   offs=mat2(-.795,.728,-.728,-.795)*offs;
 }
 return shade*.125;
}
`;
// Tidal has its own 21-channel deck. The smaller houses reuse a pair of
// existing downstage movers, projecting into their real, moving footprints.
const hallSurface=`
#define HALL_BANKS
uniform vec4 hall, wheel;
uniform vec4 projectors[2];
uniform vec3 poolTint[2];
// hall = deck, screen, wings, house. The echo travels over actual seats
// or, in a black box, the individual return lamps along the side walls.
float response(float lane){
 float d=fract(lane-wheel.x+.5)-.5;
 return hall.w*mix(1.,.36+1.83*(1.-smoothstep(.018,.163,abs(d))),wheel.y);
}
float projectorMask(vec2 p,float px){
 float r=length(p);
 if(r>1.||r<.08)return 0.;
 float a=atan(p.y,p.x)+wheel.w;
 float edge=.011+min(.095,px);
 float x=abs(fract(a*1.90986+.41*r)-.5);
 float d;
 if(wheel.z<1.5)d=x-(.065+.16*r);
 else if(wheel.z<2.5)d=abs(fract(a*2.54648)-.5)-(.16-.085*r);
 else if(wheel.z<3.5)d=abs(r-.62)+abs(fract(a*1.59155)-.5)*.92-.33;
 else d=max(abs(fract(4.*r)-.5)-.119,abs(fract(a*1.27324+.4*floor(r*4.))-.5)-.39);
 float mask=1.-smoothstep(-edge*2.,edge*2.,d);
 return mask*smoothstep(.10,.26,r)*(1.-smoothstep(.83,1.,r))*(1.-smoothstep(.04,.14,px));
}
vec3 stencilLight(vec3 p){
 vec3 c=vec3(0.);
 if(wheel.z>0.&&p.y<.08){
   float px=length(fwidth(p.xz))*.58;
   for(int i=0;i<2;i++){
     vec4 lamp=projectors[i];
     if(lamp.w>0.)c+=lamp.w*poolTint[i]*projectorMask((p.xz-lamp.xy)*lamp.z,px*lamp.z);
   }
 }
 return c;
}
`;
const vertex=`
 varying vec3 worldP, norm, ink, localP;
 varying vec2 st;
 uniform float sec;
 #ifdef SATIN
   attribute float panelFace;
   varying vec2 panelSize;
 #endif
 void main(){
  vec3 v=position;
  st=uv;localP=v;
  #ifdef WIND
    float w=smoothstep(0.,.3,1.-uv.y)*(1.-uv.y);
    v.z+=w*(.104*sin(uv.x*13.+uv.y*5.+sec*1.15)+.126*sin(sec*.71+v.x));
    v.x+=.061*w*sin(sec*.85+uv.y*6.);
  #endif
  mat4 m=modelMatrix;
  ink=vec3(1.);
  #ifdef USE_INSTANCING
   m=m*instanceMatrix;
  #endif
  #ifdef USE_INSTANCING_COLOR
   ink=instanceColor;
  #endif
  mat3 r=mat3(m);
  #ifdef SATIN
    // Face dimensions in metres. Only the shared box carries this attribute.
    vec3 dims=vec3(length(r[0]),length(r[1]),length(r[2]));
    panelSize=panelFace*vec2(abs(normal.x)>.5?dims.z:dims.x,abs(normal.y)>.5?dims.z:dims.y);
  #endif
  norm=normalize(r*(normal/vec3(dot(r[0],r[0]),dot(r[1],r[1]),dot(r[2],r[2]))));
  worldP=(m*vec4(v,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);
 }
`;
const lit=`
uniform float finish;
varying vec2 panelSize;
vec3 timber(vec3 shade, vec2 u){
 float g=noise(u*vec2(.84,11.))*.24+noise(u*vec2(.4,1.3))*.33;
 float vein=mix(noise(vec2(u.x*2.1,u.y*58.+g*6.)),.48,sat(fwidth(u.y)*29.));
 float thread=mix(noise(u*vec2(5.,176.)),.5,sat(fwidth(u.y)*112.));
 return shade*(.77+.34*vein+.12*thread+.15*g);
}
void main(){
 vec3 p=worldP,n=normalize(norm),eye=normalize(cameraPosition-p);
 if(dot(n,eye)<0.)n=-n;
 vec3 pigment=ink;
 if(finish==3.){
   #ifdef HALL_BANKS
    // The return rows share the same wave as their matching lens halos.
    pigment*=p.y<.5?hall.x:hall.z;
    if(p.y>.5) pigment*=response(.047*p.x+.035*p.y);
   #endif
   gl_FragColor=vec4(pigment*(1.+.095*level)*showLight,1.);
   return;
 }
 float ao=1.,glint=.06;
 bool floorMat=(finish==4.||finish==5.);
 bool metal=(finish==1.||finish==7.);
 if(finish==2.){
   vec2 grain=abs(n.y)>.81?p.xz:vec2(p.y,p.x+p.z);
   pigment=timber(ink,grain);
 }
 if(finish==5.){
   vec2 u=p.xz*vec2(.48,6.4);
   vec2 footprint=max(fwidth(u),vec2(.0002));
   u.x+=hash(vec2(4.,floor(u.y)));
   vec2 s=abs(fract(u)-.5);
   vec2 width=vec2(.0023,.017);
   vec2 seam=smoothstep(vec2(.5)-width-.56*footprint,vec2(.5),s)*min(vec2(1.),width*2.6/footprint);
   ao*=1.-.41*max(seam.x,seam.y);
   pigment=timber(ink,p.xz+hash(floor(u))*14.)*(.88+.24*hash(floor(u)));
   glint=.13;
 }
 if(finish==4.){
   vec2 u=p.xz/1.22+.5;
   vec2 s=abs(fract(u)-.5);
   vec2 seam=smoothstep(vec2(.495)-min(fwidth(u)*.46,vec2(.024)),vec2(.5),s);
   ao*=1.-.58*max(seam.x,seam.y);
   ao*=1.-.78*(1.-smoothstep(.008,.014,length(s-.467)));
   pigment*=.86+.14*hash(floor(u))+.13*noise(p.xz*123.);
   glint=.22;
 }
 vec3 ref=reflect(-eye,n);
 float up=sat(.47+.53*n.y);
 float shadow=pcf(p,n);
 if(floorMat)shadow=mix(.39+.61*shadow,shadow,smoothstep(-3.,2.,-p.z));
 float d=max(0.,dot(n,direct));
 vec3 indirect=skylight*(.46+.71*up);
 vec3 sun=keylight*(.07+.81*shadow)*d;
 vec3 wash=vec3(0.);
 for(int i=0;i<6;i++){
   vec3 line=dest[i].xyz-src[i].xyz;
   vec3 rel=p-src[i].xyz;
   float pos=dot(rel,line)/max(.001,dot(line,line));
   vec3 delta=rel-pos*line;
   float r=max(.06,mix(.068,dest[i].w,pos));
   float hot=sat(1.-dot(delta,delta)/(r*r));
   float cone=smoothstep(.0,.14,pos)*(1.-smoothstep(1.04,1.28,pos));
   float facing=max(0.,dot(n,-normalize(line)));
   wash+=lightCol[i]*cone*src[i].w*hot*hot*(.19+.81*facing);
 }
 #ifdef NORTHERN
 if(floorMat){
   for(int i=0;i<12;i++){
     vec3 beam=targets[i].xyz-movers[i].xyz;
     vec3 v=p-movers[i].xyz;
     float k=dot(beam,v)/max(.01,dot(beam,beam));
     vec3 off=v-beam*k;
     float d=dot(off,off)/sq(max(.08,targets[i].w*k));
     wash+=moverColors[i]*movers[i].w*
           sq(sat(1.-d))*smoothstep(.2,.7,k)*(1.-smoothstep(1.,1.36,k));
   }
 }
 #endif
 float under=1.-.36*exp(-max(.0,p.y)*5.)*(1.-up);
 float fres=pow(sat(1.-dot(eye,n)),4.);
 vec3 c=pigment*(indirect+sun+wash)*under;
 float strip=pow(sat(sin(ref.x*14.+ref.z*4.+.4)*.5+.5),9.);
 float highlight=pow(sat(dot(ref,direct)),metal?37.:24.);
 if(metal||finish==6.){
   #ifdef SATIN
   // A large warm side source and ceiling bounce. Narrow rails should converge
   // on their mean reflection when the normals vary by a whole lobe per pixel.
   float unresolved=smoothstep(.15,1.1,length(fwidth(n)));
   float panel=pow(sat(.5+.5*dot(ref,normalize(vec3(-.46,.65,.61)))),7.);
   float bounce=smoothstep(-.54,.89,ref.y);
   float shine=mix(.13+.29*bounce+.46*panel+.12*fres,.35,unresolved);
   vec3 tint=metal?ink:vec3(.14);
   c=c*(metal?.61:.84)+tint*shine*mix(skylight,keylight,.82)*(.78+.22*shadow);
   glint=(metal?.15:.086)*(1.-unresolved);
   c=esMetal(c,n,eye,finish==7. ? .42 : metal ? .27 : .36);
   #else
   float shine=pow(sat(.62+.38*cos(ref.x*17.+ref.z*9.+.65)),10.);
   float soft=pow(sat(.51+.49*sin(ref.z*5.-ref.x*6.)),6.);
   vec3 colour=metal?ink:vec3(.29);
   c=c*(metal?.53:.8)+colour*(.09+1.09*shine+.46*soft+.73*strip+.53*fres)*
      mix(skylight,keylight,sat(.63+ref.y*.42))*(.54+.52*shadow);
   if(finish==7.)c*=.86+.14*noise(vec2(p.y*200.,p.x*13.+p.z*13.));
   glint=.73;
   #endif
 }
 c+=glint*keylight*highlight*shadow;
 if(floorMat){
   float d2=dot(p.xz,p.xz);
   c+=vec3(1.,.91,.79)*(.072*exp(-d2*.36)+.034*exp(-d2*.067));
   c+=wash*(.32+.21*fres);
   c=esDeck(c,p,finish==5. ? .47 : .32,finish==5. ? .76 : 1.);
   c+=sheen*glint*(.28+.54*fres)*(.76+.3*noise(p.xz*vec2(17.,1.62)))*
     (.17+strip)*mix(skylight,keylight,.55);
   #ifdef HALL_BANKS
    c*=.33+.67*hall.x;
    c+=stencilLight(p)*smoothstep(.8,.99,n.y);
   #endif
   c*=singerContact(p.xz,vec2(10.,38.),vec2(2.8,3.),vec2(.84,.19));
 }
 // A 4 mm edge roll on cabinet panels. Fade with the pixel footprint
 // instead of adding polygons to every stair and speaker enclosure.
 if(panelSize.x>0.&&!floorMat){
   vec2 toEdge=min(st,1.-st)*panelSize;
   vec2 pixel=max(vec2(.0001),fwidth(st)*panelSize);
   vec2 rim=(1.-smoothstep(.001*vec2(1.),.0045+pixel,toEdge))*min(vec2(1.),.006/pixel);
   c+=max(rim.x,rim.y)*(.07+.20*d)*(metal?.81:.48)*mix(skylight,keylight,up)*(.44+.56*shadow);
 }
 c*=ao*sqrt(max(0.,showLight));
 float haze=1.-exp(-.00126*max(0.,length(p-cameraPosition)-9.)*max(0.,length(p-cameraPosition)-9.));
 c=mix(c,atmospheric,haze*.74);
 gl_FragColor=vec4(c,1.);
}
`;
// Keep the synchronous builder for tools and standalone scenes.
function build(...args){
 const steps=buildSteps(...args);
 let part;
 do{part=steps.next()}while(!part.done);
 return part.value
}
function* buildSteps(name,root,renderer,primeSurfaces,deferMap){
 const surfaces=window.StageSurfaces.create();
 const batches=new Map(),geoCache=new Map(),materials=new Map(),hooks=[],studio=new T.Group(),glowGroup=new T.Group();
 let seed=407;
 const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
 const shadowSize=2048;
 const rt=new T.WebGLRenderTarget(shadowSize,shadowSize,{minFilter:T.NearestFilter,magFilter:T.NearestFilter});
 rt.depthTexture=new T.DepthTexture(shadowSize,shadowSize,T.UnsignedIntType);
 const rows=()=>Array.from({length:6},()=>new T.Vector4(0,8,0,0));
 const U={...surfaces.uniforms,sec:{value:0},level:{value:0},showLight:{value:1},singer:{value:0},singerFoot:{value:V(0,0,1)},sheen:{value:1},lightMatrix:{value:new T.Matrix4()},
 shadowMapStage:{value:rt.depthTexture},src:{value:rows()},dest:{value:rows().map(v=>v.set(0,0,0,1))},
 lightCol:{value:rows().map(()=>V())},direct:{value:V()},skylight:{value:V()},keylight:{value:V()},atmospheric:{value:V()}};
 if(name==='aurora'){
   for(const key of ['movers','targets'])U[key]={value:Array.from({length:12},()=>new T.Vector4())};
   U.moverColors={value:Array.from({length:12},()=>V())}
 }
 if(name==='foundry'||name==='aurora')U.scenicLight={value:1};
 // Each pair is mirrored. Aurora's front electric uses six fixtures per side.
 const {pair,order}={
   aurora:{pair:[6,12]},
   foundry:{pair:[2,5],order:[1,2,0]},
   lumen:{pair:[1,4],order:[2,1,0]},
   glacier:{pair:[2,5],order:[0,1,2]},
   celestia:{pair:[2,5],order:[0,2,1]},
   vermilion:{pair:[2,5],order:[1,0,2]}
 }[name]||{};
 if(pair){
   U.hall={value:new T.Vector4(1,1,1,1)};
   U.wheel={value:new T.Vector4(0,0,0,0)};
   U.projectors={value:[new T.Vector4(),new T.Vector4()]};
   U.poolTint={value:[V(),V()]};
   root.userData.screenLight={value:1};
 }
 // The lens, volumetric cone, receiver and flares all use this final target.
 // Back-wall washes can be refocused onto the floor for a gobo pair, but a
 // live sweep or a hard cue always retains its motor path.
 function hallAim(c,id,pivot,target,level){
   if(!pair)return level;
   const a=c?.arena,effect=c?.ld?.effect,side=Math.sign(pivot.x);
   const front=pair.includes(id),aurora=name==='aurora';
   if(effect==='magentaOutro')return 0;
   if(effect==='eclipsePillars'&&aurora){
     // The rear electric is behind the LED wall. Aim only the front row
     // around both sides of the singer, clear of the portrait sightline.
     if(id<6||(id-6)%6>2)return 0;
     target.set(pivot.x-side*1.58,0,-1.26);
     level=1.12
   }else if(!aurora&&(effect==='eclipsePillars'||effect==='whiteMatrix')){
     // Three pairs per house, wired in different orders. Pull the inside
     // pair onto the visible apron, leaving the outside two upstage.
     const rank=order[id%3];
     const x=effect==='eclipsePillars'?.87+rank*1.06:rank===0?1.43:rank===1?3.58:4.83;
     target.set(side*x,0,-.81-.45*rank);
     level=1.14
   }else if(a?.projectPair&&front){
     target.set(side*(2.18+.48*sin(2*tau*a.phase)),0,-.38+.72*cos(tau*a.phase));
     if(a.goboManual&&!effect)level=Math.max(level,.76)
   }
   const zone=aurora?(id>=6?'front':'overhead'):front?'front':'overhead';
   return level*(a?.[zone]??1)
 }
 const stencilIds={iris:1,spokes:2,shards:3,rings:4};
 function updateHall(t,c){
   const a=c?.arena,shape=c?.ld?.effect;
   const screen=a?.screen??1,deck=a?.deck??1,wings=a?.wings??1,crowd=a?.crowd??1;
   const trim=shape==='magentaOutro'?0:shape==='iceLattice'||shape==='emeraldBlades'?.13:
     shape==='whiteMatrix'?.25:shape==='eclipsePillars'?.57:1;
   const wave=a?.wave??-1;
   const stencil=stencilIds[a?.gobo]||0;
   U.hall.value.set(deck,screen,wings,crowd).multiplyScalar(trim);
   U.wheel.value.set(wave,wave<0?0:a?.hall==='echo'?1:.36,stencil,t*.185);
   root.userData.screenLight.value=screen*(U.scenicLight?.value??trim);
   if(!stencil){
     for(const lamp of U.projectors.value)lamp.w=0;
     return
   }
   for(let i=0;i<2;i++){
     const id=pair[i],j=id<6?id:id-6;
     const from=(id<6?U.src:U.movers)?.value[j],to=(id<6?U.dest:U.targets)?.value[j];
     const tint=(id<6?U.lightCol:U.moverColors)?.value[j];
     const lamp=U.projectors.value[i];
     lamp.w=0;
     if(!from||!to||!tint||!from.w||to.y>.08||from.y<=to.y)continue;
     const flux=from.w*(a.goboPower??1);
     lamp.set(to.x,to.z,1/Math.max(.12,to.w),flux*(id<6?.96:2.3));
     U.poolTint.value[i].copy(tint)
   }
 }
 function mood(ambient,key,air,dir=V(-4,9,4)){
   U.skylight.value.fromArray(rgb(ambient).toArray());U.keylight.value.fromArray(rgb(key).toArray());
   U.atmospheric.value.fromArray(rgb(air).toArray());U.direct.value.copy(dir.normalize())
 }
 // MSAA can evaluate a varying just outside its edge, where pow() has no value.
 // A float target would keep that pixel broken through bloom, so stop it here.
 // Test the exponent bits: D3D compilers are free to drop isnan().
 const finite=code=>code.replace(/void main\s*\(\s*\)/,'void paintSurface()')+
   '\nvoid main(){paintSurface();vec4 o=gl_FragColor;gl_FragColor=any(equal(floatBitsToUint(o)&0x7f800000u,uvec4(0x7f800000u)))?vec4(0.):max(o,vec4(0.));}';
 function shader(code,extra={},opts={}){
   code=finite(code);
   if(code.includes('esDeck(')||code.includes('esMetal('))code=window.StageSurfaces.material+code;
   return new T.ShaderMaterial({uniforms:{...U,...extra},vertexShader:vertex,fragmentShader:common+(pair?hallSurface:'\n')+code,side:T.DoubleSide,...opts})
 }
 function mat(f){
   if(typeof f!=='number')return f;
   if(!materials.has(f)){
     const material=shader(lit,{finish:{value:f}},{defines:name==='aurora'?{SATIN:1,NORTHERN:1}:{SATIN:1}});
     material.defaultAttributeValues.panelFace=[0];
     materials.set(f,material)
   }
   return materials.get(f)
 }
 function geom(key,make){if(!geoCache.has(key))geoCache.set(key,make());return geoCache.get(key)}
 function place(g,p,scale,rot,col,f=0){
   const material=mat(f),k=g.id+':'+material.id;
   if(!batches.has(k))batches.set(k,{g,material,f,items:[]});
   const m=new T.Matrix4().compose(p,rot||Q(),scale);
   batches.get(k).items.push([m,rgb(col)]);return m
 }
 const unit=V(1,1,1);
 function box(x,y,z,w,h,d,c,f=0,a=0){
   const g=geom('box',()=>{
     const panel=new T.BoxGeometry();
     panel.setAttribute('panelFace',new T.BufferAttribute(new Uint8Array(panel.attributes.position.count).fill(1),1));
     return panel
   });
   place(g,V(x,y,z),V(w,h,d),typeof a==='number'?Q(0,a):a,c,f)
 }
 function tube(a,b,r,c,f=0,n=10,top=1){
   let axis=b.clone().sub(a),L=axis.length();if(L<.0001)return;
   let g=geom('tube'+n+'-'+top,()=>new T.CylinderGeometry(top,1,1,n));
   place(g,a.clone().lerp(b,.5),V(r,L,r),new T.Quaternion().setFromUnitVectors(Y,axis.normalize()),c,f)
 }
 function drum(x,y,z,r,h,c,f=0,n=40,top=1){tube(V(x,y-h*.5,z),V(x,y+h*.5,z),r,c,f,n,top)}
 function ball(p,r,c,f=0,h=1){
   place(geom('sphere',()=>new T.SphereGeometry(1,12,8)),p,V(r,r*h,r),Q(),c,f)
 }
 function ring(p,r,t,c,f=1,rot=Q(PI/2),n=48){
   const ratio=t/r;
   place(geom('ring-'+ratio+'-'+n,()=>new T.TorusGeometry(1,ratio,8,n)),p,V(r,r,r),rot,c,f)
 }
 function pipe(fn,n,r,c,f=1,sides=8){
   let a=fn(0);
   for(let i=1;i<=n;i++){
    let b=fn(i/n);tube(a,b,r,c,f,sides);a=b
   }
 }
 function shell(fn,m,n,c,f,flip=false){
   const xyz=[],uv=[],idx=[];
   for(let j=0;j<=n;j++)for(let i=0;i<=m;i++){
      const p=fn(i/m,j/n);xyz.push(p.x,p.y,p.z);uv.push(i/m,j/n);
      let a=i+j*(m+1),b=a+m+1;
      if(i<m&&j<n)idx.push(...(flip?[a,b,a+1,a+1,b,b+1]:[a,a+1,b,a+1,b+1,b]))
   }
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
   g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
   place(g,V(),unit,Q(),c,f)
 }
 function cable(points,r,c=0x191821){
   const path=new T.CatmullRomCurve3(points);
   place(new T.TubeGeometry(path,32,r,7,false),V(),unit,Q(),c,0)
 }
 // Projected hot spots and the light shafts share the same aim point.
 const flareMat=new T.ShaderMaterial({
   uniforms:{showLight:U.showLight,...(pair?{hall:U.hall,wheel:U.wheel}:{})},
   vertexShader:`varying vec3 tint; varying vec2 u;
   ${pair?'uniform vec4 hall, wheel;':''}
   void main(){vec4 p=modelViewMatrix*vec4(instanceMatrix[3].xyz,1.);
    p.xy+=position.xy*instanceMatrix[0].x;u=uv;tint=instanceColor;
    ${pair?`vec3 w=instanceMatrix[3].xyz;
    float d=abs(fract(.047*w.x+.035*w.y-wheel.x+.5)-.5);
    tint*=w.y<.5?hall.x:hall.z*hall.w*mix(1.,.36+1.83*(1.-smoothstep(.018,.163,d)),wheel.y);`:''}
    gl_Position=projectionMatrix*p;}`,
   fragmentShader:`uniform float showLight; varying vec3 tint; varying vec2 u;
   void main(){vec2 p=2.*u-1.;float d=dot(p,p);
    float a=exp(-d*5.)*.23+exp(-d*36.)*.57+exp(-d*325.)+.094*exp(-abs(p.y)*93.-abs(p.x)*3.3);
    gl_FragColor=vec4(tint*a*showLight,1.);}`,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 function fixtureGlow(p,d,col,power){
   const m=flareMat.clone();
   m.uniforms.showLight=power;m.userData.skipBake=true;
   place(geom('lensHalo',()=>new T.PlaneGeometry()),p,V(d,d,d),Q(),col,m);
 }
 function glow(p,d,col,a=.6){
   place(geom('glow',()=>new T.PlaneGeometry()),p,V(d,d,d),Q(),col,flareMat);
   batches.get(geoCache.get('glow').id+':'+flareMat.id).items.at(-1)[1].multiplyScalar(a)
 }
 const ink=0x191d2c,iron=0x657185,black=0x0b0e18;
 let nextLamp=0;
 const stageBeams=[];
 const controlBank=()=>{
   const data=root.userData;
   if(!data.lampGains){data.lampGains=[];data.lightLabels=[]}
   return data
 };
 const loc=V();
 // Helper for articulated floor moving-head luminaires (emissive LED bead cluster + sweeping volumetric beam)
 const ledFaceMat=(tintHex)=>{
   const col=rgb(tintHex);
   return new T.ShaderMaterial({
     uniforms:{colour:{value:col},pulse:{value:1}},
     vertexShader:`varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
     fragmentShader:`varying vec2 uv0;uniform vec3 colour;uniform float pulse;
      void main(){
        vec2 p=uv0*2.-1.;float r=length(p);
        if(r>1.)discard;
        float core=exp(-dot(p,p)*18.);
        float ring=0.;
        for(int i=0;i<6;i++){
          float a=float(i)*1.0472;
          vec2 c=vec2(cos(a),sin(a))*.54;
          ring+=exp(-dot(p-c,p-c)*34.);
        }
        float beads=clamp(core+ring,0.,1.6);
        vec3 col=mix(colour*.35,vec3(1.,.98,.95),smoothstep(.45,1.2,beads))+colour*beads*(.9+.55*pulse);
      gl_FragColor=vec4(col*(1.-smoothstep(.88,1.,r))*min(1.,pulse*1.6),1.);
      }`
   })
 };
 // Build one rigid shell for each link of the mechanism. The foot/clamp
 // stays on the deck/truss, the fork turns on Y and the barrel tilts on X.
 // Geometry is unit-sized so mixed-size heads share the same GPU buffers.
 root.userData.specialFixtures=[];
 const shellPaint=new T.ShaderMaterial({
   vertexColors:true,uniforms:{master:U.showLight},
   vertexShader:`varying vec3 paint,n,v;
     void main(){
       vec4 p=modelViewMatrix*vec4(position,1.);
       n=normalMatrix*normal;v=-p.xyz;paint=color;
       gl_Position=projectionMatrix*p;
     }`,
   fragmentShader:`varying vec3 paint,n,v;uniform float master;
     void main(){
       vec3 N=normalize(n),V=normalize(v),L=normalize(vec3(.44,.74,.58));
       float edge=pow(1.-max(dot(N,V),0.),3.);
       float glint=pow(max(0.,dot(N,normalize(V+L))),34.);
       float strip=1.-smoothstep(.035,.12+min(.32,fwidth(N.y)),abs(reflect(-V,N).y-.43));
       vec3 c=paint*(.34+.66*max(0.,dot(N,L)))+vec3(.46,.62,.89)*(.15*edge+.25*glint+.094*strip);
       gl_FragColor=vec4(c*max(.13,master),1.);
     }`
 });
 function mechanism(fork){
   return geom(fork?'head-fork':'head-barrel',()=>{
     const xyz=[],normals=[],colors=[];
     function part(g,x,y,z,hex,tilt=0){
       g.rotateZ(tilt);g.translate(x,y,z);
       const {position,normal}=g.attributes,c=rgb(hex);
       for(const i of g.index.array){
         xyz.push(position.getX(i),position.getY(i),position.getZ(i));
         normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
         colors.push(c.r,c.g,c.b)
       }
       g.dispose()
     }
     const disc=(r,h,y,hex,r0=r)=>part(new T.CylinderGeometry(r,r0,h,24),0,y,0,hex);
     if(fork){
       disc(.132,.048,.263,0x252b38);disc(.125,.011,.28,0x747e8e);
       part(new T.BoxGeometry(.404,.053,.121),0,.238,0,0x222935);
       for(const s of halves){
         part(new T.BoxGeometry(.047,.259,.116),s*.186,.107,0,0x252b38);
         part(new T.BoxGeometry(.022,.148,.006),s*.186,.136,.06,0x586379);
         part(new T.CylinderGeometry(.073,.082,.075,20),s*.181,0,0,0x1a1d27,PI/2);
         part(new T.CylinderGeometry(.052,.052,.01,20),s*.221,0,0,0x636e7e,PI/2);
         part(new T.CylinderGeometry(.022,.022,.013,8),s*.228,0,0,0x20222a,PI/2)
       }
     }else{
       disc(.14,.27,.006,0x1b2030,.103);
       disc(.096,.021,-.133,0x0a0c13);
       for(let i=0;i<4;i++)disc(.12+i*.004,.009,-.108+i*.023,0x454e60);
       disc(.15,.052,.131,0x303849);
       disc(.151,.013,.161,0x8390a0);
       disc(.145,.022,.178,0x141823);
       disc(.124,.006,.19,0x485365);
       for(let s of halves)part(new T.BoxGeometry(.023,.116,.008),s*.057,.055,.117,0x5d6778)
     }
     const g=new T.BufferGeometry();
     for(const [id,a] of [['position',xyz],['normal',normals],['color',colors]])g.setAttribute(id,new T.Float32BufferAttribute(a,3));
     return g
   })
 }
 function movingHead(pivot,size,hung,colour){
   const pan=new T.Group(),rotor=new T.Group();
   pan.position.copy(pivot);glowGroup.add(pan);pan.add(rotor);
   const yoke=new T.Mesh(mechanism(true),shellPaint),shell=new T.Mesh(mechanism(false),shellPaint);
   yoke.scale.setScalar(size);if(!hung)yoke.rotation.x=PI;
   shell.scale.setScalar(size);pan.add(yoke);rotor.add(shell);
   const lensOffset=.194*size,faceMat=ledFaceMat(colour);
   const lens=new T.Mesh(geom('head-window',()=>new T.CircleGeometry(.117,32)),faceMat);
   lens.scale.setScalar(size);lens.rotation.x=-PI/2;lens.position.y=lensOffset;rotor.add(lens);
   const origin=V(),dir=V(),rotation=Q();
   function point(axis){
     const run=Math.hypot(axis.x,axis.z);
     pan.rotation.y=run>1e-7?Math.atan2(axis.x,axis.z):0;
     rotor.rotation.x=Math.atan2(run,axis.y);
     rotation.multiplyQuaternions(pan.quaternion,rotor.quaternion);
     dir.copy(Y).applyQuaternion(rotation);
     origin.copy(pivot).addScaledVector(dir,lensOffset)
   }
   function fixturePose(){
     lens.updateWorldMatrix(true,false);
     return {origin:V().setFromMatrixPosition(lens.matrixWorld),dir:Z.clone().transformDirection(lens.matrixWorld)}
   }
   return {rotor,faceMat,point,pivot,origin,dir,lensOffset,fixturePose}
 }
 function flyHead(hook,size,colour){
   tube(hook.clone().add(V(0,0,-.30)),hook.clone().add(V(0,0,.30)),.031,iron,1,12);
   box(hook.x,hook.y-.061*size,hook.z,.41*size,.142*size,.318*size,ink,1);
   drum(hook.x,hook.y-.134*size,hook.z,.143*size,.041*size,black,1,20);
   return movingHead(hook.clone().add(V(0,-.391*size,0)),size,true,colour)
 }
 function floorSpot(basePos,colour,phase=0,side=1,idx=0){
   const tint=rgb(colour),baseTint=tint.toArray(),paint=[];
   const bank=controlBank(),bankId=side<0?6:7;
   bank.lampGains[bankId]=1;bank.lightLabels[bankId]=side<0?'左地燈':'右地燈';
   const y=basePos.y;
   box(basePos.x,y*.5,basePos.z,.415,y,.46,black,1);
   foot(basePos.x,0,basePos.z,1.08,.96,.73);
   const head=movingHead(V(basePos.x,y+.269,basePos.z),1,false,colour);
   const {pivot,rotor,faceMat}=head;
   // Sweeping volumetric upward beam
   const cone=new T.Mesh(geom('fshaft',()=>new T.CylinderGeometry(.95,.095,1,32,1,true).translate(0,.5,0)),
    new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
      uniforms:{colour:{value:tint},strength:{value:.35},hard:{value:0},...HazeWall.uniforms},
      vertexShader:HazeWall.vertex+`varying float k;varying vec3 n,v,axis;void main(){axis=modelViewMatrix[1].xyz;
       k=uv.y;vec4 view=modelViewMatrix*vec4(position,1.);v=-view.xyz;hazeAt=(modelMatrix*vec4(position,1.)).xyz;
       n=(modelViewMatrix*vec4(normal.x,0.,normal.z,0.)).xyz;gl_Position=projectionMatrix*view;}`,
      fragmentShader:HazeWall.fragment+`varying float k;varying vec3 n,v,axis;uniform vec3 colour;uniform float strength,hard;
      void main(){float edge=abs(dot(normalize(n),normalize(v)));
       float a=mix(pow(edge,1.45),smoothstep(.0,.35,edge),hard)*smoothstep(0.,.08,k)*(1.-smoothstep(.35,1.,k));
       gl_FragColor=vec4(mix(colour,vec3(1.),.22*(1.-k)),a*strength*hazeClear(hazeAt)*hazeSmoke(hazeAt)*hazeSight(axis,normalize(v),length(v)));}`}));
   cone.position.y=head.lensOffset;rotor.add(cone);
   // Soft glowing corona at the lens aperture
   const corona=new T.Mesh(geom('fcorona',()=>new T.PlaneGeometry(1.15,1.15)),
    new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      uniforms:{colour:{value:tint},gain:{value:.7}},
      vertexShader:`varying vec2 u;void main(){u=uv;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
       p.xy+=position.xy;gl_Position=projectionMatrix*p;}`,
      fragmentShader:`varying vec2 u;uniform vec3 colour;uniform float gain;void main(){
       vec2 p=u*2.-1.;float d=dot(p,p);
       float a=exp(-d*6.)*.32+exp(-d*38.)*.68+exp(-d*240.);
       gl_FragColor=vec4(mix(colour,vec3(1.),exp(-d*60.)*.55)*a*gain,1.);}`}));
   corona.position.y=head.lensOffset+.002;rotor.add(corona);
   const beamRec={...head,color:baseTint.slice(),power:0};
   stageBeams.push(beamRec);
   const aimDir=V(),baseAim=pivot.clone().addScaledVector(V(-side*.22,.88,.34).normalize(),6);
   hooks.push((t,lvl,c)=>{
     const score=c?.choreo,smoothLvl=score?.still?.5:(c?.energy??lvl);
     const columns=name==='aurora'&&score?.mode==='bridge';
     tint.fromArray(c?c.color(Object.assign(paint,baseTint),pivot.x,true):baseTint);
     faceMat.uniforms.colour.value.copy(tint);tint.toArray(beamRec.color);
     let level;
     if(score){
       score.aim(aimDir,pivot,baseAim,true);
       // The uplights sit behind the bowed display. Keep this row on its upstage side.
       if(columns)aimDir.z=pivot.z-(aimDir.y-pivot.y)*Math.tan(4*PI/180);
       aimDir.sub(pivot).normalize();
       level=c.group(idx,true)
     }else{
       const spread=c?.spread??1;
       const pan=side*(.22+(.26+.10*smoothLvl)*spread*sin((c?.phase??t*.38)+phase+idx*.46));
       const tilt=.34+(.18+.06*smoothLvl)*spread*cos((c?c.phase*.81:t*.31)+phase*1.25+idx*.34);
       aimDir.set(-pan,.88,tilt).normalize();
       level=(.62+.34*smoothLvl+.14*sin(t*1.1+phase))*(c?.group(idx)??1)
     }
     const ld=c?.ld,shape=ld?.effect;
     if(ld)level=ld.level(level,pivot);
     if(shape==='whiteMatrix'||shape==='eclipsePillars'){
       aimDir.set(side*(shape==='eclipsePillars'?-1.45:2.2),6,.46).normalize();
       level=idx>0?1.16:0
     }else if(shape==='magentaOutro'){
       aimDir.set(-pivot.x*.06,.19,1).normalize();
       level=idx<2?4.9:0
     }
     head.point(aimDir);
     const bankLevel=U.showLight.value*bank.lampGains[bankId]*(c?.arena?.wings??1),drive=level*bankLevel;
     const len=5.4+1.6*smoothLvl,width=ld?.hard?.29:columns?.45:1.12+.18*smoothLvl;
     cone.material.uniforms.hard.value=ld?.hard?1:0;
     cone.scale.set(width,len,width);
     cone.material.uniforms.strength.value=.20*drive*(c?.haze??1);
     faceMat.uniforms.pulse.value=drive;
     corona.material.uniforms.gain.value=score?.84*drive:.52*bankLevel+.32*drive;
     cone.visible=cone.material.uniforms.strength.value!==0;
     corona.visible=corona.material.uniforms.gain.value!==0;
     beamRec.power=.45*drive
   })
 }
 function spot(hook,aim,colour,radius,strength,sweep=.85,phase=0,foam=.22,size=.88){
   const slot=nextLamp++,head=flyHead(hook,size,colour);
   const {pivot,rotor,faceMat,origin}=head;
   const tint=rgb(colour),colourVec=V(tint.r,tint.g,tint.b),baseTint=tint.toArray(),paint=[];
   const cone=new T.Mesh(geom('shaft',()=>new T.CylinderGeometry(1,1,1,36,1,true).translate(0,.5,0)),
    new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      uniforms:{colour:{value:tint},strength:{value:foam},scatter:{value:0},hard:{value:0},lens:{value:.113*size},width:{value:radius},reach:{value:1},...HazeWall.uniforms},
      vertexShader:HazeWall.vertex+`varying float k;varying vec3 n,v,axis;uniform float lens,width,reach;
      void main(){
       k=1.-uv.y;vec3 p=position;p.xz*=mix(lens,width,uv.y);p.y*=reach;
       vec4 view=modelViewMatrix*vec4(p,1.);hazeAt=(modelMatrix*vec4(p,1.)).xyz;
       // Interpolate the widened radius, not the cylinder's unit normals.
       // Unit normals would stripe the two long triangles of each segment.
       v=-view.xyz;n=mat3(modelViewMatrix)*vec3(p.x,0.,p.z);
       axis=modelViewMatrix[1].xyz;gl_Position=projectionMatrix*view;
      }`,
      fragmentShader:HazeWall.fragment+`varying float k;varying vec3 n,v,axis;uniform vec3 colour;uniform float strength,scatter,hard;
      void main(){
       vec3 normal=normalize(n),eye=normalize(v);
       float edge=abs(dot(normal,eye));
       // Distance across this very cone, measured perpendicular to its
       // projected axis. The core starts at the glass, even during a pan.
       vec3 lateral=cross(axis,eye);
       float d=dot(normal,lateral)*inversesqrt(max(.0001,dot(lateral,lateral)));
       // Seen end on there is no core to draw: every ray would count as its
       // middle and paint a flat disc over whatever hangs behind.
       float side=smoothstep(.12,.62,length(lateral)/max(.0001,length(axis)));
       float core=exp(-d*d*6.)*smoothstep(.0,.15,k)*side;
       float a=mix(pow(edge,1.65)*smoothstep(0.,.23,k)*(.38+.86*k*k),
                   smoothstep(.0,.44,edge)*(.32+.68*edge)*smoothstep(0.,.13,k)*(.52+.51*k),hard);
       float hot=scatter*core*(.74+1.19*k*k);
       vec3 light=mix(colour,vec3(1.),.28*hot/max(.0001,a+hot));
       gl_FragColor=vec4(light,(a+hot)*strength*hazeClear(hazeAt)*hazeSmoke(hazeAt)*hazeSight(axis,eye,length(v)));}`}));
   cone.position.y=head.lensOffset;cone.frustumCulled=false;rotor.add(cone);
   const bank=controlBank(),gains=bank.lampGains;
   const channel=name==='aurora'&&slot>=6?(slot<12?8:9):slot;
   if(bank.lightLabels){
     gains[channel]=1;
     bank.lightLabels[channel]=name==='aurora'&&slot>=6?(slot<12?'左掃燈':'右掃燈'):
       (hook.x<0?'左':'右')+'燈'+(slot+1);
   }
   const beamRec={...head,color:baseTint.slice(),power:0,frontBank:name==='aurora'&&slot>=6,
     goboAperture:!!pair?.includes(slot)};
   stageBeams.push(beamRec);
   // A mirrored pair shares the same lane in the score, but retains its own physical console channel.
   const lane=slot<6?slot%3:3+(slot-6)%6;
   hooks.push((t,lvl,c)=>{
      const score=c?.choreo;
      tint.fromArray(c?c.color(Object.assign(paint,baseTint),pivot.x):baseTint);
      colourVec.set(tint.r,tint.g,tint.b);tint.toArray(beamRec.color);
      let level;
      if(score){
        score.aim(loc,pivot,aim);
        level=c.group(lane)
      }else{
        const swing=sweep*(c?.spread??1),clock=c?c.phase*.81:.255*t;
        loc.copy(aim);
        loc.x+=swing*(sin(phase+clock)+.26*sin(1.53*clock+3.1*phase));loc.z+=swing*.63*sin(.835*clock+phase*2.);
        level=(.91+.078*cos(.57*t+phase)+lvl*.135)*(c?.group(slot)??1)
      }
      // The downstage truss sits over the curved IMAG wall. Keep its bridge
      // columns narrow and parallel, with four degrees of clearance downstage.
      const columns=name==='aurora'&&slot>=6&&score?.mode==='bridge';
      const ld=c?.ld,shape=ld?.effect;
      if(ld)level=ld.level(level,pivot);
      // The first electric fans out from the raked ceiling. Only the second
      // electric is on the downstage side of the LED wall and can point down.
      if(name==='aurora'&&(shape==='whiteMatrix'||shape==='layerBuild')){
        // Maintain equal tilt in depth so the shafts clear the bowed
        // cabinet's top edge. The rear centre pair is behind solid panels.
        // The inner pair of this truss starts 5.1 m apart. Rake it
        // inwards behind the singer to frame the same subject at any FOV.
        if(shape==='whiteMatrix'&&c.autoMotion&&pair.includes(slot))
          loc.set(Math.sign(pivot.x)*.34,0,-.38);
        else if(slot>=6)loc.set(pivot.x,0,pivot.z+pivot.y*.46);
        else if(lane===0)level=0;
        else loc.set(pivot.x+Math.sign(pivot.x)*(lane===1?7.2:4.3),0,-.72)
      }
      level=hallAim(c,slot,pivot,loc,level);
      const width=ld?.hard?.235:shape==='layerBuild'?.39:columns?.45:
        c?.arena?.projectPair&&pair?.includes(slot)?1.85:radius;
      if(columns)loc.z=pivot.z+(pivot.y-loc.y)*Math.tan(4*PI/180);
      const strengthNow=strength*level*U.showLight.value*(gains[channel]??1);
      faceMat.uniforms.colour.value.copy(tint);
      faceMat.uniforms.pulse.value=strengthNow*(c?.lightStudy?3:1);
      head.point(head.dir.subVectors(loc,pivot).normalize());
      if(slot<6){
        U.src.value[slot].set(origin.x,origin.y,origin.z,strengthNow);
        U.dest.value[slot].set(loc.x,loc.y,loc.z,width);
        U.lightCol.value[slot].copy(colourVec)
      }
      if(slot>=6&&U.movers){
        U.movers.value[slot-6].set(origin.x,origin.y,origin.z,strengthNow*.48);
        U.targets.value[slot-6].set(loc.x,loc.y,loc.z,width);
        const wash=U.moverColors.value[slot-6];
        if(score)wash.copy(colourVec);
        else if(slot%2)wash.set(.28,.83,1);
        else wash.set(.61,.35,1);
      }
      const reach=1+.24*(score?.focusWeight??0);
      const uniforms=cone.material.uniforms;
      uniforms.width.value=width*reach;
      uniforms.reach.value=origin.distanceTo(loc)*reach;
      uniforms.hard.value=ld?.hard?1:0;
      const front=beamRec.frontBank&&(shape==='whiteMatrix'||shape==='layerBuild');
      uniforms.scatter.value=ld?.hard?0:front?.48:c?.rays||0;
      // Celestia is a bright gilded room, so its beams need less haze to read.
      const scatter=(ld?.hard&&pair?.47:front?.56:foam)*(name==='celestia'?.46:1);
      uniforms.strength.value=scatter*strengthNow*(c?.haze??1)*HazeWall.passes(origin,loc);
      cone.visible=uniforms.strength.value!==0;
      beamRec.power=.45*strengthNow
   })
 }
 function gantry(a,b,w=.38,colour=iron){
   const d=b.clone().sub(a).normalize(),x=d.clone().cross(abs(d.y)>.9?Z:Y).normalize().multiplyScalar(w*.5);
   let y=x.clone().cross(d),n=Math.ceil(a.distanceTo(b)/(w*1.12));
   const at=(u,s,t)=>a.clone().lerp(b,u).addScaledVector(x,s).addScaledVector(y,t);
   for(let s of halves)for(let t of halves)tube(at(0,s,t),at(1,s,t),.042,colour,1);
   for(let i=0;i<n;i++){
     let u=i/n,v=(i+1)/n,m=i%2?1:-1;
     for(let s of halves){
       tube(at(u,s,m),at(v,s,-m),.017,colour,1,6);tube(at(u,m,s),at(v,-m,s),.016,colour,1,6);
       if(i%5===0){tube(at(u,s,1),at(u,s,-1),.028,colour,1);tube(at(u,1,s),at(u,-1,s),.028,colour,1)}
     }
   }
 }
 const grille=shader(`void main(){
   vec2 p=st*vec2(47.,26.);
   float r=length(fract(p)-.5);
   float cover=1.-smoothstep(.25,.47,r);
   float hole=mix(cover,.56,sat(max(fwidth(p.x),fwidth(p.y))*.7));
   vec2 border=min(st,1.-st)*vec2(1.,.27);
   float rim=1.-smoothstep(.002,.008+fwidth(st.y)*.27,min(border.x,border.y));
   vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
   vec3 frame=esMetal(ink,n,v,.42)*(.28+.57*rim+.27*sat(dot(n,direct)));
   gl_FragColor=vec4(frame*(1.-.78*hole)*showLight,1.);
 }`);
 function arraySpeaker(x,y,z,n,a=0){
   const anchor=V(x,y,z);
   for(let s of halves)tube(anchor.clone().add(V(0,.46,0)),anchor.clone().add(V(.39*s,0,0)),.013,iron,1);
   box(x,y,z,1.07,.105,.72,iron,1,a);
   let p=V(x,y-.2,z);
   for(let i=0;i<n;i++){
     const q=Q(.04+i*i*.009,a,0);
     const pos=(u,v,w)=>V(u,v,w).applyQuaternion(q).add(p);
     place(geoCache.get('box'),p,V(1.04,.304,.73),q,ink,0);
     place(geoCache.get('box'),pos(0,0,.365),V(.962,.258,.019),q,0x3d414a,grille);
     for(let s of halves){
       place(geoCache.get('box'),pos(s*.528,0,0),V(.021,.175,.34),q,black,0);
       tube(pos(s*.52,-.17,-.224),pos(s*.52,.167,-.224),.024,iron,1)
     }
     place(geoCache.get('box'),pos(0,-.087,.378),V(.08,.031,.007),q,0xb7aa81,1);
     p=pos(0,-.325,0)
   }
 }
 const contact=shader(`void main(){
     vec2 p=st*2.-1.;
     float a=exp(-dot(p,p)*3.16);
     gl_FragColor=vec4(1.-ink*a,1.);
   }`,{},{transparent:true,depthWrite:false,blending:T.MultiplyBlending});
 function foot(x,y,z,w,d,amount=.8,angle=0){
   let g=geom('foot',()=>new T.PlaneGeometry());
   place(g,V(x,y+.004,z),V(w,d,1),Q(-PI/2,angle),0xffffff,contact);
   batches.get(g.id+':'+contact.id).items.at(-1)[1].multiplyScalar(amount)
 }
 function reflectedPatch(x,z,w,d,colour,intensity,y=.005,a=0){
   const patch=geom('patch',()=>new T.PlaneGeometry());
   place(patch,V(x,y,z),V(w,d,1),Q(-PI/2,a),colour,splash);
   batches.get(patch.id+':'+splash.id).items.at(-1)[1].multiplyScalar(intensity)
 }
 const splash=shader(`void main(){
   vec2 p=st*2.-1.;float w=exp(-dot(p,p)*4.35);
   gl_FragColor=vec4(ink*w*(.86+.13*noise(worldP.xz*vec2(5.,14.))),1.);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 const made={T,stageBeams,fixtureGlow,root,studio,glowGroup,V,Q,Y,Z,halves,rand,PI,tau,cos,sin,sqrt,abs,pow,rgb,U,hooks,mat,mood,shader,place,geom,box,tube,drum,ball,ring,pipe,shell,cable,glow,spot,floorSpot,movingHead,flyHead,ledFaceMat,gantry,arraySpeaker,reflectedPatch,foot,ink,iron,black,grille};
 made.hallAim=hallAim;
 made.primeSurfaces=primeSurfaces;
 made.deferMap=deferMap;
 // Most sets are immediate. Procedural sets can pause between complete
 // components without putting a partially built scene on programme.
 const construction=productions[name](made);
 if(construction?.next)yield* construction;
 if(typeof LiveLighting!=='undefined')LiveLighting.install(name,made);
 if(['aurora','shore','abyss','pocket','foundry'].includes(name)&&typeof StageMesh!=='undefined'&&StageMesh.has(name)){
   const finishes=new Map();
   StageMesh.mount(made,name,(label)=>{
      const id=parseInt(label,10);
      if(id<8)return id;
      if(finishes.has(id))return finishes.get(id);
      const code={
        8:'float n=noise(worldP.xy*4.6+worldP.zz);vec3 l=ink*vec3(.52,.79,.91)*(.4+.22*n+.39*sat(norm.y));l+=vec3(.008,.10,.11)*sq(sat(norm.y))*sin(worldP.x*2.+sec*.31);l=mix(l,vec3(.026,.25,.394),smoothstep(8.,42.,length(cameraPosition-worldP))*.86);',
        9:'float t=worldP.x*.83+worldP.y*.87+sec*.46;vec3 l=ink*(.81+.145*sin(t)+.16*level);',
        10:'vec3 l=ink*(.64+.12*norm.z)+vec3(.18,.068,.081);',
        11:'vec3 l=ink*(skylight*.63+keylight*(.11+.53*abs(dot(normalize(norm),direct))));l+=vec3(.16,.071,.016)*pow(1.-sat(abs(dot(normalize(cameraPosition-worldP),normalize(norm)))),3.);'
      }[id];
      const m=shader('void main(){'+code+'gl_FragColor=vec4(l*showLight,1.);}');
      if(id===11)m.vertexShader=vertex.replace('gl_Position=','worldP.x+=.027*sin(sec*.88+worldP.x*1.1+worldP.y)*smoothstep(2.,6.,worldP.y);gl_Position=');
      finishes.set(id,m);return m
   })
 }
 yield;
 for(const {g,material,items,f} of batches.values()){
   const m=new T.InstancedMesh(g,material,items.length);m.userData.finish=typeof f==='number'?f:-1;
   items.forEach(([mx,col],i)=>{m.setMatrixAt(i,mx);m.setColorAt(i,col)});
   // Only rigid scenery has reliable CPU bounds. Let Three test each whole
   // batch per camera without rewriting instance buffers or touching sprites.
   m.frustumCulled=material.userData.rigid===true||
     (material.vertexShader===vertex&&!('WIND' in material.defines));
   if(f===flareMat||f===splash){m.renderOrder=f===flareMat?5:1}
   if(material.transparent||f===3||material.userData.skipBake)glowGroup.add(m);
   else studio.add(m)
 }
 // Bake a depth map of stationary architecture once. The animated heads and luminous haze are excluded.
 const light=new T.OrthographicCamera(-18,18,14,-14,37,84);
 const centre=V(0,2,-5);
 light.position.copy(centre).addScaledVector(U.direct.value,42);light.lookAt(centre);light.updateMatrixWorld();
 U.lightMatrix.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse);
 const bake=new T.Scene();bake.add(studio);
 if(studio.children.length)surfaces.bake(studio);
 yield;
 // A GLB owns its PBR materials. With no built-in architecture there is
 // no receiver of this depth texture and no need to allocate or clear it.
 if(studio.children.length){
   let shadow=depthMaterials.get(renderer);
   if(!shadow){
     shadow=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false});
     depthMaterials.set(renderer,shadow)
   }
   bake.overrideMaterial=shadow;
   const originalTarget=renderer.getRenderTarget();
   try{renderer.setRenderTarget(rt);renderer.clear();renderer.render(bake,light)}
   finally{renderer.setRenderTarget(originalTarget)}
 }
 root.add(studio,glowGroup);
 function update(t,lvl=0,actor=false,finish='venue',intensity=1,cue=null){
   U.showLight.value=intensity*(cue?.master??1);
   if(U.scenicLight){
     // Only duck self-lit scenery on the four still cues. The follow and footlights run independently.
     const a=cue?.choreo;
     const trim=a?.mode==='outro'?.12+.36*a.top:a?.mode==='bridge'?.32:.44;
     const effect=cue?.ld?.effect;
     U.scenicLight.value=effect==='magentaOutro'?0:
       effect==='iceLattice'||effect==='emeraldBlades'?.06:
       effect==='whiteMatrix'?.14:effect==='layerBuild'?.16:
       a?.still?Math.min(1,U.showLight.value*trim):1
   }
   if(cue)lvl=cue.energy;
   U.sec.value=HazeWall.clock.value=t;U.level.value=lvl;U.singer.value=actor?1:0;U.sheen.value=({dry:0,soft:.64,glass:1.66})[finish]??.36;
   for(const fn of hooks)fn(t,lvl,cue,finish);
   if(pair)updateHall(t,cue);
   if(studio.children.length)surfaces.venue(U);
   window.stageBeams=root.userData.opticalPaths||stageBeams
 }
 update(0);
 return {update,beams:stageBeams,lights:U,dispose:()=>{if(window.stageBeams===(root.userData.opticalPaths||stageBeams))window.stageBeams=[];surfaces.dispose();rt.dispose()}}
}
return {add:(id,builder)=>{productions[id]=builder},remove:id=>{if(/^local-/.test(id))delete productions[id]},build,buildSteps,releaseDepth,has:id=>!!productions[id]};
})();
