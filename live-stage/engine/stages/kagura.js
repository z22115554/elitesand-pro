'use strict';
LiveStages.add('kagura',k=>{
 const {T,V,Q,PI,tau,halves,cos,sin,abs,pow,rand,shader,mood,geom,place,drum,tube,box,ring,shell,ball,glow,cable,foot,reflectedPatch,U,hooks}=k;
 const {arc,profile,sphere,wind}=atelierKit(k);
 const red=0xbd3421,cinnabar=0xe25128,cedar=0x6c271e,gold=0xe5ac59,ink=0x211c2b,slate=0x404262,flame=0xffad54,stone=0x878398;
 mood(0x807fa5,0xc6cffa,0x343357,V(6,7,-8));
 // Six independent dimmers drive both the lanterns and their receiving surfaces.
 // Each long gallery shares a circuit with its nearest proscenium paper lantern.
 const gains=k.root.userData.lampGains=Array(6).fill(1);
 k.root.userData.lightLabels=['左前石燈','左後石燈','左提燈','右前石燈','右後石燈','右提燈'];
 function stoneId(x,z){return (x>0?3:0)+(z<0?1:0)}
 function lamp(id,p,r,lumen){
   const tint=V(1,.486,.171);
   const side=Math.sign(p.x);
   U.lightCol.value[id].copy(tint);
   hooks.push((t,lvl)=>{
     const a=(.964+.041*cos(t*1.53+p.x)+.028*sin(3.21*t)+lvl*.065)*gains[id];
     U.dest.value[id].set(p.x-side*.61,0,p.z+.161,r);
     U.src.value[id].set(p.x,p.y,p.z,lumen*a*U.showLight.value)
   })
 }
 const granite=shader(`
 void main(){
   vec3 p=worldP,n=normalize(norm);
   if(!gl_FrontFacing)n=-n;
   vec2 uv=p.xy+p.yz*.43;
   float grain=.72+.23*noise(uv*48.)+.16*noise(uv*161.);
   float patina=smoothstep(.4,.81,fbm(uv*7.))*(1.-smoothstep(.0,.53,p.y));
   float edge=.35+.44*sat(dot(n,direct))+.18*sat(.53+.56*n.y);
   vec3 c=mix(ink,vec3(.27,.34,.22),patina*.53)*grain*edge;
   int slot=(p.x>0.?3:0)+(p.z<0.?1:0);
   vec3 light=src[slot].xyz-p;
   float glow=exp(-dot(light,light)*6.)*(.34+.67*sat(dot(n,normalize(light))));
   c+=lightCol[slot]*src[slot].w*glow*.61;
   gl_FragColor=vec4(c,1.);
 }`);
 const flameGlass=shader(`
 void main(){
   int slot=(worldP.x>0.?3:0)+(worldP.z<0.?1:0);
   vec3 d=worldP-src[slot].xyz;
   float r=dot(d,d);
   float fibre=.973+.06*noise((d.xy+d.zy)*143.);
   vec3 c=mix(vec3(1.,.17,.044),vec3(1.28,.95,.54),exp(-25.*max(.0,r-.031)));
   gl_FragColor=vec4(vec3(.114,.067,.064)+c*fibre*src[slot].w*1.82,1.);
 }`);
 StageMesh.mount(k,'kagura',name=>name[0]==='4'?granite:name[0]==='5'?flameGlass:Number(name[0]));
 const corona=shader(`
 void main(){
   int slot=int(ink.x*255.+.5);
   vec2 d=(st-.5)*2.;
   float a=(.28*exp(-4.5*dot(d,d))+.47*exp(-19.*dot(d,d)))*src[slot].w;
   gl_FragColor=vec4(vec3(1.,.45,.17),a);
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true});
 function halo(slot,p,d){
   place(geom('candleHalo',()=>new T.PlaneGeometry()),p,V(d,d,1),Q(),slot<<16,corona);
 }
 const night=shader(`
 float mountain(float u,float seed){
    return .63*noise(vec2(6.*u,seed))+.22*noise(vec2(u*18.,seed+4.))+.09*noise(vec2(51.*u,seed))+.048*noise(vec2(154.*u,seed));
 }
 void main(){
   vec3 d=normalize(worldP-cameraPosition);
   float x=atan(d.x,-d.z),y=d.y;
   vec3 c=mix(vec3(.59,.494,.691),vec3(.121,.184,.394),smoothstep(-.046,.213,y));
   c=mix(c,vec3(.021,.039,.146),smoothstep(.117,.51,y));
   vec2 uv=vec2(x,y);
   vec2 cell=uv*154.;
   float seed=hash(floor(cell));
   float star=smoothstep(.958,.998,seed)*exp(-dot(fract(cell)-.5,fract(cell)-.5)*43.);
   c+=star*vec3(.47,.68,.92)*(.8+.2*sin(3.*sec+seed*400.));
   vec2 m=(uv-vec2(.099,.103))*vec2(.99,1.01);
   float r=length(m),a=exp(-15.*r);
   c+=vec3(.54,.66,.74)*a+.33*vec3(.6,.8,1.)*exp(-sq((r-.032)*43.));
   c=mix(c,vec3(.99,.96,.876)*(.88+.22*fbm(m*98.)),1.-smoothstep(.0323,.0338,r));
   float vapor=fbm(vec2(x*6.1+sec*.017,49.*y));
   c=mix(c,vec3(.31,.351,.577)+vec3(.67,.55,.5)*a,.59*smoothstep(.464,.681,vapor));
   float far=.193*mountain(x,2.91)-.024;
   float mid=.143*mountain(x,5.3)-.036;
   float near=.103*mountain(x,19.2)-.052;
   c=mix(c,vec3(.237,.242,.452)+.138*a+.112*vapor,1.-smoothstep(far-.002,far+.002,y));
   c=mix(c,vec3(.107,.135,.307)+.079*a+.064*vapor,1.-smoothstep(mid-.002,mid+.002,y));
   c=mix(c,vec3(.043,.069,.176)+.051*vapor,1.-smoothstep(near-.001,near+.002,y));
   c+=vec3(.24,.23,.34)*exp(-sq((y+.014)*20.))*(.243+vapor*.976);
   gl_FragColor=vec4(c,1.);
 }`);
 sphere(night);
 // Reflect the moon and the shrine gate about the water plane, then disturb the
 // reflected ray before intersecting the gate. The hinoki deck never reflects it.
 const lake=shader(`
 void main(){
   vec2 p=worldP.xz;
   vec3 v=normalize(worldP-cameraPosition);
   vec2 t=vec2(sec*.27,sec*.45);
   float ripple=.56*noise(p*vec2(1.51,7.34)+t)+.32*noise(p*vec2(4.62,16.88)-t)+.12*noise(p*vec2(13.,31.)+t);
   vec3 d=reflect(v,normalize(vec3((ripple-.5)*.34,1.,.18*(noise(p*4.+t)-.5))));
   vec2 uv=vec2(atan(d.x,-d.z),d.y);
   vec3 c=mix(vec3(.035,.058,.162),vec3(.244,.278,.467),(1.-smoothstep(.011,.41,-v.y)));
   float moon=exp(-sq((uv.x-.099)*17.)-sq((uv.y-.103)*6.));
   c+=moon*vec3(.5,.57,.68)*mix(smoothstep(.21,.665,ripple),.435,smoothstep(.081,.31,fwidth(p.y)));
   vec2 q=worldP.xy+d.xy*((-14.-p.y)/min(-.03,d.z));
   float x=abs(q.x+2.47),y=q.y;
   float gate=max(1.-smoothstep(.12,.23,abs(x-1.57)),
     (1.-smoothstep(2.27,2.36,x))*(1.-smoothstep(.08,.26,min(abs(y-3.09),abs(y-3.93)))));
   if(p.y>-14. && y<4.28)c=mix(c,vec3(.39,.092,.073),gate*.65);
   for(int i=0;i<5;i++){
     float z=-4.62-float(i)*3.37;
     float side=abs(p.x)+sign(p.x)*d.x*((z-p.y)/min(-.035,d.z));
     if(z<p.y)c+=src[p.x<0.?2:5].w*1.77*vec3(.79,.32,.087)*exp(-sq((side-5.054)*2.04))*smoothstep(.37,.66,ripple);
   }
   c+=vec3(.063,.078,.132)*(ripple-.5);
   gl_FragColor=vec4(c,1.);
 }`);
 lake.userData.skipBake=true;
 place(new T.PlaneGeometry(121,120),V(0,-.724,-8),V(1,1,1),Q(-PI/2),0xffffff,lake);
 // Copper-capped torii with slightly raked pillars, collar blocks and a cypress lintel.
 const gateX=-2.47;
 for(let s of halves){
   tube(V(gateX+s*1.627,-1.5,-14),V(gateX+s*1.46,3.91,-14),.174,cinnabar,2,28,.87);
   drum(gateX+s*1.59,-.478,-14,.205,.835,ink,1);
   drum(gateX+s*1.49,3.631,-14,.239,.129,ink,1);
   for(let h of [.02,3.523,3.687])drum(gateX+s*(1.595-.031*h),h,-14,.198,.044,gold,1);
 }
 box(gateX,3.05,-14,4.26,.169,.223,red,2);
 for(const [h,r,c] of [[3.822,.144,cinnabar],[4.007,.109,ink],[4.086,.034,gold]]){
   arc('kasagi'+h,V(gateX,h,-14),u=>V((u-.5)*5.22,.234*pow(abs(2*u-1),3.1)),r,c,2)
 }
 box(gateX,3.452,-13.85,.398,.718,.084,gold,1);
 box(gateX,3.452,-13.79,.346,.656,.061,ink,2);
 for(let s of halves)box(gateX+s*.057,3.46,-13.75,.064,.239,.019,gold,1,Q(0,0,s*.41));
 for(let j=-2;j<=2;j++){
   let y=2.934-.31*cos(.608*j);
   for(let t=0;t<3;t++)box(gateX+j*.596-.043*(t%2),y-.092*t,-13.731,.082,.166,.012,0xefe4d4,0,Q(.24,0,t%2?-.54:.36))
 }
 // Tiered hipped roofs. Corner rafters kick upward, tiles follow the same surface.
 const tile=shader(`
 void main(){
   vec2 p=worldP.xz;
   vec2 uv=vec2((abs(norm.x)>abs(norm.z)?p.y:p.x)*5.33,worldP.y*7.);
   float a=1.-smoothstep(.22,.91,fwidth(uv.x));
   float seam=.5+.5*cos(uv.x*6.283);
   float row=1.-smoothstep(.0,.16,fract(uv.y));
   float k=.83+.166*seam*a-.119*row*(1.-smoothstep(.15,.67,fwidth(uv.y)));
   vec3 n=normalize(norm);
   gl_FragColor=vec4(ink*k*(.56+.47*abs(n.y))+.05*vec3(.36,.6,1.)*a*seam,1.);
 }`);
 function roof(x,h,z,w,d,H,ornate=false){
   for(let side=0;side<4;side++){
     const b=side*PI/2,l=side%2?d:w,r=side%2?w:d;
     const pt=(u,v)=>V((u*2-1)*l*(1.-v*.866),H*(.14*v+.86*v*v+.212*pow(abs(2*u-1),4)*(1.-v)),r*(1.-v*.867)).applyAxisAngle(k.Y,b).add(V(x,h,z));
     shell(pt,24,10,slate,tile);
     for(let [lift,th,col] of [[.02,.062,ink],[-.093,.048,gold],[-.181,.071,cedar]]){
       if(!ornate&&col===gold)continue;
       arc('eave'+[x,h,z,side,lift],V(0,lift,0),u=>pt(u,0),th,col,2,Q(),24)
     }
     const corner=pt(0,0);ball(corner,.081,gold,1,1.31);
     for(let i=0;i<8;i++)tube(pt(0,i/8),pt(0,(i+1)/8),.061,ink,1);
     if(ornate)for(let j=0;j<=Math.ceil(l*6);j++){
       let u=j/Math.ceil(l*6),end=pt(u,0);
       tube(end.clone().add(V(0,-.217,0)),pt(u,.38).add(V(0,-.381,0)),.048,cinnabar,2,8);
       ball(end,.044,gold,1)
     }
   }
   box(x,h+H,z,w*.286,.098,d*.285,ink,2)
 }
 // A distant three-storey pavilion sits on a rocky island.
 const tx=9.82,tz=-28.72;
 for(let i=0;i<37;i++)ball(V(tx+rand()*9-4,-.93,tz+rand()*4-2),.77+rand()*1.5,0x26263a,0,.57);
 for(let i=0;i<3;i++){
   let h=2.372*i,w=2.806-i*.357;
   box(tx,h+.958,tz,3.14-i*.411,2.36,3.18-i*.411,cedar,2);
   for(let j=-2;j<=2;j++){
     box(tx+j*.198*w,h+1.216,tz+1.61-i*.204,.135*w,.731,.051,0xffbb6c,3);
     glow(V(tx+j*.198*w,h+1.216,tz+1.68-i*.204),1.94,flame,.365)
   }
   roof(tx,h+2.109,tz,w,w,1.164)
 }
 drum(tx,9.02,tz,.054,2.62,gold,1);
 for(let i=0;i<7;i++)drum(tx,8.164+.232*i,tz,.341-.032*i,.092,gold,1);
 // Raised deck, deep joists, pedestal blocks and two open-sided galleries.
 box(0,-.197,-.58,11.92,.391,6.82,0x855943,5);
 for(let z of [-3.93,2.826]){
   box(0,-.208,z,11.968,.337,.117,cedar,2);
   box(0,-.058,z,12.012,.043,.15,gold,1);
   for(let i=-4;i<=4;i++){
     box(i*1.334,-.611,z,.28,.969,.357,cedar,2);
     box(i*1.334,-.284,z,.421,.188,.385,ink,1)
   }
 }
 for(let i=-5;i<=5;i++){
   box(i*1.08,-.312,-.34,.23,.18,6.84,red,2)
 }
 const paper=shader(`
 void main(){
    vec3 n=normalize(norm);
    float y=st.y;
    float band=1.-.12*(.5+.5*cos(6.283*y*16.))*(1.-smoothstep(.018,.064,fwidth(y)));
    float f=pow(max(0.,1.-abs(2.*y-1.)),.56);
    vec3 c=mix(vec3(.79,.153,.061),vec3(1.19,.81,.394),f);
    gl_FragColor=vec4(vec3(.06,.035,.041)+c*src[worldP.x<0.?2:5].w*1.77*band*(.93+.047*noise(st*76.)),1.);
 }`);
 // A paper lamp and both caps swing around the same hanging point.
 function lantern(x,h,z,r){
   const group=new T.Group();k.glowGroup.add(group);group.position.set(x,h,z);
   const length=1.53*r;
   const piece=(g,y,m)=>{const mesh=new T.Mesh(g,m);mesh.position.y=y;group.add(mesh)};
   const cap=matCap;
   piece(geom('cord'+r,()=>new T.CylinderGeometry(.011,.011,length,8)),.5*-length,cap);
   piece(geom('chouchin'+r,()=>new T.SphereGeometry(r,24,24).scale(1,1.34,1)),-length-1.18*r,paper);
   for(let m of [0,2.36])piece(geom('cap'+r,()=>new T.CylinderGeometry(.57*r,.57*r,.223*r,22)),-length-r*m,cap);
   const y=h-length-r*1.18;
   const slot=x<0?2:5;
   // Local glow instances swing with the caps. Update the world emitter before
   // the gallery circuit samples it, even on a seek or a paused frame.
   const bulb=V(),haze=new T.InstancedMesh(geom('candleHalo',()=>new T.PlaneGeometry()),corona,1);
   haze.setColorAt(0,k.rgb(slot<<16));
   haze.position.set(0,y-h,r*1.61);haze.scale.set(r*7.4,r*7.4,1);group.add(haze);
   hooks.push(t=>{
     group.rotation.z=.068*sin(.79*t+x+z*.3);group.rotation.x=.034*cos(.83*t+z);
     bulb.set(0,y-h,0).applyQuaternion(group.quaternion).add(group.position)
   });
   if(z>0)lamp(slot,bulb.set(x,y,z),2.88,.531);
 }
 const matCap=new T.MeshBasicMaterial({color:k.rgb(ink)});
 for(let s of halves){
   const cx=s*6.32;
   box(cx,-.25,-11.72,3,.368,19.014,0x995445,5);
   for(let v of [-1,1]){
     const xx=cx+v*1.265;
     for(let j=0;j<6;j++){
       let z=-3.18-3.37*j;
       box(xx,-.43,z,.211,1.347,.211,cedar,2);
       drum(xx,1.65,z,.115,3.42,red,2,20);
       for(let h of [.085,2.906,3.126]){
         box(xx,h,z,.334,.144,.334,ink,2);
         box(xx,h+.066,z,.352,.032,.36,gold,1)
       }
       if(v===-s&&j<5)lantern(xx,3.079,z-1.44,.192)
     }
     for(let h of [.25,.76,3.046,3.231])box(xx,h,-11.597,.127,h>1?.149:.081,17.27,h===.25?cedar:red,2);
     for(let j=0;j<34;j++)box(xx,.337,-3.2-j*.504,.057,.83,.067,red,2);
   }
   // Gabled glazed tile roof, ridge and fascia on the galleries.
   for(let v of halves){
     const pos=(u,w)=>V(cx+v*u*1.884,3.22+1.011*(1.-u)*(1.-u)+.29*pow(abs(2*w-1),6),-1.917-w*19.88);
     shell(pos,16,54,slate,tile);
     arc('gallery'+[s,v],V(),u=>pos(u,0),.091,ink,2);
     for(const w of [0,1]){
       const z=pos(0,w).z;
       shell((u,t)=>{const p=pos(u,w);p.y=3.25+(p.y-3.25)*t;return p},20,2,cedar,2);
       box(cx+v*.912,3.311,z,1.874,.176,.178,red,2);
       for(let i=0;i<6;i++){
         const h=pos(i/6,w).y-3.29;
         box(cx+v*i*.309,3.29+.5*h,z+.035,.065,h,.087,cinnabar,2)
       }
       arc('gable'+[s,v,w],V(0,-.139,.076),u=>pos(u,w),.029,gold,1);
     }
     for(let j=0;j<55;j++){
       tube(pos(1,j/55),pos(1,(j+1)/55),.065,ink,1);
       tube(pos(1,j/55).add(V(0,-.104,0)),pos(.49,j/55).add(V(0,-.212,0)),.057,red,2,8)
     }
   }
   for(let z of [-3.51,1.52]){
     let x=s*5.384;
     drum(x,2.58,z,.201,5.31,cinnabar,2);
     for(let [y,r,h,c] of [[.155,.308,.306,ink],[.334,.261,.072,gold],[.532,.209,.055,ink],[4.21,.217,.078,gold],[4.54,.262,.205,cedar],[4.692,.318,.081,gold]]){
       drum(x,y,z,r,h,c,1,24)
     }
     for(let i=0;i<3;i++){
       box(x,4.818+i*.196,z,.74+i*.41,.147,.312,red,2);
       box(x,4.884+i*.198,z,.34,.116,.828+i*.316,cedar,2);
       for(let v of halves)box(x+v*(.324+.205*i),4.822+.196*i,z,.068,.15,.337,gold,1)
     }
     foot(x,0,z,1.13,1.26,.93)
   }
   // Stone lanterns stand on their own flared plinths.
   for(let z of [-2.58,1.293]){
     const x=s*(z<0?4.07:4.77);
     const id=stoneId(x,z);
     lamp(id,V(x,1.134,z),1.87,.497);
     halo(id,V(x,1.134,z+.236),1.73);foot(x,0,z,1.125,1.12,.79);
   }
 }

 // Main canopy above the dancers, with latticework and hanging crest banners.
 roof(0,5.63,-1.13,7.01,3.674,2.16,true);
 for(let z of [-3.51,1.52]){
   for(let h of [4.812,5.287,5.467])box(0,h,z,12.269,.166,.251,h===5.287?cedar:red,2);
   for(let j=-21;j<=21;j++){
     const x=j*.25;
     box(x,5.059,z,.066,.433,.136,cinnabar,2,Q(0,0,j%2?.59:-.59));
     if(j%2===0)box(x,5.058,z+.079,.096,.096,.04,gold,1,Q(0,0,.785))
   }
   box(0,4.721,z,11.38,.028,.27,gold,1);
 }
 for(let j=-11;j<=11;j++)box(j*.497,5.516,-.941,.097,.161,6.94,cedar,2);
 const banner=wind(shader(`
 void main(){
   vec2 p=st-.5;p.y*=1.92;
   float a=atan(p.y,p.x),r=length(p);
   float v=.025+fwidth(r);
   float crest=1.-smoothstep(.044,.044+v,abs(r-.174-.061*cos(5.*a)));
   crest=max(crest,1.-smoothstep(.01,.01+v,abs(r-.339)));
   float hem=1.-smoothstep(.011,.022,abs(abs(p.x)-.428));
   vec3 cloth=mix(vec3(.157,.075,.223),vec3(.414,.118,.278),.4+.31*cos(13.*p.x)+.23*st.y);
   gl_FragColor=vec4(mix(cloth,ink,max(crest,hem)*.76),1.);
 }`),'worldP.z+=.17*(1.-st.y)*sin(worldP.x*3.+sec*1.21);worldP.x+=.094*(1.-st.y)*sin(sec*.86+worldP.z);');
 for(let s of halves){
   tube(V(s*3.39,4.716,-3.331),V(s*4.507,4.716,-3.331),.038,gold,1);
   shell((u,v)=>V(s*(3.52+.85*u),3.05+1.667*v+.108*pow(2*u-1,2)*(1.-v),-3.34+.057*cos(tau*u)*(1.-v)),26,26,gold,banner);
   lantern(s*3.54,4.718,1.493,.268);
   lantern(s*2.863,4.718,-3.504,.194);
 }
 // Maple silhouettes: forked branches with folded, pointed seven-lobed leaves.
 const leaf=geom('maple',()=>{
    let verts=[];
    const tip=i=>{
      const a=(i/14-.5)*4.46,r=i%2?.92-.33*abs(i/7-1):.288;
      return [sin(a)*r,cos(a)*r,.188*cos(a*3.)]
    };
    for(let i=0;i<14;i++)verts.push(0,0,0,...tip(i),...tip(i+1));
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.computeVertexNormals();return g
 });
 const leaves=wind(shader(`void main(){
   float k=.583+.239*abs(dot(normalize(norm),direct))+.16*sin(worldP.x*3.+worldP.y*2.);
   gl_FragColor=vec4(ink*k+vec3(.071,.021,.051),1.);
 }`),'worldP.x+=.038*sin(1.32*sec+worldP.x*1.7+worldP.y);worldP.y+=.026*sin(sec*1.75+worldP.x*3.+worldP.y);');
 for(let s of halves){
   function branch(p,delta,r,level){
     const end=p.clone().add(delta);
     tube(p,end,r,0x341c2b,2,8,.62);
     if(level>0){
       for(let i=0;i<3;i++)branch(end,V((rand()-.62)*s*1.39,.07+rand()*.68,(rand()-.5)*1.48).addScaledVector(delta,.27),.53*r,level-1);
     }else for(let j=0;j<36;j++){
       const t=.08+rand()*.118;
       place(leaf,end.clone().add(V((rand()-.5)*.921,(rand()-.5)*.421,rand()-.5)),V(t,t,t),Q(rand()*2.,rand()*6,rand()*6),[0xf84b18,0xe22620,0x8f1225,0xe36420,0xb01f22][j%5],leaves)
     }
   }
   for(let j=0;j<3;j++){
     let x=s*(9.722+j*.39),z=-6.24-j*2.89;
     for(let i=0;i<22;i++)ball(V(x+s*(rand()*2.42-.548),-.672,z+(rand()-.5)*4.29),.41+rand()*.842,i%3?0x2d2c49:0x383651,0,.372+rand()*.448);
     ball(V(x,-.64,z),1.176,0x2b233a,0,.591);
     const p=V(x,-.36,z),b=p.clone().add(V(-s*.463,1.74+.081*j,.374)),c=b.clone().add(V(s*.157,2.28,-.41));
     const path=new T.CatmullRomCurve3([p,p.clone().add(V(-s*.22,.417,-.067)),b,b.clone().add(V(-s*.26,.85,-.19)),c,c.clone().add(V(-s*1.34,.725,-.36))]);
     // Continuous tapered bark; the normals and radius meet at every joint.
     const trunk=new T.TubeGeometry(path,28,1,12,false);
     const pos=trunk.attributes.position;
     for(let i=0;i<=28;i++){
       const p=path.getPointAt(i/28);
       for(let n=0;n<=12;n++){
         const v=i*13+n,d=V().fromBufferAttribute(pos,v).sub(p);
         const b=p.clone().addScaledVector(d,.263-.154*i/28+.009*cos(n*PI/2));
         pos.setXYZ(v,b.x,b.y,b.z)
       }
     }
     trunk.computeVertexNormals();place(trunk,V(),V(1,1,1),Q(),0x341c2b,2);
     branch(path.getPoint(1),V(-s*1.63,.05+.13*j,-.62),.124,3);branch(b,V(s*1.472,1.69,-1.314),.142,2);
     branch(path.getPoint(.605),V(-s*.761,.81,-1.273),.129,2)
   }
 }
 // Airborne leaves follow a smooth looping fall; each leaf is solid geometry.
 const falling=wind(shader(`void main(){gl_FragColor=vec4(ink*.896,1.);}`),
  'float t=sec*.282;vec3 base=m[3].xyz;float a=base.x+base.z;worldP.y+=mod(base.y-t+1.,7.)-1.-base.y;worldP.x+=.36*sin(a+t*2.);worldP.z+=.224*cos(a+t*2.8);');
 for(let j=0;j<51;j++)place(leaf,V((rand()-.5)*14,rand()*7,-4.27-rand()*10),V(.058,.061,.044),Q(rand()*3,rand()*3,rand()*6),j%3?0xff8a37:0xe84624,falling);
 reflectedPatch(0,-.6,6.81,4.3,0xbda2ff,.147);
});
