'use strict';
// Ornaments shared by the grand houses: cut crystal, strung lamps, flowers and
// bead curtains. Everything goes through the kit's instanced batches, so a
// whole chandelier costs a handful of draw calls and never allocates per frame.
function stageFinery(k){
 const {T,V,Q,PI,tau,cos,sin,pow,abs,rand,shader,place,geom,tube,drum,ball,ring,pipe,glow,U}=k;
 const unit=V(1,1,1);
 const own=(material,patch)=>{
   if(patch){
     const key='gl_Position=projectionMatrix*viewMatrix';
     material.vertexShader=material.vertexShader.replace(key,patch+'\n  '+key)
   }
   material.userData.skipBake=true;return material
 };
 // Facets come from the screen derivatives. The slow twinkle is a function of
 // song time and position only, so a seek or an export repeats exactly.
 const crystal=own(shader(`void main(){
   vec3 n=normalize(cross(dFdx(worldP),dFdy(worldP))),v=normalize(cameraPosition-worldP);
   vec3 r=reflect(-v,n);
   float key=pow(sat(dot(r,normalize(vec3(.28,.83,.48)))),14.),side=pow(sat(dot(r,normalize(vec3(-.71,.12,.69)))),22.);
   float id=hash(floor(worldP.xz*8.)+floor(worldP.y*7.));
   float spark=pow(.5+.5*sin(sec*(1.1+id)+id*41.),14.);
   vec3 fire=.5+.5*cos(6.283*(dot(r,vec3(.61,.43,.37))*1.4+vec3(0.,.33,.67)));
   vec3 c=ink*(.20+.34*abs(r.y)+.22*pow(1.-abs(dot(n,v)),2.));
   c+=vec3(1.35,1.18,.95)*key+ink*side*.95+fire*(.07+.30*(key+side))+vec3(1.3,1.16,.95)*spark*(.10+.75*side+.4*key);
   gl_FragColor=vec4(c*(.86+.24*level)*showLight,1.);
 }`));
 // Small lamps on a string. A soft wave of brightness follows the music.
 const bead=own(shader(`void main(){
   vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
   float core=pow(sat(dot(n,v)),1.4);
   float run=.62+.38*sin(sec*1.35-worldP.y*1.7+worldP.x*.9);
   gl_FragColor=vec4(ink*(.34+1.05*core)*(.62+.38*run)*(.8+.35*level)*showLight,1.);
 }`));
 const gem=()=>geom('cut-crystal',()=>new T.OctahedronGeometry(1,0));
 const pearl=()=>geom('fine-bead',()=>new T.IcosahedronGeometry(1,1));
 function cut(p,w,h,c){place(gem(),p,V(w,h,w),Q(0,(p.x*7+p.z*5)%PI),c,crystal)}
 function light(p,r,c){place(pearl(),p,V(r,r,r),Q(),c,bead)}
 // p is the centre of the lowest ring; the rod ends at `top`.
 function chandelier(p,R,{tiers=3,top=p.y+3,metal=0xe0ac5c,glass=0xf6ead8,flame=0xffd49a,arms=12,halo=1}={}){
   const at=(r,a,y)=>V(p.x+r*sin(a),p.y+y,p.z+r*cos(a));
   const rise=R*.47,head=rise*(tiers-1);
   tube(V(p.x,p.y+head+R*.34,p.z),V(p.x,top,p.z),.017,metal,1,10);
   const stem=geom('chandelier-stem',()=>new T.LatheGeometry([[0,-.62],[.05,-.58],[.10,-.47],[.045,-.36],[.075,-.2],[.17,-.06],[.13,.09],[.05,.2],[.06,.55],[.13,.72],[.07,.86],[.03,1.1],[.09,1.24],[.02,1.42]].map(([r,y])=>new T.Vector2(r,y)),24));
   place(stem,p,V(R,R*tiers/3,R),Q(),metal,1);
   for(let j=0;j<tiers;j++){
     const r=R*(1-.31*j),y=rise*j,n=Math.max(6,arms-3*j);
     ring(at(0,0,y),r,.021*R+.006,metal);ring(at(0,0,y-.055*R),r*.985,.010*R+.004,metal);
     for(let i=0;i<n;i++){
       const a=tau*(i+.5*(j%2))/n;
       pipe(u=>at(r*u,a,y+.20*R*sin(PI*u)*(1-u)-.05*R*sin(PI*u)*u),7,.010*R+.003,metal,1,6);
       const cup=at(r,a,y);
       drum(cup.x,cup.y+.035*R,cup.z,.055*R,.035*R,metal,1,12,1.35);
       drum(cup.x,cup.y+.13*R,cup.z,.022*R,.16*R,0xfff0d8,3,10);
       ball(cup.clone().add(V(0,.25*R,0)),.027*R,0xfff3d6,3,1.7);
       glow(cup.clone().add(V(0,.25*R,.03)),(i%2?.62:.95)*R*halo,flame,.62);
       cut(at(r,a,y-.15*R),.026*R,.075*R,glass);
       // Swags between neighbouring cups.
       for(let q=1;q<6;q++){
         const u=q/6,b=a+tau/n*u;
         cut(at(r*(1-.012*sin(PI*u)),b,y-.05*R-.17*R*sin(PI*u)),.017*R,.026*R,glass)
       }
     }
     // Strands from this ring to the next one up form the tent.
     if(j<tiers-1){
       const r2=R*(1-.31*(j+1)),m=n*2;
       for(let i=0;i<m;i++)for(let q=1;q<8;q++){
         const u=q/8,a=tau*i/m;
         cut(at(r+(r2-r)*u-.10*R*sin(PI*u),a,y+rise*u-.10*R*sin(PI*u)),.013*R,.021*R,glass)
       }
     }
   }
   // The bowl under the lowest ring.
   const m=arms*2;
   for(let i=0;i<m;i++)for(let q=1;q<9;q++){
     const u=q/9,a=tau*i/m;
     cut(at(R*cos(u*PI/2),a,-.60*R*sin(u*PI/2)),(.012+.007*u)*R,(.022+.012*u)*R,glass)
   }
   cut(at(0,0,-.74*R),.06*R,.13*R,glass);
   glow(at(0,0,-.1*R).add(V(0,0,R*.4)),3.1*R*halo,flame,.30)
 }
 // A sagging string of warm lamps with real cable between the sockets.
 function festoon(a,b,sag,n,r,c,cable=0x2a2128,halo=.5){
   const f=u=>a.clone().lerp(b,u).add(V(0,-sag*4*u*(1-u),0));
   pipe(f,Math.max(10,n),.008,cable,0,6);
   for(let i=0;i<n;i++){
     const p=f((i+.5)/n);
     drum(p.x,p.y-.022,p.z,r*.5,.04,cable,1,8);
     light(p.add(V(0,-.045-r,0)),r,c);
     if(i%2===0)glow(p.clone().add(V(0,0,.03)),halo,c,.52)
   }
 }
 // Roses: three nested cups of rounded petals, one shared geometry.
 const roseGeometry=()=>geom('rose',()=>{
   const xyz=[],normals=[],idx=[];
   const petal=(turn,open,size,lift)=>{
     const base=xyz.length/3,nu=4,nv=4,e=new T.Euler(0,turn,0),o=V();
     for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
       const u=(i/nu-.5)*2,v=j/nv,w=size*(.42+.80*pow(sin(PI*Math.min(1,v*.70+.16)),.7));
       const out=open*(.25+.95*v*v)+.10*u*u*-1;
       o.set(u*w*.62,lift+size*v*(1.05-.5*open),out*size+.03).applyEuler(e);xyz.push(o.x,o.y,o.z);
       o.set(u*.35,.55,-.75+open*.2).normalize().applyEuler(e);normals.push(-o.x,o.y,-o.z);
       if(i<nu&&j<nv){const q=base+i+j*(nu+1);idx.push(q,q+1,q+nu+1,q+1,q+nu+2,q+nu+1)}
     }
   };
   for(let i=0;i<5;i++)petal(tau*i/5,.80,.84,-.10);
   for(let i=0;i<4;i++)petal(tau*(i+.4)/4,.44,.78,.02);
   for(let i=0;i<3;i++)petal(tau*(i+.2)/3,.18,.60,.16);
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
   g.setAttribute('uv',new T.Float32BufferAttribute(new Array(xyz.length/3*2).fill(.5),2));g.setIndex(idx);return g
 });
 const petalCloth=own(shader(`void main(){
   float d=length(localP.xz),h=localP.y;
   float fold=.50+.50*smoothstep(-.12,.78,h)*(.55+.45*smoothstep(.05,.8,d));
   float edge=smoothstep(.42,.98,d)*.24;
   vec3 c=ink*(fold+edge)*(skylight*.62+keylight*.74);
   vec3 wash=vec3(0.);
   for(int i=0;i<6;i++){vec3 q=worldP-dest[i].xyz;wash+=lightCol[i]*src[i].w*exp(-dot(q,q)/(max(.4,dest[i].w*dest[i].w)*1.6));}
   gl_FragColor=vec4((c+ink*wash*.30)*sqrt(max(0.,showLight)),1.);
 }`));
 const leafCloth=own(shader(`void main(){
   float rib=1.-.3*exp(-abs(st.x-.5)*30.);
   gl_FragColor=vec4(ink*rib*(.42+.5*abs(normalize(norm).y))*(skylight*.7+keylight*.6)*sqrt(max(0.,showLight)),1.);
 }`));
 const leafGeometry=()=>geom('laurel',()=>new T.PlaneGeometry(1,2,2,3).translate(0,1,0));
 function rose(p,s,c,tilt=.5,turn=0){place(roseGeometry(),p,V(s,s,s),Q(tilt,turn),c,petalCloth)}
 function leaves(p,s,c,n=5){for(let i=0;i<n;i++)place(leafGeometry(),p,V(s*.42,s*.72,s),Q(-1.0-.5*rand(),tau*(i+rand()*.6)/n),c,leafCloth)}
 // A dense low arrangement; `spread` is along the local x axis.
 function bouquet(p,spread,s,colours,turn=0){
   const n=Math.round(spread/s*1.9);
   for(let i=0;i<n;i++){
     const u=(i+.5)/n-.5,row=i%3,q=V(u*spread,(.10+.11*row+.05*rand())+s*.2,(.12-.13*row)+.03*rand()).applyAxisAngle(V(0,1,0),turn).add(p);
     rose(q,s*(.78+.36*rand()),colours[Math.floor(rand()*colours.length)],.75-.28*row,turn+(rand()-.5)*1.3);
     if(i%2===0)leaves(q.clone().add(V(0,-.07,0)),s*1.25,i%4?0x3f6a3a:0x5c8449,5)
   }
 }
 return {own,crystal,bead,cut,light,chandelier,festoon,rose,leaves,bouquet,gem,pearl,unit}
}
