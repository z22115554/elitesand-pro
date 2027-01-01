'use strict';
LiveStages.add('shore',kit=>{
 const {T,root,studio,glowGroup,V,Q,Y,Z,halves,rand,PI,tau,cos,sin,sqrt,abs,pow,rgb,U,hooks,mat,mood,shader,place,geom,box,tube,drum,ball,ring,pipe,shell,cable,glow,spot,gantry,arraySpeaker,reflectedPatch,ink,iron,black,grille}=kit;
 const {foot}=kit;
 mood(0x78627b,0xffbf84,0xc76d77,V(-7,7,-9));
 const lemon=0xffd58f,flame=0xff884b,rose=0xff5372,sky=0x57c9fb,plum=0x3f243e,sand=0xf5cea0,ocean=0x27939e,scarlet=0xcb483a,carbon=0x181322;
 // Compress the sunset highlights only during a laser pass. Keep the
 // horizon independent of the beat-driven intensity of the moving heads.
 const exposure={value:0};
 hooks.push((t,en,c)=>{exposure.value=(c?.laser??0)*.46+(c?.dark??0)*.32});
 const outdoors=shader(`
 uniform float laserExposure;
 float hills(float x,float k){
   return .66*noise(vec2(x*8.,k))+.26*noise(vec2(x*19.,k))+.08*noise(vec2(x*53.,k));
 }
 void main(){
  vec3 d=normalize(worldP-cameraPosition);
  // The wrap sits in the wings, so the view towards the audience has no seam.
  float x=d.z>0.?2.6+atan(-d.x,d.z):atan(d.x,-d.z),y=d.y;
  float alt=y+.036;
  float offset=x+.244,skyHeight=smoothstep(-.03,.46,y);
  vec3 peach=vec3(1.,.55,.353);
  vec3 col=mix(peach,vec3(.868,.28,.398),smoothstep(-.031,.155,y));
  col=mix(col,vec3(.194,.101,.362),smoothstep(.069,.419,y));
  col=mix(col,vec3(.069,.116,.24),smoothstep(.39,.84,y));
  float cloud=fbm(vec2(7.71*x-sec*.023,31.*y));
  float high=fbm(vec2(x*4.4+sec*.021,y*19.+.312));
  float pockets=cloud*.46+high*.54;
  col=mix(col,mix(vec3(1.,.643,.431),vec3(.349,.166,.393),smoothstep(.47,.72,pockets)),smoothstep(.45,.632,pockets)*smoothstep(.0,.09,y)*.86);
  col+=.16*vec3(1.,.633,.41)*exp(-abs(pockets-.52)*29.);
  vec2 sun=vec2(offset,alt-.106);
  float dist=length(sun);
  col+=vec3(.498,.31,.139)*exp(-dist*6.4)+vec3(.638,.468,.314)*exp(-dist*17.);
  col=mix(col,vec3(1.,.982,.814),1.-smoothstep(.042,.043,dist));
  float far=.104*hills(x,3.)*smoothstep(.018,.36,abs(offset))-.035;
  float near=.159*hills(x,1.)*smoothstep(.21,.62,abs(offset))-.055;
  col=mix(col,vec3(.562,.289,.372)+.21*exp(-abs(offset)*7.),1.-smoothstep(far-.001,far+.001,y));
  col=mix(col,vec3(.275,.177,.321)+.195*exp(-abs(offset)*5.),1.-smoothstep(near-.001,near+.001,y));
  if(alt<.0){
    vec2 water=vec2(x*38.,alt*367.);
    float w=.57*noise(water+vec2(sec*.47,sec*.95))+.43*noise(water*1.77-vec2(sec*.41,sec*.6));
    col=mix(vec3(.715,.355,.376),vec3(.098,.103,.258),smoothstep(0.,.28,-alt))*(.79+.35*w);
    col+=vec3(.46,.288,.19)*exp(-abs(offset)*7.)+
      vec3(1.,.73,.31)*exp(-abs(offset+(w-.5)*.21)*27.)*smoothstep(.33,.76,w)*1.8;
  }
  vec3 shoulder=col/(1.+col*.83);
  float halo=(1.-smoothstep(.042,.043,dist))*.52+.19*exp(-dist*16.);
  vec3 sunset=shoulder*vec3(.67,.49,.71)+vec3(1.,.75,.45)*halo;
  gl_FragColor=vec4(mix(min(col,vec3(1.)),sunset,laserExposure),1.);
 }`,{laserExposure:exposure});
 outdoors.userData.skipBake=true;
 place(new T.SphereGeometry(85,72,48),V(),V(1,1,1),Q(),0xffffff,outdoors);
 // Timber deck on a steel substructure and a low guard behind the gear.
 box(0,-.193,-.685,21.4,.374,12.68,0xa56f5c,5);
 for(let x=-10;x<=10;x+=2){
   tube(V(x,-.24,-6.88),V(x,.755,-6.88),.024,iron,1);
   drum(x,.052,-6.88,.098,.09,black,1)
 }
 for(let y of [.055,.384,.754])tube(V(-10,y,-6.88),V(10,y,-6.88),.026,iron,1);
 // Festival roof. Curved suspended fabric is tensioned between two overhead spans.
 const fabric=shader(`
 void main(){
    float seam=1.-smoothstep(.012,.024,abs(fract(st.x*18.)-.5));
    vec3 sun=ink*(.52+.38*st.y+.24*pow(sin(3.14159*st.x),2.));
    sun*=.94+.07*noise(st*vec2(510.,80.))-.27*seam;
    gl_FragColor=vec4(sun,1.);
 }`);
 const canvas=shader(`
 void main(){
    vec3 p=worldP;vec2 uv=st;
    float k=pow(abs(2.*uv.x-1.),1.66);float wave=sin(uv.x*12.+uv.y*2.+sec*.57);
    vec3 col=ink*(.71+.145*wave+.16*k+.064*noise(p.xy*43.));
    float v=uv.y-.09*abs(uv.x-.5);
    float row=abs(fract(v*13.)-.5);
    float pattern=(1.-smoothstep(.036,.059,row))*(1.-smoothstep(.14,.15,min(v,1.-v)));
    vec2 point=vec2(uv.x-.5,(uv.y-.62)*3.6);
    float emblem=smoothstep(.19,.2,length(point))*(1.-smoothstep(.273,.28,length(point)));
    float beam=smoothstep(.307,.31,length(point))*(1.-smoothstep(.367,.378,length(point)))*step(.55,cos(16.*atan(point.y,point.x)));
    pattern=max(pattern,beam+emblem);
    col=mix(col,vec3(1.,.783,.503),.66*(max(pattern,step(.452,abs(uv.x-.5)))));
    gl_FragColor=vec4(col,1.);
 }`,{},{defines:{WIND:1}});
 for(let s of halves){
   for(let i=0;i<2;i++){
      let z=i?-5.67:1.13,x=(i?7.46:8.91)*s;
      gantry(V(x,0,z),V(x,7.74,z),.567,iron);
      for(let h of [.164,.316,6.27,7.109])box(x,h,z,.77,.114,.78,black,1);
      box(x,.18,z,.933,.36,.921,carbon);
      tube(V(x,6.1,z),V(x+s*1.33,0,z-1.313),.03,iron,1);
      box(x+s*1.324,.085,z-1.3,.47,.189,.47,ink);
      for(let k=0;k<13;k++){
        ball(V(x,k*.392+1.061,z+.309),.064,k%3===1?lemon:rose,3);
        glow(V(x,k*.392+1.061,z+.363),.681,k%3===1?lemon:rose,.68)
      }
   }
   gantry(V(s*7.46,7.18,-5.67),V(s*8.91,7.18,1.13),.48);
   gantry(V(s*7.46,6.29,-5.67),V(s*4.94,7.22,-5.67),.254);
   const flag=(u,v)=>V(s*(5.76+u*1.165),5.84-(1-v)*(4.29+.36*abs(u-.5)*2),-5.63);
   shell(flag,26,31,s<0?0xde4c50:0x178b9e,canvas);
   tube(flag(0,1),flag(1,1),.044,iron,1);
   for(let q of [0,1])tube(flag(q,1),flag(q,1).add(V(0,1.34,0)),.019,iron,1);
   for(let j=0;j<3;j++){
     const x=s*(1.66+j*2.16),z=-4.94;
     // Clear the full depth of the swallowtails (z=-5.44..-5.26), even at full tilt.
     // The outrigger hangs below the amber strip and is braced to the upper chord.
     tube(V(x,6.8,-5.95),V(x,6.8,z-.272),.036,iron,1);
     for(const side of halves){
       const grip=V(x+s*.268,6.93,-5.67+side*.28);
       tube(grip,V(x,6.8,grip.z),.029,iron,1);
       tube(grip.clone().add(V(-.044,0,0)),grip.clone().add(V(.044,0,0)),.058,carbon,1)
     }
     tube(V(x,7.49,-5.39),V(x,6.8,z+.236),.027,iron,1);
     spot(V(x,6.8,z),V(s*(.77+j*1.77),0,j===2?-1.61:-.44),[0xffcc80,0xff7698,0x77cdff][j],1.45,.93,.73,2.36*j+s*.39,.233)
   }
 }
 for(let i=0;i<2;i++){
   let z=i?-5.67:1.13,w=i?7.46:8.91;
   gantry(V(-w,7.21,z),V(w,7.21,z),.56);
   for(let j=-9;j<=9;j++){
     let x=j*.741;
     box(x,6.94,z+.221,.451,.086,.14,black,1);
     for(let k=-1;k<=1;k++)ball(V(x+.119*k,6.94,z+.292),.034,lemon,3);
     glow(V(x,6.94,z+.352),.95,flame,.66)
   }
 }
 for(let j=0;j<7;j++){
    const awning=(u,v)=>V((u+j-3.5)*(15.08+2.96*v)/7,7.33+1.33*sin(PI*v)-.36*sin(PI*u),-5.84+7.21*v);
    shell(awning,21,18,j%2?0xe89458:0xffdfaf,fabric);
    pipe(v=>awning(0,v),18,.03,iron,1)
 }
 // Suspended festoons and hand-built bulbs, not a background texture.
 function festoon(a,b,drop,n){
    const sag=u=>a.clone().lerp(b,u).add(V(0,-drop*4*u*(1-u),0));
    pipe(sag,64,.011,carbon,0);
    for(let i=1;i<n;i++){
       let p=sag(i/n),r=.056+(i%3===0?.014:0);
       tube(p,p.clone().add(V(0,-.119,0)),.012,black);
       drum(p.x,p.y-.119,p.z,.039,.07,carbon,1,10);
       p.y-=.19;ball(p,r,0xffedc4,3,1.27);
       glow(p.clone().add(V(0,0,.07)),r*22,lemon,.97)
    }
 }
 tube(V(0,5.02,-5.64),V(0,7.17,-5.64),.014,iron,1);
 for(let s of halves){
   festoon(V(s*7.46,6.91,-5.67),V(0,5.04,-5.64),1.386,19);
   festoon(V(s*7.46,6.91,-5.67),V(s*8.91,7.16,1.13),2.12,13);
   festoon(V(s*8.91,7.11,1.13),V(s*1.44,7.11,-5.67),.74,16);
   arraySpeaker(s*6.616,6.73,-4.26,6,-s*.173);
   gantry(V(s*6.62,7.13,-5.67),V(s*6.62,7.13,-4.17),.233);
   for(let j=0;j<4;j++){
     let x=s*(3.96+j*1.27),p=V(x,.188,-5.66);
     box(x,.063,p.z,.479,.12,.433,black);
     tube(p,p.clone().add(V(s*.056,.19,.105)),.147,carbon,1,16);
     ball(p.clone().add(V(s*.061,.19,.119)),.104,j%2?rose:lemon,3);
     glow(p.clone().add(V(0,.24,.194)),2.12,j%2?rose:flame,.93);
     reflectedPatch(x,-4.95,1.36,3.53,j%2?rose:flame,.28)
   }
 }
 // Backline. A deck with side returns, grounded trestles and a patterned rug.
 const bx=1.63,bz=-4.18,by=.476;
 box(bx,.24,bz,3.83,.46,2.58,carbon);
 box(bx,.444,bz,3.948,.061,2.647,iron,1);
 for(let s of halves)for(let j=0;j<3;j++){
   box(bx+s*(.61+j*.59),.216,bz+1.31,.043,.414,.037,iron,1);
   ball(V(bx+s*(.61+j*.59),.36,bz+1.335),.019,lemon,3)
 }
 foot(bx,0,bz,7.82,5.23,.825);
 const carpet=shader(`void main(){
  vec2 p=st-.5;
  float med=length(p*vec2(1.5,1.));
  float v=abs(sin(9.*atan(p.x,p.y)+med*12.));
  float rim=max(abs(p.x),abs(p.y));
  float pattern=step(.83,sin(med*106.+v*4.))+step(.67,cos(154.*rim))*step(.355,rim);
  gl_FragColor=vec4(mix(vec3(.19,.03,.075),vec3(.69,.25,.11),pattern*.71)*(.67+.34*hash(floor(st*550.))),1.);
 }`);
 box(bx,.48,bz,3.71,.01,2.47,0x702434,carpet);
 function leg(x,z,h,y=by){
   tube(V(x,y+.07,z),V(x,y+h,z),.019,iron,1);
   for(let j=0;j<3;j++){
     let a=j*tau/3,tip=V(x+.237*cos(a),y+.014,z+.237*sin(a));
     tube(tip,V(x,y+.235,z),.013,iron,1);ball(tip,.028,carbon)
   }
 }
 function shellDrum(x,y,z,R,D,angle,main=false){
    const centre=V(x,y,z),q=Q(angle),normal=Y.clone().applyQuaternion(q);
    const at=(u,h,w)=>V(u,h,w).applyQuaternion(q).add(centre);
    tube(at(0,-D/2,0),at(0,D/2,0),R,main?0xaf4435:0xcc593c,6,44);
    for(let s of halves){
       let p=at(0,s*D/2,0);
       ring(p,R+.01,.021,iron,1,Q(angle-PI/2));
       tube(p,p.clone().addScaledVector(normal,s*.015),R-.006,main?0x352e38:0xe2c6b6,0,40);
       for(let j=0;j<10;j++){
         let a=j*tau/10,u=cos(a)*(R+.019),w=sin(a)*(R+.019);
         tube(at(u,s*(D*.52),w),at(u,s*(D*.213),w),.014,0xc1bdbd,1);
         ball(at(u,s*D*.228,w),.022,iron,1)
       }
    }
    if(main){
      ring(at(0,D*.5+.019,0),R*.824,.005,sand,1,Q(angle-PI/2));
      const hole=at(.148,D*.5+.023,.157);
      ring(hole,.066,.008,iron,1,Q(angle-PI/2));
      tube(hole,hole.clone().add(V(0,0,.007)),.064,black,0,22);
      for(let s of halves)tube(at(s*R,-.07,.028),V(x+s*(R+.177),by,z+.149),.022,iron,1);
    }else tube(V(x,by,z),centre,.026,iron,1)
 }
 shellDrum(bx,by+.393,bz+.468,.398,.55,PI*.5,true);
 shellDrum(bx-.234,by+.974,bz+.352,.211,.219,-.363);
 shellDrum(bx+.234,by+.963,bz+.341,.217,.24,-.318);
 shellDrum(bx+.636,by+.601,bz+.016,.301,.417,.034);
 shellDrum(bx-.61,by+.685,bz+.156,.239,.174,-.076);
 for(let [x,z,h,r,k] of [[-1.031,.135,1.264,.329,-.14],[-.82,-.39,1.008,.237,-.07],[.535,-.465,1.55,.341,.13],[.984,.16,1.23,.402,.23]]){
    leg(bx+x,bz+z,h+.1);
    const pt=V(x+bx,h+by,bz+z),normal=Y.clone().applyQuaternion(Q(.09,0,k));
    tube(pt,pt.clone().addScaledVector(normal,.051),r,0xedb966,7,38,.175);
    ball(pt.clone().addScaledVector(normal,.056),.054,0xb77c28,1,.49);
    ball(pt.clone().addScaledVector(normal,.093),.022,black,1)
 }
 drum(bx,1.036,bz-.581,.234,.12,black,6);leg(bx,bz-.58,.554);
 foot(bx,by+.01,bz+.33,2.86,1.87,.883);
 // Guitar cabinets, cabinets' corner protectors, input jacks, valves and grille cloth.
 function amp(x,z,w,h){
   box(x,h/2,z,w,h,.56,carbon,6);
   box(x,h*.444,z+.281,w-.106,h*.77,.024,0x665459,grille);
   box(x,h-.1,z+.29,w-.12,.121,.029,0xad733e,1);
   for(let j=0;j<7;j++){
     let k=x+(j-3)*w*.102;
     tube(V(k,h-.11,z+.282),V(k,h-.11,z+.347),.023,0x201c20,1,10)
   }
   for(let s of halves)for(let k of halves)box(x+s*(w/2-.05),h*.5+k*(h/2-.047),z+.29,.099,.081,.04,iron,1);
   foot(x,0,z,2.01*w,1.24,.876);
   box(x,h+.035,z,.31,.055,.106,black)
 }
 amp(-4.66,-3.02,1.106,1.147);amp(-3.351,-3.14,1.15,.874);amp(4.76,-4.04,1.186,1.14);
 // Double-cutaway electric guitars: bent outlines, pickguards, tuning machines and strings.
 function guitar(x,z,colour,lean){
   const rot=Q(-.13,.079,lean);
   const point=(a,b,c)=>V(a,b,c).applyQuaternion(rot).add(V(x,.141,z));
   const gBox=(a,b,c,w,h,d,mat,f)=>place(geom('box',()=>new T.BoxGeometry()),point(a,b,c),V(w,h,d),rot,mat,f);
   const outline=new T.Shape();
   outline.moveTo(0,0);
   outline.bezierCurveTo(-.161,-.019,-.26,.118,-.175,.237);
   outline.bezierCurveTo(-.104,.323,-.205,.436,-.126,.518);
   outline.bezierCurveTo(-.086,.547,-.109,.394,-.026,.438);
   outline.bezierCurveTo(.033,.427,.107,.347,.136,.456);
   outline.bezierCurveTo(.22,.457,.113,.344,.164,.271);
   outline.bezierCurveTo(.314,.108,.156,-.016,0,0);
   const body=new T.ExtrudeGeometry(outline,{depth:.07,bevelThickness:.008,bevelSize:.009,bevelSegments:3,curveSegments:18});
   place(body,point(0,0,0),V(1,1,1),rot,colour,6);
   gBox(0,.747,.053,.081,.717,.054,0xae7047,2);gBox(0,.714,.082,.078,.642,.014,0x35232b,2);
   gBox(0,1.093,.05,.108,.178,.054,sand,2);
   for(let j=0;j<3;j++){
     for(let s of halves)ball(point(s*.067,1.038+j*.052,.06),.017,iron,1);
     gBox(0,.204+.084*j,.093,.127,.029,.02,sand,1)
   }
   for(let j=0;j<19;j++)gBox(0,.443+.57*pow(j/19,1.42),.094,.08,.003,.003,0xe0c485,1);
   for(let j=0;j<6;j++)tube(point((j-2.5)*.012,.162,.109),point((j-2.5)*.011,1.07,.099),.0014,0xe6d6bf,1,4);
   for(let s of halves){
     ball(point(.109,.121+s*.043,.09),.023,lemon,1);
     tube(V(x,.49,z-.107),V(x+s*.232,.012,z+.105),.024,ink,1)
   }
   tube(V(x,.481,z-.108),point(0,.739,-.048),.023,iron,1);
   foot(x,0,z,.83,.73,.91)
 }
 guitar(-2.857,-2.136,0xd83036,-.17);guitar(-3.605,-2.013,0x1b9fa2,.155);
 // X-stand, stage piano, floor monitors and dressed audio looms.
 for(let s of halves){
   for(let k of halves)tube(V(4.312+s*.591,.026,-2.612+k*.155),V(4.312-s*.591,1.016,-2.612+k*.155),.034,carbon,1);
   tube(V(4.312+s*.591,.027,-2.85),V(4.312+s*.591,.027,-2.36),.031,black,1)
 }
 cable([V(5.13,1.049,-2.73),V(5.165,.77,-2.762),V(5.21,.083,-2.73),V(5.37,.013,-2.88),V(5.42,.016,-3.31),V(5.13,.067,-3.878)],.012);
 box(4.312,1.063,-2.612,1.821,.122,.38,scarlet,6);
 box(4.312,1.098,-2.71,1.76,.078,.175,black);
 for(let i=0;i<43;i++){
   box(4.312+(i-21)*.037,1.146,-2.53,.035,.039,.175,sand);
   if(![2,6].includes(i%7))box(4.331+(i-21)*.037,1.177,-2.59,.021,.036,.108,black)
 }
 for(let s of halves){
    let x=3.73*s;
    box(x,.237,.67,.901,.313,.652,black,1,Q(-.35,s*.29));
    box(x,.265,.695,.831,.247,.69,0x484553,grille,Q(-.35,s*.29));
    for(let k of halves)box(x+k*.297,.049,.66,.098,.091,.46,black,0,s*.29);
    foot(x,0,.67,1.78,1.372,.91);
    let xx=s*2.198,zz=-.963;
    leg(xx,zz,1.338,0);
    tube(V(xx+s*.191,1.14,zz),V(xx-s*.323,1.576,zz),.017,carbon,1);
    tube(V(xx-s*.28,1.55,zz),V(xx-s*.45,1.601,zz),.029,black,1);
    ball(V(xx-s*.45,1.601,zz),.051,iron,1,1.08);
    foot(xx,0,zz,.74,.69,.66);
    cable([V(xx-s*.28,1.55,zz),V(xx,1.146,zz),V(xx-s*.091,.541,zz-.096),V(xx,.041,zz),V(xx+s*.327,.025,zz-.07),V(xx+s*.7,.023,zz-.532)],.009);
    cable([V(xx+s*.7,.023,zz-.532),V(xx+s*.944,.019,-1.74),V(xx+s*1.47,.014,-2.03),V(x,.018,-2.808),V(x,.033,-3.12)],.009);
    cable([V(x,.09,.67),V(x+s*.621,.015,.461),V(x+s*1.239,.015,-1.53),V(x+s*1.851,.014,-1.821),V(x+s*1.96,.014,-2.52),V(x+s*1.01,.017,-3.27)],.016);
    reflectedPatch(s*2.73,-.613,3.46,5.42,s===1?0xca6172:0xff7623,.22)
 }
});
