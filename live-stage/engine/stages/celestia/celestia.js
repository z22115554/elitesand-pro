'use strict';
// Celestia Opera. The models, their contact shadows and the constants below come
// from tools/live-stage-celestia.py. Everything that moves is a pure function of
// the song clock and the section sheet, so seeks and split previews always agree.
LiveStages.add('celestia',k=>{
 const {T,V,Q,U,root,hooks,shader,mood,spot,PI}=k,{sin,cos,min,max,abs,exp}=Math,tau=PI*2;
 const quality=()=>globalThis.StageQuality?.sample()||{full:true,mirror:true,crystals:true};
 const hall={z:-1.5,r:11.6,half:8*PI/180,tier:2.42,base:.32,bays:[54,70,86,102]};
 const heart=V(0,3.95,-7.2),window0=V(0,3.95,-10.4),R=3.75,crown=V(0,7.9,-5.6),crownR=4.9;
 root.userData.lampGains=Array(6).fill(1);
 mood(0x6d6c98,0xffdcae,0x151a3b,V(-4,8,5));

 // ------------------------------------------------------- baked textures
 // One render each at build time replaces noise stacks on most of the screen.
 function bakeTexture(w,h,body,repeat){
   const rt=new T.WebGLRenderTarget(w,h,{depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,
     wrapS:repeat?T.RepeatWrapping:T.ClampToEdgeWrapping,wrapT:repeat?T.RepeatWrapping:T.ClampToEdgeWrapping});
   const m=new T.ShaderMaterial({depthTest:false,depthWrite:false,
     vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
     fragmentShader:`varying vec2 u;
     float h1(vec2 v){vec3 a=fract(vec3(v.xyx)*vec3(.1655,.1772,.1825));a+=dot(a,a.yzx+19.79);return fract((a.x+a.z)*a.y);}
     float n1(vec2 v,float p){vec2 f=fract(v),i=floor(v);f=f*f*(3.-2.*f);vec2 j=mod(i+1.,p);i=mod(i,p);
       return mix(mix(h1(i),h1(vec2(j.x,i.y)),f.x),mix(h1(vec2(i.x,j.y)),h1(j),f.x),f.y);}
     float fb(vec2 v,float p){float s=0.,a=.53;for(int i=0;i<6;i++){s+=a*n1(v,p);v=v*2.+7.;p*=2.;a*=.49;}return s;}
     `+body});
   const quad=new T.Mesh(new T.PlaneGeometry(2,2),m),camera=new T.Camera();
   quad.frustumCulled=false;
   const paint=()=>{
     const old=renderer.getRenderTarget();
     try{renderer.setRenderTarget(rt);renderer.render(quad,camera)}
     finally{renderer.setRenderTarget(old)}
   };
   // If a newer stage wins before painting, the texture and its unused
   // program still belong to this scene's normal disposal path.
   reusable.push(rt,quad.geometry,m);
   if(!k.deferMap?.(quad,camera,paint))paint();
   return rt.texture
 }
 // R: stone veins. G: fine grain. B: cloud.
 const grainMap=bakeTexture(512,512,`void main(){
   float a=fb(u*5.,5.),b=fb(u*9.+a*1.4,9.);
   float vein=1.-smoothstep(.0,.05,abs(fb(u*6.+vec2(b,a)*1.1,6.)-.5));
   float hair=1.-smoothstep(.0,.018,abs(fb(u*13.+a*2.,13.)-.52));
   gl_FragColor=vec4(sat1(vein*.75+hair*.5),n1(u*190.,190.),fb(u*4.+b,4.),1.);
 }`.replace('sat1(','min(1.,'),true);
 // The opera house as the metal sees it: footlights, candle tiers, the open window.
 const houseMap=bakeTexture(512,256,`
 float blob(vec2 p,vec2 c,vec2 r){vec2 d=(p-c)/r;d.x-=0.;return exp(-dot(d,d));}
 void main(){
   vec2 p=vec2(u.x*2.-1.,u.y*2.-1.);
   vec3 c=mix(vec3(.030,.026,.070),vec3(.115,.10,.19),smoothstep(-.8,.9,p.y));
   c+=vec3(.21,.105,.045)*smoothstep(.42,.0,abs(p.y-.02))*(.6+.4*cos(p.x*12.57));
   float row=0.;
   for(int i=0;i<4;i++){float y=-.10+.17*float(i);row+=exp(-pow((p.y-y)/.024,2.))*pow(.5+.5*cos(p.x*75.4+float(i)*1.6),7.);}
   c+=vec3(1.,.66,.33)*row*.62;
   c+=vec3(1.,.82,.58)*1.05*(blob(p,vec2(-.62,.36),vec2(.10,.22))+.75*blob(p,vec2(.40,.52),vec2(.17,.11)));
   c+=vec3(.52,.62,1.)*.62*(blob(p,vec2(.72,.10),vec2(.07,.34))+.6*blob(p,vec2(-.16,.60),vec2(.24,.07)));
   c+=vec3(1.,.93,.82)*.75*blob(p,vec2(.0,-.02),vec2(.16,.13));
   c+=vec3(.30,.17,.08)*smoothstep(-.35,-1.,p.y);
   gl_FragColor=vec4(c*.62,1.);
 }`,false);
 const nebulaMap=bakeTexture(quality().full?2048:1024,quality().full?1024:512,`void main(){
   vec2 p=(u-.5)*vec2(4.,2.);
   vec2 q=vec2(fb(p*1.1+3.,64.),fb(p*1.1+9.4,64.));
   float a=fb(p*1.5+q*2.3+1.,64.),b=fb(p*2.6-q*1.7+20.,64.);
   float lane=exp(-pow((p.y*.92-p.x*.24+.20*sin(p.x*1.7)+.12)/.52,2.));
   vec3 c=vec3(.008,.013,.052)+vec3(.030,.055,.215)*pow(a,1.5)*1.5;
   c+=vec3(.10,.20,.66)*pow(max(0.,b-.20),1.5)*1.9*(.25+lane);
   c+=vec3(.66,.17,.45)*pow(max(0.,a-.26),1.7)*4.6*lane;
   c+=vec3(1.,.60,.33)*pow(max(0.,a*b-.15),1.35)*4.2*lane*lane;
   c*=.42+.58*smoothstep(.10,.62,fb(p*3.6+q*3.,64.)+.34*(1.-lane));
   for(int i=0;i<3;i++){
     float s=70.*pow(1.75,float(i));vec2 g=p*s,id=floor(g);float h=h1(id+float(i)*17.);
     vec2 o=fract(g)-.5-.32*(vec2(h1(id+3.),h1(id+8.))-.5)*2.;
     float d=dot(o,o),m=step(.948-.012*float(i),h);
     c+=m*mix(vec3(1.,.80,.60),vec3(.68,.82,1.),h1(id+5.))*exp(-d*70.)*(.35+.9*fract(h*91.))*(.75+lane*.5);
   }
   gl_FragColor=vec4(c,1.);
 }`,false);

 // ------------------------------------------------------------ materials
 const X={open:{value:0},bloom:{value:0},eclipse:{value:0},align:{value:0},candles:{value:1},pulse:{value:0},inlay:{value:1},beatClock:{value:0},
   fine:{value:1},showTint:{value:V(1,.8,.6)},heartGain:{value:.4},rain:{value:0},
   grainMap:{value:grainMap},houseMap:{value:houseMap},nebulaMap:{value:nebulaMap},
   mirrorMap:{value:null},mirrorOn:{value:0},frame:{value:new T.Vector2(W,H)}};
 const base=`
 uniform float open,bloom,eclipse,align,candles,pulse,inlay,beatClock,fine,heartGain;
 uniform vec3 showTint;
 uniform sampler2D grainMap,houseMap,nebulaMap;
 varying float ao;
 const vec3 HEART=vec3(0.,3.95,-7.2);
 // The console may isolate the singer, yet a gilded hall never goes flat black
 // before the master itself does.
 float lum(){return min(1.12,.46*sat(showLight*2.5)+.62*showLight)*(1.-.55*eclipse);}
 vec3 footlight(vec3 p,vec3 n){return vec3(1.,.60,.31)*exp(-max(0.,p.y)*.30)*(.62-.38*n.y)*.34*candles;}
 vec3 soft(vec3 c){return min(c,vec3(.70))+.30*(1.-exp(-max(c-.70,0.)/.30));}
 float area(float level){return .46+.54*level;}
 vec3 house(vec3 d,float lod){
   vec2 q=vec2(atan(d.x,-d.z)*.159155+.5,asin(clamp(d.y,-.999,.999))*.31831+.5);
   return textureLod(houseMap,q,lod).rgb*1.85;
 }
 // The star inside the sphere is a real source for everything around it.
 vec3 starlight(vec3 p,vec3 n){
   vec3 l=HEART-p;float d=dot(l,l);
   return mix(vec3(1.,.70,.40),showTint,.22)*heartGain*sat(.30+.70*dot(l*inversesqrt(d),n))*11./(7.+d);
 }
 vec3 lamps(vec3 p,vec3 n,vec3 v,float polish){
   vec3 c=vec3(0.);
   if(fine<.5)return c;
   vec3 r=reflect(-v,n);
   for(int i=0;i<6;i++){
     if(src[i].w<.01)continue;
     vec3 ray=dest[i].xyz-src[i].xyz,a=p-src[i].xyz;
     float t=dot(a,ray)/dot(ray,ray);
     if(t<0.||t>1.35)continue;
     vec3 off=a-t*ray;
     float w=max(.09,mix(.10,dest[i].w,t)),d=dot(off,off)/(w*w);
     if(d>9.)continue;
     vec3 l=-normalize(a);
     float feather=smoothstep(0.,.06,t)*(1.-smoothstep(1.,1.35,t));
     c+=lightCol[i]*src[i].w*feather*((.88*sq(sat(1.-.87*d))+.15*exp(-1.35*d))*(.18+.82*sat(dot(l,n)))
       +polish*.6*exp(-.3*d)*pow(sat(dot(l,r)),24.));
   }
   return c;
 }
 vec3 face(vec3 v){vec3 n=normalize(norm);return dot(n,v)<0.?-n:n;}
 #ifdef BOX
 // Candle brackets on the columns either side and the lit room behind the arch.
 vec3 candlelight(vec3 n){
   vec3 p=localP;float f=.93+.07*sin(sec*7.+worldP.x*3.+worldP.y*5.);
   vec2 a=vec2(1.63-abs(p.x),p.y-1.52);
   float d=dot(a,a)+sq(p.z-.34);
   vec3 c=vec3(1.,.58,.27)*.46/(.10+d)*exp(-d*.55)*f;
   float room=exp(-1.15*(sq(p.x)*.45+sq(p.y-1.62)*1.1+sq(p.z+.72)));
   return (c+vec3(1.,.50,.21)*room*1.35*smoothstep(.05,-.22,p.z))*candles;
 }
 #else
 vec3 candlelight(vec3 n){return vec3(0.);}
 #endif
 `;
 const vertexHead='attribute float occ;varying float ao;\n';
 function make(code,options={},defines){
   const m=shader(base+code,X,options);
   m.vertexShader=vertexHead+m.vertexShader.replace('ink=vec3(1.);','ink=vec3(1.);ao=occ;');
   if(defines)m.defines={...m.defines,...defines};
   return m
 }
 const marbleCode=`void main(){
   if(worldP.y<-.03&&length(worldP.xz-vec2(0.,2.))<16.4)discard;
   vec3 p=worldP,v=normalize(cameraPosition-p),n=face(v);
   vec3 w=abs(n);vec2 q=w.y>.62?p.xz:w.x>w.z?p.zy:p.xy;
   vec3 g=texture2D(grainMap,q*.21+localP.z*.03).rgb;
   vec3 stone=ink*mix(vec3(1.),vec3(.66,.62,.70),.62*g.r)*(.90+.16*g.b);
   stone=mix(stone,ink*vec3(.97,.76,.52),.22*smoothstep(.86,1.,g.r));
   float shade=pcf(p,n),cavity=ao*ao*(.35+.65*ao);
   vec3 light=skylight*(.86+.50*n.y)*cavity+keylight*.80*sat(dot(n,direct))*(.34+.66*shade)*mix(.6,1.,ao);
   light+=(starlight(p,n)*.70+footlight(p,n)+candlelight(n))*mix(.35,1.,ao);
   vec3 c=stone*light*area(hall.x);
   c+=stone*lamps(p,n,v,.18)*.30;
   c+=house(reflect(-v,n),2.6)*(.035+.30*pow(1.-sat(dot(n,v)),4.))*ao;
   c+=stone*showTint*bloom*.055*(.5+.5*n.y);
   gl_FragColor=vec4(soft(mix(c,atmospheric*.62,.30*smoothstep(14.,32.,length(cameraPosition-p)))*lum()),1.);}`;
 const goldCode=`void main(){
   if(worldP.y<-.03&&length(worldP.xz-vec2(0.,2.))<16.4)discard;
   vec3 p=worldP,v=normalize(cameraPosition-p),n=face(v);
   float unresolved=smoothstep(.10,.9,length(fwidth(n)));
   float grain=texture2D(grainMap,(p.xy+p.zz)*1.3).g;
   vec3 r=reflect(-v,n);
   float f=pow(1.-sat(dot(n,v)),4.);
   vec3 metal=mix(ink*vec3(.50,.30,.20),ink,smoothstep(.10,.85,ao));
   vec3 c=metal*house(r,mix(.8+grain*.8,3.8,unresolved))*(2.05+.5*f)*mix(.34,1.,ao);
   c+=metal*(skylight*.26+keylight*.34*sat(dot(n,direct)))*ao;
   c+=metal*(starlight(p,n)*(1.05+.9*pow(sat(dot(r,normalize(HEART-p))),5.))+candlelight(n)*.85+footlight(p,n)*.9)*mix(.4,1.,ao);
   c+=vec3(1.,.86,.62)*f*(.16+.60*eclipse)*ao;
   c+=metal*eclipse*1.5*exp(-abs(length(p.xy-HEART.xy)-2.9)*1.1)*step(p.z,-4.)*(.30+.70*f);
   c+=metal*lamps(p,n,v,.9)*.40;
   c=mix(c,esMetal(c,n,v,.29),ao*.55);
   c+=metal*showTint*bloom*.09;
   gl_FragColor=vec4(soft(c*area(hall.z)*lum()),1.);}`;
 const velvetCode=`void main(){
   vec3 p=worldP,v=normalize(cameraPosition-p),n=face(v);
   float rim=pow(1.-sat(dot(n,v)),2.);
   vec3 light=skylight*.52*(.5+.5*n.y)+candlelight(n)*1.5+starlight(p,n)*.34;
   vec3 c=ink*light*(.45+.55*ao)*ao+ink*vec3(1.2,.62,.72)*rim*(.10+candlelight(n)*.55)*ao;
   gl_FragColor=vec4(c*lum(),1.);}`;
 const lapisCode=`void main(){
   if(worldP.y<-.03&&length(worldP.xz-vec2(0.,2.))<16.4)discard;
   vec3 p=worldP,v=normalize(cameraPosition-p),n=face(v);
   vec2 q=(p.xy-HEART.xy);float a=atan(q.y,q.x);
   vec3 g=texture2D(grainMap,q*.34).rgb;
   vec3 c=mix(vec3(.018,.040,.20),vec3(.055,.13,.46),g.b)+vec3(.86,.60,.24)*smoothstep(.72,1.,g.r)*.42;
   c=c*(skylight*1.1+starlight(p,n)*.9+.10)*ao+house(reflect(-v,n),1.8)*(.07+.5*pow(1.-sat(dot(n,v)),3.));
   float chase=pow(.5+.5*cos(a*2.-beatClock*1.5708),12.);
   c+=vec3(.16,.34,1.)*chase*(.10+.34*bloom+.22*align);
   gl_FragColor=vec4(c*area(hall.y)*lum(),1.);}`;
 const gemCode=`void main(){
   if(worldP.y<-.03&&length(worldP.xz-vec2(0.,2.))<16.4)discard;
   vec3 p=worldP,v=normalize(cameraPosition-p),n=face(v);
   vec2 q=p.xy-HEART.xy;float a=fract(atan(q.y,q.x)/6.28318+.75);
   float turn=fract(-beatClock/16.),d=abs(fract(a-turn+.5)-.5)*12.;
   vec3 inner=house(refract(-v,n,.66),1.).bgr;
   vec3 c=ink*vec3(.42,.62,1.)*(.20+inner*1.1)+house(reflect(-v,n),.6)*(.16+.8*pow(1.-sat(dot(n,v)),3.));
   c+=mix(vec3(.45,.68,1.),showTint,.35)*(exp(-d*1.6)*(.35+.9*pulse)+.20*bloom+.26*align);
   gl_FragColor=vec4(c*(.12+.88*lum()),1.);}`;
 const lampCode=`void main(){
   if(worldP.y<-.03&&length(worldP.xz-vec2(0.,2.))<16.4)discard;
   #ifdef STRIP
     float wave=(.55+.45*min(1.6,response(.05*worldP.x+.31*worldP.y)));
     vec3 c=mix(ink,showTint*1.15,.22+.5*bloom)*(.42+.40*bloom+.30*pulse*bloom)*wave*area(hall.x);
   #else
     float f=.92+.08*sin(sec*8.3+worldP.x*7.+worldP.y*11.);
     vec3 c=ink*(.95+.22*bloom)*f*mix(.16,1.,candles)*area(hall.w);
   #endif
   gl_FragColor=vec4(c*lum(),1.);}`;
 const box={BOX:1};
 const mats={
   Marble:make(marbleCode),Gold:make(goldCode),Lapis:make(lapisCode),Gem:make(gemCode),
   BoxMarble:make(marbleCode,{},box),BoxGold:make(goldCode,{},box),Velvet:make(velvetCode,{},box),
   Lamp:make(lampCode),Strip:make(lampCode,{},{STRIP:1})
 };
 // Self-lit parts are kept out of the stationary shadow map.
 for(const id of ['Lamp','Strip'])mats[id].userData.skipBake=true;

 // -------------------------------------------------------------- the house
 const model={},fineMeshes=[],mirrorHidden=[],own=new T.Group();
 for(const part of StageMesh.parts('celestia'))(model[part.object]??={})[part.name]=part;
 const one=V(1,1,1);
 // Exact counts are known here, so skip the engine's per-item batches and keep
 // a handle on the ornament that the high-performance mode leaves out.
 function set(object,name,poses,material){
   const part=model[object][name],mesh=new T.InstancedMesh(part.geometry,material,poses.length);
   const colour=k.rgb(part.hex);
   poses.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,colour)});
   mesh.userData.finish=-1;
   if(name.endsWith('*')){fineMeshes.push(mesh);mirrorHidden.push(mesh)}
   return mesh
 }
 function furnish(object,poses,boxed=false,target=k.studio){
   for(const name of Object.keys(model[object])){
     const kind=name.replace('*','');
     const material=kind==='Iron'?k.mat(0):kind==='Lamp'?(object==='Stairs'?mats.Strip:mats.Lamp):
       boxed&&mats['Box'+kind]||mats[kind];
     const mesh=set(object,name,poses,material);
     // Trim that a rippled reflection cannot resolve is drawn once only.
     if(['Sconce','Crown','Cradle'].includes(object)||['Column','Stairs','Cornice'].includes(object)&&kind!=='Marble')mirrorHidden.push(mesh);
     (kind==='Lamp'?own:target).add(mesh)
   }
 }
 const home=[new T.Matrix4()];
 for(const object of ['Rosette','Stairs','Cradle','Crown'])furnish(object,home);
 const pose=(angle,radius,y,extra=0)=>new T.Matrix4().compose(
   V(sin(angle)*radius,y,hall.z-cos(angle)*radius),Q(0,-angle+extra),one);
 const flames=[],bays=[],columns=[],sconces=[],tops=[],piers=[],rad=PI/180;
 for(const s of [-1,1]){
   for(const deg of hall.bays){
     for(let tier=0;tier<3;tier++)bays.push(pose(s*deg*rad,hall.r,hall.base+tier*hall.tier));
     tops.push(pose(s*deg*rad,hall.r,hall.base+3*hall.tier))
   }
   for(let i=0;i<=hall.bays.length;i++)for(let tier=0;tier<3;tier++){
     const a=s*(46+16*i)*rad,y=hall.base+tier*hall.tier,r=hall.r/cos(hall.half);
     columns.push(pose(a,r,y));
     const m=pose(a,r-.155,y+1.40);sconces.push(m);
     const p=V().setFromMatrixPosition(m);
     flames.push([p.x-sin(a)*.24,p.y+.24,p.z+cos(a)*.24,1.35])
   }
   piers.push(pose(s*42.4*rad,hall.r-.25,0))
 }
 furnish('Bay',bays,true);furnish('Column',columns,true);furnish('Sconce',sconces);
 furnish('Cornice',tops);furnish('Pier',piers);
 for(const s of [-1,1])for(const a of [24,51]){
   const q=a*rad;flames.push([s*7.3*cos(q),1.15,-9.4+.62*7.3*sin(q),1.7])
 }
 const flameG=new T.InstancedBufferGeometry(),flat1=new T.PlaneGeometry(1,1);
 flameG.setAttribute('position',flat1.attributes.position);flameG.setIndex(flat1.index);flameG.instanceCount=flames.length;
 flameG.setAttribute('flame',new T.InstancedBufferAttribute(Float32Array.from(flames.flat()),4));
 const flameM=make(`void main(){vec2 p=st;float d=dot(p,p);
   float f=.90+.10*sin(sec*8.+worldP.x*4.+worldP.y*6.);
   gl_FragColor=vec4(vec3(1.,.56,.24)*(exp(-d*5.)*.42+exp(-d*38.)*.55)*(1.-smoothstep(.7,1.,d))*f*candles*lum(),1.);
 }`,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 flameM.vertexShader=`attribute vec4 flame;varying vec3 worldP,norm,ink,localP;varying vec2 st;varying float ao;
   void main(){st=position.xy*2.;worldP=flame.xyz;norm=vec3(0.,0.,1.);ink=vec3(1.);localP=position;ao=1.;
     vec4 p=viewMatrix*vec4(flame.xyz,1.);p.xy+=position.xy*flame.w;p.z+=.25;gl_Position=projectionMatrix*p;}`;
 const flameGlow=new T.Mesh(flameG,flameM);flameGlow.frustumCulled=false;flameGlow.renderOrder=5;own.add(flameGlow);
 // Baseboard below the first tier, and gilded ribs of the open dome above it.
 function plain(geometry,hex,material){
   geometry.setAttribute('occ',new T.BufferAttribute(new Uint8Array(geometry.attributes.position.count).fill(235),1,true));
   const mesh=new T.InstancedMesh(geometry,material,1);
   mesh.setMatrixAt(0,home[0]);mesh.setColorAt(0,k.rgb(hex));mesh.frustumCulled=false;mesh.userData.finish=-1;
   k.studio.add(mesh);return mesh
 }
 for(const s of [-1,1]){
   const foot=[[-.35,.34],[.20,.34],[.24,.29],[.19,.25],[.19,.10],[.27,.07],[.27,0]].map(([o,y])=>new T.Vector2(hall.r-o,y));
   const g=new T.LatheGeometry(foot,40,s>0?46*rad:-110*rad,64*rad);
   g.scale(1,1,-1);g.translate(0,0,hall.z);plain(g,0xe6dfe8,mats.Marble)
 }
 for(let i=0;i<8;i++){
   const s=i%2?1:-1,a=s*(46+16*(i>>1)+16)*rad;
   const curve=new T.CatmullRomCurve3([0,.25,.5,.75,1].map(u=>{
     const r=hall.r*cos(u*PI*.40)+.1;return V(sin(a)*r,8.1+7.2*sin(u*PI*.5),hall.z-cos(a)*r)}));
   fineMeshes.push(plain(new T.TubeGeometry(curve,28,.075,7),0xd9a452,mats.Gold))
 }

 // ------------------------------------------------------------- sky window
 const sky=make(`void main(){
   float a=atan(worldP.x,-(worldP.z-2.)),h=(worldP.y-3.95)/length(worldP.xz-vec2(0.,2.));
   vec2 u=vec2(.5+a*.46+.0011*sec,.5+h*.60);
   u.x=abs(fract(u.x*.5)*2.-1.);
   // The cylinder pinches overhead. Hand over to a flat chart up there.
   vec2 top=(worldP.xz-vec2(0.,2.))/max(.5,worldP.y-3.95);
   float zenith=smoothstep(.95,1.55,h);
   vec3 c=mix(textureLod(nebulaMap,u,0.).rgb,textureLod(nebulaMap,.5+.22*top,0.).rgb*.8,zenith);
   vec2 q=zenith>.5?top:vec2(a,h);
   c*=(1.30+.45*bloom)*mix(.70,1.,hall.y);
   vec2 g=q*46.,id=floor(g);float s=hash(id);
   c+=vec3(1.,.92,.80)*step(.965,s)*exp(-90.*dot(fract(g)-.5,fract(g)-.5))*sq(.5+.5*sin(sec*1.6+s*160.))*abs(zenith*2.-1.);
   // Measure the glow and the eclipse on the plane of the window, so that they
   // stay framed by the gold rim from every seat in the house.
   vec3 d=worldP-cameraPosition;
   vec2 w=vec2(99.);
   if(d.z<-.01)w=(cameraPosition+d*((-10.4-cameraPosition.z)/d.z)).xy-HEART.xy;
   float r=length(w),ang=atan(w.y,w.x);
   c+=mix(vec3(1.,.56,.30),showTint,.25)*(exp(-r*r*.17)*.30+exp(-r*.27)*.15)*bloom;
   // Total eclipse: a black disc, pearl corona and one diamond on the rim.
   float edge=r-2.02;
   float corona=exp(-max(0.,edge)*3.4)*1.20+exp(-max(0.,edge)*.62)*.50*(.72+.28*sin(ang*7.+sin(ang*3.)*1.4+sec*.10));
   vec3 ec=c*.42+vec3(1.,.80,.55)*corona*smoothstep(-.03,.04,edge);
   ec*=smoothstep(-.05,.02,edge);
   vec2 diamond=w-2.02*vec2(.64,.768);
   ec+=vec3(1.,.95,.86)*(exp(-dot(diamond,diamond)*18.)*1.5+exp(-length(diamond)*2.8)*.42);
   gl_FragColor=vec4(mix(c,ec,eclipse)*(.25+.75*showLight),1.);
 }`,{side:T.BackSide,depthWrite:false});
 const dome=new T.Mesh(new T.SphereGeometry(44,48,24),sky);
 dome.position.set(0,4,2);dome.renderOrder=-50;dome.frustumCulled=false;own.add(dome);

 // ----------------------------------------------------- the blooming window
 const petals=32,petalG=new T.InstancedBufferGeometry(),petal0=model.Petal.Petal.geometry;
 for(const id of ['position','normal','uv'])petalG.setAttribute(id,petal0.attributes[id]);
 petalG.setIndex(petal0.index);petalG.instanceCount=petals;
 petalG.setAttribute('leaf',new T.InstancedBufferAttribute(Float32Array.from({length:petals*3},(_,i)=>{
   const n=Math.floor(i/3),layer=+(n>=16),angle=tau*((n%16)+layer*.5)/16;
   return [angle,layer,(n*.61803)%1][i%3]
 }),3));
 const petalM=make(`varying vec2 leafInfo;void main(){
   if(worldP.y<-.03&&length(worldP.xz-vec2(0.,2.))<16.4)discard;
   vec3 p=worldP,v=normalize(cameraPosition-p),n=face(v);
   float e=abs(st.x*2.-1.),t=st.y,wide=fwidth(t)*9.+.02;
   float line=abs(fract((t+e*.32)*9.)-.5);
   float vein=(1.-smoothstep(.035,.035+wide,line))*(1.-smoothstep(.8,1.4,wide*3.))*mix(1.,.72,open);
   float rib=1.-smoothstep(.028,.05+fwidth(e),e),rim=smoothstep(.90-fwidth(e),.93,e);
   vec3 night=mix(vec3(.020,.042,.24),vec3(.09,.13,.50),t);
   vec3 rose=mix(vec3(.52,.05,.24),vec3(1.,.44,.46),smoothstep(.05,.80,t));
   rose=mix(rose,vec3(1.,.88,.74),.85*smoothstep(.55,1.,t));
   rose=mix(rose,mix(vec3(.30,.10,.46),vec3(.86,.46,.72),t),leafInfo.x);
   vec3 enamel=mix(night,rose,smoothstep(.06,.55,open));
   vec3 r=reflect(-v,n);
   float f=pow(1.-sat(dot(n,v)),3.);
   vec3 c=enamel*(skylight*1.0+keylight*.30+starlight(p,n)*.6)+house(r,1.7)*(.07+.42*f);
   // Backlit glass: the light of the open window comes through the enamel.
   c+=enamel*mix(vec3(1.,.72,.50),showTint,.25)*open*(1.-.80*eclipse)*(.66+.80*exp(-t*1.7)+.24*pulse);
   vec3 gilt=vec3(.94,.66,.31);
   vec3 g=gilt*(house(r,1.4)*2.0+.22+.42*open*(1.-eclipse)+.55*eclipse*exp(-t*1.4)+starlight(p,n)*.8);
   c=mix(c,g,sat(rib+rim+.72*vein));
   c*=mix(.38,1.,smoothstep(0.,.10,t+.02))*mix(1.,.80,leafInfo.x);
   gl_FragColor=vec4(soft(c*area(hall.y)*lum()),1.);}`);
 petalM.vertexShader=`
   attribute vec3 leaf;uniform float sec,open;
   varying vec3 worldP,norm,ink,localP;varying vec2 st,leafInfo;varying float ao;
   mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
   void main(){
     float R=${R.toFixed(3)},x=uv.x*2.-1.,t=uv.y,layer=leaf.y;
     float wait=.30*abs(sin(leaf.x*.5+.35))+.10*layer;
     float k=clamp((open*1.42-wait)/1.02,0.,1.);
     float e=k*k*(3.-2.*k);e+=.055*sin(e*3.14159)*k;
     float shut=1.-t,bloomed=pow(max(0.,1.-t),.60)*(.80+1.18*t);
     float w=R*tan(3.14159/16.)*mix(1.012*shut,(1.16-.10*layer)*bloomed,e);
     float L=R*mix(1.,layer>.5?1.66:1.30,e);
     vec3 p=vec3(x*w,-t*L,position.z*(1.+.5*e));
     vec3 n=normalize(vec3(normal.x*1.5,normal.y,normal.z));
     float hinge=e*(2.94-.10*layer)+.022*e*sin(sec*.8+leaf.z*40.);
     p.yz=turn(hinge)*p.yz;n.yz=turn(hinge)*n.yz;
     p.z+=e*t*t*L*.20;
     p.y+=R;p.xy=turn(leaf.x)*p.xy;n.xy=turn(leaf.x)*n.xy;
     p+=vec3(0.,3.95,-10.4-.05-.34*layer);
     worldP=p;norm=n;ink=vec3(1.);localP=position;st=uv;ao=1.;leafInfo=vec2(layer,leaf.z);
     gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`;
 const window1=new T.Mesh(petalG,petalM);window1.frustumCulled=false;own.add(window1);

 // ------------------------------------------------------- armillary sphere
 const rings=[0,1,2,3,4].map(i=>{
   const group=new T.Group(),object='Ring'+i;group.position.copy(heart);
   for(const name of Object.keys(model[object]))group.add(set(object,name,home,mats.Gold));
   own.add(group);return group
 });
 const additive={transparent:true,depthWrite:false,blending:T.AdditiveBlending};
 const starG=new T.IcosahedronGeometry(.17,0);
 {
   // Raise a point on every face for a small stellated crystal.
   const p=starG.attributes.position,xyz=[];
   for(let i=0;i<p.count;i+=3){
     const [a,b,c]=[0,1,2].map(j=>V().fromBufferAttribute(p,i+j)),tip=a.clone().add(b).add(c).multiplyScalar(.80);
     for(const [q,r] of [[a,b],[b,c],[c,a]])for(const s of [q,r,tip])xyz.push(s.x,s.y,s.z)
   }
   starG.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
   starG.deleteAttribute('uv');starG.computeVertexNormals()
 }
 const starM=make(`void main(){
   vec3 v=normalize(cameraPosition-worldP),n=face(v);
   vec3 c=vec3(1.,.86,.66)*(.80+.6*house(reflect(-v,n),.5))+vec3(1.,.95,.86)*pow(sat(dot(n,v)),2.)*.5;
   gl_FragColor=vec4(c*(.95+heartGain*.6)*sat(showLight*1.8)*(1.-eclipse),1.);}`);
 const star=new T.Mesh(starG,starM);star.position.copy(heart);own.add(star);
 const halo=new T.Mesh(new T.PlaneGeometry(9,9),make(`void main(){
   vec2 p=st*2.-1.;float d=length(p),a=atan(p.y,p.x);
   float rays=.5+.5*sin(a*16.+sec*.30)*sin(a*7.-sec*.21);
   float s=exp(-d*d*190.)*1.05+exp(-d*11.)*.52+rays*exp(-d*4.4)*.24*heartGain
     +(exp(-abs(p.y)*80.-abs(p.x)*3.6)*.50+exp(-abs(p.x)*80.-abs(p.y)*4.8)*.42)*heartGain;
   s*=smoothstep(1.,.45,d)*(.55+.45*heartGain+.20*pulse*bloom);
   gl_FragColor=vec4(mix(mix(vec3(1.,.55,.26),showTint,.28),vec3(1.,.93,.80),sat(s*.9))*s*showLight*(1.-eclipse),1.);
 }`,additive));
 halo.position.copy(heart);halo.renderOrder=4;own.add(halo);
 const shafts=new T.Mesh(new T.PlaneGeometry(30,22),make(`void main(){
   vec2 p=(st-.5)*vec2(30.,22.);float r=length(p),a=atan(p.y,p.x);
   float s=.85*sq(noise(vec2(a*9.+4.,sec*.12)))+pow(noise(vec2(a*23.,3.-sec*.10)),3.);
   gl_FragColor=vec4(mix(vec3(1.,.70,.42),showTint,.30)*s*smoothstep(.35,1.,open)*(.24+.10*pulse)*exp(-r*.15)
     *smoothstep(1.4,4.4,r)*smoothstep(10.8,6.,r)*step(0.,worldP.y)*lum(),1.);
 }`,additive));
 shafts.position.set(0,heart.y,-9.3);shafts.renderOrder=3;own.add(shafts);

 // ------------------------------------------- chandelier, galaxy, gold leaf
 const strands=[];
 [[4.25,72,4,-.24],[3.35,60,6,-.18],[2.45,48,8,-.10],[1.55,32,11,-.02]].forEach(([r,n,length,y],tier)=>{
   for(let i=0;i<n;i++){
     const a=tau*i/n,festoon=tier<3?.16*(1-abs(cos(a*6))):0;
     strands.push(Array.from({length},(_,j)=>[r*cos(a),crown.y+y-festoon-.155*(j+.6),crown.z+r*sin(a),(j===length-1?.052:.030+.004*(j%2))]))
   }
 });
 for(let i=strands.length-1;i>0;i--){const j=Math.floor(k.rand()*(i+1));[strands[i],strands[j]]=[strands[j],strands[i]]}
 const crystals=strands.flat(),dropG=new T.InstancedBufferGeometry(),drop0=model.Drop.Crystal.geometry;
 dropG.setAttribute('position',drop0.attributes.position);dropG.setAttribute('normal',drop0.attributes.normal);
 dropG.setIndex(drop0.index);dropG.instanceCount=crystals.length;
 dropG.setAttribute('hung',new T.InstancedBufferAttribute(Float32Array.from(crystals.flat()),4));
 dropG.setAttribute('orbit',new T.InstancedBufferAttribute(Float32Array.from(crystals.flatMap((_,i)=>{
   const q=Math.pow(k.rand(),.62);
   return [3.9+q*7,(i%3)*tau/3+q*4.4+(k.rand()-.5)*.62,(k.rand()-.5)*.8*(1.2-q),k.rand()]
 })),4));
 const crystalM=make(`varying float twinkle;void main(){
   vec3 v=normalize(cameraPosition-worldP),n=normalize(norm),r=reflect(-v,n);
   vec3 c=house(r,.4)*1.7+house(refract(-v,n,.68),1.).bgr*.9+vec3(.20,.22,.30)*(1.+.7*bloom);
   c+=(vec3(.5)+.5*cos(vec3(0.,2.1,4.2)+r.x*8.+r.y*6.+twinkle*6.28))*.30;
   c+=mix(vec3(.55,.66,1.),showTint,.45)*.16*(1.+bloom);
   c+=vec3(1.,.93,.82)*pow(sat(sin(sec*1.7+twinkle*60.+r.x*7.)),20.)*1.5;
   gl_FragColor=vec4(c*mix(area(hall.w),1.,.5*bloom)*lum()*(1.+.5*eclipse),1.);}`);
 crystalM.vertexShader=`
   attribute vec4 hung,orbit;uniform float sec,bloom;
   varying vec3 worldP,norm,ink,localP;varying vec2 st;varying float twinkle,ao;
   void main(){
     float k=smoothstep(orbit.w*.42,.58+orbit.w*.42,bloom);
     float a=orbit.y+sec*.10*(6./orbit.x);
     vec3 g=vec3(orbit.x*cos(a),orbit.z,orbit.x*sin(a)*.95);
     g.yz=mat2(.913,.408,-.408,.913)*g.yz;g+=vec3(0.,4.6,-7.4);
     // Near the singer the spiral arches up and back, passing over the head
     // from behind. The offset has no side to choose, so no crystal ever jumps.
     float arch=smoothstep(-7.2,-4.2,g.z)*(1.-smoothstep(.5,3.6,abs(g.x)));
     g.y=max(g.y,.35);g.z=min(g.z,-1.1);
     g.y+=arch*.72*max(0.,3.15-g.y);g.z-=arch*.6*max(0.,g.z+4.2);
     vec3 c=mix(hung.xyz,g,k);c.y+=sin(k*3.14159)*1.2;
     c.x+=.018*(1.-k)*sin(sec*.9+hung.y*3.+hung.x);
     // A lens upstage would have the spiral hanging right in its face.
     float s=hung.w*mix(1.,1.55,k)*step(-1.,cameraPosition.z),q=sec*(.15+orbit.w)*(.25+k)+orbit.w*20.;
     mat3 m=mat3(cos(q),0.,-sin(q),0.,1.,0.,sin(q),0.,cos(q));
     vec3 p=m*(position*vec3(s*1.05,s*mix(1.75,1.5,k),s*1.05));
     norm=m*normalize(normal*vec3(1.,.6,1.));worldP=c+p;localP=p;ink=vec3(1.);st=vec2(0.);ao=1.;twinkle=orbit.w;
     gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);
   }`;
 const chandelier=new T.Mesh(dropG,crystalM);chandelier.frustumCulled=false;own.add(chandelier);
 const flakes=460,leafG=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry(1,1);
 leafG.setAttribute('position',quad.attributes.position);leafG.setIndex(quad.index);leafG.instanceCount=flakes;
 leafG.setAttribute('seed',new T.InstancedBufferAttribute(Float32Array.from({length:flakes*4},()=>k.rand()),4));
 const leafM=make(`varying float flash;void main(){gl_FragColor=vec4(vec3(1.,.74,.36)*(1.05+1.5*flash)*showLight,1.);}`,{},{});
 leafM.uniforms.rain=X.rain;
 leafM.vertexShader=`attribute vec4 seed;uniform float sec,rain;
   varying vec3 worldP,norm,ink,localP;varying vec2 st;varying float flash,ao;
   void main(){
     float fall=.42+.36*seed.w,h=9.2,y=h*(1.-fract(seed.y+sec*fall/h));
     vec3 c=vec3((seed.x-.5)*17.,y,-9.+9.6*seed.z);
     // Each flake keeps to its own side of the singer for the whole fall.
     if(abs(c.x)<1.6&&c.z>-1.3)c.x+=(c.x<0.?-1.:1.)*1.6;
     c.x+=.34*sin(sec*.9+seed.w*40.);
     float a=sec*(1.4+2.*seed.z)+seed.x*30.,b=sec*(1.1+seed.w)+seed.y*30.;
     vec3 u=vec3(cos(a),sin(a)*.4,sin(a)),v=normalize(vec3(-sin(b)*.4,cos(b),sin(b)));
     float size=.074*(.6+.8*seed.w)*step(seed.z*.98,rain)*smoothstep(0.,.5,y);
     worldP=c+(u*position.x+v*position.y)*size;
     vec3 n=normalize(cross(u,v)),e=normalize(cameraPosition-worldP);
     flash=pow(abs(dot(reflect(-e,n),normalize(vec3(-.4,.7,.55)))),7.);
     norm=n;ink=vec3(1.);localP=position;st=vec2(0.);ao=1.;
     gl_Position=projectionMatrix*viewMatrix*vec4(worldP,1.);
   }`;
 const goldLeaf=new T.Mesh(leafG,leafM);goldLeaf.frustumCulled=false;goldLeaf.visible=false;own.add(goldLeaf);

 // ------------------------------------------------------------ mirror deck
 // Respect the operator's finish even when the high quality planar pass
 // is available. The softer finish uses the broad house reflection only.
 const mirrorGain={value:1};
 function setDeckReflection(finish,allowMirror){
   const gain=finish==='dry'?0:finish==='soft'?.32:finish==='glass'?1.18:1;
   mirrorGain.value=gain;
   X.mirrorOn.value=+(allowMirror&&gain>=1)
 }
 const floorM=make(`uniform sampler2D mirrorMap;uniform float mirrorOn,mirrorGain;uniform vec2 frame;
 float line(float d,float w){float f=fwidth(d);return (1.-smoothstep(w,w+f*1.4,abs(d)))*min(1.,(w+f*.4)/(f+.0001)+.25);}
 // Analytic stand-in for the mirror pass: the window, the star and the candle tiers.
 vec3 imagined(vec3 p,vec3 r){
   vec3 c=house(r,2.4)*.55;
   if(r.z<-.05){
     float k=(-10.4-p.z)/r.z;vec3 q=p+r*k;vec2 d=q.xy-HEART.xy;float l=length(d);
     float rim=exp(-abs(l-4.35)*3.1);
     vec3 pane=mix(vec3(.05,.07,.26),mix(vec3(.85,.42,.34),showTint,.3),.75*open*(1.-eclipse));
     float shape=1.-smoothstep(3.6,mix(4.4,8.6,open),l);
     vec3 w=pane*shape*.48+vec3(1.,.69,.34)*rim*.62+vec3(1.,.74,.45)*exp(-l*1.15)*heartGain;
     w+=vec3(1.,.8,.55)*eclipse*exp(-abs(l-2.7)*2.2)*.9;
     c=mix(c,w,smoothstep(.0,.06,-r.z)*(1.-smoothstep(8.,12.,abs(d.x))));
   }
   return c*lum();
 }
 void main(){
   vec3 p3=worldP,v=normalize(cameraPosition-p3);vec2 p=p3.xz;
   float r=length(p),a=atan(p.y,p.x),far=length(cameraPosition-p3);
   vec3 g=texture2D(grainMap,p*.17).rgb;
   vec3 ref=reflect(-v,vec3(0.,1.,0.));
   vec2 wobble=(texture2D(grainMap,p*.9).gb-.5)*.004;
   vec3 m=vec3(0.);
   if(mirrorOn>.5){
     vec2 uv=gl_FragCoord.xy/frame+wobble;
     m=textureLod(mirrorMap,uv,.7).rgb*.70+textureLod(mirrorMap,uv,2.8).rgb*.30;
   }else if(mirrorGain>0.)m=imagined(p3,normalize(ref+vec3(wobble.x*6.,0.,wobble.y*6.)));
   m*=mirrorGain;
   float fres=.34+.60*pow(1.-sat(v.y),3.);
   vec3 c=(vec3(.011,.012,.030)+vec3(.060,.052,.082)*g.r*.55)*(skylight*1.5+.25)*lum();
   c*=area(hall.x);c+=m*fres*1.55;
   // Inlaid star chart. It is drawn outwards from the singer during the intro.
   float seg=.3926991,half1=abs(mod(a+seg*.5,seg)-seg*.5),d=0.;
   d+=line(r-1.32,.016)+line(r-1.42,.005)+line(r-2.52,.026)+line(r-2.68,.007)+line(r-4.24,.018)+line(r-4.36,.006);
   d+=line(r*sin(half1)-mix(.25,0.,smoothstep(1.42,2.52,r)),.009)*step(1.42,r)*step(r,2.52);
   float half2=abs(mod(a+seg,seg*2.)-seg);
   d+=line(r*sin(half2)-mix(.20,0.,smoothstep(.22,1.32,r)),.007)*step(.22,r)*step(r,1.32);
   float t96=.06544985,tick=abs(mod(a+t96*.5,t96)-t96*.5)*r;
   d+=line(tick,.006)*step(2.68,r)*step(r,2.68+.10+.12*step(.5,1.-min(1.,mod(floor(a/t96+.5)+96.,6.))));
   float wave=.40*sin(a*8.+sec*.05);
   d+=line(r-3.46+wave,.011)+line(r-3.46-wave,.011);
   d+=line(length(vec2(r-3.46,(abs(mod(a+seg*.5+sec*.00625,seg)-seg*.5))*r))-.075,.010);
   d=sat(d)*(1.-smoothstep(0.,.12,r-4.8*inlay));
   float run=exp(-sq((r-fract(beatClock*.25)*5.4)*2.1))*bloom;
   vec3 gilt=vec3(.95,.67,.32)*(house(ref,1.6)*.95+m*.65+.13*lum())+mix(vec3(1.,.72,.40),showTint,.4)*(.10+.34*bloom+.55*run+.16*align)*lum()
     +vec3(1.,.70,.38)*eclipse*.22*showLight;
   c=mix(c,gilt,d*(1.-smoothstep(16.,30.,far)));
   float shade=pcf(p3,vec3(0.,1.,0.));
   c=esDeck(c,p3,.26,.44*(1.-mirrorOn));
   c+=keylight*.022*shade*(1.-eclipse)*showLight;
   c+=stencilLight(p3);
   c+=lamps(p3,vec3(0.,1.,0.),v,.0)*(.16+.10*g.b+.05*sheen);
   c+=vec3(1.,.88,.70)*.085*exp(-r*r*.45)*showLight;
   c*=1.-singer*(.74*exp(-sq(p.x*3.45)-sq(p.y*6.7))+.20*exp(-2.*r*r));
   gl_FragColor=vec4(c,1.);}`);
 floorM.uniforms={...floorM.uniforms,mirrorGain,mirrorMap:X.mirrorMap,mirrorOn:X.mirrorOn,frame:X.frame};
 const deck=new T.Mesh(new T.CircleGeometry(16.5,128).rotateX(-PI/2),floorM);
 deck.position.z=2;deck.frustumCulled=false;own.add(deck);root.add(own);
 for(const [radius,tube,y] of [[16.5,.10,-.06],[16.62,.05,-.26]])plain(new T.TorusGeometry(radius,tube,8,160).rotateX(PI/2).translate(0,y,2),0xe0a955,mats.Gold);
 // glsl needs the wing swizzle; keep the planar camera free of the main lens state.
 const below=new T.PerspectiveCamera(),flip=new T.Matrix4().makeScale(1,-1,1);
 below.matrixAutoUpdate=below.matrixWorldAutoUpdate=false;
 let mirrorRT=null;
 root.userData.mirrorPass=(scene,lens,hide=[])=>{
   if(!X.mirrorOn.value)return;
   if(!mirrorRT){
     mirrorRT=new T.WebGLRenderTarget(W>>1,H>>1,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
     reusable.push(mirrorRT);X.mirrorMap.value=mirrorRT.texture
   }
   below.projectionMatrix.copy(lens.projectionMatrix);
   below.projectionMatrixInverse.copy(lens.projectionMatrixInverse);
   below.matrixWorld.multiplyMatrices(flip,lens.matrixWorld);
   below.matrixWorldInverse.copy(below.matrixWorld).invert();
   // Ornament, haze and lamp cones do not resolve in a rippled floor.
   const off=[deck,shafts,...mirrorHidden,k.glowGroup,...hide].filter(o=>o.visible);
   for(const o of off)o.visible=false;
   const fine=X.fine.value,drops=dropG.instanceCount;X.fine.value=0;dropG.instanceCount=Math.round(drops*.4);
   const target=renderer.getRenderTarget();
   try{
     renderer.setRenderTarget(mirrorRT);renderer.setClearColor(0x04050f,1);renderer.clear();
     renderer.render(scene,below)
   }finally{
     renderer.setRenderTarget(target);renderer.setClearColor(0,0);
     X.fine.value=fine;dropG.instanceCount=drops;for(const o of off)o.visible=true
   }
 };
 root.userData.mirrorActive=()=>X.mirrorOn.value>0;

 // -------------------------------------------------------------- lighting
 const lamp=(x,out=0)=>V(x,crown.y,crown.z+Math.sqrt((crownR+out)**2-x*x));
 for(const s of [-1,1]){
   spot(lamp(s*1.55),V(-s*1.84,0,-.47),0xffd9a6,1.42,.86,1.25,s*.72,.40,.92);
   spot(lamp(s*4.55),V(s*4.32,0,-1.51),0xb9a4ff,1.95,.84,1.20,s*1.79,.38,.92);
   spot(lamp(s*2.85),V(s*.53,0,-.29),0xfff1da,2.30,.42,.50,s*.35,.09,.92)
 }

 // --------------------------------------------------------- choreography
 // Each section is a pose with its own internal progress. The move between two
 // sections starts from the last pose of the previous one.
 const ease=x=>{x=max(0,min(1,x));return x*x*(3-2*x)};
 const keys=['open','bloom','align','eclipse','candles','heart','inlay','rain'];
 const poses={
   intro:p=>[0,0,.6*(1-ease(p)),0,.12+.88*ease(p*1.4-.3),.20+.30*ease(p),ease(p*1.6),0],
   verse:()=>[0,0,0,0,1,.45,1,0],
   pre_chorus:p=>[.10+.26*ease(p),.20*ease(p*1.2-.2),ease(p*1.25),0,1-.35*ease(p),.50+.45*ease(p),1,0],
   chorus:()=>[1,1,0,0,1,1,1,0],
   finale:()=>[1,1,.30,0,1,1.18,1,1],
   interlude:p=>[.72,.62-.18*ease(p),.35,0,.8,.75,1,0],
   bridge:()=>[1,.10,1,1,.10,.12,1,0],
   ochisabi:()=>[.16,.30,.80,0,.22,.36,1,0],
   outro:p=>[1-ease(p*1.25),1-ease(p*1.15),.25*ease(p),0,1-.55*ease(p*1.3-.3),.9-.55*ease(p),1,max(0,1-p*2.4)*.55],
   talk:()=>[.30,0,.55,0,1,.42,1,0]
 };
 const settle={chorus:1.05,finale:1.05,bridge:1.7,pre_chorus:1.0,outro:.8};
 function stagePose(c){
   const a=c?.choreo,mode=a?.finale?'finale':poses[a?.mode]?a.mode:'verse';
   const now=poses[mode](a?.progress||0),before=poses[a?.previous];
   if(!before||a.since==null||a.previous===a.mode&&mode!=='finale')return now;
   const u=ease(a.since/(settle[mode]||1.5)),from=before(1);
   return now.map((x,i)=>from[i]+(x-from[i])*u)
 }
 const free=new T.Quaternion(),flat=new T.Quaternion(),euler=new T.Euler(),tint=[0,0,0];
 const spin=[.13,-.17,.21,-.26,.33],lean=[.35,-.6,.9,-1.15,.5];
 let layout='';
 hooks.push((t,level,c,finish)=>{
   const q=quality(),still=c?.talk||c?.fx===0;
   const state=Object.fromEntries(stagePose(c).map((x,i)=>[keys[i],x]));
   X.open.value=state.open;X.bloom.value=state.bloom;X.align.value=state.align;X.eclipse.value=state.eclipse;
   X.candles.value=state.candles;X.inlay.value=state.inlay;
   X.pulse.value=still?0:min(1,c?.hit||0);
   X.beatClock.value=c&&!c.talk?(t-(track.zero||0))/max(.26,track.beat||.5):t;
   X.heartGain.value=state.heart*(1-.9*state.eclipse)+.12*X.pulse.value*state.bloom;
   // Follow the console palette, but stay inside the champagne range.
   tint[0]=1;tint[1]=.78;tint[2]=.55;
   if(c?.color&&!c.talk){
     const l=c.color([1,.78,.55],-1),r=c.color([1,.78,.55],1);
     for(let i=0;i<3;i++)tint[i]+=((l[i]+r[i])*.5-tint[i])*.55
   }
   X.showTint.value.fromArray(tint);
   const rain=q.crystals&&!still?state.rain:0;
   X.rain.value=rain;goldLeaf.visible=rain>.004;
   shafts.visible=q.full&&state.open>.35&&state.eclipse<.98;
   halo.visible=star.visible=state.eclipse<.995;
   setDeckReflection(finish,q.mirror);
   X.frame.value.set(image.width,image.height);X.fine.value=+q.full;
   const mode=[q.full,q.crystals].join();
   if(mode!==layout){
     layout=mode;
     for(const mesh of fineMeshes)mesh.visible=q.full;
     petalG.instanceCount=q.full?petals:16;
     dropG.instanceCount=q.crystals?crystals.length:Math.round(crystals.length*.32);
     leafG.instanceCount=q.full?flakes:180
   }
   rings.forEach((g,i)=>{
     euler.set(PI/2+.5*sin(t*spin[i]+i*1.3)+lean[i],t*spin[i]+i*.8,t*spin[i]*.9+i*1.1,'YXZ');free.setFromEuler(euler);
     // At the eclipse the five circles share one plane and turn about its axis.
     euler.set(PI/2,t*spin[i]*.5,0,'XYZ');flat.setFromEuler(euler);
     g.quaternion.copy(free).slerp(flat,ease(state.align))
   });
   star.rotation.set(t*.31,t*.43,0);
   if(typeof lens!=='undefined')halo.quaternion.copy(lens.quaternion)
 });
});
