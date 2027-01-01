'use strict';
// Full-bleed, time-driven inserts for the venue handoff. The same stinger
// shader can run in the isolated output window while a set is being built.
// a/b only control the aperture. t keeps travelling throughout an opaque hold.
window.VenueMotion=(()=>{
 const shared=`
float sat(float x){return clamp(x,0.,1.);}
float bell(float x){return 1./(1.+x*x);}
float rnd(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
vec3 cobalt=vec3(.12,.32,1.),ice=vec3(.18,.86,1.),rose=vec3(1.,.12,.42),gold=vec3(1.,.53,.16);
// Defocused sources on staggered planes. Circle-of-confusion and travel
// both grow towards the lens. No cached scene or screen-space random grain.
vec3 glass(vec2 uv,float z,float clock,vec3 left,vec3 right){
 vec2 grid=uv*z+vec2(clock*.71+z,clock*.36);
 vec2 id=floor(grid);
 float m=rnd(id),n=rnd(id+43.);
 vec2 offset=.2*sin(vec2(m*56.,n*74.)+clock*vec2(.67,.35));
 vec2 d=fract(grid)-.5-offset;
 float rad=.018+.245*pow(n,2.),r=length(d)/rad;
 float blur=.05+.53*m,core=1.-smoothstep(1.-blur,1.+blur,r);
 float edge=bell((r-.94)/blur*1.5);
 float energy=(.5+.5*sin(clock*2.+m*30.))*(.25+.75*m);
 return mix(left,right,smoothstep(.34,.73,m))*energy*(core*.74+.45*edge+.21*bell(r*1.6))*(1.-smoothstep(.24,.30,length(d)));
}
vec3 film(vec3 rgb,vec2 q){
 float vignette=1.-.32*dot(q,q);
 vec3 c=max(vec3(0.),rgb)*vignette;
 return (1.-exp(-c))*(1.-.30*smoothstep(.25,.54,q.y));
}
`;
 // The stinger engine supplies the premultiplied output and an ordered dither.
 const motion=glsl=>({setup:()=>({}),glsl:shared+glsl});
 return Object.freeze({
 venueZoom:motion(`
void scene(vec2 p){
 vec2 q=(p-.5*S)/S.y;
 float k=smoothstep(.13,.99,a)*(1.-smoothstep(.01,.89,b));
 vec2 focus=vec2(.37*sin(t*1.66-.83),-.12+.16*cos(t*1.7));
 vec2 d=q-focus;
 float r=length(d),theta=atan(d.y,d.x);
 vec3 c=vec3(.026,.026,.087)+cobalt*.16*bell((q.y+.13)*2.8);
 c+=mix(ice,rose,.5+.48*sin(t*1.5))*.54*bell((length(d*vec2(.74,1.))-.42)*5.);
 // Iris blades turn into fine radial streaks as the focus runs past the lamps.
 float wave=theta*(6./TAU)-t*.31;
 float flare=.5+.5*sin(wave*TAU+.8*sin(theta*4.+t));
 float rays=.54+.22*cos(theta*29.+t)+.15*cos(theta*51.-t*2.)+.09*sin(theta*108.);
 c+=mix(gold,vec3(.65,.42,1.),.5+.5*sin(theta*2.-t))*(.27+flare*flare*1.3)*rays*bell(r*2.1);
 for(int i=0;i<5;i++){
   float j=float(i),u=fract(j*.2+t*.46),dist=exp2(3.3-3.5*u);
   vec2 pos=spin(q+vec2(.11,-.07),.18*t+.56*j);
   c+=glass(pos,dist,t*.62+j*12.,i%2==0?ice:gold,i%2==0?rose:vec3(.65,.64,1.))*(1.9+.86*u)*sin(u*3.141593);
 }
 float f=d.y-.068*d.x;
 c+=mix(vec3(1.,.54,.21),vec3(.99,.85,.63),bell(r*10.))*(1.6*bell(r*4.)+4.*bell(r*28.));
 c+=vec3(1.,.73,.51)*(.98*bell(f*155.)+.39*bell(f*38.))*bell(d.x*2.);
 c+=vec3(.44,.8,1.)*.52*bell((f-.029)*270.)*bell((d.x-.32)*5.);
 float reach=length(q*vec2(.94,1.18));
 float alpha=smoothstep(.04,.84,k+.42*(reach-.55));
 put(film(c,q),mix(alpha,k,smoothstep(.72,1.,k))*smoothstep(0.,.22,k));
}`),
 venueBeam:motion(`
void scene(vec2 p){
 vec2 q=(p-.5*S)/S.y;
 float s=q.x-.48*q.y;
 float lead=mix(-1.74,1.74,smoothstep(.04,1.,a)),tail=mix(-1.74,1.74,smoothstep(0.,.96,b));
 float k=smoothstep(-.35,.39,lead-s)*smoothstep(-.39,.35,s-tail);
 if(k<=0.)return;
 vec3 c=vec3(.021,.023,.068);
 float fog=.81+.092*sin(s*12.+t*2.+2.*sin(q.y*9.))+.056*sin(q.x*23.-sin(q.y*16.-t)+t*3.);
 // Two motorised banks cross through the haze, with a hot core and soft penumbra.
 for(int i=0;i<2;i++){
   float j=float(i),signX=j*2.-1.;
   vec3 tone=i==0?vec3(.18,.61,1.):vec3(1.,.29,.45);
   float y=.64+q.y;
   float centre=signX*(.64+.22*sin(t*1.92+j*1.26)-y*(.72+.45*sin(t*3.+j)));
   c+=tone*bell((q.x-centre)*2.8)*(.41+.72*(1.-q.y))*fog;
   for(int l=0;l<6;l++){
     float f=float(l)-2.5;
     float x=centre+f*(.093+y*(.11+.096*sin(t*2.8+j)))+.08*y*sin(t*3.+f*.58);
     float offset=(q.x-x)/(.007+.052*y);
     float intensity=.73+.25*cos(f*1.6+t*4.);
     c+=tone*(bell(offset)*.97+.22*bell(offset*.32))*fog*intensity/(.29+y*1.38);
     c+=vec3(.85,.93,1.)*bell(offset*4.5)*intensity*.55/(.6+y);
   }
 }
 vec2 r=q-vec2(.81*sin(2.48*t-1.),-.15+.087*sin(t*4.));
 c+=vec3(.72,.93,1.)*(3.4*bell(length(r)*18.)+.63*bell(120.*r.y)*bell(2.3*r.x));
 c+=glass(spin(q,.6),4.1,t*.93,ice,rose)*.63;
 float e=min(abs(lead-s),abs(tail-s));
 c+=vec3(.84,.93,1.)*(.74*bell(e*8.)+2.*bell(e*65.));
 put(film(c,q),k);
}`),
 venueLed:motion(`
void scene(vec2 p){
 vec2 q=(p-.5*S)/S.y;
 vec2 v=q-vec2(.068*sin(t*2.9),.038*cos(t*3.1));
 float r=max(.0005,length(v)),angle=atan(v.y,v.x)/TAU+.5;
 float k=smoothstep(0.,.79,a)*(1.-smoothstep(.15,1.,b));
 float aperture=1.-smoothstep(-.19,.13,r-(1.68*k-.18));
 if(aperture==0.)return;
 vec3 c=vec3(.012,.023,.086);
 // Each octave is a section of the LED tunnel. A travelling pitch gives
 // acceleration towards the rim without snapping rings back to the centre.
 float z=log2(r)*1.66-2.35*t;
 float twist=angle*12.+t*.57+1.26*log2(r);
 float wall=abs(fract(twist+.5)-.5);
 vec3 tint=mix(rose,ice,.5+.5*cos(angle*TAU*2.-t*1.5));
 c+=tint*(.048*bell(wall*4.)+.045*bell(wall*75.));
 for(int i=0;i<2;i++){
   float row=floor(z)+float(i),u=z-row,L=exp2((row+2.35*t)/1.66);
   float turn=angle+.073*row+.18*t;
   float arc=abs(fract(turn*3.)-.5);
   float gate=1.-smoothstep(.36,.387,arc);
   float gaps=1.-smoothstep(.41,.48,abs(fract(turn*144.)-.5));
   float size=max(.0045,px/(L*800.));
   float beam=bell(u*13.)*.91+bell(u*3.4)*.36;
   vec3 col=mix(tint,mix(vec3(.44,.1,1.),ice,.52+.46*sin(row*1.62+turn*TAU)),.5);
   float inside=1.-smoothstep(.018,.018+size,abs(u));
   float dots=1.-smoothstep(.028,.028+size,abs(u-.122));
   float edge=1.-smoothstep(.003,.003+size,abs(u+.08));
   float run=pow(max(0.,cos(6.283*(turn*3.-.85*t))),18.);
   c+=col*(beam*(.48+.82*gate)+1.26*inside+1.31*dots*gaps*gate+.94*edge+run*beam*1.5);
   c+=vec3(1.)*(inside*(.34+1.45*run)+edge*gate*.42);
 }
 float f=fract(angle*80.);
 c+=tint*bell((f-.5)*46.)*pow(.5+.5*cos(angle*TAU*10.-t*6.),5.)*.79;
 c=mix(vec3(.024,.055,.147)+vec3(.42,.19,.96)*bell(14.*r),c,smoothstep(.012,.11,r));
 c+=ice*.38*bell(v.y*116.)*bell(v.x*6.);
 put(film(c,q),aperture);
}`),
 venueCrowd:motion(`
vec3 audience(vec2 q,float j,float shift){
 // Each row travels at a different speed, but the light and the hand
 // share one pivot. The leading rows have a broader circle of confusion.
 float scale=1.+.165*j*j,cell=.016*scale;
 float x=q.x/cell+shift/scale+21.*j;
 float id=floor(x),phase=rnd(vec2(id,j)),col=rnd(vec2(j,id+47.));
 float base=-.11+.032*j+.008*j*j-.24*q.x*q.x;
 float u=(fract(x)-.5),v=(q.y-base)/cell+.51+(phase-.5)*.85;
 float lift=sin(t*6.9+j*.94+.072*id)+.45*sin(t*11.+phase*10.);
 float tilt=.27*sin(t*6.9+j*.94+.072*id+1.2)+.16*(col-.5);
 vec2 dir=vec2(tilt,-1.);
 vec2 d=vec2(u,v+.24*lift);
 float h=.86+.40*phase;
 float l=clamp(dot(d,dir)/(1.+tilt*tilt),0.,h);
 float r=length(d-l*dir);
 float softness=.04+.0052*j*j;
 float core=1.-smoothstep(.041,.065+softness,r);
 float hue=.5+.5*sin(.042*id+.74*j+t*1.8);
 vec3 color=mix(vec3(1.,.047,.26),vec3(.059,.47,1.),smoothstep(.34,.68,hue+col*.4-.2));
 color=mix(color,vec3(1.,.62,.24),smoothstep(.91,.98,col));
 float hot=.44+.46*phase+.21*lift;
 return (color*(core*1.86+.98*bell(r*5.)+.125*bell(r*1.8))+core*core*vec3(.71))*hot*sat(1.-.102*j);
}
void scene(vec2 p){
 vec2 q=(p-.5*S)/S.y;
 float k=smoothstep(.05,.91,a)*(1.-smoothstep(.01,.93,b));
 float m=smoothstep(-.3,.32,q.y+1.74*(k-.5));
 if(m<=0.)return;
 vec2 v=spin(q,.05*sin(t*1.8)-.072);
 float pan=t*6.4;
 vec3 c=vec3(.028,.024,.079);
 for(int i=0;i<2;i++){
   float j=float(i),y=v.y+.26+j*.13+.21*v.x*v.x;
   vec3 tone=mix(ice,rose,.49+.45*cos(v.x*6.+t*1.4+j*1.1));
   c+=tone*(.38*bell(y*50.)+1.2*bell(y*390.));
   vec2 seat=vec2((v.x+t*.012)*116.,y*82.);
   float rgb=rnd(floor(seat)+j*90.);
   c+=tone*step(-.083,y)*step(y,-.01)*(.93+.48*sin(t*4.+rgb*31.))*rgb*rgb*bell(length(fract(seat)-.5)*5.);
 }
 c+=mix(ice,rose,.5+.5*sin(v.x*6.+t))*.57*bell((v.y+.18)*6.);
 for(int i=0;i<6;i++){
   float j=float(i),x=(v.x-(j-2.5)*.42)+(.42+v.y)*sin(t*2.16+.76*j);
   c+=mix(ice,vec3(.66,.27,1.),.2*j)*(.38*bell(x*17.)+.11*bell(x*6.))*smoothstep(.0,.32,-v.y);
 }
 for(int i=0;i<8;i++)c+=audience(v,float(i),pan);
 c+=glass(v,2.54,t*.65,rose,ice)*.64;
 put(film(c,q),m);
}`)
 })
})();
