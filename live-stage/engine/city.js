'use strict';
function cityScene(kit){
 const {w,F,r,metal,brass,copper,stone,iron,plain,gold,white,neon,ruby,instance,mesh,q,dot,line,ring,card,lamp,pendant,pillar,arch,dial,garland,chandelier,groove,plane,rod,swatch,bead,cache,box,cylinder,polyline,strip,surface,masonry,stair,girder,beam,lights,mapCanvas,tiled,rockBank,coal,ivory,walnut,silver,amber,teal,magenta,silk,paint,glow,sides}=kit;
 const scene=w.scene;
 const concrete=paint('#5c6373'),midnight=paint('#1e2c49'),ocean=paint('#294854'),vermilion=paint('#ac3436'),bone=paint('#ffeecd');
 const road=scene==='drive', skyline=scene==='metro';
 const redLight=glow('#ff5847'),softBlue=glow('#9df0ff'),shine=glow('#fff6bb');
 if(scene==='pier'){
   const rocks=[paint('#726880'),concrete,paint('#48526b'),paint('#ac8490')];
   for(let s of sides){
     for(let i=0;i<9;i++){
       let x=s*3.12,z=3.36-i*2.74;
       cylinder(x,.271,z,.082,.104,.645,walnut,13);
       for(let h of [.33,.39,.48,.56])cylinder(x,h,z,.096,.096,.026,h>.53?brass:stone,14);
       if(i>0)strip(u=>V(x,.49-.199*sin(u*PI),z+u*2.74),13,.017,stone);
       if(i%3===1){
         line(V(x,0,z),V(x,.87,z),.03,iron);
         cylinder(x,.822,z,.075,.083,.211,amber,12);
         cylinder(x,.96,z,.03,.122,.106,iron,12);
         lamp(V(x,.82,z),1.27,.65)
       }
     }
     for(let i=0;i<4;i++){
       let x=s*3.05,z=1.77-i*5.48;
       cylinder(x,1.91,z,.041,.057,3.82,walnut,12);
       if(i<3)garland(V(x,3.77,z),V(x,3.77,z-5.48),.71,13)
     }
   }
   // Fresnel gallery, balcony, lantern room and masonry on a rocky headland.
   const x=6.21,z=-13.29;
   rockBank(x,.052,z,2.47,rocks);rockBank(x+3.3,.024,z-1.3,2.57,rocks);
   const tower=(y,a,b,h,m,n=44)=>cylinder(x,y,z,a,b,h,m,n);
   tower(.355,1.07,1.28,.71,concrete,16);
   tower(.743,.974,1.11,.113,bone);
   for(let i=0;i<5;i++){
     tower(1.231+.862*i,.842-(1+i)*.071,.842-i*.071,.866,i%2?vermilion:bone);
     for(let j=0;j<7;j++){
       const a=tau*j/7+.059*i;
       if(i%2===0&&j%2)continue;
       const pt=V(x+sin(a)*(.815-i*.071),1.231+i*.862,z+cos(a)*(.815-i*.071));
       box(pt.x,pt.y,pt.z,.178,.35,.049,iron,a);
       box(pt.x+.028*sin(a),pt.y,pt.z+.028*cos(a),.105,.258,.016,i===2||j%2===1?amber:midnight,a)
     }
   }
   for(let [y,a,b,h,m] of [[5.19,.811,.49,.185,ivory],[5.305,.837,.837,.067,iron],[5.378,.82,.84,.066,vermilion],[5.53,.458,.49,.28,iron],[5.71,.49,.454,.09,brass],[6.48,.601,.51,.14,iron],[6.625,.351,.65,.243,vermilion],[6.818,.09,.352,.174,copper],[7,.026,.065,.33,brass]])tower(y,a,b,h,m);
   for(let i=0;i<24;i++){
      let a=tau*i/24;
      line(V(x+sin(a)*.774,5.4,z+cos(a)*.774),V(x+sin(a)*.774,5.9,z+cos(a)*.774),.014,iron);
      if(i%3===0)line(V(x+sin(a)*.446,5.7,z+cos(a)*.446),V(x+sin(a)*.446,6.46,z+cos(a)*.446),.028,iron)
   }
   for(let h of [5.65,5.89])ring(V(x,h,z),.775,.021,brass,PI/2);
   const light=V(x,6.079,z);
   for(let j=0;j<11;j++)tower(5.813+j*.052,.236,.256,.045,j%2?shine:white);
   card(6,light,5,5,q(),.95,true,[1,.68,.32],5);
   const end=V(-9,4,-8);
   animated.push(t=>{end.set(x-19*cos(.35*t),4.65,z+19*sin(.35*t))});
   beam(light,end,0xffe19e,2.21,.43,0,0,false);
   for(let j=0;j<8;j++){
     const ax=-6.14-2.64*(j%3),az=-7.95-4.72*j,h=1.64+r()*2.05;
     surface(12,4,(u,v)=>V(ax+(u-.5)*(1.58+v*.61),.34*v-.02,az+sin(PI*u)*(.14+.33*v)),j%2?vermilion:midnight);
     line(V(ax,.06,az),V(ax,h,az),.026,walnut);
     for(let s of sides)surface(12,7,(u,v)=>V(ax+s*(.036+u*(1-v)*.88),.47+v*(h-.59)+u*.12,az+sin(u*PI)*.23*(1-v)+.14),s>0?bone:ivory);
     lamp(V(ax,.51,az),.59,.6)
   }
   return
 }
 // A continuous embankment supports the skyline. Light patterns live on each facade.
 const palettes=[['#141d35','#6889bc','#ffe4a8'],['#201e38','#89bdf6','#f9a895'],['#122039','#56e7ff','#819cdc'],['#292941','#556292','#ffde98']];
 const office=palettes.map(([wall,lightA,lightB],i)=>{
    const map=mapCanvas(256,512,(ctx,W,H)=>{
      ctx.fillStyle=wall;ctx.fillRect(0,0,W,H);
      const step=i===0?19:24;
      for(let j=0;j<H;j+=step){
        let colour=r()>.83?lightB:lightA;
        ctx.fillStyle='#01041848';ctx.fillRect(0,j,W,2);
        for(let u=0;u<W;u+=21){
          ctx.fillStyle=r()>.94?lightB:colour;ctx.globalAlpha=r()>.55?.52+.48*r():r()*.152;
          ctx.fillRect(u+3,j+3,i===1?17:13,step*.6)
        }
        ctx.globalAlpha=1
      }
      const haze=ctx.createLinearGradient(0,0,0,H);
      haze.addColorStop(0,'#37215125');haze.addColorStop(1,'#09132774');ctx.fillStyle=haze;ctx.fillRect(0,0,W,H)
    });
    return new T.MeshBasicMaterial({map,color:new T.Color(1.51,1.51,1.56)})
 });
 for(let row=0;row<3;row++){
   let z=-25-10*row;
   for(let side of sides){
     const span=road?80.5:85;
     box(side*(85.5-span/2),.25,z,span,.54,8,midnight);
     if(row===0)box(side*(85.5-span/2),.49,z+3.99,span,.049,.077,softBlue)
   }
   for(let x=-66;x<67;){
      const b=1.36+3.95*r(),d=b*.8,h=(1.28+r()*r()*(row===0?5:15)+row*1.27)*(skyline?1:.7);
      if(road&&Math.abs(x+b*.5)<4.7+b*.5){x+=b+.18;continue}
      const m=office[Math.floor(4*r())],neonCol=[teal,magenta,softBlue,amber][Math.floor(r()*4)],u=x+b*.5;
      box(u,.46+h*.5,z,b,h,d,m);
      box(u,.47+h,z,b*1.027,.11,d*1.03,midnight);
      const top=.53+h,n=r();
      if(n>.59){
        box(u,top+.31,z,b*.66,.642,d*.69,midnight);
        box(u,top+.641,z,b*.674,.047,d*.70,silver);
        if(n>.74)box(u,top+.573,z+d*.349,b*.58,.028,.025,neonCol);
        if(n>.85)box(u,top+.81,z,b*.38,.36,d*.39,midnight)
      }
      if(n>.85){
        line(V(u,top+.964,z),V(u,top+2.68,z),.044,silver);
        dot(V(u,top+2.68,z),.082,redLight)
      }
      if(n<.24)box(u,top-.2,z+d*.5,b,.043,.08,neonCol);
      if(skyline&&n>.81)for(let s of sides)box(u+s*b*.489,top-.45*h,z+d*.501,.046,h*.9,.048,neonCol);
      x+=b+.18
   }
 }
 for(let side of sides){
   const span=road?80.5:85.5;
   box(side*(85.5-span/2),.185,-20.97,span,.39,.29,concrete);
   lights(side*5.1,.45,-20.79,side*37,41,amber);
   if(road){
     box(side*4.34,.17,-35,.53,.34,26,concrete);
     for(let i=0;i<9;i++){
       const z=-23-i*3;
       line(V(side*4.19,0,z),V(side*4.19,3.4,z),.046,silver);
       lamp(V(side*4.19,3.4,z),1.66,.57);dot(V(side*4.19,3.4,z),.119,amber)
     }
   }
 }
 if(skyline){
   // Broad rooftop apron with a lit curved back edge and shallow fan of risers.
   for(let j=0;j<3;j++){
     let radius=5.65+j*.64;
     const arc=u=>V(radius*sin((u-.5)*2.7),.074+j*.147,-2.42-radius*cos((u-.5)*2.7));
     for(let i=0;i<56;i++){
       const a=arc((i+.5)/56);
       box(a.x,a.y*.5,a.z,.38,a.y+.08,.69,midnight,2.7*(.5-(i+.5)/56));
     }
     strip(u=>arc(u).add(V(0,-.013,0)),64,.021,j===1?magenta:teal);
     strip(u=>{let v=arc(u);v.x*=.94;v.z=(v.z+2.42)*.94-2.42;return v},64,.019,j===1?magenta:teal)
   }
   for(let s of sides){
     for(let j=0;j<5;j++){
       const ax=s*(3.68+1.17*j),z=-9.12+1.09*j;
       cylinder(ax,.657,z,.071,.12,1.31,coal,16);
       beam(V(ax,1.43,z),V(ax+s*3.17,10,-10),j%2?0x4edbff:0xff519a,1.5,.305,2.51,s*1.5+j);
     }
   }
   for(let i=0;i<39;i++)box(-19+i,.61,-11.7,.045,1.22,.045,silver);
   for(let h of [.18,1.19])box(0,h,-11.7,38,.05,.052,silver);
   box(0,1.23,-11.7,38,.019,.035,teal)
 }else if(road){
   for(let s of sides){
     const x=4.19*s;
     box(x,.166,-8,.56,.336,29,concrete);
     for(let i=0;i<=29;i++){
        const z=6-i;
        box(x,.524,z,.084,.736,.09,silver);
        if(i%2===0)box(x-s*.093,.744,z,.088,.064,.12,amber)
     }
     for(let h of [.48,.712,.869])box(x,h,-8,.163,.077,29,silver);
     const arc=u=>V(x,7.33*sin(u*PI)+.22,-2.08-18.06*u);
     for(let j of sides)strip(u=>arc(u).add(V(.197*j,0,0)),52,.128,ivory);
     for(let j=1;j<28;j++){
        let b=arc(j/28);
        line(V(x,.31,b.z),b,.026,silver);
        line(b.clone().add(V(-.21)),b.clone().add(V(.21)),.048,silver);
        dot(b,.061,shine);
        if(j>5&&j<23&&j%3===0)line(b,V(0,b.y,b.z),.083,ivory)
     }
     for(let j=0;j<5;j++){
       let z=3.71-j*5.52;
       strip(u=>V(x-s*.612*u*u*u,4.54*(1-Math.pow(1-u,1.69)),z),15,.043,silver);
       box(x-s*.691,4.55,z,.551,.073,.25,midnight);
       box(x-s*.691,4.494,z,.42,.043,.179,shine);
       lamp(V(x-s*.69,4.46,z),1.76,.74)
     }
   }
 }else{
   // Station canopy, a brass clock and a train standing on the far track.
   for(let s of sides){
     for(let j=0;j<7;j++){
       const z=3.3-j*4.06,x=s*3.54;
       cylinder(x,2.2,z,.084,.116,4.4,iron,16);
       cylinder(x,.43,z,.161,.217,.86,midnight,12);
       line(V(x,3.27,z),V(x-s*1.37,4.43,z),.071,silver);
       line(V(x,4.39,z),V(0,5.21,z),.085,silver);
       box(x,4.41,z,.31,.22,.34,concrete)
     }
     surface(6,2,(u,v)=>V(s*u*4.44,5.28-u*1.012,5-v*26),midnight);
     for(let j=0;j<13;j++)box(s*2.38,4.536,3.4-j*2,.145,.043,1.73,shine);
     box(s*4.12,.014,-8,.271,.035,27,ivory);
     for(let u of sides)box(s*4.12+.061*u,.037,-8,.043,.022,27,amber)
   }
   const cream=paint('#e8d5aa'),windowMat=glow('#eeb888');
   for(let j=0;j<3;j++){
     const z=2.1-j*8.24;
     box(-6,1.43,z,2.48,2.86,8.12,cream);
     box(-6,2.86,z,2.25,.23,8.12,silver);
     box(-4.74,.67,z,.09,1.21,8.12,ocean);
     box(-4.69,1.29,z,.04,.071,8.12,brass);
     for(let i=0;i<8;i++){
       const t=z-3.49+i,door=i===1||i===6;
       box(-4.71,door?1.22:1.965,t,.11,door?2.44:1.03,.874,door?silver:iron);
       box(-4.647,1.93,t,.031,.849,door?.597:.789,windowMat);
       if(door)box(-4.614,1.233,t,.04,2.44,.041,iron);
       box(-4.618,2.204,t,.033,.027,.819,iron)
     }
   }
   for(let i=0;i<4;i++){
      const z=-4-i*4.1;
      box(3.17,.51,z,.91,.101,2.98,walnut);
      for(let k=0;k<4;k++)box(3.62,.676+.12*k,z,.08,.09,2.97,walnut);
      for(let s of sides)box(3.2,.26,z+s*1.12,.79,.51,.1,iron)
   }
   const p=V(1.86,3.27,-6.33);
   line(p,V(p.x,4.877,p.z),.041,silver);
   dial(p,.564);ring(p,.59,.055,brass);
   box(-1.55,3.51,-6.39,2.66,.823,.19,coal);
   const board=mapCanvas(768,204,c=>{
     c.fillStyle='#111a29';c.fillRect(0,0,768,204);c.font='bold 45px monospace';c.fillStyle='#ffc568';c.fillText('19:06    EXPRESS    02',42,81);c.fillStyle='#bceeff';c.fillText('19:23    LOCAL      01',42,156)
   });
   box(-1.55,3.51,-6.278,2.59,.767,.023,new T.MeshBasicMaterial({map:board}))
 }
}
