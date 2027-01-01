'use strict';
// The same renderer drives the isolated fitting room and the programme.
// A small fixed light budget lights the GLB's PBR surfaces, independently
// of the number of beams. Projectors have no real-time shadow maps.
window.StageFixtureLight=(()=>{
 const T=THREE,F=StageFixtures,V=(...p)=>new T.Vector3(...p);
 const Y=V(0,1,0),axis=V(),target=V(),scale=V(),rot=new T.Quaternion(),matrix=new T.Matrix4(),color=new T.Color();
 // One draw per optical layer for the entire rig. The fitting room has its
 // own haze clock and no LED clearance, so scrubbing it cannot affect PGM.
 function batch(root,m,geo,uniforms,vertexShader,fragmentShader,order){
   const mat=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,
     uniforms,vertexShader,fragmentShader,depthWrite:false,forceSinglePass:true,
     side:order===2?T.DoubleSide:T.FrontSide});
   const mesh=new T.InstancedMesh(geo,mat,m.lamps.length);
   // Preflight precedes draw(). Without this attribute the first live frame
   // links a second shader variant, missing the benefit of preflight.
   mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(3*m.lamps.length),3);
   mesh.frustumCulled=false;mesh.renderOrder=order;mesh.visible=!!m.lamps.length;
   root.add(mesh);return mesh
 }
 function shafts(root,m){
   const geo=new T.CylinderGeometry(1,1,1,24,1,true).translate(0,.5,0);
   geo.setAttribute('pencil',new T.InstancedBufferAttribute(new Float32Array(m.lamps.map(l=>+(l.role==='laser'))),1));
   const uniforms={hard:{value:0},scatter:{value:0},hazeClock:{value:0},hazeWall:{value:new T.Vector4(0,0,1,0)}};
   return batch(root,m,geo,uniforms,HazeWall.vertex+`
     attribute float pencil;
     varying vec3 eye,radial,axis,tint;
     varying float along,fine;
     void main(){
       mat4 mv=modelViewMatrix*instanceMatrix;
       vec3 p=position;
       // A finite exit pupil, independent of throw and opening angle.
       float radius=max(.001,length(instanceMatrix[0].xyz));
       p.xz*=mix(min(1.,mix(.072,.012,pencil)/radius),1.,uv.y);
       vec4 view=mv*vec4(p,1.);
       hazeAt=(modelMatrix*instanceMatrix*vec4(p,1.)).xyz;
       radial=mat3(mv)*vec3(p.x,0.,p.z);
       eye=-view.xyz;axis=mv[1].xyz;
       along=uv.y;fine=pencil;tint=instanceColor;
       gl_Position=projectionMatrix*view;
     }`,HazeWall.fragment+`
     varying vec3 eye,radial,axis,tint;
     varying float along,fine;
     uniform float hard,scatter;
     void main(){
       vec3 v=normalize(eye),across=cross(normalize(axis),v);
       float side=length(across);
       float d=dot(normalize(radial),across)/max(.001,side);
       // Integrate across the shaft's apparent width. Edge and core both
       // disappear end-on. This avoids a bright flat sheet over the singer.
       float r2=d*d;
       float feather=1.-smoothstep(.14,1.,r2);
       float focus=max(fine,hard);
       float veil=exp(-r2*mix(2.35,.9,focus))*feather;
       float core=exp(-r2*mix(13.,6.,focus))*(.54+scatter);
       float fall=(.38+1.38*exp(-along*4.2))*(1.-smoothstep(.61,1.,along));
       float air=hazeSmoke(hazeAt)*hazeClear(hazeAt)*hazeSight(axis,v,length(eye));
       // A wide, shallow beam travelling into the stands must lose energy
       // with distance, even when it never reaches the stage floor.
       float reach=along*length(axis);
       float power=(veil+core)*fall*air*smoothstep(.04,.54,side)
                   /(1.+reach*reach*mix(.009,.001,fine));
       gl_FragColor=vec4(tint,power);
     }`,4)
 }
 function apertures(root,m){
   return batch(root,m,new T.PlaneGeometry(2,2),{},`
     varying vec3 tint;varying vec2 disc;
     void main(){
       mat4 mv=modelViewMatrix*instanceMatrix;
       vec4 p=mv[3];
       float facing=dot(normalize(mv[1].xyz),normalize(-p.xyz));
       float gain=smoothstep(-.12,.84,facing)*smoothstep(.38,2.4,-p.z);
       tint=instanceColor*gain;disc=position.xy;
       p.xy+=disc*(.32+.28*gain);
       gl_Position=projectionMatrix*p;
     }`,`
     varying vec3 tint;varying vec2 disc;
     void main(){
       float r2=dot(disc,disc);
       float glow=exp(-r2*6.)*.34+exp(-r2*42.)*1.65+exp(-r2*164.)*4.;
       gl_FragColor=vec4(tint,glow);
     }`,5)
 }
 function footprints(root,m){
   const geo=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);
   geo.setAttribute('projector',new T.InstancedBufferAttribute(new Float32Array(m.lamps.map(l=>+(l.role==='gobo'))),1));
   return batch(root,m,geo,{shape:{value:0},pulse:{value:0},level:{value:1}},`
     attribute float projector;varying float mask;varying vec3 tint;varying vec2 pos;
     void main(){
       mask=projector;
       tint=instanceColor;pos=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
     }`,`
     varying float mask;uniform float shape,pulse,level;varying vec3 tint;varying vec2 pos;
     void main(){
       vec2 q=pos-.5;
       float r=length(q)*2.;
       float v=(.69*exp(-r*r*5.8)+.31*exp(-r*r*2.3))*(1.-smoothstep(.66,1.,r));
       if(mask>.5&&shape>.5){
         float a=atan(q.y,q.x+.00001)+pulse;
         float bands=shape<1.5?sin(a*6.+r*9.):shape<2.5?cos(a*16.):
           shape<3.5?sin(26.*r-3.*pulse)*cos(3.*a):sin(16.*q.x+3.*a)*cos(22.*q.y-6.*a);
         float aa=min(.55,.16+fwidth(bands));
         v=(1.-smoothstep(.55,1.,r))*smoothstep(.025,.16,r)*smoothstep(-aa,aa,bands)*level;
       }
       gl_FragColor=vec4(tint,v);
     }`,2)
 }
 function create(m){
   F.prepare(m);
   const root=new T.Group(),lamps=m.lamps;
   const roles=Object.keys(F.roles).filter(role=>lamps.some(l=>l.role===role));
   const beams=shafts(root,m),spots=footprints(root,m),glints=apertures(root,m);
   const layers=[beams,spots,glints];
   root.add(m.root);
   const labels=roles.map(k=>F.roles[k]+'總量'),channels=roles.map(k=>'group-'+k);
   const parents=[];
   for(const l of lamps){
     l.bank=roles.indexOf(l.role);
     l.channel=labels.push(F.roles[l.role]+' '+String(l.lane+1).padStart(2,'0'))-1;
     channels.push(l.id);parents[l.channel]=l.bank;
     if(l.lens?.isMesh){
       l.original=l.lens.material;
       l.lens.material=new T.MeshBasicMaterial({side:T.DoubleSide,fog:false});
     }
   }
   const gains=channels.map(()=>1),control={lampGains:gains,lightLabels:labels,lampParents:parents,lampKeys:channels};
   // Limit expensive per-fragment calculations, prefer one representative
   // from each bank. Remaining channels still have individual cones and pools.
   const representatives=[...new Set([...roles.map(k=>lamps.find(l=>l.role===k)),...lamps])].slice(0,5);
   for(const l of representatives){
     const source=l.light;
     const fill=source.isPointLight?new T.PointLight():source.isDirectionalLight?new T.DirectionalLight():new T.SpotLight();
     if(fill.isSpotLight){fill.angle=Math.atan(l.radius);fill.penumbra=.52}
     if(!fill.isDirectionalLight){fill.distance=35;fill.decay=1.75}
     if(fill.target)root.add(fill.target);
     root.add(fill);l.fill=fill
   }
   const settings=m.config,surfaces=window.StageSurfaces.imported(m);
   function set(o,i,p,r,x,y,z,col,power){
     matrix.compose(p,r,scale.set(x,y,z));o.setMatrixAt(i,matrix);
     o.setColorAt(i,color.fromArray(col).multiplyScalar(power))
   }
   function draw(t,c,show=1,solo=-1,preview=false,sheen=.36){
     surfaces.reset();surfaces.sheen.value=sheen;
     const quiet=c?.talk,still=quiet||!preview&&quickTweaks.lessFx;
     const master=Math.max(0,show*(c?.master??1));
     surfaces.master.value=Math.min(1,master);
     const fog=beams.material.uniforms;
     fog.hazeClock.value=t;
     if(preview)fog.hazeWall.value.set(0,0,1,0);
     else fog.hazeWall.value.copy(HazeWall.uniform.value);
     fog.hard.value=c?.ld?.hard?1:0;
     fog.scatter.value=still?0:Math.min(.82,c?.rays??.24);
     const u=spots.material.uniforms;
     u.shape.value=({iris:1,spokes:2,rings:3,shards:4})[c?.arena?.gobo]||(preview?1:0);
     u.pulse.value=t*.39;u.level.value=c?.arena?.goboPower??1;
     for(const [i,l] of lamps.entries()){
       const automatic=settings.lights!=='original'&&settings.groups?.[l.role]!=='hold';
       const gain=solo>=0?+(l.channel===solo||l.bank===solo):gains[l.channel]*gains[l.bank];
       const moving=automatic&&l.pan&&!still;
       const cycle=t*1.6+(l.lane*.87);
       let power=1;
       for(let j=0;j<3;j++)l.color[j]=l.base[j];
       if(automatic&&c?.choreo){
         power=F.sample(l,c,target);
         const area=l.role==='side'?'wings':l.role==='audience'?'crowd':l.floor?'deck':
           l.role==='front'||l.role==='follow'?'front':'overhead';
         power*=c.arena?.[area]??1;
         c.color(l.color,l.pivot.x,l.floor);
         if(l.role==='audience'&&settings.hall){
           target.set(l.pivot.x*1.6+4*Math.sin(c.phase+l.lane),1.35,9+12*(.5+.5*Math.sin(c.phase*.61+l.lane)));
           power*=.3+1.35*c.energy
         }else if(l.role==='follow'&&c.choreo.follow>.1)target.fromArray(c.choreo.target);
       }else if(automatic&&preview){
         target.set(5*Math.sin(cycle*.63),.1,l.role==='audience'?12:2*Math.cos(cycle*.33));
         power=.38+.6*(.5+.5*Math.cos(cycle*1.5))
       }else target.copy(l.baseAim);
       if(l.pan){
         if(!moving)target.copy(l.baseAim);
         F.turn(l,target)
       }
       if(automatic&&l.role==='audience'&&!settings.hall&&!preview)power=0;
       if(solo>=0)power=1;
       l.power=Math.max(0,Math.min(2.8,power*gain*master*l.strength));
       if(l.role!=='audience')surfaces.add(l.origin,l.color[0],l.color[1],l.color[2],l.power);
       if(l.original)l.lens.material.color.fromArray(l.color).multiplyScalar(4.2*l.power+.012);
       if(l.fill){
         const light=l.fill;
         light.position.copy(l.origin);light.color.fromArray(l.color);
         if(light.target)light.target.position.copy(l.origin).add(l.dir);
         light.intensity=l.power*(light.isDirectionalLight?.72:light.isPointLight?5:36)
       }
       const drop=l.dir.y<-.02?-l.origin.y/l.dir.y:Infinity;
       const length=Math.min(26,Math.max(.08,drop));
       const width=length*(l.role==='laser'?.009:l.radius);
       const beam=l.light.isSpotLight&&automatic&&l.role!=='wash'&&l.role!=='strip';
       rot.setFromUnitVectors(Y,l.dir);
       const haze=beam?(c?.haze??.78)*l.power:0;
       set(beams,i,l.origin,rot,width,length,width,l.color,haze*(l.role==='laser'?.8:.415));
       set(glints,i,l.origin,rot,1,1,1,l.color,l.light.isSpotLight&&automatic?l.power:0);
       const spot=drop>0&&drop<=25&&l.light.isSpotLight&&automatic;
       axis.copy(l.origin).addScaledVector(l.dir,length);axis.y=.013;
       rot.setFromAxisAngle(Y,Math.atan2(l.dir.x,l.dir.z));
       const inside=spot&&axis.z<5&&axis.z>-7&&Math.abs(axis.x)<9;
       const cosine=Math.max(.37,-l.dir.y);
       const incidence=inside?Math.sqrt(cosine)*Math.min(1,8/length):0;
       set(spots,i,axis,rot,width,1,width/cosine,l.color,incidence*(l.role==='gobo'?.74:.43)*l.power)
     }
     surfaces.finish();
     if(lamps.length)for(const part of layers){part.instanceMatrix.needsUpdate=true;part.instanceColor.needsUpdate=true}
   }
   function release(){
     surfaces.dispose();
     F.restore(m);
     for(const l of lamps){
       if(l.original){l.lens.material.dispose();l.lens.material=l.original;delete l.original}
       delete l.fill;
     }
     m.root.removeFromParent();
     for(const o of layers){o.geometry.dispose();o.material.dispose();o.dispose()}
     root.removeFromParent()
   }
   return {root,control,draw,release}
 }
 function build(m,k){
   const rig=create(m);
   k.mood(0x544369,0x869eca,0x070917,k.V(-6,12,6));
   Object.assign(k.root.userData,rig.control);
   k.root.add(rig.root);
   k.root.userData.stageKit={rig,m};
   // Route the same apertures to the performer shader. A zero-output
   // follow source still enables the normal key and the reverse silhouette.
   const lead=m.lamps.find(l=>l.role==='follow'&&l.origin.y>.1);
   const follow=k.root.userData.followSpot={origin:V(0,6,2),dir:V(0,-1,0),power:0};
   const wash=m.lamps.filter(l=>l!==lead&&l.light.isSpotLight&&l.role!=='audience')
     .sort((a,b)=>Number(b.role==='front')-Number(a.role==='front')||a.lane-b.lane).slice(0,6);
   for(const p of k.U.src.value)p.w=0;
   k.stageBeams.push(...m.lamps.filter(l=>l.light.isSpotLight));
   LiveLighting.patchFixtures(m.lamps,new Set(m.lamps.filter(l=>l.role==='gobo').map(l=>l.pivot)));
   k.hooks.push((t,level,cue)=>{
     const patch=!cue?.talk?window.ProShow?.read?.(frameLook?.shot,t):null;
     const solo=patch?.solo?rig.control.lampKeys.findIndex((_,i)=>ProShow.zoneKey(i)===patch.solo):-1;
     rig.draw(t,cue,cue?.master?k.U.showLight.value/cue.master:k.U.showLight.value,solo,false,k.U.sheen.value);
     if(lead){
       follow.origin.copy(lead.origin);follow.dir.copy(lead.dir);follow.power=lead.power
     }
     for(let i=0;i<wash.length;i++){
       const l=wash[i],p=l.origin,q=l.dir;
       k.U.src.value[i].set(p.x,p.y,p.z,l.power*.42);
       k.U.dest.value[i].set(p.x+12*q.x,p.y+12*q.y,p.z+12*q.z,12*l.radius);
       k.U.lightCol.value[i].fromArray(l.color)
     }
   })
 }
 return {create,build}
})();
