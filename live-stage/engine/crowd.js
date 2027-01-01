'use strict';
// A full house in front of every concert stage. One instanced draw carries the
// silhouettes and their penlights. Every pose, colour and light is a function of
// song time and seat, so seeking, the preview bus and an export agree.
window.HouseCrowd=(()=>{
 // edge: front lip of the set on the centre line. bow: how far the rows wrap
 // around it at the sides. head: eye line of the standing rows, in metres above
 // the singer's floor. pit: the set has an endless floor, so give it a real lip.
 // clear: the set's own side walls run on past the lip and would cut the house in two.
 const halls={
  aurora:      {edge:4.3,bow:.012,head:.34,pit:1,lip:0x62dcff,clear:1},
  vermilion:   {edge:4.2,bow:.012,head:.34,pit:1,lip:0xffb067,clear:1},
  glacier:     {edge:4.3,bow:.014,head:.34,pit:1,lip:0x9fd8ff,clear:1},
  philharmonic:{edge:4.4,bow:.014,head:.30,pit:1,lip:0xffcf8a},
  noel:        {edge:5.0,bow:.030,head:.40,pit:1,lip:0xffdc9a},
  celestia:    {edge:5.2,bow:.030,head:.30,pit:1,lip:0xffcf7c},
  tidal:       {edge:5.0,bow:.006,head:.10},
  lumen:       {edge:4.2,bow:.070,head:.16,clear:1},
  foundry:     {edge:2.95,bow:.004,head:.44},
  nocturne:    {edge:3.6,bow:.004,head:.56},
  kagura:      {edge:3.2,bow:.004,head:.40},
  pocket:      {edge:4.7,bow:.010,head:.28,clear:1},
  shore:       {edge:5.3,bow:.002,head:.30},
  abyss:       {edge:5.0,bow:.060,head:.24}
 };
 const sat=x=>Math.max(0,Math.min(1,x)),ease=x=>{x=sat(x);return x*x*(3-2*x)};
 const frac=x=>x-Math.floor(x);
 // lit, raise, sway, pump, hold, jump, level, pattern of the two colours.
 const acts={
  intro:     {lit:.78,raise:.34,sway:.50,pump:.0, hold:0,jump:0,level:.74,pattern:0},
  verse:     {lit:.80,raise:.42,sway:.62,pump:.10,hold:0,jump:0,level:.80,pattern:0},
  pre_chorus:{lit:1,  raise:.66,sway:.42,pump:.34,hold:0,jump:.2,level:.92,pattern:1},
  chorus:    {lit:1,  raise:.74,sway:.26,pump:1,  hold:0,jump:.6,level:1.08,pattern:1},
  finale:    {lit:1,  raise:.80,sway:.30,pump:1,  hold:0,jump:1,level:1.18,pattern:3},
  ochisabi:  {lit:1,  raise:.92,sway:.30,pump:0,  hold:.8,jump:0,level:.86,pattern:0},
  bridge:    {lit:.86,raise:.50,sway:.80,pump:0,  hold:0,jump:0,level:.78,pattern:2},
  interlude: {lit:1,  raise:.62,sway:.36,pump:.72,hold:0,jump:.4,level:.98,pattern:2},
  outro:     {lit:.94,raise:.86,sway:.92,pump:0,  hold:0,jump:0,level:.92,pattern:0}
 };
 const keys=Object.keys(acts.verse);
 // Penlights are one saturated lamp each. Keep the stage hue, drop its grey.
 function lamp(rgb){
   const top=Math.max(...rgb,.001),low=Math.min(...rgb);
   return rgb.map(n=>{const pure=(n-low*.72)/(top-low*.72);return .035+.965*Math.pow(pure,1.25)})
 }
 const colours=id=>{
   const p=globalThis.StagePalettes?.custom(id)||LiveStageDefaults.lighting.palettes[id];
   if(!p)return [[.2,.75,1],[1,.2,.62]];
   // One-colour passages take the purer of the two gels, never the white one.
   const pure=c=>1-Math.min(...c)/Math.max(.001,...c),pair=[p.left,p.right];
   if(pure(p.right)>pure(p.left)+.2)pair.reverse();
   return pair.map(lamp)
 };
 // Compile once per song sheet, like the lighting plan it follows.
 let sheet;
 function score(){
   const plan=LiveLighting.timeline(),parts=typeof sourceShots==='undefined'?null:sourceShots?.parts;
   if(sheet?.plan===plan&&sheet.parts===parts&&sheet.song===track)return sheet;
   const beat=Math.max(.26,track.beat||.5),slow=['ballad','cinema'].includes(plan?.style);
   const at=t=>{let id=plan?.palette;for(const s of plan?.snaps||[])if(s.at<=t+.05)id=s.palette;return id};
   const list=(parts||[]).map((p,i)=>{
     const last=p.label==='chorus'&&i>0&&parts.some((q,j)=>j<i&&q.label==='chorus')&&!parts.some((q,j)=>j>i&&q.label==='chorus');
     const act={...(acts[last?'finale':p.label]||acts.verse)};
     // A ballad house sways through its refrain. Nobody pumps a slow song.
     if(slow){act.sway=Math.min(1,act.sway+act.pump*.72);act.pump*=.16;act.jump=0}
     const [a,b]=colours(at(p.start));
     // The quiet last verse is one held colour across the whole house.
     return {start:p.start,end:p.end,label:p.label,act,a,b:p.label==='ochisabi'?a:b}
   });
   // A swing that lasts about two seconds reads as a person, at any tempo.
   const sway=[2,4,8].reduce((a,b)=>Math.abs(b*beat-2.1)<Math.abs(a*beat-2.1)?b:a);
   const holds=[];
   for(const line of track.phrases||[])for(const w of line.words||[])
     if(w.end-w.start>Math.max(.85,1.7*beat))holds.push([w.start,w.end]);
   return sheet={plan,parts,song:track,list,sway,holds,beat,bar:beat*(track.audio?.timeSignature==='3/4'?3:4)}
 }
 const calm={...acts.verse,lit:.16,raise:.10,sway:.22,pump:0,level:.42};
 function sample(t,energy,talk,cue){
   const s=score(),out={...acts.verse,a:[.2,.75,1],b:[1,.2,.62],from:null,spread:1,wave:0,slow:s.sway};
   if(talk)return {...out,...calm,...(s.list[0]?{a:s.list[0].a,b:s.list[0].a}:{})};
   const act=cue?.crowdAct,swatch=cue?.crowdPalette?colours(cue.crowdPalette):null;
   if(act&&(Object.hasOwn(acts,act)||['wave','hold','still'].includes(act))){
     const start=cue.crowdStart??0,end=cue.crowdEnd??start+16*s.beat;
     const p=s.list.findLast(row=>row.start<=t)||s.list[0];
     const a=swatch?.[0]||p?.a||out.a,b=swatch?.[1]||p?.b||out.b;
     const gesture=acts[act]||(act==='still'?calm:act==='hold'?acts.ochisabi:acts.interlude);
     const u=sat((t-start)/Math.max(.1,end-start));
     Object.assign(out,gesture,{a,b:act==='ochisabi'?a:b,spread:1});
     if(act==='intro')out.lit*=.16+.84*ease(u*2.1);
     if(act==='pre_chorus'){out.raise=mix(out.raise,1,ease(u));out.sway*=1-.6*u;out.level*=.86+.26*u}
     if(act==='outro')out.lit*=1-.5*ease((u-.72)/.28);
     if(act==='wave'){out.wave=1;out.pump*=.24}
     if(act==='hold'){out.hold=1;out.raise=1}
     out.pump*=.62+.46*energy;
     return out
   }
   let i=s.list.findLastIndex(p=>p.start<=t);
   if(i<0){if(!s.list.length)return out;i=0}
   const p=s.list[i],prev=s.list[i-1]||p,dt=t-p.start,k=ease(dt/(1.15*s.beat));
   for(const key of keys)out[key]=mix(prev.act[key],p.act[key],k);
   out.pattern=p.act.pattern;out.a=p.a;out.b=p.b;
   out.from=prev;out.spread=i?sat(dt/(3.2*s.beat)):1;
   if(swatch){out.a=swatch[0];out.b=p.label==='ochisabi'?out.a:swatch[1];out.spread=1}
   const u=sat(dt/Math.max(.1,p.end-p.start));
   if(p.label==='intro')out.lit*=.16+.84*ease(u*2.1);
   if(p.label==='pre_chorus'){out.raise=mix(out.raise,1,ease(u));out.sway*=1-.6*u;out.level*=.86+.26*u}
   if(p.label==='outro')out.lit*=1-.5*ease((u-.72)/.28);
   if(['chorus','interlude'].includes(p.label)){
     // Alternate four-bar phrases between the beat and a travelling wave.
     const phrase=Math.floor(dt/(4*s.bar)+.001);
     if(phrase%2){const w=ease(frac(dt/(4*s.bar))*9)*ease((1-frac(dt/(4*s.bar)))*9);out.wave=w;out.pump*=1-.62*w}
   }
   out.pump*=.62+.46*energy;
   // Long sung notes lift the whole house. The next word lets it down.
   for(const [a,b] of s.holds){
     if(a>t+.1)break;
     if(t<b+.5)out.hold=Math.max(out.hold,ease((t-a)/.32)*(1-ease((t-b)/.45)))
   }
   return out
 }
 // Seats, barrier and pit follow one curve. Unbounded x² would fold the
 // outer tiers of the bowl back through the set and behind a side lens.
 const lipAt=(plan,x)=>plan.edge-Math.min(9,plan.bow*x*x);
 function seats(plan,random,lite,outdoor){
   const list=[];
   const row=(z,y,half,pitch,tier)=>{
     const n=Math.round(half/pitch);
     for(let i=-n;i<=n;i++){
       // The ends of a row thin out instead of stopping at a straight line.
       if(random()<smooth(.66,1.04,Math.abs(i)/n)*.86)continue;
       const x=(i+(list.length%2)*.5+(random()-.5)*.52)*pitch;
       // Leave a cross aisle in front of the raised tiers.
       list.push([x,y+(random()-.5)*.13,lipAt(plan,x)+z+(random()-.5)*.24,tier])
     }
   };
   const step=lite?1.5:1;
   let z=.75;
   for(let r=0;r<17/step;r++){row(z,plan.head+.018*r*step,13.5+.66*r*step,.50*step,0);z+=.52*step}
   for(let r=0;r<9/step;r++){row(z,plan.head+.31+.05*r*step,27+.9*r*step,.84*step,0);z+=.92*step}
   for(let r=0;r<15/step;r++){row(z+(outdoor?0:.9),plan.head+(outdoor?.80:1.15)+(outdoor?.09:.38)*r*step,39+.7*r*step,1.06*step,1);z+=.98*step}
   return list
 }
 // Same pixel, nearer depth: from on stage, the house is drawn as if it stood on
 // a sheet just past the lip, so it hides set walls that run out into the hall.
 const nearer=`uniform float veil;
  vec4 seatAt(vec3 p,float back){
    vec4 c=projectionMatrix*viewMatrix*vec4(p,1.);
    float run=p.z-cameraPosition.z,k=(veil+back-cameraPosition.z)/max(.01,run);
    // Only change depth, never XY or W. The virtual lip must be in front of
    // the lens: a camera past the rail can't project back through its eye.
    if(run>.01&&k>.001&&k<1.)c.z+=projectionMatrix[3][2]*(1./k-1.);
    return c;}`;
 // One world-space target feeds both the haze cone and the receivers.
 // Each crowd quad samples the field at its seat, not at its camera-facing
 // vertices. The penlight colour, movement and the depth veil do not enter it.
 const washUniforms=`
  uniform int washCount;
  uniform vec3 ports[12],washRGB[12];
  uniform vec4 pools[12];`;
 const receivers=washUniforms+`
  varying vec3 spill;
  vec3 receive(vec3 p){
    vec3 light=vec3(0.);
    for(int i=0;i<washCount;i++){
      vec3 axis=pools[i].xyz-ports[i],delta=p-ports[i];
      float at=dot(delta,axis)/dot(axis,axis);
      vec3 gap=delta-axis*at;
      float width=pools[i].w*(.22+.78*clamp(at,0.,1.));
      float halo=1.-smoothstep(.01,1.15,dot(gap,gap)/(width*width));
      float reach=smoothstep(.3,.82,at)*(1.-smoothstep(1.,1.31,at));
      light+=washRGB[i]*(halo*reach);
    }
    return light/(1.+.62*light);
  }`;
 // One small additive mesh for the entire apron. No extra scene passes or
 // shadow maps. Its ribbons face the lens but their axes are fixed in the hall.
 const washVertex=nearer+washUniforms+`
  varying vec3 tint;
  varying vec2 st;
  varying float part,visibility,span;
  void main(){
    int index=int(position.z+.1),i=index/3;
    part=float(index-i*3);span=1.;
    st=position.xy;
    tint=washRGB[i];
    vec3 src=ports[i],hit=pools[i].xyz,p;
    float radius=pools[i].w;
    if(part<.5){
      vec3 ray=hit-src;
      vec3 normal=cross(cameraPosition-src,ray);
      normal/=max(.0001,length(normal));
      // Forward scattering reveals the shaft from FOH without bleaching
      // the view looking back out at the seats from behind the singer.
      float forward=max(0.,dot(normalize(ray),cameraPosition-src)/max(.001,distance(cameraPosition,src)));
      tint*=1.+2.45*forward*forward;
      float u=.5+.5*st.y;
      span=mix(.067,radius*.55,u);
      st.x*=span;
      p=src+ray*(u*1.09)+normal*st.x;
      st.y=u;
    }else if(part<1.5){
      p=hit+vec3(st.x*radius,-.42,st.y*radius*1.47);
    }else{
      vec3 right=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x);
      vec3 up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y);
      p=src+.45*(right*st.x+up*st.y);
    }
    visibility=smoothstep(.8,2.8,distance(cameraPosition,p));
    gl_Position=seatAt(p,.2);
  }`;
 const washFragment=`uniform float airPower;
  varying vec3 tint;
  varying vec2 st;
  varying float part,visibility,span;
  void main(){
    float r2=dot(st,st),v;
    if(part<.5){
      float d=st.x/span;
      float width=1.-d*d;
      v=airPower*width*width*(.10+.31*exp(-st.y*4.1))*(1.-smoothstep(.74,1.,st.y));
    }else if(part<1.5){
      v=.24*(1.-smoothstep(.03,1.,r2));
    }else{
      v=4.8*exp(-r2*46.)+.50*exp(-r2*6.);
    }
    gl_FragColor=vec4(tint*v*visibility,1.);
  }`;
 function audienceWash(root,group,plan,u){
   const rig=root.userData.houseRig;
   u.washCount={value:0};
   u.ports={value:Array.from({length:12},(_,i)=>rig?.ports[i]?.origin||V())};
   u.pools={value:Array.from({length:12},()=>new T.Vector4())};
   u.washRGB={value:Array.from({length:12},()=>V())};
   if(!rig)return;
   const vertices=[],index=[],units=rig.ports.length;
   const airPower={value:0};
   for(let i=0;i<units*3;i++){
     const j=i*4;
     vertices.push(-1,-1,i,1,-1,i,1,1,i,-1,1,i);
     index.push(j,j+1,j+2,j,j+2,j+3)
   }
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geo.setIndex(index);
   const material=new T.ShaderMaterial({
     uniforms:{...u,airPower},vertexShader:washVertex,fragmentShader:washFragment,
     transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending
   });
   material.forceSinglePass=true;
   const beam=new T.Mesh(geo,material);
   beam.visible=false;beam.frustumCulled=false;beam.renderOrder=5;beam.userData.skipBake=true;
   group.add(beam);
   return (c,talk)=>{
     const show=c?.houseSweep,bank=c?.arena,gains=root.userData.lampGains;
     const master=show&&!talk?show.level*rig.level.value*(bank?.crowd??1)*
       (rig.crowd!=null?gains?.[rig.crowd]??1:1):0;
     beam.visible=master>.001;
     u.washCount.value=beam.visible?units:0;
     if(!beam.visible)return;
     airPower.value=Math.min(1.7,c.haze??0);
     const perSide=units/2,clock=show.clock;
     let active=false;
     for(let i=0;i<units;i++){
       const port=rig.ports[i],j=i%perSide,dir=port.side;
       // A travelling chase along the grille answers a longer diagonal
       // sweep from the towers. A strong beat catches a fresh bank of seats.
       const lane=perSide===1?.32:j/(perSide-1);
       const pan=Math.sin(clock*Math.PI/8-lane*1.62+dir*.71);
       const reach=.5+.5*Math.cos(clock*Math.PI/6+lane*3.84+dir*.6);
       // Each half of the rig hands the beam off to the next seating block.
       // Left to right across the stalls, then back along the deeper rows.
       const pass=clock*Math.PI/8,sector=show.relay?-Math.cos(pass-lane*.37):0;
       const depth=show.relay?3.14+3.3*lane+5.1*(.5-.5*Math.sin(pass)):
          1.42+reach*(port.wing?14:show.final?8.4:6.1);
       const x=show.relay?sector*9.4+dir*(.76+lane*1.7):port.wing?dir*(2+lane*1.6)+pan*5.26:dir*(.84+lane*8.62)+pan*(perSide===1?6.73:3.27);
       const z=lipAt(plan,x)+depth;
       const y=plan.head+Math.min(.7,depth*.035);
       u.pools.value[i].set(x,y,z,(perSide===1?2.62:port.wing?2.28:1.45)+depth*.052);
       const chase=frac(clock*.125-lane*.58+.09*dir);
       const peak=.5+.5*Math.cos(6.28318*chase);
       const gel=dir===1?c.rimRight:c.rimLeft;
       const trim=(gains?.[port.channel]??1)*(port.wing?bank?.wings??1:bank?.front??1);
       const power=master*trim*(show.relay?(perSide===1?1.2:.64)*(1+dir*sector*.76):perSide===1?.82+.48*peak:.30+1.12*peak*peak);
       active ||= power>.001;
       u.washRGB.value[i].fromArray(gel).multiplyScalar(power)
     }
     if(!active){u.washCount.value=0;beam.visible=false}
   }
 }

 const vertex=nearer+receivers+`
  attribute vec4 seat,who;uniform float enclosed;
  uniform float beat,slow,lit,raise,sway,pump,hold,jump,level,wave,spread,pixel,focus,aperture,house,far,performer;
  uniform vec3 fromA,fromB,toA,toB;uniform vec2 pattern;
  varying vec2 q;varying vec4 arm;varying vec3 glow;varying float soft,size,shade,cap,flame;
  float ease(float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
  vec3 pick(float p,vec3 a,vec3 b){
    float k=p<.5?0.:p<1.5?step(.56,who.z):p<2.5?smoothstep(-.7,.7,seat.x+(who.z-.5)*1.6):step(.5,fract(length(seat.xz)*.115));
    vec3 c=mix(a,b,k);
    return p>2.5&&who.w>.86?vec3(1.,.94,.86):c;
  }
  void main(){
    vec3 right=normalize(vec3(viewMatrix[0].x,0.,viewMatrix[2].x));
    float reach=length(vec2(seat.x*.8,seat.z-4.))/far;
    float lag=(who.x-.5)*.17+reach*.10,keen=.72+.46*who.y;
    float swing=sin(6.28318*((beat-lag*2.6)/slow+seat.x*.011+.05*sin(seat.z*.9+seat.x*.35)));
    float f=fract(beat-lag),up=pow(.5+.5*cos(6.28318*f),1.45);
    float crest=fract(beat/8.-seat.x*.021-.12*reach+.5)-.5;
    float roll=exp(-crest*crest*70.)*wave;
    float on=smoothstep(-.05,.05,lit*1.06-mix(who.z,reach,.42));
    float lift=clamp(mix(.12,1.,on)*raise*(.72+.36*who.y)+pump*(.42*up-.20)*keen+.55*roll+.42*hold,.02,1.12);
    float tilt=mix(sway,.20*sway,max(hold,roll*.8))*swing*(.46+.30*who.y)+(who.z-.5)*.24*(1.-.6*hold);
    float side=who.w>.22?1.:-1.;
    // Everyone faces the stage. Only the silhouette is billboarded; the lean
    // and step live in the seat's fixed local frame, even in a reverse shot.
    vec3 tangent=normalize(vec3(seat.z,0.,-seat.x));
    float dir=dot(tangent,right);
    tilt*=dir;side*=dir;
    vec2 shoulder=vec2(side*.175,-.255);
    vec2 hand=shoulder+vec2(sin(tilt*.8)+side*.10*(1.-lift),cos(tilt*.8))*(.10+.50*lift);
    arm=vec4(hand,sin(tilt*1.25+side*.10),cos(tilt*1.25+side*.10));
    vec3 p=seat.xyz+tangent*(swing*sway*.024);
    p.y+=jump*pump*up*(.012+.038*who.y)+(who.y-.5)*.12;
    float d=-(viewMatrix*vec4(p,1.)).z;
    // Fade only seats close to the lens or crossing the sight line to the
    // performer. Test the resting seat, so an arm stroke can't blink a row.
    vec3 ray=seat.xyz-cameraPosition;
    float seen=smoothstep(.68,1.60,length(ray));
    if(enclosed>.5)seen*=1.-smoothstep(16.5,17.8,length(vec2(seat.x,(seat.z-14.)/1.12)));
    if(performer>.5){
      vec2 lane=-cameraPosition.xz;
      float k=dot(ray.xz,lane)/max(.001,dot(lane,lane));
      if(k>0.&&k<1.){
        float offset=length(ray.xz-k*lane);
        float crossFade=1.-smoothstep(.12+.23*k,.29+.48*k,offset);
        float above=seat.y+.56-mix(cameraPosition.y,.22,k);
        float below=mix(cameraPosition.y,2.05,k)-(seat.y-.62);
        seen*=1.-crossFade*smoothstep(-.08,.20,min(above,below));
      }
    }
    // Circle of confusion on the seat's own plane, for the near row and the far tiers.
    float blur=min(.24,aperture*abs(d-focus)/max(.4,focus));
    float dot1=pixel*d;
    soft=max(blur,dot1);size=max(.0135,dot1*.62);
    float reachOut=.72+soft*1.7;
    vec2 c=vec2(position.x*2.*reachOut,mix(-.72-soft,1.10+soft*1.7,position.y+.5));
    q=c;cap=who.x;
    float travelled=smoothstep(0.,.16,spread*1.2-reach);
    vec3 dye=mix(pick(pattern.x,fromA,fromB),pick(pattern.y,toA,toB),travelled);
    // The crest of the colour change passes as a brief brighter line.
    dye*=mix(vec3(1.),vec3(.80,1.06,1.12),who.y*.55)*mix(vec3(1.),vec3(1.10,.94,.88),who.z*.4);
    float edge=travelled*(1.-travelled)*4.;
    float beatGlow=.86+.22*pump*up+.30*roll+.22*hold+.7*edge;
    spill=receive(seat.xyz);
    glow=dye*on*level*beatGlow*(.66+.62*who.x*who.x)*seen*mix(1.,.62,house);
    flame=on*seen;
    shade=seen;
    p+=right*c.x+vec3(0.,c.y,0.);
    gl_Position=seen<=0.?vec4(2.,2.,2.,1.):seatAt(p,0.);
  }`;
 const fragment=`
  uniform vec3 rim,cloth;uniform float house;varying vec3 spill;
  varying vec2 q;varying vec4 arm;varying vec3 glow;varying float soft,size,shade,cap,flame;
  float rod(vec2 p,vec2 a,vec2 b){vec2 e=b-a,w=p-a;return length(w-e*clamp(dot(w,e)/dot(e,e),0.,1.));}
  float box(vec2 p,vec2 b,float r){vec2 e=abs(p)-b+r;return min(max(e.x,e.y),0.)+length(max(e,0.))-r;}
  void main(){
    float bust=cap>.55?.012*sin(q.x*70.):0.;
    float head=length(q*vec2(1.08,.94))-.104-bust*.2;
    if(cap>.72)head=min(head,length(vec2(abs(q.x)-.115,q.y-.035))-.045);
    else if(cap<.2)head=min(head,box(q-vec2(0.,-.10),vec2(.115,.12),.05));
    float body=min(box(q-vec2(0.,-.56),vec2(.215,.36),.13),box(q-vec2(0.,-.15),vec2(.045,.09),.03));
    float side=arm.x<0.?-1.:1.;
    float sleeve=min(rod(q,vec2(side*.17,-.27),arm.xy-arm.zw*.03)-.031,length(q-arm.xy)-.040);
    float sd=min(min(head,body),sleeve);
    float a=(1.-smoothstep(-soft*.85-.002,soft*.85+.002,sd))*shade;
    // Stage light catches the outline from the front. From on stage, the same
    // light falls on their faces and shirts.
    float facing=smoothstep(.05,-.9,dot(normalize(vec2(dFdx(sd),dFdy(sd))+1e-6),vec2(0.,-1.)));
    float outline=smoothstep(-.022-soft,.004,sd)*mix(1.-facing,1.,house)*smoothstep(-.42,-.02,q.y);
    vec3 skin=mix(cloth*(.55+.8*fract(cap*7.3)),cloth*1.5+vec3(.02,.012,.01),1.-smoothstep(-.02,.02,head));
    vec3 tone=mix(rim*outline*.62+rim*.022+vec3(.003,.003,.008),skin*(.45+.55*smoothstep(-.8,.1,q.y))+rim*outline*.10,house);
    // Faces and shirts catch the beam in reverse. From the house the
    // strongest return is from the crowns, shoulders and raised arms.
    float crown=smoothstep(-.18,.055,q.y);
    float trim=smoothstep(-.058-soft,.005,sd);
    float clothGain=.62+.38*fract(cap*17.37);
    tone+=spill*(.24+.22*crown+.45*trim+(.22-.06*crown)*house)*clothGain;
    tone+=glow*.045*house*smoothstep(-.6,.1,q.y);
    // Penlight: a hot core inside a coloured tube, then a small halo.
    vec2 tip=arm.xy+arm.zw*.30;
    float tube=rod(q,arm.xy+arm.zw*.055,tip);
    float r=size+soft;
    float core=1.-smoothstep(size*.35,r*1.25,tube);
    // A defocused lamp spreads the same light over a larger disc.
    float gain=mix(1.,.0135/max(.0135,size*.55+soft*.42),.62);
    float halo=exp(-tube*tube/(r*r*7.+.0016))*.26+exp(-tube*9.)*.045;
    float peak=max(glow.r,max(glow.g,glow.b));
    float along=clamp(dot(q-arm.xy,arm.zw)/.30,0.,1.);
    vec3 hot=mix(glow,vec3(peak),.55)*pow(core,2.4)*(.34+.46*sin(3.1416*along))*(1.-smoothstep(.03,.12,soft));
    vec3 light=(glow*(core*(1.35+.45*along)+halo)+hot)*gain;
    a=max(a*step(.001,shade),core*.55*flame*gain);
    vec3 c=tone*a+light;
    if(a<.003&&peak*halo<.002)discard;
    gl_FragColor=vec4(c,a);
  }`;
 // The dark well the house stands in, with a lit lip where the set ends.
 const pitVertex=nearer+`attribute vec2 place;varying vec2 at;varying float across;
  void main(){at=place;across=position.x;gl_Position=seatAt((modelMatrix*vec4(position,1.)).xyz,.3);}`;
 const pitFragment=`uniform vec3 lip,wash;uniform float power,pulse;varying vec2 at;varying float across;
  void main(){
    float run=.80+.20*sin(across*1.7-pulse*6.283*.25);
    float lamp=exp(-pow((at.x-.05)/.028,2.));
    float spill=exp(-at.x*2.6)*.10+exp(-at.x*.35)*.018;
    vec3 c=vec3(.0045,.0045,.0095)+lip*(lamp*1.15*run+spill)*power+wash*.020*smoothstep(.8,2.4,at.x);
    gl_FragColor=vec4(c,1.);
  }`;
 // The back of an enclosed hall: two balconies with their own small lights, and
 // the follow spots that turn the singer into an outline.
 const wallVertex=nearer+'varying vec3 at;void main(){vec4 p=modelMatrix*vec4(position,1.);at=p.xyz;gl_Position=seatAt(at,.9);}';
 const wallFragment=`uniform vec3 a,b,air,lip;uniform float beat,slow,lit,level,pump,sway;varying vec3 at;
  float hash(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.35);return fract(p.x*p.y);}
  void main(){
    float u=atan(at.x,at.z+6.)*44.,y=at.y;
    vec3 c=vec3(.0035,.0035,.008)+air*(.16*exp(-max(0.,y-1.)*.16)+.018);
    c+=mix(a,b,smoothstep(-16.,16.,u))*lit*level*.030*exp(-max(0.,y-3.)*.28);
    float bay=abs(fract(u/7.)-.5);
    for(int i=0;i<2;i++){
      float base=i==0?7.3:11.1,h=y-base;
      float front=smoothstep(-.02,.03,h+.62)*(1.-smoothstep(-.03,.02,h));
      c=mix(c,vec3(.010,.009,.016)+air*.10,front);
      c+=lip*front*exp(-pow((h+.12)/.045,2.))*(.30+.10*sin(u*.6));
      c+=lip*exp(-pow((h+.46)/.10,2.)-pow(bay*7./.10,2.))*.42;
      float deep=smoothstep(0.,.05,h)*(1.-smoothstep(1.75,2.,h));
      c*=1.-.45*deep;
      float col=floor(u/.58);vec2 cell=vec2(u/.58,h/.50+hash(vec2(col,float(i)))*.9);
      vec2 id=floor(cell);float n=hash(id+float(i)*41.);
      float swing=sin(6.28318*(beat/slow+u*.004)+n*1.4)*.20*sway;
      float bob=pump*pow(.5+.5*cos(6.28318*(beat-n*.2)),1.5)*.16;
      vec2 q=(fract(cell)-vec2(.5+(n-.5)*.7+swing*(fract(cell.y)-.2),.42+bob))*vec2(.62,.50);
      float rod=length(vec2(q.x,max(0.,abs(q.y)-.075)));
      float on=step(1.-lit*.62,fract(n*17.3))*deep*step(id.y,3.);
      vec3 dye=fract(n*31.7)>.5?a:b;
      c+=dye*on*level*(1.25*exp(-rod*rod*1100.)+.12*exp(-rod*rod*90.));
    }
    gl_FragColor=vec4(c,1.);
  }`;
 // Their floor, and the crash barrier in front of the first row: dark panels with
 // a rail that picks up the lip colour. Without it their feet end in mid-air.
 const deckVertex=nearer+`attribute vec2 place;varying vec2 at;
  void main(){at=place;gl_Position=seatAt(position,place.y<0.?.6:-.1);}`;
 const deckFragment=`uniform vec3 lip;varying vec2 at;
  void main(){
    vec3 c=vec3(.0006,.0006,.0015);
    if(at.y>=0.){
      float seam=abs(fract(at.x/1.25)-.5)*1.25;
      c=vec3(.0045,.0045,.0085)*(.75+.25*exp(-at.y*2.))+lip*(.055*exp(-pow((at.y-.035)/.022,2.))+.006*exp(-at.y*4.));
      c*=1.-.55*exp(-pow(seam/.018,2.));
    }
    gl_FragColor=vec4(c,1.);
  }`;
 const spotVertex=nearer+`attribute vec3 lamp;uniform float span;varying vec2 st;
  void main(){st=position.xy;vec4 p=viewMatrix*vec4(lamp,1.);p.xy+=position.xy*span*vec2(1.7,1.);p=projectionMatrix*p;
    vec4 at=seatAt(lamp,.4);p.z=at.z/at.w*p.w;gl_Position=p;}`;
 const spotFragment=`uniform vec3 tone;uniform float power;varying vec2 st;
  void main(){float d=length(st),x=abs(st.x),y=abs(st.y);
    float k=1.5*exp(-d*d*210.)+.42*exp(-d*7.5)+.16*exp(-y*46.-x*3.1);
    k*=1.-smoothstep(.72,1.,max(x,y));
    gl_FragColor=vec4(tone*k*power,1.);}`;
 const rayVertex=nearer+`attribute vec2 side;varying vec2 st;varying float near;
  void main(){st=side;vec4 p=viewMatrix*vec4(position,1.);near=smoothstep(1.2,4.5,-p.z);gl_Position=seatAt(position,.4);}`;
 const rayFragment=`uniform vec3 tone;uniform float power;varying vec2 st;varying float near;
  void main(){float w=1.-st.x*st.x;
    gl_FragColor=vec4(tone*power*w*w*near*(.085+.30*pow(clamp(st.y,0.,1.),2.4)),1.);}`;
 const open=new Set(['shore','kagura','noel']);
 function rearOf(root,scene,plan,veil){
   const group=new T.Group();group.visible=false;root.add(group);
   const add=(g,vs,fs,uniforms,order,glow)=>{
     const m=new T.ShaderMaterial({uniforms:{...uniforms,veil},vertexShader:vs,fragmentShader:fs,side:T.DoubleSide,
       ...(glow?{transparent:true,depthWrite:false,blending:T.AdditiveBlending}:{})});
     m.forceSinglePass=true;
     const o=new T.Mesh(g,m);o.frustumCulled=false;o.renderOrder=order;o.userData.skipBake=true;group.add(o);return o
   };
   const wall={a:{value:V()},b:{value:V()},air:{value:V()},lip:{value:new T.Color(plan.lip||0xffc98a)}};
   for(const k of ['beat','slow','lit','level','pump','sway'])wall[k]={value:0};
   let wallMesh;
   if(!open.has(scene)){
     const g=new T.CylinderGeometry(46,46,34,48,1,true,-1.75,3.5);
     g.translate(0,13,-6);wallMesh=add(g,wallVertex,wallFragment,wall,0)
   }
   // The floor they stand on, so no row ends in mid-air above a lower deck.
   const dp=[],dk=[],di=[],wide=48,front=x=>lipAt(plan,x)+.45;
   const strip=(y0,z0,k0,y1,z1,k1)=>{
     const from=dp.length/3;
     for(let i=0;i<=wide;i++){const x=(i/wide*2-1)*52,z=front(x);dp.push(x,y0,z0??z,x,y1,z1??z);dk.push(x,k0,x,k1);if(i){const q=from+i*2;di.push(q-2,q-1,q,q-1,q+1,q)}}
   };
   // The middle line is where seatAt starts to pull depth in, so no strip bends across it.
   strip(plan.head-.60,null,-1,plan.head-.60,plan.edge+.9,-1);strip(plan.head-.60,plan.edge+.9,-1,plan.head-.60,62,-1);
   if(!plan.pit)strip(plan.head-.36,null,0,plan.head-2.6,null,2.24);
   const deck=new T.BufferGeometry();
   deck.setAttribute('position',new T.Float32BufferAttribute(dp,3));deck.setAttribute('place',new T.Float32BufferAttribute(dk,2));deck.setIndex(di);
   add(deck,deckVertex,deckFragment,{lip:wall.lip},0);
   const lamps=open.has(scene)?[[-9.5,8.6,27],[9.5,8.6,27]]:[[-15,13.4,35],[0,14.6,39],[15,13.4,35]];
   const tone={value:new T.Color(1,.92,.80)},power={value:0},aim=V(0,1.25,0);
   const pos=[],ends=[],pick=[];
   for(const [n,lamp] of lamps.entries())for(const p of [[-1,-1],[1,-1],[1,1],[-1,1]]){pos.push(...p,0);ends.push(...lamp);if(p[0]<0&&p[1]<0)pick.push(n*4,n*4+1,n*4+2,n*4,n*4+2,n*4+3)}
   const star=new T.BufferGeometry();
   star.setAttribute('position',new T.Float32BufferAttribute(pos,3));star.setAttribute('lamp',new T.Float32BufferAttribute(ends,3));star.setIndex(pick);
   const spots=add(star,spotVertex,spotFragment,{tone,power,span:{value:7.5}},4.2,true);
   const rp=[],rs=[],ri=[];
   for(const lamp of lamps){
     const from=V(...lamp),dir=aim.clone().sub(from),side=V(dir.z,0,-dir.x).normalize();
     const at=rp.length/3;
     for(let j=0;j<=8;j++){
       const u=j/8,c=from.clone().addScaledVector(dir,u*1.02),w=.12+.78*u;
       for(const s of [-1,1]){const p=c.clone().addScaledVector(side,s*w);rp.push(p.x,p.y,p.z);rs.push(s,1-u)}
       if(j){const q=at+j*2;ri.push(q-2,q-1,q,q-1,q+1,q)}
     }
   }
   const rays=new T.BufferGeometry();
   rays.setAttribute('position',new T.Float32BufferAttribute(rp,3));rays.setAttribute('side',new T.Float32BufferAttribute(rs,2));rays.setIndex(ri);
   const shafts=add(rays,rayVertex,rayFragment,{tone,power},4.1,true);
   return {pose(t,s,on,u,enclosed){
     group.visible=on||enclosed;
     spots.visible=shafts.visible=on;
     if(wallMesh)wallMesh.visible=!enclosed;
     if(!on)return;
     for(const k of ['beat','slow','lit','level','pump','sway'])wall[k].value=u[k].value;
     wall.a.value.copy(u.toA.value);wall.b.value.copy(u.toB.value);wall.air.value.copy(u.rim.value).multiplyScalar(.34);
     power.value=.52+.48*(s.follow??1)
   }}
 }
 // Minimal styles, fewer effects and an empty atmosphere all leave the house dark.
 const wanted=()=>!quickTweaks.lessFx&&opts.fx>0&&opts.style!=='minimal'&&opts.atmosphere!=='off';
 // Where the programme turns round: the opening, one refrain and the farewell.
 function house(kind,s,sign,index){
   const duration=s.end-s.start,at=(ms,...v)=>({at:ms,v});
   // Let the hall travel around the performer without panning across their back.
   const keys=kind==='open'?[at(0,2.80,1.30,8*sign,4,3.55,0,0),at(1000,3.95,1.62,-6*sign,18,3.95,0,0)]:
     kind==='farewell'?[at(0,2.95,1.34,-7*sign,7,3.55,0,0),at(1000,4.10,1.76,5*sign,19,3.95,0,0)]:
     [at(0,3.20,1.36,-12*sign,10,3.7,0,-1.6*sign),at(1000,3.70,1.52,10*sign,16,3.95,0,1.2*sign)];
   return {choice:'houseView',name:'台上看觀眾席',house:true,keys,seconds:duration,curve:'ease',after:'hold',
     cueClock:{start:s.start,duration},aperture:1.1,edited:false}
 }
 function direct(list,isAuto){
   if(!halls[track.world.scene]||quickTweaks.steady||quickTweaks.moreSinger||!wanted()||
      typeof activeStylePersonality==='function'&&activeStylePersonality().key==='minimal'||
      opts.roam==='fixed'||typeof locks!=='undefined'&&locks[opts.frame])return;
   motionNames.houseView='台上看觀眾席';
   // A freeze reads from the audience side too. Keep patterned beams
   // and long lens moves on their designed viewing axis.
   const free=s=>s&&isAuto(s)&&!s.rig.headline&&(!s.rig.formation||s.rig.formation==='strobeFreeze')&&
     !s.split1x3&&!s.linkedMotion&&!s.cueEdit?.key&&directorRuleFor(s.section).shotPool.includes('vistas')&&
     (!s.specialMove||s.specialMove==='emptyStage'||s.specialMove==='venueWide');
   const taken=[];
   const turn=(s,kind)=>{
     if(!s)return;
     const i=list.indexOf(s),sign=(track.world.seed>>>taken.length)&1?1:-1;
     s.rig=house(kind,s,sign,i);s.role='vistas';s.specialMove='houseView';
     s.emptyStage=false;s.venueShot=true;s.key=null;taken.push(i)
   };
   const near=s=>taken.some(i=>Math.abs(list[i].start-s.start)<16);
   // Preserve the song's selected stage or singer introduction most of the
   // time. A reverse angle is one possible opening, not the house default.
   const first=list[0],reverse=((track.world.seed^(typeof showSeed==='number'?showSeed:0))&3)===3;
   if(reverse&&first&&first.section==='intro'&&first.end-first.start>=3.2&&free(first))turn(first,'open');
   const refrains=list.filter(s=>s.section==='chorus'),groups=[...new Set(refrains.map(s=>s.arc?.partObj))];
   // Leave the last refrain to the wide lenses in the house when there are three.
   for(const part of groups.length>2?[groups.at(-2),groups.at(-1)]:groups.slice().reverse()){
     const inside=refrains.filter(s=>s.arc?.partObj===part);
     const s=inside.slice(1).filter(s=>free(s)&&s.end-s.start>=2.6&&['vistas','figures'].includes(s.role)&&!near(s)).at(-1);
     if(s){turn(s,'refrain');break}
   }
   // Never the closing frame: the song ends on the singer's face, not their back.
   const last=list.filter((s,i)=>s.section==='outro'&&i<list.length-1&&free(s)&&s.end-s.start>=3.6&&!near(s));
   const close=last.find(s=>s.role==='vistas');
   if(close&&globalThis.ShotPlanner?.feature('houseView',list.indexOf(close),close.start)!==false)turn(close,'farewell');
   globalThis.LiveHall?.direct(list,isAuto)
 }
 function build(root,scene,random,lite){
   const plan=halls[scene];
   if(!plan)return null;
   const list=seats(plan,random,lite,open.has(scene)),far=Math.max(...list.map(s=>Math.hypot(s[0]*.8,s[2]-4)));
   const sheetGeo=new T.PlaneGeometry(1,1),group=new T.Group();
   const who=list.map(()=>[random(),random(),random(),random()]);
   // Alpha needs painter's order. The two sorts serve lenses in the house and on stage.
   const order=list.map((s,i)=>i).sort((a,b)=>list[a][2]-list[b][2]);
   const geometry=ids=>{
     const g=new T.InstancedBufferGeometry();
     g.setIndex(sheetGeo.index);g.setAttribute('position',sheetGeo.attributes.position);g.instanceCount=ids.length;
     g.setAttribute('seat',new T.InstancedBufferAttribute(Float32Array.from(ids.flatMap(i=>[list[i][0],list[i][1],list[i][2],list[i][3]])),4));
     g.setAttribute('who',new T.InstancedBufferAttribute(Float32Array.from(ids.flatMap(i=>who[i])),4));
     return g
   };
   const u={};
   for(const k of ['beat','slow','lit','raise','sway','pump','hold','jump','level','wave','spread','pixel','focus','aperture','house','performer'])u[k]={value:0};
   u.far={value:far};u.veil={value:1e6};u.enclosed={value:0};
   for(const k of ['fromA','fromB','toA','toB','rim','cloth'])u[k]={value:V()};
   u.pattern={value:new T.Vector2()};
   const material=new T.ShaderMaterial({uniforms:u,vertexShader:vertex,fragmentShader:fragment,transparent:true,depthWrite:false,premultipliedAlpha:true,side:T.DoubleSide});
   material.forceSinglePass=true;
   const front=geometry(order),back=geometry(order.slice().reverse());
   const people=new T.Mesh(front,material);people.frustumCulled=false;people.userData.skipBake=true;group.add(people);
   const pu={lip:{value:new T.Color(plan.lip||0)},wash:{value:V()},power:{value:1},pulse:{value:0},veil:u.veil};
   let pit;
   if(plan.pit){
     const rows=[0,.12,.6,2.4,60],cols=40,half=46,pos=[],place=[],index=[];
     for(let j=0;j<rows.length;j++)for(let i=0;i<=cols;i++){
       const x=(i/cols*2-1)*half;
       pos.push(x,.014,lipAt(plan,x)+rows[j]);place.push(rows[j],i)
     }
     for(let j=0;j<rows.length-1;j++)for(let i=0;i<cols;i++){const a=j*(cols+1)+i,b=a+cols+1;index.push(a,b,a+1,a+1,b,b+1)}
     const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('place',new T.Float32BufferAttribute(place,2));g.setIndex(index);
     const well=new T.Mesh(g,new T.ShaderMaterial({uniforms:pu,vertexShader:pitVertex,fragmentShader:pitFragment,side:T.DoubleSide}));
     well.frustumCulled=false;well.renderOrder=3;group.add(well);pit=well
   }
   root.add(group);
   const rear=rearOf(group,scene,plan,u.veil);
   const hall=globalThis.LiveHall?.build(root,scene,u,T);
   const light=audienceWash(root,group,plan,u);
   function update(t,a){
     const cue=singerLighting.cue,talk=!!frameLook?.talk;
     const show=scene!=='studio'&&(talk||!!cue&&wanted());
     group.visible=show;
     light?.(show?cue:null,talk);
     if(!show){hall?.update(cue,false,talk);return}
     const s=sample(t,cue?.energy??a.energy??0,talk,cue),beat=score().beat,from=s.from||{act:s,a:s.a,b:s.b};
     u.beat.value=(t-(track.zero||0))/beat;u.slow.value=s.slow;
     for(const k of keys)if(k!=='pattern')u[k].value=s[k];
     u.wave.value=s.wave;u.spread.value=s.spread;
     u.fromA.value.fromArray(from.a);u.fromB.value.fromArray(from.b);u.toA.value.fromArray(s.a);u.toB.value.fromArray(s.b);
     u.pattern.value.set(from.act.pattern,s.pattern);
     const behind=!!a.house;
     // From on stage every lamp and beam hangs between the lens and the house.
     people.geometry=behind?back:front;people.renderOrder=behind?2.6:12;
     if(pit){pit.renderOrder=behind?2.5:3;pit.material.depthWrite=!behind}
     u.house.value=+behind;u.veil.value=behind&&plan.clear?plan.edge+.3:1e6;
     u.performer.value=+!a.emptyStage;
     u.enclosed.value=hall?.update(cue,true,talk)?1:0;
     if(rear)rear.pose(t,s,behind,u,!!u.enclosed.value);
     u.pixel.value=2*Math.tan(lens.fov*rad/2)/image.height;
     u.focus.value=a.focusDist>0?a.focusDist:a.d;
     u.aperture.value=behind?.028:.017;
     const l=cue?.rimLeft||[.2,.3,.5],r=cue?.rimRight||l,gain=cue?.master??.5;
     u.rim.value.set(l[0]+r[0],l[1]+r[1],l[2]+r[2]).multiplyScalar(.30*(.45+.55*gain));
     u.cloth.value.copy(u.rim.value).multiplyScalar(.12);
     pu.power.value=.5+.5*gain;pu.pulse.value=u.beat.value;
     pu.wash.value.copy(u.toA.value).multiplyScalar(s.lit*s.level)
   }
   // Follow spots behind the audience leave only the edge of the singer. The real
   // back of a 3D performer keeps enough light to read the hair and the costume.
   // How much of a real back is lit: none leaves the outline.
   function backlight(l,real=0){
     l.dark.value=.965-.545*real;
     const c=u.rim.value;
     l.lowTint.value.set(.62,.66,.92);
     // Warm lamp on one shoulder, the stage colour on the other.
     l.left.value.set(1.10+c.x*.5,1+c.y*.5,.84+c.z*.5);
     l.right.value.set(.16+c.x*3.4,.16+c.y*3.4,.20+c.z*3.4)
   }
   // The isolated stage fitting room has no song clock or programme camera.
   function preview(t,cam){
     u.beat.value=t*1.82;u.slow.value=t*.42;u.raise.value=.8;u.lit.value=.9;
     u.sway.value=.6;u.pump.value=.2;u.spread.value=1;u.level.value=.85;
     u.pixel.value=2*Math.tan(cam.fov*Math.PI/360)/495;
     u.focus.value=cam.position.length();u.aperture.value=.012;
     u.rim.value.set(.16,.14,.26);u.cloth.value.set(.014,.01,.025);
     u.fromA.value.copy(u.toA.value.set(.16,.45,1));u.fromB.value.copy(u.toB.value.set(1,.16,.42));
     if(u.enclosed)u.enclosed.value=hall?.update({master:.6},true,false)?1:0;
     const behind=cam.position.z<0;
     people.geometry=behind?back:front;u.house.value=+behind
   }
   return {group,update,preview,plan,backlight,indoors:!open.has(scene),dispose(){hall?.dispose();front.dispose();back.dispose();sheetGeo.dispose()}}
 }
 return {build,direct,score,sample,halls,house}
})();
