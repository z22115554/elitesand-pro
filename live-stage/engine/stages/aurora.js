'use strict';
LiveStages.add('aurora',kit=>{
 const {T,root,studio,glowGroup,V,Q,Y,Z,halves,rand,PI,tau,cos,sin,sqrt,abs,pow,rgb,U,hooks,mat,mood,shader,place,geom,box,tube,drum,ball,ring,pipe,shell,cable,glow,spot,floorSpot,gantry,arraySpeaker,reflectedPatch,ink,iron,black,grille}=kit;
 mood(0x606694,0xbcd8ff,0x15162d,V(-4,11,4));
 const blue=0x529eff,arctic=0x6df9ff,lavender=0xab76ff,pink=0xff6eda,pale=0xc7eaff,frame=0x343451;
 // One panoramic animation runs across individually framed, raked LED cabinets.
 const film=shader(`
 float dust(vec2 p,float sz){
   vec2 cell=floor(p),f=fract(p);
   float k=hash(cell);
   vec2 d=f-vec2(.15+.7*hash(cell+vec2(0.,7.)),.15+.7*hash(cell+71.));
   return step(.835,k)*exp(-dot(d,d)*sz)*(.65+.33*sin(k*63.+sec*.74));
 }
 void main(){
   vec2 p=worldP.xy;
   float x=p.x,t=sec*.18;
   float v=p.y-2.35-.051*x*x+.67*sin(x*.67+t)+.55*sin(x*.93-t*.72);
   float h=fbm(vec2(x*.18+.31*t,v*.4));
   float heights=1.54+.83*cos(x*.76-.61*t)+.69*h;
   float ribbon=v-.63*h;
   float energy=exp(-abs(ribbon)*1.24);
   float filament=noise(vec2(x*4.6+v*.8+t,h*1.33))*.54+.46*noise(vec2(x*14.+v*2.7,h+t*.07));
   float north=exp(-max(0.,ribbon)*1.16/heights)*smoothstep(-.73,.035,ribbon);
   vec3 col=mix(vec3(.016,.022,.11),vec3(.092,.038,.207),h);
   vec3 colour=mix(vec3(.38,.15,.96),vec3(.014,.91,1.),.5+.5*sin(.683*x+t+.84*h));
   col+=colour*(energy*.53+north*(.18+filament*.84));
   col+=vec3(.4,.82,1.)*.44*pow(energy,5.);
   float wind=sin(x*.39+t+v*.43)*.96;
   col+=vec3(.18,.11,.47)*exp(-abs(v-1.93-wind)*.82)*h;
   for(int i=0;i<4;i++){
     float j=float(i);
     float w=v+.62-1.27*sin(.314*x-.61*t+j*.37)-.27*j;
     col+=mix(vec3(.7,.24,.92),vec3(.09,.75,1.),h)*exp(-abs(w)*27.)*.44;
   }
   col+=vec3(.73,.83,1.)*(dust(p*3.84,304.)+dust(p*1.63,257.)*.79);
   vec2 g=abs(fract(p*56.)-.5);
   float grid=1.-.22*smoothstep(.34,.49,max(g.x,g.y))*(1.-smoothstep(.3,1.,fwidth(p.x)*56.));
   float falloff=.43+.54*smoothstep(.92,4.61,abs(x));
   float exposure=scenicLight<1.?scenicLight:sqrt(max(.0,showLight));
   float bank=abs(x)<6.2?hall.y:hall.z;
   col*=bank*grid*falloff*exposure*(.86+level*.13)*smoothstep(.28,2.07,p.y);
   gl_FragColor=vec4(col,1.);
 }`);
 film.userData.skipBake=true;
 box(0,-.143,-3,65,.273,48,0x35374c,4);
 box(0,8,-19,62,24,1,0x080821);
 for(let s of halves)box(s*22,7,0,.35,21,42,0x111027);
 box(0,14,-5,60,.58,48,black);
 // Concave inner screen. Its faceted edges meet the four rising fins on each side.
 kit.foot(0,0,-4.327,15,1.56,.79);
 const archX=(u)=>12.3*(u-.5),curve=x=>-10.32+.053*x*x;
 const back=(u,v)=>{
   let x=archX(u);return V(x,1.48+(4.97+.031*x*x)*v,curve(x))
 };
 shell(back,90,8,0xffffff,film);
 for(let h of [0,1]){
   pipe(u=>back(u,h).add(V(0,.082*(2*h-1),-.035)),84,.081,iron,1);
   pipe(u=>back(u,h).add(V(0,.085*(2*h-1),.066)),84,.016,h?arctic:blue,3)
 }
 for(let j=0;j<=12;j++)pipe(v=>back(j/12,v).add(V(0,0,.028)),1,.009,black,0);
 for(let j=0;j<4;j++)pipe(u=>back(u,(j+1)/5).add(V(0,0,.014)),74,.005,ink,0);
 for(let s of halves){
   for(let j=0;j<4;j++){
     const ax=6.43+j*1.29,z=-8.25+j*1.137;
     const blade=(u,v)=>V(s*(ax+1.02*u+.75*v),.76+.24*j+v*(6.7+.66*u-.22*j),z+.83*u);
     shell(blade,4,9,0xffffff,film);
     for(let k of [0,1]){
        pipe(v=>blade(k,v),2,.067,frame);
        pipe(v=>blade(k,v).add(V(0,0,.067)),2,.023,k?arctic:lavender,3);
        pipe(u=>blade(u,k),2,.06,iron);
        const p=blade(k,1);tube(p,V(p.x,11,p.z),.018,iron,1)
     }
     const pt=blade(.5,0);gantry(V(pt.x,0,pt.z-.25),V(pt.x,7,pt.z-.25),.36,frame)
   }
   for(let j=0;j<3;j++){
     const foot=V(s*(6.78+1.33*j),.72,-7.02+j*1.16);
     for(let i=0;i<13;i++){
       let p=foot.clone().add(V(s*i*.055,i*.48,0));
       tube(p,p.clone().add(V(0,0,.124)),.1,ink,1,12);
       ball(p.clone().add(V(0,0,.124)),.069,i%4?blue:pale,3);
       if(i%3===0)glow(p.clone().add(V(0,0,.21)),1.08,i%4?blue:pale,.61)
     }
   }
 }
 // Stepped stage and LED nosing. The forward chevron of the thrust remains open.
 for(let j=0;j<7;j++){
   const h=(j+1)*.193,z=-4.52-.429*j,w=8.3+j*.85;
   box(0,h*.5,z,w,h,.443,0x30344d,4);
   box(0,h-.053,z+.224,w,.081,.068,0x131527,1);
   box(0,h-.048,z+.262,w,.028,.013,j%2?0x397bdf:0x6753de,3);
   for(let s of halves)box(s*(w/2-.315),h-.048,z+.268,.608,.033,.019,arctic,3)
 }
 box(0,.672,-9.08,14.6,1.351,3.55,ink,4);
 for(let s of halves){
   // A solid side return with a recessed, continuous light reveal.
   const wing=(u,y,z=0)=>V(s*(4.21+u*7.47),y,-4.51+u*2.106+u*u*1.14+z);
   const extent=u=>.207+1.17*u;
   shell((u,v)=>wing(u,v*extent(u)),48,3,0x222439,0);
   shell((u,v)=>wing(u,extent(u),-6.01*v),48,4,0x212639,4);
   for(let h of [0,.918,1.])pipe(u=>wing(u,h*extent(u),.017),44,.029,h===.918?0x696feb:iron,h===.918?3:1);
   for(let m=0;m<12;m++){
     const u=m/12;
     tube(wing(u,0),wing(u,extent(u)),.017,frame,1);
   }
   for(let i=0;i<5;i++){
      const x=3.42+i*.103;
      box(s*x,.004,1.91,.045,.014,.48,black);
   }
   for(let j=0;j<3;j++){
     let x=2.45+j*.155,f=ax=>V(s*(x+ax),.008,-1-.11*j+ax*.56);
     tube(V(s*x,.008,6.4),f(0),.017,j===1?arctic:0x5163b1,3);
     tube(f(0),f(5.8),.018,j===1?arctic:0x716be0,3);
     tube(f(5.8),f(5.8).add(V(s*3,0,-5.6)),.017,j===1?arctic:0x5163bc,3)
   }
   reflectedPatch(s*2.65,1.42,1.19,12,0x5486ff,.24);
   reflectedPatch(s*4.69,-.22,3.36,5,0x771dd7,.28);
   reflectedPatch(s*1.13,-3.28,4.35,2.9,0x5731ed,.27);
   for(let i=0;i<9;i++){
     const x=s*(1.13+.58*i),p=V(x,1.57,-7.91);
     box(x,1.445,p.z,.331,.18,.283,black);
     tube(p,p.clone().add(V(0,.08,.09)),.12,iron,1,16);
     ball(p.clone().add(V(0,.072,.103)),.079,i%3?blue:pale,3);
     glow(p.clone().add(V(0,.12,.14)),i%3?1.14:1.81,i%3?arctic:pale,.84)
   }
 }
 // Roof and suspension, in two planes. The top rig carries the luminaires and arrays.
 for(let j=0;j<3;j++){
   let z=-7.64+j*3.71,h=8.05+j*.53;
   gantry(V(-14,h,z),V(14,h,z),.57,iron);
   for(let i=-5;i<=5;i++){
     const x=i*2.55;
     for(const height of [h-.285,h+.285])tube(V(x,height,z-.285),V(x,height,z+.285),.034,iron,1);
     tube(V(x,h+.285,z),V(x,13.8,z),.032,iron);
     box(x,h-.35,z,.56,.148,.41,iron,1)
   }
 }
 for(let s of halves){
   gantry(V(11*s,0,-1.12),V(11*s,11.2,-1.12),.72,iron);
   gantry(V(10*s,0,-8.74),V(10*s,11.2,-8.74),.72,iron);
   arraySpeaker(s*9.16,7.58,-4.02,9,-s*.374);
   gantry(V(s*10.1,7.98,-4.03),V(s*7.74,7.98,-4.02),.36);
   tube(V(s*9,7.99,-4.02),V(s*9,8.7,-4.02),.04,iron);
   for(let k=0;k<2;k++){
     const step=(u)=>V(s*(.28+8.12*u),6.95+u*1.47+k*.754,-7.86+u*1.26+k*.56);
     gantry(step(0),step(1),.323,frame);
     for(let i=0;i<=21;i++){
       let p=step(i/21);p.z+=.21;
       box(p.x,p.y,p.z,.252,.081,.14,iron,1,Q(0,0,s*.16));
       ball(p.clone().add(V(0,0,.085)),.045,k?pink:arctic,3);
       if(i%3===0)glow(p.clone().add(V(0,0,.124)),.75,k?lavender:arctic,.82)
     }
   }
   for(let j=0;j<3;j++){
     // Match the lower chord of the raked first electric, clear of its fixed LED strip.
     const x=s*(1.29+2.017*j),u=(abs(x)-.28)/8.12;
     const z=-7.86+1.26*u,h=6.95+1.47*u-.164;
     const aim=[V(-s*2.86,0,.25),V(s*.92,0,-.61),V(s*4.11,0,-1.48)][j];
     spot(V(x,h,z),aim,[0x58d9ff,0xc8edff,0xa274ff][j],[1.8,1.28,2.13][j],1.07,.91+j*.39,j*1.42+s*.39,.47,1.18)
   }
 }
 for(let s of halves){
   for(let k=0;k<5;k++){
     const x=s*(4.3+k*.79),z=-3.85+.424*k;
     const y=.19+k*.126;
     floorSpot(V(x,y,z),k%2?lavender:arctic,k*.92+s*.45,s,k)
   }
   for(let i=0;i<6;i++){
     const x=s*(2.55+i*1.28),outer=i>=4;
     // A short braced outrigger keeps the last two fixtures clear of the PA flybar.
     const z=outer?-3.21:-3.93,h=!outer&&i%2===0?8.155:8.295;
     if(outer){
       tube(V(x,h,-4.215),V(x,h,z),.039,iron,1);
       tube(V(x,8.865,-3.645),V(x,h,z),.028,iron,1)
     }
     spot(V(x,h,z),V(s*(i*1.7-1),.1,1.7),i%2?arctic:lavender,1.21,.63,1.41,i+s*.22,.215)
   }
 }
 // A kinetic ceiling: winch-hung orbs draw one continuous wave over the stage.
 // Height is evaluated in the vertex shader, so a seek lands on the same shape.
 const f=stageFinery(kit);
 const wave=`
   vec3 seat=m[3].xyz;
   float lift=.46*sin(seat.x*.62+sec*.72)+.27*sin(seat.z*1.35-sec*.55+seat.x*.21)+.11*level*sin(seat.x*1.9-sec*2.1);`;
 const orb=f.own(shader(`void main(){
   vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
   float face=sat(dot(n,v)),u=.5+.5*sin(worldP.x*.55+worldP.z*.9-sec*.6);
   vec3 tone=mix(vec3(.10,.72,1.),vec3(.62,.30,1.),u);
   float pulse=.74+.40*sin(worldP.x*.62+sec*.72)+.40*level;
   vec3 c=tone*(.16+.95*pow(face,1.6))*max(.12,pulse)+vec3(.75,.9,1.)*pow(face,7.)*max(.1,pulse)*.8+tone*.35*pow(1.-face,3.);
   gl_FragColor=vec4(c*mix(1.,scenicLight,.55)*sqrt(max(0.,showLight)),1.);
 }`),wave+'worldP.y+=lift;');
 const wire=f.own(shader('void main(){gl_FragColor=vec4(vec3(.12,.15,.24)*showLight,1.);}'),
   wave+'if(v.y<0.)worldP.y+=lift+.08;');
 for(const m of [orb,wire])m.vertexShader='uniform float level;\n'+m.vertexShader;
 // Leave the two cable lanes of the side screens open.
 for(const z of [-6.05,-5.4,-4.85,-2.55,-1.9])for(let i=-9;i<=9;i++){
   const x=i*.62+((z*20|0)%2?.31:0);
   if(abs(x)>(z<-6?1.9:z<-5.2?4.8:9))continue; // raked first electric
   const y=5.36+.05*abs(x)+(z>-3?.46:0);
   place(geom('orb',()=>new T.SphereGeometry(1,16,12)),V(x,y,z),V(.118,.118,.118),Q(),0xffffff,orb);
   place(geom('orb-wire',()=>new T.BoxGeometry(1,1,1)),V(x,(y+8.35)/2,z),V(.007,8.35-y,.007),Q(),0xffffff,wire)
 }
 // An etched star map in the deck, brightest away from the singer's feet.
 const chart=shader(`void main(){
   vec2 p=worldP.xz-vec2(0.,-.35);
   float r=length(p),a=atan(p.y,p.x),px=max(.0015,length(fwidth(p))*.7);
   float line=0.;
   for(int i=0;i<4;i++){
     float R=1.62+float(i)*.56+(i==3?.10:0.);
     line+=(1.-smoothstep(.007+px*.4,.012+px*1.6,abs(r-R)))*(i==1?1.:.62);
   }
   float turn=a+sec*.045,back=a-sec*.03;
   float ticks=(1.-smoothstep(.10,.16,abs(fract(turn*11.459)-.5)))*smoothstep(1.70,1.74,r)*(1.-smoothstep(1.88,1.92,r));
   float dash=step(.42,fract(back*5.7296))*(1.-smoothstep(.014,.024+px,abs(r-2.94)));
   float spoke=abs(fract(turn*1.90986+.5)-.5)/1.90986*r;
   float star=(1.-smoothstep(.006+px*.4,.012+px*1.7,spoke))*smoothstep(1.62,2.1,r)*(1.-smoothstep(3.0,3.42,r));
   float travel=.45+.55*pow(.5+.5*sin(a*2.-sec*.9),3.);
   float veil=exp(-sq((r-2.45)*.95))*.065;
   vec3 tone=mix(vec3(.12,.80,1.),vec3(.60,.34,1.),.5+.5*sin(a+sec*.11));
   float glowLine=(line*.80+ticks*.50+dash*.72+star*.46)*travel+veil;
   gl_FragColor=vec4(tone*glowLine*(.50+.62*level)*mix(1.,scenicLight,.5)*showLight*hall.x*smoothstep(3.75,3.3,r),1.);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true});
 place(new T.PlaneGeometry(7.6,7.6),V(0,.0065,-.35),V(1,1,1),Q(-PI/2),0xffffff,chart);
});
