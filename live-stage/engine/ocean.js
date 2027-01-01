// Tidal light, the water plane and a common perspective camera.
const uniforms=`uniform float total,tempo,phase,t,fire,kick,mirror,ratio,focus,distanceTo,anchor;
uniform vec3 eye,R,U,N;
uniform vec2 pixel;
uniform sampler2D screenTex,singer,atlas;
float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
uniform vec3 coolTint,hotTint,zenith,air,haze,rock,sunlight; uniform vec4 skyMix,groundMix,skyBody; uniform float motion,flare,lum,footlights;
vec3 ice(){return mix(coolTint,hotTint,fire);}
vec3 mist(){return haze;}
vec3 depthFog(vec3 rgb,float z,float y){return mix(rgb,mist()*.83,1.-exp(-max(0.,z-distanceTo+1.)*.045));}
`;
const flatV=`out vec2 uv;
void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(uv*2.-1.,1,1);}`;
const waterF=`in vec2 uv;out vec4 frag;
float ripples(vec2 v){
 float d=length(v); vec2 p=vec2(v.x*.73,v.y*2.7);
 float b=noise(p*1.3+vec2(t*.32,-t*.47))+.33*noise(p*3.8-t*.63);
 return b+.19*sin(d*19.-t*4.9+b*1.8)/(1.+d*.7);
}

float nebula(vec2 p){
 float a=noise(p)*.49;p=mat2(1.78,.96,-.96,1.78)*p+vec2(3.);
 a+=noise(p)*.29;p=mat2(1.77,.91,-.91,1.77)*p;
 return a+.14*noise(p)+.08*noise(p*2.08);
}
vec3 landscape(vec3 v){
 vec2 q=vec2(atan(v.x,-v.z),asin(clamp(v.y,-.999,.999)));
 float x=q.x,y=q.y;
 float galaxy=skyMix.x,clouds=skyMix.y,city=skyMix.z,dark=skyMix.w;
 float sunX=skyBody.x,sunY=skyBody.y,scale=skyBody.z,hills=skyBody.w;
 vec2 uv=vec2(x*2.17+sunX*6.+.012*t,y*6.21);
 float fog=nebula(uv),lobe=nebula(uv*2.4+vec2(.6+fog*.7,1.3));
 vec3 c=mix(zenith,air,exp(-max(y,0.)*(3.3-.93*fog)));
 c+=haze*(.43+fog)*exp(-abs(y)*6.2);
 vec2 noon=vec2(x-sunX,y-sunY);
 float dst=length(noon);
 float rim=abs(dst-scale);
 float az=atan(noon.y,noon.x);
 float halo=step(.001,scale)*(exp(-dst*3.3)+.6*exp(-dst*8.));
 c+=sunlight*(halo*.46+step(.001,scale)*exp(-rim*155.)*.31);
 float disk=step(.001,scale)*(1.-smoothstep(scale-.0018,scale+.0018,dst));
 float lit=1.-smoothstep(scale*.8,scale+.005,length(noon-vec2(.016+.4*scale,scale*.41)));
 vec3 sun=mix(sunlight*(1.39-.16*lobe),zenith*.83+ice()*.23*fog*abs(cos(az)),galaxy*lit);
 c=mix(c,sun,disk);
 float spread=abs(y-.245-x*.25+.14*sin(x*3.+sunX*23.)-.31*fog);
 c+=ice()*galaxy*(exp(-spread*6.)*.59*lobe+pow(lobe*fog,3.2)*2.);
 float cloud=smoothstep(.35,.81,fog*.47+lobe*.53+.062*cos(uv.y*7.3+fog*17.));
 c=mix(c,mix(haze,air,.45)*(.72+.51*fog)+sunlight*(halo*.67),clouds*cloud*.76);
 for(int j=0;j<2;j++){
   vec2 st=q*(j==0?96.:163.),cell=floor(st);
   float rnd=hash(cell);vec2 f=fract(st)-vec2(.1+.8*hash(cell+3.),.1+.8*hash(cell-37.));
   c+=step(.91,rnd)*exp(-dot(f,f)*114.)*(.65+.28*sin(t*1.4+rnd*56.))*(.73*dark+galaxy*.42)*(1.-disk);
 }
 for(int j=0;j<4;j++){
   float l=float(j);
   float edge=nebula(vec2(x*(3.67+l*.81)+sunX*13.,4.3*l+sunY));
   float mountain=(.019+(.30-.062*l)*edge)*hills;
   vec2 pos=vec2((x+sunY)*(22.-l*3.68)+l*17.,y*128.);
   float n=hash(vec2(floor(pos.x),l));
   float tower=city*(.105+.24*n*n)*(1.-.215*l);
   float top=max(mountain,tower);
   vec3 body=mix(rock,haze,.18*(3.6-l)+.13*edge);
   if(tower>mountain){
      vec2 grid=vec2(pos.x*6.,pos.y);
      float key=hash(floor(grid)+l);
      float win=step(.68,key)*step(.33,fract(grid.x))*step(.37,fract(grid.y));
      body+=mix(sunlight,ice(),step(.63,n))*win*(.36+.3*kick)*dark;
      body+=ice()*exp(-abs(y-tower)*750.)*.5*dark;
   }
   c=mix(body,c,smoothstep(top-.001,top+.001,y));
 }
 return c+haze*exp(-abs(y)*21.)*.58;
}
void main(){
 vec2 clip=uv*2.-1.;vec3 dir=normalize(R*((clip.x-anchor)*ratio)+clip.y*U-N*focus);
 vec3 col=landscape(dir);
 if(dir.y<-.0001){
   float ds=-eye.y/dir.y;vec2 v=eye.xz+dir.xz*ds;
   float r=length(v),kind=groundMix.x,gloss=groundMix.y;
   float edge=groundMix.z>0.?smoothstep(groundMix.z-.02,groundMix.z+.02,abs(v.x)):0.;
   if(motion==3.)edge=smoothstep(6.5,6.6,r);
   vec2 p=v;
   float grain=hash(floor(p*450.));
   float diffuse=exp(-r*r*.117);
   float pool=exp(-dot((p-vec2(0.,-.1))*vec2(.36,.6),(p-vec2(0.,-.1))*vec2(.36,.6)));
   float scattering=exp(-abs(p.y+3.51)*1.3)*(.6+.4*cos(p.x*2.5));
   vec3 floorCol=mix(rock*.68,vec3(.086,.074,.116),.62);
   if(kind==1.){
     vec2 wood=p*vec2(2.95,.318);wood.y+=hash(vec2(floor(wood.x),.16));
     vec2 e=abs(fract(wood)-.5);
     vec2 f=clamp((.5-e)/max(fwidth(wood),vec2(.005)),0.,1.);
     float plank=.86+.14*hash(floor(wood))-.31*(1.-min(f.x,f.y));
     floorCol=mix(vec3(.103,.059,.052),vec3(.216,.126,.089),noise(p*vec2(22.,.5))*.74)*plank;
   }else if(kind==2.){
     vec2 block=p*.68;
     block.x+=.5*mod(floor(block.y),2.);
     vec2 e=abs(fract(block)-.5),f=clamp((.5-e)/max(fwidth(block)*1.3,vec2(.006)),0.,1.);
     float seam=1.-min(f.x,f.y);
     vec3 stone=mix(vec3(.207,.2,.216),haze,.31);
     if(motion>=3.)stone=mix(vec3(.69,.565,.437),vec3(.92,.86,.78),step(3.5,motion));
     floorCol=stone*(.83+.115*hash(floor(block))+.08*noise(p*3.)+.045*noise(p*45.)-.15*seam);
   }else if(kind==3.){
     float stripe=1.-smoothstep(.025,.044,abs(abs(p.x)-3.46));
     float dots=(1.-smoothstep(.045,.066,abs(abs(p.x)-1.78)))*step(.49,fract(p.y*.257));
     floorCol=vec3(.07,.078,.114)*(.81+.28*noise(p*21.))+.36*stripe*vec3(.83,.64,.3)+.25*dots;
   }else if(kind==4.)floorCol=vec3(.129,.176,.262)*(.93+.07*noise(p*3.));
   vec3 base=floorCol*(.64+.39*diffuse+.25*noise(p*.44)+.08*grain);
   base+=mix(coolTint,sunlight,.34)*(.088*pool+.052*diffuse+.127*scattering);
   if(kind==0.)base+=ice()*.041*exp(-abs(p.y+.3))*(.42+.5*cos(p.x*1.4));
   if(gloss>.001){
     vec2 q=vec2(.002,.006)*(1.-smoothstep(.1,.48,gloss));
     vec3 refl=.28*texture(screenTex,uv).rgb;
     for(int i=0;i<6;i++){
       float a=6.283185*float(i)/6.;
       refl+=.12*textureLod(screenTex,uv+q*vec2(cos(a),sin(a)),0.).rgb;
     }
     base+=refl*gloss;
   }
   if(edge>.01){
     float w=ripples(p);
     vec2 warp=vec2(.023,.06)*(w-.52)+vec2(.0,.025*sin(w*17.));
     vec3 sea=mix(rock,haze,.22+.25*w)+.17*texture(screenTex,uv+warp).rgb+.15*air;
     sea+=sunlight*(.09+.25*pow(max(0.,w),4.))*exp(-abs(atan(dir.x,-dir.z)-skyBody.x)*9.);
     base=mix(base,sea,edge);
   }
   // Project diffuse pools and soft contact shadows directly onto the deck.
   // Tread edges, posts, seams and road paint never travel with the beat.
   float side=abs(p.x),ao=0.,light=0.;
   vec3 lightColour=vec3(1.,.56,.21);
   if(footlights==1.){
     float rear=exp(-abs(p.y+3.92)*2.3);
     ao=.72*rear;
     vec2 target=vec2(1.73+1.52*sin(t*.38+1.37),-2.17+.86*cos(t*.32));
     vec2 cone=(vec2(side,p.y)-target)*vec2(.77,1.03);
     lightColour=mix(vec3(.27,.46,1.),hotTint,.26);
     light=(.16+.035*kick)*exp(-dot(cone,cone))+.201*rear;
   }else if(footlights==2.){
     float nearStep=abs(length(p+vec2(0.,2.42))-5.31);
     ao=.67*exp(-nearStep*7.)*(1.-smoothstep(-3.9,-3.2,p.y));
     light=.154*exp(-nearStep*2.)*(1.-smoothstep(-3.,-1.1,p.y));
     lightColour=vec3(.15,.73,1.);
   }else if(footlights==3.||footlights==4.||footlights==5.||footlights==11.){
     float front=footlights==3.?3.+max(0.,4.6-side)*1.31:footlights==4.?4.8:footlights==5.?2.29:6.;
     ao=.74*exp(-abs(p.y+front)*1.73);
     vec2 diff=(vec2(side,p.y)-vec2(footlights==3.?4.82:2.31,-front+.91))*vec2(.8,.86);
     light=.17*exp(-dot(diff,diff))+.066*pool;
     if(footlights==11.)lightColour=mix(ice(),vec3(.47,.14,1.),.5);
   }else if(footlights==6.||footlights==7.||footlights==10.){
     float post=footlights==6.?3.26:footlights==7.?3.12:4.;
     float stepZ=footlights==6.?3.24:footlights==7.?8.22:3.55;
     float shift=footlights==6.?.71:footlights==7.?.62:-1.;
     vec2 diff=vec2(side-post,mod(p.y-shift+stepZ*.5,stepZ)-stepZ*.5);
     ao=.51*exp(-abs(diff.x)*4.)+.23*exp(-dot(diff,diff)*6.);
     light=.243*exp(-dot(diff,diff)*1.34);
   }else if(footlights>0.){
     ao=.64*exp(-abs(side-4.08)*3.);
     vec2 diff=vec2(side-3.34,mod(p.y-3.71+2.76,5.52)-2.76)*vec2(.71,.56);
     light=.139*exp(-dot(diff,diff));lightColour=vec3(1.,.824,.56);
   }
   base=base*(1.-ao*(1.-edge))+lightColour*light*(1.-.61*edge);
   float heel=exp(-dot(v*vec2(3.12,5.9),v*vec2(3.12,5.9)));
   vec2 shadowRay=v-vec2(.24,-.52);
   float shade=exp(-dot(shadowRay*vec2(2.4,1.02),shadowRay*vec2(2.4,1.02)));
   base*=1.-.72*heel-.23*shade;
   col=mix(base,col,smoothstep(groundMix.w*.66,groundMix.w*1.67,r));
 }
 frag=vec4(col,1.);

}`;
const bloomF=`in vec2 uv;out vec4 frag;uniform vec2 stepPx;uniform float threshold;
// The first pass rolls off very hot sources, so one lens cannot flood the frame.
vec3 readP(vec2 p){
 vec3 c=max(vec3(0.),texture(screenTex,p).rgb-threshold);
 return threshold>0.?c/(1.+.62*max(c.r,max(c.g,c.b))):c;
}
void main(){
 vec3 c=readP(uv)*.227;
 c+=.316*(readP(uv+1.385*stepPx)+readP(uv-1.385*stepPx));
 c+=.0705*(readP(uv+3.23*stepPx)+readP(uv-3.23*stepPx));
 frag=vec4(c,1.);
}`;
// A separate reduced-resolution circular gather for the handful of real
// lamp cutaways. Reuse the bloom scratch target after the halo pass.
const lampBokehF=`in vec2 uv;out vec4 frag;
uniform sampler2D sceneDepth;
uniform vec2 planes;
uniform float aperture,focusDist,bokehBoost;
void main(){
 float z=textureLod(sceneDepth,uv,0.).r;
 float d=planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
 float coc=abs(1.-focusDist/max(.15,d));
 float radius=aperture*(.55+4.45*smoothstep(.025,.78,coc));
 vec2 stepUV=vec2(1./ratio,1.)*(radius/720.);
 // The fixed spiral is evaluated at the same song time in every camera.
 // No temporal noise or motion history is needed to resolve the iris.
 const mat2 turn=mat2(-.737368879,.675490294,-.675490294,-.737368879);
 vec2 axis=vec2(1.,0.);
 vec3 sum=vec3(0.);
 float weights=0.;
 const int samples=160;
 for(int i=0;i<samples;i++){
   float r=sqrt((float(i)+.5)/float(samples));
   vec3 c=textureLod(screenTex,uv+axis*stepUV*r,0.).rgb;
   float peak=max(c.r,max(c.g,c.b));
   float weight=1.+10.*bokehBoost*smoothstep(.36,.94,peak)*smoothstep(.14,.64,dot(c,vec3(.25,.55,.2)));
   sum+=c*weight;
   weights+=weight;
   axis=turn*axis;
 }
 frag=vec4(sum/weights,1.);
}`;
const gradeF=`in vec2 uv;out vec4 frag;uniform sampler2D flares,flaresWide,sceneDepth,lampDisc;
uniform vec2 planes,flarePos;
uniform vec3 flareCol,flareShape;
uniform float breakLevel,shutter;
${LiveLighting.flareGLSL}
uniform float aperture,focusDist,bokehBoost,lensTaps,grain,flareGain,studioWhite,mistGain,wideBloomGain;
// Midtones pass through untouched. Above the knee the brightest channel is
// compressed and the others follow it, which holds gel colours in the highlights.
vec3 filmicShoulder(vec3 x){
 const float knee=.58,room=.39;
 float peak=max(x.r,max(x.g,x.b));
 if(peak<=knee)return x;
 float top=knee+room*(1.-exp(-(peak-knee)/room));
 vec3 held=x*(top/peak);
 // A third of the per-channel response keeps hot cores whiter than their haze.
 vec3 film=mix(x,knee+room*(1.-exp(-(x-knee)/room)),step(knee,x));
 return mix(mix(held,film,.34),vec3(top),.5*smoothstep(1.1,5.5,peak));
}
float lensDepth(vec2 p){
 float z=textureLod(sceneDepth,p,0.).r;
 float d=planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
 // The water is procedural, so include its actual ray intersection as well.
 vec2 clip=p*2.-1.;
 float dy=(R.y*(clip.x-anchor)*ratio+clip.y*U.y)/focus-N.y;
 if(dy<-.0001)d=min(d,-eye.y/dy);
 return d;
}
vec3 defocus(vec3 original){
 if(aperture<=0.)return original;
 float targetD=focusDist>0.?focusDist:distanceTo;
 float d=lensDepth(uv);
 float delta=abs(1.-targetD/max(.15,d));
 if(bokehBoost>1.001){
   float pull=smoothstep(1.,1.38,bokehBoost);
   return mix(original,textureLod(lampDisc,uv,0.).rgb,pull);
 }
 bool studio=studioWhite>.5;
 float coc=studio?smoothstep(.01,.22,delta):smoothstep(.11,.72,delta);
 float radius=aperture*coc;
 if(radius<.15)return original;
 vec2 stepUV=vec2(1./ratio,1.)*(radius/720.);
 // Keep the focused subject from bleeding into out-of-focus background.
 // Near-field blur uses the opposite side of the silhouette as a receiver.
 vec3 sum=original;float weight=1.;
 const mat2 turn=mat2(-.737368879,.675490294,-.675490294,-.737368879);
 vec2 axis=vec2(1.,0.);
 int taps=int(lensTaps);
 for(int i=0;i<taps;i++){
   float r=sqrt((float(i)+.5)/float(taps));
   vec2 coord=uv+axis*stepUV*r;
   axis=turn*axis;
   float dz=lensDepth(coord);
   float separation=abs(1.-targetD/max(.15,dz));
   float k=studio?mix(smoothstep(.005,.095,separation),1.,step(d,dz)):smoothstep(.06,.42,separation);
   vec3 s=textureLod(screenTex,coord,0.).rgb;
   float luma=dot(s,vec3(.21,.72,.07));
   float bw=k*(1.+bokehBoost*4.4*smoothstep(.52,1.02,luma));
   sum+=s*bw;weight+=bw;
 }
 return sum/weight;
}
const float MIST_TOP=.65;
const float MIST_K=4.6;
// Analytic exponential height fog strictly bounded to [0, 0.65m] with zero raymarching.
// Rays that terminate above y=0.65m (performer waist-up) exit immediately with zero cost.
vec3 applyGroundMist(vec3 col){
 if(mistGain<=.001||studioWhite>.5)return col;
 vec2 clip=uv*2.-1.;
 vec3 vDir=(R*((clip.x-anchor)*ratio)+clip.y*U)/focus-N;
 float dy=vDir.y;
 float sMax=min(lensDepth(uv),32.);
 float y0=eye.y,y1=y0+dy*sMax;
 if(min(y0,y1)>=MIST_TOP||max(y0,y1)<=0.)return col;
 float sA,sB;
 if(abs(dy)<1e-4){
   if(y0<=0.||y0>=MIST_TOP)return col;
   sA=0.;sB=sMax;
 }else{
   float t0=-y0/dy,t1=(MIST_TOP-y0)/dy;
   sA=max(0.,min(t0,t1));
   sB=min(sMax,max(t0,t1));
 }
 if(sB<=sA)return col;
 float yA=clamp(y0+dy*sA,0.,MIST_TOP);
 float yB=clamp(y0+dy*sB,0.,MIST_TOP);
 float segLen=(sB-sA)*length(vDir);
 float yDiff=MIST_K*(yB-yA);
 float avgExp=abs(yDiff)<.001?exp(-MIST_K*.5*(yA+yB)):(exp(-MIST_K*yA)-exp(-MIST_K*yB))/yDiff;
 float floorExp=exp(-MIST_K*MIST_TOP);
 float density=max(0.,(avgExp-floorExp)/(1.-floorExp));
 if(density<=.0001)return col;
 vec2 pMid=eye.xz+vDir.xz*mix(sA,sB,.65);
 float stageMask=exp(-dot(pMid,pMid)*.011);
 vec2 dA=pMid*.32+vec2(t*.16,-t*.09);
 vec2 dB=pMid*.61+vec2(-t*.11,t*.07)+vec2(4.1,1.7);
 float wisp=.56+.44*(noise(dA)*.66+noise(dB)*.34);
 float opt=segLen*density*stageMask*wisp*(.24*mistGain);
 float alpha=clamp(1.-exp(-opt),0.,.52)*(1.-breakLevel*.7);
 if(alpha<=.0005)return col;
 float pool=smoothstep(-.45,.55,sin(pMid.x*.38+t*.22)*.48+fire*.58);
 vec3 mistCol=mix(haze*1.08+coolTint*.30,hotTint*.88+haze*.44,pool);
 mistCol*=.82+.08*kick;
 return mix(col,mistCol,alpha);
}
void main(){
 vec2 p=uv-.5;
 vec2 s=p*pixel*.58;
 vec3 col=texture(screenTex,uv).rgb;
 col.r=mix(col.r,texture(screenTex,uv+s).r,.68);
 col.b=mix(col.b,texture(screenTex,uv-s).b,.68);
 if(shutter>.0005){
   // The whip lens uses a short horizontal shutter in the existing grade.
   // No temporal history crosses a cut, preview or song seek.
   vec3 streak=col;
   for(int i=1;i<=8;i++){
     vec2 stepUV=vec2(float(i)*shutter/8.,0.);
     streak+=textureLod(screenTex,uv+stepUV,0.).rgb+textureLod(screenTex,uv-stepUV,0.).rgb;
   }
   col=streak/17.;
 }else col=defocus(col);
 col=applyGroundMist(col);
 vec3 g=texture(flares,uv).rgb;
 vec3 gw=wideBloomGain>.001?texture(flaresWide,uv).rgb:vec3(0.);
 float haloProtect=1.-smoothstep(.53,.92,max(max(col.r,col.g),col.b))*.6;
 col+=(g*(.58+.18*kick)+gw*(.26+.06*kick)*wideBloomGain)*haloProtect;
 if(breakLevel>.001){
   float green=smoothstep(.01,.28,col.g-max(col.r,col.b*.66));
   col=mix(col,col*vec3(.89,.45,.59)+vec3(.05,.0,.008)*col.r,breakLevel*(1.-green)*.64);
 }
 col+=anamorphic(uv,ratio,flarePos,flareCol,flareGain,flareShape);
 col*=mix(1.038-.85*dot(p,p),1.-.14*dot(p,p),studioWhite);
 if(studioWhite<.5)col=filmicShoulder(max(col,vec3(0.)));
 col=pow(max(col,vec3(0.)),vec3(1.04,1.04,1.01));
 float luma=dot(col,vec3(.21,.72,.07));
 col=mix(vec3(luma),col,studioWhite<.5?1.045:1.015);
 col+=(hash(uv/pixel+float(int(t*12.)))-.5)*grain;
 col+=ice()*.054*phase;
 // The programme bus owns fades. A finished or paused song still has a live singer.
 frag=vec4(col,1.);
}`;
