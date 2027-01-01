'use strict';
// 星夜聖誕（Starlit Noel）：冬宮中庭的聖誕夜。
// Two palace wings curl around a lacquered winter stage. The middle is open to
// the night, so the tree stands against real sky and the warm windows frame it.
//
// Keep-out: the curved LED wall, its masts and both portrait screens travel through
// |x| < 7, -5.6 < z < 2.6 at any height below the ironwork. That deck stays flat and
// empty. Every solid here lives outside a 7 m drum centred on HUB.
// Yield at component boundaries so a live build can service VTS and OBS.
LiveStages.add('noel',function* (kit){
 const {T,V,Q,Y,halves,PI,tau,cos,sin,sqrt,abs,pow,rgb,U,hooks,glowGroup,mood,shader,place,geom,spot,floorSpot,foot}=kit;
 mood(0x34477c,0x9db9f2,0x0f1a3a,V(-6.6,8.6,4.4));
 const HUB=-1.6,DECK=2.38,lite=typeof isLite!=='undefined'&&isLite;
 const clampN=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),lerp=(a,b,k)=>a+(b-a)*k;
 let seed=20261224;
 const rnd=()=>{seed=(seed*48271)%2147483647;return seed/2147483647};
 // Polar plan around the courtyard. a = 0 points upstage, positive to stage left of frame.
 const polar=(r,a,y=0)=>V(r*sin(a),y,HUB-r*cos(a));
 const inward=a=>V(-sin(a),0,cos(a));

 // ---------------------------------------------------------------- shared light
 // Practicals are stored once and mirrored: the plan is symmetrical about x = 0.
 const lampAt=[[6.35,2.35,-4.5,1.35],[3.35,4.55,-7.7,1.25],[9.6,3.1,-8.6,7.2],[0,5.0,-6.4,5.2],[11.0,3.2,-1.2,6.4],[0,1.1,-7.3,2.1],[3.02,.62,-7.0,.62]];
 const lampHue=[[1,.62,.27],[1,.64,.3],[1,.58,.25],[1,.72,.38],[1,.56,.24],[.34,.60,1],[1,.62,.28]];
 const joy={value:0},hearth={value:1},frost={value:0};
 const extra={
   lamps:{value:lampAt.map(l=>new T.Vector4(...l))},lampTint:{value:lampHue.map(c=>V(...c))},joy,hearth
 };
 const courtyard=`
 uniform vec4 lamps[7];uniform vec3 lampTint[7];uniform float joy,hearth;
 const float HUB=-1.6;
 float line(float d,float w){float f=fwidth(d);return 1.-smoothstep(w,w+max(f*1.4,.0005),abs(d));}
 // House light follows the same curve as the engine materials. The candles and
 // windows are practicals: they sink with the board but never read as dead.
 float house(){return sqrt(max(0.,showLight));}
 vec3 candle(vec3 p,vec3 n){
   vec3 q=vec3(abs(p.x),p.yz),m=vec3(n.x*(p.x<0.?-1.:1.),n.yz),c=vec3(0.);
   for(int i=0;i<7;i++){
     vec3 d=lamps[i].xyz-q;float r2=dot(d,d);
     float w=lamps[i].w/(r2+.42)*sq(sat(1.-r2/74.));
     c+=lampTint[i]*w*sat((dot(m,d)*inversesqrt(r2)+.30)/1.30);
   }
   return c*hearth*(1.+.22*joy);
 }
 // Wall lanterns repeat on the bay lines, so one lookup lights the whole facade.
 vec3 bracket(vec3 p,vec3 n){
   float rh=length(vec2(p.x,p.z-HUB));if(rh<11.2)return vec3(0.);
   float a=abs(atan(p.x,-(p.z-HUB))),k=floor((a-.6135)/.213+.5);
   if(k<0.||k>6.)return vec3(0.);
   float t=.6135+k*.213;vec3 l=vec3(sin(t)*13.45*sign(p.x),2.72,HUB-cos(t)*13.45)-p;
   float r2=dot(l,l);
   float up=exp(-max(0.,p.y-3.9)*.62)*smoothstep(3.4,4.0,p.y)*.34;   // sills catch the window glow
   return vec3(1.,.58,.25)*(.62/(r2+.16)*sat(dot(n,l)*inversesqrt(r2)*.75+.25)+up)*hearth;
 }
 vec3 movers6(vec3 p,vec3 n){
   vec3 c=vec3(0.);
   for(int i=0;i<6;i++){
     if(src[i].w<.004)continue;
     vec3 axis=dest[i].xyz-src[i].xyz,rel=p-src[i].xyz;
     float k=dot(rel,axis)/max(.001,dot(axis,axis));
     vec3 off=rel-k*axis;
     float r=max(.07,k*dest[i].w);
     c+=lightCol[i]*src[i].w*sq(sat(1.-dot(off,off)/(r*r)))*smoothstep(.02,.2,k)*(1.-smoothstep(1.05,1.6,k))*(.25+.75*sat(-dot(n,normalize(axis))));
   }
   return c/(1.+1.05*max(c.r,max(c.g,c.b)));        // stacked white heads must not burn out snow
 }
 // What polished metal, glass and lacquer see: night above, a belt of lit
 // windows around the horizon, and the dark stage below.
 vec3 surroundings(vec3 r){
   float up=r.y;
   vec3 c=mix(vec3(.12,.17,.33),vec3(.018,.032,.09),smoothstep(0.,.8,up));
   c=mix(c,vec3(.10,.055,.032)*hearth,smoothstep(.02,-.35,up));
   float a=atan(r.x,-r.z);
   float belt=smoothstep(-.08,.06,up)*(1.-smoothstep(.32,.58,up));
   float panes=mix(pow(.5+.5*cos(a*17.),3.),.31,smoothstep(.02,.09,fwidth(a)));
   c+=vec3(1.,.60,.25)*belt*(.16+1.15*panes)*smoothstep(.35,.62,abs(a))*hearth;
   c+=vec3(1.,.78,.45)*exp(-14.*(sq(a)+sq(up-.36)))*1.1*hearth;
   c+=vec3(.72,.82,1.)*pow(sat(dot(r,direct)),90.)*1.6;
   return c;
 }
 vec3 airy(vec3 c,vec3 p){
   float d=max(0.,length(p-cameraPosition)-10.);
   return mix(c,vec3(.042,.066,.15)*(.35+.65*house()),(1.-exp(-d*d*.00062))*.55);
 }
 `;
 // Sky and floor sit behind almost everything. Draw them once the solids have
 // filled the depth buffer, and only the pixels that remain pay for their shading.
 const behind=(g,m,p=V())=>{const o=new T.Mesh(g,m);o.position.copy(p);o.renderOrder=.5;o.frustumCulled=false;glowGroup.add(o);return o};
 // The grain atlas already has an independent, tileable random red channel.
 const matter=(code,uniforms={},options={})=>shader(courtyard+code,
   {...extra,noiseField:U.esGrain,...uniforms},{...options,defines:{...options.defines,SAMPLED_NOISE:1}});
 // One material dresses every static solid. Kind and pigment ride on the vertices,
 // so the whole courtyard bakes into a handful of draws.
 const ASHLAR=0,STONE=1,SNOW=2,WOOD=3,GOLD=4,IRON=5,VELVET=6,GLAZE=7,COPPER=8,SLATE=9,GLOW=10,SKIN=11,PANE=12,PAPER=13,SATIN=14,CARPET=15;
 const solid=matter(`
 varying float kind;
 void main(){
   vec3 p=worldP,n=normalize(norm),eye=normalize(cameraPosition-p);
   if(dot(n,eye)<0.)n=-n;
   int k=int(kind+.5);
   vec3 pig=ink;
   float gloss=.0,metal=0.,sheenAmt=0.,ao=1.,wrap=.0;
   vec2 u=st;
   if(k==10){
     float flick=1.+.05*sin(sec*7.3+p.x*9.)+.04*sin(sec*11.7+p.z*7.);
     gl_FragColor=vec4(airy(pig*(.80+.34*noise(p.xy*2.7+p.z*1.9))*hearth*flick*(1.+.18*joy),p),1.);return;
   }
   if(k==12){                                  // candle glass: a flame low in the pane, soot and frost at the rim
     vec2 q=u-vec2(.5,.34);
     float flick=1.+.07*sin(sec*7.3+p.x*9.)+.05*sin(sec*11.7+p.z*7.);
     float flame=exp(-q.x*q.x*46.-q.y*q.y*(q.y>0.?7.:30.)),body=exp(-q.x*q.x*5.-q.y*q.y*3.2);
     vec2 rim=min(u,1.-u);float edge=smoothstep(0.,.20,min(rim.x,rim.y*1.5));
     vec3 c=mix(vec3(.60,.20,.045),vec3(1.,.55,.17),body)*(.34+.66*body)*(.62+.38*edge)*(.90+.18*noise(u*vec2(9.,3.)+p.x*3.));
     c+=vec3(1.,.80,.46)*flame*1.15;
     float rime=(1.-smoothstep(.0,.26,u.y+.16*noise(u*17.+p.z)))*.45;
     c=mix(c,vec3(.85,.72,.60),rime);
     float graze=pow(1.-sat(dot(n,eye)),4.);
     gl_FragColor=vec4(airy(c*hearth*flick*(1.+.18*joy)+surroundings(reflect(-eye,n))*graze*.5,p),1.);return;
   }
   if(k==0){
     vec2 b=vec2(u.x/.86,u.y/.40);b.x+=.5*mod(floor(b.y),2.);
     vec2 cell=floor(b),f=abs(fract(b)-.5);
     vec2 aa=max(fwidth(b)*.8,vec2(.004));
     vec2 seam=smoothstep(.5-vec2(.012,.026)-aa,vec2(.5),f)*min(vec2(1.),vec2(.05,.10)/aa);
     float s=max(seam.x,seam.y);
     pig*=.84+.24*hash(cell+7.)+.10*(noise(u*7.)-.5)+.09*(noise(u*31.)-.5);
     ao*=1.-.52*s;
     n=normalize(n+.10*vec3(noise(u*19.)-.5,noise(u*19.+31.)-.5,noise(u*19.+57.)-.5));
     gloss=.05;
   }else if(k==1){
     // Dressed limestone: bedding, pores, rain streaks and a faint tooling bump.
     vec2 v=vec2(p.x+p.z,p.y);
     float bed=noise(v*vec2(1.7,7.)),close=1.-smoothstep(.06,.26,max(fwidth(v.x),fwidth(v.y))*43.);
     float streak=smoothstep(.55,.85,noise(vec2(v.x*13.,p.y*.9)))*(1.-abs(n.y));
     pig*=.95+.17*(bed-.5)-.13*streak;
     if(close>.01){
       float pore=noise(vec2(p.x-p.z,p.y)*43.+p.x*11.),fine=noise(v*vec2(96.,88.));
       pig*=1.+close*(.10*(fine-.5)-.085*smoothstep(.66,.95,pore));
       n=normalize(n+close*.055*vec3(pore-.5,fine-.5,noise(v*61.+5.)-.5));
     }
     gloss=.06;
   }else if(k==2){
     // Settled snow: soft dunes, a granular skin, and single crystals that wink.
     vec2 a=p.xz+p.y*vec2(.61,.43);
     float g1=noise(a*4.3),g2=noise(a*17.),near=1.-smoothstep(.08,.32,fwidth(a.x)*58.);
     n=normalize(n+.42*vec3(g1-.5,0.,noise(a.yx*4.3+9.)-.5)+.26*vec3(g2-.5,0.,noise(a.yx*17.+4.)-.5));
     pig*=.86+.13*g1+.09*g2;wrap=.55;gloss=0.;
     if(near>.01){
       float g3=noise(a*58.);n=normalize(n+near*.30*vec3(g3-.5,.0,noise(a.yx*58.+2.)-.5));pig*=1.+near*.11*(g3-.5);
       vec2 grit=a*210.;vec2 cell=floor(grit),gf=fract(grit)-.5;
       float wink=pow(sat(dot(normalize(vec3(hash(cell)-.5,.7,hash(cell+9.)-.5)),normalize(direct+eye))),30.);
       pig+=(1.-smoothstep(.25,.9,fwidth(grit.x)))*step(.80,hash(cell+3.))*wink*exp(-dot(gf,gf)*18.)*2.2;
     }
   }else if(k==3){
     float g=noise(u*vec2(1.6,17.))*.55+noise(u*vec2(5.,64.))*.30;
     pig*=.72+.46*g;gloss=.30;
   }else if(k==4){
     metal=1.;pig*=.94+.09*noise(p.xy*23.+p.z*19.);
   }else if(k==5){
     gloss=.28;pig*=.85+.25*noise(p.xy*31.+p.z*17.);
   }else if(k==6){
     float pile=noise(u*vec2(170.,158.)),nap=noise(u*vec2(11.,6.));
     pig*=.60+.20*pile+.20*nap;sheenAmt=.85;
   }else if(k==7){
     // Brushed lacquer keeps a trace of the turned wood below it.
     gloss=.56;pig*=.95+.10*(noise(vec2(p.x+p.z,p.y)*vec2(7.,41.))-.5);
     n=normalize(n+.030*vec3(noise(p.xy*27.)-.5,noise(p.yz*27.)-.5,noise(p.zx*27.)-.5));
   }else if(k==13){
     // Wrapping paper. Each pigment has its own print, foiled in gold or silver.
     float crisp=1.-smoothstep(.02,.085,max(fwidth(u.x),fwidth(u.y))),foil=0.;vec3 leaf=vec3(.80,.55,.24);
     if(ink.b>ink.r*1.6){                       // navy: silver snowflakes
       vec2 g=u*4.2;g.x+=.5*mod(floor(g.y),2.);vec2 f=fract(g)-.5;float r=length(f),an=atan(f.y,f.x)+hash(floor(g))*1.;
       float w=r*abs(sin(an*3.)),rib=abs(r-.20-.05*cos(an*6.));
       foil=(1.-smoothstep(.018,.034,w))*step(r,.34)+(1.-smoothstep(.012,.026,rib))*(1.-smoothstep(.05,.10,w));
       leaf=vec3(.70,.78,.92);
     }else if(ink.r>ink.g*2.4){                 // crimson: paired gold pinstripes
       float f=abs(fract(u.x*7.)-.5);
       foil=(1.-smoothstep(.030,.046,abs(f-.10)))*.9+(1.-smoothstep(.012,.026,abs(f-.24)))*.7;
       pig*=.88+.24*step(.33,f);
     }else if(ink.g>ink.r*1.15){                // green: tartan
       vec2 f=abs(fract(u*3.4)-.5);
       pig*=(1.-.34*step(.30,f.x))*(1.-.34*step(.30,f.y))*(1.+.35*step(f.x,.09)+.35*step(f.y,.09));
       pig+=vec3(.13,.008,.012)*((1.-smoothstep(.02,.035,abs(f.x-.2)))+(1.-smoothstep(.02,.035,abs(f.y-.2))));
       foil=max(1.-smoothstep(.007,.018,f.x),1.-smoothstep(.007,.018,f.y))*.8;
     }else{                                     // ivory: gold stars and red berries
       vec2 g=u*6.;g.x+=.5*mod(floor(g.y),2.);vec2 id=floor(g),f=fract(g)-.5;float r=length(f),an=atan(f.x,f.y);
       float st5=r*(1.+.55*cos(an*5.));
       if(mod(id.x+id.y*2.,3.)<.5)pig=mix(pig,vec3(.36,.02,.03),(1.-smoothstep(.12,.15,r))*crisp);
       else foil=1.-smoothstep(.17,.21,r*(1.35-.55*cos(an*5.)));
     }
     foil*=crisp;pig=mix(pig,leaf,sat(foil));metal=.75*sat(foil);
     float crease=noise(u*vec2(5.,3.)+p.x*3.);
     n=normalize(n+.07*vec3(crease-.5,noise(u*vec2(3.,6.)+7.)-.5,noise(u*4.+3.)-.5));gloss=.30;
   }else if(k==14){
     // Satin catches light in long bands across the weave.
     float weft=noise(u*vec2(26.,190.));
     pig*=.80+.26*weft;gloss=.34;sheenAmt=.75;
     n=normalize(n+.05*vec3(noise(u*vec2(9.,3.))-.5,weft-.5,0.));
   }else if(k==15){
     // Stair runner: a woven border and a small damask field. u.y runs across it.
     float e=min(u.y,.90-u.y),pile=noise(u*vec2(160.,150.)),wv=max(fwidth(u.x),fwidth(u.y));
     float crisp=1.-smoothstep(.010,.040,wv);
     float gold=(1.-smoothstep(.012,.012+wv,abs(e-.075)))+(1.-smoothstep(.005,.005+wv,abs(e-.115)));
     vec2 g=vec2(u.x,u.y-.45)*vec2(6.4,6.4);vec2 f=fract(g+vec2(.5*mod(floor(g.y),2.),0.))-.5;
     float r=length(f),an=atan(f.y,f.x);
     float motif=(1.-smoothstep(.02,.06,abs(r-.26-.09*cos(an*4.))))*step(.14,e);
     pig*=(.60+.34*pile)*(1.-.34*step(e,.062));
     pig=mix(pig,pig*1.9+vec3(.03,.012,.004),motif*crisp*.55);
     pig=mix(pig,vec3(.62,.38,.13)*(.7+.4*pile),sat(gold));sheenAmt=.70;
   }else if(k==8){
     float rib=line(fract(u.x/.34+.5)-.5,.07);
     float age=fbm(p.xz*1.7+p.y*.9);
     pig=mix(pig,pig*vec3(1.6,.80,.45),smoothstep(.52,.78,age)*.7)*(.80+.34*age);
     ao*=1.-.30*rib;gloss=.24;
   }else if(k==9){
     vec2 b=vec2(u.x/.30,u.y/.22);b.x+=.5*mod(floor(b.y),2.);
     float lap=fract(b.y);float s=line(fract(b.x)-.5,.03);
     pig*=(.76+.38*hash(floor(b)))*(.70+.42*lap)*(1.-.35*s);gloss=.16;
     float cover=smoothstep(.34,.62,fbm(p.xz*.62+p.y*.4)+.22*n.y);
     pig=mix(pig,vec3(.66,.76,.93),cover*.85);
   }else if(k==11){gloss=.18;wrap=.3;}
   float facing=sat(dot(n,eye)),fres=pow(1.-facing,5.);
   float shade=pcf(p+norm*sign(dot(norm,eye))*.030,n),nl=dot(n,direct);
   float sun=sat((nl+wrap)/(1.+wrap));
   vec3 amb=mix(vec3(.10,.074,.060)*hearth,skylight*1.02,.5+.5*n.y);
   ao*=1.-.42*exp(-max(0.,p.y-(length(vec2(p.x,p.z-HUB))>7.2&&length(vec2(p.x,p.z-HUB))<12.4&&p.y>2.36?2.38:0.))*4.2)*(1.-sat(n.y));
   vec3 warm=candle(p,n),beams=movers6(p,n);
   warm+=bracket(p,n);
   vec3 lightIn=(amb+keylight*(.05+.62*sun*shade)*.82)*house()+beams*.62;
   vec3 c=pig*(lightIn+warm)*ao*(1.-.72*metal);
   if(k==2)c+=vec3(.05,.085,.17)*house()*(1.-sun*.6);
   vec3 r=reflect(-eye,n);
   if(metal>0.||gloss>.2){
     vec3 env=surroundings(r)*(.45+.55*house());
     float bright=max(.035,mix(.045,1.,fres));
     c+=metal>0.?pig*env*(1.15+.6*fres)*ao+pig*warm*.12:env*bright*gloss*1.7*ao;
   }
   if(metal>0.)c=mix(c,esMetal(c,n,eye,.31),.63*metal);
   if(sheenAmt>0.)c+=ink*(warm+amb*house()*1.5+.35*beams)*pow(1.-facing,2.4)*sheenAmt;
   vec3 h=normalize(direct+eye);
   c+=keylight*pow(sat(dot(n,h)),mix(18.,120.,sat(gloss+metal)))*(gloss*.7+metal*.9)*shade*house();
   gl_FragColor=vec4(airy(c,p),1.);
 }`);
 solid.vertexShader=solid.vertexShader
   .replace('varying vec3 worldP','attribute vec3 tone;attribute float sort;varying float kind;\n varying vec3 worldP')
   .replace('ink=instanceColor;','ink=instanceColor;\n  #endif\n  ink*=tone;kind=sort;\n  #ifdef USE_NOTHING');

 // ---------------------------------------------------------------- solid builder
 function solidMesh(){return {p:[],n:[],u:[],c:[],k:[]}}
 const tones=new Map();
 function toneOf(hex){let c=tones.get(hex);if(!c)tones.set(hex,c=rgb(hex).toArray());return c}
 function vert(m,p,n,a,b,col,kind){m.p.push(p.x,p.y,p.z);m.n.push(n.x,n.y,n.z);m.u.push(a,b);m.c.push(...toneOf(col));m.k.push(kind)}
 function tri(m,a,b,c,na,nb,nc,ua,ub,uc,col,kind){vert(m,a,na,...ua,col,kind);vert(m,b,nb,...ub,col,kind);vert(m,c,nc,...uc,col,kind)}
 function quad(m,a,b,c,d,col,kind,n=null,uv=null){
   const nn=n||b.clone().sub(a).cross(d.clone().sub(a)).normalize();
   const w=a.distanceTo(b),h=a.distanceTo(d),t=uv||[[0,0],[w,0],[w,h],[0,h]];
   tri(m,a,b,c,nn,nn,nn,t[0],t[1],t[2],col,kind);tri(m,a,c,d,nn,nn,nn,t[0],t[2],t[3],col,kind)
 }
 // Metric UVs on all faces, so masonry and grain keep one scale everywhere. Edges are
 // eased: face normals run into the bevel, which catches a highlight like worn stone.
 function block(m,x,y,z,w,h,d,col,kind,rot=null,taper=1,ease=.013){
   const half=[w*.5,h*.5,d*.5],c=Math.min(ease,.16*Math.min(w,h,d)),o=x+z;
   const P=(s,ax)=>{
     const v=s.map((q,i)=>q*(half[i]-(i===ax?0:c))),k=s[1]>0?taper:1,p=V(v[0]*k,v[1],v[2]*k);
     return (rot?p.applyQuaternion(rot):p).add(V(x,y,z))
   };
   const N=(s,ax)=>{const n=V(ax===0?s[0]:0,ax===1?s[1]:0,ax===2?s[2]:0);return rot?n.applyQuaternion(rot):n};
   const UV=(s,ax)=>ax===0?[o+d*.5*(1+s[2]),y+half[1]*(1+s[1])]:ax===1?[o+half[0]*(1+s[0]),y+half[2]*(1+s[2])]:[o+half[0]*(1+s[0]),y+half[1]*(1+s[1])];
   const emit=(list,uvAxis)=>{
     const p=list.map(([s,a])=>P(s,a)),n=list.map(([s,a])=>N(s,a)),t=list.map(([s,a])=>UV(s,uvAxis??a));
     const out=n.reduce((a,b)=>a.add(b),V()),turn=p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).dot(out)<0;
     for(let i=1;i<p.length-1;i++){const [b,e]=turn?[i+1,i]:[i,i+1];tri(m,p[0],p[b],p[e],n[0],n[b],n[e],t[0],t[b],t[e],col,kind)}
   };
   const S=(ax,a,b,q,e)=>{const s=[0,0,0];s[ax]=a;s[b]=q;s[3-ax-b]=e;return s};
   for(let ax=0;ax<3;ax++)for(const a of [-1,1]){const b=(ax+1)%3;emit([[-1,-1],[1,-1],[1,1],[-1,1]].map(([q,e])=>[S(ax,a,b,q,e),ax]))}
   if(c<.003)return;
   for(const [a,b] of [[0,1],[1,2],[2,0]])for(const i of [-1,1])for(const j of [-1,1])
     emit([[S(a,i,b,j,-1),a],[S(a,i,b,j,1),a],[S(a,i,b,j,1),b],[S(a,i,b,j,-1),b]],a);
   for(const i of [-1,1])for(const j of [-1,1])for(const k of [-1,1])emit([0,1,2].map(a=>[[i,j,k],a]),0)
 }
 // Sweep a 2D profile [side, up] along a path. fn(u) gives {p, s, k?, up?}.
 function sweep(m,fn,profile,n,col,kind,{smooth=false,closed=false,caps=false,u0=0}={}){
   const pts=closed?[...profile,profile[0]]:profile,rows=[];
   const flat=[];let run=0;const vs=[0];
   for(let j=0;j<pts.length-1;j++){
     const [a,b]=pts[j],[c,d]=pts[j+1],L=Math.hypot(c-a,d-b)||1e-6;
     flat.push([(d-b)/L,-(c-a)/L]);run+=L;vs.push(run)
   }
   const nrm=(j,end)=>{
     if(!smooth)return flat[j];
     const i=j+end,prev=flat[i-1]||(closed?flat.at(-1):flat[i]),next=flat[i]||(closed?flat[0]:flat[i-1]);
     const x=prev[0]+next[0],y=prev[1]+next[1],l=Math.hypot(x,y)||1;return [x/l,y/l]
   };
   let len=u0;
   for(let i=0;i<=n;i++){
     const f=fn(i/n),up=f.up||Y,g=f.k??1,w=f.w??1;
     const q=pts.map(([a,b])=>f.p.clone().addScaledVector(f.s,a*w).addScaledVector(up,b*g));
     // Measure along the widest edge. A lathe turns on the spot, yet still has girth.
     if(i)len+=Math.max(...q.map((v,j)=>v.distanceTo(rows[i-1].q[j])));
     rows.push({f,len,q,up})
   }
   for(let i=0;i<n;i++)for(let j=0;j<pts.length-1;j++){
     const A=rows[i],B=rows[i+1];
     const N=(R,e)=>{const [x,y]=nrm(j,e);return R.f.s.clone().multiplyScalar(x).addScaledVector(R.up,y)};
     const a=A.q[j],b=B.q[j],c=B.q[j+1],d=A.q[j+1];
     tri(m,a,b,c,N(A,0),N(B,0),N(B,1),[A.len,vs[j]],[B.len,vs[j]],[B.len,vs[j+1]],col,kind);
     tri(m,a,c,d,N(A,0),N(B,1),N(A,1),[A.len,vs[j]],[B.len,vs[j+1]],[A.len,vs[j+1]],col,kind)
   }
   if(caps)for(const R of [rows[0],rows[n]])for(let j=1;j<pts.length-2+(closed?0:1);j++)quad(m,R.q[0],R.q[j],R.q[j+1],R.q[0],col,kind)
 }
 function lathe(m,x,y,z,profile,col,kind,seg=12,sy=1,sr=1){
   const c=V(x,y,z);
   sweep(m,u=>{const a=u*tau;return {p:c,s:V(cos(a),0,sin(a)),k:sy,w:sr}},profile,seg,col,kind,{smooth:true});
 }
 // A lobed cap of snow: wider and thicker where the wind left it.
 function drift(m,x,y,z,profile,seg=26,wild=1){
   const c=V(x,y,z),k=x*3.1+z*5.7+y;
   sweep(m,u=>{const a=u*tau,l=sin(a*2.+k)*.5+sin(a*3.+k*1.7)*.32+sin(a*7.+k)*.16;
     return {p:c,s:V(cos(a),0,sin(a)),k:1+.16*wild*l,w:1+.050*wild*l}},profile,seg,snow,SNOW,{smooth:true})
 }
 const ball=(m,p,r,col,kind,q=Q(),sw=16,sh=12)=>add(m,new T.SphereGeometry(1,lite?Math.max(4,sw>>1):sw,lite?Math.max(3,sh>>1):sh),col,kind,new T.Matrix4().compose(p,q,Array.isArray(r)?V(...r):V(r,r,r)));
 // Ribbon with a creased face and a fine metallic selvedge on both edges.
 function ribbon(m,fn,n,half,col,kind,edge=0){
   sweep(m,fn,[[-half,-.10*half],[-half*.52,.10*half],[0,-.04*half],[half*.52,.10*half],[half,-.10*half]],n,col,kind,{smooth:true});
   if(edge)for(const s of halves)sweep(m,fn,[[s*half*.90,-.02*half],[s*half*1.05,-.06*half]],n,edge,GOLD)
 }
 function rod(m,a,b,r,col,kind,seg=6){
   const ax=b.clone().sub(a).normalize(),s=ax.clone().cross(abs(ax.y)>.9?V(1,0,0):Y).normalize(),t=ax.clone().cross(s);
   const L=a.distanceTo(b);
   for(let i=0;i<seg;i++){
     const n0=s.clone().multiplyScalar(cos(i*tau/seg)).addScaledVector(t,sin(i*tau/seg));
     const n1=s.clone().multiplyScalar(cos((i+1)*tau/seg)).addScaledVector(t,sin((i+1)*tau/seg));
     const p=(o,n)=>o.clone().addScaledVector(n,r);
     tri(m,p(a,n0),p(a,n1),p(b,n1),n0,n1,n1,[0,0],[.1,0],[.1,L],col,kind);tri(m,p(a,n0),p(b,n1),p(b,n0),n0,n1,n0,[0,0],[.1,L],[0,L],col,kind)
   }
 }
 function tubeAlong(m,fn,n,r,col,kind,seg=5){
   const pts=Array.from({length:n+1},(_,i)=>fn(i/n));
   sweep(m,u=>{
     const i=Math.round(u*n),t=(pts[Math.min(n,i+1)]).clone().sub(pts[Math.max(0,i-1)]).normalize();
     const s=t.clone().cross(abs(t.y)>.95?V(1,0,0):Y).normalize();
     return {p:pts[i],s,up:s.clone().cross(t)}
   },Array.from({length:seg+1},(_,i)=>[r*cos(i*tau/seg),r*sin(i*tau/seg)]),n,col,kind,{smooth:true})
 }
 function add(m,g,col,kind,mx=null,uvScale=1){
   const a=g.index?g.toNonIndexed():g,p=a.attributes.position,n=a.attributes.normal,u=a.attributes.uv;
   const nm=mx?new T.Matrix3().getNormalMatrix(mx):null;
   for(let i=0;i<p.count;i++){
     const v=V(p.getX(i),p.getY(i),p.getZ(i)),w=V(n.getX(i),n.getY(i),n.getZ(i));
     if(mx){v.applyMatrix4(mx);w.applyMatrix3(nm).normalize()}
     vert(m,v,w,u?u.getX(i)*uvScale:0,u?u.getY(i)*uvScale:0,col,kind)
   }
   g.dispose();if(a!==g)a.dispose()
 }
 function bake(m){
   const g=new T.BufferGeometry();
   for(const [id,a,s] of [['position',m.p,3],['normal',m.n,3],['uv',m.u,2],['tone',m.c,3],['sort',m.k,1]])g.setAttribute(id,new T.Float32BufferAttribute(a,s));
   return g
 }
 const one=V(1,1,1),white=0xffffff;
 const put=(g,p=V(),q=Q(),s=one)=>place(g,p,s,q,white,solid);
 const yard=solidMesh();                       // everything that exists only once

 // ---------------------------------------------------------------- palette
 const lime=0x8d8aa0,limeDark=0x5d5b74,limePale=0xb3adb9,snow=0xc6d6f2,walnut=0x5a2f1d,gilt=0xe0a94c,iron=0x1b1d2c;
 const berry=0x9c1526,wine=0x6d0d1d,verdigris=0x3f7f78,slate=0x343a55,fir=0x12402a,ember=0xffc878,ivory=0xe9e0d2;

 // ---------------------------------------------------------------- deck
 // A lacquered parquet disc with a brass compass, set into iced granite. Its mirror
 // is traced against the actual courtyard plan, so no second scene pass is needed.
 const deck=matter(`
 uniform float frost;
 float bay(float a){return (abs(a)-.6135)/.213;}
 vec3 nightMirror(vec3 p,vec3 r,float rough){
   vec3 c=mix(vec3(.085,.13,.29),vec3(.012,.024,.075),smoothstep(0.,.75,r.y));
   vec2 q=vec2(p.x,p.z-HUB),d=r.xz;
   float A=dot(d,d),B=dot(q,d);
   // Palace drum, 14 m.
   float D=B*B-A*(dot(q,q)-196.);
   float t=(-B+sqrt(max(0.,D)))/max(.0001,A);
   vec3 h=p+r*t;
   float a=atan(h.x,-(h.z-HUB)),k=bay(a);
   float soft=.07+rough*.55+.010*t;
   if(k>0.&&k<6.&&h.y<11.){
     float x=(fract(k)-.5)*2.99;
     c=mix(vec3(.050,.050,.085),c,smoothstep(8.3,8.9,h.y));
     float top=1.-smoothstep(6.1-soft,6.6+soft,h.y+.9*x*x);
     float win=(1.-smoothstep(.56-soft,.60+soft,abs(x)))*smoothstep(4.0-soft,4.2+soft,h.y)*top;
     float door=(1.-smoothstep(.76-soft,.84+soft,abs(x)))*(1.-smoothstep(2.3-soft,2.8+soft,h.y+.6*x*x));
     c+=vec3(1.,.60,.25)*(win*1.05+door*.62)*hearth;
   }
   // The tree in its own upright plane.
   float tz=(-11.05-p.z)/min(-.0001,r.z);
   if(tz>0.){
     vec3 m=p+r*tz;float v=(m.y-3.05)/5.6;
     float w=2.0*pow(sat(1.-v),.9);
     float body=(1.-smoothstep(w-soft*2.,w+soft*2.,abs(m.x)))*smoothstep(-.03,.05,v)*step(v,1.);
     c=mix(c,vec3(.018,.050,.034)+vec3(1.,.66,.30)*(.16+.60*pow(noise(m.xy*vec2(5.5,3.4)),4.))*hearth*(1.+.5*joy),body);
     float s2=dot((m.xy-vec2(0.,8.9))*vec2(1.,.55),(m.xy-vec2(0.,8.9))*vec2(1.,.55));
     c+=vec3(1.,.80,.46)*(exp(-s2*3.2)*1.5+.24*exp(-s2*.35))*hearth*(1.+.5*joy);
   }
   // Stairs and terrace occlude the lower part.
   float E=B*B-A*(dot(q,q)-49.);
   if(E>0.&&dot(q,q)<49.){
     float f=(-B+sqrt(E))/max(.0001,A);vec3 g=p+r*f;
     float b=abs(atan(g.x,-(g.z-HUB)));
     float rim=b<.49?3.28:b<1.10?mix(3.28,.95,(b-.49)/.60):0.;
     float hit=1.-smoothstep(rim-soft*.6,rim+soft*.6,g.y);
     vec3 wall=vec3(.060,.054,.074)*(.45+.55*house())+vec3(.30,.16,.06)*exp(-abs(g.y-1.)*.8)*.32*hearth;
     float niche=(1.-smoothstep(.50-soft,.60+soft,abs(fract(b*7./1.80+.5)-.5)*1.80))*(1.-smoothstep(1.55-soft,1.9+soft,g.y))*step(b,.386);
     wall=mix(wall,vec3(.10,.27,.52),niche*.75);
     c=mix(c,wall,hit);
   }
   // Long soft streaks below each lantern group.
   vec3 pp=vec3(abs(p.x),p.yz),rr=vec3(r.x*(p.x<0.?-1.:1.),r.yz);
   for(int i=0;i<2;i++){
     vec3 w=lamps[i].xyz-pp;float s=max(0.,dot(w,rr));vec3 e=w-rr*s;
     c+=lampTint[i]*exp(-dot(e.xz,e.xz)*7.-e.y*e.y*1.1)*.62*hearth;
   }
   return c;
 }
 void main(){
   vec3 p=worldP,n=vec3(0.,1.,0.),eye=normalize(cameraPosition-p);
   float r0=length(p.xz),a=atan(p.x,-p.z),px=max(length(fwidth(p.xz)),.0004);
   float rh=length(vec2(p.x,p.z-HUB));
   vec3 pig;float gloss,rough,brass=0.,glow=0.;
   if(r0<5.42){
     // Radial walnut planks, staggered ring by ring.
     float ring=r0<2.44?0.:floor((r0-2.62)/.93)+1.;
     float count=ring<1.?32.:floor(26.+ring*13.);
     float seg=(a/6.2831853+.5)*count+.5*mod(ring,2.);
     float id=hash(vec2(floor(seg),ring+3.));
     float edge=abs(fract(seg)-.5)*6.2831853*r0/count;
     float half_=3.1415927*r0/count;
     float seam=1.-smoothstep(.003,.003+px,half_-edge);
     if(ring>0.)seam=max(seam,1.-smoothstep(.003,.003+px,abs(fract((r0-2.62)/.93+.5)-.5)*.93));
     vec2 g=vec2(r0,a*r0);
     float grain=noise(g*vec2(1.6,34.)+id*40.)*.55+noise(g*vec2(4.,96.)+id*17.)*.32;
     pig=mix(vec3(.175,.078,.045),vec3(.335,.165,.088),grain*.75+.32*id);
     // Sixteen-point compass in maple and ebony with a brass outline.
     float s8=abs(mod(a+.3926991,.7853982)-.3926991);
     float s16=abs(mod(a,.7853982)-.3926991);
     float longR=2.36*.26/(.26*cos(s8)+(1.-.26*cos(.3926991))/sin(.3926991)*sin(s8));
     float shortR=1.62*.34/(.34*cos(s16)+(1.-.34*cos(.3926991))/sin(.3926991)*sin(s16));
     if(r0<2.44){
       pig=mix(vec3(.105,.050,.034),vec3(.16,.078,.048),grain);
       float side=step(0.,sin((a+.0)*8.));
       if(r0<shortR)pig=mix(vec3(.30,.115,.060),vec3(.42,.19,.095),side)*(.8+.4*grain);
       if(r0<longR)pig=mix(vec3(.50,.31,.17),vec3(.66,.45,.26),side)*(.84+.3*grain);
       float e1=r0-longR,e2=r0-shortR;
       brass=max(1.-smoothstep(.007,.007+px,abs(e1)*px/max(px,fwidth(e1))),(1.-smoothstep(.005,.005+px,abs(e2)*px/max(px,fwidth(e2))))*step(longR,r0));
       seam*=.35;
     }
     brass=max(brass,1.-smoothstep(.016,.016+px,abs(r0-2.44)));
     brass=max(brass,1.-smoothstep(.009,.009+px,abs(r0-2.60)));
     brass=max(brass,1.-smoothstep(.030,.030+px,abs(r0-5.36)));
     pig*=1.-.62*seam;
     n=normalize(vec3((id-.5)*.012+(grain-.5)*.010,1.,(hash(vec2(id,7.))-.5)*.012));
     gloss=.92;rough=.05+.10*grain;
   }else{
     // Granite flags in courses around the courtyard, glazed with ice.
     float arc=atan(p.x,-(p.z-HUB));
     float course=floor(rh/.92),cnt=floor(max(6.,course*6.2));
     float seg=(arc/6.2831853+.5)*cnt+.5*mod(course,2.);
     float id=hash(vec2(floor(seg),course));
     float jx=(.5-abs(fract(seg)-.5))*6.2831853*rh/cnt,jy=(.5-abs(fract(rh/.92)-.5))*.92;
     float joint=1.-smoothstep(.010,.010+px*1.2,min(jx,jy));
     float g=noise(p.xz*2.1),fine=noise(p.xz*37.);
     pig=mix(vec3(.070,.080,.118),vec3(.150,.158,.205),.42*id+.30*g+.28*fine)*(1.-.55*joint);
     // Swept stage, snow gathering towards the walls and in the joints.
     float drift=fbm(p.xz*.62);
     float cover=smoothstep(.40,.74,drift*.62+.085*(max(rh,r0*.96)-6.6)+.10*joint);
     cover*=smoothstep(5.8,8.2,max(rh,r0*.95));
     glow=0.;
     n=normalize(vec3((g-.5)*.035+(fine-.5)*.02,1.,(noise(p.zx*2.1+9.)-.5)*.035));
     gloss=.74;rough=.16+.18*g;
     brass=0.;
     pig=mix(pig,vec3(.60,.70,.88)*(.88+.16*noise(p.xz*9.)),cover);
     gloss*=1.-cover;
     n=normalize(n+cover*vec3(noise(p.xz*4.)-.5,0.,noise(p.zx*4.+3.)-.5)*.5);
     float led=exp(-abs(r0-5.47)*22.);
     glow=led*(.36+.9*joy);
   }
   float ao=1.;
   float w7=abs(atan(p.x,-(p.z-HUB)));
   if(w7<1.09)ao*=1.-.62*exp(-max(0.,7.-rh)*3.2)*step(rh,7.05);
   float shade=pcf(p,vec3(0.,1.,0.));
   float d2=dot(p.xz,p.xz);
   vec3 beams=movers6(p,n);
   vec3 warm=candle(p,n);
   vec3 c=pig*((skylight*.80+keylight*(.05+.46*shade))*house()+warm*.92+beams*.95)*ao;
   c+=pig*vec3(1.,.86,.66)*(.80*exp(-d2*.17)+.24*exp(-d2*.035))*house();
   float facing=sat(dot(n,eye)),fres=.055+.945*pow(1.-facing,5.);
   vec3 rr=reflect(-eye,n);rr.y=abs(rr.y);
   vec3 mir=nightMirror(p,normalize(rr),rough);
   float dry=.25+1.10*min(1.,sheen);
   c+=mir*(fres*1.25+.10)*gloss*(dry+.42*frost)*mix(.72,1.,ao);
   c=mix(c,esDeck(c,p,rough,.51),sat(gloss));
   c+=beams*gloss*(.10+.25*fres);
   vec3 metal=vec3(.92,.64,.30)*(surroundings(rr)*1.5+warm*.6+.18*house());
   c=mix(c,metal*ao,brass*.92);
   c+=vec3(1.,.62,.26)*glow*hearth*.75;
   c*=1.-singer*(.66*exp(-dot(p.xz*vec2(7.,24.),p.xz))+.15*exp(-dot(p.xz*vec2(2.4,2.8),p.xz)));
   gl_FragColor=vec4(airy(c,p),1.);
 }`,{frost});
 behind(new T.PlaneGeometry(64,58).rotateX(-PI/2),deck,V(0,0,-4));

 // ---------------------------------------------------------------- night sky
 const heavens=matter(`
 float peaks(float x,float s){return noise(vec2(x*s,3.1))*.55+noise(vec2(x*s*2.3,8.7))*.28+noise(vec2(x*s*6.1,1.9))*.12+noise(vec2(x*s*15.,4.4))*.05;}
 vec3 starfield(vec2 q,float cells,float keep,float size){
   vec2 g=q*cells,c=floor(g),f=fract(g)-.5;
   float k=hash(c);if(k<keep)return vec3(0.);
   vec2 o=vec2(hash(c+3.7),hash(c+9.1))*.6-.3;
   float d=length((f-o)*vec2(cos(q.y),1.));
   float mag=pow((k-keep)/(1.-keep),2.4);
   float tw=.72+.28*sin(sec*(1.1+2.*hash(c+5.))+k*300.);
   return mix(vec3(.66,.78,1.),vec3(1.,.86,.68),step(.72,hash(c+1.)))*exp(-d*d*size)*(.28+1.5*mag)*tw;
 }
 void main(){
   vec3 d=normalize(worldP-vec3(0.,2.9,2.));
   // The wrap sits in the wings, so the view towards the audience has no seam.
   float az=d.z>0.?2.6+atan(-d.x,d.z):atan(d.x,-d.z),el=asin(clamp(d.y,-1.,1.));
   float lift=sat(el/1.2);
   vec3 c=mix(vec3(.085,.135,.305),vec3(.010,.018,.062),pow(lift,.55));
   c+=vec3(.16,.105,.13)*exp(-max(0.,el)*13.);
   // Milky way leaning behind the tree.
   float band=el-.62-.42*(az+.15);
   float dust=fbm(vec2(az*3.1,el*3.1)+4.);
   float milk=exp(-band*band*14.)*(.35+.95*dust*dust);
   c+=mix(vec3(.15,.22,.46),vec3(.36,.28,.42),sat(dust*1.5-.4))*milk*.72;
   vec2 q=vec2(az,el);
   c+=starfield(q,58.,.86,42.)*(.7+1.2*milk);
   c+=starfield(q+3.,120.,.80,30.)*(.42+1.3*milk);
   c+=starfield(q+7.,23.,.93,150.)*1.5;
   // Moon, with a thin lit veil.
   vec2 mo=vec2(az+.172,el-.222);float md=length(mo);
   float face=1.-smoothstep(.0335,.0348,md);
   float seas=.80+.32*fbm(mo*58.+2.);
   c+=vec3(.30,.40,.66)*(exp(-md*7.5)*.42+exp(-md*30.)*.60);
   c=mix(c,vec3(.98,.96,.88)*seas*1.06,face);
   float veil=fbm(vec2(az*2.4+sec*.006,el*8.5));
   float cloud=smoothstep(.50,.86,veil)*smoothstep(.05,.22,el)*(1.-smoothstep(.40,.85,el));
   c=mix(c,vec3(.115,.150,.27)+vec3(.34,.40,.55)*exp(-md*4.2),cloud*.55);
   // Snowy ranges, foothill forest, then the village below the palace.
   float far=.075+.17*pow(1.-abs(2.*peaks(az+4.,1.9)-1.),2.2)*(.55+.45*noise(vec2(az*3.7,2.)))+.016*noise(vec2(az*46.,3.));
   if(el<far){
     float e=(far-el);
     // Ridged relief lit by the moon from the left: snow on the lee, rock on the scarps.
     vec2 q=vec2(az*11.,e*21.);q.x+=.55*(noise(q*.7+4.)-.5);
     vec2 dx=vec2(.16,.05);
     float a1=abs(2.*noise(q+vec2(e*9.,0.))-1.),b1=abs(2.*noise(q+dx+vec2(e*9.,0.))-1.);
     float a2=abs(2.*noise(q*2.9-vec2(e*17.,3.))-1.),b2=abs(2.*noise(q*2.9+dx*1.6-vec2(e*17.,3.))-1.);
     float slope=(b1-a1)*2.3+(b2-a2)*1.15,lit=smoothstep(-.38,.62,slope);
     float rock=smoothstep(.45,.80,a1*.65+a2*.5)*smoothstep(.01,.06,e);
     vec3 m=mix(vec3(.050,.078,.180),vec3(.36,.45,.68),lit*(.35+.65*exp(-e*9.)));
     m=mix(m,vec3(.045,.062,.130),rock*.62);
     c=mix(m,vec3(.085,.120,.250),smoothstep(.03,.17,e)*.88);
   }
   float hill=.052+.075*(peaks(az+9.,2.7)-.40);
   float saw=.011*abs(fract(az*61.)-.5)+.008*abs(fract(az*103.+.3)-.5);
   if(el<hill+saw){
     float e=hill+saw-el;
     c=mix(vec3(.026,.046,.092),vec3(.20,.26,.42),.20+.30*smoothstep(.0,.05,e)*fbm(vec2(az*34.,el*96.)));
     vec2 g=vec2(az*97.,el*128.),cell=floor(g);vec2 f=fract(g)-.5+.55*(vec2(hash(cell+11.),hash(cell+17.))-.5);
     float town=smoothstep(.36,.05,abs(az))*smoothstep(-.10,-.02,el)*smoothstep(hill-.012,hill-.035,el);
     vec2 cw=abs(fract(g)-.5);float on=step(.60,hash(cell+2.))*town*smoothstep(.5,.36,max(cw.x,cw.y));
     float tw=.8+.2*sin(sec*1.7+hash(cell)*50.);
     c+=vec3(1.,.63,.27)*on*(exp(-dot(f,f)*34.)*1.25+exp(-dot(f,f)*7.)*.26)*tw*hearth;
     c+=vec3(.50,.28,.11)*town*.17*hearth;
   }
   // Chapel spire breaking the hill line, left of centre.
   vec2 ch=vec2(az+.155,el+.01);
   float body=step(abs(ch.x),.0085)*step(ch.y,.088),spire=step(abs(ch.x),.0105*(1.-(ch.y-.088)/.058))*step(.088,ch.y)*step(ch.y,.146);
   if(body+spire>0.&&el>-.05){
     c=mix(vec3(.040,.055,.110),vec3(.36,.45,.66),spire*step(ch.x,0.)*.62);
     c+=vec3(1.,.70,.33)*body*step(abs(ch.x),.0030)*step(abs(ch.y-.066),.010)*1.3*hearth;
   }
   float show=house();
   gl_FragColor=vec4(c*(.40+.60*min(1.15,show))*step(.0005,showLight),1.);
 }`,{},{depthWrite:false});
 behind(new T.SphereGeometry(78,48,28),heavens).renderOrder=.6;
 // These three programs can link while the courtyard geometry is built.
 kit.primeSurfaces?.(solid,deck,heavens);

 // ---------------------------------------------------------------- terrace and stairs
 const R0=7,R1=8.9,FOOT=1.082,HEAD=.49,STEPS=14,rise=DECK/STEPS,run=(FOOT-HEAD)/STEPS;
 const arcPath=(r,a,b,y)=>u=>{const t=lerp(a,b,u);return {p:polar(r,t,y),s:inward(t)}};
 // Front wall with plinth, string course and a moulded cornice (profile faces the singer).
 sweep(yard,arcPath(R0,-HEAD,HEAD,0),[[.10,0],[.10,.30],[.05,.36],[0,.38],[0,1.98]],36,lime,ASHLAR);
 sweep(yard,arcPath(R0,-HEAD-.012,HEAD+.012,1.98),[[0,0],[.05,.02],[.05,.09],[.13,.17],[.17,.21],[.17,.32],[.21,.34],[.21,.40],[-.42,.40]],36,limePale,STONE);
 // Paved terrace top, snow swept back from a central path.
 sweep(yard,arcPath(R0-.16,-HEAD,HEAD,DECK),[[0,0],[-2.06,0]],28,limeDark,ASHLAR);
 sweep(yard,arcPath(R1,-.64,.64,DECK),[[0,0],[-3.62,0]],34,limeDark,ASHLAR);
 sweep(yard,arcPath(12.5,-.64,.64,0),[[0,0],[0,DECK]],24,limeDark,ASHLAR);
 for(const s of halves){
   const e=s*.64;
   quad(yard,polar(R1,e,0),polar(12.5,e,0),polar(12.5,e,DECK),polar(R1,e,DECK),lime,ASHLAR);
   sweep(yard,u=>({p:polar(lerp(R1,12.5,u),e,DECK),s:V(-s*cos(e),0,-sin(abs(e)))}),[[.08,-.40],[.08,-.10],[.14,-.02],[.14,.02],[-.1,.02]],4,limePale,STONE);
   sweep(yard,arcPath(R1,s*HEAD,e,0),[[0,0],[0,DECK]],4,lime,ASHLAR);
 }
 const yLine=a=>rise*(1+(FOOT-abs(a))/run);
 for(const s of halves){
   for(let i=0;i<STEPS;i++){
     const a=s*(FOOT-i*run),b=s*(FOOT-(i+1)*run),h=(i+1)*rise,n=2;
     const face=(r0,r1,y0,y1,col,kind,off=0)=>{                        // riser
       const o=inward(a).cross(Y).multiplyScalar(-s*off);
       quad(yard,polar(r0,a,y0).add(o),polar(r1,a,y0).add(o),polar(r1,a,y1).add(o),polar(r0,a,y1).add(o),col,kind)
     };
     face(R0,R1,h-rise,h,lime,STONE);
     sweep(yard,arcPath(R0,a,b,h),[[0,0],[-(R1-R0),0]],n,limePale,STONE);
     for(const r of [R0,R1])sweep(yard,arcPath(r,a,b,0),[[0,0],[0,h]],n,lime,ASHLAR,{u0:i*run*r});
     // Rounded nosing, then the runner with a brass stair rod.
     const o=inward(a).cross(Y).multiplyScalar(-s*.022);
     rod(yard,polar(R0+.24,a,h-.018).add(o),polar(R1-.24,a,h-.018).add(o),.020,limePale,STONE,5);
     sweep(yard,arcPath(7.50,a+s*.004,b,h+.012),[[0,0],[-.90,0]],n,berry,CARPET);
     {const f=inward(a).cross(Y).multiplyScalar(-s*.030);quad(yard,polar(7.50,a,h-rise).add(f),polar(8.40,a,h-rise).add(f),polar(8.40,a,h+.012).add(f),polar(7.50,a,h+.012).add(f),berry,CARPET,null,[[0,0],[0,.9],[rise,.9],[rise,0]])}
     rod(yard,polar(7.44,a,h-rise+.030).add(o.clone().multiplyScalar(1.9)),polar(8.46,a,h-rise+.030).add(o.clone().multiplyScalar(1.9)),.011,gilt,GOLD,5);
     // Snow left in the corners the broom did not reach.
     for(const [r,d] of [[7.27,1],[8.63,-1]]){
       if(rnd()<.46)continue;
       const w=.08+.15*rnd(),k=.012+.018*rnd(),u0=.10+.25*rnd(),path=arcPath(r,a,b,h-.002);
       sweep(yard,u=>{const e=pow(sin(PI*clampN(u,.001,.999)),.6);return {...path(lerp(u0,1,u)),k:e,w:.35+.65*e}},[[.03*d,0],[.02*d,k],[-w*.45*d,k*.8],[-w*.85*d,k*.3],[-w*d,-.004]],6,snow,SNOW,{smooth:true})
     }
   }
   // Runner continues onto the paving, clear of the flat stage deck.
   const a=s*FOOT,o=inward(a).cross(Y).multiplyScalar(-s);
   const A=polar(7.50,a,.010),B=polar(8.40,a,.010),end=.62;
   quad(yard,A,B,B.clone().addScaledVector(o,end),A.clone().addScaledVector(o,end),berry,CARPET,Y,[[0,0],[0,.9],[end,.9],[end,0]]);
   const hem=A.clone().lerp(B,.5).addScaledVector(o,end),turnTo=Q(0,Math.atan2(o.x,o.z));
   block(yard,hem.x,.014,hem.z,.90,.012,.030,gilt,GOLD,turnTo);
   for(let i=0;i<30;i++){const k=(i+.5)/30-.5,e=V(k*.89,.012,.014).applyQuaternion(turnTo).add(V(hem.x,0,hem.z)),f=V(k*.89+.012*sin(i*2.3),.007,.075+.010*sin(i*1.7)).applyQuaternion(turnTo).add(V(hem.x,0,hem.z));rod(yard,e,f,.006,0xd9b36a,SATIN,4)}
   // Closed strings carry the balusters.
   for(const r of [7.12,8.78])sweep(yard,u=>{const t=s*lerp(FOOT,HEAD,u);return {p:polar(r,t,yLine(t)),s:inward(t)}},
     [[-.13,-.34],[-.13,.03],[-.10,.07],[.10,.07],[.13,.03],[.13,-.34]],22,limePale,STONE)
 }

 yield;
 const balusters=[lite?7:12,6].map((seg,far)=>{
   const m=solidMesh(),e=far?0:.010,P=[[.05,.06],[.055,.10],[.032,.14],[.036,.18],[.064,.28],[.060,.36],[.036,.50],[.030,.58],[.048,.61],[.034,.65],[.05,.68]];
   block(m,0,.01,0,.125,.10,.125,limePale,STONE,null,1,e);
   lathe(m,0,0,0,far?P.filter((_,i)=>![1,3,9].includes(i)):P,limePale,STONE,seg);
   block(m,0,.70,0,.115,.05,.115,limePale,STONE,null,1,e);
   return bake(m)
 });
 const railProfile=[[-.09,-.10],[-.12,-.06],[-.12,.00],[-.09,.03],[.09,.03],[.12,.00],[.12,-.06],[.09,-.10],[-.09,-.10]];
 const snowProfile=[[-.115,0],[-.105,.55],[-.06,.92],[0,1],[.06,.92],[.105,.55],[.115,0]];
 const newels=[];
 for(const s of halves){
   for(const r of [7.12,8.78]){
     newels.push([r,s*(FOOT+.012),0,1.28],[r,s*(HEAD-.012),DECK,1.0]);
   }
   newels.push([7.12,s*.2275,DECK,1]);
   newels.push([12.3,s*.62,DECK,1],[9.02,s*.62,DECK,1]);
 }
 // Path in metres at the baluster foot. The coping carries an uneven cap of snow.
 function balustrade(fn,length,n,far=1){
   for(let i=0;i<n;i++){const f=fn((i+.5)/n);
     if(newels.some(([r,a,y])=>{const p=polar(r,a,y);return Math.hypot(p.x-f.p.x,p.z-f.p.z)<.30&&abs(p.y-f.p.y)<.8}))continue;
     put(balusters[far],f.p,Q(0,Math.atan2(f.s.x,f.s.z)))}
   const up=(f,h)=>({p:f.p.clone().add(V(0,h,0)),s:f.s});
   const seg=Math.max(4,Math.ceil(length/.34));
   sweep(yard,u=>up(fn(u),.82),railProfile,seg,limePale,STONE);
   sweep(yard,u=>{const e=Math.min(1,14*u,14*(1-u));return {...up(fn(u),.848),k:(.052+.060*(.5+.5*sin(u*length*2.3+n)*cos(u*length*.9)))*(.35+.65*e),w:.94+.05*sin(u*length*3.7)}},snowProfile,seg*2,snow,SNOW,{smooth:true})
 }
 const strip=(r,a,b,y)=>u=>{const t=lerp(a,b,u);return {p:polar(r,t,y),s:inward(t)}};
 balustrade(strip(7.12,-.455,.455,DECK+.02),6.4,24,0);
 balustrade(strip(12.3,-.61,.61,DECK),14.8,34);
 yield;
 for(const s of halves){
   for(const r of [7.12,8.78])balustrade(u=>{const t=s*lerp(FOOT-.028,HEAD+.02,u);return {p:polar(r,t,yLine(t)+.055),s:inward(t)}},r*.55+1.1,r<8?18:22,r<8?0:1);
   balustrade(u=>({p:polar(lerp(9.15,12.05,u),s*.615,DECK),s:V(-s*cos(.615),0,-sin(.615))}),2.9,10);
 }
 // Newel posts and terrace piers with moulded caps.
 const pier=(()=>{
   const m=solidMesh();
   block(m,0,.09,0,.40,.18,.40,limePale,STONE);block(m,0,.52,0,.30,.70,.30,lime,STONE);
   for(const [x,z,w,d] of [[0,.152,.20,.012],[0,-.152,.20,.012],[.152,0,.012,.20],[-.152,0,.012,.20]])block(m,x,.52,z,w,.50,d,limePale,STONE);
   block(m,0,.90,0,.36,.07,.36,limePale,STONE);block(m,0,.96,0,.44,.06,.44,limePale,STONE);
   drift(m,0,.985,0,[[.205,-.012],[.262,-.030],[.292,-.004],[.286,.034],[.232,.066],[.12,.084],[0,.088]],lite?16:30);
   return bake(m)
 })();
 const lantern=(()=>{                              // hexagonal, 0.62 m, sits on its own foot
   const m=solidMesh(),lo=.107,hi=.150,y0=.168,y1=.445;
   lathe(m,0,0,0,[[0,0],[.112,0],[.116,.010],[.108,.022],[.060,.036],[.040,.056],[.034,.088],[.046,.100],[.046,.110],[.036,.120],[.070,.136],[.124,.146],[.130,.154],[.124,.168],[0,.168]],iron,IRON,lite?8:12);
   lathe(m,0,.099,0,[[.044,0],[.052,.006],[.044,.012]],gilt,GOLD,14);
   const at=(i,r,y)=>V(cos(i*tau/6)*r,y,sin(i*tau/6)*r),wide=v=>lerp(lo,hi,v),lift=v=>lerp(y0,y1,v);
   for(let i=0;i<6;i++){
     const g=(j,v)=>at(j,wide(v)*.965,lift(v));
     quad(m,g(i,0),g(i+1,0),g(i+1,1),g(i,1),0xffb75c,PANE,null,[[0,0],[1,0],[1,1],[0,1]]);
     rod(m,at(i,lo,y0),at(i,hi,y1),.0085,iron,IRON,6);ball(m,at(i,hi+.004,y1),.017,gilt,GOLD,Q(),5,3);
     rod(m,at(i,hi,y1),at(i+1,hi,y1),.012,iron,IRON,6);rod(m,at(i,lo,y0+.004),at(i+1,lo,y0+.004),.010,iron,IRON,6);
     // Pointed tracery in every light, tied by a gilt bead.
     const mid=(a,v)=>at(i,wide(v),lift(v)).lerp(at(i+1,wide(v),lift(v)),a),arc=k=>u=>mid(.5+k*.5*(1-u*u),.64+.30*u);
     for(const k of halves)tubeAlong(m,arc(k),4,.0042,iron,IRON,3);
     rod(m,mid(0,.64),mid(1,.64),.0042,iron,IRON,4);rod(m,mid(.5,.02),mid(.5,.64),.0032,iron,IRON,4);ball(m,mid(.5,.64),.0085,gilt,GOLD,Q(),4,3);
     // Leaf crockets stand along the eaves.
     const e=at(i+.5,.176,.462);ball(m,e,[.016,.024,.016],gilt,GOLD,Q(),4,3)
   }
   lathe(m,0,y1,0,[[.186,-.006],[.194,.004],[.188,.014],[.15,.030],[.105,.075],[.070,.105],[.058,.125],[.058,.140],[.030,.152],[.024,.176],[.040,.196],[.030,.216],[.010,.226],[.006,.252],[0,.256]],iron,IRON,lite?8:12);
   lathe(m,0,y1+.126,0,[[.058,0],[.066,.006],[.058,.012]],gilt,GOLD,14);
   drift(m,0,y1+.006,0,[[.150,.010],[.186,.000],[.194,.014],[.182,.046],[.140,.082],[.100,.112],[.070,.126],[.052,.128]],lite?12:20,.8);
   return bake(m)
 })();
 // Every point light in the courtyard is one instanced sprite batch.
 // scale = (size, phase, behaviour): 0 steady lantern, 1 tree, 2 festoon, 3 curtain, 4 garland.
 const spark=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   uniforms:{sec:U.sec,joy,hearth,level:U.level},
   vertexShader:`uniform float sec,joy,hearth,level;varying vec3 tint;varying vec2 u;varying float haloOnly;
   void main(){
     vec3 w=instanceMatrix[3].xyz;float size=instanceMatrix[0].x,ph=instanceMatrix[1].y;
     float mode=floor(instanceMatrix[2].z+.5)-1.;
     float a=1.;haloOnly=0.;
     if(mode<.5)a=.93+.07*sin(sec*8.1+ph*50.)*sin(sec*5.3+ph*20.);
     else if(mode<1.5){
       float tw=.5+.5*sin(sec*(1.1+1.9*ph)+ph*61.);
       float run=pow(.5+.5*sin(w.y*2.9+atan(w.x,w.z+11.)*2.-sec*3.0),8.);
       a=.50+.50*tw*tw+joy*(.55+1.25*run);size*=1.+.45*joy*run;
     }else if(mode<2.5){
       float run=pow(.5+.5*sin(length(w.xz-vec2(0.,-11.))*1.25-sec*3.2),6.);
       a=.86+.14*sin(sec*1.3+ph*40.)+joy*.85*run;
     }else if(mode<3.5){
       float fall=fract(w.y*.21+ph*7.+sec*.36);
       a=.26+.16*sin(sec*1.7+ph*70.)+(.10+1.75*joy)*pow(fall,7.);
     }else if(mode<4.5)a=.78+.22*sin(sec*(1.3+ph)+ph*47.)+.35*joy;
     else{a=.55+.6*joy+.10*sin(sec*.7);haloOnly=1.;}
     vec4 v=modelViewMatrix*vec4(w,1.);
     float s=max(size,-v.z*.0042);
     a*=min(1.,size/s+.35);
     v.xy+=position.xy*s;v.z+=.05;
     u=uv*2.-1.;tint=instanceColor*a*hearth;
     gl_Position=projectionMatrix*v;
   }`,
   fragmentShader:`varying vec3 tint;varying vec2 u;varying float haloOnly;
   void main(){
     float d=dot(u,u);if(d>1.)discard;
     float edge=1.-d;
     float core=exp(-d*64.);
     float a=haloOnly>.5?exp(-d*3.4)*edge:core*1.25+exp(-d*15.)*.34+exp(-d*4.2)*.085*edge;
     gl_FragColor=vec4(mix(tint,vec3(dot(tint,vec3(.4))+.55*tint),core)*a,1.);
   }`});
 const sprite=geom('noel-spark',()=>new T.PlaneGeometry());
 const star=(p,size,col,mode,phase=rnd())=>place(sprite,p,V(size,.02+phase,mode+1),Q(),col,spark);
 function lamp(p,scale=1,rot=0){
   put(lantern,p,Q(0,rot),V(scale,scale,scale));
   star(p.clone().add(V(0,.30*scale,0)),1.75*scale,0xffa04a,0)
 }
 yield;
 for(const [r,a,y,h] of newels){
   const p=polar(r,a,y);put(pier,p,Q(0,-a),V(1.05,h,1.05));
   if(abs(a)>.3||r>8)lamp(p.clone().add(V(0,1.035*h,0)),abs(a)>1?1.12:1,-a)
 }

 // Frozen cascades sit in three arched niches: a calm, cool field behind the singer.
 const ice=matter(`
 uniform float frost;
 void main(){
   vec3 p=worldP,n=normalize(norm),eye=normalize(cameraPosition-p);
   vec2 u=vec2(localP.x,localP.y);
   float id=floor(worldP.x*.7+.5);
   float rib=0.,amp=.55,f=7.;
   for(int i=0;i<4;i++){rib+=amp*(1.-abs(2.*noise(vec2(u.x*f+id*7.+.35*noise(u*vec2(3.,1.2)),u.y*(.55+.35*float(i))+id))-1.));amp*=.5;f*=2.05;}
   float deep=.5+.5*rib;
   float side=smoothstep(.74,.44,abs(u.x));
   float lamp=exp(-u.y*.85)*1.05+.18;
   vec3 c=mix(vec3(.018,.050,.125),vec3(.23,.47,.80),pow(sat(rib*.82),2.1)*lamp);
   c+=vec3(.62,.80,1.)*pow(sat(rib-.50),3.)*1.5*lamp;
   c*=.30+.70*side;
   c+=vec3(.75,.87,1.)*step(.985,hash(floor(u*vec2(90.,70.))+id))*(.5+.5*sin(sec*2.+hash(floor(u*vec2(90.,70.)))*40.))*.28;
   gl_FragColor=vec4(c*(.50+.40*house()+.22*joy)*step(.0005,showLight),1.);
 }`,{frost});
 ice.userData.skipBake=true;
 const archShape=(w,spring,rad=w)=>{const s=new T.Shape();s.moveTo(-w,0);s.lineTo(-w,spring);s.absarc(0,spring,rad,PI,0,true);s.lineTo(w,0);s.closePath();return s};
 const nicheGeo=geom('noel-niche',()=>new T.ShapeGeometry(archShape(.62,1.02),16));
 const archTrim=(()=>{                              // moulded surround, faces +z
   const m=solidMesh(),path=u=>{
     const L=1.02,arc=PI*.62,total=2*L+arc,d=u*total;
     if(d<L)return {p:V(-.62,d,0),s:V(-1,0,0),up:V(0,0,1)};
     if(d>L+arc)return {p:V(.62,L-(d-L-arc),0),s:V(1,0,0),up:V(0,0,1)};
     const t=PI-(d-L)/.62;return {p:V(cos(t)*.62,L+sin(t)*.62,0),s:V(cos(t),sin(t),0),up:V(0,0,1)}
   };
   sweep(m,path,[[-.015,-.02],[-.015,.10],[.03,.15],[.09,.15],[.10,.11],[.125,.11],[.135,.06],[.14,-.02]],34,limePale,STONE);
   block(m,0,1.70,.10,.17,.30,.20,limePale,STONE);
   block(m,0,-.02,.12,1.50,.10,.26,limePale,STONE);
   const ic=[];for(let i=0;i<15;i++){const x=(i-7)*.078+.02*rnd(),y=1.02+sqrt(Math.max(0,.36-x*x));ic.push([x,y,.10+.26*rnd()])}
   for(const [x,y,l] of ic)lathe(m,x,y,.045,[[.0,-l],[.010,-l*.55],[.022,-.04],[.026,.02]],0xbcd8ff,SNOW,6);
   return bake(m)
 })();
 for(const a of [-1.80/7,0,1.80/7]){
   place(nicheGeo,polar(R0-.02,a,.38),one,Q(0,-a),white,ice);
   put(archTrim,polar(R0-.02,a,.38),Q(0,-a));
 }
 for(const a of [-HEAD+.012,-.386,-.1286,.1286,.386,HEAD-.012]){           // slim pilasters between the niches
   const p=polar(R0-.03,a,0),q=Q(0,-a);
   block(yard,p.x,.19,p.z,.25,.38,.26,limePale,STONE,q);block(yard,p.x,1.16,p.z,.19,1.56,.14,limePale,STONE,q);block(yard,p.x,1.95,p.z,.25,.10,.22,limePale,STONE,q)
 }

 yield;
 // ---------------------------------------------------------------- fir boughs
 // One painted bough, mipmapped, feeds the tree, the forest, wreaths and garlands.
 const boughMap=(()=>{
   const w=lite?512:1024,h=w,el=document.createElement('canvas');el.width=w;el.height=h;
   const c=el.getContext('2d');c.scale(w/1024,w/1024);c.lineCap='round';
   const needle=(x,y,a,l,shade)=>{
     const hue=132+rnd()*18,li=shade*(17+rnd()*17);
     c.strokeStyle='hsl('+hue+' '+(44+rnd()*18)+'% '+li+'%)';c.lineWidth=2.6+rnd()*1.7;
     c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+cos(a)*l*.55+2,y+sin(a)*l*.55,x+cos(a)*l,y+sin(a)*l-l*.10);c.stroke()
   };
   const twig=(x,y,a,L,shade,w0)=>{
     c.strokeStyle='hsl(24 34% '+(10+8*shade)+'%)';c.lineWidth=w0;
     c.beginPath();c.moveTo(x,y);c.lineTo(x+cos(a)*L*.96,y+sin(a)*L*.96);c.stroke();
     const n=Math.ceil(L/3.4);
     for(let i=0;i<=n;i++){
       const t=i/n,px=x+cos(a)*L*t,py=y+sin(a)*L*t,len=(30-11*t)*(.82+.3*rnd());
       for(const s of halves)needle(px,py,a+s*(1.02-.42*t+.24*(rnd()-.5)),len,shade*(.74+.40*t));
       if(i%2===0)needle(px,py,a+(rnd()-.5)*.6,len*.8,shade*1.12)
     }
   };
   for(const pass of [.62,1]){
     for(let i=0;i<10;i++){
       const t=i/9,y=955-850*t;
       for(const s of halves){
         const L=(52+196*pow(sin(PI*Math.min(1,.16+.84*(1-t))),.8)*(.35+.65*(1-t)))*(.86+.24*rnd())*(pass<1?.9:1);
         const a=-PI/2+s*(1.02-.30*t+.12*(rnd()-.5));
         const x0=256,y0=y+(pass<1?16:0),ex=x0+cos(a)*L*.5,ey=y0+sin(a)*L*.5;
         twig(x0,y0,a,L,pass*(.86+.2*rnd()),4.2-2*t);
         if(L>110)for(const k of halves)twig(ex,ey,a+k*.62,L*.40,pass*.95,2.2)
       }
     }
     twig(256,1010,-PI/2,975,pass,8)
   }
   // A single sprig with coarse needles holds its texture at garland size.
   for(const pass of [.60,.82,1])for(let i=0;i<104;i++){
     const t=i/103,y=1005-930*t,l=(158-98*t)*(.52+.62*rnd());
     for(const s of halves){
       const a=-PI/2+s*(1.02-.52*t+.62*(rnd()-.5));
       c.strokeStyle='hsl('+(134+rnd()*18)+' '+(42+rnd()*18)+'% '+pass*(17+rnd()*17+8*t)+'%)';c.lineWidth=4.4+rnd()*2.6;
       c.beginPath();c.moveTo(768,y);c.quadraticCurveTo(768+cos(a)*l*.55,y+sin(a)*l*.5,768+cos(a)*l,y+sin(a)*l-l*.08);c.stroke()
     }
   }
   c.strokeStyle='hsl(24 34% 17%)';c.lineWidth=13;c.beginPath();c.moveTo(768,1012);c.lineTo(768,90);c.stroke();
   const t=new T.CanvasTexture(el);t.colorSpace=T.NoColorSpace;t.anisotropy=4;return t
 })();
 const needles=matter(`
 uniform sampler2D bough;varying vec3 heading;
 void main(){
   vec4 t=texture2D(bough,st);
   float a=t.a;
   ${lite?'if(a<.42)discard;':'a=(a-.40)/max(fwidth(t.a),.0001)+.5;if(a<.03)discard;'}
   vec3 p=worldP,n=normalize(norm),eye=normalize(cameraPosition-p);
   if(dot(n,eye)<0.)n=-n;
   // Blend card normals into the direction of the bough. The tree then reads as
   // a volume, with no bright flash when an individual card turns to the light.
   vec3 m=normalize(mix(n,normalize(heading+vec3(0.,.42,0.)),.66));
   float tip=smoothstep(.12,1.,st.y);
   float ao=ink.r*(.26+.74*tip);
   vec3 col=t.rgb/max(.35,t.a)*mix(vec3(.80,1.,.94),vec3(1.12,1.04,.70),ink.b)*1.28;
   float drift=noise(p.xz*5.3+p.y*4.1);
   float top=sat(abs(norm.y)*1.25);
   float cover=smoothstep(1.02-.80*ink.g,1.30-.80*ink.g,.40*tip+.46*drift+.42*top)*smoothstep(.12,.55,t.g*2.6+.2);
   // Snow lies in clumps along the twig; needle tips and gaps stay dark.
   vec2 cl=st*vec2(94.,150.);
   float crisp=1.-smoothstep(.20,.70,fwidth(cl.x)),clump=crisp>.01&&ink.g>.12?noise(cl)*.62+noise(cl*2.3)*.38:.5;
   float lum=dot(t.rgb/max(.35,t.a),vec3(.3,.6,.1));
   cover*=mix(.80,smoothstep(.30,.56,clump+.9*(lum-.17)),crisp*.92);
   col=mix(col,vec3(.66,.76,.95)*(.70+.42*clump+.5*lum),cover*.92);
   float sun=sat(dot(m,direct)*.62+.38)*mix(.55,1.,pcf(p,m));
   vec3 warm=candle(p,m);
   vec3 c=col*(mix(vec3(.10,.09,.07)*hearth,skylight*1.18,.5+.5*m.y)*house()+keylight*.50*sun*house()+warm*.95+movers6(p,m)*.55)*ao;
   float through=pow(sat(dot(-eye,direct)),3.)*tip;
   c+=col*keylight*through*.34*house();
   gl_FragColor=vec4(airy(c,p),${lite?'1.':'sat(a)'});
 }`,{bough:{value:boughMap}},lite?{}:{alphaToCoverage:true});
 needles.vertexShader=needles.vertexShader.replace('varying vec3 worldP','varying vec3 heading;\n varying vec3 worldP')
   .replace('norm=normalize','heading=normalize(r[2]);\n  norm=normalize');
 needles.userData.skipBake=true;
 needles.addEventListener('dispose',()=>boughMap.dispose());
 // Root at the origin, growing along +z, drooping and lifting again at the tip.
 function boughGeo(rows,cards,from){
   const xyz=[],nor=[],uv=[],idx=[];
   for(let c=0;c<cards;c++){
     const roll=cards===1?0:(c-(cards-1)/2)*1.05,base=xyz.length/3;
     for(let j=0;j<=rows;j++)for(let i=0;i<=2;i++){
       const v=j/rows,x=(i-1)*.5,cup=-.20*abs(x)*(1-.3*v);
       const y=-.16*sin(v*PI*.8)+.12*v*v+cup;
       const p=V(x*cos(roll)-cup*sin(roll)*.4,y+x*sin(roll),v);
       xyz.push(p.x,p.y,p.z);nor.push(-sin(roll),cos(roll),0);uv.push(from+.004+.246*i,.02+.96*v);
       if(i<2&&j<rows){const a=base+j*3+i;idx.push(a,a+3,a+1,a+1,a+3,a+4)}
     }
   }
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);return g
 }
 const boughBig=boughGeo(4,2,0),boughSmall=boughGeo(2,2,.5),basis=new T.Matrix4();
 function bough(g,p,dir,len,wid,roll,ao,cover,hue=.5){
   const z=dir.clone().normalize(),x=(abs(z.y)>.96?V(1,0,0):Y).clone().cross(z).normalize(),y=z.clone().cross(x);
   const q=new T.Quaternion().setFromRotationMatrix(basis.makeBasis(x,y,z)).multiply(new T.Quaternion().setFromAxisAngle(V(0,0,1),roll));
   place(g,p,V(wid,wid,len),q,Math.round(clampN(ao)*255)<<16|Math.round(clampN(cover)*255)<<8|Math.round(clampN(hue)*255),needles)
 }
 function firTree(x,y,z,H,R,tiers,most,cover,ao=1,small=false){
   const silhouette=u=>R*pow(1-u,.90)*(1+.05*sin(u*41.));
   // A dark, matte heart keeps sky from showing through the crown.
   lathe(yard,x,y,z,[[R*.10,0],[R*.09,H*.06],[R*.34,H*.08],[R*.30,H*.24],[R*.21,H*.48],[R*.10,H*.74],[0,H*.94]],0x0a2015,STONE,14);
   for(let i=0;i<tiers;i++){
     const u=pow(i/(tiers-.4),.94),rad=silhouette(u),n=Math.max(5,Math.round(most*pow(1-u,.72)+3));
     for(let k=0;k<n;k++){
       const a=(k+.5*(i%2)+.42*(rnd()-.5))*tau/n+i*.9;
       const pitch=lerp(-.36,.95,pow(u,1.5))+(rnd()-.5)*.24;
       const L=Math.max(.24,rad*(.92+.22*rnd())),inner=rad*.14;
       const d=V(sin(a)*cos(pitch),sin(pitch),cos(a)*cos(pitch));
       if(!small&&!lite)for(const e of [-.16,.17]){
         const b=a+e*(.7+.6*rnd()),f=.58+.22*rnd();
         bough(boughSmall,V(x+sin(b)*rad*f,y+H*(.075+.90*u)+sin(pitch)*rad*f-.05,z+cos(b)*rad*f),V(sin(b+e)*cos(pitch),sin(pitch)+.10,cos(b+e)*cos(pitch)),L*.40+.10,L*.17+.05,rnd()*6,ao,cover*(.7+.6*rnd()),rnd())
       }
       bough(boughBig,V(x+sin(a)*inner,y+H*(.075+.90*u)+(rnd()-.5)*H*.02,z+cos(a)*inner),d,L,L*lerp(.60,.74,rnd()),(rnd()-.5)*.6,ao*(.80+.2*rnd()),cover*(.7+.6*rnd()),rnd())
     }
   }
   for(let k=0;k<4;k++)bough(boughSmall,V(x,y+H*(.86+.02*k),z),V(.34*cos(k*1.57),1,.34*sin(k*1.57)),H*(.075+.02*(k===3)),H*.034,k,ao*.8,cover*.4);
   return silhouette
 }

 yield;
 // ---------------------------------------------------------------- the tree
 const treeZ=-11.05,treeY=DECK+.46,treeH=5.72,treeR=2.0;
 const crown=firTree(0,treeY,treeZ,treeH,treeR,lite?17:22,lite?24:32,.06);
 // Coopered tub with brass hoops and a velvet skirt spilling over the terrace.
 lathe(yard,0,DECK,treeZ,[[.0,0],[.52,0],[.60,.52],[.66,.55],[.66,.62],[.54,.62],[.52,.56],[0,.56]],walnut,WOOD,20);
 for(const [r,y] of [[.555,.14],[.605,.44]])lathe(yard,0,DECK+y,treeZ,[[r,0],[r+.018,.01],[r+.018,.06],[r,.07]],gilt,GOLD,20);
 sweep(yard,u=>{const a=u*tau;return {p:V(0,DECK,treeZ),s:V(cos(a),0,sin(a)),w:1+.055*sin(a*17.)}},[[.55,.07],[.92,.055],[1.42,.030],[1.62,.004]],102,berry,VELVET,{smooth:true});
 sweep(yard,u=>{const a=u*tau;return {p:V(0,DECK,treeZ),s:V(cos(a),0,sin(a)),w:1+.055*sin(a*17.)}},[[1.50,.032],[1.60,.024],[1.64,.006]],102,gilt,GOLD);
 const onTree=(u,a,k=1)=>{const r=crown(u)*k;return V(sin(a)*r,treeY+treeH*(.075+.90*u)-.10*(1-u)+(1-k)*.2,treeZ+cos(a)*r)};
 // Wired satin ribbon wound between the tiers.
 const wound=[];
 {
   const turns=4.6,n=lite?150:240;
   sweep(yard,u=>{
     const v=.045+.86*pow(u,.86),a=u*turns*tau+.6,p=onTree(v,a,1.0+.045*sin(u*97.));p.y-=.10*abs(sin(u*turns*6*PI))*(1-v);
     wound.push(p);return {p,s:V(sin(a)*.35,0,cos(a)*.35),up:V(0,1,0),k:1.12-.55*v}
   },[[.02,-.060],[.085,-.02],[.085,.02],[.02,.060]],n,0xb01c30,VELVET,{smooth:true});
   sweep(yard,u=>{
     const v=.045+.86*pow(u,.86),a=u*turns*tau+.6,p=onTree(v,a,1.0+.045*sin(u*97.));p.y-=.10*abs(sin(u*turns*6*PI))*(1-v);p.y+=.068*(1.12-.55*v);
     return {p,s:V(sin(a)*.35,0,cos(a)*.35)}
   },[[.0,-.008],[.05,0],[.0,.010]],n,gilt,GOLD)
 }
 // Blown glass in three sizes, hung just under the bough tips with brass caps.
 const bauble=(col,kind)=>{
   const m=solidMesh();
   lathe(m,0,0,0,Array.from({length:9},(_,i)=>{const a=-PI/2+PI*i/8;return [cos(a),sin(a)]}),col,kind,lite?8:12);
   lathe(m,0,.96,0,[[.22,0],[.24,.02],[.24,.20],[.10,.24],[0,.24]],gilt,GOLD,8);return bake(m)
 };
 const glass=[bauble(0xb3172b,GLAZE),bauble(gilt,GOLD),bauble(0xd9c7b0,GOLD),bauble(0x243f86,GLAZE)];
 const holly=(()=>{const m=solidMesh();add(m,new T.SphereGeometry(1,6,4),0xb3172b,GLAZE);return bake(m)})();
 yield;
 for(let i=0;i<(lite?84:132);i++){
   const u=.02+.88*pow((i+.5)/132*(lite?132/84:1),1.12),a=i*2.39996+.3*rnd(),s=(.128-.070*u)*(.74+.46*rnd());
   if(u>.93)continue;
   const p=onTree(u,a,.985+.05*rnd());p.y-=.05+s;
   if(wound.some(w=>w.distanceTo(p)<s*1.3+.09))continue;                       // never through the ribbon
   put(glass[[0,1,0,2,1,3][i%6]],p,Q(0,a),V(s,s,s))
 }
 for(let i=0;i<(lite?300:520);i++){
   const u=.005+.95*pow((i+.5)/(lite?300:520),1.16),a=i*2.39996*1.013+rnd()*.5;
   star(onTree(u,a,.86+.18*rnd()),(.30+.16*rnd())*(1-.3*u),i%9===4?0xfff0d2:0xffb458,1)
 }
 star(V(0,5.6,treeZ+.4),9.4,0x54300f,5,.5);
 // Faceted star. Each point is a folded pyramid, not a flat card.
 {
   const c=V(0,treeY+treeH+.34,treeZ),m=yard,pts=16;
   const at=i=>{const k=i%2?.17:(i%4===0?.60:.36),a=i*tau/pts;return V(sin(a)*k,cos(a)*k,0).add(c)};
   for(const z of [.13,-.13])for(let i=0;i<pts;i++)quad(m,at(i),at(i+1),c.clone().add(V(0,0,z)),c.clone().add(V(0,0,z)),i%2?0xffd98c:0xffb54c,GLOW);
   rod(m,c.clone().add(V(0,-.62,0)),c.clone().add(V(0,-.16,0)),.022,gilt,GOLD,6);
   lathe(m,c.x,c.y-.66,c.z,[[0,0],[.05,.02],[.06,.10],[.03,.16],[0,.16]],gilt,GOLD,8)
 }
 const starAt=V(0,treeY+treeH+.34,treeZ+.16);
 const rays=new T.Mesh(geom('noel-rays',()=>new T.PlaneGeometry(6.4,6.4)),new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   uniforms:{gain:{value:1},turn:{value:0},burst:joy},
   vertexShader:'varying vec2 u;void main(){u=uv*2.-1.;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}',
   fragmentShader:`varying vec2 u;uniform float gain,turn,burst;
   float ray(vec2 p,float w,float l){return exp(-abs(p.x)*w)*exp(-abs(p.y)*l);}
   void main(){
     float d=length(u);if(d>1.)discard;
     vec2 q=mat2(.7071,.7071,-.7071,.7071)*u;
     float a=atan(u.y,u.x);
     float s=ray(u,52.,3.6-1.5*burst)+ray(u.yx,58.,5.6-1.6*burst)+.42*(ray(q,70.,9.)+ray(q.yx,70.,9.));
     float fan=(.5+.5*sin(a*9.+turn))*(.5+.5*sin(a*14.-turn*1.3));
     float c=exp(-d*d*60.)*1.2+exp(-d*9.)*.42+s*.9+fan*exp(-d*5.)*(.10+.42*burst);
     gl_FragColor=vec4(mix(vec3(1.,.70,.32),vec3(1.,.95,.84),exp(-d*11.))*c*gain*(1.-d),1.);
   }`}));
 rays.position.copy(starAt);rays.renderOrder=6;glowGroup.add(rays);

 yield;
 // ---------------------------------------------------------------- palace wings
 const RP=14,BAY=.213,A0=.72,bays=6,W=2*RP*Math.tan(BAY/2);
 // Rooms behind the glass are ray-cast in the bay's own space: walls, ceiling and
 // chandelier keep their parallax when a crane passes, at the price of a flat pane.
 const rooms=matter(`
 varying vec3 localEye;
 void main(){
   vec3 o=localP,d=-normalize(localEye);d.z=min(d.z,-.02);
   float id=hash(floor(worldP.xz*.33+.5)+vec2(step(3.5,o.y),2.));
   bool hall=o.y>3.5;
   vec3 lo=hall?vec3(-1.36,3.62,-3.6):vec3(-1.36,0.,-2.7),hi=hall?vec3(1.36,7.55,-.2):vec3(1.36,3.25,-.2);
   vec3 tt=(mix(lo,hi,step(0.,d))-o)/d;
   float t=min(tt.x,min(tt.y,tt.z));vec3 q=o+d*t;
   vec3 L=hall?vec3(0.,6.25,-1.9):vec3(0.,2.45,-1.4);
   float fall=1./(.55+dot(q-L,q-L)*.62);
   vec3 c;
   if(t==tt.z){
     vec2 w=q.xy;
     float damask=.86+.14*sin(w.x*21.)*sin(w.y*15.+w.x*7.);
     c=(hall?mix(vec3(.62,.24,.14),vec3(.72,.42,.20),step(.5,id)):vec3(.64,.40,.22))*damask;
     float panel=max(abs(w.x)/.72,abs(w.y-(hall?5.35:1.35))/(hall?.95:.90));
     c*=1.-.35*(1.-smoothstep(.02,.05,abs(panel-1.)));
     if(hall&&id>.35){float pic=step(max(abs(w.x)/.44,abs(w.y-5.35)/.56),1.);c=mix(c,vec3(.16,.10,.08)+.20*noise(w*5.+id*9.),pic);}
   }else if(t==tt.y){c=d.y>0.?vec3(.88,.70,.47):vec3(.32,.15,.07);}
   else c=vec3(.66,.35,.17)*(.9+.1*sin(q.z*18.));
   c*=.34+1.9*fall;
   vec3 e=o-L;float b=dot(e,d);float near=dot(e,e)-b*b;
   c+=vec3(1.,.82,.52)*(exp(-near*46.)*1.5+exp(-near*5.)*.32);
   // Velvet drapes hang just inside the pane.
   if(hall){
     float sag=.36+.22*smoothstep(4.1,5.0,o.y)*(1.-smoothstep(5.0,6.9,o.y))+.20*smoothstep(5.2,6.8,o.y)*-1.;
     float drape=smoothstep(sag,sag+.03,abs(o.x));
     float fold=.5+.5*sin(abs(o.x)*66.+o.y*1.5);
     c=mix(c,vec3(.56,.055,.045)*(.34+.62*fold),drape*.94);
   }else c*=.60+.40*smoothstep(1.02,.55,abs(o.x));
   c*=vec3(1.,.90,.74)*(.66+.26*id);
   float live=hearth*(.86+.14*joy+.025*sin(sec*2.1+id*40.));
   vec3 eye=normalize(cameraPosition-worldP),n=normalize(norm);
   float fres=pow(1.-abs(dot(n,eye)),4.);
   c=c*live*(1.-.5*fres)+vec3(.10,.16,.34)*fres*house();
   gl_FragColor=vec4(airy(c,worldP),1.);
 }`);
 rooms.vertexShader=rooms.vertexShader.replace('varying vec3 worldP','varying vec3 localEye;\n varying vec3 worldP')
   .replace('gl_Position=','localEye=transpose(mat3(m))*(cameraPosition-worldP);\n  gl_Position=');
 rooms.userData.skipBake=true;
 const winW=.64,winBase=4.12,winSpring=6.10,doorW=.86,doorSpring=1.86;
 const hole=(w,y0,spring)=>{const s=new T.Path();s.moveTo(-w,y0);s.lineTo(w,y0);s.lineTo(w,spring);s.absarc(0,spring,w,0,PI,false);s.lineTo(-w,y0);return s};
 const bayWall=(()=>{
   const m=solidMesh(),h=W/2+.02;
   const wall=(y0,y1,cut,depth,col)=>{
     const s=new T.Shape();s.moveTo(-h,y0);s.lineTo(h,y0);s.lineTo(h,y1);s.lineTo(-h,y1);s.closePath();s.holes.push(cut);
     add(m,new T.ExtrudeGeometry(s,{depth,bevelEnabled:false,curveSegments:14}),col,ASHLAR,new T.Matrix4().makeTranslation(0,0,-depth))
   };
   wall(0,3.42,hole(doorW,0,doorSpring),.55,lime);wall(3.42,8.0,hole(winW,winBase,winSpring),.34,0x9a95a8);
   const surround=(w,y0,spring,prof,n)=>{
     const L=spring-y0,arc=PI*w,tot=2*L+arc;
     sweep(m,u=>{const d=u*tot;
       if(d<L)return {p:V(-w,y0+d,0),s:V(-1,0,0),up:V(0,0,1)};if(d>L+arc)return {p:V(w,spring-(d-L-arc),0),s:V(1,0,0),up:V(0,0,1)};
       const t=PI-(d-L)/w;return {p:V(cos(t)*w,spring+sin(t)*w,0),s:V(cos(t),sin(t),0),up:V(0,0,1)}},prof,n,limePale,STONE)
   };
   surround(doorW,0,doorSpring,[[-.02,-.1],[-.02,.05],[.05,.10],[.17,.10],[.19,.05],[.24,.05],[.25,0]],24);
   surround(winW,winBase,winSpring,[[-.02,-.1],[-.02,.06],[.04,.11],[.12,.11],[.14,.06],[.20,.06],[.21,0]],24);
   block(m,0,2.80,.07,.22,.36,.16,limePale,STONE);block(m,0,6.86,.08,.20,.34,.18,limePale,STONE);
   // Pediment shelf, sill and brackets, each wearing snow.
   sweep(m,u=>({p:V(lerp(-.98,.98,u),7.22+.24*(1-abs(2*u-1)),0),s:V(0,0,1)}),[[0,-.05],[.16,-.02],[.24,.05],[.24,.10],[0,.10]],8,limePale,STONE);
   sweep(m,u=>({p:V(lerp(-.98,.98,u),7.32+.24*(1-abs(2*u-1)),.12),s:V(0,0,1),k:.10+.03*sin(u*19.)}),snowProfile,12,snow,SNOW,{smooth:true});
   block(m,0,winBase-.07,.16,1.72,.12,.36,limePale,STONE);
   for(const s of halves)block(m,s*.70,winBase-.27,.10,.13,.28,.20,limePale,STONE);
   // Glazing bars with a fan light.
   const bar=0xcdbb9c;
   for(const x of [-.213,.213])block(m,x,(winBase+winSpring)/2,-.17,.035,winSpring-winBase,.05,bar,WOOD);
   for(const y of [4.62,5.12,5.62,winSpring])block(m,0,y,-.17,winW*2,y===winSpring?.06:.032,.055,bar,WOOD);
   for(const a of [PI/4,PI/2,3*PI/4])rod(m,V(0,winSpring,-.17),V(cos(a)*winW,winSpring+sin(a)*winW,-.17),.017,bar,WOOD,4);
   // Giant order pilaster on the bay line, gilded at the bell.
   const x=-W/2;
   block(m,x,.30,.13,.66,.60,.38,limePale,STONE);block(m,x,.66,.11,.56,.12,.30,limePale,STONE);
   block(m,x,2.05,.08,.46,2.70,.22,lime,STONE);block(m,x,3.62,.12,.58,.24,.30,limePale,STONE);
   block(m,x,5.55,.07,.42,3.64,.20,limePale,STONE);
   for(const k of [-1,0,1])block(m,x+k*.115,5.50,.178,.045,3.20,.020,limeDark,STONE);
   block(m,x,7.42,.09,.48,.09,.26,gilt,GOLD);block(m,x,7.58,.10,.50,.24,.27,limePale,STONE,null,1.16);block(m,x,7.75,.12,.66,.09,.36,limePale,STONE);
   for(const s of halves)lathe(m,x+s*.20,7.57,.24,[[0,-.07],[.055,-.05],[.07,0],[.055,.05],[0,.07]],gilt,GOLD,8);
   // Panelled double doors. The upper lights look into the same warm room.
   const oak=0x4d2418,dz=-.41;
   block(m,0,doorSpring+.02,dz+.02,doorW*2,.09,.10,oak,WOOD);block(m,0,doorSpring+.075,dz+.035,doorW*2,.022,.10,gilt,GOLD);
   for(const a of [PI/5,2*PI/5,3*PI/5,4*PI/5])rod(m,V(cos(a)*.24,doorSpring+.06+sin(a)*.24,dz),V(cos(a)*doorW,doorSpring+.06+sin(a)*doorW,dz),.016,oak,WOOD,5);
   tubeAlong(m,u=>V(cos(u*PI)*.24,doorSpring+.06+sin(u*PI)*.24,dz),12,.016,oak,WOOD,5);
   for(const s of halves){
     const cx=s*doorW*.5,w=doorW-.012;
     for(const e of halves)block(m,cx+e*(w*.5-.055),.94,dz,.11,1.86,.055,oak,WOOD);
     for(const [y,h] of [[.13,.24],[.86,.13],[1.80,.12]])block(m,cx,y,dz,w-.2,h,.050,oak,WOOD);
     block(m,cx,.52,dz-.012,w-.2,.56,.026,0x3a1a12,WOOD);block(m,cx,.52,dz+.004,w-.32,.42,.030,oak,WOOD);
     for(const y of [.31,.73])block(m,cx,y,dz+.020,w-.32,.010,.012,gilt,GOLD);
     for(const e of halves)block(m,cx+e*(w*.5-.16),.52,dz+.020,.010,.43,.012,gilt,GOLD);
     block(m,cx,1.33,dz,.022,.84,.030,oak,WOOD);for(const y of [1.20,1.48])block(m,cx,y,dz,w-.2,.022,.030,oak,WOOD);
     block(m,cx,.075,dz+.030,w-.06,.12,.008,gilt,GOLD);
     block(m,s*.062,1.00,dz+.032,.034,.22,.010,gilt,GOLD);tubeAlong(m,u=>V(s*.062,.92+.16*u,dz+.035+.050*sin(u*PI)),8,.0085,gilt,GOLD,6)
   }
   // Bracket for the wall lantern.
   rod(m,V(x,2.34,.18),V(x,2.40,.42),.018,iron,IRON,5);block(m,x,2.40,.40,.16,.03,.16,iron,IRON);
   // Arcade back wall and floor recess close the opening.
   block(m,0,1.7,-.60,W+.04,3.4,.08,0x1c1620,STONE);
   return bake(m)
 })();
 const bayGlass=(()=>{
   const door=new T.ShapeGeometry(archShape(doorW,doorSpring),14).translate(0,0,-.48).toNonIndexed(),win=new T.ShapeGeometry(archShape(winW,winSpring-winBase),14).translate(0,winBase,-.20).toNonIndexed();
   const g=new T.BufferGeometry();
   for(const id of ['position','normal','uv']){const s=door.attributes[id].itemSize;g.setAttribute(id,new T.Float32BufferAttribute([...door.attributes[id].array,...win.attributes[id].array],s))}
   door.dispose();win.dispose();return g
 })();
 // Dormers with a round light, set on alternate bays of the mansard.
 const dormer=(()=>{
   const m=solidMesh();
   block(m,0,.55,-.55,1.02,1.10,1.10,limePale,STONE);
   lathe(m,0,0,0,[[0,0]],lime,STONE,3);
   add(m,new T.CircleGeometry(.27,20),0xffb760,GLOW,new T.Matrix4().makeTranslation(0,.60,.012));
   add(m,new T.TorusGeometry(.30,.045,6,22),limePale,STONE,new T.Matrix4().makeTranslation(0,.60,.02));
   for(const r of [0,PI/2])block(m,0,.60,.03,.028,.56,.028,0xcdbb9c,WOOD,Q(0,0,r));
   const roof=(a,b)=>quad(m,V(a,1.06,.16),V(b,1.62,.16),V(b,1.62,-1.5),V(a,1.06,-1.5),snow,SNOW);
   roof(-.66,0);roof(.66,0);
   tri(m,V(-.62,1.08,.10),V(.62,1.08,.10),V(0,1.58,.10),V(0,0,1),V(0,0,1),V(0,0,1),[0,0],[1,0],[.5,1],limePale,STONE);
   for(const s of halves)sweep(m,u=>({p:V(s*lerp(.68,0,u),lerp(1.05,1.63,u),.13),s:V(0,0,1)}),[[-.02,-.08],[.08,-.05],[.08,.03],[-.02,.03]],2,limePale,STONE);
   return bake(m)
 })();
 for(const s of halves){
   yield;
   for(let j=0;j<bays;j++){
     // The instance is a rotation, never a reflection. Mirrored bays share winding.
     const a=s*(A0+j*BAY),p=polar(RP,a),q=Q(0,-a);
     put(bayWall,p,q);place(bayGlass,p,one,q,white,rooms);
     if(j%2===0)put(dormer,polar(RP+.62,a,8.62),q);
     const post=V(-W/2,2.42,.40).applyQuaternion(q).add(p);
     lamp(post,.92,-a)
   }
   const from=A0-BAY*.62,to=A0+BAY*(bays-.36),ring=(r,y)=>arcPath(r,s*from,s*to,y);
   sweep(yard,ring(RP,3.30),[[0,0],[.10,.03],[.10,.09],[.18,.15],[.20,.22],[0,.24]],40,limePale,STONE);
   sweep(yard,ring(RP,3.545),snowProfile.map(([x,y])=>[x*.75+.11,y*.055]),40,snow,SNOW,{smooth:true});
   sweep(yard,ring(RP,7.80),[[.02,0],[.10,.02],[.10,.20],[.17,.22],[.17,.30],[.34,.44],[.42,.50],[.42,.60],[.48,.63],[.48,.72],[-.35,.74]],40,limePale,STONE);
   sweep(yard,u=>{const f=ring(RP,8.53)(u);return {...f,k:.13+.055*sin(u*71.)+.03*sin(u*29.)}},[[.50,-.35],[.485,.35],[.40,.82],[.20,1],[-.1,.96],[-.38,.55]],96,snow,SNOW,{smooth:true});
   for(let i=0;i<(bays*8);i++){const t=lerp(from,to,(i+.5)/(bays*8)),p=polar(RP-.20,s*t,8.11);block(yard,p.x,p.y,p.z,.15,.13,.20,limePale,STONE,Q(0,-s*t))}
   sweep(yard,ring(RP,8.5),[[.02,0],[-.50,1.55],[-1.05,2.25],[-1.10,2.33],[-1.45,2.36]],40,slate,SLATE);
   sweep(yard,ring(RP+1.10,10.78),[[.10,0],[.06,.10],[-.4,.12]],40,limePale,STONE);
   sweep(yard,u=>({...ring(RP+1.20,10.86)(u),k:.12+.04*sin(u*53.)}),snowProfile.map(([x,y])=>[x*2.1,y]),60,snow,SNOW,{smooth:true});
   yield;
   // Icicles below the cornice, clustered and uneven.
   for(let i=0;i<74;i++){
     const t=lerp(from,to,rnd()),l=.10+.34*pow(rnd(),2.2),p=polar(RP-.46,s*t,8.42);
     lathe(yard,p.x,p.y,p.z,[[0,-l],[.011,-l*.5],[.022,0]],0xb7d3ff,SNOW,4)
   }
   // End pavilion: a round turret with a copper spire marks the opening to the sky.
   const c=polar(RP-.05,s*.552),TR=1.42;
   lathe(yard,c.x,0,c.z,[[TR+.14,0],[TR+.14,.55],[TR+.02,.64],[TR,.66],[TR,3.30]],lime,ASHLAR,26);
   lathe(yard,c.x,0,c.z,[[TR,3.30],[TR+.12,3.36],[TR+.14,3.50],[TR,3.56],[TR-.04,3.6],[TR-.04,8.35]],0x9a95a8,ASHLAR,26);
   lathe(yard,c.x,8.3,c.z,[[TR-.04,0],[TR+.10,.08],[TR+.12,.24],[TR+.30,.40],[TR+.34,.52],[TR+.34,.62],[TR-.2,.64]],limePale,STONE,26);
   lathe(yard,c.x,8.90,c.z,[[TR+.36,-.01],[TR+.33,.10],[TR+.10,.17],[TR-.16,.16]],snow,SNOW,30);
   lathe(yard,c.x,8.96,c.z,[[TR+.02,0],[TR-.10,.35],[TR-.52,1.05],[TR-.92,1.75],[.26,2.65],[.10,3.35],[.05,3.9],[0,3.95]],verdigris,COPPER,20);
   lathe(yard,c.x,8.99,c.z,[[TR-.12,.36],[TR-.30,.72],[TR-.46,.98]],snow,SNOW,20);
   lathe(yard,c.x,12.85,c.z,[[0,0],[.07,.03],[.09,.10],[.07,.17],[.02,.20],[.015,.62],[0,.64]],gilt,GOLD,10);
   for(const [y,h] of [[4.75,1.35],[1.25,1.10],[6.95,.75]])for(const k of [-1,0,1]){
     const fa=Math.atan2(0-c.x,2.6-c.z)+k*.72,q=Q(0,fa),p=V(sin(fa)*(TR-.035),y,cos(fa)*(TR-.035)).add(V(c.x,0,c.z));
     add(yard,new T.ShapeGeometry(archShape(.17,h-.17),8),0xffa94e,GLOW,new T.Matrix4().compose(p.clone().add(V(sin(fa)*.02,0,cos(fa)*.02)),q,one));
     for(const e of halves){const r=V(e*.21,h*.45,.03).applyQuaternion(q).add(p);block(yard,r.x,r.y,r.z,.07,h*.95,.08,limePale,STONE,q)}
     const sill=V(0,-.05,.06).applyQuaternion(q).add(p);block(yard,sill.x,sill.y,sill.z,.56,.08,.18,limePale,STONE,q);
     const bar=V(0,h*.5,.03).applyQuaternion(q).add(p);block(yard,bar.x,bar.y,bar.z,.022,h,.02,0x4a3324,WOOD,q)
   }
 }

 yield;
 // ---------------------------------------------------------------- greenery
 // Each loop leaves the knot, swells, folds round its tip and returns behind itself.
 function bowLoop(m,o,dir,face,L,D,half,n,col,kind,edge){
   const side=face.clone().cross(dir).normalize(),lean=side.clone().multiplyScalar(.93).addScaledVector(face,.36).normalize();
   ribbon(m,u=>{
     const a=u*tau,k=.5-.5*cos(a),p=o.clone().addScaledVector(dir,L*k).addScaledVector(face,D*sin(a)*pow(k,.35)+.012).addScaledVector(side,.016*sin(a*2.));
     const t=dir.clone().multiplyScalar(L*.5*sin(a)+1e-4).addScaledVector(face,D*cos(a)).normalize();
     return {p,s:lean,up:t.cross(lean).normalize(),w:.26+.74*pow(k,.55)}
   },n,half,col,kind,edge)
 }
 function bowTail(m,o,dx,L,half,n,col,kind,edge,ph=0){
   const fn=u=>{const th=.55*sin(u*5.2+ph);return {p:o.clone().add(V(dx*u+.022*sin(u*6.5+ph),-L*u,.030*sin(u*7.+ph)+.012)),s:V(cos(th),-.12*Math.sign(dx),sin(th)).normalize(),up:V(-sin(th),0,cos(th)),w:.42+.58*Math.min(1,u*2.4)}};
   ribbon(m,fn,n,half,col,kind,edge);
   const e=fn(1),d=V(dx*.25,-L*.12,0);                  // swallowtail
   for(const s of halves){const q=e.p.clone().addScaledVector(e.s,s*half*e.w);tri(m,e.p,q,q.clone().add(d),e.up,e.up,e.up,[0,0],[half,0],[half,.1],col,kind)}
 }
 const bow=(()=>{
   const m=solidMesh(),n=lite?8:11,Z=V(0,0,1),kind=VELVET;
   for(const s of halves){
     bowTail(m,V(s*.012,-.02,.030),s*.17,.47,.052,lite?5:9,berry,kind,gilt,s);
     bowLoop(m,V(0,.010,.012),V(s*.93,.30,0).normalize(),Z,.235,.052,.070,n,berry,kind,gilt);
     bowLoop(m,V(0,-.004,.022),V(s,-.10,0).normalize(),Z,.215,.070,.082,n,berry,kind,gilt)
   }
   ball(m,V(0,-.004,.052),[.036,.046,.034],berry,kind,Q(),14,10);
   for(const s of [-.5,.5])tubeAlong(m,u=>V(s*.036,-.004+.046*cos(u*PI),.052+.034*sin(u*PI)),8,.004,wine,kind,4);
   return bake(m)
 })();
 // Boughs follow a hanging path. Lights and berries sit on top of the needles.
 function garland(fn,length,{size=.26,lights=true,berries=true}={}){
   const n=Math.ceil(length/(lite?.10:.046));
   tubeAlong(yard,fn,Math.ceil(length/.16),.026,0x12301c,STONE,5);
   for(let i=0;i<n;i++){
     const u=(i+.5)/n,p=fn(u),t=fn(Math.min(1,u+.01)).sub(fn(Math.max(0,u-.01))).normalize();
     const a=i*2.4,side=t.clone().cross(Y).normalize(),up=side.clone().cross(t);
     const out=side.multiplyScalar(cos(a)).addScaledVector(up,sin(a));
     bough(boughSmall,p,t.multiplyScalar(i%2?1:-1).addScaledVector(out,.50+.75*rnd()),size*(.85+.4*rnd()),size*.66,a,.86,.30,rnd());
     if(lights&&i%5===0)star(p.clone().addScaledVector(out,.055+.05*rnd()),.30,0xffb65c,4);
     if(berries&&i%9<2)put(holly,p.clone().addScaledVector(out,-.070-.012*(i%9)),Q(),V(.021,.021,.021))
   }
 }
 const wreathAt=(p,q,r,n=lite?16:26)=>{
   for(let i=0;i<n;i++){
     const a=i*tau/n,c=V(cos(a)*r,sin(a)*r,.02).applyQuaternion(q).add(p);
     for(const k of [-.75,-.05,.65]){const d=V(-sin(a)+cos(a)*k,cos(a)+sin(a)*k,.22).applyQuaternion(q);bough(boughSmall,c,d,r*.78,r*.50,i*1.7,.86,.24,rnd())}
     if(i%2===0)star(V(cos(a)*r,sin(a)*r,.10).applyQuaternion(q).add(p),.26,0xffbf6a,4)
   }
   put(bow,V(0,-r*.86,.10).applyQuaternion(q).add(p),q,V(r*1.7,r*1.7,r*1.7))
 };
 yield;
 {
   const drape=(r,a,b,y,swags,drop,out)=>u=>{const t=lerp(a,b,u);return polar(r-out,t,(typeof y==='function'?y(t):y)-drop*pow(abs(sin(u*swags*PI)),.8))};
   garland(drape(7.12,-.455,.455,DECK+.80,4,.30,.17),7.0);
   for(const s of halves){
     garland(drape(7.12,s*(FOOT-.03),s*(HEAD+.02),t=>yLine(t)+.90,3,.26,.17),5.2);
     garland(drape(8.78,s*(FOOT-.03),s*(HEAD+.02),t=>yLine(t)+.90,3,.24,.16),6.0,{lights:true,berries:false});
     for(const k of [.2275]){const p=polar(6.84,s*k,DECK+.74);put(bow,p,Q(0,-s*k),V(1.05,1.05,1.05))}
     for(const u of [1/3,2/3]){const t=s*lerp(FOOT-.03,HEAD+.02,u);put(bow,polar(6.92,t,yLine(t)+.90),Q(0,-t),V(.95,.95,.95))}
     for(let j=0;j<bays;j++){
       const a=s*(A0+j*BAY),q=Q(0,-a),p=polar(RP,a);
       const at=(x,y,z)=>V(x,y,z).applyQuaternion(q).add(p);
       garland(u=>at(lerp(-W/2,W/2,u),3.90-.38*sin(u*PI),.30),3.1,{size:.32});
       wreathAt(at(0,5.42,.02),q,.36);
       put(bow,at(-s*W/2,3.92,.36),q,V(1.2,1.2,1.2));if(j===bays-1)put(bow,at(s*W/2,3.92,.36),q,V(1.2,1.2,1.2))
     }
   }
   const c=polar(6.88,0,DECK+.55);wreathAt(c,Q(),.40,lite?18:34)
 }
 yield;
 // A forest outside the gate, thinning into the valley. Rooted at ground level.
 for(const [x,z,h,r] of [[-5.5,-17.1,6.3,1.75],[-3.9,-18.4,7.1,1.9],[3.7,-17.4,6.6,1.8],[5.7,-16.8,5.9,1.7],[-8.6,-19.6,7.4,2.0],[8.9,-19.2,7.2,2.0],[-1.7,-21.5,6.7,1.9],[1.6,-22.4,7.1,2.0]])
   firTree(x,-.1,z,h,r,lite?10:15,lite?10:16,.80,1,true);
 // Clipped firs in tubs flank the stair feet, well outside the screen tracks.
 for(const s of halves)for(const [r,a,h] of [[9.75,1.13,2.7],[10.9,.90,3.3]]){
   const p=polar(r,s*a);
   lathe(yard,p.x,0,p.z,[[.30,0],[.36,.46],[.42,.48],[.42,.56],[.34,.56],[.32,.50],[0,.50]],walnut,WOOD,14);
   for(const y of [.10,.38])lathe(yard,p.x,y,p.z,[[.325+y*.12,0],[.345+y*.12,.01],[.345+y*.12,.045],[.325+y*.12,.05]],gilt,GOLD,14);
   const shape=firTree(p.x,.44,p.z,h,h*.31,lite?10:15,lite?11:16,.56,1,false);
   foot(p.x,0,p.z,1.9,1.9,.7);
   for(let i=0;i<(lite?40:66);i++){const u=.02+.92*pow(i/66,1.1),b=i*2.4,R=shape(u)*.98;star(V(p.x+sin(b)*R,.44+h*(.075+.9*u),p.z+cos(b)*R),.26,0xffb860,1)}
 }

 yield;
 // ---------------------------------------------------------------- props
 // Nutcracker guards: turned limewood, lacquered, with carved relief and real passementerie.
 // One body per flight. hand = +1/-1 puts the halberd on the outer side.
 function* guardOf(hand){
   const m=solidMesh(),red=0xa3141f,navy=0x17224c,black=0x100f16,flesh=0xe6b491,hair=0xece8e0,cream=0xe8dfcd,gold=gilt,D=(a,b)=>lite?b:a;
   const oval=(pts,y,col,kind,kz=1,seg=D(30,16),x=0,z=0)=>add(m,new T.LatheGeometry(pts.map(([r,h])=>new T.Vector2(Math.max(.0001,r),h)),seg),col,kind,new T.Matrix4().compose(V(x,y,z),Q(),V(1,1,kz)),1);
   // Tapered limb with rounded ends.
   const limb=(a,b,r0,r1,col,kind=GLAZE)=>{
     const d=b.clone().sub(a),L=d.length();
     add(m,new T.CylinderGeometry(r1,r0,L,D(18,10),1,true),col,kind,new T.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(Y,d.normalize()),one))
   };
   // Strand of carved hair or cord: a tube that swells and closes at its tip.
   const lock=(pts,r,col,kind=SKIN,n=D(8,6),taper=.92)=>{
     const c=new T.CatmullRomCurve3(pts);
     sweep(m,u=>{const p=c.getPoint(u),t=c.getTangent(u),s=t.clone().cross(abs(t.z)>.9?Y:V(0,0,1)).normalize(),k=r*Math.max(.05,pow(sin(PI*lerp(.12,.995,Math.min(1,u*taper+.02))),.7));return {p,s,up:s.clone().cross(t),w:k,k}},
       Array.from({length:6},(_,i)=>[cos(i*tau/5),sin(i*tau/5)]),n,col,kind,{smooth:true})
   };
   // ---- plinth, stepped and panelled
   block(m,0,.045,0,.98,.09,.86,walnut,WOOD);block(m,0,.195,0,.86,.22,.74,0x3c1c12,WOOD);block(m,0,.105,0,.91,.030,.79,gold,GOLD);
   block(m,0,.315,0,.92,.030,.80,gold,GOLD);block(m,0,.345,0,.88,.040,.76,walnut,WOOD);
   for(const [a,w] of [[0,.86],[PI/2,.74],[PI,.86],[-PI/2,.74]]){
     const q=Q(0,a),d=a===0||a===PI?.372:.432,at=(x,y,z)=>V(x,y,z).applyQuaternion(q),put4=(x,y,w,h)=>{const p=at(x,y,d);block(m,p.x,p.y,p.z,w,h,.010,gold,GOLD,q)};
     put4(0,.262,w-.18,.010);put4(0,.138,w-.18,.010);for(const s of halves)put4(s*(w*.5-.09),.20,.010,.134);
     const c=at(0,.20,d);ball(m,c,[.036,.036,.036],gold,GOLD,q,12,8);for(const s of halves){const p=at(s*.075,.20,d);ball(m,p,a%PI?[.012,.014,.042]:[.042,.014,.012],gold,GOLD,Q(),10,6)}
   }
   const G=.365;
   yield;
   // ---- boots
   for(const s of halves){
     const x=s*.130;
     add(m,new T.CylinderGeometry(1,1.03,.026,D(24,14)),0x2a1a14,WOOD,new T.Matrix4().compose(V(x,G+.013,.052),Q(),V(.098,1,.172)));
     block(m,x,G+.032,-.070,.130,.060,.095,0x2a1a14,WOOD);
     ball(m,V(x,G+.055,.085),[.094,.074,.142],black,GLAZE,Q(),18,12);ball(m,V(x,G+.085,-.015),[.090,.095,.098],black,GLAZE,Q(),16,11);
     oval([[.082,.06],[.088,.12],[.084,.17],[.096,.27],[.108,.37],[.114,.44],[.116,.475]],G,black,GLAZE,1,D(26,14),x);
     oval([[.112,.468],[.126,.472],[.129,.486],[.126,.500],[.112,.504],[.100,.480]],G,gold,GOLD,1,D(26,14),x);
     for(const y of [.115,.135,.155])oval([[.086,y-.006],[.093,y],[.086,y+.006]],G,black,GLAZE,1,D(22,12),x);     // ankle creases
     // Tassel on the boot front.
     ball(m,V(x,G+.455,.122),.017,gold,GOLD,Q(),10,8);for(let i=0;i<7;i++)rod(m,V(x+(i-3)*.003,G+.445,.124),V(x+(i-3)*.0065,G+.385,.128),.0032,gold,GOLD,4);
     // Breeches with a braided side seam and a crease at the knee.
     oval([[.098,.48],[.104,.56],[.116,.66],[.126,.76],[.122,.84],[.090,.88]],G,cream,GLAZE,1,D(28,16),x);
     sweep(m,u=>({p:V(x+s*lerp(.100,.127,u),G+lerp(.51,.77,u),0),s:V(0,0,1),up:V(s,0,0)}),[[-.020,0],[-.018,.007],[.018,.007],[.020,0]],4,navy,GLAZE);
     sweep(m,u=>({p:V(x+s*lerp(.106,.133,u),G+lerp(.51,.77,u),0),s:V(0,0,1),up:V(s,0,0)}),[[-.007,0],[-.005,.005],[.005,.005],[.007,0]],4,gold,GOLD)
   }
   yield;
   // ---- coat. The profile is kept so that braid and cord can lie on it.
   const KZ=.84,prof=[[.262,1.20],[.246,1.27],[.238,1.33],[.250,1.43],[.274,1.54],[.292,1.64],[.292,1.72],[.268,1.79],[.206,1.845],[.140,1.872]];
   oval(prof,0,red,GLAZE,KZ,D(44,24));
   const girth=y=>{for(let i=1;i<prof.length;i++)if(y<=prof[i][1]){const [a,b]=prof[i-1],[c,d]=prof[i];return lerp(a,c,(y-b)/(d-b))}return .14};
   const on=(a,y,off=0)=>{const r=girth(y)+off;return V(sin(a)*r,y,cos(a)*r*KZ)};
   const normalAt=a=>V(sin(a),0,cos(a)/KZ).normalize();
   const lace=(path,n,r,col=gold,kind=GOLD)=>tubeAlong(m,path,Math.max(4,Math.ceil(n*D(.72,.5))),r,col,kind,r>.0064?D(5,4):3);
   // Skirts flare below the belt, open at the front, hemmed in gold.
   const skirt=(u,v,off=0)=>{const a=lerp(.24,tau-.24,u),r=lerp(.262,.325+.012*sin(a*9.),v)+off;return V(sin(a)*r,lerp(1.215,1.055-.045*pow(.5-.5*cos(a),2.),v),cos(a)*r*KZ)};
   {
     const nu=D(48,24);
     for(let i=0;i<nu;i++)for(const [v0,v1] of [[0,.5],[.5,1]]){
       const p=[skirt(i/nu,v0),skirt((i+1)/nu,v0),skirt((i+1)/nu,v1),skirt(i/nu,v1)],n=[i,i+1,i+1,i].map(k=>normalAt(lerp(.24,tau-.24,k/nu)).setY(.18).normalize());
       tri(m,p[0],p[1],p[2],n[0],n[1],n[2],[0,0],[0,0],[0,0],red,GLAZE);tri(m,p[0],p[2],p[3],n[0],n[2],n[3],[0,0],[0,0],[0,0],red,GLAZE)
     }
     lace(u=>skirt(u,1,.003),60,.009);lace(u=>skirt(u,.80,.004),60,.0045);
     for(const e of [0,1])lace(u=>skirt(e,u,.003),6,.008)
   }
   // Belt with a cast buckle.
   oval([[.246,1.205],[.268,1.208],[.270,1.262],[.244,1.266]],0,black,GLAZE,KZ,D(44,24));
   for(const y of [1.209,1.260])lace(u=>{const a=u*tau;return V(sin(a)*.271,y,cos(a)*.271*KZ)},44,.005);
   block(m,0,1.235,.231,.105,.082,.018,gold,GOLD,null,1,.008);block(m,0,1.235,.242,.070,.050,.010,black,GLAZE);ball(m,V(0,1.235,.246),[.018,.018,.010],gold,GOLD,Q(),10,8);
   yield;
   // Hussar frogging: paired cords, trefoil ends, domed buttons in three rows.
   for(let i=0;i<6;i++){
     const y=1.335+i*.078,w=lerp(.52,.70,i/5);
     for(const d of [-.0085,.0085])lace(u=>{const a=lerp(-w,w,u);return on(a,y+d+.012*cos(a*2.4),.006)},20,.0062);
     for(const s of halves){
       const c=on(s*(w+.035),y+.010,.007),nq=normalAt(s*(w+.035)),side=V(nq.z,0,-nq.x);
       for(let k=0;k<3;k++){const b=k*tau/3+(s>0?0:PI)+PI*.0,o=c.clone().addScaledVector(side,.013*cos(b)).add(V(0,.013*sin(b),0));lace(u=>o.clone().addScaledVector(side,.012*cos(u*tau)).add(V(0,.012*sin(u*tau),0)),9,.0042)}
       ball(m,on(s*w*.62,y+.008,.012),.0155,gold,GOLD,Q(),8,6)
     }
     ball(m,on(0,y+.012,.016),.0185,gold,GOLD,Q(),14,10);lace(u=>on(0,y+.012,.010).add(V(cos(u*tau)*.021,sin(u*tau)*.021,.002)),12,.003)
   }
   lace(u=>on(0,lerp(1.27,1.84,u),.003),14,.0055,0x6d0c16,GLAZE);
   // ---- collar
   oval([[.128,1.860],[.142,1.866],[.146,1.905],[.140,1.948],[.128,1.955]],0,navy,GLAZE,.92,D(32,18));
   for(const y of [1.868,1.948])lace(u=>{const a=u*tau;return V(sin(a)*.146,y,cos(a)*.146*.92)},32,.0058);
   for(const s of halves)for(const k of [0,1])lace(u=>{const a=s*(.22+k*.02);return V(sin(a)*(.150)+.016*cos(u*tau),1.907+.020*sin(u*tau)*(1-.2*k),cos(a)*.150*.92+.001)},10,.0036);
   yield;
   // ---- arms
   for(const s of halves){
     const holds=s===hand,sh=V(s*.318,1.765,0),el=holds?V(s*.408,1.500,.030):V(s*.392,1.480,-.010),wr=holds?V(s*.385,1.375,.205):V(s*.392,1.215,.055);
     ball(m,sh,[.092,.096,.092],red,GLAZE,Q(),16,11);limb(sh,el,.086,.074,red);ball(m,el,.0765,red,GLAZE,Q(),18,12);limb(el,wr,.074,.064,red);
     // Elbow creases and the seam braid.
     const fd=wr.clone().sub(el).normalize(),cuff=el.clone().lerp(wr,.62),q=new T.Quaternion().setFromUnitVectors(Y,fd),L=el.distanceTo(wr);
     const ring=(pts,col,kind)=>add(m,new T.LatheGeometry(pts.map(([r,h])=>new T.Vector2(r,h)),D(24,14)),col,kind,new T.Matrix4().compose(cuff,q,one));
     ring([[.070,-.012],[.086,-.010],[.096,L*.36],[.092,L*.385],[.050,L*.385]],navy,GLAZE);ring([[.082,-.018],[.090,-.014],[.090,-.002],[.082,.002]],gold,GOLD);ring([[.094,L*.34],[.1015,L*.350],[.1015,L*.378],[.092,L*.392]],gold,GOLD);
     for(const k of [-1,0,1]){const b=V(s*.088,k*.0,0).applyQuaternion(Q()).add(cuff).addScaledVector(fd,L*.18+k*.028);ball(m,b,.0095,gold,GOLD,Q(),8,6)}
     // White glove, four fingers and a thumb.
     const c=wr.clone().addScaledVector(fd,.040);
     if(holds){
       const g=V(s*.385,1.392,.262);limb(wr,g.clone().add(V(0,0,-.018)),.046,.050,hair);ball(m,g.clone().add(V(0,0,-.014)),[.050,.056,.036],hair,SKIN,Q(),16,12);
       for(let i=0;i<4;i++){const y=1.425-i*.0215;lock([V(s*.430,y,.245),V(s*.432,y-.002,.284),V(s*.398,y-.004,.306),V(s*.360,y-.004,.290)],.0140,hair,SKIN,8,.80)}
       lock([V(s*.345,1.425,.245),V(s*.348,1.440,.285),V(s*.385,1.446,.304)],.0145,hair,SKIN,8,.80)
     }else{
       limb(wr.clone().addScaledVector(fd,-.06),c,.046,.041,hair,SKIN);ball(m,c.clone().add(V(0,-.012,0)),[.040,.062,.054],hair,SKIN,Q(),16,12);
       for(let i=0;i<4;i++){const z=c.z+.034-i*.0225;lock([V(c.x+s*.004,c.y-.040,z),V(c.x+s*.010,c.y-.085,z+.004),V(c.x-s*.004,c.y-.126+.010*abs(i-1.3),z+.006)],.0165,hair,SKIN,8,.80)}
       lock([V(c.x-s*.018,c.y+.005,c.z+.042),V(c.x-s*.022,c.y-.040,c.z+.066),V(c.x-s*.016,c.y-.076,c.z+.060)],.0160,hair,SKIN,8,.80)
     }
     // Epaulette: padded strap, twisted crescent, two ranks of bullion.
     ball(m,V(s*.262,1.846,0),[.098,.017,.052],gold,GOLD,Q(0,0,-s*.36),18,10);ball(m,V(s*.226,1.872,.0),.014,gold,GOLD,Q(),10,8);
     const hub=V(s*.334,1.830,0);ball(m,hub,[.092,.030,.092],gold,GOLD,Q(0,0,-s*.14),22,12);
     for(const f of [0,PI])lace(u=>{const a=u*tau;return hub.clone().add(V(cos(a)*(.097+.006*cos(a*16+f)),-.010+.006*sin(a*16+f)-s*cos(a)*.012,sin(a)*(.097+.006*cos(a*16+f))))},D(84,34),.0068);
     const nb=D(34,17);for(let i=0;i<nb;i++){const a=i*tau/nb,r=.099,e=V(cos(a)*r,-.018-s*cos(a)*.012,sin(a)*r).add(hub),f=V(cos(a)*(r+.010),-.098-.010*(i%2)-s*cos(a)*.008,sin(a)*(r+.010)).add(hub);if(s*cos(a)<-.72)continue;rod(m,e,f,.0070,i%2?gold:0xc98f38,GOLD,4)}
   }
   // Aiguillette: two cords swing from the shoulder to the breast.
   for(const [d,r] of [[.085,.0062],[.125,.0062],[.105,.0048]])lace(u=>{const a=lerp(-hand*1.02,-hand*.06,u),y=lerp(1.800,1.700,u)-d*sin(u*PI);return on(a,Math.min(y,1.80),.016+.010*sin(u*PI))},22,r);
   for(const k of [0,1]){const a=-hand*(.12+.07*k),p=on(a,1.690,.020);rod(m,p,p.clone().add(V(0,-.050,.004)),.0070,gold,GOLD,6);rod(m,p.clone().add(V(0,-.050,.004)),p.clone().add(V(0,-.074,.004)),.0035,gold,GOLD,5)}
   yield;
   // ---- head: carved, with a hinged jaw
   const HY=1.955,HZ=.94;
   oval([[.092,-.010],[.128,.008],[.158,.045],[.172,.095],[.181,.150],[.186,.210],[.184,.270],[.176,.330]],HY,flesh,SKIN,HZ,D(40,22));
   const face=(x,y,off=0)=>{const r=lerp(.170,.186,clampN((y-2.03)/.13))+off;return V(x,y,sqrt(Math.max(0,r*r-x*x))*HZ)};
   // A closed, easy smile. The hinged jaw is only hinted at by two fine joints.
   for(const s of halves)lace(u=>face(s*.072,lerp(2.040,1.985,u),-.0014).add(V(0,0,.002)),4,.0024,0xb98364,SKIN);
   const smile=x=>2.038+5.2*x*x;
   lace(u=>{const x=lerp(-.050,.050,u);return face(x,smile(x)-.0065,.0015)},14,.0085,0xc4575a,SKIN);
   lace(u=>{const x=lerp(-.056,.056,u);return face(x,smile(x)+.0015,.0035)},14,.0034,0x7d2a2c,SKIN);
   // Brow ridge, nose, cheeks.
   const nz=face(0,2.12).z;
   ball(m,V(0,2.108,nz+.016),[.027,.022,.026],0xdd9d7e,SKIN,Q(),18,12);for(const s of halves)ball(m,V(s*.021,2.102,nz+.006),[.014,.013,.015],0xdd9d7e,SKIN,Q(),12,8);
   lock([V(0,2.180,nz-.004),V(0,2.150,nz+.008),V(0,2.112,nz+.014)],.0165,flesh,SKIN,8,.7);
   for(const s of halves){
     const ck=face(s*.108,2.098);ball(m,ck.clone().multiply(V(.985,1,.985)),[.036,.031,.021],0xe58a7c,SKIN,Q(0,s*.62),18,10);
     yield;
     // Eye: socket, ball, iris ring, pupil, glint, both lids.
     const ex=s*.066,ey=2.156,ep=face(ex,ey,-.006),eq=Q(0,s*.36),ef=V(sin(s*.36),0,cos(s*.36)),es=V(cos(s*.36),0,-sin(s*.36));
     ball(m,ep,[.0345,.0235,.016],0xf3eee4,GLAZE,eq,20,14);
     const ic=ep.clone().addScaledVector(ef,.0125).addScaledVector(es,-s*.002);
     ball(m,ic,[.0212,.0212,.0060],0x3a78b4,GLAZE,eq,18,10);ball(m,ic.clone().addScaledVector(ef,.0040),[.0128,.0132,.0042],0x0b0d18,GLAZE,eq,14,8);
     ball(m,ic.clone().addScaledVector(ef,.0074).addScaledVector(es,-.0052).add(V(0,.0066,0)),[.0050,.0054,.0020],0xffffff,GLOW,eq,8,6);
     const lid=(k,r,col,dy)=>lace(u=>{const a=lerp(-1,1,u);return ep.clone().addScaledVector(es,a*.0375).add(V(0,k*.0238*sqrt(Math.max(0,1-a*a*.96))+dy,0)).addScaledVector(ef,.0135-.0085*a*a)},12,r,col,SKIN);
     lid(1,.0050,0x5a3226,-.0075);lid(1,.0125,flesh,.0040);lid(-1,.0058,0xe0a583,.0015);
     // Eyebrow and moustache are carved in overlapping locks.
     for(let i=0;i<3;i++)lock([face(s*(.022+.012*i),2.206+.005*i,.004),face(s*(.062+.012*i),2.222+.003*i,.012),face(s*(.108+.010*i),2.196-.004*i,.004)],.0105,hair,SKIN);
     for(let i=0;i<4;i++){const k=i*.0085;lock([face(s*.006,2.086+k*.3,.012),face(s*.050,2.078-k*.2,.026-k*.4),face(s*.100,2.076+k*.9,.026),face(s*(.140-.006*i),2.092+k*1.1,.030),face(s*(.146-.010*i),2.112+k*.5,.034)],.0142-.0012*i,hair,SKIN,D(12,8),.985)}
     // Side curls fall from under the shako and roll at the ends.
     for(let i=0;i<D(8,5);i++){
       const a=s*(1.02+i*D(.22,.36)),r=.184,w=.012*sin(i*2.1),P=(rr,y,da=0)=>V(sin(a+da)*rr,y,cos(a+da)*rr*HZ);
       lock([P(r,2.275),P(r+.012,2.20+w),P(r+.008,2.12),P(r+.026,2.045+w),P(r+.052,2.020+w),P(r+.046,2.052+w)],.0225,hair,SKIN,D(12,8),.985)
     }
   }
   // Beard: a full fan of locks, longest at the middle.
   for(const [row,z0,len] of [[0,-.012,.21],[1,.006,.165],[2,.020,.11]])for(let i=0;i<D(9,6);i++){
     const x=(i/(D(9,6)-1)-.5)*2,cx=x*(.088-.014*row),L=len*(1-.42*x*x)*(1+.08*sin(i*3.7+row)),z=.142+z0-.030*x*x;
     lock([V(cx,2.012-.012*row,z-.012),V(cx*1.16,2.012-L*.35,z+.030),V(cx*1.05+.010*sin(i*2.),2.012-L*.72,z+.056),V(cx*.62+.012*sin(i*2.+row),2.012-L,z+.052)],.0225-.002*row,hair,SKIN,D(7,6),.985)
   }
   yield;
   // ---- shako
   const SY=2.262;
   oval([[.196,0],[.198,.02],[.196,.08],[.201,.18],[.212,.28],[.222,.345],[.224,.370],[.216,.384],[.10,.392],[0,.394]],SY,navy,GLAZE,.97,D(44,24));
   const hat=(a,y,off=0)=>{const r=lerp(.197,.222,clampN((y-SY-.06)/.30))+off;return V(sin(a)*r,y,cos(a)*r*.97)};
   for(const [y,r] of [[SY+.018,.010],[SY+.360,.010]])for(const f of [0,PI])lace(u=>{const a=u*tau;return hat(a+f/60,y+r*.75*sin(a*22+f),.004+r*.6*cos(a*22+f))},D(110,44),r*.72);
   oval([[.200,.034],[.207,.036],[.207,.056],[.200,.058]],SY,gold,GOLD,.97,D(44,24));oval([[.222,.326],[.229,.328],[.229,.342],[.222,.344]],SY,gold,GOLD,.97,D(44,24));
   // Polished peak with a bound edge.
   {
     const n=D(22,12),A=1.02,pk=(u,v)=>{const a=lerp(-A,A,u),e=.092*pow(cos(a*.5*PI/A),.55)*v;return V(sin(a)*(.200+e),SY+.006-.040*v*v-.010*v,cos(a)*(.200+e)*.97)};
     for(let i=0;i<n;i++)for(const [v0,v1] of [[0,.5],[.5,1]])for(const d of [0,-.010]){const q=[pk(i/n,v0),pk((i+1)/n,v0),pk((i+1)/n,v1),pk(i/n,v1)].map(p=>p.add(V(0,d,0)));quad(m,...q,black,GLAZE,V(0,d?-1:.92,d?0:.38).normalize())}
     lace(u=>pk(u,1).add(V(0,-.005,0)),28,.0075)
   }
   // Star plate: eight long rays and eight short, with an enamelled boss and crown.
   {
     const c=hat(0,SY+.205,.004),tilt=.055,at=(r,a,z)=>V(sin(a)*r,cos(a)*r,z-cos(a)*r*-tilt).add(c),n=32;
     for(let i=0;i<n;i++){const R=k=>k%2?.040:(k%4===0?.088:.066),a=i*tau/n,b=(i+1)*tau/n,p=at(R(i),a,.004),q=at(R(i+1),b,.004),o=at(0,0,.024),nn=q.clone().sub(p).cross(o.clone().sub(p)).normalize();if(nn.z<0)nn.negate();tri(m,p,q,o,nn,nn,nn,[0,0],[0,0],[0,0],gold,GOLD)}
     ball(m,at(0,0,.018),[.034,.034,.014],0x8f1420,GLAZE,Q(),20,12);lace(u=>at(.034,u*tau,.020),24,.0042);
     for(let i=0;i<5;i++)rod(m,at(.0,0,.032).add(V((i-2)*.0068,-.008,0)),at(0,0,.032).add(V((i-2)*.0094,.012-.003*abs(i-2),0)),.0026,gold,GOLD,4);
     rod(m,at(0,0,.032).add(V(-.016,-.010,0)),at(0,0,.032).add(V(.016,-.010,0)),.0032,gold,GOLD,5)
   }
   // Festoon cords with tassels, and a scaled chin chain.
   for(const [d,o] of [[.115,0],[.150,.006]])lace(u=>{const a=lerp(-1.28,1.28,u);return hat(a,SY+.300-d*pow(cos(a*PI/2.56),.8),.010+o)},34,.0068);
   for(const s of halves){
     const p=hat(s*1.28,SY+.300,.012);ball(m,p,.020,gold,GOLD,Q(),14,10);
     for(const k of [0,1]){const o=p.clone().add(V(s*.010*k,-.045-.028*k,.010+.020*k));rod(m,p,o,.0042,gold,GOLD,5);ball(m,o,.0135,gold,GOLD,Q(),10,8);for(let i=0;i<9;i++){const a=i*tau/9;rod(m,o.clone().add(V(cos(a)*.008,-.006,sin(a)*.008)),o.clone().add(V(cos(a)*.0145,-.058,sin(a)*.0145)),.0032,gold,GOLD,4)}}
     for(let i=0;i<9;i++){const u=i/8,p=V(s*lerp(.198,.150,u*u),lerp(2.262,2.012,u),lerp(.052,.098,u));ball(m,p,[.010,.0165,.0165],gold,GOLD,Q(0,-s*.5),8,6)}
   }
   yield;
   // Plume: a socket, a red base and layered ostrich fronds.
   {
     const o=hat(0,SY+.385,-.020);oval([[.012,-.012],[.024,0],[.020,.020],[.030,.036],[.022,.044]],o.y,gold,GOLD,1,14,0,o.z);
     // Vanes lie close and upright, so it reads as one soft brush of feathers.
     const body=k=>.012+.050*pow(sin(PI*pow(k,.72)),.75),H=.300,base=o.y+.030;
     sweep(m,u=>{const a=u*tau;return {p:V(0,base,o.z),s:V(cos(a),0,sin(a)),w:1+.09*sin(a*13.)+.05*sin(a*29.)}},Array.from({length:12},(_,i)=>[body(i/11)*(i===11?.2:.92),i/11*H]),D(60,26),hair,VELVET,{smooth:true});
     const n=D(76,36);for(let i=0;i<n;i++){
       const a=i*2.39996,k=.02+.86*i/n,dir=V(sin(a),0,cos(a)),side=V(cos(a),0,-sin(a)),L=.070+.022*sin(i*1.7),col=k<.17?0xb3182a:hair;
       const P=u=>{const h=Math.min(1,k+u*L/H);return V(0,base+h*H+(u>.8?.008*(u-.8):0),o.z).addScaledVector(dir,body(h)*.96+.003+.012*pow(u,3.))};
       sweep(m,u=>({p:P(u),s:side,up:dir,w:.0125*pow(sin(PI*lerp(.18,1,u)),.7)+.0004,k:.0030}),[[-1,-1],[-.5,.4],[0,1],[.5,.4],[1,-1]],D(4,3),col,VELVET,{smooth:true})
     }
   }
   yield;
   // ---- halberd
   {
     const x=hand*.385,z=.262,top=2.74;
     rod(m,V(x,G,z),V(x,top,z),.0165,0x4a2415,WOOD,D(12,8));oval([[.0,0],[.024,.0],[.026,.05],[.0175,.07]],G,gold,GOLD,1,14,x,z);
     sweep(m,u=>{const a=u*tau*7,y=lerp(1.62,2.58,u);return {p:V(x+cos(a)*.0178,y,z+sin(a)*.0178),s:Y,up:V(cos(a),0,sin(a))}},[[-.012,0],[0,.002],[.012,0]],D(84,42),berry,SATIN,{smooth:true});
     oval([[.017,-.02],[.030,-.012],[.030,.004],[.020,.016],[.024,.030],[.038,.044],[.024,.058],[.018,.075],[.018,.20],[.026,.210],[.018,.222]],top-.16,gold,GOLD,1,D(18,12),x,z);
     // Leaf-shaped spear, a crescent axe and a back spike, all bevelled steel.
     const steel=0xb9c4d8,plate=(pts,depth)=>{const sh=new T.Shape();sh.moveTo(...pts[0]);for(const p of pts.slice(1))p.length===2?sh.lineTo(...p):sh.quadraticCurveTo(...p);sh.closePath();return new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelThickness:.007,bevelSize:.007,bevelSegments:1,curveSegments:D(10,6)})};
     add(m,plate([[-.012,0],[-.060,.10,-.034,.17],[-.018,.26,0,.36],[.018,.26,.034,.17],[.060,.10,.012,0]],.006),steel,GOLD,new T.Matrix4().makeTranslation(x,top+.050,z-.003));
     add(m,plate([[.012,.020],[.055,.030,.092,-.028],[.060,-.004,.098,.0],[.150,.050,.098,.115],[.060,.105,.092,.140],[.055,.075,.012,.085]],.006),steel,GOLD,new T.Matrix4().compose(V(x,top-.075,z-.003),Q(),V(hand,1,1)));
     add(m,plate([[.012,.030],[.060,.045,.110,.020],[.060,.070,.012,.080]],.006),steel,GOLD,new T.Matrix4().compose(V(x,top-.075,z-.003),Q(),V(-hand,1,1)));
     for(let i=0;i<D(16,9);i++){const a=i*tau/D(16,9);rod(m,V(x+cos(a)*.022,top-.150,z+sin(a)*.022),V(x+cos(a)*.034,top-.245,z+sin(a)*.034),.0060,i%3?berry:gold,i%3?VELVET:GOLD,4)}
   }
   yield;
   return bake(m)
 };
 for(const s of halves){
   yield;
   const p=polar(9.35,s*1.30);
   put(yield* guardOf(s),p,Q(0,Math.atan2(-p.x*.55,7-p.z)),V(.90,.90,.90));foot(p.x,0,p.z,1.7,1.5,.8)
 }
 yield;
 // Presents: a lidded box in printed paper, satin bands that hug both, and a full bow.
 const gift=(col,rib)=>{
   const m=solidMesh(),t=.010;
   block(m,0,.42,0,1,.84,1,col,PAPER,null,1,.016);block(m,0,.915,0,1.06,.17,1.06,col,PAPER,null,1,.022);
   for(const [w,d] of [[1,0],[0,1]]){
     const band=(y,h,size)=>block(m,0,y,0,w?size+t*2:.15,h,d?size+t*2:.15,rib,SATIN,null,1,.006);
     band(.415,.83,1);band(.915,.17+t*2,1.06)
   }
   const top=V(0,1.008,0),n=lite?6:9;
   for(let k=0;k<6;k++){const a=k*tau/6+.35;bowLoop(m,top,V(cos(a),.10,sin(a)).normalize(),Y,.30,.115,.072,n,rib,SATIN)}
   for(let k=0;k<4;k++){const a=k*tau/4+.05;bowLoop(m,V(0,1.055,0),V(cos(a),.55,sin(a)).normalize(),Y,.20,.085,.060,n,rib,SATIN)}
   bowLoop(m,V(0,1.09,0),V(.2,1,.1).normalize(),V(.7,0,.7).normalize(),.13,.06,.045,n,rib,SATIN);
   // Two loose ends cross the lid and break over its edge.
   for(const [a,L] of [[.9,.60],[3.7,.56]]){
     const d=V(cos(a),0,sin(a)),q=V(-sin(a),0,cos(a));
     ribbon(m,u=>({p:V(0,1.016+.030*sin(u*PI*2.)*(1-u)+.012,0).addScaledVector(d,.05+L*u).addScaledVector(q,.05*sin(u*4.)),s:q,up:Y,w:.5+.5*Math.min(1,u*3)}),n,.055,rib,SATIN)
   }
   return bake(m)
 };
 const gifts=[gift(0x9e1626,0xe7b75c),gift(0x16452f,0xe9c98d),gift(0xd8cbb6,0xb8862f),gift(0x1d2f63,0xd7dae6)];
 function present(x,z,y,w,h,d,rot,k){put(gifts[k],V(x,y,z),Q(0,rot),V(w,h,d));foot(x,y,z,w*1.75,d*1.75,.62,rot)}
 for(const s of halves){
   // Against the terrace wall, clear of the centre niche and of the LED track.
   for(const [r,a,w,h,d,t,k] of [[6.36,.420,.46,.62,.46,-.2,1],[5.70,.340,.40,.30,.40,.7,2]]){
     const p=polar(r,s*a);present(p.x,p.z,0,w,h,d,s*t-a*s,(k+(s>0?1:0))%4)
   }
   // The lower parcel is flat on top, so the one above rests on wrapping and not on a bow.
   const q=polar(6.38,s*.312),spin=Q(0,.3*s-.312*s),wrap=s>0?0x9e1626:0x1d2f63;
   block(yard,q.x,.22,q.z,.60,.44,.54,wrap,PAPER,spin);block(yard,q.x,.465,q.z,.63,.07,.57,wrap,PAPER,spin);
   for(const [w,d] of [[1,0],[0,1]]){block(yard,q.x,.215,q.z,w?.612:.09,.43,d?.552:.09,0xe7b75c,SATIN,spin);block(yard,q.x,.465,q.z,w?.642:.09,.082,d?.582:.09,0xe7b75c,SATIN,spin)}
   foot(q.x,0,q.z,1.1,1,.62);put(gifts[s>0?3:2],V(q.x,.502,q.z),Q(0,.9*s),V(.34,.30,.34));
   {const p=polar(5.90,s*.500);lamp(p,.78,.4);foot(p.x,0,p.z,.5,.5,.7)}
   for(const [r,a,w,h,d,t,k] of [[9.62,.96,.70,.56,.60,.2,s>0?3:0],[9.55,1.05,.44,.40,.44,.8,2],[10.3,1.02,.58,.78,.58,-.3,1]]){const p=polar(r,s*a);present(p.x,p.z,0,w,h,d,t-a*s,k)}
   for(const [a,r,w,h,k] of [[.30,8.45,.60,.46,0],[.385,8.60,.46,.60,3],[.34,9.4,.62,.50,1]]){const p=polar(r,s*a,DECK);present(p.x,p.z,DECK,w,h,w,s*a*5,(k+(s>0?1:0))%4)}
   // Floor lanterns lead the eye downstage along the edge of the paving.
   for(const [r,a,k] of [[10.0,1.51,1.25],[9.6,1.93,1.4]]){const p=polar(r,s*a);lamp(p,k,rnd());foot(p.x,0,p.z,.7,.7,.7)}
 }
 // Snow banks at the feet of the walls.
 yield;
 const bank=(()=>{
   const m=solidMesh(),n=lite?20:36,R=[0,.12,.26,.42,.58,.74,.88,1];
   const P=(r,a)=>{const e=r*(1+.09*sin(a*5.)*r+.05*cos(a*3.)),x=e*cos(a),z=e*sin(a);
     return V(x,r>=1?-.03:pow(1-r*r,1.25)*(.90+.12*sin(x*4.1+1.)*cos(z*3.3)+.07*sin(x*9.+z*7.)),z)};
   const N=(r,a)=>{if(r<.01)return V(0,1,0);const e=.03,n=P(Math.min(.999,r+e),a).sub(P(r-e*.33,a)).cross(P(Math.min(.999,r),a+e).sub(P(Math.min(.999,r),a-e)));return n.multiplyScalar(n.y<0?-1:1).normalize()};
   const z=[0,0];
   for(let j=0;j<R.length-1;j++)for(let i=0;i<n;i++){
     const a=i*tau/n,b=(i+1)*tau/n,q=[[R[j],a],[R[j+1],a],[R[j+1],b],[R[j],b]],p=q.map(v=>P(...v)),o=q.map(v=>N(...v));
     tri(m,p[0],p[2],p[1],o[0],o[2],o[1],z,z,z,snow,SNOW);if(j)tri(m,p[0],p[3],p[2],o[0],o[3],o[2],z,z,z,snow,SNOW)
   }
   return bake(m)
 })();
 for(const s of halves)for(let i=0;i<13;i++){
   const a=s*(.70+i*.108),r=13.35-.7*rnd()*(i%3?0:1),p=polar(r,a);
   put(bank,p,Q(0,-a+.2*(rnd()-.5)),V(.95+.6*rnd(),.20+.26*rnd(),.55+.35*rnd()))
 }
 for(const s of halves)for(const [r,a,w,h,d] of [[9.35,.62,1.2,.34,.6],[9.25,.80,.9,.26,.5]]){const p=polar(r,s*a);put(bank,p,Q(0,-s*a),V(w,h,d))}

 // ---------------------------------------------------------------- ironwork and rig
 // Three lattice arches in the manner of a winter garden. They carry the lighting.
 const spanX=10.6,spring=4.1,crownY=8.65;
 const chord=(x,z,lift=0)=>V(x,spring+lift+(crownY-spring)*sqrt(Math.max(0,1-(x/spanX)**2)),z);
 const archPt=(u,z,lift=0)=>{const a=PI*(1-u),e=lift;return V(cos(a)*(spanX+e*.8),spring+sin(a)*(crownY-spring+e),z)};
 const finial=(()=>{const m=solidMesh();lathe(m,0,0,0,[[0,0],[.07,.02],[.09,.09],[.05,.17],[.03,.22],[.06,.28],[0,.52]],gilt,GOLD,8);return bake(m)})();
 for(const [zi,z] of [1.25,-2.9,-6.9].entries()){
   yield;
   const n=56;
   for(const dz of [-.11,.11])tubeAlong(yard,u=>archPt(u,z+dz),n,.042,iron,IRON,7);
   tubeAlong(yard,u=>archPt(u,z,.46),n,.050,iron,IRON,7);
   sweep(yard,u=>({p:archPt(u,z,.50),s:V(0,0,1),k:.075*sin(u*PI)*(1+.35*sin(u*83.)),w:.62}),snowProfile,n*2,snow,SNOW,{smooth:true});
   for(let i=1;i<n;i++){
     const u=i/n,a=archPt(u,z),b=archPt(u,z,.46);
     if(i%2){for(const dz of [-.11,.11])rod(yard,a.clone().add(V(0,0,dz)),b,.013,iron,IRON,4);rod(yard,a.clone().add(V(0,0,-.11)),a.clone().add(V(0,0,.11)),.012,iron,IRON,4)}
     else add(yard,new T.TorusGeometry(.135,.013,5,14),i%4?iron:gilt,i%4?IRON:GOLD,new T.Matrix4().makeTranslation(...a.clone().lerp(b,.5).toArray()));
     if(i%2===0&&zi)star(a.clone().add(V(0,-.07,.02)),.52,0xffbe6c,2)
   }
   put(finial,archPt(.5,z,.50));
   for(const s of halves){                          // cast columns on stone plinths
     const x=s*spanX;
     block(yard,x,.30,z,.62,.60,.62,limePale,STONE);block(yard,x,.64,z,.72,.09,.72,limePale,STONE);
     lathe(yard,x,.68,z,[[.20,0],[.20,.08],[.13,.14],[.10,.32],[.085,.40],[.075,1.6],[.095,1.66],[.095,1.74],[.072,1.8],[.062,3.05],[.10,3.14],[.15,3.30],[.17,3.42],[0,3.42]],iron,IRON,14);
     for(const y of [1.10,2.36,3.86])lathe(yard,x,y,z,[[.09,0],[.112,.015],[.112,.05],[.09,.065]],gilt,GOLD,14);
     foot(x,0,z,1.5,1.5,.7)
   }
 }
 yield;
 // Curtains of light from the upstage arch, open in the middle for the tree.
 for(const s of halves)for(let i=0;i<(lite?9:15);i++){
   const x=s*(3.55+i*(lite?.66:.40)),top=chord(x,-6.9).y-.12,len=lerp(1.0,2.5,(.5+.5*sin(i*1.7+.4))*.6+.4*(i/15)),n=Math.round(len/.17),ph=rnd();
   if(abs(x)>9.7)continue;
   for(let j=0;j<n;j++)star(V(x,top-j*.17,-6.9+.05*sin(j*.8+i)),.24,0xffd59a,3,ph)
 }
 // Festoons gather at the star and fan out to the palace cornice.
 for(const s of halves)for(const [a,sag] of [[.80,.95],[1.08,1.15],[1.40,.62],[1.74,1.35]]){
   const p0=V(s*.05,treeY+treeH+.05,treeZ),p1=polar(RP-.45,s*a,8.62);
   const wire=u=>p0.clone().lerp(p1,u).add(V(0,-sag*4*u*(1-u),0)),L=p0.distanceTo(p1),n=Math.round(L/.42);
   tubeAlong(yard,wire,30,.010,iron,IRON,3);
   for(let i=2;i<n;i++)star(wire(i/n).add(V(0,-.06,0)),.46,0xffc071,2)
 }
 for(const s of halves){
   for(const [i,x] of [1.55,4.05,6.35].entries()){
     const h=chord(s*x,-2.9),aim=[V(-s*2.1,0,.4),V(s*1.2,0,-.5),V(s*4.2,0,-1.1)][i];
     spot(h,aim,[0xffd9a0,0xa9d3ff,0xffb164][i],[1.7,1.45,1.9][i],1.02,.80+i*.3,i*1.35+s*.36,.16,1.0)
   }
   spot(chord(s*2.75,-6.9),V(s*5.2,.1,-3.0),0xbfdcff,1.25,.80,1.1,s*.4+2,.13,.9);
   for(let k=0;k<2;k++){const x=s*(7.65+k*.95),z=-2.2+k*1.15;floorSpot(V(x,.07,z),k?0xffb45e:0xbcdcff,k*.9+s*.42,s,k)}
 }
 // A white palette carries three times the light of a red one, and this set is pale
 // stone and snow: ease each shaft towards a ceiling so the windows stay readable.
 const shafts=[];
 for(const lamp of kit.stageBeams)for(const m of lamp.rotor?.children??[]){
   const u=m.material?.uniforms;
   if(u?.strength&&u.colour)shafts.push({gain:u.strength,tint:u.colour.value,scatter:u.scatter,top:u.scatter?.34:.26})
 }
 hooks.push(()=>{
   for(let i=0;i<shafts.length;i++){
     const {gain,tint,scatter,top}=shafts[i],light=.30*tint.r+.59*tint.g+.11*tint.b,load=gain.value*Math.max(.3,light);
     gain.value/=1+load/top;
     if(scatter)scatter.value/=1+1.6*scatter.value*light
   }
 });

 yield;
 // ---------------------------------------------------------------- weather
 const flakes=(()=>{
   const n=lite?260:680,g=new T.InstancedBufferGeometry(),base=new T.PlaneGeometry();
   g.setIndex(base.index);g.setAttribute('position',base.attributes.position);
   g.setAttribute('birth',new T.InstancedBufferAttribute(Float32Array.from({length:n*4},()=>rnd()),4));g.instanceCount=n;
   const m=new T.Mesh(g,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{sec:U.sec,show:U.showLight,joy},
     vertexShader:`attribute vec4 birth;uniform float sec;varying vec2 u;varying float a;
     void main(){
       float t=sec*(.34+.42*birth.w);
       vec3 p=vec3((birth.x-.5)*30.,mod(birth.y*11.-t,11.),-1.7-birth.z*17.);
       p.x+=.55*sin(sec*.31+birth.w*40.)+.20*sin(sec*.9+birth.x*70.);p.z+=.30*sin(sec*.4+birth.y*50.);
       vec4 v=modelViewMatrix*vec4(p,1.);
       float s=max(.030+.040*birth.w*birth.w,-v.z*.0026);
       a=smoothstep(0.,.7,p.y)*(1.-smoothstep(9.5,11.,p.y))*(.30+.55*birth.w);
       v.xy+=position.xy*s;u=position.xy*2.;gl_Position=projectionMatrix*v;}`,
     fragmentShader:'uniform float show,joy;varying vec2 u;varying float a;void main(){float d=dot(u,u);if(d>1.)discard;gl_FragColor=vec4(mix(vec3(.62,.74,1.),vec3(1.,.90,.76),.35*joy)*a*(1.-d)*(1.-d)*(.35+.45*min(1.,show)),1.);}'}));
   m.frustumCulled=false;m.renderOrder=4;return m
 })();
 glowGroup.add(flakes);

 // These two vertex shaders add varyings but leave the geometry in place.
 solid.userData.rigid=needles.userData.rigid=true;
 yield;
 put(bake(yard));
 // Section energy comes straight from the cue, so scrubbing and a second camera agree.
 const energyOf=c=>{
   const a=c?.choreo;if(!a||a.mode==='talk')return .22;
   if(a.mode==='bridge')return lerp(.55,.12,clampN(a.progress*7));
   return clampN((a.outerDim-.36)/.64)
 };
 hooks.push((t,lvl,c)=>{
   const show=U.showLight.value,e=energyOf(c);
   joy.value=e*(.80+.20*clampN(c?.hit??lvl));
   // Practicals hold on through a dark verse, and still go out with the grand master.
   hearth.value=(.60*clampN(show*9)+.40*clampN(show))*(c?.ld?.effect==='magentaOutro'?.35:1)*(1-.45*(c?.dark??0));
   frost.value=U.sheen.value>1?1:0;
   const r=rays.material.uniforms;r.gain.value=hearth.value*(.62+.85*joy.value+.05*sin(t*2.1));r.turn.value=t*.35
 });
});
