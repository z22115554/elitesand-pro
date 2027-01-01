'use strict';
// Animated scene wipes. Each one closes over the whole picture, can wait there for
// as long as a scene change takes, then moves on and uncovers the next picture.
// Stateless: the same input always draws the same frame, at any frame rate. One
// small shader per wipe keeps it cheap beside the stage, VTS and OBS.
window.StageStinger=(()=>{
 const W=1920,clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n)),mix=(a,b,u)=>a+(b-a)*u;
 function bezier(x1,y1,x2,y2){
   const at=(a,b,s)=>3*(1-s)*(1-s)*s*a+3*(1-s)*s*s*b+s*s*s;
   return u=>{
     let lo=0,hi=1;
     for(let i=0;i<22;i++){const s=(lo+hi)/2;if(at(x1,x2,s)<u)lo=s;else hi=s}
     return u<=0?0:u>=1?1:at(y1,y2,(lo+hi)/2)
   }
 }
 const whip=bezier(.72,0,.14,1),land=bezier(.12,.9,.2,1),haul=bezier(.62,0,.2,1);
 // The part of a shared clock that belongs to one staggered element.
 const lane=(u,delay,length)=>clamp((u-delay)/length);
 const head=`#version 300 es
precision highp float;precision highp int;
uniform vec2 size;uniform float a,b,t,A[8],B[8],C[8];out vec4 ink;
const float TAU=6.28318530718;const vec2 S=vec2(1920.,1080.);
vec4 o=vec4(0.);float px;
float seed(float n){return fract(sin(mod(n,997.)*12.9898+4.1414)*43758.5453);}
float cov(float d){return clamp(.5-d/px,0.,1.);}
void put(vec3 c,float k){o=vec4(c*k,k)+o*(1.-k);}
vec3 hex(int c){return vec3(float((c>>16)&255),float((c>>8)&255),float(c&255))/255.;}
vec2 spin(vec2 p,float r){float s=sin(r),c=cos(r);return vec2(p.x*c+p.y*s,p.y*c-p.x*s);}
`;
 const tail=`
void main(){
 px=S.x/size.x;vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)*px;scene(p);
 // Antialiased bands can leave fractional seams on small targets. The
 // hold is a safety barrier even when a pixel straddles two bands.
 if(a>=1.&&b<=0.)o.a=1.;
 // Fixed grain hides the steps of a dark gradient in a compressed stream.
 float g=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 ink=vec4(clamp(o.rgb+g*o.a/255.,0.,o.a),o.a);
}`;
 const kinds={
 ...window.VenueMotion,
 // Tide: five layers of flat water break across the picture.
 tide:{
   setup(a,b){
     const late=[0,.035,.11,.19,.27],reach=1190;
     // Going in, foam leads. Going out, the deep water leaves first.
     return {A:late.map(d=>mix(-reach,reach,whip(lane(a,d,.73)))),B:late.map(d=>mix(-reach,reach,whip(lane(b,.27-d,.73))))}
   },
   glsl:`
const float REACH=1190.;
vec3 water(int i){return hex(i==0?0xf2fbf6:i==1?0xa5e8df:i==2?0x3dbdc0:i==3?0x13839a:0x0c4567);}
// A trochoid crest: round troughs, pointed tops. Returns cos and the slope factor.
vec2 crest(float y,float i,float time,out float r,out float len,out float along){
 len=290.+i*46.;r=len/TAU*(.8-.05*i);along=y-(time*(86.-i*9.)+i*171.);
 float m=along*TAU/len,lo=m-1.,hi=m+1.;
 for(int n=0;n<11;n++){float q=(lo+hi)*.5;if(len*q/TAU+r*sin(q)<along)lo=q;else hi=q;}
 float q=(lo+hi)*.5,s=r*sin(q)/(len/TAU+r*cos(q));
 return vec2(cos(q),1./sqrt(1.+s*s));
}
void scene(vec2 p){
 vec2 q=spin(p-S*.5,-.3);
 for(int i=0;i<5;i++){
  float f=float(i),front=A[i],back=B[i];
  if(front<=-REACH||back>=REACH)continue;
  // Nothing of this layer shows once the next one has closed over it.
  if(i<4&&A[i+1]>=REACH&&B[i+1]<=-REACH)continue;
  float inside=1.,line=0.,r,len,along;bool lead=front<REACH;
  if(lead||back>-REACH){
   vec2 c=crest(q.y,f,lead?t:t+3.,r,len,along);
   float d=lead?q.x-front+r*c.x:back-r*c.x-q.x;
   inside=cov(d*c.y);
   // Thin contour lines follow each front, so a wide layer still reads as moving water.
   for(float k=1.;k<4.5;k++){
    float w=lead?q.x-front+r*c.x*(1.-.17*k):back-r*c.x*(1.-.17*k)-q.x;
    line=max(line,cov((abs(w+k*k*24.+k*46.)-(5.5-k))*c.y)*(.62-k*.12));
   }
   if(lead&&back>-REACH){vec2 e=crest(q.y,f,t+3.,r,len,along);inside*=cov((back-r*e.x-q.x)*e.y);}
  }
  if(i<4){
   vec3 c=mix(water(i),water(i==0?1:i-1),line);
   if(i<3&&lead){
    // Foam beads ride just behind the crest of the light layers.
    float y=mod(along,len)-len*.5,m=0.;
    for(int k=0;k<4;k++){
     float n=float(k),s=k%2==1?25.:-19.;
     m=max(m,cov(length(vec2(q.x-front-4.+n*31.,y-s*(1.+n*.3)))-(k==0?15.:k==1?10.:k==2?17.:7.)));
    }
    put(c,inside);put(water(i==0?1:i-1),m);
   }else put(c,inside);
  }else{
   float g=clamp(dot(q+vec2(900.,500.),vec2(1800.,1000.))/4240000.,0.,1.);
   vec3 c=g<.55?mix(hex(0x0a3a5c),hex(0x0e5877),g/.55):mix(hex(0x0e5877),hex(0x12798c),(g-.55)/.45);
   // Rings from three sources, like sound over still water.
   for(int n=0;n<3;n++){
    vec3 at=n==0?vec3(-560.,210.,0.):n==1?vec3(330.,-190.,1.3):vec3(760.,430.,2.1);
    float d=length(q-at.xy),base=t*.17+at.z*.31;
    for(int k=0;k<7;k++){
     float life=fract(base+float(k)/7.);
     c=mix(c,hex(0xa5e8df),cov(abs(d-40.-life*760.)-mix(4.5,1.,life))*.34*sin(life*TAU*.5));
    }
   }
   for(int k=0;k<30;k++){
    float n=float(k),life=fract(seed(n)+t*(.05+.07*seed(n+40.))),d=length(q-vec2(mix(-1150.,1150.,seed(n+20.))+life*170.,mix(900.,-900.,life)+sin(t*1.5+n)*18.));
    c=mix(c,hex(0xf2fbf6),cov(abs(d-4.-seed(n+80.)*15.)-1.25)*.5*sin(life*TAU*.5));
   }
   put(c,inside);
  }
 }
 // Spray is thrown ahead of the breaking front and hangs behind the last one.
 if(a>0.&&a<1.)for(int k=0;k<44;k++){
  float n=float(k),u=clamp((a-.12-seed(n)*.34)/.42,0.,1.);if(u<=0.||u>=1.)continue;
  vec2 at=vec2(A[0]-40.+sin(TAU*.36*u)*(130.+seed(n+3.)*330.),mix(-860.,860.,seed(n+5.))-130.*u);
  put(water(k%3),cov(length(q-at)-(6.+seed(n+9.)*22.)*sin(TAU*.5*u)));
 }
 if(b>0.&&b<1.)for(int k=0;k<36;k++){
  float n=float(k),u=clamp((b-.3-seed(n+60.)*.3)/.4,0.,1.);if(u<=0.||u>=1.)continue;
  vec2 at=vec2(B[0]-30.-u*(60.+seed(n+7.)*240.),mix(-860.,860.,seed(n+15.))+150.*u*u);
  put(water(k%3),cov(length(q-at)-(5.+seed(n+11.)*17.)*(1.-u)));
 }
}`},
 // Drape: a velvet house curtain with gold trim. The hem trails the rail, both
 // when it is drawn and when it is hauled away.
 drape:{
   setup:(a,b)=>({C:[land(lane(a,0,.52))*(1-haul(lane(b,.42,.58)))]}),
   glsl:`
float haul(float u){
 if(u<=0.)return 0.;if(u>=1.)return 1.;
 float lo=0.,hi=1.;
 for(int i=0;i<15;i++){float s=(lo+hi)*.5,m=1.-s;if(3.*m*m*s*.62+3.*m*s*s*.2+s*s*s<u)lo=s;else hi=s;}
 float s=(lo+hi)*.5;return 3.*(1.-s)*s*s+s*s*s;
}
vec3 velvet(float v,bool gold){
 v=clamp(v,0.,1.);
 vec3 lo=gold?vec3(92.,50.,14.):vec3(38.,3.,14.),md=gold?vec3(205.,143.,50.):vec3(142.,16.,38.),hi=gold?vec3(255.,226.,150.):vec3(226.,66.,82.);
 return (v<.58?mix(lo,md,v/.58):mix(md,hi,(v-.58)/.42))/255.;
}
void scene(vec2 p){
 float y=p.y/S.y,lag=.2*pow(clamp(y,0.,1.),1.5),c=haul((a-lag)/.8)*(1.-haul((b-lag)/.8));
 float speed=(a<1.?sin(TAU*.5*a):0.)+(b>0.?sin(TAU*.5*b):0.);
 if(c>.0005)for(int side=0;side<2;side++){
  float d=side==0?p.x+16.:S.x+16.-p.x,w=1022.*c,k=d/w*9.;
  // Where on the cloth this pixel lies, with every fold swaying a little by itself.
  for(int n=0;n<6;n++){
   float off=(sin(t*1.15+k*.83+p.y*.0042)*7.+sin(t*2.1+k*1.7)*3.)*y*(1.+speed)+sin(k*TAU*.5)*10.*y;
   k=(d-off*c*smoothstep(0.,.6,k))/w*9.;
  }
  float edge=(k-9.)*w/9.,slope=fwidth(edge);
  float inside=clamp(.5-edge/max(slope,.001),0.,1.);
  if(edge>4.)continue;
  k=clamp(k,0.,8.9999);
  float fold=floor(k),body=.5+.5*cos((fract(k)-.4)*TAU),wide=pow(body,mix(.7,1.25,seed(fold+float(side)*7.+3.)));
  float light=.05+.62*wide+.22*pow(body,9.)+.05*sin(k*1.9+t*.8);
  bool trim=k>8.38&&k<8.8;
  vec3 cloth=velvet(light,trim);
  // A gold band and a fringe follow the same folds at the hem.
  if(p.y>916.&&p.y<958.)cloth=velvet(.2+.68*body,true)*(p.y<921.||p.y>953.?.62:1.);
  float thread=k*27.,cut=1030.+6.*sin(floor(thread)*.8);
  if(p.y>966.&&p.y<cut)cloth=mix(cloth,velvet(.12+.6*body+.1*mod(floor(thread),2.),true),1.-smoothstep(.62,.82,abs(fract(thread)-.5)*2.));
  // House light: one warm pool in the middle, darker towards the wings.
  float g=clamp((length(p-vec2(S.x*.5+sin(t*.5)*120.,540.))-120.)/1060.,0.,1.);
  cloth*=g<.42?mix(hex(0xfff4e2),hex(0xd9a9a4),g/.42):mix(hex(0xd9a9a4),hex(0x3d1a2c),(g-.42)/.58);
  put(cloth,inside);
 }
 // The swags drop first and are the last to leave.
 vec2 q=vec2(p.x,p.y+300.*(1.-C[0]));
 if(C[0]>.001&&q.y<260.){
  float i=floor(q.x/320.),u=(q.x-i*320.+6.)/332.,arc=2.*u*(1.-u);
  float house=1.-.42*pow(abs(i*320.+160.-960.)/960.,1.6),mid=smoothstep(0.,1.,1.-abs(u*2.-1.));
  put(vec3(.05,0.,.02),.34*cov(q.y-mix(96.,410.,arc)));
  for(int n=0;n<9;n++){
   float k=float(n)/8.,lift=mix(82.,-30.,k),v=n==0?.6:n%2==1?.62:.3;
   float curve=lift+arc*(mix(372.,20.,k)+sin(t*1.1+i*.9)*5.*(1.-k)-lift),rim=smoothstep(0.,26.,curve-q.y);
   put(velvet((n==0?mix(.3,.9,mid):mix(v*.35,v+.24,mid)*mix(.72,1.,rim))*house,n==0),cov(q.y-curve));
  }
  float j=floor(q.x/320.+.5),x=q.x-j*320.,s=sin(t*1.4+j)*4.*clamp((q.y-116.)/80.,0.,1.),z=x-s;
  float hang=q.y<104.?abs(x)-mix(9.,7.,q.y/96.):abs(z)-mix(13.,24.,(q.y-116.)/80.);
  float shape=min(max(hang,q.y<104.?q.y-104.:max(116.-q.y,q.y-196.)),length(vec2(x,q.y-104.))-19.);
  float g=clamp((x+20.)/40.,0.,1.),shine=g<.42?mix(.25,.95,g/.42):mix(.95,.2,(g-.42)/.58);
  if(q.y>122.)shine*=.82+.18*sin(z*1.9);
  if(abs(q.y-120.)<4.)shine*=.55;
  put(velvet(shine,true),cov(shape));
 }
}`},
 // Slash: seven printed bands cross the picture from both sides.
 slash:{
   setup(a,b){
     const order=[3,1,5,0,4,2,6];
     return {A:order.map((n,i)=>(i%2?1:-1)*2350*(-1+whip(lane(a,.04+n*.043,.7))+whip(lane(b,(6-n)*.034,.79)))),
       C:[land(lane(a,0,.3)),lane(a,.2,.3)]}
   },
   glsl:`
const float L=1190.;
float glint(vec2 p,float r){return (sqrt(abs(p.x)/r)+sqrt(abs(p.y)/r)-1.)*r*.55;}
void scene(vec2 p){
 vec2 q=spin(p-S*.5,-.36);
 vec3 dark=hex(0x17120f),page=hex(0xf6ecd9),amber=hex(0xf0a63a),red=hex(0xe4502f);
 // One bright cut opens the move.
 if(a>0.&&C[1]<1.){
  float w=7.5*(1.-C[1]);
  put(page,cov(abs(q.y+60.)-w)*step(q.x,-1200.+2400.*C[0]));put(red,cov(abs(q.y-74.)-w*.5)*step(1200.-2400.*C[0],q.x));
 }
 float top=-856.;
 for(int i=0;i<7;i++){
  float h=(i==0?200.:i==1?250.:i==2?175.:i==3?330.:i==4?230.:i==5?265.:215.)*1712./1665.,y=q.y-top;top+=h;
  if(y<-4.||y>h+4.||abs(A[i])>=2349.)continue;
  vec3 paint=i==0||i==3?dark:i==1||i==6?red:i==4?amber:page;
  float n=float(i),x=q.x-A[i]-h*.62*(.5-y/h),row=cov(max(-1.5-y,y-h-1.5)),dir=i%2==1?1.:-1.;
  // Three runners travel ahead of the band, and three behind.
  for(int k=0;k<3;k++){
   float d=k==0?70.:k==1?142.:190.,w=k==0?34.:k==1?12.:5.;vec3 c=k==0?amber:page;
   if(distance(c,paint)<.01)c=dark;
   put(c,row*cov((abs(abs(x)-L-d-w*.5)-w*.5)*.85));
  }
  float s=q.x-A[i]-t*(34.+9.*n)*dir;vec3 c=paint;
  if(i==1||i==4){
   // Print dots grow towards one edge.
   float r=floor(y/30.+.5),e=14.5*pow(clamp(r*30./h,0.,1.),1.25),f=mod(s+mod(r,2.)*15.,30.)-15.;
   c=mix(c,i==1?hex(0xa92f1c):hex(0xd07f17),cov(length(vec2(f,y-r*30.))-e)*step(1.,e));
  }else if(i==3){
   c=mix(c,hex(0x33281f),cov(abs(mod(s+y*.8,46.)-23.)*.78-1.5));
   // Four-point glints, large and small in turn.
   float m=s-t*61.*dir,k=mod(floor(m/215.+.5),12.),f=mod(m+107.5,215.)-107.5;bool big=mod(k,2.)<.5;
   float r=(big?.33:.13)*h*(1.+.12*sin(t*3.+k*2.)),at=h*(big?.5:mod(k,4.)>1.5?.68:.32);
   c=mix(c,big?amber:page,cov(glint(vec2(f,y-at),r)));
  }else if(i==5){
   // Long and short bars, like a level meter lying on its side.
   float m=s-t*39.*dir,k=mod(floor(m/84.+.5),34.),f=mod(m+42.,84.)-42.;
   float v=h*(.18+.62*pow(clamp(.5+.5*sin(k*1.9+t*2.6)*sin(k*.73),0.,1.),1.2))*.5;
   c=mix(c,mod(k,5.)<.5?dark:red,cov(length(vec2(f,max(abs(y-h*.5)-v+17.,0.)))-17.));
  }else{
   float k=floor(s/24.+.5),f=abs(mod(s+12.,24.)-12.),tall=mod(k,5.)<.5?30.:14.;
   c=mix(c,i==0?page:dark,cov(max(f-1.5,(i==0?h-y:y)-tall)));
   c=mix(c,i==0?red:amber,cov(abs(y-h*.55)-(i==0?3.5:6.5)));
  }
  put(c,row*cov((abs(x)-L)*.85));
 }
}`},
 // Star: a rounded star bursts open, and the next picture opens inside another.
 star:{
   setup(a,b){
     // A small pop, a breath, then the rush past the camera.
     const burst=u=>u<.28?.075*(1+.25*Math.sin(u/.28*Math.PI))*land(u/.28):mix(.075,1,Math.pow((u-.28)/.72,2.4));
     const u=[0,1,2,3,4].map(i=>lane(a,i*.065,.74)),v=[0,1,2,3,4].map(i=>lane(b,(4-i)*.065,.74));
     return {A:u.map(n=>n>=1?1e5:2250*burst(n)),B:v.map(n=>n>=1?1e5:2250*burst(n)),
       C:[...u.map((n,i)=>-1.5*(1-land(n))+i*.05),land(lane(a,.05,.85)),land(lane(b,.1,.85)),land(v[4])]}
   },
   glsl:`
vec3 candy(int i){return hex(i==0?0xfff4dd:i==1?0xffc648:i==2?0xff7a66:i==3?0xe8456f:0x262459);}
float star(vec2 p,float r,float turn){
 p=spin(p,turn);p.y=-p.y;float round_=r*.1;r*=.88;
 const vec2 k=vec2(.809016994,-.587785252),m=vec2(-.809016994,-.587785252);
 p.x=abs(p.x);p-=2.*max(dot(k,p),0.)*k;p-=2.*max(dot(m,p),0.)*m;p.x=abs(p.x);p.y-=r;
 vec2 e=.54*vec2(-k.y,k.x)-vec2(0.,1.);float h=clamp(dot(p,e)/dot(e,e),0.,r);
 return length(p-e*h)*sign(p.y*e.x-p.x*e.y)-round_;
}
void scene(vec2 p){
 vec2 q=p-S*.5;float far=length(q),ang=atan(q.y,q.x);
 for(int i=0;i<5;i++){
  if(A[i]<=0.||B[i]>9e4)continue;
  float inside=A[i]>9e4?1.:cov(star(q,A[i],C[i]));
  if(B[i]>0.)inside*=1.-cov(star(q,B[i],1.3*C[7]-float(i)*.05));
  if(inside<=0.)continue;
  if(i<4){put(candy(i),inside);continue;}
  float ray=abs(fract((ang-t*.16)*14./TAU)-.5)-.25;
  vec3 c=mix(candy(4),hex(0x343173),cov(ray*TAU/14.*max(far,1.)));
  // Rings of small stars turn slowly in opposite directions.
  for(int n=0;n<4;n++){
   vec4 v=n==0?vec4(300.,8.,30.,.32):n==1?vec4(520.,12.,44.,-.2):n==2?vec4(790.,16.,34.,.14):vec4(1040.,18.,56.,-.1);
   if(abs(far-v.x)>v.z*1.4)continue;
   float turn=t*v.w+v.x,k=floor((ang-turn)*v.y/TAU+.5),at=turn+k*TAU/v.y;k=mod(k,v.y);
   c=mix(c,candy(n==0?3:n==1?1:n==2?2:0),cov(star(q-v.x*vec2(cos(at),sin(at)),v.z*(1.+.14*sin(t*2.4+k*1.7)),t*v.w*3.+k)));
  }
  for(int n=0;n<3;n++){
   float k=n==0?3.:n==1?2.2:1.4;
   c=mix(c,candy(n==0?1:n==1?0:3),cov(star(q,min(62.*k,A[4]*k*.2)*(1.+.05*sin(t*3.)),sin(t*.8)*.16)));
  }
  put(c,inside);
 }
 for(int n=0;n<2;n++){
  float u=n==0?clamp((a-.05)/.85,0.,1.):clamp((b-.1)/.85,0.,1.),go=n==0?C[5]:C[6];
  if(u<=0.||u>=1.)continue;
  for(int k=0;k<30;k++){
   float m=float(k)+float(n)*50.,w=seed(m)*TAU,d=120.+go*(420.+seed(m+9.)*980.),r=(10.+seed(m+4.)*36.)*(1.-u);
   vec2 z=q-vec2(cos(w),sin(w)*.8)*d;
   if(dot(z,z)<r*r*1.7+4.)put(candy(k%4),cov(star(z,r,u*5.+m)));
  }
 }
}`}
 };
 let gl=null,sheet=null,parallel=null,broken=false;
 let programs={};
 function attach(id,type,text,shaders){
   const s=gl.createShader(type);
   if(!s)throw Error('Shader unavailable');
   shaders.push(s);
   gl.shaderSource(s,text);gl.compileShader(s);gl.attachShader(id,s)
 }
 function open(kind){
   if(broken)return null;
   if(!gl){
     sheet=document.createElement('canvas');
     // Without a graphics context the quiet transition takes over.
     sheet.addEventListener('webglcontextlost',e=>{e.preventDefault();broken=true});
     sheet.addEventListener('webglcontextrestored',()=>{
       // All cached programs and uniform locations belong to the old context.
       const warm=Object.keys(programs);
       programs={};broken=false;
       for(const kind of warm)prepare(kind)
     });
     gl=sheet.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false});
     if(!gl){broken=true;return null}
     parallel=gl.getExtension('KHR_parallel_shader_compile');
   }
   if(programs[kind])return programs[kind];
   const id=gl.createProgram(),shaders=[];
   if(!id){broken=true;return null}
   try{
     attach(id,gl.VERTEX_SHADER,'#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.);}',shaders);
     attach(id,gl.FRAGMENT_SHADER,head+kinds[kind].glsl+tail,shaders);
     gl.linkProgram(id);
     for(const s of shaders)gl.detachShader(id,s)
   }catch{gl.deleteProgram(id);broken=true;return null}
   finally{for(const s of shaders)gl.deleteShader(s)}
   return programs[kind]={id,at:null}
 }
 function linked(kind){
   const program=open(kind);
   if(!program||program.at)return program;
   if(!gl.getProgramParameter(program.id,gl.LINK_STATUS)){
     console.error('Stage wipe',kind,gl.getProgramInfoLog(program.id));
     gl.deleteProgram(program.id);delete programs[kind];broken=true;return null
   }
   program.at=Object.fromEntries(['size','a','b','t','A','B','C'].map(n=>[n,gl.getUniformLocation(program.id,n)]));
   return program
 }
 // Collect the linked program as soon as the driver reports completion.
 // If a real wipe already used it, avoid a late 1x1 draw during that wipe.
 function prepare(kind){
   if(!Object.hasOwn(kinds,kind)||programs[kind])return;
   const pending=open(kind);
   if(!pending)return;
   let checks=128; // Give up after about four seconds. draw() can still link on demand.
   setTimeout(function prime(){
     if(broken||programs[kind]!==pending||pending.at)return;
     if(parallel&&!gl.getProgramParameter(pending.id,parallel.COMPLETION_STATUS_KHR)){
       if(--checks)setTimeout(prime,32);
       return
     }
     const program=linked(kind);
     if(!program)return;
     gl.useProgram(program.id);gl.viewport(0,0,1,1);gl.drawArrays(gl.TRIANGLES,0,3)
   },parallel?16:600)
 }
 // Link once while the desk and its native receiver are starting. Even
 // an asynchronous link can stall the GPU queue on a cold first use.
 function prepareVenues(){
   try{
     for(const kind of Object.keys(window.VenueMotion||{}))prepare(kind);
     prepare('slash')
   }catch(error){console.warn('Stage transition warmup',error)}
 }
 function frame(kind,closing,opening,seconds,width,height){
   if(closing<=0||opening>=1)return;
   const program=linked(kind);
   if(!program)return;
   const {at}=program,a=clamp(closing),b=clamp(opening);
   // Soft optics need fewer samples. Keep the programme, the sharp wipes
   // and the separate live caption at their original resolution.
   if(window.VenueMotion?.[kind]&&width>1280){width=1280;height=720}
   if(sheet.width!==width||sheet.height!==height){sheet.width=width;sheet.height=height}
   gl.viewport(0,0,width,height);gl.useProgram(program.id);
   // Single precision keeps its detail only while the clock stays small.
   gl.uniform2f(at.size,width,height);gl.uniform1f(at.a,a);gl.uniform1f(at.b,b);gl.uniform1f(at.t,seconds%3600);
   const values=kinds[kind].setup(a,b);
   for(const n of ['A','B','C'])if(at[n])gl.uniform1fv(at[n],Float32Array.from({length:8},(_,i)=>values[n]?.[i]??0));
   gl.drawArrays(gl.TRIANGLES,0,3);
   // Context loss can precede its event. Let the caller substitute black
   // instead of compositing a cleared transparent sheet over a live build.
   if(!gl.isContextLost())return sheet
 }
 function draw(ctx,kind,closing,opening,seconds){
   const {width,height}=ctx.canvas;
   const layer=frame(kind,closing,opening,seconds,width,height);
   if(!layer)return false;
   ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none';
   ctx.drawImage(layer,0,0,width,height);ctx.restore();return true
 }
 return Object.freeze({
   has:kind=>!broken&&Object.hasOwn(kinds,kind),
   prepare,prepareVenues,
   // Poll without a synchronous LINK_STATUS query on a cold GPU. A
   // renderer without parallel linking keeps its normal first-use path.
   pending:kind=>!!(!broken&&parallel&&programs[kind]&&!programs[kind].at&&
     !gl.getProgramParameter(programs[kind].id,parallel.COMPLETION_STATUS_KHR)),
   frame,
   // closing and opening both run 0 to 1. Closed is (1, 0). Time only drives idle motion.
   draw
 })
})();
