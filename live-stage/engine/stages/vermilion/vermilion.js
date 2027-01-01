'use strict';
// Vermilion. The two downstage washes rake across the curved panels. The other
// four tracking beams share their axes with the hinged heads and projected pools.
LiveStages.add('vermilion',k=>{
 const {T,V,Q,Y,U,hooks,sin,cos,rgb,glowGroup,shader}=k;
 k.mood(0x76627c,0xffd3a4,0x261121,V(-6,8,3));
 const lamps=[],swivels=[],pans=[];
 const headFrame=dir=>Q(Math.atan2(-dir.y,Math.hypot(dir.x,dir.z)),Math.atan2(dir.x,dir.z));
 const suspended=new T.Matrix3().set(-1,0,0,0,-1,0,0,0,1),Z=V(0,0,1);
 // Independently addressable in the mounted stage. Stage master still mutes all six.
 const gains=k.root.userData.lampGains=k.root.userData.vermilionGain=Array(6).fill(1);
 for(const s of [-1,1]){
   for(const [x,y,z,tx,ty,tz,r,hex,gain,sweep,air] of [
     [4.98,6.02,-2.05,-1.17,0,.39,1.74,0xffdaa1,1.39,1.68,.42],
     [2.8,3.8,-3.55,3.76,0,1.55,1.42,0xff9550,1.27,1.82,.45],
     [4.2,7.6,4.8,3.24,3.26,-5.64,5.4,0xffdfbe,.98,1.65,.041]
   ]){
     const mount=V(s*x,y,z),pivot=mount.clone(),at=V(s*tx,ty,tz),axis=at.clone().sub(mount).normalize();
     const col=rgb(hex),id=lamps.length;
     if(id%3===1){
       // Hang the pair over the front edge of the arched base. The arm stays
       // bolted to the existing bearing while a downward shaft clears the base.
       pivot.z+=.44;
       const top=y+.51;
       k.drum(mount.x,y-.27,z,.123,.09,0x3d3740,1,24);
       k.tube(V(mount.x,y-.27,z),V(mount.x,top,z),.06,0x3d3740,1,16);
       k.box(mount.x,top,z+.22,.129,.106,.58,0x3d3740,1);
       k.tube(V(mount.x,top-.19,z),V(mount.x,top,z+.20),.026,0xa36535,1,12);
       k.drum(pivot.x,y+.423,pivot.z,.092,.118,0x3d3740,1,24);
       k.drum(pivot.x,y+.404,pivot.z,.098,.017,0xa36535,1,24)
     }
     const swivel=new T.Matrix3(),pan=new T.Matrix3(),unpose=headFrame(axis).invert();
     const cap={centre:V(),normal:V(),n:0};
     const beam={origin:pivot.clone(),pivot,dir:axis.clone(),color:col.toArray(),power:0,
       fixturePose:()=>({
         origin:cap.centre.clone().multiplyScalar(1/cap.n).sub(mount).applyMatrix3(swivel).add(pivot),
         dir:cap.normal.clone().applyMatrix3(swivel).normalize()
       })};
     k.stageBeams.push(beam);
     swivels.push(swivel);pans.push(pan);
     const tone=new T.Vector3(col.r,col.g,col.b),energy={value:0};
     U.lightCol.value[id].copy(tone);
     // A short extension puts the cylinder's end behind its receiving surface.
     const spread={value:0},blade={value:0},edgeRadius={value:r};
     const width=.13+(r-.13)*1.21;
     const cone=new T.Mesh(k.geom('silk-shaft-'+r,()=>new T.CylinderGeometry(1,.13/width,1,48,12,true).translate(0,.5,0)),
       new T.ShaderMaterial({
         transparent:true,depthWrite:false,blending:T.AdditiveBlending,
         uniforms:{strength:energy,colour:{value:tone},sec:U.sec,axis:{value:beam.dir},spread,blade,edgeRadius},
         vertexShader:'uniform float edgeRadius;varying float t; varying vec3 p,n; void main(){t=uv.y;n=mat3(modelMatrix)*vec3(normal.x,0.,normal.z);vec3 v=position;v.xz=normalize(v.xz)*mix(.13,edgeRadius,t);vec4 q=modelMatrix*vec4(v,1.);p=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
         fragmentShader:`
           uniform vec3 colour,axis;uniform float sec,strength,spread,blade;varying float t;varying vec3 p,n;
           void main(){
            vec3 view=cameraPosition-p, across=view-axis*dot(axis,view);
            float spreadZ=spread*dot(axis,view);
            float rim=clamp((dot(normalize(n),view)-spreadZ)/max(.05,length(across)-spreadZ),0.,1.);
            float haze=.9+.054*sin(p.z*3.6+p.y*2.9-sec*.41)+.051*sin(p.x*5.4-p.y*4.1+sec*.24);
            float body=smoothstep(.0,.021,t)*(1.-smoothstep(.59,1.,t))*(.20+.8*exp(-t*2.61));
            float intensity=mix(body*pow(rim,4.2),(.89-.37*t)*smoothstep(.03,.43,rim)*(.28+.72*rim),blade);
            gl_FragColor=vec4(colour,strength*intensity*haze*smoothstep(.03,.83,p.y));}
         `
       }));
     cone.frustumCulled=false;glowGroup.add(cone);
     const flare=new T.Mesh(k.geom('silk-flare',()=>new T.PlaneGeometry(1,1)),new T.ShaderMaterial({
        transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        uniforms:{strength:energy,colour:{value:tone},axis:{value:beam.dir}},
        vertexShader:'varying vec2 u;varying float align; uniform vec3 axis;void main(){u=uv*2.-1.;vec4 p=modelViewMatrix*vec4(position.xy*2.7,0.,1.);align=smoothstep(.15,1.,dot(axis,normalize(cameraPosition-modelMatrix[3].xyz)));gl_Position=projectionMatrix*p;}',
        fragmentShader:'uniform float strength;uniform vec3 colour;varying vec2 u;varying float align; void main(){float q=dot(u,u);float glow=.44*exp(-q*5.)+.99*exp(-q*28.)+2.*exp(-q*94.);gl_FragColor=vec4(colour,strength*glow*align);}'
     }));
     glowGroup.add(flare);
     lamps.push({tone,baseTone:tone.toArray(),s,id,mount,pivot,at,axis,r,gain,sweep,air,swivel,pan,unpose,cap,beam,cone,flare,energy,spread,width});
   }
 }
 const offset=V(),orientation=Q(),angles=new T.Euler(0,0,0,'YXZ'),matrix=new T.Matrix4();
 hooks.push((t,lvl,c)=>{
   for(const a of lamps){
     const {s,id,mount,pivot,at,r,gain,sweep,air,swivel,beam,cone,flare,energy}=a;
     const lane=id%3,score=c?.choreo;
     a.tone.fromArray(c?c.color(Object.assign(beam.color,a.baseTone),mount.x):a.baseTone);U.lightCol.value[id].copy(a.tone);
     let level;
     if(score){
       score.aim(offset,pivot,at);
       level=c.group(lane)
     }else{
       const phase=.38*s+2.17*lane,clock=c?c.phase*.82:t*.295;
       const drift=sin(clock+phase)+.18*sin(1.96*clock-2.1*phase);
       offset.copy(at);
       offset.x+=s*sweep*drift*(c?.spread??1);
       offset.z+=.48*cos(.413*t-1.17*lane);
       if(lane===2)offset.y+=1.35*sin(t*.217+1.3*s);
       level=(.79+.25*lvl+.083*sin(.74*t+phase))*(c?.group(id)??1)
     }
     if(c?.ld)level=c.ld.level(level,pivot);
     level=k.hallAim(c,id,pivot,offset,level);
     const hard=c?.ld?.hard,radius=hard?.235:c?.arena?.projectPair&&lane===2?1.85:r;
     const power=gain*level*U.showLight.value*gains[id];
     const yaw=Math.atan2(offset.x-pivot.x,offset.z-pivot.z);
     a.pan.setFromMatrix4(matrix.makeRotationY(yaw));
     if(lane===1)a.pan.multiply(suspended);
     beam.dir.copy(offset).sub(pivot).normalize();
     const pitch=Math.atan2(-beam.dir.y,beam.dir.x*sin(yaw)+beam.dir.z*cos(yaw));
     orientation.setFromEuler(angles.set(pitch,yaw,0)).multiply(a.unpose);
     swivel.setFromMatrix4(matrix.makeRotationFromQuaternion(orientation));
     beam.origin.copy(pivot).addScaledVector(beam.dir,.213);
     U.src.value[id].set(beam.origin.x,beam.origin.y,beam.origin.z,power);
     U.dest.value[id].set(offset.x,offset.y,offset.z,radius);
     const length=offset.distanceTo(beam.origin);
     beam.power=power*air*.34;
     cone.position.copy(beam.origin);
     cone.quaternion.setFromUnitVectors(Y,beam.dir);
     const width=.13+(radius-.13)*1.21;
     cone.material.uniforms.edgeRadius.value=width;
     cone.material.uniforms.blade.value=hard?1:0;
     cone.scale.set(1,length*1.21,1);
     a.spread.value=(width-.13)/cone.scale.y;
     flare.position.copy(beam.origin).addScaledVector(beam.dir,.002);
     flare.quaternion.setFromUnitVectors(Z,beam.dir);
     energy.value=power*(hard?.42:air)*(c?.haze??1);
   }
 });
 // Deck seams and the foil trim use the same six projected washes as the visible shafts.
 const code=`
   uniform float kind;
   void main(){
    vec3 p=worldP,n=normalize(norm),v=normalize(cameraPosition-p);
    if(dot(n,v)<0.)n=-n;
    bool deck=kind==1., enamel=kind==2., metal=kind==3.||kind==7.||kind==9., velvet=kind==4.;
    if(kind==5.){
      int id=(p.x>0.?3:0)+(p.z>0.?2:abs(p.x)<3.6?1:0);
     vec3 d=normalize(dest[id].xyz-src[id].xyz);
     vec3 right=normalize(cross(d,abs(d.y)>.9999?vec3(0.,0.,1.):vec3(0.,1.,0.)));
      vec3 q=(p-src[id].xyz)/.145;
      vec2 xy=vec2(dot(q,right),dot(q,cross(right,d)));
      float a=atan(xy.y,xy.x+.0000001),r=length(xy);
      vec2 cell=vec2(cos(a-mod(a+.5235988,1.0471976)+.5235988),sin(a-mod(a+.5235988,1.0471976)+.5235988));
      float lens=min(r,length(xy-cell*.571));
      float smoothLens=1.-smoothstep(.16,.27,lens);
      float shine=mix(.43+.84*smoothLens,.87,sat(fwidth(xy.x)*2.6));
      float rim=1.-smoothstep(.88,.98,r);
      gl_FragColor=vec4(mix(lightCol[id],vec3(1.),.72*smoothLens)*src[id].w*shine*rim,1.);return;
    }
    vec3 ref=reflect(-v,n);float grazing=pow(1.-sat(dot(n,v)),3.);
    vec3 wash=vec3(0.),shine=vec3(0.);
    for(int i=0;i<6;i++){
      vec3 ray=dest[i].xyz-src[i].xyz,rel=p-src[i].xyz;
      float t=dot(ray,rel)/dot(ray,ray);vec3 delta=rel-t*ray;
      float width=max(.014,mix(.13,dest[i].w,t));
      float d=dot(delta,delta)/(width*width);
      float pool=exp(-2.35*d)*(1.-smoothstep(.82,1.66,d));
      float lum=src[i].w*smoothstep(.0,.07,t)*(1.-smoothstep(1.22,1.68,t));
      vec3 srcCol=lightCol[i]*lum;
      vec3 l=normalize(-rel);
      wash+=srcCol*pool*(.18+.82*sat(dot(n,l)));
      float hot=pow(sat(dot(ref,l)),deck?56.:metal?33.:21.);
      shine+=srcCol*hot*(.25+.75*pool);
    }
    float shade=pcf(p,n);
    float up=sat(n.y*.5+.5),ambient=.44+.39*up;
    vec3 day=skylight*ambient+keylight*(.13+.54*shade)*sat(dot(n,direct));
    vec3 c=ink*(day*showLight+wash);
    if(deck){
      vec2 q=p.xz*.67;vec2 dist=abs(fract(q+.5)-.5);
      vec2 aa=max(vec2(.00001),fwidth(q));
      vec2 seams=(1.-smoothstep(vec2(0.),aa+.0015,dist))*min(vec2(1.),.005/aa);
      float grain=(noise(p.xz*vec2(38.,8.))-.5);
      float scuff=.96+.08*grain+.11*(hash(floor(q))-.5);
      c*=.23+.77*hall.x;
      c+=wash*.28+shine*(.038+.073*sheen)+stencilLight(p)*smoothstep(.78,.98,n.y);
      c=esDeck(c,p,.29,.81)*scuff*(1.-.32*max(seams.x,seams.y));
      vec2 foot=p.xz*vec2(2.3,4.8);
      c*=1.-singer*(.41*exp(-dot(foot,foot))+.58*exp(-dot(foot*5.,foot*5.)));
      float next=.65*floor(p.y/.189+.45)+3.51+p.z-.94*sq(sin(p.x*.125));
      if(p.y<.48)c*=.38+.62*smoothstep(.0,.49,next);
      else c*=1.-.79*exp(-sq((p.z+7.41-.31*abs(p.x))*1.31));
      c*=1.-.78*exp(-sq((abs(p.x)-4.52)*1.58)-sq((p.z+4.17)*2.76));
    }else if(enamel){
      float gloss=pow(sat(1.-abs(ref.x*.77+ref.z*.32+.34)),12.);
      float rim=pow(sat(1.-abs(ref.y*.87+ref.x*.23-.4)),22.);
      c+=showLight*(vec3(.29,.074,.039)*gloss+vec3(.29,.09,.032)*grazing+vec3(.18,.055,.022)*rim);
      c+=shine*vec3(.53,.38,.27);
      c*=.49+.51*smoothstep(.74,1.75,p.y);
      // Footlights in the lamp wells graze each sail from below.
      float well=exp(-max(0.,p.y-.8)*.46)*(.70+.30*sin(p.x*.85+sec*.5));
      c+=ink*vec3(1.55,1.05,.62)*well*(.62+.46*level)*showLight*(.35+.65*abs(n.z))+vec3(.20,.055,.012)*well*(.5+.5*level)*showLight;
    }else if(metal){
      float bar=pow(.5+.5*cos(ref.y*7.+ref.z*1.6),2.);
      float base=kind==7. ? .58+.34*smoothstep(.85,3.,p.y) : .64;
      c=(c*.43+ink*(showLight*(.06+.7*bar+.29*grazing)+.47*shine+.33*wash))*base;
      c=esMetal(c,n,v,.29);
    }else if(kind==8.){
      vec2 q=p.xy*vec2(95.,147.);
      float vent=smoothstep(.14,.35,length(fract(q)-.5));
      c*=mix(vent,.71,sat(fwidth(q.x)));
    }else if(velvet){
      c=ink*(showLight*(.28+.55*pow(sat(1.-abs(n.y*.43+n.x*.68)),2.))+.34*wash);
      c*=.66+.34*smoothstep(.2,5.,p.y);
    }else c+=shine*.068;
    // Black-box venue. The lacquered blades carry the screen wash and
    // the foil inlays along the sides carry the answering wave.
    if(enamel||velvet)c*=.12+.88*mix(hall.y,hall.z,smoothstep(3.,6.,abs(p.x)));
    if(kind==7.||kind==3.)c*=.21+.79*response(.065*p.x+.05*p.y);
    // Warm strip lights sit under the gilt nosing of every tread.
    if(kind==3.&&p.y<1.6)c+=ink*vec3(1.15,.72,.36)*(.42+.30*level)*showLight*(.35+.65*hall.x)*(.72+.28*sin(p.x*1.1-sec*1.3+p.y*5.));
    if(kind==7.)c+=ink*vec3(1.10,.62,.26)*(.20+.34*level*pow(.5+.5*sin(p.y*1.25-sec*1.4+abs(p.x)*.6),3.))*showLight;
    c=c/(vec3(1.)+max(vec3(.0),c-.65)*.58);
    vec3 air=atmospheric*showLight;
    c=mix(c,air,.46*(1.-exp(-.006*sq(max(0.,distance(p,cameraPosition)-8.)))));
    gl_FragColor=vec4(c,1.);
   }
 `;
 // Existing glass, housing, yoke arms, brass spindle caps and pan bar stay
 // in their original batches. No static shell remains over the moving head.
 function bindFixture(geometry,name){
   const p=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
   const headNo=new Float32Array(p.count).fill(-1),joint=new Float32Array(p.count);
   const v=V(),local=V(),n=V();
   for(let j=0;j<p.count;j++){
     v.fromBufferAttribute(p,j);
     const id=(v.x>0?3:0)+(v.z>0?2:v.z< -3?1:0);
     const {mount,axis,cap}=lamps[id];
     local.subVectors(v,mount);
     if(local.lengthSq()>.49*.49)continue;
     if(name==='Blued'){
       const x=Math.abs(local.x),y=Math.abs(local.y),z=Math.abs(local.z);
       const arm=Math.abs(x-.235)<.0261&&Math.abs(z-.058)<.0001&&y<.321;
       const bar=Math.abs(x-.275)<.0001&&Math.abs(z-.105)<.0001&&Math.abs(y-.319)<.0616;
       if(!arm&&!bar)continue;
       joint[j]=arm?1:2
     }else if(name==='Aged')joint[j]=3;
     else if(name==='Glass'&&n.fromBufferAttribute(normal,j).dot(axis)>.999){
       cap.centre.add(v);cap.normal.add(n);cap.n++
     }
     headNo[j]=id
   }
   geometry.setAttribute('headNo',new T.BufferAttribute(headNo,1));
   geometry.setAttribute('joint',new T.BufferAttribute(joint,1))
 }
 const movingVertex=`
   vec3 v=position;
   mat3 frame=mat3(1.);
   if(headNo>=0.){
     int id=int(headNo);
     vec3 local=v-mount[id];
     if(joint==0.){
       frame=hinge[id];
       v=pivot[id]+frame*local;
     }else{
       frame=yoke[id];
       if(joint==3.&&abs(local.x)<.22)local.x=sign(local.x)*.147;
       v=pivot[id]+frame*local;
     }
   }
 `;
 const panels=`
   vec3 v=position;
   if(kind==2.||kind==7.){
     float side=sign(v.x);
     float a=.019*sin(sec*.28+side*.34)+.004*sin(sec*.6+1.1);
     if(v.y>=16.)a=0.;
     v.x+=side*a*max(0.,v.y-.815);
   }
 `;
 const variants=new Map();
 for(const {name,hex,geometry} of StageMesh.parts('vermilion')){
   const kind={Carbon:1,Step:1,Vermilion:2,Sealing:2,Cinnabar:2,Blued:9,Gilt:3,Aged:9,Velour:4,Glass:5,Socket:6,Edge:7,Flute:7,Strap:3,Grille:8}[name]||0;
   const fixture=kind===5||kind===6||kind===9;
   if(fixture)bindFixture(geometry,name);
   if(!variants.has(kind)){
     const mat=shader(code,{kind:{value:kind}});
     if(fixture){
       Object.assign(mat.uniforms,{hinge:{value:swivels},yoke:{value:pans},
         mount:{value:lamps.map(l=>l.mount)},pivot:{value:lamps.map(l=>l.pivot)}});
       mat.vertexShader='attribute float headNo,joint;uniform mat3 hinge[6],yoke[6];uniform vec3 mount[6],pivot[6];\n'+mat.vertexShader
          .replace('vec3 v=position;',movingVertex)
          .replace('worldP=(m*vec4(v,1.)).xyz;','norm=normalize(frame*norm);worldP=(m*vec4(v,1.)).xyz;');
     }else if(kind===2||kind===7){
       mat.vertexShader='uniform float kind;\n'+mat.vertexShader.replace('vec3 v=position;',panels)
     }
     if(kind===5||kind===6)mat.userData.skipBake=true;
     variants.set(kind,mat);
   }
   k.place(geometry,V(),V(1,1,1),Q(),hex,variants.get(kind));
 }
 // The golden sun of the house stands in the gap between the lacquer sails.
 const f=stageFinery(k),PI=Math.PI,tau=PI*2,sunY=4.15,sunZ=-4.75,gold=0xf0b45e;
 // When the centre LED cabinet is mounted the sun is flown out of its way.
 const stow=k.root.userData.centrepiece={value:0};
 const flown=m=>{m.uniforms.stow=stow;m.vertexShader='uniform float stow;\n'+m.vertexShader.replace('worldP=(m*vec4(v,1.)).xyz;','worldP=(m*vec4(v,1.)).xyz;worldP.y+=stow*14.;');return m};
 const ray=flown(f.own(shader(`void main(){
   vec3 n=normalize(norm),v=normalize(cameraPosition-worldP);
   float r=length(worldP.xy-vec2(0.,${sunY.toFixed(2)})),a=atan(worldP.y-${sunY.toFixed(2)},worldP.x);
   float run=pow(.5+.5*sin(r*3.1-sec*1.55),4.),turn=.5+.5*sin(a*3.+sec*.35);
   float sheen=.24+.62*pow(.5+.5*dot(reflect(-v,n),normalize(vec3(-.35,.62,.70))),5.);
   vec3 c=ink*sheen*(.42+.58*hall.y)+vec3(1.,.50,.16)*(.10+.62*run*(.35+.65*turn))*(.55+.62*level)*hall.y;
   gl_FragColor=vec4(c*showLight,1.);
 }`)));
 const sunGem=flown(f.crystal.clone());sunGem.userData.skipBake=true;Object.assign(sunGem.uniforms,U);sunGem.uniforms.stow=stow;
 for(let i=0;i<48;i++){
   const a=tau*i/48,long=i%4===0?2.42:i%2===0?1.92:1.52,r0=.86;
   k.place(k.geom('sun-ray',()=>new T.CylinderGeometry(.25,1,1,6)),V(Math.cos(a)*(r0+long)/2,sunY+Math.sin(a)*(r0+long)/2,sunZ+.02*(i%2)),
     V(i%4===0?.030:.020,long-r0,.016),Q(0,0,a-PI/2),gold,ray);
   if(i%2===0){
     const p=V(Math.cos(a)*(long+.07),sunY+Math.sin(a)*(long+.07),sunZ+.03);
     k.place(f.gem(),p,V(.042,.072,.042),Q(0,i),0xffdca6,sunGem)
   }
 }
 for(const [r,t] of [[.80,.040],[.90,.014],[1.42,.016],[1.86,.012]])k.place(k.geom('sun-ring'+r,()=>new T.TorusGeometry(r,t,8,96)),V(0,sunY,sunZ+.03),V(1,1,1),Q(),gold,ray);
 // Beaded strands: the red strings of the house, strung with running light.
 for(const s of [-1,1])for(let i=0;i<13;i++){
   const x=s*(3.0+i*.46),z=-3.05-.06*i-.10*(i%2),top=7.9,low=Math.max(4.55,5.15-.05*i+.42*Math.sin(i*.9));
   k.tube(V(x,low,z),V(x,top,z),.0045,0x7d1c1c,0,5);
   for(let y=low;y<top;y+=.165)f.light(V(x,y,z),.022+.008*((y*6|0)%2),(y*6|0)%3?0xffc27a:0xff6a4a);
   f.cut(V(x,low-.09,z),.030,.085,0xffd8a0);
   if(i%3===0)k.glow(V(x,low-.05,z+.04),.55,0xffa256,.5)
 }
 for(const s of [-1,1])f.chandelier(V(s*6.6,5.3,-1.15),.74,{tiers:2,top:8.6,arms:10,metal:gold,glass:0xffe0b8,flame:0xffb062});
});
