'use strict';
LiveStages.add('nocturne',k=>{
 const {T,V,Q,tau,PI,cos,sin,abs,pow,rand,halves,mood,shader,place,geom,shell,drum,tube,box,ring,ball,pipe,foot,cable,glow,spot,reflectedPatch,black,iron}=k;
 const {profile,arc,wind,stand,drums,amp,brass,steel,ebony}=atelierKit(k);
 const walnut=0x552c27,wine=0x782338,amber=0xffad59,ivory=0xffdfa1,velour=0x450f21;
 mood(0x79678b,0xd29873,0x21172b,V(-4,8,4));
 // A slow sweep of reflected traffic crosses the hammered glass in the fanlight.
 const jewel=shader(`void main(){
   vec2 p=worldP.xy;
   float seed=noise(p*15.);
   float d=abs(sin(.51*sec+p.x*.4+.34*p.y+.08*seed));
   float ref=pow(sat(dot(normalize(norm),normalize(cameraPosition-worldP))),4.);
   float back=(.55+.21*seed+.14*pow(d,6.)+.095*ref)*mix(.57,1.,smoothstep(.6,3.2,p.y));
   vec3 col=ink*(.54+.46*showLight)*back+vec3(.09,.08,.13)*fbm(p*1.56);
   gl_FragColor=vec4(col,1.);
 }`);
 const varnish=shader(`void main(){
   vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
   float wave=sin(103.*worldP.y+.86*sin(18.*worldP.x))*(1.-smoothstep(.006,.021,fwidth(worldP.y)));
   float grain=noise(worldP.xy*vec2(81.,5.))*.112+.04*wave;
   float rim=pow(1.-abs(dot(n,v)),.54);
   vec3 c=mix(ink,vec3(.251,.05,.018),rim)*(.91+grain);
   vec3 ref=reflect(-v,n);
   float window=pow(sat(.5+.5*dot(ref,normalize(vec3(.42,.61,.92)))),28.);
   gl_FragColor=vec4((c+.36*vec3(1.,.63,.31)*window)*showLight,1.);
 }`);
 StageMesh.mount(k,'nocturne',name=>name[0]==='4'?jewel:name[0]==='5'?varnish:Number(name[0]));
 // Recessed kiln-fired brick with staggered courses, chipped edges and pools of sconce light.
 const brick=shader(`
 void main(){
   vec2 p=vec2(worldP.x+worldP.z,worldP.y);
   vec2 b=p*vec2(2.14,5.82);b.x+=.5*mod(floor(b.y),2.);
   float seed=hash(floor(b));
   vec2 f=fract(b),e=min(f,1.-f)*vec2(2.6,1.);
   float seam=min(e.x,e.y)+.075*(noise(p*72.)-.5);
   float bevel=smoothstep(.012,.114,seam);
   float detail=noise(p*13.)*.11+noise(55.*p)*.13+noise(p*103.)*.09;
   vec3 body=mix(vec3(.17,.056,.062),vec3(.46,.19,.116),seed)*(.52+detail+.26*bevel);
   body=mix(vec3(.13,.085,.083),body,smoothstep(.012,.071,seam));
   float x=abs(worldP.x),y=p.y;
   vec2 d=vec2(min(abs(x-6.53),abs(x-8.43)),y-2.49);
   float falloff=exp(-length(d*vec2(1.38,.78)))+.73*exp(-length(vec2(d.x*3.,abs(d.y)-.61)));
   vec3 c=body*(vec3(.43,.36,.54)+vec3(2.6,1.44,.69)*falloff);
   c+=vec3(.04,.053,.12)*exp(-abs(x-4.)*1.8);
   gl_FragColor=vec4(c*showLight,1.);
 }`);
 // The panes are on the inside of the reveal. Distant lights respond to parallax;
 // condensation and narrow water trails stay in the coordinate system of the glass.
 const glass=shader(`
 float spot2(vec2 p,float r){return exp(-dot(p,p)*r);}
 vec4 blocks(vec2 p,float seed){
   float id=floor(p.x),r=hash(vec2(id,seed)),h=.56+2.69*r;
   float mask=(1.-smoothstep(h-.032,h+.025,p.y))*smoothstep(.0,.046,min(fract(p.x),1.-fract(p.x)));
   vec2 g=p*vec2(6.,8.),tile=floor(g);
   float f=hash(tile+seed),v=hash(tile+seed+21.);
   vec3 hue=mix(vec3(.17,.46,.91),vec3(.82,.37,.24),smoothstep(.63,.92,v));
   float b=spot2((fract(g)-.5)*vec2(1.,1.35),8.);
   return vec4(vec3(.025,.038,.094)+.078*r*vec3(.43,.61,1.)+smoothstep(.47,.96,f)*b*hue*.65,mask);
 }
 void main(){
   vec2 p=worldP.xy;
   vec3 ray=normalize(worldP-cameraPosition);
   vec2 uv=p+ray.xy*6.;
   vec2 drops=p*vec2(17.,3.4);
   float lane=floor(drops.x),speed=hash(vec2(lane,53.));
   drops.y+=sec*(.087+speed*.36)+speed*28.;
   vec2 cell=floor(drops);
   vec2 d=fract(drops)-.5;
   d.x+=.50*(hash(cell)-.5)+.028*sin(p.y*24.+lane);
   float bead=spot2(d*vec2(1.,5.),58.)*step(.39,hash(cell));
   float longDrop=exp(-sq(d.x*26.))*smoothstep(-.025,.026,d.y)*(1.-smoothstep(.03,.5,d.y))*step(.39,hash(cell));
   float drip=bead+.54*longDrop;
   uv+=.035*(noise(p*16.)-.5)+.22*drip;
   float haze=fbm(uv*.23+vec2(sec*.007,0.));
   vec3 c=mix(vec3(.17,.27,.49),vec3(.024,.038,.145),smoothstep(2.,9.,uv.y));
   c+=vec3(.081,.088,.158)*haze+.105*vec3(.6,.42,.57)*exp(-sq((uv.y-3.)*.53));
   vec4 farCity=blocks(uv*vec2(.77,.409),73.);
   vec4 nearCity=blocks(uv*vec2(.47,.68)+vec2(3.71,0.),23.);
   c=mix(c,farCity.rgb+vec3(.044,.073,.14),farCity.a);
   c=mix(c,nearCity.rgb,nearCity.a*.92);
   c+=vec3(.054,.098,.118)*exp(-sq((uv.y-1.5)*.55));
   for(int j=0;j<18;j++){
     float i=float(j),x=hash(vec2(i,.3))*21.-10.,y=.5+hash(vec2(i,37.))*2.9;
     vec2 delta=uv-vec2(x,y);
     c+=mix(vec3(.19,.46,.87),vec3(1.,.44,.21),step(.54,hash(vec2(54.,i))))*
      (.49*spot2(delta,59.)+.156*spot2(delta,4.));
   }
   for(int j=0;j<4;j++){
     float i=float(j),sgn=mod(i,2.)*2.-1.;
     float x=mod(12.+sec*(.64+i*.028)+i*5.,21.)-10.5;
     vec2 q=uv-vec2(x*sgn,1.64+.33*sgn);
     c+=mix(vec3(.84,.093,.065),vec3(1.,.83,.5),.5+.5*sgn)*(.68*spot2(q*vec2(1.,2.),23.)+.26*spot2(q*vec2(.67,3.),2.5));
   }
   c+=vec3(.35,.52,.73)*drip*(.43+c.g);
   c+=vec3(.21,.086,.042)*exp(-sq((abs(p.x)-3.4)*2.2)-sq((p.y-2.)*.47));
   c*=.8+.2*smoothstep(.43,1.,p.y);
   gl_FragColor=vec4(c,1.);
 }`);
 // Horseshoe apron, walnut fascia and recessed lamps.
 box(0,-.58,-1,30,.17,30,0x311d2b,5);
 const edge=x=>2.09-.024*x*x;
 shell((u,v)=>V(18*u-9,0,-7.1+v*(7.1+edge(18*u-9))),90,18,0x57342f,5);
 shell((u,v)=>V(18*u-9,-.51*v,edge(18*u-9)),90,3,walnut,2);
 for(let h of [-.04,-.385])arc('front-rim',V(0,h,0),u=>V(18*u-9,0,edge(18*u-9)),.027,brass);
 for(let i=-12;i<=12;i++){
   let x=i*.67,z=edge(x);
   tube(V(x,-.23,z-.02),V(x,-.23,z+.042),.074,brass,1,24);
   ball(V(x,-.226,z+.045),.043,amber,3);glow(V(x,-.226,z+.07),.98,amber,.57)
 }
 box(0,4,-7.25,24,10,.42,0x5c3131,brick);
 box(0,8.58,-.5,24,.32,20,walnut,2);
 for(let s of halves)box(s*9.2,4,-1,.4,10,24,0x462832,brick);
 // Low wainscoting continues behind both banquettes.
 for(let s of halves){
   for(let j=0;j<6;j++){
     const x=s*(4.414+j*.89);
     box(x,.718,-6.937,.873,1.399,.211,walnut,2);
     box(x,.77,-6.82,.729,1.161,.066,0x321a22,2);
     box(x,.77,-6.786,.641,1.044,.067,0x713626,2);
     box(8.923*s,.516,-5.94+1.37*j,.28,1.89,1.355,walnut,2)
   }
   box(s*6.57,1.482,-6.899,5.157,.139,.483,walnut,2);
   box(s*6.57,1.531,-6.658,5.157,.016,.026,brass,1);
   box(s*8.916,1.474,-2.31,.351,.072,9.83,brass,1);
   box(s*6.54,2.49,-6.902,.311,1.073,.095,walnut,2);
 }
 // Arched ironwork, stone voussoirs, brass beads and a deep timber sill.
 const R=3.99,cy=3.02,cz=-6.66;
 shell((u,v)=>V((u-.5)*R*2,.462+v*(cy-.462+R*sin(Math.acos(2*u-1))),cz-.104),132,4,0xffffff,glass);
 for(let i=-4;i<=4;i++){
   const x=i*.816,y=cy;
   box(x,(y+.46)*.5,cz,.057,y-.46,.105,ebony,1);
 }
 for(let j=0;j<4;j++){
   let y=cy-j*.802;box(0,y,cz,8,.059,.113,ebony,1)
 }
 for(let s of halves){
   box(s*R,cy*.5,cz,.21,cy,.49,walnut,2);
   box(s*(R-.105),cy*.5,cz+.23,.038,cy,.06,brass,1);
 }
 for(let [r,t,col] of [[R,.123,walnut],[R-.12,.031,brass],[R+.29,.064,brass],[R-.47,.043,ebony]]){
   arc('arch'+r,V(0,cy,cz+.05),u=>V(r*cos(u*PI),r*sin(u*PI)),t,col,1,Q(),72)
 }
 for(let i=0;i<43;i++){
   let a=(i+.5)*PI/43;
   box((R+.16)*cos(a),cy+(R+.16)*sin(a),cz,.30,.278,.417,0x7d493b,2,Q(0,0,a))
 }
 box(0,.258,cz,8.32,.534,.724,walnut,2);
 box(0,.508,cz,8.39,.091,.91,brass,1);
 for(let j=0;j<=8;j++)box((j-4)*1.023,.25,cz+.39,.049,.482,.05,brass,1);
 const curtain=wind(shader(`
 void main(){
   vec3 n=normalize(norm),eye=normalize(cameraPosition-worldP);
   float f=pow(1.-abs(dot(n,eye)),2.);
   float w=worldP.y,side=abs(worldP.x);
   float key=exp(-sq((w-4.8)*.68))*.5+.41*exp(-sq((side-4.6)*1.86));
   float fold=.42+.44*abs(n.z)+.16*n.x*sign(worldP.x);
   vec3 col=ink*(fold*fold*(.69+key))+.13*f*vec3(.85,.32,.51);
   col*=.67+.33*smoothstep(0.,.6,w);
   gl_FragColor=vec4(col*showLight,1.);
 }`),'worldP.z+=.032*sin(sec*.56+worldP.y*1.55+worldP.x)*pow(1.-st.y,2.);');
 function lamp(p,size){
   const {x,y,z}=p;
   profile('tableShade',p,[[.001,.16],[.097,.162],[.192,.007],[.194,0],[.175,0],[.088,.15]],0xffbc75,3,Q(),V(size,size,size));
   for(const [r,h] of [[.192,0],[.096,.162]])ring(V(x,y+h*size,z),r*size,.008*size,brass);
   glow(V(x,y,z+.16*size),1.56*size,amber,.75)
 }
 for(let s of halves){
   const drape=(u,v)=>{
     const b=pow(abs(v-.32),1.6);
     const width=1.34+4.12*b;
     return V(s*(5.83-width*u),.072+v*7.64+.052*cos(u*19.)*(1.-v),-5.953+.152*cos(u*34.6+v*.518)+.18*sin(u*PI))
   };
   shell(drape,144,28,0x7e1e38,curtain,s>0);
   for(let j of [-1,1])arc('tie'+s+':'+j,V(),u=>drape(u,.316+.009*j-.046*sin(PI*u)).add(V(0,0,.253-.152*cos(u*34.6+.162))),.026,brass);
   tube(V(s*4.56,2.51,-5.587),V(s*4.62,2.015,-5.52),.023,brass,1);
   drum(s*4.62,1.865,-5.52,.081,.32,brass,1,16,.47);
   for(let x of [6.54,8.43]){
     box(x*s,2.47,-6.97,.095,1.28,.18,brass,1);
     drum(x*s,2.48,-6.749,.089,.661,ivory,3);
     for(let h of [2.119,2.84])drum(x*s,h,-6.77,.123,.102,brass,1);
     glow(V(x*s,2.5,-6.638),2.6,amber,.94)
   }
   for(let j=0;j<4;j++){
     let x=8.56*s,z=-5.04+j*3.4;
     box(x,3.94,z,.29,8.54,.35,walnut,2);
     for(let h of [1.08,6.14,7.51])box(x,h,z,.41,.136,.504,brass,1);
     if(s===1)box(0,7.652,z,17.49,.374,.21,walnut,2);
     const u=(5.8-.18*j)*s,y=4.34+.38*cos(j*2.8);
     tube(V(u,y+.14,z),V(u,7.64,z),.017,ebony);
     profile('pendant',V(u,y,z),[[.321,0],[.313,.041],[.154,.175],[.057,.24],[.055,.309],[.002,.312]],brass,1);
     ball(V(u,y-.017,z),.125,ivory,3,.58);
     glow(V(u,y-.061,z+.11),2.64,amber,.91);
     reflectedPatch(u,z,3.64,4.53,0xff803b,.24)
   }
   for(let j=0;j<3;j++){
     const x=(3.883+j*1.397)*s,z=3.06+j*.79;
     profile('table',V(x,-.493,z),[[.312,0],[.311,.035],[.06,.103],[.035,.582],[.196,.622],[.521,.638],[.524,.701],[0,.701]],walnut,2);
     ring(V(x,.192,z),.52,.014,brass);
     drum(x,.25,z,.118,.085,brass,1);drum(x,.414,z,.02,.31,brass,1);
     lamp(V(x,.543,z),1);
     foot(x,-.49,z,1.7,1.28,.87);
     reflectedPatch(x,z,1.05,1.05,amber,.55,.215);
     for(const a of [.6,2.07,3.74]){
       const dx=x+s*.741*sin(a),dz=z+.741*cos(a);
       drum(dx,-.04,dz,.238,.087,wine,6);
       for(let t of halves)for(let m of halves)tube(V(dx+.152*t,-.493,dz+.15*m),V(dx+.126*t,-.066,dz+.12*m),.016,ebony);
       const ry=s*a;
       shell((u,v)=>V(dx+.245*sin(ry+u*2.12-1.06),-.05+.41*v,dz+.245*cos(ry+u*2.12-1.06)),16,2,wine,6)
     }
   }
 }
 // Live backline on an oval braided rug.
 for(let [r,c,h] of [[1,velour,.008],[.94,brass,.01],[.917,0x51202a,.013]]){
   place(geom('rug',()=>new T.CylinderGeometry(1,1,1,80)),V(-2.54,h*.5,-3.09),V(1.79*r,h,1.31*r),Q(),c,0)
 }
 drums(-2.54,.015,-3.08,.27,0x9d3934);
 amp(3.94,0,-3.87,-.311,0x4d3026);
 amp(-4.27,0,-3.59,.26,0x442329);
 foot(2.6,0,-2.62,1.49,.89,.81);
 // Ribbon microphone on its weighted circular base.
 const mx=-1.139,mz=-.61;
 profile('mic-foot',V(mx,0,mz),[[0,0],[.162,.007],[.156,.035],[.041,.066],[.026,.128]],ebony,1);
 drum(mx,.686,mz,.014,1.299,steel,1,16);
 drum(mx,.919,mz,.023,.071,brass,1);
 foot(mx,0,mz,.77,.644);
 cable([V(mx,1.349,mz),V(mx-.073,1.14,mz-.05),V(mx,.031,mz-.08),V(mx-.34,.013,mz-.18),V(-2.74,.015,-.73),V(-3.65,.013,-1.42),V(-4.11,.016,-2.89),V(-4.27,.192,-3.61)],.009);
 for(let i=0;i<2;i++){
   let z=-5.04+3.4*i;
   tube(V(-8.63,6.42,z),V(8.63,6.42,z),.053,ebony);
   for(const s of halves)for(const u of i?[4.59,1.318]:[3.35]){
     const x=s*u;
     tube(V(x-.053,6.42,z),V(x+.053,6.42,z),.071,brass,1,16)
   }
   for(let s of halves)tube(V(s*3.54,6.42,z),V(s*3.54,7.61,z),.023,ebony);
 }
 for(let s of halves){
   spot(V(s*3.35,6.4,-5.04),V(s*.281,0,.06),s>0?0x7aaeff:0xffae65,2.12,.79,.56,s,.34,.78);
   spot(V(s*4.59,6.4,-1.64),V(s*2.64,0,-2.93),0xffbb78,2.21,.77,.192,1+s,.236,.71);
   spot(V(s*1.318,6.4,-1.64),V(s*.31,0,-.15),0xffd4a6,1.86,.32,.31,s*.79,.071,.639)
 }
 // Dust is visible only inside the warm shafts.
 const dust=wind(shader(`void main(){
   float d=length(st-.5);
   float fade=smoothstep(.0,.53,worldP.y)*(1.-smoothstep(3.7,5.1,worldP.y));
   gl_FragColor=vec4(ink,.48*fade*(1.-smoothstep(.02,.5,d)));
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true}),
 'vec3 seed=m[3].xyz;worldP.y+=mod(seed.y+.128*sec,5.)-seed.y;worldP.x+=.24*sin(sec*.44+seed.z*2.);');
 for(let j=0;j<211;j++){
   const r=.008+.027*rand(),x=(rand()-.5)*9.612;
   place(geom('dust',()=>new T.PlaneGeometry()),V(x,rand()*5,-.57-4.61*rand()),V(r,r,1),Q(),ivory,dust)
 }
 // Thin layers of haze in the backlight.
 const mist=shader(`void main(){
   vec2 p=worldP.xy*vec2(.43,.83);
   float f=fbm(p-vec2(.075*sec,.04*sec)+.29*noise(p+sec*.06));
   gl_FragColor=vec4(ink,.21*smoothstep(.3,.85,f)*sin(st.y*3.14159)*sin(st.x*3.14159));
 }`,{},{transparent:true,depthWrite:false,blending:T.AdditiveBlending,forceSinglePass:true});
 place(new T.PlaneGeometry(14,5.7),V(0,3,-4.97),V(1,1,1),Q(),0xb39eb8,mist);
 // Opening-night dressing. The chandelier sits between the two electrics.
 const f=stageFinery(k);
 f.chandelier(V(0,5.55,-3.35),1.02,{tiers:3,top:8.4,arms:14,metal:brass,glass:0xffecd2,flame:amber});
 for(let s of halves)f.chandelier(V(s*6.75,4.75,-4.75),.62,{tiers:2,top:8.4,arms:9,metal:brass,glass:0xffecd2,flame:amber});
 // Scalloped velvet valance with bullion fringe across the head of the arch.
 const drop=u=>.62+.36*pow(abs(sin(u*PI*5)),.8)+.55*pow(abs(2*u-1),3.2);
 const valance=(u,v)=>V((u-.5)*11.9,7.30-drop(u)*v,-5.45+.055*cos(u*150.)*(.35+.65*v)+.05*sin(v*PI));
 shell(valance,220,8,0x8a1f3b,curtain,true);
 for(const h of [.995,.955])pipe(u=>valance(u,h).add(V(0,0,.03)),150,h>.98?.022:.010,brass,1,6);
 for(let i=0;i<=150;i++){
   const p=valance(i/150,1);
   tube(p.clone().add(V(0,-.01,.03)),p.clone().add(V(0,-.17,.03)),.013,i%2?0xd9a24f:0xb77f36,1,5)
 }
 for(let i=0;i<=5;i++){
   const p=valance(i/5,.9).add(V(0,.02,.13));
   ball(p,.085,brass,1,.9);
   for(let j=0;j<5;j++)tube(p.clone().add(V((j-2)*.022,-.05,0)),p.clone().add(V((j-2)*.036,-.46,0)),.011,0xe2ab57,1,5)
 }
 // Warm strings run from the brick piers to the pipe above the band.
 for(let s of halves){
   f.festoon(V(s*8.55,5.15,-3.2),V(s*1.15,6.28,-4.35),.62,15,.043,0xffd08a,ebony,.52);
   f.festoon(V(s*8.55,4.75,-1.0),V(s*1.35,6.28,-1.72),.58,14,.043,0xffc67c,ebony,.52)
 }
});
