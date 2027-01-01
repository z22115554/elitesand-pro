'use strict';
LiveStages.add('philharmonic',kit=>{
 const {T,root,studio,glowGroup,V,Q,Y,Z,halves,rand,PI,tau,cos,sin,sqrt,abs,pow,rgb,U,hooks,mat,mood,shader,place,geom,box,tube,drum,ball,ring,pipe,shell,cable,glow,spot,gantry,arraySpeaker,reflectedPatch,ink,iron,black,grille}=kit;
 mood(0x927064,0xdfc39e,0x462126,V(4,10,5.7));
 // Satin castings and lacquered edges share the hall lights and baked occlusion.
 StageMesh.mount(kit,'philharmonic',name=>Number(name[0]));
 const cherry=0x9c502e,oak=0xc67a49,walnut=0x643327,brown=0x341a18,trim=0xce9b57,gold=0xe9b961;
 const felt=0x281523,velvet=0x742431,ebony=0x17141b,steel=0xb5b1b2,warm=0xffcc76,lit=0xffe7bc;
 // Maple flooring and stepped horseshoe galleries. Each riser is a solid arc.
 box(0,-.139,-4,47,.269,43,0x885e41,5);
 box(0,8,-15.73,47,24,.82,brown,2);
 box(0,13,-3,48,.69,36,brown,2);
 const arc=(a,r,y)=>V(r*sin(a),y,1.45-r*cos(a));
 function terrace(r,R,y,h,extent,colour,deck=2){
   const step=(u,depth,height)=>arc((u*2-1)*extent,depth,height);
   shell((u,v)=>step(u,r,y+h*v),92,2,colour,2);
   shell((u,v)=>step(u,r+v*(R-r),y+h),92,6,deck===5?0x936749:oak,deck);
   shell((u,v)=>step(u,r+v*(R-r),y),92,1,brown,2);
   for(let s of [0,1])shell((u,v)=>step(s,r+u*(R-r),y+h*v),2,1,colour,2);
   pipe(u=>step(u,r-.012,y+h-.027),86,.024,trim,1);
   pipe(u=>step(u,r-.014,y+.035),86,.032,brown,0)
 }
 for(let i=0;i<4;i++)terrace(5.03+i*1.47,6.51+i*1.47,0,.224*(i+1),1.019,walnut,5);
 terrace(10.91,15.73,0,1.204,1.04,cherry,2);
 // Scalloped acoustic shell, stepped boxes and light slots sweeping out to the audience.
 for(let s of halves){
   for(let j=0;j<14;j++){
     const a=.45+j*.111,r=14.28-.233*j;
     const x=s*sin(a)*r,z=-r*cos(a),ry=-s*a;
     const at=(u,h,d)=>V(u,h,d).applyAxisAngle(Y,ry).add(V(x,0,z));
     const plank=(u,h,d,w,H,D,c,f=2)=>{
       let p=at(u,h,d);box(p.x,h,p.z,w,H,D,c,f,ry)
     };
     plank(0,6.5,0,1.92,13,.44,j%2?cherry:walnut);
     for(let i=0;i<=8;i++){
       let u=(i-4)*.168;
       plank(u,6.36,.252,.088,12.72,.14+.09*cos(i*.8),i%2?oak:0x9f5c36)
     }
     let height=2.99+.12*sin(j*.5)+.062*j;
     for(let k=0;k<2;k++){
       let y=height+3.38*k;
       plank(0,y-.079,.68,1.84,.36,1.72,brown);
       plank(0,y-.093,1.552,1.815,.51,.13,oak);
       plank(0,y-.19,1.623,1.806,.043,.081,warm,3);
       plank(0,y+.38,1.37,1.84,.659,.22,cherry);
       plank(0,y+.709,1.461,1.87,.083,.146,gold,1);
       plank(0,y+.622,1.528,1.87,.021,.036,trim,1);
       for(let n=0;n<5;n++)plank((n-2)*.33,y+.32,1.5,.049,.49,.039,trim,1);
       for(let n of [-1,1]){
          let p=at(.415*n,y-.327,1.39);
          ball(p,.067,lit,3,.58);glow(p.clone().add(V(0,-.026,.044)),1.53,warm,.7)
       }
     }
     plank(0,1.35,.54,1.8,2.71,.32,oak);
     plank(0,1.35,.733,1.66,2.52,.081,cherry);
     plank(0,1.41,.8,1.54,2.18,.067,walnut);
     plank(0,2.46,.86,1.74,.053,.05,trim,1);
     if(j%2===1){
       let p=at(0,2.08,1.01);
       plank(0,1.93,.888,.23,.628,.1,trim,1);
       drum(p.x,p.y,p.z,.091,.487,lit,3);
       for(let h of [-.263,.26])drum(p.x,p.y+h,p.z,.106,.058,trim,1);
       glow(p.clone().add(V(0,0,.128)),1.63,warm,.83);
       reflectedPatch(p.x-s*.54,p.z+.4,3.31,2.86,0xff903d,.26)
     }
   }
 }
 // The organ speaks out of a carved timber case. Pipes have a foot, mouth, lip and tuning collar.
 // Keep a broad sheen on tin. Average the highlight as a pipe narrows to a few pixels.
 const tin=shader(`
 void main(){
   vec3 v=normalize(cameraPosition-worldP),n=normalize(norm);
   float x=cross(v,n).y;
   float spread=smoothstep(.24,1.03,fwidth(x));
   float k=.515+.118*x+.328*exp(-sq((x+.26)*2.35))-.112*x*x;
   k=mix(k,.591,spread);
   float y=worldP.y;
   float lift=.68+.32*smoothstep(3.65,5.53,y)-.16*exp(-sq((y-6.58-.17*worldP.x)*1.25));
   float gold=.37+.53*smoothstep(3.3,6.8,y)+.043*cos(.29*sec+worldP.x*.29);
   vec3 hue=mix(vec3(.76,.53,.38),vec3(1.,.96,.91),gold);
   float wash=.91+.15*exp(-sq((abs(worldP.x)-3.62-2.18*sin(sec*.24))*.6));
   // Footlights in the case: amber at the mouths, a cooler moonlit crown.
   float foot=exp(-max(0.,y-3.3)*.62)*(.72+.28*sin(worldP.x*1.18+sec*.21));
   vec3 glowUp=vec3(1.,.50,.17)*foot*(.40+.26*level)*(.55+.45*k);
   vec3 crown=vec3(.33,.40,.66)*smoothstep(5.6,8.4,y)*(.16+.10*sin(worldP.x*.7-sec*.17));
   vec3 brass=ink*(hue*k*lift*wash+glowUp+crown*k);
   gl_FragColor=vec4(esMetal(brass,n,v,.28)*showLight,1.);
 }`);
 // Sweep each moulding with continuous normals, without overlapping cylinder caps.
 function moulding(profile,origin,fn,count,r,col,finish){
   const geo=geom('moulding-'+profile+'-'+r,()=>{
     const curve=new T.CatmullRomCurve3(Array.from({length:count+1},(_,i)=>fn(i/count)));
     return new T.TubeGeometry(curve,count*2,r,10,false)
   });
   place(geo,origin,V(1,1,1),Q(),col,finish)
 }
 for(let k=0;k<4;k++)for(let i=-9;i<=9;i++){
   let p=arc(i*.101,5.03+k*1.47,.224*k);kit.foot(p.x,p.y,p.z,2.9,.824,.31,-i*.101)
 }
 box(0,6,-13.08,17,10,.67,walnut,2);
 box(0,5.97,-12.639,15.6,9.64,.37,0x281310,2);
 for(let j=-5;j<=5;j++){
   let x=j*1.33,z=-11.66+.026*x*x;
   const strong=j%2===0,centre=j===0;
   let n=strong?5:7;
   let peak=centre?7.86:strong?7.59-.15*abs(j):6.91-.14*abs(j);
   const arch=u=>V(1.327*(u-.5),(strong?.61:-.32)*sin(PI*u),-.035*cos(u*tau));
   const crown=u=>arch(u).add(V(x,peak,z));
   // A recessed case keeps light from the side balconies out of the pipe gaps.
   box(x,(peak+2.77)/2,z-.135,1.335,peak-3.44,.115,0x361c18,2);
   box(x,2.154,z+.12,1.376,1.85,.56,cherry,2);
   box(x,2.114,z+.436,1.152,1.37,.079,walnut,2);
   box(x,2.122,z+.48,.99,1.258,.044,oak,2);
   for(let i=-2;i<=2;i++)box(x+i*.188,2.138,z+.51,.037,1.169,.054,walnut,2);
   box(x,3.111,z+.087,1.389,.139,.81,trim,1);
   box(x,3.219,z+.239,1.358,.072,.498,brown,2);
   box(x,3.167,z+.508,1.384,.018,.026,warm,3);
   for(let edge of halves){
     const xx=x+edge*.666;
     box(xx,peak*.5+.613,z,.086,peak-1.19,.663,walnut,2);
     box(xx,peak*.5+.626,z+.361,.036,peak-1.19,.081,trim,1)
   }
   for(let i=0;i<n;i++){
     let u=(i+.5)/n,p=crown(u);
     let rad=(.542+.028*sin(u*PI))/n,px=x+(u-.5)*1.19,pz=z+.13+.218*sin(u*PI);
     let by=3.244,lip=by+.4+sin(u*PI)*.14,top=p.y-.17-.042*cos(i*PI);
     drum(px,(lip+top)*.5,pz,rad,top-lip,0xe0d5c8,tin,24);
     drum(px,(by+lip)*.5,pz,rad*.34,lip-by,0xb09a71,tin,20,2.63);
     box(px,lip+.081,pz+rad*.935,rad*1.41,.089,.032,brown);
     box(px,lip+.15,pz+rad*1.04,rad*1.445,.041,.048,trim,1,Q(.41));
     for(let h of [lip+.02,top-.069])drum(px,h,pz,rad*1.051,.028,trim,1,20)
   }
   for(let k=0;k<3;k++)moulding(strong?'crest':'sweep',V(x,peak+k*.086,z+.416),arch,16,k===2?.062:.042,k===1?walnut:trim,k===1?2:1);
   if(strong){
     const p=crown(.5);
     ball(p.clone().add(V(0,.369,.426)),.091,gold,1,1.83);
     glow(V(x,3.283,z+.586),1.47,warm,.41)
   }
 }
 // Curved maple reflectors above the stage, hung on slender rods.
 for(let j=0;j<4;j++){
   const z=-10.6+j*3.23,y=8.84+.35*j;
   const cloud=(u,v)=>V((u-.5)*23,y-.93*pow(u*2-1,2)-.21*sin(v*PI),z+(v-.5)*2.72+.84*cos(u*tau));
   shell(cloud,58,9,oak,2);
   for(let k of [0,1])pipe(u=>cloud(u,k),58,.094,walnut,2);
   for(let i=0;i<19;i++){
     const u=i/18;
     pipe(v=>cloud(u,v),10,.026,trim,1);
     const p=cloud(u,.5);
     if(i%3===0)tube(p,V(p.x,12.7,p.z),.019,iron,1);
     if(j===0&&i===9)continue;
     drum(p.x,p.y-.124,p.z,.162,.211,brown,1);
     drum(p.x,p.y-.238,p.z,.128,.042,lit,3);
     glow(p.clone().add(V(0,-.278,.061)),2.25,lit,.71)
   }
 }
 // Each orchestra chair faces the centre conductor; desks are independent of chair backs.
 function local(x,y,z,a){
    const ax=Q(0,a);
    function at(u,v,w){return V(u,v,w).applyQuaternion(ax).add(V(x,y,z))}
    function plank(u,v,w,W,H,D,c,f=0,tilt=0){const p=at(u,v,w);box(p.x,p.y,p.z,W,H,D,c,f,Q(tilt,a))}
    function line(u,v,w,A,B,C,r,c,f=1){tube(at(u,v,w),at(A,B,C),r,c,f)}
    return {at,plank,line}
 }
 const deskPaper=shader(`void main(){
    vec2 uv=st;float y=uv.y*8.;
    float stave=smoothstep(.2,.21,fract(y))*(1.-smoothstep(.69,.7,fract(y)));
    stave=mix(stave,.49,smoothstep(.21,.85,fwidth(y)));
    float bars=mix(step(.61,fract(10.*y)),.39,smoothstep(.24,.84,fwidth(10.*y)));
    float notes=step(.64,hash(floor(uv*vec2(18.,60.))));
    notes=mix(notes,.36,smoothstep(.22,.9,fwidth(y*7.5)));
    float margin=smoothstep(.05,.11,min(uv.x,1.-uv.x))*(1.-smoothstep(.89,.958,uv.y));
    vec3 c=vec3(.798,.686,.488)*(.88+.06*uv.y-.47*margin*stave*(bars+notes));
    gl_FragColor=vec4(c*showLight,1.);
 }`);
 for(let j=0;j<4;j++){
   const y=.224*(j+1),rad=5.96+1.47*j,n=6+j;
   for(let i=-n;i<=n;i++){
      const a=(i+(j%2===1?.37:0))/(n+.3)*.93;
      const p=arc(a,rad,y);
      if(i===0||(j===0&&abs(i)<2)||(j===3&&i>0&&i<=3))continue;
      const {at,plank,line}=local(p.x,y,p.z,-a);
      kit.foot(p.x,y,p.z,.99,.97,.67);
      for(let s of halves){
        for(let k of halves)line(.233*s,0,.24*k,.18*s,.433,.18*k,.021,ebony);
        line(s*.17,.341,-.181,s*.211,.827,-.273,.021,ebony)
      }
      plank(0,.407,0,.48,.073,.493,ebony,6);
      plank(0,.46,0,.456,.069,.46,velvet);
      plank(0,.759,-.253,.483,.238,.067,walnut,2,-.182);
      plank(0,.766,-.218,.442,.181,.063,velvet,0,-.182);
      if((i%2!==0&&j!==0)||(j===2&&i===2))continue;
      kit.foot(at(.097,0,.68).x,y,at(.097,0,.68).z,.73,.48,.67);line(.097,.087,.68,.097,1.032,.68,.014,iron);
      for(let k=0;k<3;k++)line(.097,.27,.68,.097+.233*sin(tau*k/3),.009,.68+.23*cos(tau*k/3),.012,ebony);
      plank(.097,1.065,.655,.534,.336,.037,ebony,6,.422);
      plank(.097,.91,.548,.591,.039,.102,ebony,1,.422);
      for(let s of halves)plank(.097+s*.12,1.08,.628,.22,.303,.01,0xffffff,deskPaper,.422)
   }
 }
 // Integrate a periodic wire over the pixel footprint. At a distance the
 // unresolvable wires contribute their mean coverage instead of blinking.
 const wireAA=`
 float area(float x,float duty){return floor(x)*duty+min(fract(x),duty);}
 float wire(float x,float duty){
   float w=max(fwidth(x),.001),q=x+.5*duty;
   float a=(area(q+.5*w,duty)-area(q-.5*w,duty))/w;
   return mix(a,duty,smoothstep(.46,1.,w));
 }`;
 const plate=shader(wireAA+`
 void main(){
   vec2 p=localP.xy;
   float string=wire(p.x/.014,.185);
   float mask=smoothstep(.03,.056,p.y)*(1.-smoothstep(.68,.735,p.y-.84*max(.0,.44-p.x)));
   float ribs=exp(-sq((p.x+.57-.12*p.y)*34.))+exp(-sq((p.x+.04-.31*p.y)*25.));
   vec3 c=ink*(.72+.11*localP.x+.23*string*mask+.28*ribs);
   gl_FragColor=vec4(c,1.);
 }`);
 const strings=shader(wireAA+`
 void main(){
   float x=st.x*44.;
   float i=mod(floor(x+.5),7.);
   vec3 color=i==1.?vec3(.66,.16,.09):i==5.?vec3(.19,.16,.2):ink;
   color=mix(color,ink*.91,smoothstep(.34,.99,fwidth(x)));
   float alpha=wire(x,.175)*smoothstep(.4,.93,x)*(1.-smoothstep(42.1,42.7,x));
   gl_FragColor=vec4(color,alpha*.89);
 }`,{},{transparent:true,depthWrite:false,forceSinglePass:true});
 // Black grand piano with a bent rim, hinged lid, brass plate, keys and pedals.
 {
   kit.foot(-1.79,0,-1.41,3.32,1.96,.65,-.44);kit.foot(-3.19,0,-.381,1.29,1.15,.57);
   const a=-.936;
   const {at,plank,line}=local(-2.49,0,-.893,a);
   const outline=new T.Shape();
   outline.moveTo(-.79,0);outline.lineTo(.79,0);outline.lineTo(.79,.69);
   outline.bezierCurveTo(.72,1.5,-.19,.97,-.054,2.15);
   outline.bezierCurveTo(-.086,2.72,-.77,2.64,-.79,2.05);outline.closePath();
   function slab(y,delta,thickness,angle,c,m,sx=1,sy=1){
     const geo=new T.ExtrudeGeometry(outline,{depth:thickness,bevelEnabled:true,bevelThickness:.012,bevelSize:.012,bevelSegments:2,curveSegments:24});
     const q=Q(0,a).multiply(Q(0,0,angle)).multiply(Q(-PI/2));
     place(geo,at(-.79+.79*cos(angle),y+.79*sin(angle),delta),V(sx,sy,1),q,c,m)
   }
   slab(.705,0,.21,0,ebony,6);slab(.925,-.073,.013,0,trim,plate,.956,.94);
   slab(.951,-.099,.051,.56,ebony,6,1,.97);
   // Cast braces and the bridges sit on the plate, clear of the open lid.
   for(const [u,w,A,C] of [[-.67,-.22,-.65,-2.13],[-.38,-.22,-.35,-2.32],[.025,-.22,-.22,-1.93],[.33,-.22,.28,-1.14],[.69,-.22,.62,-.97]]){
     line(u,.952,w,A,.952,C,.017,trim);
     ball(at(u,.969,w),.013,iron,1)
   }
   plank(0,.955,-.162,1.48,.023,.054,walnut,2);
   plank(0,.944,-.05,1.56,.042,.069,ebony,6);
   line(.57,.951,-.736,.38,1.69,-.736,.017,trim);
   for(let u of [-.65,.65]){
     for(let z of [0,-2.11]){
       if(u>0&&z<0)continue;
       line(u,.083,z,u,.73,z,.054,ebony,6);
       line(u,.09,z,u,.177,z,.062,gold);
       ball(at(u,.05,z),.055,trim,1);let v=at(u,0,z);kit.foot(v.x,0,v.z,.438,.38,.95)
     }
   }
   plank(0,.714,.107,1.58,.108,.366,ebony,6);
   for(let s of halves)plank(.766*s,.78,.137,.068,.142,.316,ebony,6);
   for(let j=0;j<52;j++){
     const x=(j-25.5)*.028;
     plank(x,.781,.163,.026,.039,.24,0xece4d6,0);
     if(j<51&&![1,4].includes(j%7))plank(x+.014,.801,.093,.013,.036,.127,black,6);
   }
   plank(0,.496,.851,.74,.104,.353,ebony,6);
   for(let s of halves)for(let k of halves)line(.31*s,0,.85+.126*k,.31*s,.48,.85+.126*k,.024,ebony);
 }
 // Concert harp. The soundboard, pillar and strings are connected to the neck.
 {
   const {at}=local(3.24,0,-1.07,-.28);
   const neck=u=>at(-.56+u*1.159,1.93-.81*u+.11*sin(u*tau+.53),-.16*u);
   const start=at(-.525,.246,0),end=at(.602,1.182,-.16);
   kit.foot(3.08,0,-1.07,1.91,1.24,.89);
   // The Blender action holds the upper pins. Keep subpixel wire coverage analytic.
   shell((u,v)=>start.clone().lerp(end,u).lerp(neck(u),v),64,1,0xf1d7b2,strings);
 }
 // Three pedal timpani on the upstage terrace. The copper shell terminates
 // at the bearing edge below the skin. Nothing protrudes through the head.
 const copper=shader(`
 void main(){
   vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
   vec3 r=reflect(-v,n);
   float panel=pow(sat(.5+.5*dot(r,normalize(vec3(-.68,.23,.81)))),5.);
   float light=.50+.35*dot(n,direct)+.32*panel+.21*sat(r.y+.47);
   float shade=.84+.16*smoothstep(.0,.23,1.-st.y);
   vec3 c=esMetal(ink*light*shade+vec3(.13,.108,.08)*panel,n,v,.33);
   gl_FragColor=vec4(c,1.);
 }`);
 for(const [angle,distance,R] of [[.105,11.56,.426],[.189,11.39,.384],[.264,11.61,.345]]){
   const {x,y,z}=arc(angle,distance,1.204);
   const h=y+.986,H=R*1.07;
   kit.foot(x,y,z,1.11,.84,.67);
   shell((u,v)=>{
     const r=R*(.105+.895*sin(PI*.5*v));
     return V(x+sin(u*tau)*r,h-.041-H*cos(PI*.5*v),z+cos(u*tau)*r)
   },56,14,0xbb6844,copper);
   drum(x,h-.045,z,R+.015,.049,0x453733,1,56);
   drum(x,h-.013,z,R,.024,0xf4e1bf,0,56);
   ring(V(x,h-.019,z),R+.012,.013,steel,1);
   for(let i=0;i<8;i++){
     const a=tau*(i+.5)/8,dx=x+sin(a)*(R+.018),dz=z+cos(a)*(R+.018);
     drum(dx,h-.089,dz,.011,.137,steel,1,8);
     drum(dx,h-.038,dz,.019,.044,iron,1,8)
   }
   const hub=V(x,y+.188,z);
   tube(hub,V(x,h-.035-H,z),.04,iron);
   drum(x,y+.184,z,.083,.077,ebony);
   for(let i=0;i<3;i++){
     const a=tau*i/3-angle,dx=sin(a),dz=cos(a);
     const p=V(x+.81*R*dx,y+.087,z+.81*R*dz);
     tube(hub,p,.027,iron);
     tube(p,V(x+R*dx,h-.07,z+R*dz),.018,iron);
     ball(V(p.x,y+.052,p.z),.053,ebony);
   }
   box(x,y+.1,z-.28,.116,.038,.242,iron,1,Q(.33));
 }
 for(let s of halves){
   for(let j=0;j<3;j++){
     let x=s*(1.64+j*2.64),z=-3.92-j*.72;
     tube(V(x,8.71,z),V(x,12.66,z),.026,iron,1);
     drum(x,12.635,z,.102,.056,ebony,1,16);
     drum(x,8.744,z,.069,.102,steel,1,16);
     spot(V(x,8.71,z),V(s*(.54+j*2.7),0,-.51-j*.99),j===0?0xffe7bb:0xffb965,2.18+j*.46,.46,.74,j*2+s,.112,.81)
   }
   reflectedPatch(s*3.7,-.91,4.12,3.31,0xffab50,.121)
 }
 // Gala dressing. Three crystal chandeliers hang between the reflectors and
 // the terraces, clear of both side-screen hanging points.
 const f=stageFinery(kit);
 f.chandelier(V(0,6.15,-6.9),1.42,{tiers:3,top:9.1,arms:16,halo:1.15});
 for(let s of halves){
   f.chandelier(V(s*4.75,5.72,-6.35),.98,{tiers:3,top:9.0,arms:12});
   f.chandelier(V(s*8.35,5.35,-4.1),.78,{tiers:2,top:9.0,arms:10})
 }
 // Cream and garnet roses line the foot of the first terrace.
 const garland=[0xf6e6cf,0xf2d3bd,0xb5263a,0xe9b7a4,0xfff2df];
 for(let i=-15;i<=15;i++){
   const a=i*.063,p=arc(a,4.76,.0);
   if(abs(i)<2)continue;
   f.bouquet(p,.34,.118,garland,-a)
 }
 // Gilt candelabra stand at both ends of the garland.
 for(let s of halves)for(const [x,z] of [[4.86,-1.02],[5.62,.38]]){
   const px=s*x;
   kit.foot(px,0,z,.74,.66,.7);
   drum(px,.03,z,.17,.06,gold,1,24,.8);drum(px,.10,z,.10,.08,gold,1,20,.5);
   tube(V(px,.1,z),V(px,1.36,z),.022,gold,1,14);
   for(const h of [.42,.88,1.30])ball(V(px,h,z),.046,gold,1,.8);
   for(let i=0;i<5;i++){
     const t=tau*i/5,r=i?0:0,ex=px+.23*sin(t),ez=z+.23*cos(t);
     pipe(u=>V(px+.23*sin(t)*sin(u*PI/2),1.18+.30*u*u-.05*sin(PI*u),z+.23*cos(t)*sin(u*PI/2)),7,.012,gold,1,8);
     drum(ex,1.49,ez,.042,.026,gold,1,14,1.3);drum(ex,1.575,ez,.015,.15,0xfff0d8,3,10);
     ball(V(ex,1.675,ez),.018,0xffedc4,3,1.8);glow(V(ex,1.675,ez+.02),.62,warm,.66)
   }
   drum(px,1.42,z,.015,.20,0xfff0d8,3,10);ball(V(px,1.54,z),.018,0xffedc4,3,1.8);glow(V(px,1.54,z+.02),.72,warm,.7);
   reflectedPatch(px,z+.25,1.7,1.5,0xffa04a,.20)
 }
});
