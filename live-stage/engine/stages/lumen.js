'use strict';
LiveStages.add('lumen',k=>{
 const {T,V,Q,PI,tau,cos,sin,abs,pow,rand,halves,mood,shader,geom,place,drum,tube,ring,box,shell,ball,glow,foot,reflectedPatch,cable,gantry,arraySpeaker,spot,black,grille,iron}=k;
 const {arc,wind,drums,stand,amp}=atelierKit(k);
 const pearl=0xdfe5fa,cream=0xfff3ce,gold=0xcaa875,silver=0xb5bddb,ice=0x9bebff,lilac=0xc6acff,blue=0x587fde,marine=0x303b6c,night=0x171d39;
 mood(0x9394b7,0xffefd9,0x455487,V(-6,9,4));
 // Recessed balconies turn all the way back to the camera. Each seat has a
 // stable phase; the wave changes intensity, never the positions of the seats.
 // One continuous projection over the original nine-metre-radius LED arc.
 // Cabinet gaps remain open to the stands. No extra wall in front of the band.
 const vjMap={value:null},vjPower={value:0},vjA={value:V()},vjB={value:V()};
 const wash={vjPower,vjA,vjB};
 const tint=`uniform float vjPower;uniform vec3 vjA,vjB;`;
 const audience=shader(tint+`
 void main(){
   vec2 q=vec2(st.x*377.,st.y*12.);
   q.x+=13.87*floor(q.y);vec2 tile=floor(q);
   float n=hash(tile+floor(worldP.y*.02)*17.);
   float phase=sec*.85+8.*n+worldP.x*.56;
   vec2 f=fract(q)-.5;
   f.x+=.16*sin(phase);
   float a=1.-smoothstep(.033,.226,length(f*vec2(1.,.51)));
   float bright=pow(sat(.55+.45*sin(phase)),1.4)*.58+.42;
   vec3 hue=mix(vec3(.34,.69,1.),vec3(.95,.72,1.),hash(tile-19.));
   hue=mix(hue,mix(vjA,vjB,hash(tile+21.)),vjPower*.79);
   vec3 c=ink*(.81+.14*noise(worldP.xy*2.));
   c*=1.-.48*vjPower;
   c*=.21+.79*hall.w;
   c+=hue*(a+.095*exp(-sq(length(f)*4.2)))*bright*smoothstep(.28,.92,n)*response(st.x*2.+.018*worldP.y);
   gl_FragColor=vec4(c,1.);
 }`,wash);
 box(0,14.77,-2,64,.481,64,0x20243e);
 box(0,-1.69,0,62,.5,62,night,0);
 for(let j=0;j<4;j++){
   const p=(u,v)=>V((18.4+j*.61+v*1.46)*sin(tau*u),-1.61+3.81*j+3.807*v,-2-(17+j*.61+v*1.46)*cos(tau*u));
   shell(p,166,12,0x273766,audience);
   for(let [v,h,c,f] of [[.99,.192,marine,0],[.93,.061,silver,1],[.883,.038,j%2?ice:lilac,3]]){
     arc('seat'+j+v,V(),u=>p(u,v),h,c,f,Q(),144)
   }
 }
 // Pearl resin floor. Soft reflected light falls away toward the edges. No mirrored scenery.
 const floor=shader(tint+`
 void main(){
   vec2 p=worldP.xz;
   float castLight=pcf(worldP,vec3(0.,1.,0.));
   float w=sin(.33*p.x-.36*p.y+sec*.24);
   vec3 c=mix(vec3(.432,.489,.737),vec3(.71,.617,.786),.49+.49*w);
   c+=vec3(.168,.174,.173)*castLight+.025*(noise(p*83.)-.5);
   c+=vec3(.064,.081,.074)*exp(-sq((p.x+.23*p.y)*.49));
   vec2 q=p*vec2(.36,.63);
   vec2 r=abs(fract(q)-.5);
   vec2 joint=1.-smoothstep(vec2(.0),max(fwidth(q),vec2(.0001)),r);
   c-=.044*max(joint.x,joint.y);
   for(int i=0;i<6;i++){
     vec2 m=p-dest[i].xz;
     float a=exp(-dot(m,m)/(sq(dest[i].w)*.47));
     c+=.112*src[i].w*lightCol[i]*a;
   }
   // Diffuse bounce on satin resin, stronger at the rear of the stage.
   vec3 colour=mix(vjA,vjB,.5+.44*sin(.36*p.x-.12*p.y+.25*sec));
   c*=mix(vec3(1.),vec3(.65)+colour*.45,vjPower*(.78-.22*tanh(p.y+.5)));
   c*=1.-.128*smoothstep(1.6,6.,abs(p.x));
   c=esDeck(c,worldP,.51,.52);
   c*=.20+.80*hall.x;
   c+=stencilLight(worldP);
   c*=1.-singer*(.71*exp(-dot(p*vec2(10.,38.),p))+.21*exp(-dot(p*vec2(2.8,3.),p)));
   gl_FragColor=vec4(c,1.);
 }`,wash);
 const unit=V(1,1,1);
 function deck(key,front,span,base,height,back,tint){
   const frontAt=(u,y)=>V((u-.5)*span,y,front((u-.5)*span));
   shell((u,v)=>frontAt(u,base+height*v),84,2,0xbfcbe1,0);
   shell((u,v)=>{let p=frontAt(u,base+height);p.z+=v*(back-p.z);return p},84,6,pearl,floor);
   for(const edge of [0,1]){
     const p=frontAt(edge,base);
     box(p.x,base+height*.5,(p.z+back)*.5,.041,height,abs(p.z-back),silver,6)
   }
   box(0,base+height*.5,back,span,height,.036,marine);
   for(let [h,c,f,r] of [[-.024,silver,1,.011],[-.082,tint,3,.021],[-.151,marine,0,.009]]){
     arc(key+h,V(0,base+height+h,.006),u=>frontAt(u,0),r,c,f,Q(),82);
   }
 }
 deck('apron',x=>3.61-.063*x*x+.42*sin(.6*x),19,-1.5,1.498,-11.6,ice);
 for(let i=0;i<5;i++){
   const front=x=>-3.179-.408*i+.031*x*x+.512*sin(x*.543+.051*i);
   deck('step'+i,front,15.72,i*.19,.19,-10.82,i%2?0xeee6fd:0xc5efff)
 }
 const rearEdge=x=>-7.41+.026*x*x+.53*sin(x*.641);
 deck('house',rearEdge,19.2,.95,.503,-11.4,lilac);
 // The LED deck extends beyond the stairs. Box-section columns transfer its
 // weight to the apron, with cross braces just behind the curve of the fascia.
 for(let s of halves){
   const at=(x,h)=>V(s*x,h,rearEdge(s*x)-.164);
   for(let i=0;i<4;i++){
     const x=7.981+i*.457,p=at(x,.475);
     box(p.x,p.y,p.z,.099,.95,.176,marine,6);
     for(let h of [.049,.905])box(p.x,h,p.z,.184,.092,.221,silver,1);
     if(i<3){
       tube(at(x,.08),at(x+.457,.892),.03,silver,1);
       tube(at(x,.892),at(x+.457,.08),.03,silver,1)
     }
   }
   box(s*8.67,.471,-8.959,1.644,.956,4.612,marine,0);
 }
 // Use the actual lens positions and normals for the pools on the LED leaves.
 const backOrigins={value:[]},backAxes={value:[]},backTints={value:[]},backGain={value:new Float32Array(9).fill(1)};
 // Curved strips of LED mesh share a continuous luminous silk pattern in stage
 // coordinates. The negative space between strips opens to the upper circle.
 const led=shader(tint+`
 uniform sampler2D vjMap;
 uniform vec3 backOrigins[9],backAxes[9],backTints[9];
 uniform float backGain[9];
 void main(){
   vec2 p=worldP.xy;
   float t=.246*sec;
   float drift=.49*sin(.48*p.x+t)+.29*cos(.71*p.x-.61*t);
   float y=p.y+.15*p.x+drift;
   float wave=.5+.5*cos(.84*y-.27*t+.28*sin(p.x*.65+t*.73));
   vec3 c=mix(vec3(.243,.429,.907),vec3(.502,.842,.998),wave);
   c=mix(c,vec3(.829,.622,.948),.68*smoothstep(-.53,.87,sin(.378*p.x+.689*y-t*.7)));
   float silk=exp(-sq((y-3.61-1.42*sin(.32*p.x+t))*.819));
   c+=vec3(.422,.304,.226)*silk;
   float wave2=y+.74*sin(p.x*.61+t*.78);
   c+=.158*vec3(.93,.94,1.)*exp(-sq((wave2-5.65)*3.28));
   c+=vec3(.084,.047,.136)*smoothstep(.42,.78,fbm(vec2(.24*p.x,.67*y+t*.19)));
   c*=.73+.27*smoothstep(1.47,2.31,p.y);
   c*=.689+.15*min(1.,abs(.21*p.x))+.053*level;
   if(vjPower>0.){
     vec2 panelUV=vec2(p.x/18.56+.5,(p.y-1.54)/5.83);
     vec3 picture=texture2D(vjMap,panelUV).rgb;
     vec3 shade=mix(vjA,vjB,.5+.45*sin(.49*p.x+.42*sec));
     c=mix(c,vec3(.025,.031,.046)+shade*.061+picture*1.26,vjPower);
   }
   vec3 eye=normalize(cameraPosition-worldP);
   float rim=pow(sat(1.-abs(dot(eye,normalize(norm)))),1.58);
   c+=vec3(.56,.48,.36)*rim*(1.-.66*vjPower);
   c*=hall.y;
   for(int i=0;i<9;i++){
     vec3 d=worldP-backOrigins[i];
     float along=dot(d,backAxes[i]);
     vec3 radial=d-backAxes[i]*along;
     float r=.079+.10*max(0.,along);
     c+=backTints[i]*(.41-.20*vjPower)*backGain[i]*step(0.,along)*exp(-dot(radial,radial)/(r*r));
   }
   gl_FragColor=vec4(c*showLight,1.);
 }`,{backOrigins,backAxes,backTints,backGain,vjMap,...wash});
 const haloEdge=shader(tint+`
 void main(){
   float swing=.5+.5*sin(1.1*worldP.x+.81*worldP.y-.67*sec);
   vec3 c=mix(vec3(.61,.84,1.),vec3(1.,.89,.7),swing);
   c=mix(c,vec3(.28)+mix(vjA,vjB,swing)*.53,vjPower);
   gl_FragColor=vec4(c*showLight*hall.z,1.);
 }`,wash);
 StageMesh.mount(k,'lumen',name=>name[0]==='4'?led:name[0]==='5'?haloEdge:Number(name[0]));
 // Tensioned silk scrims. Each twisted span has fixed selvedges and a small
 // wind displacement in the free fabric only. Front and reverse share the lighting.
 const silk=wind(shader(`
 void main(){
   vec3 n=normalize(norm),e=normalize(cameraPosition-worldP);
   float lambert=abs(dot(n,normalize(vec3(-.434,.772,.286))));
   float rim=pow(1.-abs(dot(n,e)),1.32);
   float v=st.y;
   float light=sin(8.*st.x+sec*.21+worldP.z*.51);
   vec3 col=mix(vec3(.476,.583,.904),vec3(.978,.938,.999),.13+.63*lambert+.24*rim);
   col=mix(col,ink,.37+.23*light);
   float crease=pow(.5+.5*cos(26.*v+st.x*6.+light),5.);
   col+=vec3(.16,.112,.092)*crease+.053*sin(v*77.+worldP.x*1.46);
   float edge=min(v,1.-v);
   col=mix(vec3(.994,.886,.721),col,smoothstep(.007,.028,edge));
   col+=vec3(.13,.14,.16)*rim;
   gl_FragColor=vec4(col*showLight*(.79+.082*rim)*(.13+.87*hall.z),min(.976,.868+.108*rim+.112*crease+.079*light));
 }`,{},{transparent:true,depthWrite:false,forceSinglePass:true}),
 'float free=sin(3.14159*st.x)*sin(3.14159*st.y);worldP.y+=free*.161*sin(sec*.661+worldP.x*.893);worldP.z+=free*.119*sin(sec*.578+worldP.y*1.52);');
 const steelCable=0x7e84a5;
 const ribbons=[
   [-10.8,9.71,3.46,7.89,-5.93,1.766,1.651,.41,0xc3ecef],
   [-9.7,11.3,8.42,3.27,-3.67,1.31,1.49,2.67,0xf9dbe3],
   [-11.3,10.3,6.938,6.83,-.12,1.623,1.397,4.385,0xfff6da]
 ];
 for(const [i,[x1,x2,y1,y2,z,d,width,shift,col]] of ribbons.entries()){
   const span=(u,v)=>{
     const a=u*PI*2+shift,m=(v-.5)*width;
     const r=1.032*cos(a+.734)+.54;
     const x=x1+(x2-x1)*u;
     const y=y1+(y2-y1)*u+.95*sin(a)-.48*cos(1.65*a)+.431*sin(PI*u);
     return V(x,y+m*cos(r)+.06*sin(24*v+.88*a),z+d*cos(a)+m*sin(r)+.093*sin(21*v+.52*a))
   };
   shell(span,134,52,col,silk);
   for(let v of [0,1]){
     arc('seam'+i+v,V(),u=>span(u,v),.016,cream,3,Q(),126);
     for(const u of [0,.237,.51,.762,1]){
       const p=span(u,v);
       tube(p,V(p.x,14.477,p.z),.009,steelCable,1,6);
       ball(p,.043,gold,1)
     }
   }
   for(let u of [0,1])tube(span(u,0),span(u,1),.036,silver,1);
 }
 // Flying trusses, suspension bridles, line arrays and motorised luminaires.
 for(let z of [-6.92,-1.042,3.88]){
   let y=z===3.88?7.68:8.67;
   gantry(V(-13.48,y,z),V(13.48,y,z),.396,0x858eab);
   // The central batten carries the fixed downlights between the two lower chords.
   tube(V(-13.48,y-.198,z),V(13.48,y-.198,z),.033,iron,1);
   for(let i=-4;i<=4;i++){
     const x=i*3.179;
     for(const h of [y-.198,y+.198])tube(V(x,h,z-.198),V(x,h,z+.198),.032,iron,1);
     tube(V(x,y+.198,z),V(x,14.6,z),.02,marine,1);
     box(x,y+.296,z,.131,.256,.137,marine,1);
   }
   for(let j=-12;j<=12;j++){
     let x=j*1.033;
     drum(x,y-.332,z,.129,.272,silver,1);
     drum(x,y-.483,z,.121,.041,cream,3);
     glow(V(x,y-.527,z),1.728,j%3===0?cream:ice,.689)
   }
 }
 for(let s of halves){
   for(let m=0;m<2;m++)tube(V(s*8.14,7.22,-2.728),V(s*8.14,8.673,m?-1.042:-6.92),.021,marine,1);
   arraySpeaker(8.14*s,6.761,-2.728,8,-s*.31);
   spot(V(s*6.698,8.472,-6.92),V(s*2.27,0,-1.18),s===1?ice:lilac,1.77,1.05,1.41,s,.278,.91);
   spot(V(s*3.611,8.472,-1.042),V(s*.68,0,.1),s===1?0xffe6cc:ice,2.71,.663,1.04,-s,.201,.916);
   spot(V(s*1.523,8.472,-6.92),V(s*5.4,.951,-5.399),cream,1.789,.839,1.18,s+.579,.202,.85);
 }
 // Fans of narrow beams launch from visible uplights on the rear riser.
 const bank=k.root.userData;
 const id=bank.lampGains.length;
 bank.lampGains.push(1);bank.lightLabels.push('背板燈');
 const size=.76,baseHeight=.328;
 const haze={value:1},baseTint=k.rgb(ice).toArray(),paint=[];
 const beamGeo=geom('upBeam',()=>new T.CylinderGeometry(.746,.079,6.7,22,1,true).translate(0,3.35,0));
 const haloGeo=geom('backHalo',()=>new T.PlaneGeometry(1.08,1.08));
 const add={transparent:true,depthWrite:false,blending:T.AdditiveBlending};
 const row=[];
 for(let j=-4;j<=4;j++){
   const x=j*1.51,z=rearEdge(x)+.369;
   drum(x,.95+baseHeight/2,z,.177,baseHeight,marine,1,20);
   const pivot=V(x,.95+baseHeight+.269*size,z);
   const head={...k.movingHead(pivot,size,false,ice),kind:'back',power:0};
   row.push(head);bank.specialFixtures.push(head);
   const {rotor,lensOffset,faceMat,origin,dir}=head;
   const {colour,pulse}=faceMat.uniforms;
   backOrigins.value.push(origin);backAxes.value.push(dir);backTints.value.push(colour.value);
   const cone=new T.Mesh(beamGeo,shader(HazeWall.clear+`
     uniform vec3 colour;
     uniform float pulse,haze;
     void main(){
       float facing=abs(dot(normalize(norm),normalize(cameraPosition-worldP)));
       float a=facing*facing*(1.-smoothstep(.0,.94,st.y));
       gl_FragColor=vec4(colour,a*.245*pulse*haze*hazeClear(worldP)*hazeSmoke(worldP)*smoothstep(.4,5.2,distance(cameraPosition,worldP)));
     }`,{colour,pulse,haze,...HazeWall.uniforms},{...add,side:T.FrontSide}));
   const halo=new T.Mesh(haloGeo,new T.ShaderMaterial({
     ...add,uniforms:{colour,pulse},
     vertexShader:`varying vec2 u;
       void main(){
         vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
         p.xy+=position.xy;u=uv;gl_Position=projectionMatrix*p;
       }`,
     fragmentShader:`varying vec2 u;uniform vec3 colour;uniform float pulse;
       void main(){
         vec2 d=u-.5;
         float r=dot(d,d);
         gl_FragColor=vec4(colour,pulse*(.46*exp(-r*64.)+.18*exp(-r*19.)));
       }`
   }));
   cone.position.y=halo.position.y=lensOffset;
   rotor.add(cone,halo);
 }
 const axis=V();
 k.hooks.push((t,lvl,c)=>{
   const feed=c?.ld&&window.LiveVJ?.feed(t,c);
   vjMap.value=feed||null;
   vjPower.value=feed?(c.sec==='chorus'||c.sec==='interlude'||c.ld.hard?1:.89):0;
   if(feed){
     const primary=c.ld.hard?[1,1,1]:c.ld.left;
     vjA.value.fromArray(primary);
     vjB.value.fromArray(c.ld.hard?primary:c.ld.right)
   }
   // Follow the musical spread on the curved LED wall, never the downstage target.
   const a=c?.choreo,phase=a?.phase??t*.38,swing=c?.spread??1;
   const focus=a?.mode==='pre_chorus'?a.focusWeight:a?.mode==='chorus'?1-a.fanOut:0;
   const sweep=swing*sin(phase),lift=swing*cos(phase*.5);
   const spread=a?.still?1:1.09+.102*sweep-.30*focus;
   const level=c?.group(0,true)??1;
   haze.value=c?.haze??1;
   for(const [i,head] of row.entries()){
     const {pivot,faceMat}=head;
     const turn=a?.turn?.(pivot)??1,x=pivot.x*(1+(spread-1)*turn);
     const z=-9.465+7.28*(1-Math.sqrt(1-(x/10.42)**2));
     axis.set(x,3.28+.228*abs(x)+.28*lift*turn,z).sub(pivot).normalize();
     head.point(axis);
     const hard=c?.ld?.hard,off=c?.ld?.effect==='magentaOutro'||hard&&c.ld.effect!=='strobeFreeze';
     backGain.value[i]=off?0:bank.lampGains[id]*(c?.arena?.wings??1)*(c?.ld?.level(level,pivot)??level);
     head.power=k.U.showLight.value*backGain.value[i];
     faceMat.uniforms.pulse.value=head.power;
     faceMat.uniforms.colour.value.fromArray(c?c.color(Object.assign(paint,baseTint),pivot.x):baseTint);
   }
 });
 // Curved side risers and downstage uplights.
 for(let s of halves)for(let i=0;i<7;i++){
   const x=s*(2.94+i*.781),z=-2.942+.031*x*x+.512*sin(x*.543);
   drum(x,.057,z,.174,.12,marine,1);
   for(let v of halves)box(x+v*.126,.16,z,.038,.171,.066,silver,1);
   tube(V(x,.147,z-.118),V(x,.315,z+.046),.116,pearl,1,18);
   tube(V(x,.308,z+.036),V(x,.323,z+.057),.107,i%3===0?cream:ice,3,18);
   glow(V(x,.35,z+.078),1.64,i%3===0?cream:ice,.856);
   foot(x,0,z,.729,.632,.61)
 }
 drums(-4.57,.95,-5.372,.262,0xb9b3d6);
 amp(-6.419,.95,-4.517,.32,0x595d7d);
 amp(6.251,.95,-4.19,-.292,0x595d7d);
 // Electric piano on a tubular twin-post cradle, sustain pedal and signal cable.
 const keyX=4.532,keyZ=-5.2;
 for(let j of halves)foot(keyX+.69*j,.95,keyZ,.642,.943,.72);
 cable([V(5.419,2.039,keyZ),V(5.57,1.767,keyZ),V(5.344,.98,keyZ),V(5.841,.961,keyZ-.58),V(6.217,.964,-5.081),V(6.2,1.161,-4.18)],.012);
 cable([V(4.532,1.008,-5.64),V(4.636,.966,-5.352),V(5.102,.976,-5.12),V(5.159,1.91,keyZ)],.009);
 // Low wedge monitors. The grille leans towards the vocalist; the
 // connector plate faces outwards and the cable runs to a recessed floor box.
 const side=new T.Shape();
 side.moveTo(-.28,.016);side.lineTo(.26,.016);side.lineTo(.264,.18);
 side.lineTo(.046,.321);side.lineTo(-.28,.102);side.closePath();
 const wedge=new T.ExtrudeGeometry(side,{depth:.716,bevelSize:.01,bevelThickness:.01,bevelSegments:3}).translate(0,0,-.358);
 const mesh=shader(`void main(){
    vec2 p=st*vec2(48.,19.),w=fwidth(p);
    float a=(1.-smoothstep(.27,.92,max(w.x,w.y)))*cos(p.x*6.283)*cos(p.y*6.283);
    float woofer=exp(-sq(length((st-.5)*vec2(1.,.51))*4.));
    gl_FragColor=vec4(ink*(.85-.29*woofer-.22*a),1.);
 }`);
 for(let s of halves){
    const x=s*2.64,z=.681,a=s*.22;
    const rot=Q(0,a),at=(u,v,w)=>V(u,v,w).applyQuaternion(rot).add(V(x,0,z));
    place(wedge,V(x,0,z),unit,Q(0,a-PI/2),night);
    place(geom('screen',()=>new T.PlaneGeometry()),at(0,.225,-.124),V(.683,.388,1),Q(.982,a),0x414466,mesh);
    place(geom('box'),at(0,.257,.164),V(.545,.011,.184),Q(.575,a),0x5d617c,0);
    const socket=V(x+s*.913,.008,z-.164);
    place(geom('box'),socket,V(.26,.017,.184),rot,marine);
    cable([at(.231*s,.119,.29),at(.307*s,.042,.365),at(.474*s,.017,.424),at(.779*s,.017,.31),socket.clone().add(V(0,.024,0))],.009);
    foot(x,0,z,1.41,1.06,.77)
 }
});
