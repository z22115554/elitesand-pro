'use strict';
// TIDAL / C-Show. The imported geometry is in the source camera's metre scale.
// Move the top of the island under the performer's feet before scaling the set.
// The model is grouped by finish. Calculate rigid vertex ownership off air,
// including the actual lens caps used to check the moving heads. The stage
// builder consumes only complete bindings, never a partially prepared rig.
const tidalHeads=(()=>{
 const movingSteel=name=>name==='Dark steel'||name==='Pale brass'||name==='Carbon';
 let spec;
 function layout(){
   if(spec?.source===tidalOptics)return spec;
   const scale=.68,offset=new THREE.Vector3(0,-.34,-2);
   const lamps=tidalOptics.map(([,,x,y,z,dx,dy,dz])=>{
     const point=new THREE.Vector3(x,y,z).add(offset).multiplyScalar(scale);
     const axis=new THREE.Vector3(dx,dy,dz).normalize();
     return {point,axis,pivot:point.clone().addScaledVector(axis,-.195*scale),pan0:Math.atan2(axis.x,axis.z)}
   });
   const pivots=lamps.map(l=>l.pivot.clone().divideScalar(scale).sub(offset));
   // Test only nearby yokes, preserving the authored order on overlaps.
   const columns=new Map();
   for(const [i,p] of pivots.entries()){
     for(let x=Math.floor(p.x-.501);x<=Math.floor(p.x+.501);x++){
       if(!columns.has(x))columns.set(x,[]);
       columns.get(x).push(i)
     }
   }
   return spec={source:tidalOptics,scale,offset,lamps,pivots,columns}
 }
 const finPlanes=[-.125,-.103,-.062,-.040,0,.022,.064,.086]; // four 22 mm fins along the authored barrel
 StageMesh.bind('tidal',function* ({geometry,name}){
   if(!movingSteel(name)&&(name.startsWith('Beam')||name.startsWith('Polar')||name.startsWith('Eclipse')||
      name.startsWith('Midnight')||name==='Gold chord'||Number(name.split('Swatch ')[1])))return;
   const T=THREE,V=(...p)=>new T.Vector3(...p);
   const {pivots,lamps,columns}=layout(),floor=Math.floor;
   const caps=name==='Ice diode'?geometry.userData.caps=lamps.map(()=>({centre:V(),normal:V(),n:0})):null;
   const p=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
   const index=new Float32Array(p.count).fill(-1),pin=new Float32Array(p.count*2),v=V(),n=V();
   for(let j=0;j<p.count;j++){
     if(j&&!(j%1024))yield;
     v.fromBufferAttribute(p,j);
     const candidates=columns.get(floor(v.x));
     if(!candidates)continue;
     for(const i of candidates){
       const r2=pivots[i].distanceToSquared(v);
       if(r2>.501*.501)continue;
       // -1 is fixed. More negative indices are the yaw-only fork and axle
       // caps. The steel plinth and the truss never move.
       let fork=false;
       if(name==='Carbon'){
         const axial=v.sub(pivots[i]).dot(lamps[i].axis);
         fork=r2>.234*.234||!finPlanes.some(z=>Math.abs(axial-z)<.00001)
       }else if(name==='Pale brass'){
         fork=r2<.284*.284||r2>.31*.31;
         if(r2<.284*.284){
           // Carry the hidden end of each brass pin through the yoke into the barrel.
           const yaw=lamps[i].pan0,x=Math.cos(yaw),z=-Math.sin(yaw);
           const side=Math.sign((v.x-pivots[i].x)*x+(v.z-pivots[i].z)*z);
           pin[2*j]=-.095*side*x;pin[2*j+1]=-.095*side*z
         }
       }else if(r2>.31*.31)break;
       if(caps&&r2<.267*.267&&n.fromBufferAttribute(normal,j).dot(lamps[i].axis)>.999){
         const cap=caps[i];cap.centre.add(v);cap.normal.add(n);cap.n++
       }
       index[j]=fork?-2-i:i;
       break
     }
   }
   geometry.setAttribute('headNo',new T.BufferAttribute(index,1));
   geometry.setAttribute('spindle',new T.BufferAttribute(pin,2))
 });
 return {movingSteel,layout}
})();
LiveStages.add('tidal',k=>{
 const {T,root,U,V,Q,Y,shader,place,mood,hooks,rgb,glowGroup}=k;
 const {scale,offset,pivots,lamps:layout}=tidalHeads.layout();
 const vScale=V(scale,scale,scale),origin=offset.clone().multiplyScalar(scale);
 mood(0x536ba8,0x8eaefa,0x030516,V(-4,9,4));
 const sky=U.skylight.value,key=U.keylight.value,air=U.atmospheric.value;
 const house={sky:sky.clone(),key:key.clone(),air:air.clone()};
 const labels=['左地燈','右地燈','左頂燈','右頂燈','中央追光','月蝕環','側屏','台階','觀眾席'];
 // Audience-facing ports along the downstage grille and the two
 // cylindrical diode stacks. Metres after the export scale and offset.
 root.userData.houseRail=[[3.22,.13,.56],[5.75,.13,.56],[7.43,.13,.56],[9.59,1.38,.37],[9.59,3.16,.37]];
 const gain=root.userData.lampGains=labels.map(()=>1);
 root.userData.lightLabels=labels;
 const zones={value:new Float32Array(gain)},blackout={value:0};
 const bank={zones,blackout,goldWalk:{value:-1},scripted:{value:0},beamMode:{value:0},lunar:{value:0},
   gelL:{value:V()},gelR:{value:V()},gelBack:{value:V()}};
 // Keep the existing trim/mute circuits in series with the arena group masters.
 // Only the island enamel, LED processors and audience need these uniforms.
 const goboModes=['off','iris','spokes','shards','rings'];
 const projection={value:new T.Vector4()},shell={value:new T.Vector4(1,1,1,-1)};
 const surfaces={shell},floorFX={shell,projection,wheel:{value:0}};
 const surfaceHeader='uniform vec4 shell;\n'; // deck, centre, side, audience wave
 // All seven native LED surfaces share the same media clock. Their brightness
 // remains linked to the original two dimmer circuits, including manual mutes.
 const video={vjMap:{value:null},vjLevel:{value:new T.Vector2()},vjFilter:{value:V()}};
 const vj=`uniform sampler2D vjMap;uniform vec2 vjLevel;uniform vec3 vjFilter;
 vec3 programme(vec2 uv){
   vec3 image=texture2D(vjMap,uv).rgb;
   // The two laser blackouts use a narrow gel on the LED dimmer. Preserve
   // the underlying media and palette clock right through the blackout.
   if(vjFilter.b>0.)return vjFilter*max(image.r,max(image.g,image.b));
   return image;
 }
 `;
 const header=`uniform float zones[9],goldWalk,blackout,scripted,beamMode,lunar;
 uniform vec3 gelL,gelR,gelBack;
 // Preserve the luminance patterns authored into the LED mesh and silk.
 vec3 dye(vec3 c){
   vec3 tint=mix(gelL,gelR,smoothstep(-1.8,1.8,worldP.x));
   return mix(c,tint*max(c.r,max(c.g,c.b)),scripted);
 }
 vec3 shade(vec3 c){return mix(c,gelBack*max(c.r,max(c.g,c.b)),scripted);}
 vec3 gel(vec3 c){return mix(c,vec3(1.24,.092,.075)*max(c.r,max(c.g,c.b)),blackout);}
 vec3 original(){return (worldP-vec3(0.,-.2312,-1.36))/.68;}
 float master(){return max(0.,showLight)*(.94+.095*level);}
 `;
 function finish(frag,extra={},opt={}){
   return shader(header+frag,{...bank,...extra},opt)
 }
 const add={transparent:true,depthWrite:false,blending:T.AdditiveBlending};
 // Light lenses, haze and projected footprints use one world-space axis per head.
 // The export's optical marker is recessed 50 mm behind the glass.
 const counts=[0,0,0,0,0],throwToGlass=.245*scale;
 const pan=d=>Math.atan2(d.x,d.z),tilt=d=>Math.atan2(-d.y,Math.hypot(d.x,d.z));
 const lamps=tidalOptics.map(([id,hex,x,y,z,dx,dy,dz,r,h],i)=>{
   const floor=id.startsWith('Floor'),zone=id==='Grid C'?4:(floor?0:2)+(x>0?1:0);
   const {point,axis,pivot,pan0}=layout[i],lane=counts[zone]++;
   // The rectangular ballast is narrower than the sweep of the yoke. A thin
   // circular bearing seats both arms even when they turn across the short edge.
   k.drum(pivot.x,pivot.y+(floor?-1:1)*.298*scale,pivot.z,.336*scale,.052*scale,0x2c364b,1,32);
   const l={id,base:rgb(hex).toArray(),zone,lane:zone===4?10:lane,floor,followSource:zone===4,
     origin:point.clone(),point,pivot,dir:axis.clone(),axis,power:0,color:rgb(hex).toArray(),
     pan0,unpose:Q(tilt(axis),pan0).invert(),
     baseAim:point.clone().addScaledVector(axis,floor?(h||10.4)*scale:-point.y/axis.y),
     radius:(r||.66)*scale,length:(h||10.4)*scale,shaft:!!r,phase:Math.abs(x)*.72,aim:V()};
   k.stageBeams.push(l);
   return l
 });
 const down=lamps.filter(l=>!l.floor);
 const projector=down.find(l=>l.followSource);
 const targets={value:down.map(()=>new T.Vector4())},tones={value:down.map(()=>V())},rays={value:down.map(l=>l.dir)};
 // The export batches all 39 heads by finish. Bind the existing glass, barrel,
 // trim and cooling fins to the yokes once. Positions, faces and the rig stay intact.
 const headPose={value:lamps.map(()=>new T.Matrix4())},headLight={value:lamps.map(()=>V())},directed={value:0};
 const yokePose={value:pivots.map(p=>new T.Vector4(p.x,p.z,1,0))};
 // Sample the front caps in the original mesh. Diagnostics read these through
 // the actual shader transforms, independently of the commanded beam axis.
 const caps=lamps.map((l,i)=>{
   const cap={centre:V(),normal:V(),n:0};
   l.fixturePose=()=>({
     origin:cap.centre.clone().multiplyScalar(1/cap.n).applyMatrix4(headPose.value[i]).add(offset).multiplyScalar(scale),
     dir:cap.normal.clone().transformDirection(headPose.value[i])
   });
   return cap
 });
 function animateHeads(material,glass){
   material.uniforms.headPose=headPose;
   material.uniforms.yokePose=yokePose;
   if(glass)Object.assign(material.uniforms,{headLight,directed});
   material.vertexShader=`attribute float headNo;attribute vec2 spindle;uniform mat4 headPose[${lamps.length}];uniform vec4 yokePose[${lamps.length}];
     ${glass?`uniform vec3 headLight[${lamps.length}];uniform float directed;varying vec4 glassLight;`:''}
   `+material.vertexShader.replace('worldP=(m*vec4(v,1.)).xyz;',`
     ${glass?'glassLight=vec4(0.);':''}
     if(headNo>=0.){
       int i=int(headNo);
       v=(headPose[i]*vec4(v,1.)).xyz;
       norm=mat3(headPose[i])*norm;
       ${glass?'glassLight=vec4(headLight[i],directed);':''}
     }else if(headNo< -1.){
       vec4 yoke=yokePose[int(-headNo)-2];
       mat2 yaw=mat2(yoke.z,-yoke.w,yoke.w,yoke.z);
       v.xz=yoke.xy+yaw*(v.xz+spindle-yoke.xy);
       norm.xz=yaw*norm.xz;
     }
     worldP=(m*vec4(v,1.)).xyz;
   `)
 }
 // The six brightest washes are also applied to the singer by theatre.js.
 const keys=['Grid C','Grid L · 01','Grid R · 01','Grid L · 04','Grid R · 04','Grid L · 02'].map(id=>lamps.find(l=>l.id===id));
 const shafts=new T.InstancedMesh(new T.CylinderGeometry(1,.065,1,24,1,true).translate(0,.5,0),
  finish(HazeWall.clear+`void main(){
    float t=st.y;
    vec3 E=normalize(cameraPosition-worldP);
    float core=pow(sat(abs(dot(E,normalize(norm)))),2.3);
    float a=(.07+.93*core)*(.24+.76*exp(-t*5.3))*(1.-smoothstep(.56,1.,t));
    if(beamMode>0.){
      // Narrow white shutters or a softer, wider column for the chase.
      float d2=1.-sat(sq(dot(E,normalize(norm))));
      float profile=beamMode>.5?.69*(1.-smoothstep(.19,.29,d2))+.51*exp(-d2*4.4):
        .87*exp(-d2*3.4)+.26*(1.-smoothstep(.12,.74,d2));
      a=profile*(.93-.53*t)*(1.-smoothstep(.76,1.,t));
    }
    float veil=.9+.16*noise(vec2(worldP.y*2.+sec*.27,worldP.x*.76+worldP.z*.53));
    gl_FragColor=vec4(ink*a*veil*hazeClear(worldP)*hazeSmoke(worldP)*smoothstep(.4,5.2,distance(cameraPosition,worldP)),1.);
  }`,HazeWall.uniforms, {...add,side:T.FrontSide}),lamps.length);
 // In beam mode keep the near aperture at the diameter of the actual lens.
 shafts.material.vertexShader='uniform float beamMode;\n'+shafts.material.vertexShader.replace('vec3 v=position;',`
   vec3 v=position;
   if(beamMode>0.)v.xz=normalize(v.xz)*mix(beamMode>.5?.64:.37,1.,uv.y);
 `);
 const glows=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`varying vec3 col; varying vec2 pt;
    void main(){
      vec3 o=instanceMatrix[3].xyz,axis=instanceMatrix[2].xyz;
      vec3 eye=normalize(cameraPosition-o);
      vec3 right=normalize(cross(abs(axis.y)>.999?vec3(0.,0.,1.):vec3(0.,1.,0.),axis));
      vec3 point=o+axis*.002+(right*position.x+cross(axis,right)*position.y)*instanceMatrix[0].x;
      pt=position.xy*2.;col=instanceColor*smoothstep(-.1,.48,dot(eye,axis));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);}`,
   fragmentShader:`varying vec3 col;varying vec2 pt;
    void main(){float d=dot(pt,pt);
      float haze=exp(-d*5.6)*.14+exp(-d*34.)*.32+exp(-d*120.)*.72;
      gl_FragColor=vec4(col*(haze+.052*exp(-abs(pt.y)*82.-d*4.)),1.);}`
 }),lamps.length);
 for(const mesh of [shafts,glows]){
   // Create instanceColor before Three compiles the stage, not on first light.
   mesh.setColorAt(0,new T.Color(0));
   glowGroup.add(mesh);mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
 }
 glows.renderOrder=5;shafts.renderOrder=3;
 const matrix=new T.Matrix4(),q=Q(),size=V(),tint=new T.Color(),tmp=V();
 const angles=new T.Euler(0,0,0,'YXZ');
 // All three looks use the original lanes numbered from the centre out.
 // Directions are set before the shared yoke, lens, shaft and footprint pass.
 function formation(effect,l,level,out){
   const {floor,pivot,lane,followSource}=l,side=Math.sign(pivot.x);
   if(effect==='whiteMatrix'){
     if(floor){
       out.set(side*1.7,6.,.52).add(pivot);
       if(lane>3)return 0
     }else if(followSource||lane<3)out.set(pivot.x,0,pivot.z);
     else{
       if(lane>6)return 0;
       out.set(side*(6.6+1.22*(lane-3)),0,.73)
     }
   }else if(effect==='eclipsePillars'){
     if(!floor||lane>3)return 0;
     out.set(side*2.1,6.,.45).add(pivot)
   }else if(effect==='magentaOutro'){
     if(!floor||lane>1)return 0;
     out.set(-pivot.x*.06,.22,1.).add(pivot)
   }
   return level
 }
 hooks.push((t,en,c)=>{
   const score=c?.choreo,ld=c?.ld,effect=ld?.effect,hard=!!ld?.hard;
   const focusBeams=ld?.formation&&!['poolWaltz','goldSteps'].includes(effect);
   const arena=c?.arena,overhead=arena?.overhead??1,front=arena?.front??1;
   const wings=arena?.wings??1,screen=arena?.screen??1,steps=arena?.deck??1;
   const stencil=arena?goboModes.indexOf(arena.gobo):0;
   const iris=stencil>0?(arena.goboPower??1):0;
   const focus=Math.min(1,iris*4),wheel=focus*focus*(3-2*focus);
   floorFX.wheel.value=.123*t+.029*Math.sin((arena?.phase??0)*Math.PI*2);
   shell.value.set(steps,screen,wings,arena?.wave??-1);
   const matrixWhite=effect==='whiteMatrix',pillars=effect==='eclipsePillars',dots=effect==='magentaOutro';
   const blades=effect==='emeraldBlades',blackoutSet=effect==='iceLattice'||blades;
   bank.goldWalk.value=effect==='goldSteps'?ld.formation.rise:-1;
   const chase=effect==='checkerBeat'||effect==='rippleChase',rhythm=chase||effect==='layerBuild';
   zones.value.set(gain);blackout.value=blackoutSet||dots?0:c?.dark??0;
   bank.scripted.value=ld?1:0;bank.beamMode.value=hard?1:rhythm||focusBeams?.5:0;bank.lunar.value=+pillars;
   if(ld){
     bank.gelL.value.fromArray(ld.left);bank.gelR.value.fromArray(ld.right);
     bank.gelBack.value.fromArray(ld.back);
     if(matrixWhite){
       bank.gelL.value.setScalar(1);bank.gelR.value.setScalar(1);bank.gelBack.value.setScalar(.07)
     }
     // The metal finish samples the house lights as well as the projected pools.
     // Remove the baked blue ambience when the cue calls for a different wash.
     sky.copy(bank.gelL.value).add(bank.gelR.value).multiplyScalar(.25).addScaledVector(bank.gelBack.value,.44).addScalar(.07);
     if(dots)sky.set(.39,.045,.38);
     else if(blackoutSet)sky.set(.08,.16,.22);
     key.copy(sky).multiplyScalar(1.29);air.copy(sky).multiplyScalar(.051)
   }else{
     sky.copy(house.sky);key.copy(house.key);air.copy(house.air)
   }
   if(arena){
     // Light the ironwork by spill from the active banks instead of carrying
     // a constant wash through a blackout. Recomputed for every PGM/PVW draw.
     const bounce=.32*steps+.28*overhead+.19*front+.12*wings+.09*screen;
     sky.multiplyScalar(bounce);
     key.multiplyScalar(.48*overhead+.34*front+.18*steps);
     air.multiplyScalar(.5*bounce+.5*screen)
   }
   directed.value=score?1:0;
   if(score){
     zones.value.fill(0,0,5);
     const trim=dots?0:blackoutSet?.045:matrixWhite?.12:pillars?.21:chase?.36:1;
     for(let j=5;j<9;j++)zones.value[j]*=score.outerDim*(j===5&&pillars?1.46:trim)
   }else if(c){
     zones.value[6]*=.61+.38*c.drive;
     zones.value[7]*=.67+.26*c.drive+.15*c.hit;
     zones.value[8]*=.58+.31*c.drive+.16*c.hit;
   }
   zones.value[5]*=screen;
   zones.value[6]*=wings;
   zones.value[7]*=steps;
   zones.value[8]*=arena?.crowd??1;
   const feed=window.LiveVJ?.feed(t,c);
   video.vjMap.value=feed;
   const manualWall=feed&&typeof frameLook!=='undefined'&&window.LiveVJ.allModes.includes(frameLook?.wc);
   if(feed&&(!dots||manualWall)){
     const trim=blackoutSet?(blades?1.11:1.38):matrixWhite?.21:pillars?.71:chase?.64:
       c.dark>.1?.46:.9;
     const level=trim*(manualWall?Math.max(.85,score?.outerDim??1):score?.outerDim??1);
     if(blackoutSet){
       zones.value[5]*=blades?7:4;
       if(blades)video.vjFilter.value.set(.06,.76,.61);
       else video.vjFilter.value.set(.57,.86,1)
     }else video.vjFilter.value.setScalar(0);
     video.vjLevel.value.set(gain[5]*level*screen,gain[6]*level*wings)
   }else video.vjLevel.value.set(0,0);
   // The chord shader discards every fragment when side-screen video
   // is present. Cull that material before sending its triangles.
   if(typeof program60!=='undefined'&&program60)chords.visible=!(video.vjLevel.value.y>0);
   const light=U.showLight.value;
   const glow=score?1:.96+.09*Math.sin(.95*t)+.14*en;
   // Seen from on stage, the full house replaces the loose lights at the lip.
   crowd.visible=lens.position.z>0;
   for(const [i,l] of lamps.entries()){
     const {origin:o,pivot,axis,dir,zone,phase,floor}=l;
     Object.assign(l.color,l.base);if(c)c.color(l.color,pivot.x,floor);
     let level;
     if(score){
       level=StageFixtures.sample(l,c,tmp);
       if(ld){
         // The coda has its own fade. Do not multiply it by the tail envelope again.
         if(dots)level=c.master>0?ld.envelope*1.1/c.master*(c.masterTrim??1):0;
         level=formation(effect,l,level,tmp)
       }
       // A selected stencil uses the real Grid C aperture. It stays centred on
       // the island instead of following the adjacent fixtures' pan sweeps.
       // The dedicated follow drive and authored dark cues still have priority.
       if(l===projector&&iris>0){
         // Do not disturb the locked motor angles of a held bridge or hit.
         if(score.mode!=='bridge'&&score.mode!=='pre_chorus'&&!hard)tmp.multiplyScalar(1-wheel);
         if(!effect||arena.goboManual||score.follow>0)level=Math.max(level,iris*.66)
       }
       if(!l.followSource)level*=floor?front:overhead;
       // Grid C lends its aperture to the dedicated follow spot. Never project two overlapping cones.
       if(l.followSource&&score.follow>0){tmp.fromArray(score.target);level*=1-score.follow}
       dir.copy(tmp).sub(pivot).normalize();
       if(!dots)zones.value[zone]+=gain[zone]*level/counts[zone]
     }else{
       const clock=c?c.phase*1.38:t*.52;
       const sweep=Math.sin(clock+phase)*.067*(c?.spread??1),breath=.89+.11*Math.cos(t*1.14+phase);
       dir.copy(axis);dir.x+=(pivot.x<0?-1:1)*sweep*(zone===4?.28:1);dir.z+=.049*(c?.spread??1)*Math.cos(.91*clock+phase);
       dir.normalize();
       level=glow*breath*(c&&zone!==4?c.group(Math.round(Math.abs(o.x)*1.46)):1)
     }
     const yaw=pan(dir),delta=yaw-l.pan0;
     yokePose.value[i].z=Math.cos(delta);yokePose.value[i].w=Math.sin(delta);
     const pose=headPose.value[i];
     q.setFromEuler(angles.set(tilt(dir),yaw,0)).multiply(l.unpose);
     pose.makeRotationFromQuaternion(q);
     tmp.copy(pivots[i]).applyMatrix4(pose);
     pose.setPosition(tmp.subVectors(pivots[i],tmp));
     o.copy(pivot).addScaledVector(dir,throwToGlass);
     const reach=floor?l.length:o.y/Math.max(.05,-dir.y);
     l.aim.copy(o).addScaledVector(dir,reach);
     const power=gain[zone]*light*level;
     l.power=power*(floor?.075:.115);
     const glass=headLight.value[i].fromArray(l.color).multiplyScalar(power);
     if(l.followSource&&score?.follow>0){
       const spot=LiveStageDefaults.lighting.performer;
       const brightness=c.master>0?Math.min(1.18,light/c.master)*(c.masterTrim??1):0;
       glass.addScaledVector(tmp.fromArray(spot.followColour),score.follow*gain[4]*brightness*(1-c.dark))
     }
     q.setFromUnitVectors(Y,dir);
     const open=l===projector?wheel:0;
     l.footprint=(1-open)*(effect==='poolWaltz'?.72:hard?.114:rhythm?.19:l.radius)+open*2.14;
     const radius=(1-open)*(effect==='poolWaltz'?.72:hard?.212:rhythm||focusBeams?.31:l.radius)+open*2.14;
     matrix.compose(o,q,size.set(radius,reach,radius));shafts.setMatrixAt(i,matrix);
     const beamMix=c?c.haze*(c.fx===0?.48:c.fx===1?.89:1.22):1;
     const shaft=l.shaft?(floor?.72:.86):c?.fx===2?.31:.07;
     const scatter=effect==='poolWaltz'?.47*beamMix:focusBeams?.57*beamMix:dots?0:hard?(pillars?.94:.66)*(c.hazeTrim??1):rhythm?.91*(c.hazeTrim??1):blades?1.47*beamMix:shaft*beamMix;
     tint.fromArray(l.color).multiplyScalar(power*scatter*(1-open*.85));
     shafts.setColorAt(i,tint);
     const halo=scale*(dots?2.95:floor?1.72:2.36);
     matrix.makeScale(halo,halo,halo).setPosition(o);
     dir.toArray(matrix.elements,8);
     glows.setMatrixAt(i,matrix);
     glows.setColorAt(i,tint.setRGB(glass.x,glass.y,glass.z).multiplyScalar(dots?2.7:1.2))
   }
   for(const m of [shafts,glows])m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true;
   for(const [i,l] of down.entries()){
     const d=l.aim;
     // The stencil takes the place of the unmasked hot spot on this channel.
     targets.value[i].set(d.x,d.z,l.footprint,l.power*4.4*(l===projector?1-.87*wheel:1));
     tones.value[i].fromArray(l.color)
   }
   const aperture=projector.power/.115+(score?.follow??0)*gain[4]*(1-blackout.value);
   projection.value.set(stencil,iris*Math.min(1.04,1.54*aperture),projector.aim.x,projector.aim.z);
   for(const [i,l] of keys.entries()){
     const p=l.origin;
     // Light passing through the stencil misses the artist at its dark centre.
     U.src.value[i].set(p.x,p.y,p.z,l.power*(i===0?6.4*(1-.82*wheel):2.4));
     U.dest.value[i].set(l.aim.x,l.aim.y,l.aim.z,l.footprint);
     U.lightCol.value[i].fromArray(l.color)
   }
 });
 const deck=finish(surfaceHeader+`
 uniform vec4 targets[21]; uniform vec3 tones[21],rays[21];
 uniform vec4 projection;
 uniform float wheel;
 // Physical texture on the enamel, with a softened mask edge at grazing
 // angles. No duplicate plane, billboards, depth bias or reflected image.
 float line(float dst,float width,float px){
   return 1.-smoothstep(max(0.,width-px),width+px,abs(dst));
 }
 float gobo(vec2 xy,float px){
   vec2 d=(xy-projection.zw)*.465;
   float r=length(d);
   if(r>1.04||r<.12)return 0.;
   float a=atan(d.y,d.x),s=wheel;
   float blur=.007+px;
   float angular=blur/max(.15,r);
   float g;
   if(projection.x<1.5){
     // A rotating iris. The two masks share a motor but differ in aperture.
     float tooth=abs(fract((a-s)*1.90986+.65*r)-.5);
     float blade=.055+.175*smoothstep(.22,.76,r);
     float shape=line(tooth,blade,angular*1.85);
     float facet=.26+.63*(1.-tooth/.31);
     g=shape*facet*smoothstep(.22,.42,r)*(1.-smoothstep(.89,.99,r));
     g+=.54*line(r-.32,.012,blur)+.29*line(r-.93,.011,blur);
   }else if(projection.x<2.5){
     // Offset short blades between the longer primary rays.
     float phase=(a+s*.57)*2.54648;
     float tooth=abs(fract(phase)-.5);
     float taper=1.-smoothstep(.38,1.,r);
     float ray=line(tooth,.047+.135*taper,angular*2.5);
     float small=line(.5-tooth,.057,angular*2.5)*smoothstep(.55,.84,r);
     g=(ray*(.89-.16*r)+small*.56)*smoothstep(.27,.53,r);
     g+=.47*line(r-.26,.019,blur)+.58*line(r-.39,.012,blur);
   }else if(projection.x<3.5){
     // Mirrored triangular facets cut from a ten-section prism.
     float sector=(a-s*.65)*1.59155;
     float fold=abs(fract(sector)-.5);
     float cut=r-.53-.65*fold;
     float slope=r-.85+.78*fold;
     float face=smoothstep(-blur,blur,cut)*(1.-smoothstep(-blur,blur,slope));
     float edge=smoothstep(-blur,blur,slope)*(1.-smoothstep(.04-blur,.04+blur,cut));
     g=face*(.32+.42*fold)+edge*(.31+.5*fold);
     g+=.57*line(cut,.013,blur)*smoothstep(.4,.62,r);
     g+=.54*line(slope,.011,blur)*smoothstep(.32,.49,r);
     g+=.39*line(r-.26-.18*fold,.021,blur);
   }else{
     // Concentric shutters counter-rotate around the same optical centre.
     float band=floor((r-.193)*5.);
     float lane=fract((r-.193)*5.)-.5;
     float sectors=(4.+2.*band)*.159155;
     float theta=(a+s*(mod(band,2.)*2.-1.))*sectors+band*.17;
     float open=line(fract(theta)-.5,.355,angular*sectors);
     g=open*(line(lane,.105,blur*5.)*.88+.38*line(lane-.23,.043,blur*5.));
   }
   return g*smoothstep(.17,.26,r)*(1.-smoothstep(.89,1.04,r))*(1.-smoothstep(.03,.13,px));
 }
 void main(){
   vec3 p=worldP,base=original(),n=normalize(norm);
   vec3 eye=normalize(cameraPosition-p);
   float grain=noise(p.xz*vec2(21.,4.));
   float upward=sat(n.y);
   vec3 c=shade(vec3(.032,.052,.105))*(.74+.24*grain+.28*upward)*shell.x;
   vec3 wash=vec3(0.);
   for(int i=0;i<21;i++){
     vec3 rel=p-vec3(targets[i].x,0.,targets[i].y);
     vec3 u=(rel-rays[i]*dot(rel,rays[i]))/targets[i].z;
     wash+=tones[i]*targets[i].w*exp(-dot(u,u)*1.42);
   }
   float centre=length(p.xz);
   float light=pcf(p,n);
   c=mix(c,esDeck(c,p,.23,1.06),upward);
   c+=upward*wash*mix(.36,.82,light);
   c+=dye(vec3(.13,.115,.19))*exp(-centre*centre*.36)*zones[4];
   if(projection.y>0.){
     float px=length(fwidth(p.xz))*.23;
     float mask=gobo(p.xz,px)*smoothstep(.72,.99,upward)*(1.-smoothstep(2.12,2.26,centre));
     vec3 prism=mix(dye(vec3(.98,.72,.39)),vec3(.99,.86,.67),.20);
     c+=prism*mask*projection.y*(.66+.34*light)*(.89+.13*grain);
   }
   vec3 r=reflect(-eye,n);
   float wallX=abs(p.x+r.x*(-3.14-p.z)/min(-.16,r.z));
   float fringe=cos(4.6*wallX+sin(2.25*wallX+sec*.36));
   vec3 led=mix(vec3(.045,.16,.52),vec3(.31,.15,.56),.5+.5*sin(1.7*wallX));
   c+=sheen*upward*dye(led)*1.22*(.5+.45*fringe)*(.3+.4*grain)*zones[6]*shell.x;
   float edge=abs(centre-2.32);
   c+=dye(vec3(.13,.37,.52))*exp(-edge*5.7)*zones[7];
   // Carry a warm band from the apron across the actual island enamel.
   if(goldWalk>=0.){
     float delta=p.z-mix(2.35,-3.26,goldWalk);
     c+=dye(vec3(1.))*(.16+.63*upward)*exp(-delta*delta*3.1)*zones[7];
   }
   c*=1.-singer*(.77*exp(-dot(p.xz*vec2(9.,38.),p.xz))+.18*exp(-centre*centre*4.));
   gl_FragColor=vec4(gel(c)*master(),1.);
 }`,{targets,tones,rays,...floorFX});
 const eclipse=finish(vj+surfaceHeader+`
 void main(){
   vec2 p=original().xy-vec2(0.,5.13);
   float d=length(p),u=atan(p.y,p.x);
   float w=3.60-d;
   float streak=.78+.37*noise(p*6.+vec2(sin(u+sec*.31),cos(u-sec*.25)));
   vec3 a=vec3(.005,.011,.042)+vec3(.02,.095,.19)*pow(sat(d/3.6),4.);
   vec3 light=vec3(.04,.44,.85)*exp(-abs(w)*3.)*streak+vec3(.68,.91,1.)*exp(-abs(w)*11.);
   vec3 rim=dye(light)+lunar*(.038+.23*pow(sat(d/3.6),7.))*dye(vec3(1.));
   vec3 content=vec3(0.);
   if(vjLevel.x>0.){
     // The central 512 x 512 window maps to the circular display. Keep the
     // physical bezel and illuminated lip clear of the programme content.
     vec3 picture=programme(p*vec2(.0689,.1378)+.5);
     content=picture*(1.-smoothstep(3.28,3.60,d))*vjLevel.x;
   }
   gl_FragColor=vec4((gel(shade(a)*shell.y+rim*zones[5])+content)*master(),1.);
 }`,{...video,...surfaces});
 const halo=finish(`void main(){
   float d=abs(length((st-.5)*9.6)-3.61);
   vec3 light=vec3(.24,.53,1.)*(.32*exp(-d*4.)+.12*exp(-d*1.6));
   gl_FragColor=vec4(gel(dye(light))*master()*zones[5],1.);
 }`,{},add);
 place(new T.PlaneGeometry(9.6,9.6),V(0,5.13,-4.31).add(offset).multiplyScalar(scale),vScale,Q(),0xffffff,halo);
 const silk=finish(vj+surfaceHeader+`void main(){
   vec3 p=original();float x=abs(p.x);
   float u=x*.74+p.y*.98+sec*.35;
   float v=.5+.5*sin(u+2.2*sin(p.y*.75-x*.95+sec*.18));
   float streak=.46+.54*noise(vec2(x*1.42+sin(p.y*.84+.31*sec),p.y*.2+sec*.054));
   vec3 c=mix(vec3(.058,.044,.238),vec3(.255,.117,.595),1.-v);
   c=mix(c,vec3(.0,.83,1.),pow(max(0.,v),1.72)*streak);
   c*=.68+.14*sin(p.y*.77+sec*.37)+.12*level;
   float raster=sin(p.y*165.)*(1.-smoothstep(.006,.024,fwidth(p.y)));
   vec3 panel=gel(dye(c)*(1.-.089*raster)*zones[6]+.009*shell.z);
   // Compress only the bright, nearly white part of the side screens.
   panel*=1.-.15*scripted*smoothstep(.24,.61,min(panel.r,min(panel.g,panel.b)));
   if(vjLevel.y>0.){
     // Continuous mappings across each set of three slanted panels.
     vec2 feedUV=vec2(.5+sign(p.x)*(.064+.0345*x),.5+(p.y-5.13)*.112);
     vec3 picture=programme(feedUV);
     panel=panel*.11+picture*vjLevel.y*(.91-.043*raster);
   }
   gl_FragColor=vec4(panel*master(),1.);
 }`,{...video,...surfaces});
 const stars=finish(`void main(){
   float k=sin(sec*1.4+dot(localP,vec3(26.,13.,5.)));
   gl_FragColor=vec4(dye(ink)*(.93+.32*k)*master()*zones[5],1.);
 }`);
 const leds=finish(`void main(){
    vec3 a=original();
    float x=abs(a.x);
    float g=zones[7];
    if(a.y>8.95||x>12.65)g=zones[a.x<0.?2:3];
    else if(a.z< -3.9&&a.y>2.25)g=zones[5];
    else if(a.y>.92&&x>4.1&&a.z<-.12)g=zones[6];
    float sweep=.92+.14*cos(x*1.4-sec*.96+a.y);
    if(goldWalk>=0.&&a.y<=2.25){
      float stepAt=clamp((2.35-worldP.z)/5.61,0.,1.);
      float age=goldWalk-stepAt;
      sweep*=.08+.68*smoothstep(-.08,.01,age)+1.98*exp(-age*age*61.);
    }
    gl_FragColor=vec4(gel(dye(ink))*g*master()*sweep,1.);
 }`);
 const optic=finish(`varying vec4 glassLight;
 void main(){
   if(glassLight.w>.5){gl_FragColor=vec4(glassLight.rgb*1.32,1.);return;}
   vec3 a=original();
   float g=a.y>9.2?(abs(a.x)<.35?zones[4]:zones[a.x<0.?2:3]):a.y<1.&&a.z<1.2&&abs(a.x)>3.25?zones[a.x<0.?0:1]:a.y<1.4?zones[7]:zones[5];
   gl_FragColor=vec4(gel(dye(ink))*1.32*g*master(),1.);
 }`);
 const steel=k.mat(1);
 const movingSteel=new T.ShaderMaterial({vertexShader:steel.vertexShader,fragmentShader:steel.fragmentShader,
   side:steel.side,uniforms:{...steel.uniforms},defines:{...steel.defines}});
 animateHeads(movingSteel,false);
 animateHeads(optic,true);
 // The authored contours are retained. Displace them as one continuous wave
 // so the crests remain in phase even where the slanted panels meet.
 const chords=finish(vj+`void main(){
   float f=cos(abs(localP.x)*1.33-sec*1.33);
   vec3 c=mix(ink,vec3(1.),.19+.12*f);
   if(vjLevel.y>0.)discard;
   gl_FragColor=vec4(gel(dye(c))*(1.08+.17*f)*zones[6]*master(),1.);
 }`,video);
 chords.vertexShader=chords.vertexShader.replace('uniform float sec;', 'uniform float sec,level;').replace('vec3 v=position;',`
    vec3 v=position;
    float x=abs(v.x),mask=smoothstep(4.55,6.,x)*(1.-smoothstep(11.,12.1,x));
    v.y+=mask*(.108+.16*level)*sin(x*1.42-.86*sec+.095*v.y);
 `);
 const crowd=finish(surfaceHeader+`void main(){
   float w=sin(sec*1.6+localP.x*1.47+localP.z);
   float response=1.;
   if(shell.w>=0.){
     // Follow the curved rows of the imported seats from stage to house.
     // A warm trail stays behind the crest, leaving separate near/mid/far
     // zones visible for a hold at any position on the console fader.
     float seat=sat((length(localP.xz-vec2(0.,2.))-4.)*.064);
     float lane=seat+.048*sin(localP.x*.53)+.024*sin(localP.z*1.4);
     float age=shell.w-lane;
     response=.18+.47*smoothstep(-.11,.04,age)+1.12*exp(-sq(age*7.5));
   }
   gl_FragColor=vec4(dye(ink)*(.68+.18*w+.16*level)*zones[8]*master()*response,1.);
 }`,surfaces);
 crowd.vertexShader=crowd.vertexShader.replace('vec3 v=position;',`
    vec3 v=position;
    float sway=sin(1.52*sec+v.x*1.26+.8*v.z);
    v.x+=sway*.12*(1.72+v.y);
    v.y+=.068*cos(1.39*sec+v.x*.63+v.z*.91);
 `);
 const swatches=[0,0x58e5ff,0x3d6afc,0x0a1121,0xadefff,0x9475fc,0xe2faff,0xc0eeff,0x4366ed,
   0x1b2441,0x222e59,0xa18aff,0x455680,0x879ccc,0x58caff,0x3564ed,0xe1faff,0x5077ff,0x56cfff,0xd9f8ff,
   0xb79eff,0x4954f9,0x57dcff,0xb794ff,0xd7f6ff,0xfc74bf,0x68c2fe,0xae89f9,0xe5f8ff];
 for(const {name,geometry,hex} of StageMesh.parts('tidal')){
   const id=Number(name.split('Swatch ')[1]);
   let material=leds,col=swatches[id]||hex;
   if(name.startsWith('Beam')){geometry.dispose();continue}
   if(name.startsWith('Eclipse'))material=eclipse;
   else if(name.startsWith('Polar'))material=silk;
   else if(name.startsWith('Midnight'))material=deck;
   else if(name==='Pale brass'){material=1;col=0xc19462}
   else if(name==='Dark steel'||name==='Carbon'||id===3||id===9||id===12||id===13)material=1;
   else if(id===10)material=0;
   else if(id>=21&&id<=25)material=crowd;
   else if(id>=17&&id<=20||name==='Gold chord')material=chords;
   else if(id>=14&&id<=16||id>=26)material=stars;
   else if(!id)material=optic;
   if(tidalHeads.movingSteel(name))material=movingSteel;
   if(geometry.userData.caps)geometry.userData.caps.forEach((cap,i)=>Object.assign(caps[i],cap));
   place(geometry,origin,vScale,Q(),col,material)
 }
});
