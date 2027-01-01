'use strict';
// The geometry, support cables, clamp positions and falloff angles match glacier.blend.
LiveStages.add('glacier',k=>{
 const {T,V,shader,spot,mood}=k;
 k.root.userData.lampGains=Array(6).fill(1);
 mood(0x506787,0x7bb6ff,0x1b3260,V(-4,8,4));
 // Project the moving lights onto every receiving surface, with a rough reflection
 // lobe for satin panels and tighter glints on the back of the suspended glass.
 const light=`
 vec3 heads(vec3 p,vec3 n,vec3 v,float polish){
   vec3 c=vec3(0.);
   vec3 r=reflect(-v,n);
   for(int i=0;i<6;i++){
     vec3 ray=dest[i].xyz-src[i].xyz;
     vec3 a=p-src[i].xyz;
     float t=dot(a,ray)/dot(ray,ray);
     vec3 off=a-t*ray;
     float w=max(.09,mix(.10,dest[i].w,t));
     float d=dot(off,off)/(w*w);
     float feather=smoothstep(0.,.06,t)*(1.-smoothstep(1.,1.35,t));
     vec3 l=-normalize(a);
     float energy=sat(dot(l,n));
     float spec=pow(sat(dot(l,r)),22.+62.*polish);
     float directFlux=.88*sq(sat(1.-.87*d))+.15*exp(-1.35*d);
     c+=lightCol[i]*src[i].w*feather*(directFlux*(.18+.82*energy)+
            spec*polish*exp(-.075*d)*.66);
   }
   return c;
 }
 float master(){return .055+.945*showLight;}
 `;
 const sky=`
 vec3 polarSky(vec2 uv){
   float drift=.04*sec;
   float phase=uv.x*.49 + .48*sin(uv.x*.86-drift);
   float base=3.55+.85*sin(.82*phase+drift)+.46*cos(phase*1.66-drift);
   float h=uv.y-base;
   float ribbon=exp(-abs(h)*mix(2.4,.45,smoothstep(-.6,.87,h)));
   float curtain=noise(vec2(uv.x*1.52+uv.y*.28,2.3+drift));
   float swirl=.38+.31*sin(phase*.77-.054*sec)+.23*curtain;
   vec3 c=mix(vec3(.064,.117,.237),vec3(.012,.021,.075),smoothstep(1.1,8.,uv.y));
   c+=mix(vec3(.245,.207,.535),vec3(.042,.585,.716),swirl)*ribbon*swirl*(.42+.47*curtain);
   c+=vec3(.067,.114,.187)*exp(-sq((uv.y-1.18)*.68));
   return c;
 }
 `;
 const cove=shader(light+sky+`
 void main(){
   vec2 uv=vec2(16.*atan(worldP.x,-worldP.z),worldP.y);
   vec3 c=polarSky(uv);
   vec2 star=uv*3.2;
   float seed=hash(floor(star));
   float starGlow=exp(-120.*dot(fract(star)-.5,fract(star)-.5));
   c+=vec3(.52,.73,1.)*smoothstep(.91,.97,seed)*starGlow*(.4+.26*sin(7.*seed+sec*.27));
   gl_FragColor=vec4(c*master()*hall.y,1.);
 }`);
 cove.userData.skipBake=true;

 // Refraction is evaluated against the same cylindrical sky as the physical backdrop.
 // A second ray picks up the deep blue of the cut planes under the crown.
 const glass=shader(light+sky+`
 void main(){
   vec3 p=worldP, v=normalize(cameraPosition-p), n=normalize(norm);
   if(dot(v,n)<0.) n=-n;
   float fres=.035+.965*pow(1.-sat(dot(v,n)),4.);
   vec3 transmitted=refract(-v,n,.696);
   vec3 rd=reflect(-v,n);
   vec3 bg=p+transmitted*11.;
   vec2 uv=vec2(16.*atan(bg.x,-bg.z),bg.y);
   vec3 through=polarSky(uv);
   vec2 q=vec2(dot(p,vec3(.81,.225,-.49)),p.y);
   float lens=sin(7.3*rd.y+2.89*rd.x+rd.z*2.3+.12*sin(sec*.27));
   float tint=.5+.5*sin(.4*p.y+3.12*rd.y+rd.x*4.43);
   vec3 spectral=mix(vec3(.49,.41,.98),vec3(.23,.92,1.),tint);
   vec3 b=vec3(.006,.018,.061)+.061*ink*ink;
   float cloudy=fbm(q*vec2(1.76,.52));
   float streak=noise(vec2(q.x*4.2+.25*cloudy,q.y*.016));
   float lobe=pow(sat(.5+.5*lens),5.);
   b+=ink*(.064*cloudy+.069*streak+.31*smoothstep(-.18,.96,rd.y)*(.27+.73*streak));
   b+=spectral*(.008+.44*lobe)*(.29+cloudy);
   b+=through*(.49+.49*streak);
   b+=fres*(.82*ink+.39*spectral);
   float flash=pow(sat(dot(rd,normalize(vec3(.56,.49,.28)))),33.);
   b+=vec3(.91,.97,1.)*flash;
   // Narrow dispersive glints between the polished planes.
   float band=1.-smoothstep(.012,.057,abs(.41*lens-.29+streak*.16));
   b+=.225*band*spectral*streak;
   vec2 frostCoords=q*vec2(12.,2.6);
   float frost=noise(frostCoords+.21*cloudy);
   frost=mix(frost,.5,smoothstep(.39,1.6,length(fwidth(frostCoords))));
   b+=.072*sq(frost)*spectral;
   float shade=exp(-max(0.,p.y-1.36)*1.85);
   float grounded=1.-.78*shade;
   b*=grounded*master()*(.13+.87*hall.z);
   b+=heads(p,n,v,.8)*(.4+.35*ink);
   float fade=smoothstep(8.6,13.,-p.z);
   b=mix(b,mix(vec3(.078,.101,.197),vec3(.082,.164,.246),shade)*master(),.68*fade);
   gl_FragColor=vec4(b,.78+.19*fres);
 }`,{},{transparent:true,depthWrite:true,side:T.FrontSide});
 const slate=shader(light+`
 void main(){
   vec3 p=worldP,v=normalize(cameraPosition-p),n=normalize(norm);
   if(dot(n,v)<0.)n=-n;
   vec3 flux=heads(p,n,v,.5);
   vec3 c=ink*vec3(.24,.32,.47);
   float grit=noise(p.xz*vec2(64.,93.));
   grit=mix(grit,.5,smoothstep(.65,2.1,length(fwidth(p.xz))*75.));
   float edge=smoothstep(1.2,6.,abs(p.x));
   float pools=exp(-sq((abs(p.x)-5.8)*.72)-sq((p.z+2.1)*.29));
   c+=vec3(.044,.167,.248)*pools;
   float scatter=fbm(p.xz*vec2(1.7,.32));
   float ambient=pow(1.-sat(dot(v,n)),3.);
   c+=mix(vec3(.086,.122,.244),vec3(.033,.192,.358),scatter)*ambient*(.17+.68*edge);
   float bend=4.15*(1.-cos(p.x*.205))+.17*(1.-cos(p.x*.665));
   float dx=max(0.,abs(p.x)-4.15);
   float edgeZ=mix(-3.725+bend,-2.58+2.74*(1.-exp(-dx*.5))+.038*dx,smoothstep(4.21,4.45,abs(p.x)));
   float gap=max(0.,p.z-edgeZ);
   float localContact=exp(-5.15*gap);
   float stroke=noise(vec2(p.x*3.46,p.z*.51));
   float veins=pow(sat(.5+.5*sin(4.67*p.x+2.3*scatter+.19*sec)),3.);
   vec3 bleed=mix(vec3(.072,.10,.267),vec3(.037,.217,.351),veins);
   c+=bleed*exp(-gap*1.8)*(.53+.39*stroke);
   c+=bleed*scatter*.23*veins*exp(-gap*.31);
   c=esDeck(c,p,.39,.78);
   c*=master()*(.78+.065*grit+.27*scatter)*(1.-.61*localContact)*(.27+.73*hall.x);
   c+=stencilLight(p);
   c+=flux*(.443+.049*grit+.046*sheen);
   float r2=dot(p.xz,p.xz);
   c+=vec3(.068,.081,.096)*exp(-r2*.83)*showLight;
   c*=singerContact(p.xz,vec2(11.9025,44.89),vec2(2.),vec2(.76,.25));
   gl_FragColor=vec4(c,1.);
 }`);
 const hardware=shader(light+`
 void main(){
   vec3 p=worldP,v=normalize(cameraPosition-p),n=normalize(norm);
   if(dot(n,v)<0.)n=-n;
   vec3 rd=reflect(-v,n);
   float edge=pow(1.-sat(dot(n,v)),3.);
   float low=pow(sat(.5+.5*rd.y),3.);
   float env=pow(sat(.5+.5*sin(rd.x*7.6+rd.z*3.46)),5.);
   vec3 c=ink*(vec3(.093,.147,.272)+vec3(.29,.36,.49)*(.68*low+.24*env+.27*edge));
   c*=master()*(.34+.66*smoothstep(.0,.6,p.y));
   c=mix(c,c*.59+.052*vec3(.44,.93,1.)*master(),smoothstep(5.3,10.,-p.z));
   float shelf=smoothstep(4.15,4.49,abs(p.x));
   float height=mix(.198,.41,shelf);
   float offset=mix(.158,.265,shelf);
   float rail=(p.y-offset)/height;
   float stripe=exp(-abs(fract(rail+.5)-.5)*5.);
   float tint=sq(.5+.5*sin(.64*p.x+.84*p.z+.21*sec));
   c+=stripe*mix(vec3(.028,.046,.12),vec3(.042,.099,.135),tint)*master()*(1.-smoothstep(1.12,1.3,p.y));
   c=esMetal(c,n,v,.24)+ink*heads(p,n,v,.44);
   gl_FragColor=vec4(c,1.);
 }`);
 const trim=shader(light+`
 void main(){
   float u=worldP.x*.64 + worldP.z*.84;
   float b=sq(.5+.5*sin(u+.21*sec));
   float d=.54+.17*noise(worldP.xz*3.76)+.29*b;
   vec3 c=mix(vec3(.26,.37,.78),vec3(.42,.86,.98),b)*d;
   c*=response(.069*worldP.x+.057*worldP.y);
   c+=.16*heads(worldP,normalize(norm),normalize(cameraPosition-worldP),.49);
   gl_FragColor=vec4(c*master(),1.);
 }`);
 StageMesh.mount(k,'glacier',name=>{
   if(name.startsWith('Lamp'))return false; // k.spot supplies the matching articulated housing.
   if(name.startsWith('Prism'))return glass;
   if(name==='Cove')return cove;
   if(name==='Satin graphite')return slate;
   if(name==='Inlay')return trim;
   return hardware;
 });
 for(const s of [-1,1]){
   // These triangular trusses have a single lower rail. Sleeve it at every crossbar.
   for(const [x,y,z] of [[1.85,7.65,-3.65],[5.35,7.65,-3.65],[3.45,7.95,2.1]]){
     k.tube(V(s*x-.059,y,z),V(s*x+.059,y,z),.062,0x646e89,1,16)
   }
   spot(V(s*1.85,7.65,-3.65),V(-s*1.84,0,-.47),0x67deff,1.42,.92,1.30,s*.72,.49,1);
   spot(V(s*5.35,7.65,-3.65),V(s*4.32,0,-1.51),0xa995ff,1.95,.91,1.22,s*1.79,.46,1);
   spot(V(s*3.45,7.95,2.1),V(.53*s,0,-.29),0xe2faff,2.38,.44,.51,s*.35,.098,1);
 }
 // Thin banks of haze sit above the rear terraces, always in world space.
 const mist=shader(`
 void main(){
   vec2 p=worldP.xy;
   float m=fbm(vec2(p.x*.36-sec*.051,p.y*1.52+sin(.28*p.x+.11*sec)*.33));
   float a=exp(-sq((p.y-1.62+.67*m)*1.53))*(.034+.34*m*m);
   a*=smoothstep(0.,.24,st.y)*(1.-smoothstep(.74,1.,st.y));
   gl_FragColor=vec4(mix(vec3(.37,.48,.98),vec3(.45,.94,1.),m),a*showLight);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 const veil=new T.PlaneGeometry(30,4);
 k.place(veil,V(0,1.75,-4.15),V(1,1,1),k.Q(),0xffffff,mist);
 k.place(veil,V(0,2.05,-8.46),V(1,1,1),k.Q(),0xffffff,mist);
});
