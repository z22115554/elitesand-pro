'use strict';
LiveStages.add('abyss',k=>{
 const {T,V,Q,PI,tau,sin,cos,pow,abs,rand,halves,shader,mood,place,geom,box,tube,drum,ball,ring,shell,foot,glow,reflectedPatch,glowGroup,hooks}=k;
 const {profile,arc,sphere,wind}=atelierKit(k);
 const graphite=0x182339,titanium=0x788594,aqua=0x87efff,blue=0x377e9c;
 mood(0x6c9aca,0x9bdce5,0x084568,V(-2,11,-5));
 const water=shader(`
 void main(){
   vec3 ray=normalize(worldP-cameraPosition);
   float x=atan(ray.x,-ray.z),y=ray.y;
   float t=.077*sec,u=(x+.153)/(1.15-.94*y);
   float a=fbm(vec2(u*5.44+.25*t,3.34+t*.37));
   float b=noise(vec2(u*40.+t,.14*t));
   float beam=pow(sat(.74*a+.29*b),3.);
   vec3 c=mix(vec3(.008,.061,.163),vec3(.008,.367,.53),smoothstep(-.167,.258,y));
   float opening=exp(-sq((x+.149)*1.86)-sq((y-.361)*4.36));
   c+=vec3(.058,.374,.311)*opening;
   float caustic=fbm(vec2(x*21.+t,88.*y+t));
   c+=vec3(.356,.482,.49)*smoothstep(.246,.427,y)*caustic;
   c+=vec3(.42,.678,.644)*beam*smoothstep(-.232,.35,y);
   c+=vec3(.42,.58,.53)*pow(opening,4.)*(.36+.74*caustic);
   float near=fbm(vec2(x*4.,7.2))*.183-.174+.219*smoothstep(.28,.93,abs(x));
   float far=fbm(vec2(x*3.4,4.36))*.22-.128;
   c=mix(c,vec3(.012,.145,.259)+beam*.16,1.-smoothstep(far-.001,far+.001,y));
   c=mix(c,vec3(.011,.061,.145)+beam*.072,1.-smoothstep(near-.002,near+.002,y));
   gl_FragColor=vec4(c,1.);
 }`);
 sphere(water);
 const gains=k.root.userData.lampGains=[1,1,1];
 k.root.userData.lightLabels=['左舷燈','右舷燈','水面天光'];
 const power=[{value:1},{value:1},{value:1}];
 hooks.push((t,lvl)=>{
   power.forEach((p,i)=>p.value=gains[i]*k.U.showLight.value*(.91+.08*cos(.31*t+2*i)+lvl*.09));
   for(let i=0;i<3;i++){
     const a=i===2?0:i?1:-1;
     k.U.src.value[i].set(a*4.4,a?.4:10,-4.4,power[i].value*(a?.84:.43));
     k.U.dest.value[i].set(a*3.7,0,a?-3.4:.5,a?1.8:4.6);
     k.U.lightCol.value[i].set(.28,.81,1)
   }
 });
 const ground=shader(`
 void main(){
   vec2 p=worldP.xz;
   float t=.187*sec;
   float r=length(p*vec2(.91,1.2));
   vec2 q=.973*p+.46*vec2(sin(p.y*1.83+t),cos(p.x*1.38-t));
   float light=sin(q.x*3.1+t)+cos(q.y*2.89+t*1.35)+.55*sin(p.x*5.31-p.y*.7-t);
   float caustic=exp(-sq(light*3.1))*(1.-smoothstep(.148,.76,fwidth(light)));
   float shade=.19+.69*exp(-sq(r*.26));
   vec3 c=mix(vec3(.042,.078,.129),vec3(.154,.337,.461),shade);
   c*=.54+.46*src[2].w/.43;
   for(int i=0;i<2;i++){
     float s=i==0?-1.:1.;
     for(int n=0;n<6;n++){
       float angle=.429+.195*float(n);
       vec2 q=p-vec2(s*6.94*sin(angle),-4.921*cos(angle));
       c+=vec3(.06,.36,.49)*src[i].w*exp(-dot(q,q)*2.65);
     }
   }
   c+=src[2].w/.43*vec3(.16,.399,.496)*caustic*(.076+.27*noise(p*.746+t));
   c+=.034*(noise(p*39.)-.51)+.062*noise(p*2.6);
   float a=atan(p.x,p.y);
   float seam=abs(fract(a*2.54648+.5)-.5)*r;
   c*=1.-.25*(1.-smoothstep(.004,.079,seam))*smoothstep(1.31,1.38,r);
   c*=1.-.31*(1.-smoothstep(.008,.044,abs(r-1.31)));
   c=esDeck(c,worldP,.29,.73);
   c*=1.-singer*(.76*exp(-dot(p*vec2(9.,37.),p))+.18*exp(-dot(p*vec2(2.8,3.),p)));
   gl_FragColor=vec4(c,1.);
 }`);
 const plate=(y,r,h,col,f)=>{
   place(geom('podium',()=>new T.CylinderGeometry(1,1,1,152)),V(0,y,0),V(r,h,r*.71),Q(),col,f)
 };
 plate(-.456,7.76,.84,graphite,1);
 plate(-.072,7.55,.143,titanium,ground);
 for(let [r,h,c,f] of [[7.536,-.044,titanium,1],[7.731,-.202,aqua,3],[7.781,-.389,blue,1],[7.751,-.524,titanium,1],[7.241,.014,titanium,1],[7.142,.014,aqua,3]]){
   arc('rim'+r,V(0,h,0),u=>V(r*sin(u*tau),0,r*.71*cos(u*tau)),f===3?.017:.023,c,f,Q(),164)
 }
 // Fractured colonnades sit on two ledges outside the whale's turning circle.
 const basalt=shader(`
 void main(){
   vec3 n=normalize(norm);
   float a=noise(worldP.xy*1.854+worldP.zz*.731);
   float l=sat(dot(n,normalize(vec3(-.32,1.,.12))));
   float moss=smoothstep(.51,.79,l*.46+a*.54);
   vec3 c=ink*vec3(.31,.65,.94)*(.178+.24*l+.26*a+.22*noise(worldP.xy*19.));
   c+=vec3(.022,.101,.084)*moss;
   c*=.84+.19*noise(worldP.xz*6.+worldP.y)+.143*noise(worldP.xy*29.);
   c=mix(c,vec3(.013,.246,.351),smoothstep(18.,61.,length(cameraPosition-worldP))*.861);
   gl_FragColor=vec4(c,1.);
 }`);
 const cliff=geom('lava',()=>{
   const g=new T.IcosahedronGeometry(1,3),p=g.attributes.position;
   for(let j=0;j<p.count;j++){
     const a=V().fromBufferAttribute(p,j);
     a.multiplyScalar(1+.14*sin(8*a.y+3*a.z)*cos(a.x*4));
     p.setXYZ(j,a.x,a.y,a.z)
   }
   g.computeVertexNormals();
   const normals=g.attributes.normal;
   for(let j=0;j<p.count;j++){
     const n=V().fromBufferAttribute(normals,j).lerp(V().fromBufferAttribute(p,j).normalize(),.748).normalize();
     normals.setXYZ(j,n.x,n.y,n.z)
   }
   return g
 });
 const kelp=wind(shader(`void main(){
   vec3 c=ink*(.15+.74*st.y)*(.684+.316*sin(12.*st.x));
   gl_FragColor=vec4(c,1.);
 }`),'float a=sec*.69-worldP.z*.58+worldP.x*.35;worldP.x+=st.y*(.23*sin(a-st.y*4.)+.13*cos(a*1.5));worldP.z+=.12*st.y*cos(a);');
 const blade=geom('kelp',()=>{
   const b=new T.PlaneGeometry(1,1,2,14),p=b.attributes.position;
   for(let i=0;i<p.count;i++){
      let v=p.getY(i)+.5;
      p.setXYZ(i,p.getX(i)*pow(1.-v,.65)+.233*sin(v*8.),v,.43*sin(p.getX(i)*3.+5.3*v)*v)
   }
   b.computeVertexNormals();return b
 });
 for(let s of halves){
   for(let i=0;i<47;i++){
     let x=s*(8.37+rand()*12.2),z=-5.1-rand()*17.6,y=-2.84+rand()*1.31;
     place(cliff,V(x,y,z),V(1.153+rand()*2.2,1.44+rand()*1.19,1.72+rand()*1.65),Q(0,tau*rand()),0x16394a,basalt);
     for(let j=0;j<6;j++)place(blade,V(x+rand()*1.7-1,y+.97,z+rand()*1.6),V(.16+rand()*.21,1.04+rand()*1.91,.17),Q(.219,rand()*PI,rand()*.52-.26),j%2?0x208584:0x116272,kelp)
   }
   for(let i=0;i<19;i++){
     const x=s*(4.7+rand()*21),z=-35.4-rand()*12;
     place(cliff,V(x,-4.11,z),V(4.1,3.6+rand()*2.761,4.74),Q(0,i),0x194459,basalt)
   }
   for(let j=0;j<5;j++){
     let x=s*(7.72+3.781*j),z=-37.87+1.152*j,h=(s===1?4.331:3.01)+1.47*cos(j*1.68+2*s);
     const intact=j===2||(j===3&&s===1);
     if(intact)h=5.36;
     let angle=j===1?.164*s:.018*s;
     const at=y=>V(x-.5*angle*y,y,z);
     tube(at(-2),at(h),.683,0x658897,basalt,24,.723);
     for(let i=0;i<12;i++){
       const delta=V(.49*sin(i*PI/6),0,.49*cos(i*PI/6));
       tube(at(-.25).addScaledVector(delta,1.214),at(h-.032).add(delta),.094,0x648290,basalt,8)
     }
     if(intact){
       drum(at(h).x,h,z,.739,.336,0x7c91a1,basalt);
       box(at(h).x,h+.282,z,1.623,.264,1.6,0x7d91a1,basalt)
     }
   }
   const length=s>0?5.41:2.41,cx=s>0?17.12:-15.41;
   box(cx,5.93,-34.95,length,.54,1.626,0x7395a6,basalt,-s*.296);
   box(cx,6.29,-35.13,length+.24,.18,1.82,0x7c95a6,basalt,-s*.296);
   for(let i=0;i<(s>0?10:4);i++){
      const dx=(i+.5)*.528-length*.5;
      box(cx+dx,5.93,-34.14+dx*s*.296,.31,.39,.187,0x527697,basalt,-s*.296)
   }
   for(let i=0;i<20;i++){
     let p=V(s*(8.54+1.26*sin(i*21.71)),-2.076+.366*cos(i*.73),-7.21-.746*i);
     place(cliff,p,V(1.32,2.52,1.39),Q(.5,i,0),0x253f4a,basalt)
   }
 }
 // One unbroken viewing pane. Reflections stay faint over the central opening.
 const pane=shader(`void main(){
   float f=pow(sat(1.-abs(dot(normalize(norm),normalize(cameraPosition-worldP)))),3.);
   float u=st.x;
   float a=exp(-sq((abs(u-.5)-.321)*58.))+.6*exp(-sq((abs(u-.5)-.336)*151.));
   gl_FragColor=vec4(vec3(.48,.863,.94),.013+.21*f+.069*a);
 }`,{},{transparent:true,depthWrite:false,forceSinglePass:true,blending:T.AdditiveBlending});
 const curve=(u,y,r=1)=>V(9.64*r*sin((u-.5)*PI),y,-6.078*r*cos((u-.5)*PI));
 shell((u,v)=>curve(u,v*12.-.64),96,2,aqua,pane);
 for(const [y,r,c] of [[-.469,.147,titanium],[-.341,.035,aqua],[10.13,.113,blue],[10.016,.027,aqua]]){
   arc('frame'+y,V(),u=>curve(u,y),r,c,c===aqua?3:1,Q(),98)
 }
 for(let s of halves){
   for(let i=0;i<3;i++){
     const p=curve(.5+s*(.318+i*.081),0);
     arc('support'+[s,i],p,u=>V(s*(.429*sin(u*PI)-.63*pow(u,6)),10.25*u-.44,.068),.124,graphite);
     arc('guide'+[s,i],p,u=>V(s*(.429*sin(u*PI)-.63*pow(u,6)),10.25*u-.44,.188),.022,aqua,3);
   }
   const gain=power[s>0?1:0], cap=shader('uniform float strength;void main(){gl_FragColor=vec4(ink*strength,1.);}',{strength:gain});
   for(let j=0;j<6;j++){
     const a=.429+.195*j,x=s*6.94*sin(a),z=-4.921*cos(a);
     profile('bollard',V(x,0,z),[[.176,.003],[.18,.064],[.12,.107],[.095,.213],[.134,.29],[.131,.326],[.004,.33]],titanium,1);
     drum(x,.335,z,.112,.042,aqua,cap);
     k.fixtureGlow(V(x,.39,z),1.36,aqua,gain);foot(x,0,z,.722,.777,.75)
   }
 }
 // Bioluminescent medusae. A contraction narrows the bell; the oral arms lag behind.
 const bell=wind(shader(`void main(){
   float f=pow(sat(1.-abs(dot(normalize(norm),normalize(cameraPosition-worldP)))),1.47);
   float channels=pow(.5+.5*cos(st.x*50.265),7.);
   float edge=1.-smoothstep(.019,.091,st.y);
   float heart=exp(-sq((st.y-.64)*5.6));
   gl_FragColor=vec4(ink,.083+.383*f+.151*channels+.37*edge+.137*heart);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true}),
 'float squeeze=pow(.5+.5*sin(sec*2.384+m[3].x),3.);worldP.xz=m[3].xz+(worldP.xz-m[3].xz)*(1.-.27*squeeze*(1.-st.y));worldP.y+=.148*sin(.65*sec+m[3].z)+.079*squeeze;');
 const veil=wind(shader(`void main(){gl_FragColor=vec4(ink,.38*pow(sat(st.y),.64));}`,
 {},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true}),
 'float lag=1.-st.y;worldP.y+=.148*sin(.65*sec+m[3].z)+.079*pow(.5+.5*sin(sec*2.384+m[3].x-2.*lag),3.);worldP.x+=.14*lag*sin(sec*1.21+lag*7.+m[3].x);');
 const dome=new T.SphereGeometry(1,42,27,0,tau,0,1.81);
 for(const [x,y,z,r] of [[-6.72,3.08,-7.2,.361],[-5.94,2.29,-7.18,.182],[-6.38,3.93,-8.456,.142],[6.532,2.17,-8.52,.343],[5.614,2.71,-7.5,.163],[5.013,1.594,-8.23,.138]]){
   place(dome,V(x,y,z),V(r,r*.799,r),Q(),0x9fcaff,bell);
   for(let j=0;j<13;j++){
     let u=j*tau/13,h=r*(1.51+1.31*rand());
     place(geom('strand',()=>new T.PlaneGeometry(1,1,1,16)),V(x+.62*r*sin(u),y-h*.5,z+.62*r*cos(u)),V(r*(j%3?.027:.093),h,1),Q(),0x94dfff,veil)
   }
 }
 const dust=wind(shader(`void main(){float f=length(st-.5);gl_FragColor=vec4(ink,.61*exp(-sq(f*4.2)));}`,
 {},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true}),
 'float a=sec*.211+m[3].x;worldP.x+=.44*sin(a+worldP.y);worldP.y+=.33*cos(.56*a+worldP.z);');
 for(let j=0;j<1684;j++){
   const d=.015+.093*rand()**3;
   place(geom('marineSnow',()=>new T.PlaneGeometry()),V(35*rand()-17.5,rand()*14-3,-6.54-rand()*22),V(d,d,1),Q(),0xacf2ff,dust)
 }
 oceanLife(k);
});
