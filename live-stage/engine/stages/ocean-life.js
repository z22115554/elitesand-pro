'use strict';
// Local +X points toward the rostrum, +Y to the back. The flukes lie in XZ.
function oceanLife(k){
 const {T,V,Q,sin,cos,tau,PI,pow,abs,rand,halves,shader,shell,tube,place,ball,geom,glowGroup,hooks,U}=k;
 const {wind}=atelierKit(k);
 const mix=(a,b,v)=>a+(b-a)*v, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
 const smooth=(a,b,x)=>{let v=clamp((x-a)/(b-a));return v*v*(3-2*v)};
 const head=6,L=14,steps=32,bones=Array.from({length:steps+1},()=>new T.Matrix4());
 const spine=Array.from({length:steps+1},()=>V()),Y=V(0,1,0);
 const axes=spine.map(()=>V()),lift=spine.map(()=>V()),side=spine.map(()=>V());
 // A continuous cruise with unequal bend radii and extended glide intervals.
 // Integrate inextensible links from the centre to keep the body length fixed.
 const centre=V(),tmp=V(),offset=V();
 function pose(t){
   const angle=.083*(t-3)+.042*sin(.243*t);
   const depth=.78*sin(.227*t-.92)+.43*sin(.121*t+.443);
   centre.set(14.82*sin(angle),5.1+depth,-21.08+10.53*cos(angle));
   const beat=1.24*t+.46*sin(.33*t)+.24*sin(.58*t);
   const drive=.28+.72*smooth(-.84,.44,cos(.29*t-.75));
   const heading=Math.atan2(-10.53*sin(angle),14.82*cos(angle));
   const yawRate=.71+.61*sin(angle)**2;
   const pitch=.156*cos(.227*t-.92)+.047*cos(.121*t+.443);
   for(let i=0;i<=steps;i++){
     const s=i/steps,caudal=smooth(.375,.955,s);
     const phase=beat-5.18*caudal;
     const yaw=heading+yawRate*(s-.42)*(.45+.36*caudal)+.025*caudal*sin(.93*t-6.*s);
     const bend=pitch+.042*sin(beat-2.1*s)+drive*(.074*caudal+.488*caudal*caudal)*sin(phase);
     const bank=-.184-.206*sin(.254*t-.57)-.19*caudal*sin(phase-.41)-.19*caudal*cos(angle);
     const f=axes[i].set(cos(yaw)*cos(bend),sin(bend),sin(yaw)*cos(bend));
     const z=side[i].crossVectors(f,Y).normalize().applyAxisAngle(f,bank);
     lift[i].crossVectors(z,f);
   }
   spine[14].copy(centre);
   for(let i=13;i>=0;i--)spine[i].copy(spine[i+1]).addScaledVector(tmp.addVectors(axes[i],axes[i+1]).normalize(),L/steps);
   for(let i=15;i<=steps;i++)spine[i].copy(spine[i-1]).addScaledVector(tmp.addVectors(axes[i-1],axes[i]).normalize(),-L/steps);
   for(let i=0;i<=steps;i++){
     bones[i].makeBasis(axes[i],lift[i],side[i]).setPosition(offset.copy(spine[i]).addScaledVector(axes[i],L*i/steps-head));
   }
 }
 // Shared bind-space transformation keeps the eyes, mouth, fins and skin attached.
 function whaleMat(code,part='body'){
   const def=part==='flipper'?`
     float s=sign(worldP.z);
     float w=smoothstep(1.05,4.5,abs(worldP.z));
     worldP.y+=w*(.43*sin(sec*.812-1.74*w+.464*s)+.19*cos(.33*sec+s));
     worldP.x+=.37*w*sin(sec*.657+.78*s-w);
     worldP.z+=s*w*.154*sin(sec*.8-w+s*.8);
     float station=.349;
   `:part==='fluke'?`
     float station=.977;
     float a=1.24*sec+.46*sin(.33*sec)+.24*sin(.58*sec)-5.18;
     float f=smoothstep(.05,1.,abs(worldP.z)*.414);
     worldP.y+=.31*f*cos(a-.81*f)+.133*(worldP.x+7.56)*cos(a-.36);
   `:'float station=clamp((6.-worldP.x)/14.,0.,1.);';
   const mat=shader(`
   varying vec3 rest;
   void main(){
     vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
     if(dot(v,n)<0.)n=-n;
     float grains=noise(rest.xy*18.+rest.zz*9.);
     float mottle=noise(rest.xy*4.+rest.zz*3.)+.37*noise(rest.yz*15.+rest.xx*6.);
     float up=sat(.49+.51*n.y);
     vec3 skin=vec3(.029,.077,.133);
     `+code+`
     float rim=pow(sat(1.-abs(dot(n,v))),3.);
     vec3 h=normalize(vec3(.22,.891,.32)+v);
     float caustic=.65+.35*sin(.994*worldP.x+.42*sec+3.6*noise(worldP.xz*.44+sec*.063));
     vec3 c=skin*(.81+.118*mottle+.095*grains)*(.66+.46*up);
     c+=vec3(.039,.22,.263)*(pow(up,3.)*caustic+.64*rim);
     c+=vec3(.33,.52,.61)*pow(sat(dot(h,n)),35.)*(.35+.52*caustic);
     float fog=1.-exp(-.046*max(0.,length(cameraPosition-worldP)-15.));
     gl_FragColor=vec4(mix(c,vec3(.025,.298,.456),fog*.836),1.);
   }`,{joints:{value:bones}});
   mat.vertexShader='uniform mat4 joints[33];varying vec3 rest;\n'+mat.vertexShader.replace('  gl_Position=projectionMatrix',`
     rest=worldP;
     `+def+`
     float b=station*32.;int i=int(min(31.,floor(b)));
     mat4 joint=joints[i]+(joints[i+1]-joints[i])*(b-float(i));
     worldP=(joint*vec4(worldP,1.)).xyz;
     norm=mat3(joint)*norm;
     gl_Position=projectionMatrix`);
   mat.userData.skipBake=true;
   return mat
 }
 const hide=whaleMat(`
   float y=cos(st.x*6.283185),s=st.y;
   float boundary=-.434+.21*exp(-sq((s-.153)*4.6))+.054*(mottle-.48);
   float pale=1.-smoothstep(boundary-.085,boundary+.095,y);
   float jaw=.22+.182*cos(s*9.58)-.031*sin(s*17.1);
   float line=(1.-smoothstep(.007,.043,abs(y-jaw)))*(1.-smoothstep(.198,.238,s));
   float pleats=st.x*54.+.63*sin(s*7.);
   float ribs=.5+.5*cos(pleats*6.283);
   float grooves=smoothstep(.021,.128,s)*(1.-smoothstep(.36,.532,s))*smoothstep(.0,.67,-y);
   float ridge=1.-.32*grooves*ribs*(1.-smoothstep(.32,.93,fwidth(pleats)));
   skin+=vec3(.019,.043,.056)*mottle;
   skin=mix(skin,vec3(.553,.786,.821)*ridge,pale*.867);
   skin*=1.-.77*line;
   skin+=.119*exp(-sq((y-jaw+.056)*29.))*(1.-smoothstep(.171,.26,s));
   skin+=.13*vec3(.65,.87,1.)*smoothstep(.831,1.08,mottle)*smoothstep(.33,.78,-y);
 `);
 // Stations are longitudinal fraction, half-depth, half-width and vertical offset.
 const stations=[[0,.009,.009,.302],[.008,.21,.337,.253],[.031,.414,.667,.195],
 [.083,.634,.871,.095],[.145,.856,1.042,.051],[.217,1.139,1.181,.037],
 [.283,1.315,1.242,.057],[.38,1.389,1.273,.058],[.478,1.273,1.141,.034],
 [.577,1.035,.931,.046],[.664,.864,.695,.059],[.742,.591,.451,.0],
 [.813,.422,.306,-.068],[.91,.321,.243,-.109],[.965,.24,.243,-.072],[1,.081,.062,-.015]];
 function section(t,j){
   let i=0;while(i+2<stations.length&&stations[i+1][0]<t)i++;
   const a=stations[Math.max(0,i-1)],b=stations[i],c=stations[i+1],d=stations[Math.min(stations.length-1,i+2)];
   const w=c[0]-b[0],u=clamp((t-b[0])/w);
   return mix(b[j],c[j],u*u*(3-2*u))+w*u*(1-u)*((1-u)*(c[j]-a[j])/(c[0]-a[0])-u*(d[j]-b[j])/(d[0]-b[0]));
 }
 function skinPoint(u,v){
   const y=cos(u*tau),z=sin(u*tau),jaw=.22+.182*cos(v*9.58)-.031*sin(v*17.1);
   const lip=.064*Math.exp(-((y-jaw)**2)*92)*(1-smooth(.14,.266,v));
   return V(head-L*v,section(v,3)+y*section(v,1),z*section(v,2)*(1.-lip))
 }
 shell(skinPoint,84,146,0xffffff,hide,true);
 const marks=whaleMat('skin=ink;');
 for(let s of halves){
   for(let j=0;j<3;j++)for(let i=0;i<8-j;i++){
     let t=.021+i*.017+j*.006;
     const p=skinPoint(s*(.058+j*.061+.007*rand()),t);
     ball(p,.039+rand()*.032,0x16283e,marks,.86)
   }
   const eye=skinPoint(s*.263,.236);
   ball(eye,.126,0x071626,marks,.72);
   ball(eye.clone().add(V(.009,0,.067*s)),.079,0x080f1c,marks,.87);
   ball(eye.clone().add(V(.028,.021,.139*s)),.018,0xd5f5ff,marks);
 }
 // Dorsal hump and recurved fin blend into the back ridge.
 shell((u,v)=>{
   const width=.636*pow(1-v,.88);
   const x=-3.378-.517*v+.093*sin(v*PI)+cos(tau*u)*width;
   const t=(head-x)/L;
   return V(x,section(t,1)+section(t,3)-.067+.594*v-.113*sin(PI*v),.184*(1-v)*sin(tau*u))
 },36,19,0x102d42,marks);
 const flipper=whaleMat(`
   float light=smoothstep(.21,.51,st.y+.162*(mottle-.54));
   skin=mix(skin,vec3(.654,.873,.921),light*(.76+.17*grains));
   skin*=1.-.48*smoothstep(.91,1.109,mottle);
 `,'flipper');
 const fluke=whaleMat(`
   skin=mix(skin,vec3(.542,.788,.825),smoothstep(.25,.59,-n.y)*smoothstep(.11,.77,st.y+.22*mottle));
   skin+=.052*mottle;
 `,'fluke');
 for(let s of halves){
   shell((u,v)=>{
     const r=pow(Math.max(0,1.-v),.462)*(.575+.142*sin(PI*v));
     const j=cos(u*tau);
     const bumps=.074*pow(Math.max(0,j),5.)*sin(21*PI*v)*sin(v*PI);
     return V(1.64-3.103*v+.276*sin(v*PI)+r*j+bumps,-.312-1.58*v-.35*sin(v*PI)+sin(u*tau)*r*.314,s*(.88+3.738*v-.7*v*v))
   },32,83,0xffffff,flipper);
   shell((u,v)=>{
     const j=cos(u*tau),f=Math.sqrt(1.-v);
     const leading=-7.237-1.782*pow(v,1.42);
     const trailing=-8.33-.771*v-.228*sin(v*PI)-.191*sin(PI*Math.sqrt(v))+.04*sin(48*v);
     const x=mix(trailing,leading,(j+1)*.5);
     return V(x,.045-.238*v+.246*v*v+sin(u*tau)*(.196-.068*v)*f,s*(2.81*v+.066*j*f))
   },34,68,0xffffff,fluke)
 }

 // Schools use a guide curve plus individual desired slots. Sample the same
 // neighbourhood at t and t-dt so seeking in the music never resets a simulation.
 const xyz=[],uv=[],idx=[];
 function fishVertex(x,y,z,v){xyz.push(x,y,z);uv.push(x,v)}
 for(let i=0;i<=16;i++){
   const u=i/16,b=.097*pow(Math.max(0,sin(PI*pow(u,.781))),.736)+.013;
   for(let j=0;j<10;j++){
     fishVertex(.46-.777*u,b*cos(j*tau/10),.539*b*sin(j*tau/10),1);
     const a=i*10+j,c=i*10+(j+1)%10;
     if(i<16)idx.push(a,a+10,c,c,a+10,c+10)
   }
 }
 function triangle(a,b,c){
   const j=xyz.length/3;
   for(const p of [a,b,c])fishVertex(...p,0);
   idx.push(j,j+1,j+2)
 }
 for(let s of halves){
   triangle([-.266,0,0],[-.528,.115*s,0],[-.427,0,0]);
   triangle([.133,-.034,.044*s],[-.056,-.106,.117*s],[-.02,0,.043*s]);
 }
 triangle([.091,.104,0],[-.119,.161,0],[-.14,.08,0]);
 const fishG=new T.BufferGeometry();
 fishG.setAttribute('position',new T.Float32BufferAttribute(xyz,3));fishG.setAttribute('uv',new T.Float32BufferAttribute(uv,2));fishG.setIndex(idx);fishG.computeVertexNormals();
 const fishM=shader(`void main(){
    vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
    float flash=pow(sat(abs(dot(n,normalize(v+vec3(.14,.97,.23))))),9.);
    float belly=1.-smoothstep(-.05,.059,localP.y);
    vec3 c=mix(vec3(.024,.146,.242),ink,.23+.51*belly+.21*st.y)+.51*flash;
    float dotEye=1.-smoothstep(.011,.021,length(localP.xy-vec2(.341,.023)));
    c*=1.-.86*dotEye;
    c*=.71+.29*st.y;
    float d=smoothstep(14.,36.,length(cameraPosition-worldP));
    gl_FragColor=vec4(mix(c,vec3(.044,.359,.509),d*.85),1.);
 }`);
 fishM.vertexShader='attribute vec3 stroke;\n'+fishM.vertexShader.replace('  st=uv;',`
    float flex=smoothstep(.24,1.,.46-v.x);
    float beat=stroke.x+stroke.y*sec+.42*sin(sec*1.46+stroke.z);
    v.z+=.129*flex*sin(beat-4.1*flex)+.011*sin(beat);
    v.x+=.038*flex*pow(sin(beat-4.1*flex),2.);
    st=uv;`);
 const agents=[],seeds=[];
 // Different speeds, altitudes, stream widths and mirrored orbits.
 const shoals=[[39,11.3,1.88,-8.3,1.68,.132,-.64,.46],[32,12.45,6.28,-11.16,4.26,-.104,.91,.286],[44,16.97,1.93,-21.,4.61,.087,.14,.477]];
 for(const [g,spec] of shoals.entries()){
   for(let i=0;i<spec[0];i++){
     let phase=rand()*tau;
     agents.push({g,spec,phase,dx:9.1*(rand()-.5),dy:1.31*(rand()-.5),dz:2.68*(rand()-.5),size:spec[7]*(.56+rand()*.62),p:V(),dir:V(),now:V(),prev:V(),steer:V()});
     seeds.push(phase,7.1+5.94*rand(),rand()*12)
   }
 }
 fishG.setAttribute('stroke',new T.InstancedBufferAttribute(new Float32Array(seeds),3));
 const school=new T.InstancedMesh(fishG,fishM,agents.length);
 school.name='Schools';school.frustumCulled=false;school.instanceMatrix.setUsage(T.DynamicDrawUsage);
 agents.forEach((a,i)=>school.setColorAt(i,k.rgb([0x8fdce8,0xe6cf91,0x519bc9,0x9ee9eb][i%4])));
 glowGroup.add(school);
 const delta=V(),bankZ=V(),bankY=V(),conflict=V(),basis=new T.Matrix4();
 function sample(t,slot){
   for(let a of agents){
     const [,w,h,z,r,speed,bias]=a.spec;
     const u=t*speed+bias+a.dx/w+.018*sin(1.26*t+a.phase),b=.354*t+u*1.81;
     a.p.set(w*sin(u),h+.63*sin(b)+.214*cos(3.*u)+a.dy+.137*sin(t*1.01+a.phase),z+(r+.36*a.dz)*cos(u)+a.dz+.138*sin(.85*t+a.phase));
     a.dir.set(w*speed*cos(u),.63*(.354+speed*1.81)*cos(b),-r*speed*sin(u)).normalize();
   }
   for(let a of agents){
     const q=a[slot].copy(a.p);
     a.steer.set(0,0,0);
     let weight=0;
     for(let b of agents){
       if(a===b||a.g!==b.g)continue;
       const l=delta.subVectors(b.p,a.p).lengthSq();
       if(l>5.76)continue;
       const range=.68*(a.size+b.size);
       const near=Math.max(0,1.-l/(range*range));
       q.addScaledVector(delta,-.72*near*near);
       const w=(1.-l/5.76)**2;
       a.steer.addScaledVector(delta,.076*w).addScaledVector(b.dir,.143*w);weight+=w
     }
     q.addScaledVector(a.steer,1/(1+weight));
     // Soft exclusion volumes along the moving whale. Blend contributions to
     // avoid a sudden change in escape direction at a joint boundary.
     a.steer.set(0,0,0);weight=0;
     for(let i=0;i<=steps;i+=2){
       const d=conflict.subVectors(q,spine[i]),r2=d.lengthSq();
       const avoid=i>28?2.87:i<6?2.12:3.14;
       if(r2>=avoid*avoid)continue;
       let dlen=Math.sqrt(r2+.04),w=(1-dlen/avoid)**2;
       a.steer.addScaledVector(d,w*(avoid+.58-dlen)/dlen);weight+=w
     }
     q.addScaledVector(a.steer,1/(.123+weight))
   }
 }
 hooks.push(t=>{
   pose(t-.236);sample(t-.236,'prev');pose(t);sample(t,'now');
   agents.forEach((a,i)=>{
     // Look along a short travelled arc. Never normalise a near-stalled
     // displacement into an instantaneous 180 degree reversal at a bend.
     const f=delta.subVectors(a.now,a.prev).multiplyScalar(1/.236).clampLength(0,1);
     f.multiplyScalar(.48).addScaledVector(a.dir,.92);
     f.y*=.61;f.normalize();
     const z=bankZ.crossVectors(f,Y).normalize().applyAxisAngle(f,.103*sin(.97*t+a.phase)+.276*f.z);
     bankY.crossVectors(z,f).normalize();
     basis.makeBasis(f,bankY,z).scale(tmp.setScalar(a.size)).setPosition(a.now);
     school.setMatrixAt(i,basis)
   });
   school.instanceMatrix.needsUpdate=true
 });
}
