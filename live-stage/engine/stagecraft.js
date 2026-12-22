'use strict';
function theatreScene(kit){
 const {w,F,r,metal,brass,copper,stone,iron,plain,gold,white,neon,ruby,instance,mesh,q,dot,line,ring,card,lamp,pendant,pillar,arch,dial,garland,chandelier,groove,plane,rod,swatch,bead,cache,box,cylinder,polyline,strip,surface,masonry,stair,girder,beam,lights,mapCanvas,tiled,rockBank,coal,ivory,walnut,silver,amber,teal,magenta,silk,paint,glow,sides}=kit;
 const scene=w.scene;

 function curtain(x,z,bottom,span,h,colour,n,draw=0){
   const velvet=silk(colour,0x281514);
   const edge=(u,v)=>{
     const curve=sin(v*PI*.82);
     return V(x+(u-.5)*span+draw*curve*(.7+.3*sin(PI*u)),bottom+h*(1-v)+.07*cos(u*n*tau)*v,
       z+(.16*cos(u*n*tau)+.05*cos(u*n*2*tau+.3))*(.84+.25*v)+.3*curve)
   };
   surface(n*14,24,edge,velvet);
   for(let f of [.982,.953])strip(u=>edge(u,f).add(V(0,0,.028)),n*14,.013,brass)
 }
 const range=w.tones[2];
 if(scene==='arena'){
   const blue=glow('#6bafff'),plum=glow('#9e72ff'),accent=r()>.41?magenta:teal;
   const ch=accent===teal?0x3edcff:0xff436b;
   const backdrop=paint('#10112a');
   box(0,5,-14,51,16,.58,backdrop);
   for(const s of sides){
     box(s*16.2,4.5,-4,16,15,.6,backdrop,-s*.82);
     for(let j=0;j<8;j++){
       const y=.53+j*.375;
       box(13*s,y,-7+j*.18,9,.265,.83,coal,-s*.44);
       for(let n=0;n<46;n++)dot(V((9.4+r()*8.9)*s,y+.24+r()*.31,-6.6+r()*2),.029+r()*.026,[plum,blue,accent,white][n%4],1+r()*1.6)
     }
   }
   const height=4.64+.81*range;
   const screen=new T.ShaderMaterial({uniforms:{clock:{value:0},power:{value:0},warm:{value:new T.Color(ch)}},
    vertexShader:'varying vec3 coord;void main(){vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);coord=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader:'varying vec3 coord;uniform float clock,power;uniform vec3 warm;void main(){vec2 p=coord.xy;float d=length(p*vec2(.28,.46));float z=p.y-.47*abs(p.x)+.6*sin(p.x*.73+clock*.28);float wave=.5+.5*sin(z*2.1-clock*.49);float band=exp(-abs(z-2.-sin(clock*.29))*1.64);float ice=.3+.7*pow(wave,4.);float rim=smoothstep(.1,4.5,abs(p.x));vec3 c=mix(vec3(.038,.048,.24),warm*.51,.5+.5*sin(d+clock*.37));c*=.25+ice*(.85+power*.25);c+=mix(vec3(.33,.73,1.),warm,smoothstep(0.,3.,p.y))*band*(.5+.52*power);float grid=smoothstep(.29,.48,max(abs(fract(p.x*41.)-.5),abs(fract(p.y*41.)-.5)));gl_FragColor=vec4(c*(.37+.48*rim)*(1.-.24*grid),1.);}'});
   animated.push((t,a)=>{screen.uniforms.clock.value=t;screen.uniforms.power.value=a.energy});
   for(let i=-5;i<=5;i++){
     const x=i*1.61,offset=Math.abs(i),h=height+.29*offset+(offset%3)*.31;
     const z=-8.68+.12*offset*offset,angle=-i*.076;
     box(x,1.19+h*.5,z,1.51,h,.052,screen,angle);
     box(x,1.18+h,z,1.48,.035,.084,offset%2?accent:blue,angle);
     box(x,1.15,z,1.51,.034,.09,blue,angle);
     if(i%2===0)girder(V(x,0,z-.48),V(x,h+1.42,z-.48),.52)
   }
   for(let j=0;j<3;j++){
     const z=-7+j*3.33,y=7.34+.6*j;
     girder(V(-11,y,z),V(11,y,z),.6,silver);
     for(let n=-5;n<=5;n++){
       const p=V(n*1.9,y-.48,z);
       line(V(p.x,y,z),p,.06,iron);
       if(n%2===0||j===0)beam(p,V(n*.87,.1,-2.6),n%2?ch:0x92beff,.94+range*.59,.29,2.47,n*1.58+j);
       else lamp(p,1.4,.73)
     }
   }
   stair(0,-4.24,11.75,7,.153,.41,coal,plum);
   for(const s of sides){
     stair(7.52*s,-2.38,3.2,6,.235,.42,coal,accent,0,-s*.47);
     girder(V(9.46*s,0,-4.95),V(9.46*s,8.7,-4.95),.72,silver);
     for(let j=0;j<7;j++){
       const x=(3.12+j*.8)*s,z=-3.87+.41*j;
       cylinder(x,.133,z,.153,.2,.26,iron,12);
       if(j%2===0)beam(V(x,.28,z),V(x*.54,7.6,z-2.2),j%3?ch:0x8ae5ff,1,.33,2,j*s);
     }
     for(let i=0;i<3;i++){
        let d=3+i*.17;
        polyline([V(s*d,.008,4),V(s*d,.008,.6),V(s*(6.61+i*.17),.008,-2.65)],.014,i?blue:accent)
     }
     lights(s*1.3,1.16,-6.9,s*5.4,19,white)
   }
 }
 if(scene==='velvet'){
   const plum=paint('#360d25'),mahogany=paint('#481727');
   curtain(0,-10.1,.1,32,12,[.19,.009,.026],45);
   for(const s of sides){
     for(let j=0;j<3;j++){
       const x=s*(7+j*.77),z=-5.41+j*2;
       curtain(x,z,0,5.1,10,[.39-j*.062,.009,.025],10,s*1.5);
       box(x+s*2.71,4,z-.29,1.07,9,1.1,mahogany);
       for(let i=0;i<6;i++)box(x+s*(2.3+.14*i),4,z+.28,.044,8.1,.07,brass)
     }
     for(let j=0;j<3;j++){
       const p=V(s*(4.4+j*1.8),5.67-j*.47,-6.79);
       beam(p,V(s*(.56+j*.7),0,-.5),0xffab59,1.51,.25,1.26,j*2);
       for(let k=0;k<9;k++)box(s*(4.2+j*1.66+.139*k),2.14,-7,.052,2.89+.19*k,.09,k%3?brass:amber)
     }
   }
   for(let j=-1;j<=1;j++){
     const f=(u,v)=>V(j*5.53+(u-.5)*5.92,9.3-v*(2.45+1.83*sin(PI*u)), -4+.19*sin(u*PI*22)+.36*v);
     surface(114,14,f,silk([.28,.011,.017],0x48271b));
     strip(t=>f(t,1),88,.051,gold);
     for(let i=0;i<=70;i++){const a=f(i/70,1);line(a,a.clone().add(V(0,-.143,0)),.014,brass)}
   }
   stair(0,-4.16,13,5,.142,.54,plum,brass);
   for(let i=-9;i<=9;i++)lamp(V(i*.63,.796,-6.51),1.09,.58);
   for(let s of sides)box(s*2.21,.009,0,.023,.015,12.4,brass);
   box(0,.003,0,4.34,.006,13,paint('#631931'))
 }
 if(scene==='salon'){
   const panel=paint('#393041'),soft=paint('#f3cf9e'),rail=paint('#955933');
   const marble=tiled('marble',['#63546a','#705869','#54405c','#625265'],128,128);
   box(0,5,-12,39,13,.4,panel);
   for(let i=-6;i<=6;i++){
     let x=i*2.41;
     pillar(x,-11.55,8.3,soft);
     arch(V(x+1.205,5.3,-11.39),1.17,2.16,brass);
     box(x+1.205,3.77,-11.65,2.19,3.4,.16,marble);
     for(let y of [2.15,5.54,7.83,8.05])box(x+1.205,y,-11.52,2.36,.07,.16,brass);
     lamp(V(x,4.2,-11.19),1.26,.69)
   }
   for(let s of sides){
     for(let i=0;i<4;i++){
        const x=s*(7.4+.33*i),z=2-i*4.01;
        pillar(x,z,7.83,soft);dot(V(x,6.85,z),.394,brass,.71);
        if(i<3)garland(V(x,6.52,z),V(x+s*.33,6.37,z-4.01),1,28)
     }
     for(let j=0;j<16;j++){
        const u=j/15,h=(j+1)*.153,z=-3.09-j*.335,x=s*(6.77-3.8*u+.26*sin(PI*u));
        box(x,h*.5,z,4.31,h,.345,marble);
        box(x,h,z+.153,4.33,.052,.071,soft);
        for(let f of [-1,1]){
          const a=V(x+f*1.997,h,z);
          cylinder(a.x,h+.41,z,.053,.069,.82,soft,12);
          dot(V(a.x,h+.45,z),.096,rail,1.87);
          dot(V(a.x,h+.88,z),.102,brass);
          if(j===0)lamp(V(a.x,h+1.14,z),1.35,.72)
        }
     }
     for(let f of [-1,1])strip(u=>V(s*(6.77-3.8*u+.26*sin(PI*u))+f*1.997,1.056+2.295*u,-3.09-5.025*u),24,.06,brass);
     chandelier(5.1*s,4.98,-6.91,.763)
   }
   box(0,1.198,-9.88,24,2.393,3.18,marble);
   for(let n=-2;n<=2;n++)box(0,2.394+n*.073,-8.224,23,.034,.07,n?brass:amber);
   chandelier(0,5.27,-5.86,1.61);
   for(let i=0;i<36;i++){
     const a=i*tau/36;let p=V(cos(a)*1.48,5.15,-5.86+sin(a)*1.48);
     for(let j=0;j<7;j++)dot(p.clone().add(V(0,-.084*j,0)),.032,white,1.13);
     dot(p.clone().add(V(0,-.69,0)),.057,gold,2.86);
     line(p,V(0,7.17,-5.86),.011,brass)
   }
   for(let s of sides)beam(V(s*6.9,7,-3.8),V(s*.29,0,0),0xffb371,2.56,.19,.23,1,false)
 }

 if(scene==='rose'){
    const sandstone=[paint('#655579'),paint('#625171'),paint('#6d5e86'),paint('#625680')],night=paint('#261c3b');
    box(0,6,-10.16,31,14,.34,night);
    for(let i=-4;i<=4;i++){
      const x=i*2.6,z=-9.37+.128*i*i,h=7.66-abs(i)*.7;
      box(x,1.4,z-.43,2.61,2.8,.21,night);
      pillar(x-1.3,z,h+.71,sandstone[1]);
      card(2,V(x,h*.49+.35,z),3.11,h+.41,q(),1,false,i%2?[.95,1.27,1.46]:[1.22,1.08,1.41]);
      const y=h*.69;
      masonry(x,y,z+.094,1.148,.32*h,.133,.24,sandstone,23);
      for(let s of sides)box(x+s*1.171,y*.5,z+.1,.088,y,.21,sandstone[2]);
      for(let j=0;j<4;j++){
        let p=V(x-.9+.6*j,.65+r()*.29,z+.63);
        line(p,p.clone().add(V(0,.43,0)),.048,ivory);lamp(p.clone().add(V(0,.48,0)),.51,.46)
      }
    }
    for(const s of sides)for(let j=0;j<4;j++){
       let x=6.91*s,z=1.36-2.84*j;
       pillar(x,z,8.13,sandstone[1]);
       for(let k=-2;k<=2;k++)line(V(x+k*.085,0,z+.09),V(x+k*.085,6.4,z+.09),.04,brass);
       beam(V(x,6.53,z),V(-.29*s,0,z+1.01),j%2?0x807bff:0xff669d,1.71,.3,0,0,false)
    }
    stair(0,-5.8,18,4,.16,.66,sandstone[0],brass);
    for(let s of sides)box(s*2.04,.012,-1.1,.048,.024,13,brass);
 }
 if(scene==='jazz'){
    const brick=tiled('brick',['#884738','#683831','#9f5141','#713e2f','#633734'],64,28);
    const piano=silk([.062,.041,.069],0xb89b76),bronze=paint('#945530');
    box(0,4,-7.84,18.3,9,.42,brick);
    for(let s of sides){
      for(let j=0;j<24;j++){
        const x=s*(5.15+.17*j),h=2.41+1.15*sin(j*.35)+1.1*r();
        box(x,h*.5,-6.91,.119,h,.21,j%2===0?bronze:walnut)
      }
      curtain(s*7.83,-4.88,0,4.45,6.63,[.041,.032,.082],11,-s*.37);
      for(let j=0;j<5;j++){
        let x=(1.61+j*1.15)*s,z=-5.71+.31*cos(j),y=3.46+.27*(j%3);
        line(V(x,y,z),V(x,7.12,z),.013,iron);
        cylinder(x,y,z,.078,.34,.32,copper);
        dot(V(x,y-.18,z),.16,amber,.59);lamp(V(x,y-.19,z),1.38,.62);
        beam(V(x,y-.19,z),V(x,.18,z+.3),0xff9e4a,1.1,.19,0,0,false)
      }
    }
    // Solid mahogany grand piano. Bent rim, raised lid, strings and keyboard.
    const p=new T.Group();p.position.set(-2.09,.144,-3.87);p.rotation.y=.39;scenery.add(p);
    const shape=new T.Shape();
    shape.moveTo(-1.23,0);shape.lineTo(1.23,0);shape.lineTo(1.23,.89);
    shape.bezierCurveTo(1.21,1.91,.29,1.17,.19,2.62);shape.bezierCurveTo(.16,3.4,-1.23,3.32,-1.23,2.64);shape.closePath();
    function slab(y,z,depth,angle){
       const g=new T.ExtrudeGeometry(shape,{steps:1,depth,bevelEnabled:true,bevelSize:.024,bevelThickness:.022,curveSegments:18,bevelSegments:2});
       mesh(g,piano,V(-1.22+1.22*cos(angle),y+1.22*sin(angle),z),[-PI/2,-angle,0],p)
    }
    slab(1.044,0,.34,0);slab(1.47,-.22,.061,.48);
    const local=(x,y,z)=>V(x,y,z).applyAxisAngle(Yaxis,p.rotation.y).add(p.position);
    for(const [x,z] of [[-1,-.21],[1,-.21],[-.82,-2.73]]){
      line(local(x,0,z),local(x,1.14,z),.079,piano);dot(local(x,.03,z),.087,brass)
    }
    for(let i=0;i<52;i++){
       const x=(i-25.5)*.043,a=local(x,1.086,.153);
       box(a.x,a.y,a.z,.041,.062,.312,ivory,.39);
       if(![2,6].includes(i%7)){const b=local(x+.0215,1.14,.063);box(b.x,b.y,b.z,.028,.064,.198,coal,.39)}
       line(local(x,1.42,-.22),local(x,1.42,x<0?-2.57:-1.24),.005,brass)
    }
    line(local(-1.22,1.375,0),local(1.22,1.375,0),.022,brass);
    line(local(-1.23,1.495,-.22),local(.94,2.606,-.22),.023,brass);
    line(local(.72,1.42,-.97),local(.72,2.42,-.97),.023,brass);
    // Kick drum, two angled rack toms, floor tom, snare and cymbals.
    for(const [x,y,z,R,h,angle] of [[2.16,.697,-4.35,.51,.59,1.57],[1.87,1.42,-4.32,.234,.29,.58],[2.42,1.44,-4.28,.271,.31,.53],[2.92,.77,-4.57,.357,.47,-.13],[1.42,.947,-4.11,.304,.208,.12]]){
       const rot=q(angle),axis=V(0,1,0).applyQuaternion(rot);
       cylinder(x,y,z,R,R,h,copper,32,rot);
       for(let face of sides){
         const c=V(x,y,z).addScaledVector(axis,face*h*.5);
         ring(c,R,.022,silver,angle-PI/2);
         cylinder(c.x,c.y,c.z,.968*R,.968*R,.017,face<0?coal:ivory,30,rot);
         for(let k=0;k<10;k++){
           let b=V(cos(k*tau/10)*R,0,sin(k*tau/10)*R).applyQuaternion(rot).add(c);
           line(b,b.clone().addScaledVector(axis,-h*.35*face),.014,silver)
         }
       }
       if(angle<1)line(V(x,.149,z),V(x,y,z),.022,silver)
    }
    for(let [x,h,z] of [[1.12,1.84,-4.61],[2.72,2.25,-5.1],[3.42,1.76,-4.19]]){
       line(V(x,.14,z),V(x,h+.056,z),.021,silver);
       for(let k=0;k<3;k++)line(V(x,.54,z),V(x+.32*sin(k*2.095),.14,z+.32*cos(k*2.095)),.015,silver);
       cylinder(x,h,z,.11,.453,.084,brass,32,q(.13,0,-.17));dot(V(x,h+.048,z),.063,brass,.61)
    }
    stair(0,-3.38,15,2,.144,2.16,walnut,brass);
    for(let s of sides)beam(V(s*4.1,5,-1),V(-s*.61,.01,0),s===1?0xffbe64:0x59aaff,1.61,.28,.21,0,false)
 }
 if(scene==='ruin'||scene==='sail'){
    const sky=scene==='sail',pale=paint('#dfd4bc'),old=paint('#bca488'),sun=paint('#ebb66b');
    const stack=[pale,old,paint('#d4c2aa'),paint('#ceba98'),ivory];
    if(sky){
       // Tensile canopies with edge ropes. The sag is part of the geometry.
       for(let j=-3;j<=3;j++){
          const x=j*3.98,z=-8.4+abs(j)*.77,high=4.8+1.34*sin(j*2.1)+range;
          const peak=V(x-2.17,high,z),heel=V(x-1.87,.26,z),tip=V(x+2.55,.48,z-.61);
          let cloth=silk(j%3===0?[.76,.31,.19]:j%3===1?[.24,.54,.62]:[.84,.79,.62],0x201912);
          const sail=(u,v)=>{
             let p=peak.clone().lerp(heel,v).lerp(tip,u*v);
             p.z+=sin(PI*u)*sin(PI*v)*1.11+v*.71*sin(PI*u);
             p.x+=sin(PI*v)*.6;p.y+=.91*v*sin(PI*u);
             p.z+=.023*cos(u*40)*v;return p
          };
          // Triangle fan from the masthead to the two corners.
          const panel=(u,v)=>{
            let a=sail(0,v),b=peak.clone().lerp(tip,v);
            a.lerp(b,u);a.z+=sin(PI*u)*sin(PI*v)*1.09;
            a.y+=.74*v*sin(PI*u);a.z+=.02*v*cos(u*34);return a
          };
          surface(42,36,panel,cloth);
          for(let u of [0,1])strip(t=>panel(u,t),28,.024,brass);
          strip(t=>panel(t,1),37,.042,sun);
          line(peak,heel,.044,ivory);dot(peak,.087,gold)
       }
       stair(0,-4.61,19,3,.13,.64,pale,ivory)
    }else{
       const count=7;
       for(let j=-count;j<=count;j++){
          let x=j*2.74,z=-8.64+abs(j)*.39;
          if(j===0||j===1)continue;
          const h=2.33+.24*cos(j*1.4);
          for(let i=0;i<10;i++){
             cylinder(x,(i+.5)*h/10,z,.264,.283,h*.099,stack[(i+abs(j))%5],14);
          }
          for(let f of [.14,h-.21,h-.01])box(x,f,z,.78,.151,.776,old);
          if(j!==-1&&j!==count){
             masonry(x+1.37,h,z,1.13,1.14,.41,.68,stack,15);
             for(let k=0;k<5;k++)box(x+k*.55,3.78,z,.531,.25,.805,stack[(k+abs(j))%5])
          }
          if(abs(j)%2===1)rockBank(x,.1,z+.27,.91,stack)
       }
       for(let s of sides)for(let j=0;j<4;j++){
          let x=s*(5.28+.86*j),z=-4.9+.35*sin(j),h=1.53+j*.84;
          cylinder(x,h*.5,z,.071,.45,h,paint(['#214e42','#34553d','#436439','#394c29'][j]),13);
          rockBank(x,.029,z,.51,stack)
       }
       for(let i=0;i<3;i++)for(let s of sides)stair(s*(5.5+i*2),-2.66+i*.71,2.12,3,.142,.39,stack[2],pale,0,-s*.32)
    }
 }

 if(scene==='orrery'||scene==='winter'){
    const snow=scene==='winter';
    if(snow){
       const ice=paint('#77aac8');
       for(let i=-6;i<=6;i++){
          const a=i*.218,x=sin(a)*9.62,z=-cos(a)*8.91,h=4.34+1.89*r();
          cylinder(x,h*.5,z,.16,.232,h,ice,6);
          for(let y of [.16,h*.6,h])ring(V(x,y,z),.26,.032,silver,PI/2);
          strip(u=>V(x*cos(PI*u/2),h+(9-h)*sin(PI*u/2),z*cos(PI*u/2)),24,.043,silver);
          for(let j=0;j<3;j++){
             let p=V(x+r()-.42,.85+4.33*r(),z+.31+r()),size=.61+.77*r();
             card(12,p,size,size,q(0,-a,r()),.73,true,[.86,1.15,1.32]);line(p,V(p.x,h+2,p.z),.005,silver);
          }
          lamp(V(x,h,z),1.88,.6)
       }
       const p=V(w.slant*.81,3.57,-6.12);
       card(12,p,4.81,4.81,q(),.89,true,[.98,.96,.84]);
       for(let s of sides)for(let i=0;i<33;i++){
         const x=s*(3.83+r()*4.72),z=-1.92-6*r(),h=.29+r()*1.41;
         cylinder(x,h*.5,z,.02,.123+r()*.21,h,ice,5,q(.09,0,.35*r()-.2))
       }
       ring(V(0,.025,0),2.56,.017,teal,PI/2)
    }else{
       // A single armillary instrument and physical planets, with uncluttered matte flooring.
       const o=V(-1.93+w.slant*.52,3.48,-8.63);
       card(8,o,5.11,5.11,q(),.84,false,[.98,.91,.79]);
       ring(o,2.58,.043,brass);
       ring(o,2.68,.021,gold);
       for(let j=0;j<3;j++){
         const R=3.13+.69*j,tilt=.41+.32*j;
         ring(o,R,.024,brass,tilt,.21,.33);
         const sat=new T.Group();scenery.add(sat);
         mesh(new T.SphereGeometry(.139+j*.071,26,22),j===1?brass:copper,V(),null,sat);
         const axis=q(tilt,.21,.33);
         animated.push(t=>{
            const angle=2.14*j+t*(j===1?.083:-.059);
            sat.position.set(cos(angle)*R,sin(angle)*R,0).applyQuaternion(axis).add(o)
         })
       }
       const p=V(4.56,3.49,-8.27);
       const gas=new T.ShaderMaterial({vertexShader:'varying vec3 n;void main(){n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:'varying vec3 n;void main(){float f=n.y*31.+sin(n.x*10.+n.y*11.);float k=.61+.17*sin(f)+.07*cos(f*3.1)+.03*sin(9.*f);float rim=pow(1.-abs(n.z),2.5);float l=.2+.8*max(0.,dot(n,normalize(vec3(-.79,.53,.23))));gl_FragColor=vec4(mix(vec3(.13,.16,.45),vec3(1.,.57,.26),k)*l+rim*vec3(.21,.14,.32),1.);}'});
       mesh(new T.SphereGeometry(1.87,54,36),gas,p);
       for(let i=0;i<6;i++)ring(p,2.24+i*.09,.026,i%3?brass:amber,1.32,-.41,-.46);
       for(let s of sides)for(let j=0;j<6;j++){
         const x=s*(3.51+j*.81),z=-5.5+.26*j;line(V(x,0,z),V(x,.68,z),.041,brass);lamp(V(x,.724,z),.63)
       }
    }
 }
}
