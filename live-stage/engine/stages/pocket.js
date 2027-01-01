'use strict';
LiveStages.add('pocket',k=>{
 const {T,V,Q,PI,tau,cos,sin,pow,abs,rand,halves,mood,shader,geom,place,box,ring,drum,ball,tube,shell,cable,foot,glow,reflectedPatch,glowGroup,hooks,U}=k;
 const {profile,arc,wind}=atelierKit(k);
 const mint=0x5fcbb7,duck=0x248e8c,melon=0xfc7555,coral=0xe64e40,cream=0xffe6b6,white=0xfff3d9,peach=0xffba8a,mustard=0xffaf36,navy=0x2e2940,violet=0x635176,brass=0xe9b872,slate=0x415367;
 mood(0xbda8a9,0xffdd9c,0xffc397,V(-6,9,4));
 const unit=V(1,1,1);
 // Moulded ABS with a continuous bevel, including the backs visible from the sides.
 function round(p,w,h,d,r,c,f=0,q=Q()){
   const g=geom('case'+[w,h,d,r].join('/'),()=>{
     const path=new T.Shape(),b=Math.min(.038,d*.24,r*.364);
     const x=w*.5-b,y=h*.5-b,t=r-b;
     path.moveTo(-x+t,-y);path.lineTo(x-t,-y);path.quadraticCurveTo(x,-y,x,-y+t);
     path.lineTo(x,y-t);path.quadraticCurveTo(x,y,x-t,y);path.lineTo(-x+t,y);path.quadraticCurveTo(-x,y,-x,y-t);
     path.lineTo(-x,-y+t);path.quadraticCurveTo(-x,-y,-x+t,-y);
     return new T.ExtrudeGeometry(path,{depth:d-2*b,bevelSize:b,bevelThickness:b,bevelSegments:3,curveSegments:6}).translate(0,0,-d*.5+b)
   });
   place(g,p,unit,q,c,f)
 }
 // Local printed artwork for the paper inserts. Mipmaps keep type and
 // calibration ticks stable as the camera moves past them.
 function print(key,ratio,draw){
   const canvas=document.createElement('canvas');
   canvas.width=1024;canvas.height=Math.round(1024/ratio);
   const ctx=canvas.getContext('2d');
   ctx.scale(1.024,1.024);
   const say=(s,x,y,size,color,font='800',align='left')=>{
     ctx.fillStyle=color;ctx.font=font+' '+size+'px Arial, sans-serif';ctx.textAlign=align;ctx.fillText(s,x,y)
   };
   draw(ctx,say,1000/ratio);
   const map=new T.CanvasTexture(canvas);map.anisotropy=4;
   const mat=shader(`uniform sampler2D artwork;
    void main(){vec4 c=texture2D(artwork,st);if(c.a<.41)discard;
      gl_FragColor=vec4(c.rgb*(.957+.043*noise(428.*st)),1.);}`,{artwork:{value:map}});
   mat.addEventListener('dispose',()=>map.dispose());
   return (p,w,h,q=Q())=>place(geom('sticker',()=>new T.PlaneGeometry()),p,V(w,h,1),q,white,mat)
 }
 function frontDisk(x,y,z,r,d,col,f=0,n=42){tube(V(x,y,z-d*.5),V(x,y,z+d*.5),r,col,f,n)}
 const sun=shader(`void main(){
   float a=smoothstep(.06,.82,st.y+.14*noise(st*8.));
   vec3 c=mix(vec3(1.,.929,.714),vec3(.352,.798,.963),a);
   float clouds=fbm(st*vec2(4.9,11.7)+sec*.013);
   c=mix(c,vec3(1.,.978,.894),.95*smoothstep(.44,.614,clouds));
   gl_FragColor=vec4(c,1.);
 }`);
 // Oversized desk, window recess, linen curtains and shelving.
 const desk=-1.128;
 box(0,desk-.33,0,40,.66,31,0xe69554,5);
 box(0,8,-14.07,45,22,.57,0xf5ab77,2);
 for(let s of halves)box(s*16,8,-3,.64,22,33,0xf1c593,0);
 place(new T.PlaneGeometry(13.52,11.27),V(-5.54,7.75,-13.693),unit,Q(),white,sun);
 for(let j=-2;j<=2;j++)box(-5.54+j*3.38,7.75,-13.578,.148,11.561,.231,cream,0);
 for(let y of [2.167,7.02,13.4])box(-5.54,y,-13.518,13.647,.184,.33,white,0);
 box(-5.54,2.042,-13.24,14.26,.281,1.,cream,0);
 const linen=wind(shader(`void main(){
   float a=abs(normalize(norm).z);
   float line=1.-smoothstep(.004,.014,abs(st.y-.045));
   gl_FragColor=vec4(vec3(1.,.863,.756)*(.8+.2*a)-vec3(.07,.12,.14)*line,.62+.26*(1.-a));
 }`,{},{transparent:true,depthWrite:false,forceSinglePass:true}),
 'float w=1.-st.y;worldP.x+=.288*w*sin(.85*sec+worldP.y*.71);worldP.z+=.357*w*cos(.764*sec+st.x*3.66);');
 for(let s of halves)shell((u,v)=>V(-5.54+s*(6.98-3.08*u-.473*sin(4.32*v)),1.53+v*12.74+.146*sin(22*u),-12.52+.283*cos(31*u)),86,28,white,linen);
 for(let j=0;j<3;j++){
   const y=1.223+3.57*j;
   box(8.137,y,-12.34,12.78,.28,2.83,0xc97c4b,2);
   for(let i=0;i<16;i++){
     let h=1.64+rand()*1.562,x=2.823+.712*i;
     const c=[duck,coral,white,mustard,mint,violet][(i+2*j)%6];
     box(x,y+.14+h*.5,-12.33,.604,h,1.91,c,0);
     for(let n of [0,1])box(x,y+.42+n*.178,-11.36,.595,.043,.05,cream);
     box(x,y+h-.543,-11.348,.35,.746,.046,0xffe4ba)
   }
 }
 for(let s of halves)box(8.137+s*6.421,5.41,-12.336,.257,13.88,2.916,0xb56c49,2);
 // Rounded mint plinth, suspension feet, brushed spindle and a floating record.
 for(let i of halves)for(let j of halves){
   let x=4.601*i,z=3.66*j-.174;
   drum(x,desk+.098,z,.257,.193,navy,6);foot(x,desk,z,1.519,1.154,.77)
 }
 round(V(0,-.646,-.183),10.69,9.21,.629,.496,duck,6,Q(-PI/2));
 round(V(0,-.385,-.183),10.722,9.242,.144,.516,brass,1,Q(-PI/2));
 round(V(0,-.271,-.183),10.681,9.20,.184,.502,mint,6,Q(-PI/2));
 foot(0,desk,0,16.9,13.9,.76);
 drum(0,-.154,0,4.294,.112,navy,1,132);
 for(let y of [-.169,-.123])ring(V(0,y,0),4.28,.024,white,1,Q(PI/2),162);
 const vinyl=shader(`
 void main(){
   vec2 p=worldP.xz;
   float r=length(p),a=atan(p.y,p.x);
   float t=sec*1.116;
   float dr=fwidth(r);
   float fan=pow(abs(cos(a+.73)),14.)*.72+pow(abs(cos(a-1.17)),17.)*.316;
   float line=sin(r*231.)*(1.-smoothstep(.008,.029,dr));
   float track=1.-smoothstep(.002,.026+fwidth(r),abs(fract(2.38*r)-.5));
   vec3 c=mix(vec3(.092,.079,.146),vec3(.252,.268,.372),fan);
   c+=vec3(.176,.156,.169)*(fan*.426*line+track*.52);
   c+=vec3(.076,.061,.065)*noise(vec2(33.*cos(a+t),126.*r));
   c+=vec3(.061,.12,.193)*exp(-sq((p.x-p.y-2.21)*1.489));
   c+=src[0].w*vec3(.18,.122,.067)*exp(-.31*dot(p+vec2(1.2,.55),p+vec2(1.2,.55)));
   c=esDeck(c,worldP,.23,.94);
   float f=sin(a+t),b=cos(a+t);
   if(r<2.014){
     c=mix(vec3(1.,.489,.296),vec3(.986,.682,.339),.5+.5*b);
     c=mix(c,vec3(.99,.918,.784),1.-smoothstep(.006,.026+.6*dr,abs(r-1.951)));
     if(r<1.87&&r>1.58&&b>.027&&b<.118&&f>.0)c=vec3(.196,.388,.396);
     if(r<1.853&&r>1.69&&f<.0&&abs(b)<.32)c=vec3(1.,.912,.721);
   }
   gl_FragColor=vec4(c,1.);
 }`);
 drum(0,-.089,0,4.153,.062,navy,vinyl,192);
 foot(0,-.176,0,10.942,10.941,.77);
 drum(0,-.042,0,1.473,.081,brass,1,112);
 ring(V(0,-.008,0),1.451,.011,mustard,3,Q(PI/2),132);
 const badge=shader(`void main(){
   vec2 p=worldP.xz;
   vec3 c=mix(vec3(.975,.759,.508),vec3(.985,.914,.709),smoothstep(-1.3,.7,p.x));
   c*=(.81+.04*noise(p*136.))+.17*src[0].w;
   c*=1.-singer*(.78*exp(-dot(p*vec2(12.,38.),p))+.154*exp(-dot(p*vec2(3.,4.),p)));
   gl_FragColor=vec4(c,1.);
 }`);
 drum(0,-.004,0,1.412,.008,white,badge,116);
 // Counterweight, cueing lift, bent arm, cartridge and controls.
 drum(4.397,.067,-2.78,.485,.464,navy,6);
 for(let y of [.261,.417,.574])drum(4.397,y,-2.78,.317,.137,brass,1);
 const tone=[V(4.762,.591,-3.853),V(4.397,.586,-2.78),V(4.082,.536,-1.14),V(3.81,.426,-.23),V(3.282,.297,.394)];
 place(new T.TubeGeometry(new T.CatmullRomCurve3(tone),53,.075,18,false),V(),unit,Q(),0xf6cd91,1);
 tube(tone[0],tone[0].clone().lerp(tone[1],.524),.234,navy,6,32);
 round(V(3.228,.248,.544),.371,.239,.754,.075,coral,6,Q(.126,-.638,0));
 tube(V(3.091,.191,.739),V(3.057,-.052,.821),.032,navy,1);
 for(let j=0;j<3;j++){
   const x=4.584,z=1.931+.615*j;
   drum(x,-.08,z,.227,.189,navy,6);drum(x,.023,z,.19,.088,j?cream:melon,0);
   if(!j)glow(V(x,.163,z),1.031,melon,.413)
 }
 // Tape machine: enamel fascia, physical hubs, window and level meters.
 const z0=-7.813;
 round(V(0,2.273,z0),9.556,6.308,2.224,.462,melon,6);
 round(V(0,2.282,-6.651),9.221,6.036,.197,.386,cream,0);
 round(V(0,2.604,-6.481),8.451,4.633,.233,.289,navy,6);
 round(V(0,2.618,-6.322),8.213,4.365,.112,.236,coral,6);
 for(let s of halves){
   round(V(s*3.685,-.951,z0),1.142,.352,1.732,.112,navy,6);
   for(let j of halves){
     const x=s*3.817,y=2.587+j*1.856;
     frontDisk(x,y,-6.239,.113,.098,brass,1,16);box(x,y,-6.18,.156,.028,.021,navy,0,Q(0,0,.59))
   }
 }
 foot(0,desk,z0,12.6,4.86,.82);
 const insert=print('label',7.095/2.846,(c,say,h)=>{
   c.fillStyle='#fff0c9';c.fillRect(0,0,1000,h);
   for(let j=0;j<4;j++){c.fillStyle=['#ffb645','#fb8161','#cf4150','#217c80'][j];c.fillRect(0,h-18*(j+1),1000,18)}
   c.fillStyle='#283449';c.fillRect(27,19,73,70);
   say('A',63,75,58,'#ffefbf','900','center');
   say('Pocket Radio',125,73,65,'#293148','italic 900');
   say('STEREO    /    90',964,61,36,'#293148','900','right');
   c.fillStyle='#aa7542';c.fillRect(125,88,841,3)
 });
 round(V(0,2.97,-6.239),7.444,3.072,.091,.19,cream,0);
 insert(V(0,2.981,-6.179),7.095,2.846);
 round(V(0,2.856,-6.109),5.769,1.549,.121,.639,navy,0);
 const tape=shader(`void main(){
   vec2 p=st-.5;float r=length(p);
   float a=atan(p.y,p.x)+sec*(.82+.36*ink.r);
   float g=fract(a*.95493+.5);
   float holes=smoothstep(.14,.17,r)*(1.-smoothstep(.238,.252,r))*(1.-smoothstep(.18,.23,abs(g-.5)));
   float notch=smoothstep(.086,.096,r)*(1.-smoothstep(.112,.136,r))*step(.3,g);
   vec3 c=mix(vec3(.14,.09,.121),vec3(.937,.821,.598),1.-smoothstep(.268,.284,r));
   c=mix(c,vec3(.167,.129,.174),max(holes,notch));
   c+=.112*exp(-sq((r-.337)*31.))*step(.3,ink.r);
   c+=.18*exp(-sq((p.x+.37*p.y+.21)*17.));
   gl_FragColor=vec4(c,1.);
 }`);
 for(let s of halves){
   frontDisk(s*1.811,2.859,-6.029,.687,.089,duck,6);
   place(geom('spool',()=>new T.CircleGeometry(.661,64)),V(s*1.811,2.859,-5.969),unit,Q(),s>0?0xfac152:0x256569,tape);
   frontDisk(s*1.811,2.859,-5.93,.069,.091,navy,1,6)
 }
 round(V(0,2.859,-6.008),1.833,.704,.093,.113,0x8ba8a2,0);
 for(let j=-4;j<=4;j++)box(j*.184,2.863,-5.953,.024,j%2?.166:.339,.018,navy);
 for(let j=0;j<7;j++){
   const x=(j-3)*.957;
   round(V(x,-.207,-6.327),.861,.406,.528,.079,j===0?coral:j===6?mustard:navy,6);
   // Individually modelled transport symbols are on the Blender key caps.
 }
 for(let s of halves){
   for(let i=0;i<2;i++)frontDisk(s*(2.041+i*.673),.962,-6.246,.159,.134,navy,1,24);
   box(s*2.391,.941,-6.144,1.122,.048,.043,brass,1)
 }
 const meter=shader(`void main(){
   int i=int(st.x*22.);float u=fract(st.x*22.);
   float l=.33+.491*level+.066*sin(4.5*sec)+.073*sin(2.7*sec+ink.x*5.);
   vec3 c=float(i)<l*22.?mix(vec3(.373,1.,.828),vec3(1.,.269,.149),smoothstep(12.,16.,float(i))):vec3(.237,.328,.326);
   gl_FragColor=vec4(u<.24?vec3(.13,.126,.174):c,1.);
 }`);
 round(V(0,.964,-6.221),2.391,.521,.147,.078,navy);
 for(let s of halves)place(geom('meter',()=>new T.PlaneGeometry()),V(0,.971+s*.104,-6.129),V(2.18,.118,1),Q(),s>0?coral:duck,meter);
 // Matching bookshelf speakers, flexible surrounds and pulsing woofer cones.
 const capMat=shader(`void main(){
   vec3 n=normalize(norm);
   float v=sat(dot(n,normalize(vec3(-.518,.614,.56))));
   vec3 c=mix(vec3(.67,.291,.092),vec3(1.,.734,.346),v);
   gl_FragColor=vec4(c+vec3(.38,.437,.356)*pow(max(0.,v),32.),1.);
 }`);
 for(let s of halves){
   const x=s*6.583,z=-7.622;
   round(V(x,1.794,z),3.274,5.813,2.868,.178,0xbd6740,2);
   round(V(x,1.798,z+1.467),3.014,5.524,.124,.176,duck,6);
   for(let [h,r] of [[3.33,.811],[.783,1.344]]){
     const p=V(x,h,z+1.568);
     frontDisk(x,h,p.z,r,.135,navy,6);
     ring(V(x,h,p.z+.069),r*.952,.039,cream,0,Q(),56);
     ring(V(x,h,p.z+.103),r*.777,.088,0x59465a,6,Q(),54);
     const cone=new T.Mesh(geom('cone'+r,()=>new T.CylinderGeometry(r*.314,r*.738,.158,48,1,true).rotateX(PI/2)),new T.MeshBasicMaterial({color:k.rgb(0x393248),side:T.DoubleSide}));
     cone.position.set(x,h,p.z+.121);glowGroup.add(cone);
     const button=new T.Mesh(geom('speaker cap',()=>new T.SphereGeometry(1,24,14)),capMat);
     button.position.set(x,h,p.z+.204);button.scale.set(r*.33,r*.33,r*.15);glowGroup.add(button);
     hooks.push((t,l)=>{const excursion=(.024+.079*l)*sin(t*16.77);cone.position.z=p.z+.121+excursion;button.position.z=p.z+.193+excursion});
     for(let j=0;j<8;j++)frontDisk(x+.889*r*sin(PI*j/4),h+.889*r*cos(PI*j/4),p.z+.087,.038,.058,brass,1,6)
   }
   foot(x,desk,z,4.992,4.278,.839)
 }
 // Bent brass arm with an enamel shade; the key light originates at its diffuser.
 const lamp=[V(-6.98,-.74,-2.137),V(-7.37,2.82,-2.604),V(-6.67,6.061,-2.1),V(-4.077,6.439,-1.966),V(-3.546,5.624,-1.951)];
 profile('reading lamp',V(-6.98,desk,-2.137),[[0,.413],[.346,.412],[1.047,.262],[1.164,.095],[1.16,.008]],mustard,6);
 place(new T.TubeGeometry(new T.CatmullRomCurve3(lamp),72,.112,16,false),V(),unit,Q(),brass,1);
 for(let p of [lamp[0],lamp[2],lamp[4]])ball(p,.208,duck,6);
 const shade=Q(.124,0,.603),lampTop=lamp[4];
 profile('enamel',lampTop,[[.01,.087],[.3,.076],[.34,-.344],[.636,-.444],[.888,-.778],[1.061,-1.234],[1.067,-1.319],[.978,-1.333],[.005,-1.21]],mustard,6,shade);
 const bulb=V(0,-1.346,0).applyQuaternion(shade).add(lampTop);
 const gains=k.root.userData.lampGains=[1,1],drive={value:1};
 k.root.userData.lightLabels=['閱讀燈','窗光'];
 const lens=shader('uniform float power;void main(){gl_FragColor=vec4(ink*(.08+power*1.18),1.);}',{power:drive});
 tube(bulb,V(0,-1.405,0).applyQuaternion(shade).add(lampTop),.981,white,lens,54);
 k.fixtureGlow(bulb.clone().add(V(.085,-.181,.472)),5.72,0xffcf6b,drive);
 const ambient=U.skylight.value.clone(),day=U.keylight.value.clone();
 hooks.push((t,lvl)=>{
   const f=drive.value=gains[0]*U.showLight.value*(.87+.036*cos(.66*t)+.14*lvl);
   U.src.value[0].set(bulb.x,bulb.y,bulb.z,f);
   U.dest.value[0].set(-1.3,-.18,-.64,2.77);
   U.lightCol.value[0].set(.93,.61,.24);
   U.skylight.value.copy(ambient).multiplyScalar(.58+.42*gains[1]);
   U.keylight.value.copy(day).multiplyScalar(.19+.81*gains[1]);
 })
 foot(-6.98,desk,-2.137,3.77,3.41,.81);
 // The vinyl receives a moving pool from the actual diffuser above.
 // Hand-drawn paper inserts clipped above the cassette and on the notebook.
 const card=print('sunny',.812,(c,say,h)=>{
   c.fillStyle='#ffefcf';c.fillRect(0,0,1000,h);
   c.fillStyle='#70d8dc';c.fillRect(61,61,878,860);
   c.fillStyle='#ffe17a';c.beginPath();c.arc(636,321,163,0,tau);c.fill();
   for(let j=0;j<2;j++){
     c.fillStyle=j?'#216a77':'#369690';c.beginPath();c.moveTo(61,919);
     for(let i=61;i<=939;i++)c.lineTo(i,553+187*j+92*cos(i/164+2.4*j));c.lineTo(939,918);c.fill()
   }
   say('slow days',508,1108,131,'#523c46','italic 700','center')
 });
 const note=print('music',1,(c,say)=>{
   c.fillStyle='#ffdb6e';c.fillRect(0,0,1000,1000);c.strokeStyle='#67424a';c.lineWidth=36;
   c.beginPath();c.moveTo(329,695);c.lineTo(329,276);c.lineTo(777,168);c.lineTo(777,601);c.stroke();
   for(let i=0;i<2;i++){c.beginPath();c.ellipse(224+448*i,717-97*i,131,97,-.297,0,tau);c.fillStyle='#67424a';c.fill()}
 });
 for(let j=0;j<4;j++){
   let h=.364,x=7.326+.092*cos(j*3.),z=-1.37,y=desk+.25+j*.5;
   const a=-.276+j*.084,rot=Q(-PI/2,a);
   round(V(x,y,z),3.011,3.83,h,.078,cream,0,rot);
   for(let s of halves)round(V(x,y+s*(h*.5+.034),z),3.136,3.913,.068,.077,[melon,navy,mustard,duck][j],6,rot);
   const p=V(1.513,0,0).applyQuaternion(Q(0,a)).add(V(x,y,z));
   box(p.x,p.y,p.z,.089,h+.134,3.904,[melon,navy,mustard,duck][j],0,a)
 }
 foot(6.91,desk,-1.37,5.468,5.32,.74);
 const photoQ=Q(-.168,-.149,-.106);
 const center=V(6.237,1.961,-2.398);
 const pos=(u,v,w)=>V(u,v,w).applyQuaternion(photoQ).add(center);
 round(center,1.66,2.041,.041,.039,white,0,photoQ);
 card(pos(0,0,.022),1.654,2.039,photoQ);
 const post=pos(.112,.948,-.066);
 box(post.x,post.y,post.z,.613,.199,.189,melon,0,photoQ);
 tube(V(post.x,.886,post.z-.16),post,.049,brass,1);
 drum(post.x,.942,post.z-.16,.242,.141,navy,6);
 const mug=V(7.511,.826,-1.842);
 foot(7.511,.875,-1.842,2.02,2.01,.49);
 profile('mug',mug,[[.01,.043],[.701,.046],[.871,.206],[.93,1.848],[.91,1.916],[.812,1.916],[.754,.228],[.01,.189]],coral,6);
 arc('handle',mug,v=>V(.8+.773*sin(PI*v),.974+.589*cos(PI*v),0),.149,coral,6);
 for(let i=0;i<5;i++){
   const base=mug.clone().add(V(.266*(i-2),.354,.175*(i%2))),dir=V(.14*(i-2),3.181+rand(),(rand()-.5)*.545);
   const top=base.clone().add(dir);
   tube(base,top,.152,[mustard,mint,violet,white,melon][i],0,6);
   tube(top,top.clone().addScaledVector(dir,.102),.152,cream,2,6,.12);
   tube(top.clone().addScaledVector(dir,.088),top.clone().addScaledVector(dir,.11),.036,navy,0,6,.16)
 }
 note(V(7.511,1.854,-.911),.987,.987,Q(-.02,0,.167));
 for(let i=0;i<3;i++){
    const p=V(-6.71+i*.341,desk+.156,1.022);
    const axis=V(-.117+.162*i,0,1).normalize(),u=p.clone().addScaledVector(axis,3.84);
    tube(p,u,.141,[violet,mustard,melon][i],0,6);
    tube(u,u.clone().addScaledVector(axis,.416),.141,cream,2,6,.094)
 }
 for(let [x,z,c] of [[-3.839,2.799,cream],[-4.621,2.799,coral]]){
    drum(x,-.12,z,.319,.117,navy,1,24);
    drum(x,-.039,z,.262,.113,c,6,32);
    box(x,.024,z-.08,.054,.011,.145,navy)
 }
 const motes=wind(shader(`void main(){
  gl_FragColor=vec4(ink,.67*exp(-sq(length(st-.5)*4.8)));
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true}),
 'worldP.x+=.33*sin(sec*.48+m[3].y);worldP.y+=.32*cos(sec*.4+m[3].z);');
 for(let i=0;i<263;i++){
   const d=.032+rand()*.082;
   place(geom('lint',()=>new T.PlaneGeometry()),V(rand()*13-7,rand()*8,-1.-rand()*9),V(d,d,1),Q(),cream,motes)
 }
});
