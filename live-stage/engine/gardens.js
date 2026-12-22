'use strict';
function gardenScene(kit){
 const {w,F,r,metal,brass,copper,stone,iron,plain,gold,white,neon,ruby,instance,mesh,q,dot,line,ring,card,lamp,pendant,pillar,arch,dial,garland,chandelier,groove,plane,rod,swatch,bead,cache,box,cylinder,polyline,strip,surface,masonry,stair,girder,beam,lights,mapCanvas,tiled,rockBank,coal,ivory,walnut,silver,amber,teal,magenta,silk,paint,glow,sides}=kit;
 const scene=w.scene;

 const pink=scene==='sakura',fete=scene==='festival';
 const bark=paint('#402530'),paleBark=paint('#69404a'),slate=paint('#4d5265'),paving=paint('#877467'),dark=paint('#253134');
 const leafColours=['#2c6560','#488562','#3c7456','#517c4c','#75a06b'].map(paint);
 const greens=['#244a43','#37624a','#5c824d','#718c53','#526f35'].map(paint);
 const moss=[dark,slate,paint('#365346'),paint('#66644a')];
 const eco=track.options.detail==='light';
 function botanical(fn){
   const vertices=[],colours=[];
   const tri=(p,a,b,c1,c2,c3)=>{vertices.push(...p,...a,...b);colours.push(...c1,...c2,...c3)};
   fn(tri);
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(colours,3));g.computeVertexNormals();
   return g
 }
 const blossom=botanical(tri=>{
    for(let i=0;i<5;i++){
      const a=tau*i/5,point=(x,y,z)=>[cos(a)*x-sin(a)*y,sin(a)*x+cos(a)*y,z];
      const centre=[1.24,.7,.3],tip=[1.24,1.19,1.24],mid=[.83,.66,.76],bud=[.83,.39,.5];
      const o=[0,0,.1],b=point(.35,.64,.19),c=point(.19,.957,.33),d=point(0,.866,.287),e=point(-.19,.957,.33),f=point(-.35,.64,.19),g=point(0,.52,.05);
      tri(o,b,g,bud,mid,mid);tri(b,c,g,mid,tip,mid);tri(c,d,g,tip,tip,mid);tri(d,e,g,tip,tip,mid);tri(g,e,f,mid,tip,mid);tri(f,o,g,mid,bud,mid);tri([0,0,.21],point(.091,.19,.18),point(-.091,.19,.18),centre,centre,centre)
    }
 });
 const leaf=botanical(tri=>{
    let base=[.31,.58,.38],tip=[.89,1,.78],light=[.93,1,.84];
    const a=[0,0,0],b=[-.109,.41,.125],c=[0,.49,.18],d=[.106,.54,.17],e=[.069,1,-.032];
    tri(a,b,c,base,tip,light);tri(a,c,d,base,light,tip);tri(b,e,c,tip,light,light);tri(c,e,d,light,light,tip)
 });
 const blades=botanical(tri=>{
   for(let i=0;i<8;i++){
     const a=2.4*i,h=.51+r()*.49,d=.18+r()*.32,x=cos(a)*d,z=sin(a)*d;
     const f=(v,k)=>[x*(.33+v*v)+sin(a)*k,h*v,z*(.33+v*v)-cos(a)*k];
     let low=[.18,.29,.17],top=[1.12,1.06,.81],m=[.66,.82,.64];
     tri(f(0,.039),f(0,-.039),f(.58,.026),low,low,m);tri(f(0,-.039),f(.58,-.026),f(.58,.026),low,m,m);tri(f(.58,-.026),f(1,0),f(.58,.026),m,top,m)
   }
 });
 const pigment=hex=>new T.MeshBasicMaterial({side:T.DoubleSide,color:hex,vertexColors:true});
 const petals=['#ffbfcf','#ffdfdc','#da719a','#ff92ba','#e079a6'].map(pigment);
 const little=['#f5dcaf','#fff0fc','#e3d2ff','#ffd79a'].map(pigment);
 const leaves=['#38705a','#699659','#295347','#64a06a','#47916b'].map(pigment);
 const grass=['#225446','#50764f','#69854e','#377059','#587b45'].map(pigment);
 const heads=['#b75181','#db708f','#f0a1b2','#9a4b76'].map(paint);
 function reed(p,mat,size,rot){
   instance(leaf,mat,p,V(size,size,size),rot)
 }
 function stalk(from,to,R,mat){
   const d=to.clone().sub(from);
   const geo=cache.get('shoot')||new T.CylinderGeometry(.62,1,1,7);
   cache.set('shoot',geo);
   instance(geo,mat,from.clone().lerp(to,.5),V(R,d.length()+R*.23,R),new T.Quaternion().setFromUnitVectors(Yaxis,d.normalize()))
 }
 function stoneLamp(x,z){
   const p=V(x,.894,z);
   for(let [y,width] of [[.12,.474],[.235,.398],[.63,.389],[1.13,.451]])box(x,y,z,width,.103,width,slate);
   cylinder(x,.42,z,.098,.154,.46,paving,8);
   box(x,.896,z,.265,.42,.268,amber);
   for(let a of sides)for(let b of sides)line(V(x+a*.14,.68,z+b*.14),V(x+a*.14,1.12,z+b*.14),.024,dark);
   cylinder(x,1.275,z,.054,.444,.257,slate,4,q(0,PI/4));dot(V(x,1.446,z),.081,paving,1.28);
   card(6,p.clone().add(V(0,0,.19)),1.74,1.74,q(),.55,true,[1,.58,.23],4)
 }
 for(let s of sides){
   for(let i=0;i<(eco?180:371);i++){
      const z=2.29-r()*17.2,x=s*(3.24+2.53*r()+.29*sin(z*1.41));
      const size=.102+r()*.314;
      instance(blades,grass[i%5],V(x,-.025,z),V(size*1.23,size,size*1.23),q(0,tau*r()));
      if(i%3!==0)continue;
      const tip=V(x+(r()-.5)*.22,size*.84+r()*.27,z);
      stalk(V(x,0,z),tip,.005,greens[2]);
      for(let j=0;j<3;j++){
        let p=tip.clone().add(V(.034*sin(j*2.18),.027*j,.023*cos(j*2.18)));
        const fl=.022+r()*.028;
        instance(blossom,little[(i+j)%4],p,V(fl,fl,fl),q(-r()*.81,r()-.55,r()*PI))
      }
   }
   for(let j=0;j<5;j++){
     const z=.71-j*3.24;rockBank(s*4.39,.027,z,.69+r()*.24,moss);
     if(!fete)stoneLamp(s*3.26,z)
   }
 }
 const vermilion=paint('#a52826'),red=paint('#732220');
 if(pink){
   // Clumps sit behind the flowers, each on a separate growing tip.
   const cloud=new T.IcosahedronGeometry(1,1);
   function bough(start,end,sz){
      let knee=start.clone().lerp(end,.49).add(V(r()*.26-.13,-r()*.35,r()*.32-.16));
      stalk(start,knee,sz,bark);stalk(knee,end,sz*.68,paleBark)
   }
   function flowerSpray(base,sz){
      for(let i=0;i<5;i++){
        const a=i*2.4,h=.29+r()*.41,pt=base.clone().addScaledVector(V(cos(a)*h,r()*.53-.21,sin(a)*h),sz);
        stalk(base,pt,.024*sz,paleBark);
        const width=(.39+r()*.29)*sz;
        instance(cloud,heads[Math.floor(4*r())],pt,V(width,width*.47,width*.83),q(.28*r(),a,(r()-.5)*.65));
        for(let j=0;j<(eco?12:26);j++){
          const angle=r()*tau,k=r()*2-1,d=Math.sqrt(1-k*k),p=pt.clone().addScaledVector(V(d*cos(angle),k*.54,d*sin(angle)*.92),width*1.035);
          let fl=(.037+r()*.07)*sz;
          instance(blossom,petals[Math.floor(5*r())],p,V(fl,fl,fl),q(-.98+1.7*r(),r()*2-1,angle))
        }
      }
   }
   function cherry(x,z,sz){
     let joint=V(x+.39*sin(z),1.81*sz,z-.17),root=V(x,-.04,z);
     bough(root,joint,.24*sz);
     for(let i=0;i<7;i++){
       let a=i*2.399,rad=(1.3+r()*1.33)*sz;
       const p=joint.clone().add(V(cos(a)*rad*.56,(.6+r()*.86)*sz,sin(a)*rad*.57));
       bough(joint,p,.126*sz);
       for(let j of sides){
         const end=p.clone().add(V(cos(a+.5*j)*rad*.54,(.48+r()*.88)*sz,sin(a+.5*j)*rad*.55));
         bough(p,end,.061*sz);flowerSpray(end,sz)
       }
     }
   }
   for(let s of sides){
     for(let [x,z,k] of [[5.7,-.56,1.35],[4.91,-5.5,1.07],[7.2,-8.41,1.31],[3.52,-13.61,1.09],[8.42,-16,1.39]])cherry(s*x,z+r(),k*(.89+.15*r()));
     for(let i=0;i<165;i++){
        const sz=.016+r()*.041;
        instance(blossom,petals[i%5],V(s*(.66+r()*2.51),.006+r()*.012,2-r()*11),V(sz,sz,sz),q(-PI/2,r()*tau))
     }
     const walk=u=>V((u-.5)*14.6,.075+.95*sin(PI*u),-8.91+s*.77);
     for(let i=0;i<=24;i++){
        let p=walk(i/24);
        line(p,p.clone().add(V(0,.81)),.044,red);
        dot(p.clone().add(V(0,.852)),.062,brass,1.16);
        if(i<24)box(p.x+.3,p.y-.109,p.z-s*.77,.635,.21,1.6,walnut,q(0,0,.21*cos(i/24*PI)))
     }
     for(let h of [.04,.49,.78])strip(u=>walk(u).add(V(0,h)),42,h===.49?.023:.063,vermilion)
   }
 }else if(fete){
   const roof=paint('#223046'),ridge=paint('#384054'),cloth=paint('#bc4a31');
   function pavilion(x,y,z,width,h){
      for(let s of sides)for(let k of sides){
         const ax=x+s*(width*.5-.69),az=z+k*1.26;
         cylinder(ax,y+h*.5,az,.098,.121,h,vermilion,14);
         for(let d of [.18,h-.36,h-.19])cylinder(ax,y+d,az,.15,.15,.09,brass,12)
      }
      box(x,y+h-.14,z,width-.53,.25,3.12,red);
      for(let s of sides){
        const roofPoint=(u,v)=>V(x+(u-.5)*(width+v*.96),y+h+1.37*(1-v)*(1-v)+Math.pow(2*u-1,6)*.39,z+s*(v*2.03));
        surface(24,9,roofPoint,roof);
        for(let i=0;i<=30;i++)strip(v=>roofPoint(i/30,v),7,.037,ridge);
        strip(u=>roofPoint(u,1),23,.066,brass);
        for(let j=-3;j<=3;j++)pendant(V(x+width*j*.122,y+h-.16,z+1.49*s),.51,.69)
      }
      strip(u=>V(x+(u-.5)*width,y+h+1.37+Math.pow(2*u-1,6)*.39,z),18,.123,ridge)
   }
   stair(0,-6.2,7.24,5,.15,.32,red,brass);
   box(0,.366,-9.65,8,.76,4.1,vermilion);pavilion(0,.74,-9.75,8.42,3.49);
   for(let s of sides){
     for(let j=0;j<3;j++){
       const x=s*(4+j*.91),z=-1-j*3.55;
       cylinder(x,2.72,z,.082,.115,5.5,red,16);
       if(j!==0){
         box(s*7.43,.47,z,3.32,.94,2.48,walnut);
         box(s*7.43,2.3,z+1.23,3.48,.47,.16,cloth);
         for(let k=-1;k<=1;k++)pendant(V(s*7.43+k,2.47,z+1.31),.66,.87)
       }
     }
   }
   for(let j=0;j<4;j++){
     const cable=u=>V((u-.5)*(8+j*1.82),5.49-.97*sin(u*PI),-1-j*3.55);
     strip(cable,32,.016,iron);
     for(let k=0;k<12;k++)pendant(cable((k+.5)/12),.41,.81)
   }
 }else{
   const canes=['#345334','#567343','#496846','#274935','#4c7560'].map(paint),node=paint('#799061');
   function bamboo(x,z,distant){
     const h=6+r()*5.7,dx=(r()-.5)*1.91,dz=r()-.5,R=.054+r()*.078;
     const point=u=>V(x+dx*u*(.66+.34*u),h*u,z+dz*u);
     const n=Math.ceil(h/.52);
     for(let i=0;i<n;i++){
       let p=point(i/n),next=point((i+1)/n),rad=R*(1-.38*i/n);
       line(p,next,rad,canes[Math.floor(R*651)%5]);
       if(distant)continue;
       cylinder(p.x,p.y,p.z,rad*1.13,rad*1.07,.033,node,9);
       if(i<3||r()>.35)continue;
       let a=r()*tau;
       const direction=V(cos(a),.48+r()*.64,sin(a)),len=.62+r()*.81;
       for(let j=0;j<3;j++){
          let start=p.clone().addScaledVector(direction,len*.19*j);
          let to=start.clone().addScaledVector(direction.clone().applyAxisAngle(Yaxis,.52*(j-1)),len*.59);
          stalk(j?start:p,j?to:p.clone().addScaledVector(direction,len*.5),.015,canes[0]);
          for(let k=0;k<9;k++){
             let pt=start.clone().lerp(to,.17+.097*k);
             reed(pt,leaves[(k+j)%5],.19+r()*.49,q(.53*r(),PI/2-a+(j-1)*.38+r()*.6,(k%2?-1:1)*(.72+r()*1.31)))
          }
       }
     }
   }
   for(let s of sides){
     for(let i=0;i<(eco?37:64);i++)bamboo(s*(3.95+6.28*r()),2.34-19*r(),false);
     for(let i=0;i<61;i++)bamboo(s*(.61+17*r()),-16-r()*8,true);
     for(let j=0;j<3;j++)beam(V(-5+j*3,8,-11),V(-2+j*3,.21,-3),0xc1ffd9,1.14,.074,0,j,false)
   }
 }
}
