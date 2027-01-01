'use strict';
LiveStages.add('foundry',k=>{
 const {T,V,Q,PI,tau,halves,sin,cos,pow,abs,rand,geom,place,mood,shader,box,tube,drum,ring,shell,ball,cable,glow,foot,reflectedPatch,spot,gantry,ink,black,iron,grille,glowGroup,hooks}=k;
 const {arc,wind,drums,amp}=atelierKit(k);
 const oxide=0x9b4934,ironwork=0x40404b,carbon=0x181822,silver=0x90817b,red=0xe94520,brass=0xc58a47,hot=0xff632d,amber=0xffb153;
 mood(0x786478,0xffb681,0x4b2422,V(-9,8,-8));
 const rust=shader(`
 void main(){
   vec3 p=worldP,n=normalize(norm),e=normalize(cameraPosition-p);
   vec2 u=vec2(p.x+p.z,p.y+.4*p.z);
   float patina=.58*noise(u*1.47)+.31*noise(u*5.31)+.23*noise(u*22.);
   float chips=smoothstep(.58,.721,patina+.097*noise(u*97.));
   float drip=.763+.184*noise(vec2(u.x*14.,p.y*.6))+.151*noise(u*59.);
   vec3 c=mix(ink,vec3(.473,.175,.075),chips)*drip;
   float ao=.52+.48*pcf(p,n);
   float key=sat(dot(n,direct));
   float edge=pow(1.-sat(abs(dot(n,e))),3.);
   c*=vec3(.53,.453,.57)+vec3(.88,.72,.565)*ao*key;
   c+=vec3(.24,.167,.126)*(edge+.88*pow(sat(dot(reflect(-e,n),direct)),12.))*(1.-chips);
   c+=vec3(.23,.044,.012)*exp(-sq((abs(p.x)-5.2)*1.16)-sq((p.y-1.5)*.46));
   c=mix(esMetal(c,n,e,.44),c,chips);
   gl_FragColor=vec4(c*sqrt(scenicLight),1.);
 }`);
 const cement=shader(`void main(){
   vec2 p=vec2(worldP.x+worldP.z,worldP.y);
   vec2 u=p*vec2(.48,.78),g=abs(fract(u)-.5);
   float seam=smoothstep(.486,.5,max(g.x,g.y));
   float pin=1.-smoothstep(.015,.034,length((g-.42)*vec2(1.52,1.)));
   float stain=fbm(p*vec2(3.2,.32));
   float value=.35+.52*noise(p*6.)+.26*noise(p*41.)+.29*hash(floor(u))-.32*seam-.42*pin;
   vec3 c=mix(vec3(.076,.057,.07),vec3(.254,.161,.108),stain)*value;
   c+=vec3(.36,.12,.028)*exp(-sq((p.y-5.619)*.31))*smoothstep(.45,.85,stain);
   gl_FragColor=vec4(c*sqrt(scenicLight),1.);
 }`);
 box(0,6.61,-12.62,35,19,.48,ironwork,cement);
 box(0,13.33,-2,37,.816,30,carbon,rust);
 box(0,-1.194,-3,39,.37,35,ironwork,0);
 for(let s of halves)box(s*12.91,5.46,-2,.41,16,26,carbon,cement);
 // Ribbed riveted steel frame and broken clerestory panes.
 const glass=shader(`void main(){
   vec2 cell=st*vec2(5.,7.);
   float h=hash(floor(cell)),m=fbm(worldP.xy*vec2(3.,1.6));
   float strip=smoothstep(.458,.493,max(abs(fract(cell.x)-.5),abs(fract(cell.y)-.5)));
   float breakage=smoothstep(.042,.077,fract(cell.y)-1.25*abs(fract(cell.x)-h)+.21*m)*step(.82,h);
   vec3 c=mix(vec3(.558,.121,.034),vec3(1.24,.909,.554),m*.52+.31+.21*h);
   c*=.32+.37*st.y;
   c=mix(c,vec3(.215,.119,.106),max(strip,breakage));
   gl_FragColor=vec4(c*scenicLight*hall.z*response(.034*worldP.x+.023*worldP.y),1.);
 }`);
 for(let j=-4;j<=4;j++){
   let x=j*3.008;
   box(x,5.67,-11.357,.181,14.97,.52,oxide,rust);
   for(let s of halves)box(x,5.81,-11.357+s*.279,.347,14.61,.067,ironwork,rust);
   for(let i=0;i<5;i++){
     const y=1.63+i*2.337;
     box(x,y,-11.016,.38,.472,.062,ironwork,rust);
     for(let s of halves)for(let b of halves)ball(V(x+.126*s,y+.131*b,-10.962),.034,silver,1)
   }
   if(j===4)continue;
   for(let h of [6.48,10.42]){
     const p=V(x+1.51,h,-12.26);
     box(p.x,h,-12.331,2.76,3.71,.15,carbon,rust);
     place(geom('lightWindow',()=>new T.PlaneGeometry()),p.add(V(0,0,.051)),V(2.592,3.48,1),Q(),amber,glass);
   }
   if(j>0||j<-3)tube(V(x,.28,-11.18),V(x+2.971,4.36,-11.18),.094,ironwork,rust);
 }
 for(let y of [4.456,8.42,12.37]){
   box(0,y,-11.51,25.64,.29,.46,ironwork,rust);
   box(0,y-.192,-11.218,25.64,.067,.716,oxide,rust)
 }
 // Axial extraction fan. The fixed shroud has a bolted flange and inner bearing.
 const fanX=-3.46,fanY=4.84,fanZ=-9.67,R=3.261;
 const backlight=shader(`void main(){
   vec2 p=2.*st-1.;
   float r=length(p),h=fbm(p*5.3);
   vec3 c=mix(vec3(1.04,.497,.167),vec3(.494,.106,.03),smoothstep(.61,1.,r));
   c*=(.65+.46*h)*hall.y;
   gl_FragColor=vec4(c*scenicLight,1.);
 }`);
 place(new T.CircleGeometry(R,104),V(fanX,fanY,fanZ-.63),V(1,1,1),Q(),hot,backlight);
 for(let [r,d,c] of [[R,.22,ironwork],[R+.242,.059,oxide],[R-.167,.049,brass],[.551,.069,silver]]){
   ring(V(fanX,fanY,fanZ),r,d,c,r<1?1:rust,Q(),96)
 }
 for(let j=0;j<42;j++){
   const a=j*tau/42,x=fanX+R*cos(a),y=fanY+R*sin(a);
   tube(V(x,y,fanZ+.16),V(x,y,fanZ+.253),.06,silver,1,6)
 }
 const fan=wind(shader(`void main(){
   vec3 n=normalize(norm);
   float spec=sat(dot(n,normalize(vec3(.45,.82,.69))));
   vec3 c=vec3(.087,.064,.076)+vec3(.287,.142,.092)*spec*spec*spec;
   c+=vec3(.54,.24,.102)*pow(sat(1.-st.y),13.);
   c*=.79+.31*noise(st*vec2(33.,6.));
   gl_FragColor=vec4(c*scenicLight,1.);
 }`),'float a=sec*.272;vec2 d=worldP.xy-vec2(-3.46,4.84);worldP.xy=vec2(-3.46,4.84)+mat2(cos(a),sin(a),-sin(a),cos(a))*d;norm.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*norm.xy;');
 for(let i=0;i<8;i++){
   shell((u,v)=>{
     let r=.329+u*(2.69-.128*pow(2*v-1,4)),a=tau*i/8+.306*u*u+(v-.5)*(.54-.209*u);
     return V(fanX+r*cos(a),fanY+r*sin(a),fanZ-.241+(v-.5)*.482+.066*sin(v*PI))
   },28,10,ironwork,fan)
 }
 tube(V(fanX,fanY,fanZ-.46),V(fanX,fanY,fanZ+.332),.481,ironwork,rust,40);
 tube(V(fanX,fanY,fanZ+.34),V(fanX,fanY,fanZ+.43),.264,silver,1,12);
 for(let s of halves){
   box(fanX+2.52*s,1.235,-9.818,.41,4.39,.451,ironwork,rust);
   tube(V(fanX+1.01*s,-.93,-9.818),V(fanX+2.45*s,2.237,-9.818),.147,oxide,rust)
 }
 // Riveted tanks with circumferential welds and their pressure lines.
 for(let j=0;j<3;j++){
   const x=2.11+j*2.307,z=-10.381+.323*j,H=5.71+.76*j;
   drum(x,H*.5-.5,z,.931,H+1,0x725145,rust,40);
   place(geom('vessel',()=>new T.SphereGeometry(1,32,16)),V(x,H,z),V(.929,.507,.929),Q(),oxide,rust);
   for(let i=0;i<5;i++)ring(V(x,.381+i*1.223,z),.947,.051,ironwork,rust);
   drum(x,H+.646,z,.239,.471,silver,rust);
   arc('riser'+j,V(x,H+.77,z),u=>V(.72*(1-cos(PI*u)),.817*sin(PI*u),0),.192,oxide,rust);
   const lower=j===2?-1:H-.037;
   const top=H+.77;
   drum(x+1.44,(top+lower)/2,z,.19,top-lower,oxide,rust);
   if(j===2)for(let h of [1.62,4.26,6.78])drum(x+1.44,h,z,.238,.127,silver,rust);
   box(x,2.271,z+.94,.32,3.083,.092,ironwork,1);
   box(x,2.271,z+1.001,.076,2.712,.04,hot,3);
   for(let i=-4;i<=4;i++)box(x+.086,2.271+i*.29,z+1.024,.072,.012,.034,silver)
 }
 // Two service galleries. The lower stair stringers end in the pit, well
 // behind the band. Rail stanchions attach to the load-bearing side beams.
 const yellow=0xdf943b;
 for(let s of halves){
   const x=8.906*s;
   box(x,3.828,-3.314,3.146,.329,15.416,ironwork,rust);
   for(let j=0;j<6;j++){
     const z=-10.61+2.836*j;
     for(let side of halves){
       let u=x+side*1.287;
       box(u,5.911,z,.157,13.74,.368,oxide,rust);
       for(let v of halves)box(u+.117*v,5.91,z,.073,13.74,.48,ironwork,rust);
       for(let h of [1.33,3.519,6.82])box(u,h,z,.439,.184,.544,silver,rust)
     }
     tube(V(x-1.03*s,2.65,z),V(x-.373*s,3.719,z),.09,silver,rust);
     if(j<5){
       tube(V(x+1.01*s,4.81,z),V(x+1.01*s,8.83,z+2.836),.077,oxide,rust);
       tube(V(x+1.01*s,8.83,z),V(x+1.01*s,4.81,z+2.836),.068,oxide,rust);
     }
   }
   const u=x-1.53*s;
   for(let h of [4.49,5.008])tube(V(u,h,-10.85),V(u,h,4.299),.039,yellow,rust);
   for(let i=0;i<15;i++)tube(V(u,4.,-10.8+i*1.069),V(u,5.009,-10.8+i*1.069),.032,ironwork,1);
   for(let j=0;j<5;j++){
     let z=-8.623+j*2.693,xx=s*(7.301-.149*(j%2));
     box(xx,3.614,z,.362,.181,1.88,carbon,rust);
     box(xx,3.51,z,.394,.037,1.644,red,3);
     glow(V(xx-.261*s,3.472,z),2.41,0xff3218,.831);
     tube(V(s*8.24,-1,z),V(s*8.24,2.71,z),.258,oxide,rust,26);
     arc('steam'+s,V(s*8.24,2.71,z),v=>V(-s*.596*(1.-cos(.5*PI*v)),.599*sin(.5*PI*v),0),.258,oxide,rust);
     for(let h of [.457,1.688,2.601])drum(s*8.24,h,z,.337,.119,silver,rust);
   }
 }
 // Cross-gallery meets the landings at both ends, with a grated access stair.
 box(0,1.271,-7.48,15.326,.271,1.369,ironwork,rust);
 for(let i=-6;i<=6;i++){
   tube(V(i*1.188,1.34,-6.836),V(i*1.188,2.319,-6.836),.028,silver,rust);
   if(i%2===0)box(i*1.188,.091,-7.174,.134,2.19,.179,ironwork,rust)
 }
 for(let h of [1.813,2.33])tube(V(-7.56,h,-6.84),V(7.56,h,-6.84),.039,yellow,rust);
 for(let s of halves){
   const step=(u,y,z)=>V(s*(3.024+4.416*u),1.412+2.59*u+y,-7.472+z);
   for(let i=0;i<14;i++){
     const p=step(i/14,-.045,0);box(p.x,p.y,p.z,.336,.094,1.081,ironwork,rust)
   }
   for(let v of halves){
     tube(step(0,-.192,v*.46),step(1,-.192,v*.46),.086,ironwork,rust);
     tube(step(0,.998,v*.482),step(1,.998,v*.482),.039,yellow,rust);
     for(let j=0;j<=5;j++)tube(step(j/5,-.177,v*.483),step(j/5,.998,v*.483),.032,silver,rust)
   }
   for(let j=0;j<3;j++){
     const z=-3.211+j*.371;
     cable([V(s*8.109,8.812,z),V(s*6.344,7.306,z),V(s*3.393,6.767+j*.23,z-.162),V(s*.953,7.782,z-.48),V(.0,8.891,z-.538)],.034+j*.015,carbon);
   }
 }
 for(let z of [-7.391,-1.96,3.51]){
   gantry(V(-10.14,8.72,z),V(10.14,8.72,z),.452,ironwork);
   for(const x of [-6,-2,2,6]){
     tube(V(x,8.946,z-.226),V(x,8.946,z+.226),.04,ironwork,1);
     tube(V(x,8.946,z),V(x,13.31,z),.035,ironwork,1)
   }
 }
 // Light through the opening is projected along the shaft axis. The softened
 // blade profile is evaluated with the same camber, count and phase as the rotor.
 const floor=shader(`
 void main(){
   vec2 p=worldP.xz,b=p/1.597,f=abs(fract(b)-.5);
   float grain=noise(p*23.)+.54*noise(p*79.);
   float seam=smoothstep(.487,.504,max(f.x,f.y));
   float rivet=1.-smoothstep(.011,.028,length(f-.451));
   vec3 c=vec3(.133,.122,.149)*(.65+.27*grain+.18*hash(floor(b))-.49*seam-.46*rivet);
   vec2 disk=vec2(p.x-.371*(p.y+9.67)+3.46,.531*(p.y+9.67)-4.84);
   float r=length(disk);
   float u=clamp((r-.329)/2.69,0.,1.);
   float a=atan(disk.y,disk.x)-sec*.272-.306*u*u;
   float aperture=1.-smoothstep(cos(2.16-.84*u)-.86,cos(2.16-.84*u)+.86,cos(a*8.));
   float castFan=aperture*smoothstep(.4,.71,r)*(1.-smoothstep(2.76,3.21,r));
   c+=vec3(.323,.132,.052)*castFan*(.81+.15*grain);
   c+=vec3(.162,.064,.018)*exp(-dot(p,p)*.104);
   c+=vec3(.288,.037,.016)*exp(-sq((abs(p.x)-4.8)*.819)-sq((p.y+2.)*.39));
   float edge=abs(p.y-2.263);
   if(edge<.14)c=mix(c,vec3(.818,.498,.144),.826*step(.524,fract((p.x-p.y)*1.799))*smoothstep(.29,.82,grain));
   c*=.54+.46*pcf(worldP,vec3(0.,1.,0.));
   c=esDeck(c,worldP,.48,.63)*(.23+.77*hall.x)*sqrt(scenicLight)+stencilLight(worldP);
   c*=1.-singer*(.81*exp(-dot(p*vec2(11.,36.),p))+.18*exp(-dot(p*vec2(2.8,3.),p)));
   gl_FragColor=vec4(c,1.);
 }`);
 box(0,-.498,-1.692,13.61,.986,8.58,ironwork,rust);
 place(new T.PlaneGeometry(13.619,8.581),V(0,0,-1.692),V(1,1,1),Q(-PI/2),ironwork,floor);
 for(let j=-8;j<=8;j++){
   const x=.777*j;
   box(x,-.379,2.621,.711,.433,.075,carbon,rust);
   box(x,-.374,2.667,.504,.07,.052,red,3);
   glow(V(x,-.34,2.755),1.116,hot,.559)
 }
 const beacon=shader(`void main(){
    float a=sec*2.26+.39*worldP.x;
    float f=pow(sat(dot(normalize(norm),vec3(cos(a),0.,sin(a)))),4.);
    gl_FragColor=vec4((vec3(.72,.035,.007)+f*vec3(.8,.45,.104))*scenicLight,1.);
 }`);
 for(let s of halves){
   const x=4.752*s;
   box(x,.184,-3.634,3.11,.355,2.961,ironwork,rust);
   for(let u of [-1,0,1]){
     let v=x+u*.92;
     box(v,.163,-2.123,.799,.226,.118,carbon,1);
     for(let j=0;j<4;j++)box(v+(j-1.5)*.173,.16,-2.054,.138,.089,.021,hot,3)
   }
   for(let j=0;j<2;j++){
     const xx=x+s*(.83*j-.458);
     if(s>0){amp(xx,.36,-3.487,-.14,carbon);amp(xx,1.134,-3.487,-.14,carbon)}
   }
   for(let j=0;j<3;j++){
     let u=(3.257+j*.981)*s,y=j===2?3.27:2.937,z=-4.893;
     if(j===0)continue;
     tube(V(u,.361,z),V(u,y,z),.028,ironwork,1);
     for(let i=0;i<3;i++)for(let l=0;l<2;l++){
       const p=V(u+(l-.5)*.297,y+i*.289,z);
       tube(p.clone().add(V(0,0,-.11)),p.clone().add(V(0,0,.116)),.146,carbon,1,28);
       ball(p.clone().add(V(0,0,.111)),.091,i===1?amber:hot,3);
       glow(p.clone().add(V(0,0,.17)),1.391,hot,.628)
     }
   }
   spot(V(s*4.188,8.494,-7.391),V(s*1.54,.0,-2.188),0xff4c19,2.02,.931,.75,s,.318);
   spot(V(s*6.09,8.494,-1.96),V(s*4.38,.3,-3.731),0xffae61,2.312,.817,.47,s+2,.195);
   spot(V(s*1.739,8.494,-1.96),V(s*.66,0,-.13),0xffedc7,2.541,.694,.421,s+.376,.147);
   for(let z of [-2.937,.391]){
     const x=s*6.62;
     box(x,1.38,z,.189,2.766,.19,ironwork,rust);
     drum(x,2.726,z,.162,.108,carbon,1);
     drum(x,2.903,z,.111,.258,red,beacon);
     drum(x,3.039,z,.118,.042,carbon,1);
     glow(V(x,2.91,z+.146),2.13,red,.59)
   }
 }
 drums(-4.648,.36,-3.624,.212,0x811c17);
 cable([V(4.401,1.187,-3.41),V(4.25,.4,-3.034),V(4.813,.389,-2.253),V(4.67,.026,-1.89),V(3.436,.014,-1.872),V(2.78,.022,-.734),V(3.17,.014,-.327),V(3.98,.024,-.595),V(4.719,.04,-1.343)],.018);

 box(4.719,.026,-1.343,.279,.07,.231,carbon,rust);
 for(let s of halves){
   for(let i=0;i<3;i++){
     const x=s*(2.69+i*.28);
     cable([V(x,8.64,-1.94),V(s*1.68,7.46-i*.158,-2.391),V(0,7.777,-3.508-i*.09),V(0,8.783,-3.51)],.022,carbon)
   }
   for(let x of [s*7.62,s*9.97])tube(V(x,3.441,-6.7),V(x,3.441,3.628),.111,oxide,rust);
 }
 box(0,8.816,-3.51,.317,.147,.398,ironwork,rust);
 tube(V(0,8.806,-3.51),V(0,13.28,-3.51),.048,carbon,1);
 // Steam plumes, pulsed beacon glass and incandescent cinders.
 const plume=shader(`void main(){
   float v=st.y;
   vec2 uv=vec2((st.x-.5)*3.,v*2.-.193*sec);
   float n=fbm(uv+worldP.xx*.36+fbm(uv*2.56+.27*sec));
   float w=pow(max(0.,1.-v),1.14)*smoothstep(.0,.11,v);
   float p=sin(sec*.66+worldP.x*.51)*.36+.64;
   float d=(st.x-.5+.091*sin(4.*v+sec*.39))/(.063+.211*v);
   gl_FragColor=vec4(ink,exp(-d*d)*w*p*smoothstep(.24,.79,n)*.63*scenicLight);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true});
 for(let s of halves){
   const x=5.977*s;
   drum(x,.879,-1.681,.102,1.752,oxide,rust);
   for(let h of [.248,1.472,1.704])drum(x,h,-1.681,.164,.067,silver,rust);
   place(new T.PlaneGeometry(3.33,4.28),V(x,3.86,-1.68),V(1,1,1),Q(),0xd9ad98,plume)
 }
 const embers=wind(shader(`void main(){
    gl_FragColor=vec4(ink,.94*smoothstep(1.84,3.66,worldP.y)*sin(st.x*3.14159)*scenicLight);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true}),
 'float time=mod(sec+m[3].y+7.21*step(0.,m[3].x),12.6);worldP.y+=5.07-m[3].y-3.67*time*time;worldP.x+=time*.59*sin(m[3].y*44.);if(time>1.)worldP.y-=14.;');
 for(let s of halves)for(let i=0;i<42;i++)place(geom('spark',()=>new T.PlaneGeometry()),V(7.28*s,-.59*rand(),-4.29-rand()*.158),V(.018,.031+rand()*.137,1),Q(),i%2?hot:amber,embers);
 const rays=shader(`void main(){
   vec2 p=worldP.xy;
   float beam=sin((p.x+.698*p.y)*3.76+sec*.161);
   float d=sin(st.y*3.14159)*sin(st.x*3.14159);
   gl_FragColor=vec4(ink,.167*d*(.48+.52*beam*beam)*(.44+.56*fbm(p*.46+sec*.056))*scenicLight);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true});
 place(new T.PlaneGeometry(12,12),V(-1.529,4.851,-6.304),V(1,1,1),Q(0,0,.461),0xff9c49,rays);
});
