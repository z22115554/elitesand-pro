'use strict';
// White Room. Distances and source axes match the four Blender soft boxes.
// Lighting and metal highlights are evaluated per surface, not screen overlays.
LiveStages.add('studio', k => {
  const { V, shader, mood, hooks } = k;
  mood(0xfaf9f6,0xfff8ef,0xe7e8ea,V(-3.2,4.75,3.5));
  const gains=k.root.userData.lampGains=[1,1,1,1];
  const boxes = [
    // center, aim, colour temperature, dimensions, irradiance
    [[-3.2,4.75,3.5],[0,1.42,0],[1,.959,.924],3.7,2.7,45],
    [[4.2,2.9,2],[0,1.23,0],[.887,.949,1],1.7,3.3,33],
    [[-1.8,4.3,-3],[0,1.47,0],[1,.988,.973],3.3,.9,24],
    [[2.3,5.6,-3.8],[-.3,2.1,-10],[1,.985,.958],6,3,97]
  ];
  const lamps = {
    center:{value:boxes.map(([p]) => V(...p))},
    axis:{value:boxes.map(([p,q]) => V(...q).sub(V(...p)).normalize())},
    spectrum:{value:boxes.map(([,,rgb]) => V(...rgb))},
    shape:{value:boxes.map(([,,,w,h,p]) => V(w*.5,h*.5,p))},
    dimmer:{value:new k.T.Vector4(1,1,1,1)}
  };
  hooks.push((t,lvl)=>{
    // Slow key / fill cross-fade. Keep a stable white point across edits.
    lamps.dimmer.value.set(1+.041*Math.sin(.354*t),1-.032*Math.sin(.354*t),
      .94+.056*Math.cos(.46*t)+.063*lvl,.98+.044*Math.sin(.21*t+.27)+.025*lvl);
    for(let i=0;i<4;i++)lamps.dimmer.value.setComponent(i,lamps.dimmer.value.getComponent(i)*gains[i]);
  });
  const lights = `
  uniform vec3 center[4], axis[4], spectrum[4], shape[4];
  uniform vec4 dimmer;
  vec3 source(int i, vec3 n, out vec3 l){
    vec3 delta=center[i]-worldP;
    float d2=dot(delta,delta);
    l=delta*inversesqrt(max(.00001,d2));
    float solid=shape[i].z/(d2+dot(shape[i].xy,shape[i].xy));
    float incidence=sat(.078+.922*dot(l,n));
    float emission=sat(dot(axis[i],-l));
    return spectrum[i]*dimmer[i]*incidence*solid*emission;
  }
  vec3 litNormal(){
    vec3 n=normalize(norm);
    return dot(cameraPosition-worldP,n)<0.?-n:n;
  }`;
  const cove=shader(lights+`
  // A footprint is narrow at contact, broader towards the projected top.
  float shade(vec2 d,vec2 ray,float width){
    float t=clamp(dot(d,ray)/max(.001,dot(ray,ray)),0.,1.);
    vec2 delta=d-t*ray;
    float penumbra=width+t*.45;
    return exp(-dot(delta,delta)/(penumbra*penumbra))*(1.-.82*t);
  }
  void main(){
    vec3 n=litNormal();
    vec2 p=worldP.xz;
    vec2 stool=p-vec2(1.725,.874);
    vec3 illumination=vec3(0.);
    float floorMask=1.-smoothstep(.0,.05,worldP.y);
    for(int i=0;i<4;i++){
      vec3 l, lux=source(i,n,l);
      vec2 ray=-1.58*l.xz/max(.28,l.y);
      float arm=shade(stool,ray*.924,.094);
      float shadow=shade(p,ray,.168);
      illumination+=lux*(1.-floorMask*(.285*arm+.42*shadow*singer));
    }
    // Light wrap from the curved walls. The soft shoulder preserves detail
    // when a bright chorus raises the output.
    vec3 bounce=vec3(.968,.98,1.)*.532;
    vec3 radiance=1.-exp(-.97*illumination);
    vec3 reflectance=bounce+(.495*radiance);
    float contact=1.-.36*exp(-max(0.,length(stool)-.192)*53.)-.17*exp(-dot(stool,stool)*5.);
    vec2 footprint=p*vec2(3.55,11.7);
    contact*=1.-singer*(.315*exp(-dot(footprint,footprint))+.165*exp(-dot(p,p)*3.));
    reflectance=mix(reflectance,esDeck(reflectance,worldP,.72,.19)*contact,floorMask);
    float grain=(hash(gl_FragCoord.xy)-.5)/275.;
    vec3 paper=reflectance*vec3(1.,.998,.992)*pow(max(.0,showLight),.58);
    gl_FragColor=vec4(clamp(paper,vec3(0.),vec3(.985))+grain,1.);
  }`,lamps);
  const surface=lights+`
  uniform float gloss,rough,screen,grid;
  float lattice(vec2 p){
    vec2 pixels=fwidth(p);
    vec2 resolve=1.-smoothstep(vec2(.26),vec2(.69),pixels);
    vec2 braid=cos(6.283185*p)*resolve;
    return .5+.25*(braid.x+braid.y);
  }
  void main(){
    vec3 n=litNormal();
    vec3 eye=normalize(cameraPosition-worldP);
    vec3 r=reflect(-eye,n);
    vec3 tint=ink;
    vec3 base=vec3(.373,.376,.38);
    vec3 highlight=vec3(.0);
    float roughness=rough+.38*min(1.,length(fwidth(n)));
    for(int i=0;i<4;i++){
      vec3 l, lux=source(i,n,l);
      base+=lux*.369;
      // Intersect the reflection vector with each physical diffusion frame.
      vec3 across=normalize(cross(axis[i],vec3(0.,1.,0.)));
      vec3 vertical=cross(axis[i],across);
      float den=dot(r,axis[i]);
      vec3 d=center[i]-worldP;
      float depth=dot(d,axis[i])/min(-.0001,den);
      vec3 offset=depth*r-d;
      vec2 edge=abs(vec2(dot(offset,across),dot(offset,vertical)))-shape[i].xy;
      vec2 softness=vec2(.005+roughness*length(d));
      vec2 box=1.-smoothstep(-softness,softness,edge);
      float glint=box.x*box.y*step(.0,depth)*step(den,-.001);
      highlight+=spectrum[i]*dimmer[i]*glint;
    }
    float rim=pow(sat(1.-dot(n,eye)),4.);
    vec3 metalTint=mix(vec3(1.),tint,gloss);
    vec3 colour=tint*(base*.71+.085*rim);
    colour+=metalTint*highlight*(.42+.46*gloss)*(1.-rough*.67);
    float wrap=smoothstep(-.59,.58,r.x)*(1.-smoothstep(.79,.98,r.x));
    colour+=metalTint*wrap*.031;
    colour+=metalTint*(.116*rim+.046*smoothstep(-.47,.98,r.y));
    colour=mix(colour,esMetal(colour,n,eye,clamp(roughness,.22,.82)),gloss*.65);
    float alpha=1.;
    if(grid>.5){
      vec3 a=worldP-vec3(.375,1.78,.816);
      vec3 u=normalize(vec3(-.094,.993,-.04));
      float h=dot(a,u);
      vec3 p=a-h*u;
      float phase=atan(p.z,p.x)*.030;
      vec2 strand=vec2(h+phase,h-phase)*382.;
      float weave=lattice(strand);
      colour*=.127+1.58*weave;
      colour+=vec3(.075,.05,.028)*exp(-h*h*2100.)*(1.-weave);
    }
    if(screen>.5){
      vec2 strand=vec2(worldP.x*.565-worldP.z*.824,worldP.y)*1180.;
      float weave=lattice(strand);
      colour*=.59+.4*weave;
      alpha=.604+.109*rim+.148*(weave-.5);
    }
    gl_FragColor=vec4(colour*showLight,alpha);
  }`;
  const finish={
    Lacquer:[.34,.20],Rubber:[.02,.49],Champagne:[.87,.145],Steel:[.93,.104],
    Graphite:[.67,.134],Basket:[.71,.26],Veil:[.045,.36]
  };
  // Translate the complete authored assembly, including its boom, stand
  // and cable. The cyclorama and singer both stay in their original space.
  const move=V(.055,0,.584);
  const unit=V(1,1,1);
  for(const {name,geometry,hex} of StageMesh.parts('studio')){
    if(name==='Scoop'){
      k.place(geometry,V(),unit,k.Q(),hex,cove);
      continue
    }
    const [g,r]=finish[name]||[.08,.44];
    const screen=name==='Veil';
    const mat=shader(surface,{
      ...lamps,gloss:{value:g},rough:{value:r},
      screen:{value:Number(screen)},grid:{value:Number(name==='Basket')}
    },{transparent:screen,depthWrite:true});
    k.place(geometry,move,unit,k.Q(),hex,mat)
  }
  // A grip stand very close to the lens occludes the cut. Keep the post in
  // the scene depth pass so the lens can defocus its silhouette and glints.
  const postRadius=.048;
  const post=new k.T.Mesh(new k.T.CylinderGeometry(postRadius,postRadius,1.5,72,1,true),
    new k.T.ShaderMaterial({
      uniforms:{centerX:{value:0}},
      transparent:true,depthWrite:true,
      vertexShader:`
        varying vec3 n;
        varying vec2 clipXW;
        void main(){
          n=normalMatrix*normal;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          clipXW=gl_Position.xw;
        }`,
      fragmentShader:`
        uniform float centerX;
        varying vec3 n;
        varying vec2 clipXW;
        void main(){
          float x=normalize(n).x;
          float edge=.12*exp(-100.*(x+.72)*(x+.72))+.049*exp(-36.*(x-.76)*(x-.76));
          // A near-lens silhouette has a much larger circle of confusion
          // than the screen or the singer. Keep the middle fully opaque.
          float dx=abs(.5+.5*clipXW.x/clipXW.y-centerX);
          float coverage=1.-smoothstep(.229,.271,dx);
          gl_FragColor=vec4(vec3(.012,.014,.021)+vec3(.83,.88,1.)*edge,coverage);
        }`
    }));
  post.visible=false;
  post.renderOrder=100;
  k.glowGroup.add(post);
  k.root.userData.studioWipe=(lens,t,pose)=>{
    const u=pose.studioWipeX;
    post.visible=Number.isFinite(u);
    if(!post.visible)return;
    // Tangents to the cylinder span 54.6% of either camera's frame,
    // including the soft shoulders. Both views share a 50% silhouette.
    const m=lens.projectionMatrix.elements;
    const x=2*u-1+m[8];
    const left=Math.atan((x-.546)/m[0]),right=Math.atan((x+.546)/m[0]);
    const angle=(left+right)/2,d=postRadius/Math.sin((right-left)/2);
    post.position.set(Math.sin(angle)*d,0,-Math.cos(angle)*d).applyMatrix4(lens.matrixWorld);
    post.quaternion.copy(lens.quaternion);
    post.material.uniforms.centerX.value=u;
  };
});
