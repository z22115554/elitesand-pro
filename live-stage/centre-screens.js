'use strict';
// The centre LED wall, cut to the architecture of each venue. Every outline stays
// inside the original 10.4 x 4.33 cabinet, so the measured clearances still hold,
// and all of them share the same bow and the same 1200 x 500 feed.
// The panels are LED mesh: unlit pixels let the set show through.
const CentreScreens=(()=>{
 const W=10.4,H=4.33,X=W/2,Y=H/2;
 const bow=x=>.041*x*x;
 // body, metal, resting colour of the light seam
 const finishes={
   tech:[0x0c0e16,0x6d7a92,0x8fb8ff],ice:[0x0b1320,0x86a4c4,0x9fe2ff],gold:[0x1a0d0b,0xd9a552,0xffcf86],
   lacquer:[0x2a0d0c,0xb23327,0xffb868],rust:[0x15100e,0x8d6146,0xff9a52],wood:[0x2b1710,0xc79a5c,0xffd79a],
   pop:[0x17403a,0xe9b04c,0xffdc92]
 };
 const line=(...p)=>p;
 function arc(cx,cy,rx,ry,from,to,n=18){
   return Array.from({length:n+1},(_,i)=>{const a=(from+(to-from)*i/n)*Math.PI/180;return [cx+rx*Math.cos(a),cy+ry*Math.sin(a)]})
 }
 function rounded(x0,y0,x1,y1,r,n=8){
   return [...arc(x1-r,y0+r,r,r,-90,0,n),...arc(x1-r,y1-r,r,r,0,90,n),...arc(x0+r,y1-r,r,r,90,180,n),...arc(x0+r,y0+r,r,r,180,270,n)]
 }
 const mirror=list=>[...list.map(p=>p.map(([x,y])=>[-x,y]).reverse()),...list];
 // Counter-clockwise outlines.
 const shapes={
   // A plain touring cabinet with cut corners, for venues without their own.
   panel:()=>({panels:[line([-X+.3,-Y],[X-.3,-Y],[X,-Y+.3],[X,Y-.3],[X-.3,Y],[-X+.3,Y],[-X,Y-.3],[-X,-Y+.3])],legs:[4.64]}),
   // One wide hexagon between swept blades that rise towards the wings.
   wings:()=>({panels:[line([-2.95,-Y+.12],[2.95,-Y+.12],[3.45,0],[2.95,Y-.12],[-2.95,Y-.12],[-3.45,0]),
     ...mirror([line([3.13,-1.86],[4.05,-1.72],[4.55,.1],[4.05,1.95],[3.13,2.05],[3.64,0]),
       line([4.23,-1.55],[4.84,-1.32],[5.19,.2],[4.84,1.72],[4.23,1.86],[4.73,.12])])],legs:[2.4]}),
   // A proscenium arch, narrow enough to leave the organ and the terraces in view.
   arch:()=>({panels:[line([-4.25,-Y],[4.25,-Y],...arc(0,.38,4.25,1.78,0,180,40))],hang:2.5,moulding:true}),
   // Five leaves of a folding screen. Alternate hinges stand forward.
   byobu:()=>({panels:[0,1,2,3,4].map(i=>{const a=-X+i*2.08+.035,b=a+2.01;return line([a,-Y],[b,-Y],[b,Y],[a,Y])}),
     fold:.15,legs:[4.64]}),
   // Stepped marquee with a chase of warm bulbs.
   marquee:()=>({panels:[line([-4.7,-1.95],[4.7,-1.95],[4.7,1.05],[4.05,1.05],[4.05,1.5],[3.1,1.5],[3.1,1.92],[-3.1,1.92],[-3.1,1.5],[-4.05,1.5],[-4.05,1.05],[-4.7,1.05])],legs:[4.45],bulbs:true}),
   // Facets of one split crystal.
   shards:()=>({panels:[line([-2.5,-1.72],[-.5,-Y],[1.75,-1.8],[2.62,.5],[1.95,1.86],[.2,Y],[-1.75,1.92],[-2.72,.35]),
     line([2.02,-1.74],[3.3,-1.96],[4.22,-.7],[3.86,1.55],[2.98,2.02],[2.18,1.72],[2.84,.46]),
     line([3.58,-1.78],[4.7,-1.45],[5.18,.25],[4.72,1.3],[4.08,1.42],[4.44,-.72]),
     line([-3.42,-2.02],[-2.76,-1.82],[-2.96,.38],[-1.99,1.84],[-3.1,1.98],[-4.02,1.2],[-4.3,-.9]),
     line([-4.66,-1.5],[-3.72,-1.9],[-4.52,-.94],[-4.24,1.1],[-4.8,1.32],[-5.18,-.1])],hang:1.6}),
   // Seven leaves of an opened folding fan. The middle one holds a whole face.
   fan:()=>{
     const cy=-5.195,out=7.355,inn=4.16,span=43.6,gap=.42,share=[.78,.92,1,1.6,1,.92,.78],unit=span*2/7;let left=90+span;
     return {panels:Array.from({length:7},(_,i)=>{
       const step=unit*share[i],a=left-gap,b=left-step+gap;left-=step;
       return [...arc(0,cy,inn,inn,a,b,8),...arc(0,cy,out-.055*Math.abs(i-3),out-.055*Math.abs(i-3),b,a,8)]
     }),hang:2.2}
   },
   // A low panorama that leaves the horizon and the sun above it.
   horizon:()=>({panels:[rounded(-X,-Y+.1,X,1.3,1.1,12)],legs:[4.1]}),
   // Loose steel shutters of different lengths.
   slats:()=>({panels:[[-5.18,-1.55,1.45],[-3.98,-1.92,1.86],[-2.44,-2.12,2.14],[2.52,-2.12,2.14],[4.06,-1.92,1.86]].map(([a,y0,y1],i)=>{
     const b=[-4.06,-2.52,2.44,3.98,5.18][i];return line([a,y0+.14],[a+.14,y0],[b-.14,y0],[b,y0+.14],[b,y1-.14],[b-.14,y1],[a+.14,y1],[a,y1-.14])}),hang:2.7,bolts:true}),
   // A scallop shell.
   shell:()=>{
     const n=9,cy=-1.86,rx=4.78,ry=3.62,top=[];
     for(let i=0;i<=n*10;i++){const u=i/(n*10),a=Math.PI*(.02+.96*u),lobe=.945+.055*Math.pow(Math.abs(Math.sin(u*n*Math.PI)),.7);
       top.push([rx*Math.cos(a)*lobe,cy+ry*Math.pow(Math.sin(a),.62)*lobe])}
     return {panels:[line([-2.6,-2.14],[2.6,-2.14],...top)],legs:[4.0],ribs:n}
   },
   // The front of a small television.
   television:()=>({panels:[rounded(-4.45,-2.02,4.45,2.02,.86,10)],legs:[3.7],bezel:.17,knobs:true}),
   // An eclipse seen through a wide lens.
   lens:()=>({panels:[Array.from({length:72},(_,i)=>{const a=i/72*tau-Math.PI/2,c=cos(a),s=sin(a);
     return [X*.985*Math.sign(c)*Math.pow(abs(c),.72),Y*Math.sign(s)*Math.pow(abs(s),.72)]})],legs:[3.9]}),
   // Seven lancets, echoing the mirrored arcade behind.
   lancets:()=>({panels:[[-X,-3.98,.7],[-3.86,-2.48,1.25],[-2.36,2.36,2.15],[2.48,3.86,1.25],[3.98,X,.7]].map(([a,b,top])=>{
     const m=(a+b)/2,w=(b-a)/2,s=top-(w>1?.95:.86),pts=[[a,-Y],[b,-Y]];
     for(let i=0;i<=12;i++)pts.push([b-w*i/12,s+(top-s)*Math.sin(i/12*Math.PI/2)]);
     for(let i=11;i>=0;i--)pts.push([a+w*i/12,s+(top-s)*Math.sin(i/12*Math.PI/2)]);
     return pts}),legs:[4.55]}),
   // A disc between the rings of an armillary sphere, hung from the round truss.
   orbits:()=>({panels:[Array.from({length:60},(_,i)=>{const a=i/60*tau-Math.PI/2;return [2.1*cos(a),2.1*sin(a)]}),
     ...mirror([[...arc(0,0,3.55,2.75,-50,50,24),...arc(0,0,2.36,2.75,50,-50,24)],
       [...arc(0,0,5.18,2.9,-42,42,24),...arc(0,0,3.76,2.9,42,-42,24)]])],hang:4.29}),
   // A palace window with its shutters open, snow lying along the top.
   casement:()=>{
     const base=-Y+.1,wing=line([2.86,base],[5.16,base],[5.16,-.2],...arc(2.86,-.2,2.3,1.72,0,90,16).slice(1));
     return {panels:[line([-2.7,base],[2.7,base],...arc(0,.72,2.7,1.3,0,180,36)),...mirror([wing])],legs:[4.64],bezel:.07,snow:true}
   }
 };
 // The height span of an outline on one vertical line.
 function span(points,x){
   let lo=Infinity,hi=-Infinity;
   for(let i=0;i<points.length;i++){
     const [ax,ay]=points[i],[bx,by]=points[(i+1)%points.length];
     if(x<Math.min(ax,bx)-1e-6||x>Math.max(ax,bx)+1e-6)continue;
     if(abs(bx-ax)<1e-6){lo=Math.min(lo,ay,by);hi=Math.max(hi,ay,by);continue}
     const y=ay+(by-ay)*clamp((x-ax)/(bx-ax));lo=Math.min(lo,y);hi=Math.max(hi,y)
   }
   return [lo,hi]
 }
 // The filled parts of an outline between two columns that hold no corner.
 // A swept blade has two of them above each other around its notch.
 function strips(points,l,r){
   const mid=(l+r)/2,cut=[];
   points.forEach(([ax,ay],i)=>{
     const [bx,by]=points[(i+1)%points.length];
     if((ax<mid)===(bx<mid))return;
     const at=x=>ay+(by-ay)*(x-ax)/(bx-ax);cut.push([at(l),at(r)])
   });
   cut.sort((a,b)=>a[0]+a[1]-b[0]-b[1]);
   return Array.from({length:cut.length>>1},(_,i)=>[cut[i*2],cut[i*2+1]])
 }
 function faceGeometry(points,depth,offset=0){
   // Columns follow every corner of the outline, then fill in for the bow.
   const xs=new Set(points.map(p=>+p[0].toFixed(4))),x0=Math.min(...xs),x1=Math.max(...xs),n=Math.max(4,Math.ceil((x1-x0)/.16));
   for(let i=1;i<n;i++)xs.add(+(x0+(x1-x0)*i/n).toFixed(4));
   const cols=[...xs].sort((a,b)=>a-b),pos=[],uv=[],idx=[];
   for(let i=1;i<cols.length;i++){
     const l=cols[i-1],r=cols[i];if(r-l<2e-4)continue;
     strips(points,l,r).forEach(([lo,hi])=>{
       const a=pos.length/3;
       for(const [x,y] of [[l,lo[0]],[l,hi[0]],[r,lo[1]],[r,hi[1]]]){pos.push(x,y,depth(x)+offset);uv.push(x/W+.5,y/H+.5)}
       idx.push(a,a+2,a+1,a+1,a+2,a+3)
     })
   }
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
   g.setIndex(idx);g.computeVertexNormals();return g
 }
 // A mitred moulding around an outline: front, outer and inner faces.
 function mouldGeometry(points,depth,inner,outer,back,front){
   const dense=[];
   points.forEach((p,i)=>{const q=points[(i+1)%points.length],n=Math.max(1,Math.ceil(abs(q[0]-p[0])/.3));
     for(let j=0;j<n;j++)dense.push([p[0]+(q[0]-p[0])*j/n,p[1]+(q[1]-p[1])*j/n])});
   const pts=dense.filter((p,i)=>{const q=dense[(i+1)%dense.length];return hypot(p[0]-q[0],p[1]-q[1])>1e-4}),N=pts.length;
   const ring=pts.map((p,i)=>{
     const a=pts[(i+N-1)%N],b=pts[(i+1)%N];
     const e=[p[0]-a[0],p[1]-a[1]],f=[b[0]-p[0],b[1]-p[1]],le=hypot(...e),lf=hypot(...f);
     const n1=[e[1]/le,-e[0]/le],n2=[f[1]/lf,-f[0]/lf],d=Math.max(.45,1+n1[0]*n2[0]+n1[1]*n2[1]);
     const m=[(n1[0]+n2[0])/d,(n1[1]+n2[1])/d];
     return {o:[p[0]+m[0]*outer,p[1]+m[1]*outer],i:[p[0]-m[0]*inner,p[1]-m[1]*inner],z:depth(p[0])}
   });
   const pos=[],quad=(a,b,c,d)=>pos.push(...a,...b,...c,...a,...c,...d);
   for(let k=0;k<N;k++){
     const a=ring[k],b=ring[(k+1)%N],at=(q,side,z)=>[...q[side],q.z+z];
     quad(at(a,'o',front),at(b,'o',front),at(b,'i',front),at(a,'i',front));
     quad(at(a,'o',back),at(b,'o',back),at(b,'o',front),at(a,'o',front));
     quad(at(a,'i',front),at(b,'i',front),at(b,'i',back),at(a,'i',back))
   }
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g
 }
 const faceFragment=`varying vec2 u;uniform sampler2D map;uniform float gain,mesh,closed;uniform vec3 seam;
 void main(){
   vec3 c=texture2D(map,u).rgb*gain;
   float lum=max(c.r,max(c.g,c.b));
   float cover=mix(1.,clamp(closed+1.35*lum,0.,1.),mesh);
   gl_FragColor=vec4(c+seam*.011,cover);
 }`;
 const bulbVertex=`varying float k;varying vec3 n;uniform float clock;
 void main(){k=.5+.5*cos((float(gl_InstanceID)*.3333-clock*.9)*6.2831853);n=normalMatrix*normal;
   gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`;
 const bulbFragment=`varying float k;varying vec3 n;uniform vec3 seam;uniform float gain;
 void main(){float rim=pow(max(0.,normalize(n).z),1.6);gl_FragColor=vec4(mix(seam,vec3(1.),.35*rim)*(.34+1.15*k*k)*(.45+.75*rim)*gain,1.);}`;
 // Returns the group, plus the uniforms the wall drives on every frame.
 function build(map){
   const profile=stageProfile(),site=profile.screen||{},kind=shapes[site.shape]?site.shape:'panel';
   const def=shapes[kind](),[body,metal,tone]=finishes[site.finish||profile.sides?.finish]||finishes.tech;
   const group=new T.Group(),seam={value:new T.Color(tone)},gain={value:1},trim={value:1},mesh={value:0},clock={value:0};
   const face=new T.ShaderMaterial({uniforms:{map:{value:map},gain,mesh,seam,closed:{value:site.cover??.46}},transparent:true,side:T.DoubleSide,
     vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:faceFragment});
   const frame=new T.MeshPhongMaterial({color:metal,specular:0xfff0d0,shininess:48,fog:false,side:T.DoubleSide});
   const shell=new T.MeshPhongMaterial({color:body,specular:0x2c3448,shininess:30,fog:false,side:T.DoubleSide});
   const strip=new T.MeshBasicMaterial({color:tone,fog:false,side:T.DoubleSide});
   const add=(g,m,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);group.add(o);return o};
   const bezel=site.bezel??def.bezel??.055;
   for(const points of def.panels){
     const xs=points.map(p=>p[0]),mid=(Math.min(...xs)+Math.max(...xs))/2,half=(Math.max(...xs)-Math.min(...xs))/2;
     // Leaves of a folding screen turn about their own centre line.
     const turn=def.fold?(Math.round((mid+X)/2.08)%2?1:-1)*def.fold/half:0;
     const depth=def.fold?x=>bow(mid)+turn*(x-mid):bow;
     add(faceGeometry(points,depth),face);
     add(mouldGeometry(points,depth,.012,bezel,-.07,.035),frame);
     add(mouldGeometry(points,depth,.026,-.012,.0,.012),strip);
     if(def.moulding)add(mouldGeometry(points,depth,-.13,.185,-.05,.02),frame);
     if(def.bolts)for(const x of [xs[0]+.1,Math.max(...xs)-.1])for(const s of [0,1]){
       const [lo,hi]=span(points,x),b=add(new T.CylinderGeometry(.038,.038,.05,6).rotateX(Math.PI/2),frame,x,s?hi-.14:lo+.14,depth(x)+.03);b.rotation.z=.4*x
     }
   }
   if(def.ribs){
     // Flutes of the shell, converging on the hinge below the feed.
     // They step aside for a camera feed, or they would cross the singer's face.
     const [points]=def.panels,flute=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{seam,mesh,trim},
       vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
       fragmentShader:'uniform vec3 seam;uniform float mesh,trim;void main(){gl_FragColor=vec4(seam*trim,smoothstep(0.,.55,mesh));}'});
     for(let i=1;i<def.ribs;i++){
       const a=Math.PI*(.02+.96*i/def.ribs),x=4.78*cos(a)*.945,y=-1.86+3.62*Math.pow(sin(a),.62)*.945,p=[];
       for(let j=0;j<=5;j++){const k=.82+.18*j/5,qx=x*k,qy=-1.86+(y+1.86)*k;p.push(V(qx,qy,bow(qx)+.012))}
       add(new T.TubeGeometry(new T.CatmullRomCurve3(p),8,.011,5,false),flute).renderOrder=1
     }
   }
   if(def.snow){
     // It settles on the level part of each frame and thins out where it is steep.
     const white=new T.MeshPhongMaterial({color:0xdfe8f8,emissive:0x46587c,specular:0x8090b0,shininess:12,fog:false,side:T.DoubleSide});
     for(const [k,points] of def.panels.entries()){
       const xs=points.map(p=>p[0]),l=Math.min(...xs)-.03,r=Math.max(...xs)+.03,n=Math.ceil((r-l)/.05),m=8,pos=[],idx=[];
       const top=x=>span(points,clamp(x,l+.031,r-.031))[1];
       for(let i=0;i<=n;i++){
         const x=l+(r-l)*i/n,slope=abs(top(x+.05)-top(x-.05))/.1,end=Math.sqrt(clamp(Math.min(x-l,r-x)/.12));
         const h=(.128+.030*sin(x*3.1+k*2)+.014*sin(x*8.3+k))*clamp(1.45-.8*slope)*end+.002;
         for(let j=0;j<=m;j++){const a=Math.PI*j/m;pos.push(x,top(x)+bezel*Math.sqrt(1+Math.min(4,slope*slope))-.012+h*sin(a),bow(x)-.010+(.075+.30*h)*cos(a))}
         if(i)for(let j=0;j<m;j++){const p=(i-1)*(m+1)+j,q=p+m+1;idx.push(p,p+1,q,q,p+1,q+1)}
       }
       const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();add(g,white)
     }
   }
   if(def.knobs)for(const s of [-1,1]){
     // Rabbit-ear aerial with a ball on each tip.
     const from=V(.16*s,2.17,bow(0)-.02),to=V(1.12*s,2.98,bow(0)-.12),dir=to.clone().sub(from);
     const rod=add(new T.CylinderGeometry(.014,.022,dir.length(),8),frame);
     rod.position.copy(from).addScaledVector(dir,.5);rod.quaternion.setFromUnitVectors(Yaxis,dir.clone().normalize());
     add(new T.SphereGeometry(.06,14,10),strip,to.x,to.y,to.z)
   }
   if(def.bulbs){
     const at=[],[points]=def.panels;let carry=0;
     points.forEach((p,i)=>{const q=points[(i+1)%points.length],L=hypot(q[0]-p[0],q[1]-p[1]);
       for(let d=carry;d<L;d+=.235)at.push([p[0]+(q[0]-p[0])*d/L,p[1]+(q[1]-p[1])*d/L]);carry=(.235-(L-carry)%.235)%.235});
     const material=new T.ShaderMaterial({uniforms:{seam,gain:trim,clock},vertexShader:bulbVertex,fragmentShader:bulbFragment});
     const bulbs=new T.InstancedMesh(new T.SphereGeometry(.041,10,8),material,at.length),m=new T.Matrix4();
     at.forEach(([x,y],i)=>bulbs.setMatrixAt(i,m.makeTranslation(x*1.004,y*1.012,bow(x)+.055)));group.add(bulbs)
   }
   const lowest=x=>def.panels.reduce((y,p)=>{const [lo]=span(p,x);return Math.min(y,lo)},Infinity);
   const highest=x=>def.panels.reduce((y,p)=>{const [,hi]=span(p,x);return Math.max(y,hi)},-Infinity);
   if(def.hang){
     const s=profile.wallPos.s||1,top=((site.top??profile.sides?.top??9.6)-profile.wallPos.y)/s;
     for(const side of [-1,1]){const x=side*def.hang,y=highest(x)+bezel;add(new T.CylinderGeometry(.011,.011,top-y,8),frame,x,(top+y)/2,bow(x)-.02)}
   }else for(const x0 of def.legs||[])for(const side of [-1,1]){
     // The feet stay on the line that was measured for the old cabinet.
     const x=side*x0,y=lowest(x),foot=-Y-.86;
     if(Number.isFinite(y))add(new T.BoxGeometry(.08,y-foot,.10),shell,x,(y+foot)/2,bow(x)-.03)
   }
   return {group,face,gain,trim,mesh,clock,kind,strip,frame,shell,base:{strip:strip.color.clone(),frame:frame.color.clone(),shell:shell.color.clone()}}
 }
 return {build,shapes:Object.keys(shapes),outline:name=>shapes[name](),strips,size:[W,H]}
})();
window.CentreScreens=CentreScreens;
