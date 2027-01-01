'use strict';
// An optional indoor envelope for the tidal runway and independently loaded stages.
// Coordinates are in metres. The artist stays at the origin, looking down +Z.
window.LiveHall=(()=>{
 const key='livepv.switcher.indoor.1',imports=new Set(),active=new Set();
 let on=true;
 try{on=localStorage.getItem(key)!=='off'}catch{}
 function enabled(name){return name==='tidal'?on:imports.has(name)}
 function setEnabled(value){
   on=!!value;
   try{localStorage.setItem(key,on?'on':'off')}catch{}
   for(const hall of active)if(hall.name==='tidal')hall.group.visible=on;
   sync();
   if(typeof invalidate==='function')invalidate();
   return on
 }
 function control(basic){
   const b=document.createElement('button');
   b.type='button';b.id=basic?'basicHall':'ldEnvelope';
   if(basic)b.className='basicTweakBtn';
   b.textContent='環形看台';b.setAttribute('aria-pressed',String(on));
   b.disabled=!!session.play;
   b.onclick=()=>{
     if(session.play)return;
     setEnabled(!on);
     // Re-score the same timeline. Keep the seed, user keys and playback head.
     if(track?.world?.scene==='tidal'&&plan?.length){plan=schedule();syncControls()}
   };
   return b
 }
 function sync(){
   if(typeof document==='undefined')return;
   const rack=document.querySelector('#quickTweaks .basicTweakGroup');
   const button=document.getElementById('basicHall');
   if(rack&&typeof track!=='undefined'&&track?.world?.scene==='tidal'){
     if(!button)rack.append(control(true))
   }else button?.remove();
   for(const id of ['basicHall','ldEnvelope']){
     const b=document.getElementById(id);
     if(!b)continue;
     if(b.getAttribute('aria-pressed')!==String(on))b.setAttribute('aria-pressed',String(on));
     b.disabled=!!session.play
   }
 }
 function register(id,plan){
   if(typeof id!=='string'||!id||!globalThis.HouseCrowd||id in Object.prototype||
     id==='studio'||Object.hasOwn(HouseCrowd.halls,id)&&!imports.has(id))return false;
   if(!plan){imports.delete(id);delete HouseCrowd.halls[id];return true}
   const fit=(n,low,high,defaultValue)=>Number.isFinite(n)?Math.min(high,Math.max(low,n)):defaultValue;
   imports.add(id);
   HouseCrowd.halls[id]={edge:fit(plan.edge,1.2,10,5),head:fit(plan.head,-.2,.7,.1),bow:fit(plan.bow,0,.03,.006)};
   return true
 }
 // One static indexed batch. Profile strips are modelled at actual depths so
 // the boxes, catwalks and door reveals occlude one another from every angle.
 const vertex=`
 attribute vec4 detail;
 varying vec4 panel;
 varying vec3 at;
 void main(){
   at=position; panel=detail;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`;
 const fragment=`
 varying vec4 panel;varying vec3 at;
 uniform vec3 leftGel,rightGel,houseA,houseB;
 uniform float beat,master,level,wave,lit,pump,bowl,houseCycle,response;
 float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
 void main(){
   float m=panel.z,f=panel.w;
   float theta=atan(at.x,at.z-14.);
   float breadth=smoothstep(-5.,5.,at.x);
   vec3 gel=mix(leftGel,rightGel,breadth);
   vec3 dye=mix(houseA,houseB,breadth);
   vec3 trim=mix(vec3(.32,.47,.88),gel*gel*.64+gel*.08,.83);
   trim+=dye*.72;
   // Follow the existing house chase. Echo travels back up the tiers,
   // while relay passes from one wing to the other on the lighting clock.
   float phase=response>1.5?at.y*.56-houseCycle*6.2832:
               response>.5?theta*2.-houseCycle*6.2832:theta*5.-beat*1.5708;
   float sweep=.5+.5*cos(phase);
   float race=pow(sweep,6.);
   float run=.42+.32*sweep+.32*wave*race;
   vec3 c=vec3(.003,.004,.011);
   if(m<.5){
     // Anodised box sections. Slightly lifted top facets remain visible in a dip.
     c=(vec3(.012,.017,.032)+gel*(.03+.055*run))*f;
   }else if(m<1.5){
     // The audience-side ribbon chases the floor colour. Leave a splice at each bay.
     float splice=smoothstep(.001,.018,min(panel.x,1.-panel.x));
     c=trim*(.56+run*1.35+level*.52+wave*race*1.5)*f*(.36+.64*splice)*bowl;
   }else if(m<2.5){
     c=vec3(1.,.76,.45)*f*(.42+.16*level);
   }else if(m<3.5){
     // Terraces are sloped planes cut into physical sectors. Lamp positions
     // are fixed to seats; only the hands and brightness change with the score.
     vec2 seat=panel.xy*vec2(f,8.);
     vec2 id=floor(seat)+vec2(floor(panel.w)*113.,floor(at.y/6.)*41.);
     float n=hash(id+vec2(floor(theta*5.092958),3.));
     vec2 p=fract(seat)-.5;
     float aisle=step(.92,abs(panel.x-.5)*2.);
     vec2 hand=p-vec2((fract(n*73.)-.5)*.44,.035+.24*(n-.5));
     float jump=.5+.5*cos(beat*6.2832+.35*n+theta*.25);
     hand.x+=.22*sin(n*24.+beat*.85)*(hand.y+.38);
     hand.y-=jump*pump*.19;
     float rod=length(vec2(hand.x,max(abs(hand.y)-.092,0.)));
     float aa=clamp(length(fwidth(seat))*.34,.018,.48);
     float core=(1.-smoothstep(.025,.060+aa,rod))/(1.+9.*aa);
     float glow=exp(-20.*rod*rod);
     float alive=1.-step(lit*.83,fract(n*13.));
     vec3 dye=fract(n*123.)>.90?vec3(1.,.87,.75):mix(houseA,houseB,step(.56,n));
     c+=dye*(core*5.5+.38*glow)*level*alive*(.80+.22*jump*pump+race*wave*.6)*(1.-aisle)*bowl;
     c+=gel*.012*(1.-smoothstep(.03,.22,abs(p.y+.44)));
     c+=aisle*vec3(.46,.23,.08)*exp(-85.*(p.y+.3)*(p.y+.3));
   }else if(m<4.5){
     // Fanned acoustic ceiling sections and vertical fluting on the wings.
     vec2 st=panel.xy;
     float rib=abs(fract(st.x*7.)-.5);
     float wash=.23+.66*run+.34*level;
     c+=(vec3(.018,.032,.065)+gel*.078*wash)*f*(.3+.7*smoothstep(.02,.15,rib))*(.32+.68*st.y);
   }else if(m<5.5){
     // Recessed entrances, step returns and low emergency aisle lights.
     vec2 p=panel.xy;
     float opening=step(.105,p.x)*step(p.x,.895)*step(p.y,.9);
     c+=vec3(.028,.046,.067)*(1.-opening)*f;
     vec2 exitLamp=(p-vec2(.5,.944))*vec2(6.,32.);
     c+=vec3(.12,.33,.37)*exp(-dot(exitLamp,exitLamp));
     c+=vec3(.12,.075,.036)*opening*exp(-p.y*4.)*step(.78,fract(p.y*9.));
   }else if(m>6.5){
     vec2 p=panel.xy-.5;
     float radius=length(p);
     float bead=1.-smoothstep(.19,.41,radius);
     c=mix(vec3(1.,.76,.44),trim,.75)*f*(2.4*bead+.5*exp(-9.*radius*radius))*bowl;
   }else{
     // Perforated grilles on the flown arrays.
     c=vec3(.005,.012,.024)+(.012+gel*.032)*f*(.35+.65*panel.x);
     c+=step(.47,abs(panel.y-.5))*vec3(.008,.012,.022);
   }
   gl_FragColor=vec4(c*master,1.);
 }`;
 // Keep only the immutable CPU arrays. Each installation owns its
 // geometry, GPU buffers, disposal listeners and lighting uniforms.
 let shell;
 function geometry(T){
   if(!shell)shell=buildShell();
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.BufferAttribute(shell.position,3));
   g.setAttribute('detail',new T.BufferAttribute(shell.detail,4));
   g.setIndex(new T.BufferAttribute(shell.index,1));
   return g
 }
 function buildShell(){
   const position=[],index=[],detail=[];
   function quad(a,b,c,d,m,f=1){
     const i=position.length/3;
     position.push(...a,...b,...c,...d);
     index.push(i,i+1,i+2,i,i+2,i+3);
     detail.push(0,0,m,f, 1,0,m,f, 1,1,m,f, 0,1,m,f)
   }
   function bar(a,b,r,m=0,g=1){
     const [x,y,z]=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],len=Math.hypot(x,y,z),l=Math.hypot(x,z);
     const u=l>.0001?[z/l,0,-x/l]:[1,0,0];
     const v=[y*u[2]/len,(z*u[0]-x*u[2])/len,-y*u[0]/len];
     const point=(p,i)=>p.map((k,j)=>k+r*(u[j]*(i===0||i===3?-1:1)+v[j]*(i<2?1:-1)));
     const left=[0,1,2,3].map(i=>point(a,i)),right=[0,1,2,3].map(i=>point(b,i));
     for(let i=0;i<4;i++)quad(left[i],right[i],right[(i+1)%4],left[(i+1)%4],m,g*(i===0?1:i===2?.34:.68))
   }
   const dot=(x,y,z,r,f=1)=>quad([x-r,y-r,z],[x+r,y-r,z],[x+r,y+r,z],[x-r,y+r,z],7,f);
   const polar=(t,r,y)=>[Math.sin(t)*r,y,14+Math.cos(t)*r*1.12];
   const pi=Math.PI,step=pi/16;
   // The upper bowl wraps past both sides of the proscenium. Three inner
   // roof rings continue over the stage and the acoustic rear curtain.
   for(let i=-16;i<16;i++){
     const a=step*i,b=a+step;
     const strip=(r,y,R,Y,m=0,f=1)=>quad(polar(a,r,y),polar(b,r,y),polar(b,R,Y),polar(a,R,Y),m,f);
     const ring=(r,y,s,m,f)=>bar(polar(a,r,y),polar(b,r,y),s,m,f);
     strip(0,-1.62,30,-1.62,0,.09);
     strip(30,-2,30,15.8,4,.58);
     strip(30,15.8,18,18.5,4,1);
     strip(18,18.5,6,20.8,4,1.38);
     strip(6,20.8,0,20.8,0,.56);
     bar(polar(a,30,15.76),polar(a,6,20.49),.125,0,1.7);
     if(i%2===0)bar(polar(a,18,18.3),polar(a,18,14.05),.037,0,2);
     ring(6,20.25,.15,0,1.72);ring(5.92,20.04,.066,1,1.2);
     ring(18,14.04,.138,0,1.65);ring(18,13.77,.06,1,1.23);
     ring(18.56,14.2,.073,0,1.6);
     for(let j=0;j<6;j++)bar(polar(a+step*j/6,j%2?18.56:18,14.2),
       polar(a+step*(j+1)/6,j%2?18:18.56,14.2),.036,0,1.2);
     if(i%2===0){
       bar(polar(a,18.2,14),polar(a,18.2,13.37),.13,0,1.46);
       const [x,y,z]=polar(a,18.2,13.28);
       dot(x,y,z,.204,2.74);
     }
     if(i< -12||i>=12){
       strip(26,-2,26,14,4,1.5);
       bar(polar(a,25.92,.5),polar(a,25.92,14),.14,0,1.25);
       bar(polar(a,25.74,3),polar(a,25.74,13),.049,1,.49);
       for(let j=0;j<5;j++){
         const [x,,z]=polar(a+step*(j+.5)/5,25.34);
         const h=8.94+1.81*Math.cos(4*a+step*j*.8);
         bar([x,h,z],[x,12.95,z],.023,1,.38);
         dot(x,h,z,.118,2.13)
       }
       ring(25.95,14,.073,1,.64);
       continue
     }
     // Exposed return walls, box fronts, two banks of raked seats and a gallery.
     strip(17.85,-1.6,17.85,.51,0,.8);
     strip(17.85,.51,23.72,5.26,3,16);
     strip(23.72,5.26,23.72,7.93,4,.66);
     strip(23.72,5.99,20.35,5.6,0,.42);
     strip(20.35,5.6,20.35,6.47,0,1.4);
     strip(20.35,6.47,27.42,11.48,3,20);
     strip(27.42,11.48,27.42,15.87,4,1.15);
     strip(27.42,12.4,24.36,12.12,0,.56);
     strip(24.36,12.12,24.36,12.93,0,1.42);
     strip(24.36,12.93,26.86,14.96,3,21);
     for(const [r,y] of [[17.85,.38],[20.35,6.35],[24.36,12.78]]){
       ring(r-.08,y,.061,1,1.26);
       ring(r-.075,y-.24,.021,1,.52);
       ring(r-.03,y+.41,.028,0,3.);
       bar(polar(a,r,y-.08),polar(a,r,y+.46),.039,0,1.6);
       const mid=(a+b)/2;
       bar(polar(mid,r-.16,y-.41),polar(mid,r-.16,y-.29),.044,2,.84)
     }
     if(i%2===0){
       const gate=(r,y)=>quad(polar(a+.055,r,y),polar(b-.055,r,y),polar(b-.055,r,y+1.56),polar(a+.055,r,y+1.56),5);
       gate(17.65,-.75);gate(20.21,6.63);
       bar(polar(a,27.25,11.44),polar(a,27.25,15.87),.081,0,2.2)
     }
   }
   // Angled flown arrays, a mechanical bridge and twin outriggers.
   for(const side of [-1,1]){
     const p=(x,y,z)=>[side*x,y,z];
     for(const z of [-2.4,3.8]){
       bar(p(10.81,8.43,z),p(10.81,17.05,z),.046,0,1.2);
       bar(p(10.81,8.43,z),p(7.28,17.05,z),.022,0,1.4)
     }
     for(const y of [8.23,8.73])bar(p(10.81,y,-3.8),p(10.81,y,4),.082,0,2.4);
     for(let j=0;j<13;j++)bar(p(10.81,8.23+.5*(j%2),-3.8+j*.6),p(10.81,8.73-.5*(j%2),-3.2+j*.6),.044);
     for(const sign of [-1,1])bar(p(10.41+sign*.51,8.23,1.75),p(10.41+sign*.51,7.72,1.75),.032,0,2.);
     for(let j=0;j<11;j++){
       const y=7.68-j*.32,z=1.75-.019*Math.max(j-4,0)**2,x=10.42-.02*j;
       const at=(u,v,w)=>p(x+u-.19*w,y+v,z+w+.19*u+.019*Math.max(j-4,0)*v);
       const a=at(-.61,-.143,.35),b=at(.61,-.143,.35),c=at(.61,.143,.35),d=at(-.61,.143,.35);
       const e=at(-.61,-.143,-.41),f=at(.61,-.143,-.41),g=at(.61,.143,-.41),h=at(-.61,.143,-.41);
       quad(a,b,c,d,6,.68);quad(b,f,g,c,0,.9);quad(e,a,d,h,0,1.3);quad(e,f,b,a,0,.7);quad(c,g,h,d,0,.83);
       bar(a,d,.018,0,3);bar(a,b,.016,0,.96)
     }
     // Service risers frame the side of the set, below the hanging PA.
     const edge=polar(side*.75*pi,17.85,.5);
     for(let i=0;i<8;i++){
       const h=-.92+.18*i,z=.41-i*.43;
       quad(p(9.1,h,z),p(13.21,h,z),p(13.21,h,z-.43),p(9.1,h,z-.43),0,1.7);
       quad(p(9.1,h,z),p(13.21,h,z),p(13.21,h-.18,z),p(9.1,h-.18,z),0,.6);
       bar(p(9.1,h,z),p(13.21,h,z),.019,1,.61)
     }
     const outer=polar(side*.75*pi,27.6,15.9);
     quad(edge,outer,p(11.24,11.15,-7.9),p(9.7,-.98,-3.9),4,.92);
     // A bank of coves between the stage and each side gallery.
     for(let n=0;n<3;n++){
       const x=10.51+n*.93,z=-3.8-n*.18,h=8.42+n*1.51;
       bar(p(x,0,z),p(x,h,z),.416,0,1.26);
       bar(p(x-.38,.29,z+.42),p(x-.38,h-.17,z+.42),.054,1,.87);
       for(let j=0;j<6;j++)dot(side*x,h-j*.84-.31,z+.43,.14,1.3);
     }
   }
   for(const y of [8.26,8.85])bar([-11,y,-3.6],[11,y,-3.6],.083,0,1.78);
   for(let i=0;i<30;i++)bar([-11+i*22/30,8.26+.59*(i%2),-3.6],[-11+(i+1)*22/30,8.85-.59*(i%2),-3.6],.041,0,1.66);
   bar([-11,8.12,-3.6],[11,8.12,-3.6],.042,1,.62);
   // Suspended eclipse rim over the pit, tied back to the main roof.
   const ringAt=(i,r,y)=>[r*Math.sin(i*pi/24),y,3+r*Math.cos(i*pi/24)];
   for(let i=0;i<48;i++){
     bar(ringAt(i,6.65,10.72),ringAt(i+1,6.65,10.72),.214,0,1.46);
     bar(ringAt(i,6.65,10.46),ringAt(i+1,6.65,10.46),.061,1,1.67);
     bar(ringAt(i,5.65,11.38),ringAt(i+1,5.65,11.38),.052,1,1.02);
     if(i%3===0){
       bar(ringAt(i,6.65,10.72),ringAt(i,5.65,11.38),.072,0,2);
       bar(ringAt(i,6.65,10.72),ringAt(i,8.5,17.65),.024,0,1.95);
       const [x,y,z]=ringAt(i,6.68,10.12);
       dot(x,y,z,.145,1.58)
     }
   }
   return {position:new Float32Array(position),detail:new Float32Array(detail),
     index:position.length/3>=65536?new Uint32Array(index):new Uint16Array(index)}
 }
 function build(root,name,u,T){
   if(name!=='tidal'&&!imports.has(name))return null;
   const n=value=>({value}),lights={
     leftGel:n(new T.Vector3()),rightGel:n(new T.Vector3()),houseA:u.toA,houseB:u.toB,
     beat:u.beat,master:n(.5),level:n(.2),wave:u.wave,lit:n(0),pump:u.pump,bowl:n(1),
     houseCycle:n(0),response:n(0)
   };
   const material=new T.ShaderMaterial({side:T.DoubleSide,vertexShader:vertex,fragmentShader:fragment,uniforms:lights});
   const group=new T.Mesh(geometry(T),material);
   group.name='Arena · terraces and canopy';
   group.userData.skipBake=true;group.frustumCulled=false;group.visible=enabled(name);
   root.add(group);
   const hall={name,group,update(cue,show,talk){
     group.visible=enabled(name);
     if(!group.visible)return false;
     const ambient=talk?.45:.26;
     lights.master.value=cue?(cue.master??1)*(1-(cue.dark||0)):ambient;
     lights.leftGel.value.fromArray(cue?.rimLeft||[.24,.42,.92]);
     lights.rightGel.value.fromArray(cue?.rimRight||[.57,.24,.94]);
     const lane=root.userData.houseRig?.crowd;
     const trim=lane==null?1:root.userData.lampGains?.[lane]??1;
     lights.bowl.value=show?Math.sqrt(Math.max(0,cue?.arena?.crowd??1))*trim:0;
     lights.houseCycle.value=cue?.arena?.wave??0;
     lights.response.value=cue?.arena?.hall==='echo'?2:cue?.arena?.hall==='relay'?1:0;
     lights.level.value=show?u.level.value:0;
     lights.lit.value=show?u.lit.value:0;
     return true
   },dispose(){active.delete(hall)}};
   active.add(hall);
   return hall
 }
 const moves=[['hallFlight','二樓飛索推近'],['hallReveal','穹頂全場拉遠'],['hallReverse','側台橫移反打']];
 function rig(id,s,sign=1){
   const duration=s.end-s.start,back=id==='hallReverse';
   const cuts=back?
     [[0,4.96,1.88,-34,8,2.96,-.29,-1],[480,4.35,1.94,-10,14,3.12,-.09,0],[1000,5.16,2.24,24,17,3.48,.19,1]]:
     [[0,25.6,5.69,-12,10.12,34,.053,-.87],[286,16.4,3.92,-7,9.6,25,.034,-1.45],
      [618,6.67,1.95,4.5,6.9,12.5,-.065,-.92],[852,2.48,1.14,9,3.64,5.45,-.085,.18],[1000,1.44,1.47,9.8,2,3.56,-.085,.08]];
   if(id==='hallReveal')cuts.reverse().forEach(k=>k[0]=1000-k[0]);
   const keys=cuts.map(([at,h,y,yaw,tilt,d,x,roll])=>({at,v:[h,y,yaw*sign,tilt,d,x*sign,roll*sign]}));
   return {choice:id,name:moves.find(([v])=>v===id)[1],longLens:true,house:back,stationary:true,keys,seconds:duration,
     curve:'smooth',after:'hold',cueClock:{start:s.start,duration},aperture:back?.72:1.06,edited:false}
 }
 function direct(list,isAuto){
   const name=track.world.scene;
   if(!enabled(name))return;
   const seed=track.world.seed^(typeof showSeed==='number'?showSeed:0);
   // Keep all authored moves, visual effects and links. Spend a wide slot on
   // one long aerial or reverse. Some songs have no suitable musical window.
   const candidates=[],reverses=list.filter(q=>q.rig.house);
   for(let i=0;i<list.length;i++){
     const s=list[i],rule=directorRuleFor(s.section);
     if(!s.arc||!isAuto(s)||s.split1x3||s.linkedMotion||s.key||s.rig.house||s.rig.headline||
       s.rig.formation||s.rig.edited||s.cueEdit?.key||s.emptyStage||
       s.specialMove&&s.specialMove!=='venueWide'||s.end-s.start<3.65||
       !rule.shotPool.includes('vistas')||!['vistas','figures'].includes(s.role)||
       reverses.some(q=>Math.abs(q.start-s.start)<12))continue;
     if(globalThis.ShotPlanner?.feature('venueWide',i,s.start)===false)continue;
     candidates.push(s)
   }
   if(!candidates.length)return;
   const s=candidates[(seed>>>1)%candidates.length],pool=directorRuleFor(s.section).shotPool;
   const long=s.end-s.start>=4.45&&pool.includes('halves');
   const choice=long&&(seed&3)!==3?(s.section==='intro'||(seed&4)?'hallFlight':'hallReveal'):'hallReverse';
   if(choice==='hallReverse'&&s===list.at(-1))return;
   s.alternate=s.rig;s.rig=rig(choice,s,seed&1?-1:1);
   s.specialMove=choice;s.venueShot=true;s.role='vistas';s.key=null
 }
 // Limit the physical eye, leaving the chosen subject in place. The air
 // above the stands is wider than the throat inside the stage truss.
 function confine(p,name){
   if(!enabled(name))return p;
   const [tx,ty,tz]=p.target||[0,p.y,0],ca=Math.cos(p.elev),sa=Math.sin(p.elev);
   const side=p.house?-1:1,vx=Math.sin(p.yaw)*ca*side,vz=Math.cos(p.yaw)*ca*side;
   const eyeZ=tz+p.d*vz,eyeX=tx+p.d*vx,eyeY=ty+p.d*sa;
   // The cyclorama, side screens and steps leave a recessed centre pocket.
   const rear=name==='tidal'?Math.max(-4.06,Math.min(-1.06,-4.06+3.4*(Math.abs(eyeX)-1.94)),
      Math.min(-1.72,-1.72-2.6*(eyeY-1.46))):-10;
   const z=Math.max(rear,Math.min(35.92,eyeZ));
   const w=Math.max(6.8,Math.min(16.5,7.2+Math.max(0,z-1.65)*1.32,
      17*Math.sqrt(Math.max(0,1-((z-14)/23.45)**2))));
   const x=Math.min(w,Math.max(-w,eyeX));
   // Pass below the flown rings, then climb above the raked seats. Blend
   // the boundaries to avoid a vertical jump as the dolly leaves the pit.
   const top=Math.min(12.6,5.92+Math.max(0,z-.95)*1.18,9.52+Math.max(0,z-10.48)*.67);
   const r=Math.hypot(x,(z-14)/1.12);
   const bottom=.12+Math.min(1,Math.max(0,z-3.8))*(.56+1.38*Math.max(0,r-15.84));
   const y=Math.max(bottom,Math.min(top,eyeY));
   if(x===eyeX&&y===eyeY&&z===eyeZ)return p;
   if(p.freeAim||Math.hypot(x-tx,y-ty,z-tz)<.05){
     const target=[x-p.d*vx,y-p.d*sa,z-p.d*vz];
     return {...p,y:target[1],target}
   }
   const d=Math.hypot(x-tx,y-ty,z-tz);
   return {...p,d,yaw:Math.atan2(side*(x-tx),side*(z-tz)),elev:Math.asin((y-ty)/d),
     h:p.fixedFocal?p.h*d/p.d:p.h}
 }
 return Object.freeze({enabled,setEnabled,register,control,sync,build,moves,rig,direct,confine})
})();
