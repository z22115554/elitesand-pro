'use strict';
// Volumetric cones may cross the centre LED cabinet. Thin the haze out just in
// front of that bowed surface, or the depth test prints a hard ellipse on it.
// place: height, depth, scale, mounted.
const HazeWall={
 uniform:{value:new THREE.Vector4(0,0,1,0)},
 clock:{value:0},
 set(pos,on,lyrics=false){this.uniform.value.set(pos?.y||0,pos?.z||0,pos?.s||1,on?(lyrics?2:1):0)},
 vertex:'varying vec3 hazeAt;',
 clear:`uniform vec4 hazeWall;
 uniform float hazeClock;
 float hazeCell(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
 float hazeNoise(vec3 p){
   vec3 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
   vec4 k=vec4(mix(hazeCell(a),hazeCell(a+vec3(1.,0.,0.)),f.x),mix(hazeCell(a+vec3(0.,1.,0.)),hazeCell(a+vec3(1.,1.,0.)),f.x),
     mix(hazeCell(a+vec3(0.,0.,1.)),hazeCell(a+vec3(1.,0.,1.)),f.x),mix(hazeCell(a+vec3(0.,1.,1.)),hazeCell(a+1.),f.x));
   return mix(mix(k.x,k.y,f.y),mix(k.z,k.w,f.y),f.z);
 }
 // Hazer smoke hangs in the room, not on the lamp: every shaft reads one field.
 float hazeSmoke(vec3 at){
   return .66+.68*hazeNoise(at*vec3(.62,.46,.62)+vec3(-.11,-.05,.07)*hazeClock);
 }
 // Looking down a shaft stacks its whole length on the same pixels, and a cone
 // around the camera covers the frame. Both used to burn the picture white.
 float hazeSight(vec3 axis,vec3 eye,float near){
   float along=abs(dot(normalize(axis),eye));
   return (1.-.88*smoothstep(.30,.92,along))*smoothstep(.4,5.2,near);
 }
 float hazeClear(vec3 at){
   if(hazeWall.w<.5)return 1.;
   vec3 q=(at-vec3(0.,hazeWall.xy))/hazeWall.z;
   float off=q.z-.041*q.x*q.x;
   float inside=(1.-smoothstep(5.2,5.9,abs(q.x)))*(1.-smoothstep(2.17,2.8,abs(q.y)));
   float gain=1.-inside*(1.-smoothstep(.05,1.5,off));
   // Only thin the portion of a beam that the lens sees against the text.
   // The rays on either side keep their intensity and physical direction.
   if(hazeWall.w>1.5&&cameraPosition.z>at.z+.05&&q.z>0.){
     vec2 xy=q.xy+(at.xy-cameraPosition.xy)*(q.z/(cameraPosition.z-at.z));
     gain*=.16+.84*smoothstep(.64,1.20,length(xy/vec2(5.2,1.86)));
   }
   return gain;
 }
`,
 // Evaluate the physical clearance only. Lens-dependent dimming belongs to the shader.
 clearAt(x,y,z){
   const w=this.uniform.value,ramp=(a,b,v)=>{v=Math.min(1,Math.max(0,(v-a)/(b-a)));return v*v*(3-2*v)};
   const qx=x/w.z,qy=(y-w.x)/w.z,qz=(z-w.y)/w.z;
   return 1-(1-ramp(5.2,5.9,Math.abs(qx)))*(1-ramp(2.17,2.8,Math.abs(qy)))*(1-ramp(.05,1.5,qz-.041*qx*qx))
 },
 // A lamp hung just over the screen shines down its face: the middle of that
 // shaft is cleared and its far end was left behind as a floating ball. Dim a
 // shaft by as much as it comes back after having been cleared.
 passes(from,to){
   if(this.uniform.value.w<.5)return 1;
   let ahead=0,keep=1;
   for(let i=10;i>=0;i--){
     const k=i/10,c=this.clearAt(from.x+(to.x-from.x)*k,from.y+(to.y-from.y)*k,from.z+(to.z-from.z)*k);
     ahead=Math.max(ahead,c);keep=Math.min(keep,1-(ahead-c))
   }
   return keep
 },
 get fragment(){return 'varying vec3 hazeAt;'+this.clear},
 get uniforms(){return {hazeWall:this.uniform,hazeClock:this.clock}}
};
// Concert lighting follows the music clock. No frame counters, accumulated beat
// phases, camera-dependent random seeds or flash at each edit.
const LiveLighting=(()=>{
 const {sin,cos}=Math;
 function setOptions(input,place){
   for(const option of input.options){
     if(option.value!=='laser'&&option.value!=='laserBreak')continue;
     option.disabled=!rig[place];
     option.textContent=(option.value==='laser'?'雷射光網':'暗場綠雷射')+(option.disabled?'（此舞台無雷射）':'')
   }
 }
 function preview(t,mode){
   if(!mode||mode==='venue')return null;
   const deep=mode==='laserBreak',red=LiveStageDefaults.lighting.optics.laserBreak.redWash;
   const scan=pattern(t/.5,deep);
   const hit=.86*Math.exp(-5*(scan.clock-Math.floor(scan.clock)));
   return {fx:2,scan,phase:t*.83,drive:.81,hit,energy:.61,spread:1.17,master:deep?.46:.70,haze:deep?.76:.52,
     group:id=>.69+.14*hit+.28*cos(scan.clock*Math.PI-id*1.55),
     color:(arr,s)=>deep?Object.assign(arr,red[+(s>0)]):arr,laser:1,dark:deep?1:0,deep}
 }
 const sat=v=>Math.max(0,Math.min(1,v));
 const fade=x=>{x=sat(x);return x*x*(3-2*x)};
 // Paired mounting points in metres, measured on the finished venue meshes.
 // Deck = base centre on the floor. Truss = chord centre and tube radius.
 // The production meshes are still batched at install time, so a raycast
 // against root.children at that point would miss the stage floor.
 const rig={
   tidal:       {deck:[2.80,-.238,-1.28],truss:[3.10,4.99,-3.85],ring:true},
   // The front chord of the round chandelier truss.
   celestia:    {deck:[2.85,0,-2.20],truss:[3.60,7.90,-2.2758,.05]},
   aurora:      {deck:[3.15,-.0065,-3.55],truss:[4.47,8.295,-3.645,.042]},
   // The downstage chord clears the cable loom crossing the rear apertures.
   foundry:     {deck:[2.60,0,-2.50],truss:[3.12,8.494,-1.734,.042]},
   glacier:     {deck:[2.80,0,-2.20],truss:[3.60,7.65,-3.65,.0444]},
   vermilion:   {deck:[2.10,0,-2.50],truss:[3.60,6.60,-1.82,.042]},
   shore:       {deck:[1.56,-.006,-1.87],truss:[4.8165,6.93,-5.39,.042]},
   lumen:       {deck:[2.26,-.002,-1.89],truss:[2.583,8.472,-.844,.04]},
   abyss:       {deck:[2.55,-.0005,-3.40]},
   kagura:      {deck:[2.36,-.0015,-2.91]},
   nocturne:    {deck:[2.46,0,-1.42]},
   philharmonic:{deck:[4.28,-.0045,-.48]},
   pocket:      {deck:[2.22,-.058,-2.72]},
   noel:        {deck:[2.85,0,-2.65],truss:[5.20,8.065,-2.79,.042]}
 };
 // Bold, musical 6-bar call-and-response choreography:
 //   Bars 0-2: Liquid Sky overhead canopy sweeps smoothly down & back up (clean overhead sheet)
 //   Bars 2-4: Backlit upstage deck fans sweep into broad wings
 //   Bars 4-6: Full dual-layer climax with synchronized counter-breathing sweep
 //   laserBreak (dark red + emerald): hypnotic 2-bar backlit emerald curtain + high canopy
 function pattern(clock,deep,preset){
   const bar=Math.floor(clock/4);
   const cycle=((clock/4)%6+6)%6;
   // Smooth overlapping phase envelopes so formations trade lead cleanly every 2 bars (~4s)
   const wCanopy=deep?0.42:(fade((2.3-cycle)/.55)+fade((cycle-5.55)/.45));
   const wDeck=deep?1.0:(fade((cycle-1.65)/.55)*fade((4.45-cycle)/.55));
   const wDual=deep?0.0:(fade((cycle-3.65)/.55)*fade((5.95-cycle)/.45));
   const kind=deep?'prism':cycle<2?'canopy':cycle<4?'cathedral':'prism';
   // Expressive 2-bar sweep (full cycle every 8 beats ~4s) & 1-bar secondary tilt
   const sweep=.5-.5*cos(clock*Math.PI/4);
   const tilt=sin(clock*Math.PI/4);
   const open=.5-.5*cos(clock*Math.PI/2);
   const scan={clock,bar,kind,sweep,tilt,open,
     canopy:sat(wCanopy),deck:sat(wDeck),dual:sat(wDual)};
   if(preset==='flat'||preset==='pyramid'||preset==='prism'){
     scan.kind=preset==='flat'?'canopy':preset==='pyramid'?'cathedral':'prism';
     scan.canopy=+(preset==='flat');scan.deck=+(preset==='pyramid');scan.dual=+(preset==='prism');
     scan.fixedBank=true
   }
   return scan
 }
 const hues={
   blue:[[.15,.64,1],[.46,.42,1]],warm:[[1,.47,.16],[1,.79,.52]],
   violet:[[.7,.29,1],[.96,.35,.61]],show:[[.09,.86,1],[1,.26,.53]],
   venue:[[1,1,1],[1,1,1]]
 };
 // Module-level immutable constants and helpers to avoid per-frame allocations.
 const TARGET_INTRO=Object.freeze([0,1.35,0]);
 const TARGET_SOLO=Object.freeze([0,1.5,0]);
 const TARGET_DEFAULT=Object.freeze([0,1.4,0]);
 const WHITE_RGB=Object.freeze([1,1,1]);
 const CODA_RGB=Object.freeze([1,.012,.45]);
 const GREEN_RGB=Object.freeze([.18,.48,.72]);
 const TALK_TARGET=Object.freeze([0,1.54,0]);
 const isBreakCue=p=>!!p&&(p.label==='interlude'||p.label==='rap'||p.label==='solo')&&p.energy>.46;
 function findLastPartIndex(parts,t){
   if(!parts)return -1;
   for(let i=parts.length-1;i>=0;i--)if(parts[i].start<=t)return i;
   return -1
 }
 function findLastSnapPalette(snaps,t,fallback){
   for(let i=snaps.length-1;i>=0;i--)if(snaps[i].at<=t)return snaps[i].palette;
   return fallback
 }
 function findEventAt(events,t){
   for(let i=0;i<events.length;i++){
     const e=events[i];
     if(e.start<=t&&t<e.end)return e;
     if(e.start>t)break
   }
   return null
 }
 function findPhraseAt(phrases,t){
   for(let i=0;i<phrases.length;i++){
     const p=phrases[i];
     if(p.start<=t&&t<p.end)return p;
     if(p.start>t)break
   }
   return null
 }
 function findLastPunch(punches,t){
   for(let i=punches.length-1;i>=0;i--)if(punches[i]<=t)return punches[i];
   return undefined
 }
 function sampleEnv(envelope,hz,t,dt){
   const len=envelope.length;
   if(!len)return 118/255;
   let i=Math.round((t+dt)*hz);
   if(i<0)i=0;else if(i>=len)i=len-1;
   return (envelope[i]??118)/255
 }
 function hasArenaBankPatch(patch){
   if(!globalThis.ArenaLD?.banks)return false;
   const banks=ArenaLD.banks;
   for(const k in patch)if(Object.hasOwn(banks,k))return true;
   return false
 }
 // All trajectories are sampled from absolute song time, including during
 // scrubs, split previews and a second render for the key/fill output.
 // resting: the same frame with the sweep parked, for heads waiting their turn.
 function directLights(mode,bounds,t,beat,energy,fx,previous,crash,manualTail=false,climax=0,resting=false){
   const cfg=LiveStageDefaults.lighting.choreography;
   const dt=t-bounds.start,length=Math.max(.001,bounds.end-bounds.start);
   const progress=sat(dt/length);
   const pre=mode==='pre_chorus',chorus=mode==='chorus',verse=mode==='verse';
   const bridge=mode==='bridge',intro=mode==='intro',solo=mode==='ochisabi',tail=mode==='outro';
   const still=bridge||solo||intro||tail;
   const row=cfg[mode]||cfg.interlude;
   const from=cfg[previous]||row;
   const change=fade(dt/(chorus?.22:solo?.31:.55));
   const inv=1-change;
   const focusWeight=pre?fade(dt/Math.max(.001,length-cfg.lockSeconds)):0;
   const fanOut=chorus?fade(dt/Math.min(.36,.68*beat)):0;
   const follow=intro||solo?1:previous==='ochisabi'||previous==='intro'?inv:0;
   const target=intro?TARGET_INTRO:solo?TARGET_SOLO:TARGET_DEFAULT;
   const phase=resting?0:dt/beat*Math.PI/4,breath=cos(phase*.5),sweep=sin(phase);
   const swing=still?0:verse?.065:pre?1-focusWeight:chorus?fanOut:.72;
   const range=fx===0?.42:fx===1?.79:1;
   const sweepRange=chorus?range*(1+.26*climax):range;
   // Some analyses classify an entire instrumental coda as an outro.
   // Keep the front key available through a fast ending's focus pull.
   const finalWord=manualTail?bounds.start:track.phrases?.at(-1)?.end??bounds.start;
   const elapsed=Math.max(0,t-finalWord);
   const fadeTime=Math.min(4,Math.max(.45,bounds.end-finalWord-cfg.holdSeconds));
   const tailFade=tail&&!crash?fade((bounds.end-t)/fadeTime):1;
   const top=tail?1-fade(elapsed/1.6):1;
   const outerDim=pre?cfg.verse.outer+(row.outer-cfg.verse.outer)*focusWeight:from.outer+(row.outer-from.outer)*change;
   const targetRim=chorus?.55+.15*energy+.10*climax:row.rim;
   const rim=pre?cfg.verse.rim+(row.rim-cfg.verse.rim)*focusWeight:from.rim+(targetRim-from.rim)*change;
   const master=pre?cfg.verse.master+(row.master-cfg.verse.master)*focusWeight:
     tail?(.22+.5*top)*tailFade:
     chorus?row.master*(1+.06*climax):from.master+(row.master-from.master)*change;
   const choreo={mode,previous,since:dt,finale:false,progress,focusWeight,fanOut,target,follow,outerDim,still,swing,symmetry:!verse,
     aim,group,master,tailFade,top,phase,frame:row,rim,key:from.key+(row.key-from.key)*change,
     // Optional flat modifiers populated by score() to avoid wrapping closures per frame.
     _fest:0,_hit:0,_rich:0,_swBank:-1,_swAmt:0,_swWave:0,_inMix:0,_inSide:0};
   // pivot is the physical head centre. Do not mirror a random scan phase
   // or constrain the floor units to a plane behind the performer.
   function aim(out,pivot,base,floor=false){
     const x=pivot.x,side=Math.sign(x),span=Math.abs(x);
     if(bridge)out.set(x,floor?pivot.y+6:0,pivot.z+.06);
     else if(resting&&!still&&!pre&&!verse){
       // Parked columns frame the singer from upstage, inside the wide shot and
       // clear of the face, instead of leaving the picture or washing the skin.
       const open=chorus?fanOut:1;
       out.set(side*Math.max(1.6,span*.66+.7)*open,1.4+((floor?7:0)-1.4)*open,(floor?-1.6:-.9)*open)
     }else if(pre||chorus){
       const spread=pre?1-focusWeight:fanOut;
       const reach=pre?1.6+span*.90:1.25+span*.95+sweepRange*(1.26+.97*sweep);
       const height=floor?5.5+(chorus?.9*breath:0):0;
       const depth=(floor?-1.8:.45)+(chorus?sweepRange*1.55*cos(phase):0);
       out.set(side*reach*spread,1.4+(height-1.4)*spread,depth*spread)
     }else if(tail)out.set(x*.66,floor?2.4:0,floor?-1.3:0);
     else if(intro||solo)out.set(x*1.14,floor?4:0,pivot.z+.8);
     else if(verse)out.set(base.x+side*.075*range*breath,base.y,base.z+.055*range*sin(phase*.5));
     else out.set(side*(span*.8+1.1+range*sweep),floor?5.1:0,.9*range*cos(phase));
     if(choreo._fest){
       const travel=choreo.swing*(choreo._rich?1:.68);
       out.x+=travel*(1.07*sin(phase*1.5)-side*.63);
       out.z+=travel*.82*cos(phase)
     }
     const swAmt=choreo._swAmt;
     if(swAmt>0){
       const bank=choreo._swBank,wave=choreo._swWave;
       const tx=bank===1?x+wave*2.7:bank===2?x*.58+side*(1.05+.85*wave):x*1.3;
       out.x+=(tx-out.x)*swAmt;
       out.z+=swAmt*(floor?-.86:.94)*wave
     }
     const inMix=choreo._inMix;
     if(inMix>0&&!floor&&addresses.get(pivot)?.inner){
       const k=1.64/(pivot.y-1.64);
       const ix=side*(.69+.34*sin(phase+side*.48));
       out.x+=inMix*(ix+(ix-x)*k-out.x);
       out.z+=inMix*(-.97+(-.97-pivot.z)*k-out.z)
     }
     return out
   }
   function group(lane,floor=false){
     let v;
     if(tail)v=floor?(1.15+.8*(1-top))*tailFade:(1-fade((elapsed-.38*(lane%3))/.78))*row.outer;
     else if(still)v=outerDim;
     else if(verse)v=outerDim*(.94+.06*breath);
     else if(pre)v=outerDim*(.80+.24*focusWeight)*(1-LiveStageDefaults.lighting.library.focusTrim*focusWeight**3);
     else v=outerDim*(.89+.20*energy+.08*climax+.09*sweepRange*cos(phase*4));
     if(choreo._fest)v*=1.08+.31*choreo._hit;
     return v
   }
   return choreo
 }
 // Cue sheets are immutable over the life of a song. A seek (or a second
 // camera in preview) simply samples the same sheet, including the freezes.
 const sheets=new Map();
 // User colours travel with the cue. Keep the built-in song draw unchanged.
 function swatch(id){
   const book=LiveStageDefaults.lighting.palettes;
   return Object.hasOwn(book,id)?book[id]:globalThis.StagePalettes?.custom(id)
 }
 function showPlan(parts,name,beat,run){
   const {library:cfg,automaticLaserVenues}=LiveStageDefaults.lighting;
   const style=resolveEffectiveStyle(opts.style,track.audio,name);
   const pin=swatch(opts.showPalette)?opts.showPalette:null;
   const reduced=quickTweaks.lessFx||!opts.fx||style==='minimal';
   const zero=track.zero||0,stamp=[name,style,pin,beat,zero,track.world.seed,reduced,run].join('/');
   const cached=sheets.get(stamp);
   if(cached?.song===track&&cached.parts===parts)return cached.plan;
   const dark=automaticLaserVenues.includes(name);
   const fast=style==='fast'||track.audio?.visualPace==='fast',rock=style==='rock';
   const slow=reduced||['ballad','cinema','studio'].includes(style);
   let salt=track.world.seed>>>0;
   for(const letter of name+style)salt=Math.imul(salt^letter.charCodeAt(0),16777619)>>>0;
   const choose=list=>list[salt%list.length];
   const main=choose(rock?['crimsonWhite','iceMono','emeraldVoid','violetMagenta']:
     slow?['amberMidnight','violetMagenta','amberMidnight','iceMono']:
     fast?['neonDuo','iceMono','neonDuo','violetMagenta']:
     [dark?'iceMono':'amberMidnight','neonDuo','violetMagenta','crimsonWhite']);
   const palette=pin||main;
   const sections=parts||track.meta?.sections||[];
   const by=label=>sections.filter(p=>p.label===label);
   const choruses=by('chorus'),tail=by('outro').at(-1);
   const bar=beat*(track.audio?.timeSignature==='3/4'?3:4);
   const breaks=sections.filter(p=>['interlude','rap','solo'].includes(p.label));
   const peaks=sections.filter(p=>p.label==='chorus'||!slow&&breaks.includes(p)&&p.energy>.46);
   const down=t=>zero+Math.round((t-zero)/beat)*beat;
   const snaps=[],events=[],moves=[];
   // Split on musical downbeats, never on camera boundaries. A short tail
   // belongs to the preceding phrase. Keep the opening attack for the fan.
   const phrases=[];
   for(const p of peaks){
     const chorus=choruses.indexOf(p);
     const grid=down(p.start);
     let start=p.start,barAt=0,index=0;
     while(start<p.end){
       const barsLeft=(p.end-grid)/bar-barAt;
       const step=slow&&barsLeft>=10?6:4;
       const end=barsLeft>=7.5?grid+(barAt+step)*bar:p.end;
       phrases.push({start,end,index:index++,section:p.label,chorus,bar:barAt});
       start=end;barAt=Math.round((end-grid)/bar)
     }
   }
   // Three-act complementary gel arc across the song so chorus 1, bridge/interlude
   // and final chorus each feel distinct while staying harmonically cohesive.
   if(!pin&&!reduced){
     const arcs={
       iceMono:       rock?['iceMono','crimsonWhite','neonDuo']:['iceMono','emeraldVoid','violetMagenta'],
       crimsonWhite:  ['crimsonWhite','iceMono','amberMidnight'],
       amberMidnight: ['amberMidnight','violetMagenta','iceMono'],
       emeraldVoid:   ['emeraldVoid','iceMono','neonDuo'],
       violetMagenta: slow?['violetMagenta','amberMidnight','iceMono']:['violetMagenta','neonDuo','iceMono'],
       neonDuo:       ['neonDuo','crimsonWhite','violetMagenta']
     };
     const ring=arcs[main]||[main,'iceMono','violetMagenta'];
     const turn=choruses[1]||by('bridge')[0]||choruses[0];
     const changes=slow?[turn,choruses.at(-1)].filter((p,i)=>p&&(!i||p.start>turn.start+bar*8)):
       sections.filter(p=>p.label==='chorus'||p.label==='bridge'||breaks.includes(p));
     let stepIdx=0;
     for(const part of changes){
       const at=Math.max(0,down(part.start));
       if(at-(snaps.at(-1)?.at??-Infinity)<bar)continue;
       stepIdx=(stepIdx+1)%ring.length;
       snaps.push({at,palette:ring[stepIdx]})
     }
   }
   function add(effect,start,end){
     if(!(end>start)||events.some(e=>start<e.end&&end>e.start))return false;
     if(!moves.includes(effect)){
       if(moves.length>=(slow?3:cfg.moveLimit))return false;
       moves.push(effect)
     }
     events.push({effect,start,end});return true
   }
   // Reserve isolated downbeats before assigning long looks. A freeze cannot
   // collide with a blinder, another freeze or an LD phrase on the same bank.
   const accent=!slow&&(rock||fast&&(track.audio?.pulse?.hotRms||0)>=.78||style==='concert'&&(track.audio?.pulse?.hotRms||0)>=.74);
   const punches=[];
   const samples=track.audio?.energy||[],hz=track.audio?.energyRate||50;
   const read=t=>samples[Math.round(t*hz)]||0;
   const hits=[];
   for(const p of peaks){
     if(!slow&&p.label==='chorus'){
       punches.push(p.start);
       if(p.climax?.isFinal&&p.climax.start-p.start>=Math.max(4,bar*2)){
         punches.push(p.climax.start)
       }
     }
     for(let at=down(p.start)+bar;at+cfg.freezeDuration<p.end;at+=beat){
       const level=Math.max(read(at),read(at+.04),read(at+.08));
       if(level>=165)hits.push({at,weight:level+.6*Math.max(0,level-read(at-.09))})
     }
   }
   const freezes=[];
   for(const {at,weight} of hits.sort((a,b)=>b.weight-a.weight)){
     if(punches.some(t=>Math.abs(at-t)<2)||freezes.some(t=>Math.abs(at-t)<2))continue;
     if(accent&&freezes.length<cfg.freezeLimit&&freezes.every(t=>Math.abs(at-t)>=cfg.freezeCooldown)){
       if(add('strobeFreeze',at,at+cfg.freezeDuration))freezes.push(at)
     }else if(!slow&&weight>=201&&punches.every(t=>Math.abs(at-t)>=Math.max(7,bar*4)))punches.push(at)
   }
   punches.sort((a,b)=>a-b);
   if(!reduced&&tail&&dark&&(rock||slow&&main!=='amberMidnight'||main==='violetMagenta'||salt%3===0))
     add('magentaOutro',tail.start,tail.end);
   // Give each song its own alternating geometry and rhythmic response.
   // Never ask a wing-only rig for a truss or an auto ILDA look.
   const rhythm=fast||rock?'checkerBeat':'rippleChase';
   const geometry=dark?(salt%2?'eclipsePillars':'whiteMatrix'):'cathedralBeams';
   const other=dark?(salt%2?'whiteMatrix':'eclipsePillars'):'skySearch';
   const line=rock||salt%2?'iceLattice':'emeraldBlades';
   const kinetic=fast||rock
     ? ['crossSlash','thunderStomp','scissorSweep','strobeCascade','lightningSplit','cyberGrid','crownFan','laserCage','mirrorPulse','ballyhoo','spotlightDuel','horizonBurst','vortexSpin','prismWave','phoenixRise','grandFinale']
     : ['budokanHalo','phoenixRise','crownFan','starburstBloom','horizonBurst','prismWave','helixTwirl','dominoDrop','ballyhoo','vortexSpin','mirrorPulse','skySearch','crossSlash','tidalSwell','pendulumSwing','grandFinale'];
   const slowPool=['cathedralBeams','pendulumSwing','tidalSwell','fireflyDrift','budokanHalo','skySearch','prismWave','phoenixRise',geometry];
   // The last refrain opens the whole rig, so it never lands on parked columns.
   const parked=k=>['cathedralBeams','eclipsePillars','whiteMatrix'].includes(k);
   const breakPool=['crossSlash','ballyhoo','scissorSweep','spotlightDuel','laserCage','cyberGrid','dominoDrop','helixTwirl','vortexSpin','skySearch','cathedralBeams'];
   const chorusOrder=dark
     ? [kinetic[0],rhythm,kinetic[1],geometry,kinetic[2],line,kinetic[3],other,kinetic[4],kinetic[5],kinetic[6],kinetic[7],kinetic[8],kinetic[9],kinetic[10],kinetic[11],kinetic[12],kinetic[13],kinetic[14],kinetic[15]]
     : [kinetic[0],rhythm,kinetic[1],'cathedralBeams',kinetic[2],'checkerBeat',kinetic[3],kinetic[4],kinetic[5],kinetic[6],kinetic[7],kinetic[8],kinetic[9],kinetic[10],kinetic[11],kinetic[12],kinetic[13],kinetic[14],kinetic[15]];
   let sequence=salt%chorusOrder.length;
   const lastChorusIdx=Math.max(0,choruses.length-1);
   const finalSpecials=['grandFinale','phoenixRise','prismWave','budokanHalo','starburstBloom','crownFan','horizonBurst','skySearch'];
   // Give a distinct phrase to one bank at a time. A rise needs room
   // to finish and a held ballad gets less machinery than an up-tempo show.
   const picked=new Set();
   const chooseLook=(list,key)=>{
     const eligible=list.filter(k=>supports(name,'ld',k)&&!picked.has(k));
     if(!eligible.length)return null;
     const choice=eligible[(take+key) % eligible.length];
     picked.add(choice);return choice
   };
   const take=(salt^Math.imul(run,0x9e3779b1))>>>0;
   if(!reduced){
     const quiet=by('verse').filter(p=>p.end-p.start>=4*bar);
     if(quiet.length){
       const p=quiet[take%quiet.length],at=down(p.start+bar);
       const k=chooseLook((p.energy??.5)<.48||slow?['poolWaltz','rimDuet','screenFrame']:
         ['sideAisle','screenFrame','poolWaltz','rimDuet'],3);
       if(k)add(k,at,Math.min(p.end,at+4*bar))
     }
   }
   const clear=p=>!freezes.some(at=>at<p.end&&at+cfg.freezeDuration>p.start);
   const replies=phrases.filter(p=>clear(p)&&(p.chorus<0||p.chorus<lastChorusIdx&&p.index>0));
   const response=replies[take%Math.max(1,replies.length)];
   const finales=phrases.filter(p=>p.chorus===lastChorusIdx&&clear(p));
   const finish=finales.at(-1);
   const release=finales.length>1?finales[0]:null;
   for(const slot of phrases){
     const first=!slot.index,hook=slot.chorus>=0;
     // Keep a clean attack, then answer it on a bar boundary. Slow songs
     // use one long response per refrain and never trigger an auto freeze.
     if(slow&&!first||reduced)continue;
     const offset=first&&hook?bar:0;
     const start=Math.max(slot.start,down(slot.start+offset));
     const end=slot.end;
     if(end-start<bar*.8)continue;
     const isFinalHook=hook&&slot.chorus===lastChorusIdx&&choruses.length>1;
     let select=isFinalHook&&!first
       ? finalSpecials[(salt+slot.index)%finalSpecials.length]
       : !hook
       ? (dark&&sequence%4===0?(sequence%2?'emeraldBlades':'iceLattice'):breakPool[(salt+sequence)%breakPool.length])
       : slow
       ? slowPool[(salt+sequence)%slowPool.length]
       : chorusOrder[sequence%chorusOrder.length];
     const length=end-start;
     const hot=(sections.find(p=>p.start<=slot.start&&p.end>slot.start)?.energy??.6)>.56||read(start)>.65*255;
     // Don't break a staged build across a reserved white hit.
     if(length>=1.7*bar&&clear(slot)){
       let list;
       if(slot===finish&&hot&&!slow)
         list=['silverRise','irisBloom','houseRelay'];
       else if(slot===response&&!slow)
         list=hot?['splitCross','houseRelay','sideAisle','screenFrame']:['screenFrame','sideAisle'];
       else if(slot===release&&hot&&!slow)
         list=['houseRelay','splitCross','irisBloom'];
       else if(slow&&first&&slot.chorus===0)
         list=['poolWaltz','rimDuet','screenFrame'];
       if(list)select=chooseLook(list,slot.index+sequence)||select
     }
     if(isFinalHook&&parked(select))select=finalSpecials[(salt+slot.index)%finalSpecials.length];
     sequence++;
     const effect=moves.length<cfg.moveLimit||moves.includes(select)?select:
       chorusOrder.slice(sequence%chorusOrder.length).concat(chorusOrder).find(k=>moves.includes(k)&&!(isFinalHook&&parked(k)));
     if(!effect)continue;
     // Leave breathing room after a hit without restarting the phrase clock.
     let cursor=start;
     for(const at of freezes.filter(t=>t<end&&t+cfg.freezeDuration>start).sort((a,b)=>a-b)){
       if(at-cursor>=bar*.65)add(effect,cursor,at);
       cursor=at+cfg.freezeDuration
     }
     if(end-cursor>=bar*.65)add(effect,cursor,end)
   }
   const builds=sections.filter(p=>p.label==='intro'||p.label==='pre_chorus')
     .map(p=>p.label==='intro'?p:{...p,end:p.end-LiveStageDefaults.lighting.choreography.lockSeconds})
     .filter(p=>p.end-p.start>=3.2*bar);
   if(builds.length&&!reduced){
     const buildChoices=['heartbeatPulse','layerBuild','phoenixRise','dominoDrop','horizonBurst'];
     builds.slice(0,2).forEach((build,idx)=>{
       let pick=buildChoices[(salt+idx)%buildChoices.length];
       if((!idx&&!slow)||build.label==='pre_chorus')pick=chooseLook(['goldSteps','rearColumns','irisBloom'],idx)||pick;
       if(pick==='layerBuild'&&!supports(name,'ld','layerBuild'))pick='heartbeatPulse';
       add(pick,build.start,Math.min(build.end,build.start+bar*cfg.barsPerLook));
     });
   }
   const bridges=by('bridge');
   if(bridges.length&&!reduced){
     const br=bridges[0];
     if(br.end-br.start>=2.5*bar){
       const brPool=['cathedralBeams','skySearch','fireflyDrift','pendulumSwing','tidalSwell','budokanHalo'];
       add(brPool[salt%brPool.length],br.start,Math.min(br.end,br.start+bar*cfg.barsPerLook));
     }
   }
   if(!reduced&&moves.length<2){
     for(const p of [...by('verse'),...breaks,...choruses]){
       if(p.end-p.start>=2*bar&&add('rippleChase',p.start,Math.min(p.end,p.start+bar*cfg.barsPerLook)))break
     }
     if(moves.length<2&&tail)add('warmOutro',tail.start,tail.end);
     const solo=by('intro')[0]||by('ochisabi')[0]||by('verse').at(-1);
     if(moves.length<2&&solo)add('soloFollow',solo.start,Math.min(solo.end,solo.start+2*bar))
   }
   const plan={scene:name,run,style,palette,moves,snaps,punches,phrases,events:events.sort((a,b)=>a.start-b.start),side:salt&1?1:-1};
   if((dark||globalThis.StageLibrary?.get(name))&&globalThis.ArenaLD)plan.arena=ArenaLD.compile(sections,style,beat,salt,name);
   // PVW may sample a neighbouring shot locked against another performance.
   if(sheets.size>=4)sheets.delete(sheets.keys().next().value);
   sheets.set(stamp,{song:track,parts,plan});
   return plan
 }
 // Slot numbers in a DMX bank are often mirrored. Index physical apertures
 // once in world space so odd/even really alternates across the truss.
 const addresses=new WeakMap();
 function patchRows(lamps,projectors){
   const all=lamps.map(l=>l.pivot).filter(Boolean);
   const centre=all.some(p=>Math.abs(p.x)<.001);
   // The curved IMAG cabinet hides the first electric in Aurora. Give
   // downstage apertures priority for the pairs after the solo follow.
   const front=new Set(lamps.filter(l=>l.frontBank).map(l=>l.pivot));
   const order=p=>Math.abs(p.x)+(front.has(p)?-20:0);
   const rank=all.slice().sort((a,b)=>order(a)-order(b)||b.y-a.y||a.x-b.x);
   for(const high of [false,true]){
     const row=all.filter(p=>(p.y>2)===high).sort((a,b)=>a.x-b.x||a.z-b.z);
     row.forEach((p,i)=>{
       const lane=Math.abs(i-(row.length-1)/2),j=Math.max(0,Math.ceil(lane)-1);
       addresses.set(p,{slot:i,pair:row.length===2,x:i/Math.max(1,row.length-1),centre,rank:rank.indexOf(p),
         row:j,radial:j/Math.max(1,Math.floor(row.length/2)-1)})
     })
   }
   // Reserve an actual overhead pair for backlight. Do not steal the
   // follow spot, the gobo apertures, or the row behind the Aurora wall.
   for(const side of [-1,1]){
     const p=rank.find(p=>p.y>2.8&&p.x*side>.1&&(!front.size||front.has(p))&&!projectors.has(p));
     if(p)addresses.get(p).inner=true;
     const key=rank.find(p=>p.y>2&&p.x*side>.1);
     if(key)addresses.get(key).keyPair=true
   }
   // Three teams of mirrored pairs take turns to move: the floor, then the
   // inner and outer overheads. Neighbours stay together so a wave still reads.
   const pairs=[...new Set(all.filter(p=>p.y>2&&Math.abs(p.x)>.1).map(p=>Math.abs(p.x).toFixed(2)))].map(Number).sort((a,b)=>a-b);
   const floor=all.some(p=>p.y<=2)?1:0,split=Math.min(3-floor,pairs.length);
   for(const p of all){
     const a=addresses.get(p),i=pairs.findIndex(x=>Math.abs(x-Math.abs(p.x))<.011);
     a.team=p.y>2?floor+Math.max(0,Math.floor(i*split/Math.max(1,pairs.length))):0;
     // A lone pair answers itself: two bars moving, two bars held.
     a.teams=Math.max(2,floor+split)
   }
 }
 const BAR_PAIR=8,_rest=new THREE.Vector3();
 // How far each team is released from its parked angle. A pure function of song
 // time, back at zero wherever the look or the section changes under the heads.
 function takeTurns(plan,event,bounds,t,beat,everyone){
   let from=bounds.start,to=bounds.end;
   if(event){from=Math.max(from,event.start);to=Math.min(to,event.end)}
   else for(const e of plan.events){
     if(e.end<=t)from=Math.max(from,e.end);
     else if(e.start>t){to=Math.min(to,e.start);break}
   }
   const edge=(a,b)=>fade((t-a)/beat)*fade((b-t)/beat);
   if(everyone)return ()=>edge(from,to);
   const span=BAR_PAIR*beat,count=Math.max(1,Math.round((to-from)/span));
   const k=Math.min(count-1,Math.max(0,Math.floor((t-from)/span)));
   const w=edge(from+k*span,k===count-1?to:from+(k+1)*span);
   const lead=k+Math.round((from-bounds.start)/span)+(plan.side>0?1:0);
   return a=>!a||a.team===lead%a.teams?w:0
 }
 const _prismL=[1,1,1],_prismR=[1,1,1];
 function prismHue(h,out){
   const k=((h%1)+1)%1*6,i=Math.floor(k),f=k-i,q=1-f;
   let r=0,g=0,b=0;
   if(i===0){r=1;g=f;b=.08}else if(i===1){r=q;g=1;b=.08}else if(i===2){r=.08;g=1;b=f}
   else if(i===3){r=.08;g=q;b=1}else if(i===4){r=f;g=.08;b=1}else{r=1;g=.08;b=q}
   out[0]=r;out[1]=g;out[2]=b;return out;
 }
 const concertShows=new Set([
   'crownFan','crossSlash','skySearch','heartbeatPulse','prismWave','ballyhoo','strobeCascade','cathedralBeams',
   'budokanHalo','scissorSweep','dominoDrop','helixTwirl','horizonBurst','vortexSpin',
   'lightningSplit','pendulumSwing','starburstBloom','laserCage','tidalSwell','mirrorPulse',
   'phoenixRise','cyberGrid','spotlightDuel','fireflyDrift','thunderStomp','grandFinale',
   'rearColumns','irisBloom','splitCross','rimDuet','goldSteps','sideAisle','houseRelay','silverRise','screenFrame','poolWaltz'
 ]);
 // The apron, rear row and fly grid use real fixture positions. Light levels
 // and targets deliberately share the same clock, even during seeks and PVW.
 const arrangements=new Set(['rearColumns','irisBloom','splitCross','rimDuet','goldSteps',
   'sideAisle','houseRelay','silverRise','screenFrame','poolWaltz']);
 function arrange(effect,clock,span){
   const beats=Math.min(16,Math.max(4,span));
   const u=clock/beats,phase=u-Math.floor(u),breath=.5-.5*cos(2*Math.PI*phase);
   const rise=fade((u-.12)/.76),trail=fade((u-.57)/.41);
   const iris=1-fade(phase/.38)+fade((phase-.44)/.39);
   const sparse=effect==='rimDuet'||effect==='poolWaltz';
   const haze=effect==='poolWaltz'?.47:effect==='goldSteps'?.73:effect==='houseRelay'?1.22:
     effect==='silverRise'?1.08+.41*rise:effect==='rimDuet'?1.69:1.34;
   const screen=effect==='screenFrame'?1:effect==='rimDuet'?.075:sparse?.31:
     effect==='goldSteps'?.24+.37*rise:effect==='houseRelay'?.33:.59;
   const deck=effect==='goldSteps'?1:effect==='rimDuet'?.09:sparse?.45:.65;
   const crowd=effect==='houseRelay'?1:effect==='silverRise'?trail:0;
   const wings=effect==='rimDuet'?.1:effect==='poolWaltz'?.34:1;
   const follow=effect==='rimDuet'?.74:effect==='goldSteps'?.36:0;
   function level(p,a){
     const high=p.y>2,side=p.x>=0?1:-1,x=a.radial;
     if(Math.abs(p.x)<.01)return 0;
     switch(effect){
       case 'rearColumns':
         return high?.08:1.18*fade((u*1.22-x*.88+.055)/.115);
       case 'irisBloom':
         return high?(.65+.45*iris)*(a.pair||a.row%2===0?1:.28):.13+.27*iris;
       case 'splitCross':
         return (.6+.51*(high?1:-1)*side*sin(clock*Math.PI/2))*(a.row%2?.45:1.16);
       case 'rimDuet':return a.keyPair?1.38:0;
       case 'goldSteps':
         return high?.15+.68*rise:(.27+.77*fade((rise-x*.7)/.29));
       case 'sideAisle':
         return x<.31&&!a.pair?0:.61+.52*(.5+.5*cos(clock*Math.PI/4-x*3));
       case 'houseRelay':
         return high?.12:.12+.42*fade(1-Math.abs((a.x-.5)*1.6-.82*sin(clock*Math.PI/4)));
       case 'silverRise':
         return high?(.19+.84*fade((rise-.23-.34*x)/.39))*(a.row%2?.54:1):
           1.08*fade((u-.29*x+.09)/.29);
       case 'screenFrame':return x<.44&&!a.pair?0:.76+.27*breath;
       case 'poolWaltz':return a.keyPair?1.72:0
     }
   }
   function aim(out,p,base,floor=false){
     const a=addresses.get(p),x=a?.radial??.5,side=Math.sign(p.x)||1;
     switch(effect){
       case 'rearColumns':
         return out.set(p.x,floor?p.y+7:0,p.z+(floor?-.24:.12));
       case 'irisBloom':{
         const arc=(x-.5)*Math.PI*.92,r=1.48+3.21*iris;
         return out.set(side*(.97+r*.74*cos(arc)),floor?5.4:0,-.73+r*.61*sin(arc))
       }
       case 'splitCross':{
         const inside=!!(a?.row%2)!==floor;
         return out.set(side*(inside?1.24+x*.52:5.2+x*3.85),floor?6.36:0,-1.04+.45*x)
       }
       case 'rimDuet':return out.set(side*.69,0,-.93);
       case 'goldSteps':return out.set(side*(1.5+x*2.85),floor?1.34+rise*4.2:0,1.8-rise*4.91);
       case 'sideAisle':return out.set(p.x+side*(floor?-.21:.21),floor?6.84:0,p.z+(floor?-1:1)*(.56+.46*breath));
       case 'houseRelay':return out.set(p.x+side*1.16,floor?4.9:0,p.z+.88);
       case 'silverRise':{
         const lift=fade((u-.22*x)/.54);
         return out.set(p.x+side*(.17+trail*2.29),floor?.84+lift*7.6:0,
            floor?p.z-2.36*(1-lift):-1.02+trail*(3.72+x*.92))
       }
       case 'screenFrame':return out.set(side*(4.26+x*2.18),floor?6.1:0,-1.56+.94*x);
       case 'poolWaltz':{
         const ang=clock*Math.PI/12;
         return out.set(side*1.76*cos(ang),0,-.29+side*1.57*sin(ang))
       }
     }
   }
   return {level,aim,clock,haze,screen,deck,crowd,wings,follow,rise,trail,iris}
 }

 const _cyberL=Object.freeze([.04,.94,1]),_cyberR=Object.freeze([1,.08,.58]);
 const _boltL=Object.freeze([.88,.96,1]),_boltR=Object.freeze([.45,.72,1]);
 function samplePlan(plan,t,beat,event,palette,spanBeat=beat){
   const cfg=LiveStageDefaults.lighting.library;
   const effect=event?.effect||'',dt=event?t-event.start:0;
   const hard=['whiteMatrix','eclipsePillars','strobeFreeze'].includes(effect);
   const baseSwatch=swatch(palette);
   let {left,right,back}=baseSwatch;
   if(effect==='goldSteps'){
     left=[1,.47,.06];right=[1,.69,.21];back=[.14,.043,.012]
   }else if(effect==='silverRise'){
     left=[.67,.84,1];right=[.91,.97,1];back=[.19,.26,.36]
   }else if(effect==='rimDuet'){
     left=[1,.57,.24];right=[.46,.73,1];back=[.018,.016,.036]
   }else if(effect==='prismWave'||effect==='grandFinale'){
     const h=t*(effect==='grandFinale'?.24:.16);
     left=prismHue(h,_prismL);
     right=prismHue(h+.33,_prismR);
   }else if(effect==='cyberGrid'){
     left=_cyberL;right=_cyberR;
   }else if(effect==='lightningSplit'){
     left=_boltL;right=_boltR;
   }
   const freeze=effect==='strobeFreeze';
   const envelope=effect==='magentaOutro'?1-fade(dt/(event.end-event.start)):
     freeze?fade(dt/.045)*fade((event.end-t)/.085):1;
   const clock=dt/beat,n=Math.floor(clock),edge=fade((dt-n*beat)/cfg.checkerEdge);
   const formation=arrangements.has(effect)?arrange(effect,clock,(event.span??event.end-event.start)/spanBeat):null;
   const count=cfg.buildBars[Math.floor(clock/4)]??Infinity;
   const centreFollow=effect==='layerBuild'&&count===1&&track.world.scene!=='tidal';
   function level(value,pivot){
     if(centreFollow||effect==='iceLattice'||effect==='soloFollow')return 0;
     if(effect==='emeraldBlades')return pivot.x*plan.side<0?.68:0;
     if(freeze)return value+(1.25-value)*envelope;
     const addr=addresses.get(pivot);
     if(!addr)return value;
     if(formation)return formation.level(pivot,addr);
     if(effect==='checkerBeat')return value*(.055+1.22*((addr.slot+n)%2?1-edge:edge));
     if(effect==='layerBuild'){
       // On a truss with a solo centre head, trade it for symmetric pairs.
       const first=addr.centre&&count>1&&Number.isFinite(count)?1:0;
       return addr.rank>=first&&addr.rank<first+count?1.08:0
     }
     if(effect==='rippleChase'){
       const lane=plan.side<0||addr.pair?addr.x:Math.abs(2*addr.x-1);
       const phase=clock/cfg.waveBeats-.78*lane;
       const d=phase-Math.round(phase);
       return 1.28*Math.exp(-d*d*75)+.055
     }
     if(effect==='crownFan'){
       const cyc=((clock%8)+8)%8;
       const burst=cyc<1.2?1.24:.76+.34*Math.exp(-(cyc-1.2)*.6);
       return value*burst
     }
     if(effect==='crossSlash'){
       const half=Math.floor(clock*2);
       const active=(pivot.x>=0)===(half%2===0);
       return value*(active?1.26:.28)
     }
     if(effect==='skySearch'){
       return value*(.82+.32*sin(clock*.55+addr.x*Math.PI))
     }
     if(effect==='heartbeatPulse'){
       const f=((clock*.5)%1+1)%1;
       const p1=Math.exp(-26*f*f),p2=.76*Math.exp(-32*(f-.24)*(f-.24));
       return value*(.14+1.18*Math.min(1,p1+p2))
     }
     if(effect==='prismWave'){
       return value*(.68+.46*sin(clock*.9-addr.x*Math.PI*2))
     }
     if(effect==='ballyhoo'){
       return value*(.78+.42*sin(clock*1.4+addr.slot*1.1))
     }
     if(effect==='strobeCascade'){
       const lane=plan.side<0?addr.x:1-addr.x;
       const ph=((clock*2-lane*1.4)%1+1)%1;
       return value*(.08+1.32*Math.exp(-ph*11))
     }
     if(effect==='cathedralBeams'){
       const wave=.5+.5*sin(clock*.45+addr.slot*Math.PI);
       return value*(.48+.72*wave)
     }
     if(effect==='budokanHalo'){
       return value*(.76+.42*(.5+.5*cos(clock*.78+addr.x*Math.PI*2)))
     }
     if(effect==='scissorSweep'){
       const f=((clock*.5)%1+1)%1;
       return value*(.34+.96*Math.exp(-f*5.5))
     }
     if(effect==='dominoDrop'){
       const lane=plan.side<0?addr.x:1-addr.x;
       const ph=((clock*.5-lane*.85)%1+1)%1;
       return value*(.18+1.14*Math.exp(-ph*7))
     }
     if(effect==='helixTwirl'){
       const dir=pivot.x>=0?1:-1;
       return value*(.56+.62*(.5+.5*sin(clock*1.2*dir+addr.slot*1.2)))
     }
     if(effect==='horizonBurst'){
       const cyc=((clock%4)+4)%4;
       return value*(cyc<.65?1.32:.48+.52*(1-fade((cyc-.65)/2.4)))
     }
     if(effect==='vortexSpin'){
       return value*(.66+.52*(.5+.5*sin(clock*1.5-addr.x*Math.PI*2)))
     }
     if(effect==='lightningSplit'){
       const cyc=((clock%4)+4)%4;
       const sideHit=(Math.floor(clock/4)%2===0)?pivot.x<0:pivot.x>=0;
       const bolt=Math.exp(-36*cyc*cyc)+.85*Math.exp(-42*(cyc-.18)*(cyc-.18));
       return value*(sideHit?.12+1.36*Math.min(1,bolt):.08)
     }
     if(effect==='pendulumSwing'){
       return value*(.68+.38*(.5+.5*cos(clock*.78)))
     }
     if(effect==='starburstBloom'){
       const dist=Math.abs(addr.x-.5)*2;
       const ph=((clock*.75-dist*.65)%1+1)%1;
       return value*(.26+1.06*Math.exp(-ph*6.5))
     }
     if(effect==='laserCage'){
       const off=((clock+.5)%1+1)%1;
       return value*(.32+.96*Math.exp(-off*8))
     }
     if(effect==='tidalSwell'){
       const wave=.5+.5*sin(clock*.62-addr.x*Math.PI*1.6);
       return value*(.28+.92*wave*wave)
     }
     if(effect==='mirrorPulse'){
       const outer=Math.abs(addr.x-.5)>.26;
       const beatEven=n%2===0;
       return value*((outer===beatEven)?1.26:.18)
     }
     if(effect==='phoenixRise'){
       const cyc=((clock%8)+8)%8;
       const lift=fade(cyc/3.2);
       return value*(.32+.98*lift)
     }
     if(effect==='cyberGrid'){
       const tick=Math.floor(clock*4);
       return value*((addr.slot+tick)%3===0?1.28:.24)
     }
     if(effect==='spotlightDuel'){
       const turn=Math.floor(clock)%3;
       const active=(addr.slot%3)===turn;
       return value*(active?1.34:.10)
     }
     if(effect==='fireflyDrift'){
       const w=.5+.5*sin(clock*.42+addr.slot*2.37);
       return value*(.14+.94*w*w*w)
     }
     if(effect==='thunderStomp'){
       const f=((clock%1)+1)%1;
       return value*(.16+1.32*Math.exp(-f*9.5))
     }
     if(effect==='grandFinale'){
       const shimmer=.86+.40*(.5+.5*sin(clock*2.2+addr.slot*1.4));
       return value*shimmer
     }
     return value
   }
   return {plan,palette,effect,formation,centreFollow,side:plan.side,left,right,back,laserLeft:left,laserRight:right,hard,envelope,level}
 }
 function timeline(run=globalThis.ShotPlanner?.salt?.()||0){
   if(!track?.world||track.world.scene==='studio')return null;
   const sheet=typeof session!=='undefined'&&session.play?.lightSheet;
   if(sheet&&sheet.scene===track.world.scene&&sheet.run===run&&Array.isArray(sheet.events))return sheet;
   return showPlan(typeof sourceShots==='undefined'?null:sourceShots?.parts,
     track.world.scene,Math.max(.26,track.beat||.5),run)
 }
 // Share the same patch list with the desk and the renderer. Small venues
 // have two wing heads and a floor ILDA pair, but no overhead projectors.
 const sections=['intro','verse','pre_chorus','chorus','finale','ochisabi','bridge','interlude','outro'];
 const sweepBanks={fan:0,parallel:1,cross:2};
 function supports(name,key,value){
   if(!Object.hasOwn(rig,name)){
     const stage=globalThis.StageLibrary?.get(name);
     if(!stage)return false;
     if(key==='palette')return !!swatch(value);
     if(['master','haze','speed','section'].includes(key))return true;
     if(!stage.lights||stage.config.lights==='original')return false;
     if(key==='ld')return ['auto','off','rippleChase','checkerBeat','strobeFreeze','warmOutro','soloFollow','irisBloom','rearColumns','splitCross','silverRise','whiteMatrix','layerBuild'].includes(value)||concertShows.has(value);
     return key==='sweep'&&(['auto','off'].includes(value)||Object.hasOwn(sweepBanks,value))
   }
   if(key==='palette')return !!swatch(value);
   if(!value||value==='auto'||value==='off')return true;
   if(key==='ld'){
     switch(value){
       case 'goldSteps':return name==='tidal';
       case 'splitCross':case 'silverRise':case 'rearColumns':return ['tidal','aurora','noel'].includes(name);
       case 'screenFrame':return LiveStageDefaults.lighting.automaticLaserVenues.includes(name);
       case 'sideAisle':case 'irisBloom':return !['abyss','kagura','pocket'].includes(name);
       case 'iceLattice':case 'emeraldBlades':return !!rig[name].truss;
       case 'eclipsePillars':case 'magentaOutro':return LiveStageDefaults.lighting.automaticLaserVenues.includes(name);
       case 'whiteMatrix':case 'layerBuild':return !['abyss','kagura','pocket'].includes(name);
       case 'rippleChase':case 'checkerBeat':case 'strobeFreeze':case 'warmOutro':case 'soloFollow':return true;
       default:return concertShows.has(value)
     }
   }
   if(key==='laser')return ['flat','prism'].includes(value)?!!rig[name].truss:
     ['laser','laserBreak','pyramid'].includes(value);
   if(key==='blinder')return hasBlinder(name);
   if(key==='sweep')return Object.hasOwn(sweepBanks,value);
   if(key==='section')return sections.includes(value);
   return ['master','haze','speed'].includes(key)
 }
 const trim=(value,min=0)=>Number.isFinite(value)?Math.max(min,Math.min(2,value)):1;
 const emptyPatch={};
 const lineEffect=e=>e==='iceLattice'||e==='emeraldBlades';
 // Override only the sample being rendered. The cached song plan is also
 // read by the other cameras, VJ and FX; editing it would leak across cues.
 function manualEvent(patch,shot,t,beat){
   const effect=patch.ld;
   if(effect==='off')return null;
   const start=patch.ldStart??shot.start;
   const tail=effect==='warmOutro'||effect==='magentaOutro';
   const end=effect==='strobeFreeze'?start+LiveStageDefaults.lighting.library.freezeDuration:
     patch.ldEnd>start?patch.ldEnd:tail?start+beat*16:Infinity;
   if(t<start||t>=end)return null;
   return {effect,start,end,span:patch.ldSpan??end-start}
 }
 // A separate render pass can still be showing the song on PVW. Keep the
 // conversation wash independent of song time, desk faders and the LD cache.
 // Only the immutable settings are shared. The renderer annotates each cue.
 const talkWash=Object.freeze({
   key:.87,mix:.10,rim:.18,master:.74,outer:.54,haze:0,
   left:Object.freeze([1,.90,.78]),right:Object.freeze([.78,.88,1])
 });
 function talkColor(out,side){
   const rgb=side>0?talkWash.right:talkWash.left;
   out[0]=rgb[0];out[1]=rgb[1];out[2]=rgb[2];
   return out
 }
 function talkAim(out,pivot,base,floor=false){
   // Park the rig upstage, away from the singer's eyes and the chat lens.
   return floor?out.set(pivot.x,pivot.y+5,pivot.z-.55):
     out.set(.82*pivot.x,0,Math.min(-.85,pivot.z+.42))
 }
 const talkLevel=(lane,floor=false)=>floor?.14:.32;
 // Lights off: no fixtures or shafts. The face keeps its key against a dimmer venue.
 const talkUnlit=Object.freeze({...talkWash,rim:.05,master:.34,outer:.2});
 const noLevel=()=>0;
 // When drifting, the back light breathes and drifts through soft gel pairs behind
 // the performer. The face light never moves, so skin stays the same all evening.
 const talkGels=[[talkWash.left,talkWash.right],[[1,.70,.56],[.74,.66,1]],
   [[.62,.88,1],[.70,1,.90]],[[1,.72,.82],[.60,.76,1]]];
 const talkMoving=Object.freeze({...talkWash,rim:.34,haze:1.75});
 function talkDrift(s){
   const hold=26,at=s/hold,k=Math.floor(at),w=fade((at-k-.62)/.38);
   const a=talkGels[k%talkGels.length],b=talkGels[(k+1)%talkGels.length];
   const [left,right]=a.map((rgb,i)=>rgb.map((v,j)=>v+(b[i][j]-v)*w));
   return {left,right,
     color(out,side){
       const rgb=side>0?right:left;
       for(let j=0;j<3;j++)out[j]+=(rgb[j]-out[j])*.72;
       return out
     },
     aim(out,pivot,base,floor=false){
       const swing=Math.sin(s*.19+pivot.x*.55);
       if(floor)return out.set(pivot.x*.72+1.5*swing,pivot.y+5,pivot.z-.55);
       // The shafts lean in and cross behind the shoulders, never over the face.
       return out.set(pivot.x*.34+1.15*swing,0,Math.min(-1.7,pivot.z+.2)-.35*Math.sin(s*.13))
     },
     group:(lane,floor=false)=>(floor?.34:.92)*(1+.34*Math.sin(s*.27+lane*1.7))}
 }
 function talkCue(chat=0,unlit=false){
   const drift=chat>0&&!unlit?talkDrift(chat):null;
   // The studio is lit by its own cyclorama. Dimming that would only turn white into grey.
   const row=unlit&&track?.world?.scene!=='studio'?talkUnlit:drift?talkMoving:talkWash,group=unlit?noLevel:drift?drift.group:talkLevel;
   const choreo={mode:'talk',frame:row,still:true,symmetry:true,
     phase:0,progress:0,focusWeight:0,fanOut:0,swing:0,blinderBurst:0,
     outerDim:row.outer,master:row.master,key:row.key,rim:row.rim,
     follow:.16,target:TALK_TARGET,aim:drift?drift.aim:talkAim,group,tailFade:1,top:1};
   // Null LD also disarms the native VJ feeds and the independent SFX bus.
   return {talk:true,sec:'talk',choreo,master:row.master,group,color:drift?drift.color:talkColor,
     rimLeft:drift?drift.left:row.left,rimRight:drift?drift.right:row.right,ld:null,showPalette:null,fx:0,sfx:{events:[]},
     phase:0,drive:0,energy:0,hit:0,spread:0,laser:0,blinder:0,blinderBurst:0,
     dark:0,deep:false,haze:row.haze,hazeTrim:0,rays:0}
 }
 function score(t,a,look){
   if(look?.talk===true)return talkCue(look.chat,look.unlit);
   if(!look?.shot||track.world.scene==='studio')return null;
   const {shot:s,light,hasKey}=look;
   const optics=LiveStageDefaults.lighting.optics;
   const name=track.world.scene,hasLaser=!!rig[name],concert=hasBlinder(name);
   const less=quickTweaks.lessFx,fx=less||opts.style==='minimal'?0:opts.fx,rich=fx===2;
   const beat=Math.max(.26,track.beat||.5),beats=(t-(track.zero||0))/beat;
   const envelope=track.audio?.energy||[],hz=track.audio?.energyRate||50;
   let sum=0;
   for(let j=-6;j<=6;j++)sum+=sampleEnv(envelope,hz,t,j*.055)*(7-Math.abs(j));
   const energy=sat(sum/49),onset=sat((sampleEnv(envelope,hz,t,0)-sampleEnv(envelope,hz,t,-.105))*2.6);
   const hit=Math.exp(-5*(beats-Math.floor(beats)))*(.43+.57*energy)+.17*onset;
   const parts=typeof sourceShots!=='undefined'?sourceShots?.parts:null;
   const index=findLastPartIndex(parts,t);
   const part=index>=0?parts[index]:undefined;
   const patch=globalThis.ProShow?.read?.(s,t)||emptyPatch;
   const hasPatch=patch!==emptyPatch;
   const masterTrim=hasPatch?trim(patch.master):1,hazeTrim=hasPatch?trim(patch.haze):1;
   const speed=hasPatch?trim(patch.speed,.25):1,motionBeat=beat/speed;
   const laserOpt=hasPatch&&!less&&patch.laser&&patch.laser!=='auto'&&supports(name,'laser',patch.laser)?patch.laser:null;
   const manualLaser=laserOpt&&laserOpt!=='off';
   const sweep=hasPatch&&!less&&patch.sweep&&patch.sweep!=='auto'&&supports(name,'sweep',patch.sweep)?patch.sweep:null;
   const ldMode=hasPatch&&!less&&patch.ld&&patch.ld!=='auto'&&supports(name,'ld',patch.ld)?patch.ld:null;
   const blinderMode=hasPatch&&!less&&patch.blinder&&patch.blinder!=='auto'&&supports(name,'blinder',patch.blinder)?patch.blinder:null;
   const secOverride=hasPatch&&patch.section&&patch.section!=='auto'&&supports(name,'section',patch.section)?patch.section:null;
   const atmosphere=s.cueEdit?.atmosphere||opts.atmosphere||'auto';
   const requested=laserOpt||atmosphere;
   const manual=manualLaser||requested==='laser'||requested==='laserBreak';
   const auto=requested==='auto'&&fx>0&&LiveStageDefaults.lighting.automaticLaserVenues.includes(name);
   const saved=patch.ldTrack?.scene===name?patch.ldTrack:null;
   const locked=s.cueEdit?.locked&&!saved;
   const plan=timeline(saved?.run);
   const manualFan=hasPatch&&!less&&patch.fan&&patch.fan!=='off'&&!laserOpt;
   const pin=globalThis.StagePalettes?.preview||(hasPatch&&swatch(patch.palette)?patch.palette:null)||
     (globalThis.StagePalettes?.custom(plan.palette)?plan.palette:null);
   const palette=pin||findLastSnapPalette(plan.snaps,t,plan.palette);
   const override=ldMode&&manualEvent(patch,s,t,beat);
   const airCompatible=override&&['mist','dust','rays','confetti'].includes(atmosphere);
   const shift=saved?s.start-saved.origin:0;
   let event=override;
   if(!event&&(!ldMode||ldMode==='strobeFreeze')&&!manualLaser&&atmosphere==='auto'&&fx>0){
     event=findEventAt(plan.events,t-shift);
     // Keep a copied motor phase without relocating single white flashes.
     if(shift){
       const local=findEventAt(plan.events,t);
       if(local?.effect==='strobeFreeze')event=local;
       else if(event)event=event.effect==='strobeFreeze'?null:{...event,start:event.start+shift,end:event.end+shift}
     }
   }
   if(arrangements.has(event?.effect)&&(!fx||atmosphere!=='auto'&&!airCompatible||manualLaser||patch.solo||
     !override&&(locked||sweep||secOverride||patch.hall||manualFan||blinderMode)))event=null;
   if(event&&lineEffect(event.effect)&&(laserOpt==='off'||hasPatch&&patch.fan))event=null;
   if(manualFan&&!override)event=null;
   // Keep odd/even and flashes on the actual beat even when movers slow down.
   // Rate scales elapsed time only. Scaling the duration as well cancels the fader.
   const ld=samplePlan(plan,t,event?.effect==='checkerBeat'?beat:motionBeat,event,palette,beat);
   const shape=ld.formation;
   const effect=ld.effect,ice=effect==='iceLattice',green=effect==='emeraldBlades';
   const coda=effect==='magentaOutro',build=effect==='layerBuild';
   const dance=effect==='checkerBeat'||effect==='rippleChase'||concertShows.has(effect);
   const solo=effect==='soloFollow';
   const special=ice||green||ld.hard||coda||build||dance||solo;
   const tail=override&&(effect==='warmOutro'||coda);
   const finale=secOverride==='finale';
   const section=tail?'outro':finale?'chorus':secOverride;
   let bounds=part&&t<=part.end+.001?part:sectionBoundsFor(s);
   if(section){
     const start=tail?override.start:patch.sectionStart??s.start;
     const end=tail?override.end:patch.sectionEnd>start?patch.sectionEnd:start+beat*16;
     bounds={start,end,label:section,energy}
   }
   const sec=bounds.label||s.arc?.part||s.section||'verse';
   const dt=t-bounds.start,left=bounds.end-t;
   const isChorus=sec==='chorus';
   const isFinalChorus=isChorus&&(finale||bounds.last===true||bounds.climax?.isFinal===true);
   const inClimaxPeak=!!(isChorus&&bounds.climax&&t>=bounds.climax.start&&t<=bounds.climax.end);
   const isFinalDownbeat=isFinalChorus&&dt>=0&&dt<Math.max(beat*2,1.2);
   const climax=fx>0&&isChorus?(isFinalChorus?(inClimaxPeak||isFinalDownbeat?1:.5):(inClimaxPeak&&rich?.35:0))*(rich?1:.55):0;
   const choreo=directLights(sec,bounds,t,motionBeat,energy,fx,section?null:parts?.[index-1]?.label,
     !section&&s.specialMove==='crashPush',section==='outro',climax),row=choreo.frame;
   if(shape){
     choreo.aim=shape.aim;
     choreo.outerDim=1
   }else if(concertShows.has(effect)){
     const evDt=event?t-event.start:dt;
     const evClk=evDt/motionBeat;
     const evPh=evClk*Math.PI*.5;
     if(effect==='crownFan'){
       const cyc=((evClk%8)+8)%8;
       const open=cyc<1.2?fade(cyc/.35):1-fade((cyc-5.2)/2.8)*.78;
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,span=Math.abs(pivot.x);
         const spreadX=side*(.25+open*(3.8+span*1.1));
         const y=floor?2.2+open*4.4:open*1.8;
         return out.set(spreadX,y,floor?-1.6+open*2.4:1.2-open*1.6);
       };
     }else if(effect==='crossSlash'){
       const sv=sin(evPh*1.5);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1;
         return out.set(-side*(2.4+2.1*Math.abs(sv)),floor?4.8+1.4*sv:.6+.8*Math.abs(sv),1.1*cos(evPh*1.5));
       };
     }else if(effect==='skySearch'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,idx=addresses.get(pivot)?.slot||0;
         const w=evPh*.45+idx*.9;
         return out.set(side*(1.8+3.6*sin(w)),floor?7.2+1.6*cos(w*.7):4.6+1.8*sin(w*.6),-2.4+2.2*cos(w));
       };
     }else if(effect==='heartbeatPulse'){
       const f=((evClk*.5)%1+1)%1;
       const beatEnv=Math.min(1,Math.exp(-24*f*f)+.72*Math.exp(-30*(f-.24)*(f-.24)));
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,span=Math.abs(pivot.x);
         const expand=.22+.78*beatEnv;
         return out.set(side*(.35+span*1.1*expand),floor?1.8+3.4*expand:1.15*(1-expand),floor?-1.1:(.4-.9*expand));
       };
     }else if(effect==='ballyhoo'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const idx=addresses.get(pivot)?.slot||0;
         const w=evPh*1.1+idx*.85;
         return out.set(pivot.x*.85+2.9*sin(w),floor?4.6+2.2*cos(w*.8):.8+1.1*Math.abs(sin(w)),1.8*cos(w*2));
       };
     }else if(effect==='cathedralBeams'){
       choreo.aim=(out,pivot,base,floor=false)=>out.set(pivot.x*1.04,floor?pivot.y+7.5:0,pivot.z+.12);
     }else if(effect==='budokanHalo'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const idx=addresses.get(pivot)?.slot||0,ang=evPh*.5+idx*1.05;
         return out.set(1.35*cos(ang),floor?3.4+.55*sin(ang):2.75+.35*cos(ang),1.35*sin(ang)-.6);
       };
     }else if(effect==='scissorSweep'){
       const cut=sin(evPh*1.25);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1;
         return out.set(side*(cut>0?4.6:-3.2)*Math.abs(cut),floor?4.2+1.8*cut:.9+.7*Math.abs(cut),.6*cos(evPh*1.25));
       };
     }else if(effect==='dominoDrop'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const lane=addresses.get(pivot)?.x??.5;
         const ph=((evClk*.5-lane*.85)%1+1)%1;
         const drop=fade(ph/.28);
         return out.set(pivot.x*(.9+.3*drop),floor?6.8-5.4*drop:4.2-4.2*drop,pivot.z+1.4*drop);
       };
     }else if(effect==='helixTwirl'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,idx=addresses.get(pivot)?.slot||0;
         const w=evPh*1.05*side+idx*.9;
         return out.set(2.6*cos(w),floor?3.6+2.2*sin(w):1.6+1.4*sin(w),2.1*sin(w)-.4);
       };
     }else if(effect==='horizonBurst'){
       const cyc=((evClk%4)+4)%4;
       const burst=cyc<.7?fade(cyc/.22):1-fade((cyc-2.4)/1.6);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1;
         return out.set(side*(1.6+3.8*burst),floor?1.4+5.6*burst:1.4+2.6*burst,floor?-2.6+2.2*burst:1.6-2.4*burst);
       };
     }else if(effect==='vortexSpin'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const lane=addresses.get(pivot)?.x??.5,ang=evPh*1.35+lane*Math.PI*2;
         return out.set(3.2*cos(ang),floor?4.5+1.8*sin(ang*2):1.8+1.2*cos(ang),2.4*sin(ang));
       };
     }else if(effect==='lightningSplit'){
       const sideHit=(Math.floor(evClk/4)%2===0)?-1:1;
       choreo.aim=(out,pivot,base,floor=false)=>out.set(sideHit*2.4+pivot.x*.35,floor?5.4:.2,pivot.z+.8);
     }else if(effect==='pendulumSwing'){
       const sw=sin(evPh*.5);
       choreo.aim=(out,pivot,base,floor=false)=>out.set(pivot.x*.75+4.2*sw,floor?5.8-1.2*Math.abs(sw):.8+.9*Math.abs(sw),floor?-1.4:.9);
     }else if(effect==='starburstBloom'){
       const pulse=.5+.5*sin(evPh*1.2);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,span=Math.abs(pivot.x);
         return out.set(side*(span*(1.25+.75*pulse)),floor?3.2+4.4*pulse:1.2+2.4*pulse,-1.8+1.5*pulse);
       };
     }else if(effect==='laserCage'){
       const tilt=sin(evPh*.65);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1;
         return out.set(-side*1.35+.65*tilt,floor?4.2+1.2*tilt:0,floor?-1.2+.8*cos(evPh*.65):1.1);
       };
     }else if(effect==='tidalSwell'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const lane=addresses.get(pivot)?.x??.5,w=.5+.5*sin(evPh*.65-lane*Math.PI*1.6);
         return out.set(pivot.x*(.85+.45*w),floor?2.2+5.2*w:.4+2.8*w,floor?-1.8+1.4*w:1.2-1.4*w);
       };
     }else if(effect==='mirrorPulse'){
       const snap=Math.floor(evClk)%2===0?1:0;
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,span=Math.abs(pivot.x);
         return out.set(side*(snap?span*1.45+2.2:span*.35+.3),floor?3.4+2.8*snap:.4+1.4*snap,floor?-1.4+1.6*snap:.8-1.2*snap);
       };
     }else if(effect==='phoenixRise'){
       const cyc=((evClk%8)+8)%8,lift=fade(cyc/3.2);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,span=Math.abs(pivot.x);
         return out.set(side*(.4+lift*(3.6+span*1.1)),floor?1.2+6.4*lift:.2+3.4*lift,floor?-1.2-.8*lift:1.2-2.0*lift);
       };
     }else if(effect==='cyberGrid'){
       const step=Math.floor(evClk*2)%2?1:-1;
       choreo.aim=(out,pivot,base,floor=false)=>out.set(pivot.x*.9+step*1.6,floor?5.2:.4,pivot.z+step*1.2);
     }else if(effect==='spotlightDuel'){
       const w=sin(evPh*1.1);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1;
         return out.set(-side*(1.8+1.8*w),floor?3.8+1.6*cos(evPh*1.1):1.1+.7*w,.9*cos(evPh*1.1));
       };
     }else if(effect==='fireflyDrift'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const idx=addresses.get(pivot)?.slot||0,w=evPh*.32+idx*1.7;
         return out.set(pivot.x*.8+1.6*sin(w),floor?3.6+1.6*cos(w*.8):1.4+.9*sin(w*.7),1.1*cos(w*.6));
       };
     }else if(effect==='thunderStomp'){
       const f=((evClk%1)+1)%1,slam=Math.exp(-f*7);
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1;
         return out.set(side*(1.2+2.6*(1-slam)),floor?2.2+4.8*(1-slam):2.6*(1-slam),floor?-.8+1.8*slam:.9*slam);
       };
     }else if(effect==='grandFinale'){
       choreo.aim=(out,pivot,base,floor=false)=>{
         const side=Math.sign(pivot.x)||1,idx=addresses.get(pivot)?.slot||0;
         const w=evPh*.9+idx*.7;
         return out.set(side*(2.6+2.8*sin(w)),floor?5.4+2.4*cos(w*.8):1.8+1.6*Math.abs(sin(w)),-1.2+2.2*cos(w));
       };
     }
   }
   // The operator's own picks always use the whole rig. Otherwise the last
   // refrain is the only one where every head moves at once.
   const lastRefrain=isChorus&&(finale||!parts?.some((p,i)=>i>index&&p.label==='chorus'));
   const turns=patch.heads==='turns'&&!less&&fx&&!patch.solo;
   const relay=!sweep&&!patch.hall&&!patch.accent&&(turns||
     !patch.heads&&(!shape||isChorus&&!lastRefrain)&&!override&&!section);
   if(relay)choreo.anchor=directLights(sec,bounds,t,motionBeat,energy,fx,parts?.[index-1]?.label,
     s.specialMove==='crashPush',false,climax,true);
   // Venues with moving scenery save their largest picture for the last refrain.
   choreo.finale=finale||!section&&sec==='chorus'&&index>0&&
     parts.some((p,i)=>i<index&&p.label==='chorus')&&!parts.some((p,i)=>i>index&&p.label==='chorus');
   if(override&&!tail){
     // A take during a sparse intro or fading outro must also bring up
     // the appropriate bank. Keep the original angles until the LD pattern.
     choreo.follow=0;
     if(ld.hard||dance||green){
       choreo.outerDim=1;
       choreo.group=()=>1
     }
     if(effect==='whiteMatrix'&&!['tidal','aurora'].includes(name)){
       choreo.aim=(out,pivot)=>{
         const side=Math.sign(pivot.x);
         return out.set(pivot.x+(Math.abs(pivot.x)>3?side*2.4:0),0,pivot.z+1.1)
       }
     }
   }
   if(shape){
     choreo.follow=shape.follow;
     if(effect==='rimDuet'){choreo.key=.86;choreo.rim=.82}
   }
   const drive=sat(.52*choreo.outerDim+.36*energy+.12*hit);
   const dense=isBreakCue(bounds);
   const autoMotion=!shape&&(isChorus||dense||sec==='interlude')&&fx>0&&!section&&!ldMode&&!sweep&&!manual&&
     !locked&&requested==='auto'&&!['ballad','studio','cinema'].includes(plan.style);
   const livePeak=autoMotion&&(isChorus||dense);
   const festival=livePeak&&!LiveStageDefaults.lighting.automaticLaserVenues.includes(name);
   if(festival&&!ld.hard){
     // A two-head bank reads more clearly with a broader throw and a fast
     // downbeat followed by a soft release, not additional phantom sources.
     choreo._fest=1;choreo._hit=hit;choreo._rich=rich?1:0
   }
   const spread=choreo.swing*(rich?1.18:fx?.86:.4)*(1+.18*climax),phase=choreo.phase;
   if(solo)choreo.follow=1;
   if(coda){
     // With the key off the performer should fade into the four rim-lit pools.
     choreo.key*=.54*ld.envelope**1.35;
     choreo.rim=.52*ld.envelope
   }
   if(build)choreo.follow=+ld.centreFollow;
   if(effect==='strobeFreeze'){
     // Hold the actual motors on the same downbeat as the single white hit.
     choreo.aim=directLights(sec,bounds,event.start,motionBeat,energy,fx,null,false,false,climax).aim
   }
   const deep=hasLaser&&(override&&lineEffect(effect)?green:requested==='laserBreak'||auto&&(green||!special&&rich&&dense));
   const scan=pattern(beats*speed,deep,laserOpt);
   // Music-driven release of the fan into a parallel rake, then open
   // into a deeper sweep. The aim remains the common motor/beam target.
   const phrase=!sweep&&(isChorus||dense)&&requested==='auto'&&fx?findPhraseAt(plan.phrases,t):null;
   const forceSweep=sweep&&sweep!=='off';
   if((forceSweep||phrase?.index)&&(!special||dance||forceSweep&&build)){
     const bank=forceSweep?sweepBanks[sweep]:phrase.index%3;
     const amount=forceSweep?1:fade((t-phrase.start)/(.85*beat))*fade((phrase.end-t)/(.8*beat));
     const start=forceSweep?patch.sweepStart??s.start:phrase.start;
     choreo._swBank=bank;choreo._swAmt=amount;choreo._swWave=sin((t-start)*Math.PI/(motionBeat*4))
   }
   const ramp=Math.max(.15,optics.laser.fadeSeconds);
   const shotCue=manual&&!manualLaser&&s.cueEdit?.atmosphere;
   const entry=shotCue?t-s.start:dt,exit=shotCue?s.end-t:left;
   const laserFade=manual&&!shotCue?1:fade(entry/ramp)*fade(exit/ramp);
   const finalLaserBoost=isFinalChorus?(inClimaxPeak||isFinalDownbeat?1.14:1.06):(inClimaxPeak&&rich?1.05:1);
   let laser=0;
   if(hasLaser&&!less&&(manual||auto&&(isChorus||dense))){
     const level=manual?1:(rich?1:.78)*(isChorus?.86+energy*.14:.82);
     laser=Math.min(1.25,laserFade*level*(.82+.24*hit)*(manual?1:finalLaserBoost))
   }
   const release=LiveStageDefaults.lighting.choreography.releaseSeconds;
   const recovery=auto&&rich&&isChorus&&isBreakCue(parts?.[index-1])?1-fade(dt/release):0;
   if(ice||green)laser=(override||auto)?(rich?1.12:.82)*(override?1:laserFade):0;
   else if(special&&!manualLaser){
     const layer=dance||effect==='whiteMatrix'||effect==='eclipsePillars';
     laser=auto&&livePeak&&layer?Math.min(1.2,laserFade*(.69+.17*sat(hit)+.04*energy)*(rich?1:.78)*finalLaserBoost):0
   }
   const dark=green?.47:less||special&&!manualLaser?0:deep?(!manual&&parts?.[index+1]?.label==='chorus'?fade(dt/ramp):laserFade):recovery;
   const cue=optics.blinder;
   const burst=blinderMode==='on';
   const punch=livePeak&&concert?findLastPunch(plan.punches,t):undefined;
   const age=burst?t-(patch.blinderStart??s.start):punch!=null?t-punch:dt;
   const autoBurst=!shape&&!section&&!blinderMode&&(!special||dance)&&fx&&!less&&requested!=='off'&&!deep&&
     (isChorus||dense&&punch!=null);
   const climaxBlinder=isFinalChorus&&(isFinalDownbeat||inClimaxPeak)?(rich?1.16:1.08):1;
   const blinder=concert&&age>=0&&(burst||autoBurst)?
     fade(age/cue.rise)*fade((cue.rise+cue.hold+cue.decay-age)/cue.decay)*cue.peak*
       (rich?1:.75)*(.77+.23*energy)*(hasKey?.54:1)*climaxBlinder:0;
   choreo.blinderBurst=blinder;
   const selected=(hasPatch?patch.light:null)||s.cueEdit?.light||opts.light;
   const gel=Object.hasOwn(hues,selected)&&!ld.hard&&!green&&!coda&&!ice&&!tail;
   const base=hues[gel?selected:light]||hues.venue;
   const amount=light&&light!=='venue'?(fx===0?.12:rich?.58:.34):0;
   const tint=sec==='verse'?.28:sec==='pre_chorus'?.31+.61*choreo.focusWeight:
     isChorus?.93:choreo.still?1:.75;
   function color(arr,side){
     const i=side>0?1:0;
     const pal=shape?(i?ld.right:ld.left):ld.hard?WHITE_RGB:coda?CODA_RGB:green?GREEN_RGB:
       tail||choreo.still&&!build&&!pin?(i?row.right:row.left):(i?ld.right:ld.left);
     const wash=optics.laserBreak.redWash[i],bi=base[i];
     const mixAmt=pin||special||isChorus?1:tint;
     for(let j=0;j<3;j++){
       let v=arr[j];
       if(gel){
         // Give explicit lamp gels priority over the underlying song wash.
         // House mode keeps each fixture's original colour.
         if(selected!=='venue')v=bi[j];
         if(pin)v+=(pal[j]-v)*.34
       }else{
         v+=(bi[j]-v)*amount;
         v+=(pal[j]-v)*mixAmt
       }
       if(!green)v+=(wash[j]-v)*dark;
       arr[j]=v
     }
     return arr
   }
   const rimLeft=color([1,1,1],-1),rimRight=color([1,1,1],1);
   const gain=choreo.still?1:fx===0?.77:rich?.86+.19*drive:.85+.09*drive;
   const master=shape?(effect==='rimDuet'?.64:effect==='silverRise'?.69+.23*shape.rise:.83):ice?.42:green?.51:coda?.23*ld.envelope:build||dance?.88:
     ld.hard?.94:choreo.master*gain*(1-(1-optics.laserBreak.exposure)*dark-.18*laser*(1-dark));
   // The atmosphere selector drives the existing heads, before the stage
   // update. Only scatter changes. All angles and footprints stay on the rig.
   let rays=0;
   if(look.atmosphere==='rays'){
     const rise=look.manualAir?1:fade((dt+.1)/1.25)*fade((left+.1)/1.25);
     rays=rise*(.68+.32*energy)*(.90+.1*hit)*(1-.56*choreo.focusWeight)*(1-.5*laser)
   }
   let haze=shape?shape.haze:ice||coda?0:green?2.2:effect==='cathedralBeams'||effect==='skySearch'||effect==='budokanHalo'||effect==='grandFinale'||effect==='phoenixRise'?1.96:ld.hard?1.75:build||dance?1.63:(row.haze*(fx===0?.31:rich?1:.8)*(1-.20*laser+.28*dark)+blinder*.27)*(1+.65*rays);
   if(festival)haze*=1.26+.26*hit;
   const result={fx,ld,showPalette:ld.palette,scan,phase,drive,energy,hit,spread,laser,blinder,blinderBurst:blinder,dark,haze,rays,color,master,
     autoMotion:autoMotion&&!(hasPatch&&(patch.hall||patch.solo)),
     backFan:patch.backFan?patch.backFan==='on'&&!less&&fx&&!patch.solo:
       auto&&!(hasPatch&&patch.fan)&&!override&&!section&&!locked,
     crowdAct:patch.crowdAct||secOverride,crowdPalette:patch.palette,
     crowdStart:patch.crowdActStart??patch.sectionStart??s.start,crowdEnd:patch.crowdActEnd??patch.sectionEnd??s.end,
     group:choreo.group,deep,sec,beat,choreo,rimLeft,rimRight};
   // Let the venue lamps fade independently of the singer. Apply manual
   // dimmers afterwards so the operator can still take the key to zero.
   if(choreo.mode==='outro'&&!override&&!section&&!(hasPatch&&patch.solo)){
     choreo.performerFade=1;
     choreo.key=Math.max(.48,choreo.key*choreo.tailFade);
     choreo.rim=Math.max(.26,choreo.rim*choreo.tailFade)
   }
   if(!less&&!(hasPatch&&patch.solo)&&globalThis.ArenaLD){
     const active=auto&&!section&&!override&&!sweep;
     const controllable=hasPatch&&(patch.fan||patch.hall||patch.accent||patch.gobo||hasArenaBankPatch(patch));
     if(active||controllable||shape)ArenaLD.sample(result,t,s,patch,name,active,!!(manualFan||active&&!laserOpt));
   }
   if(result.autoMotion&&(!special||dance||green)){
     // Aim two real beams just upstage of the shoulders. Project each
     // centreline to the floor before the fixture computes pan and tilt.
     choreo._inMix=fade(dt/(beat*.82))*fade(left/(beat*.8));
     // Keep the inside pair at a dim pilot level between chase peaks.
     // Console dimmers and the song envelope still act downstream.
     if(effect==='rippleChase'&&festival){
       const level=ld.level,inMix=choreo._inMix;
       ld.level=(value,pivot)=>Math.max(level(value,pivot),addresses.get(pivot)?.inner?.23*inMix:0)
     }
   }
   if(relay){
     const free=choreo.aim,hold=choreo.anchor.aim;
     const turn=takeTurns(plan,event,bounds,effect==='strobeFreeze'?event.start:t,beat,!turns&&(lastRefrain||effect==='cathedralBeams'));
     choreo.turn=pivot=>turn(addresses.get(pivot));
     choreo.aim=(out,pivot,base,floor=false)=>{
       const w=choreo.turn(pivot);
       if(w<=0)return hold(out,pivot,base,floor);
       free(out,pivot,base,floor);
       if(w<1){
         hold(_rest,pivot,base,floor);
         out.x+=(_rest.x-out.x)*(1-w);out.y+=(_rest.y-out.y)*(1-w);out.z+=(_rest.z-out.z)*(1-w)
       }
       return out
     }
   }
   if(masterTrim!==1){
     result.master*=masterTrim;
     result.masterTrim=masterTrim;
     choreo.key*=masterTrim;choreo.rim*=masterTrim
   }
   if(hazeTrim!==1){
     result.haze*=hazeTrim;
     result.hazeTrim=hazeTrim
   }
   // Keep local light on the house separate from blinders and lasers.
   // A programmed blackout, solo, freeze or manual look owns the stage.
   const house=patch.hall||(!shape&&result.arena?.hall);
   if(rig[name]&&fx&&(requested==='auto'||airCompatible&&!laserOpt)&&(!locked||override)&&!patch.solo&&(!ldMode||shape)&&!sweep&&!section&&
      !manualFan&&!blinderMode&&!deep&&!ice&&!green&&!coda&&!solo&&!ld.hard&&(!choreo.still||shape)&&
      !['isolate','rest','off'].includes(house)&&result.master>0){
     if(shape){
       if(shape.crowd)result.houseSweep={clock:shape.clock,relay:effect==='houseRelay',final:true,
         level:(rich?1:.77)*(.82+.31*energy+.32*hit)*(result.arena?1:shape.crowd)};
       return result
     }
     const final=isFinalChorus||isChorus&&!parts?.some((p,j)=>j>index&&p.label==='chorus');
     const pressure=isChorus?(final?1.18:.93):dense||sec==='interlude'?.74:
       sec==='pre_chorus'?.26+.48*fade(dt/Math.max(.5,bounds.end-bounds.start)):.18;
     result.houseSweep={clock:(t-bounds.start)/motionBeat,final,
       level:pressure*(rich?1:.73)*(.58+.52*energy)*(.84+.36*hit)*(1-sat(result.dark))}
   }
   return result
 }
 // The paired downstage blinders share their respective console circuits.
 const apron={tidal:[0,1],aurora:[6,7],foundry:[2,5],shore:[1,4],
   glacier:[0,3],vermilion:[1,4],lumen:[1,4],celestia:[1,4]};
 let flareDelta=null,flareProj=null;
 const flareRgb=[0,0,0],EMPTY_FLARE=Object.freeze({gain:0,pos:Object.freeze([.5,.5]),col:Object.freeze([1,.92,.8]),kind:'none'});
 function computeBeamFlare(lens,beams){
  if(!beams||!beams.length)return EMPTY_FLARE;
  const {abs,sqrt}=Math,smooth=(lo,hi,v)=>fade((v-lo)/(hi-lo));
  const cfg=LiveStageDefaults.lighting.optics;
  const cam=lens.position;
  if(!flareDelta||flareDelta.constructor!==cam.constructor){
    flareDelta=cam.clone();flareProj=cam.clone()
  }
  let peak=0,kind='none',sum=0,sx=0,sy=0;
  flareRgb[0]=0;flareRgb[1]=0;flareRgb[2]=0;
  const ghost=v=>abs(v)<.62?v:Math.sign(v)*(.62+.245*Math.tanh((abs(v)-.62)/.245));
  for(let i=0;i<beams.length;i++){
    const beam=beams[i];
    if(beam.power<=.005)continue;
    flareDelta.copy(cam).sub(beam.origin);
    const dist=flareDelta.length();
    if(dist<.25||dist>29)continue;
    const along=flareDelta.dot(beam.dir);
    if(along<=0)continue;
    const alignment=along/dist;
    const cold=beam.kind==='blinder',ray=beam.kind==='laser';
    const width=ray?cfg.laser.flareWidth:cold?cfg.blinder.divergence:.27;
    const angle=1-smooth(.006,width,sqrt(Math.max(0,1-alignment*alignment)));
    const reach=beam.length?Math.exp(-.052*Math.max(0,along-beam.length)):1;
    if(!angle||!reach)continue;
    flareProj.copy(beam.origin).project(lens);
    if(flareProj.z>1||flareProj.z< -1)continue;
    const border=Math.max(abs(flareProj.x),abs(flareProj.y));
    const edge=cold||ray?1-.77*smooth(.83,2.8,border):1-smooth(.55,1.35,border);
    const strength=angle*reach*edge*beam.power*Math.min(1,13/dist)*(cold?.70:ray?.82:.75);
    if(strength<.0001)continue;
    if(strength>peak){peak=strength;kind=beam.kind||'spot'}
    const weight=strength*strength;
    sum+=weight;
    sx+=(cold||ray?ghost(flareProj.x):flareProj.x)*weight;
    sy+=(cold||ray?ghost(flareProj.y):flareProj.y)*weight;
    flareRgb[0]+=beam.color[0]*weight;
    flareRgb[1]+=beam.color[1]*weight;
    flareRgb[2]+=beam.color[2]*weight
  }
  if(!sum)return EMPTY_FLARE;
  return {gain:Math.min(cfg.flare.cutoff,.81*peak+.24*sqrt(sum)),pos:[.5+.5*sx/sum,.5+.5*sy/sum],col:[flareRgb[0]/sum,flareRgb[1]/sum,flareRgb[2]/sum],kind}
 }
 const flareGLSL=`
 vec3 anamorphic(vec2 uv,float ratio,vec2 flarePos,vec3 flareCol,float flareGain,vec3 flareShape){
   if(flareGain<=.001)return vec3(0.);
   vec2 fp=uv-flarePos;
   vec2 d=vec2(fp.x*ratio,fp.y);
   float streak=(.78*exp(-abs(d.y)*455.)+.36*exp(-abs(d.y)*94.))*exp(-abs(d.x)*1.55);
   float star=exp(-abs(d.x)*300.-abs(d.y)*17.)*.30;
   float corona=exp(-dot(d,d)*68.)+.39*exp(-dot(d,d)*9.);
   float veil=exp(-dot(d,d)*1.13);
   vec3 tint=mix(flareCol,vec3(1.),.14);
   return tint*flareGain*((streak+star)*flareShape.x+corona*flareShape.y+veil*flareShape.z);
 }
`;
 // Deck fixtures wear the materials of the house: x, z of the footlight pair,
 // then housing, trim and accent. The optics inside are the same everywhere.
 const dress={
   tidal:       {x:1.795,z:.72,look:'inlay',body:0x141a2c,trim:0x8a7440,accent:0x4f8dff},
   aurora:      {x:2.42,z:.62,look:'wedge',body:0x171a2e,trim:0x59658a,accent:0x57e6ff},
   foundry:     {x:2.18,z:1.22,look:'cage',body:0x3a2219,trim:0x9a5a34,accent:0xffa033},
   glacier:     {x:2.62,z:.36,look:'crystal',body:0x1c3350,trim:0x7fa9cc,accent:0x9fe2ff},
   vermilion:   {x:2.30,z:.98,look:'lacquer',body:0x3a0d10,trim:0xc9963f,accent:0xffb868},
   shore:       {x:2.12,z:1.02,look:'crate',body:0x7a4a2a,trim:0xb98a54,accent:0xffd79a},
   lumen:       {x:1.56,z:.98,look:'pod',body:0xaeb6d8,trim:0xdfe5ff,accent:0xbfe4ff},
   abyss:       {x:2.46,z:.46,look:'reef',body:0x17424c,trim:0x3f8b8c,accent:0x6ff2e0},
   kagura:      {x:2.12,z:1.34,look:'andon',body:0x3b1a12,trim:0x8a3a22,accent:0xffb65e},
   nocturne:    {x:1.92,z:1.08,look:'shade',body:0x3a2013,trim:0xb98945,accent:0xffc36b},
   philharmonic:{x:2.36,z:1.28,look:'scallop',body:0x5a3820,trim:0xc79a4c,accent:0xffd08a},
   pocket:      {x:1.20,z:.445,look:'toy',body:0xb8412f,trim:0xe9b04c,accent:0xffe3a0},
   noel:        {x:2.28,z:1.30,look:'gift',body:0x3e0d12,trim:0xd2a24c,accent:0xffd08a},
   celestia:    {x:2.34,z:1.18,look:'scallop',body:0x1a1f4a,trim:0xd9a452,accent:0xffd9a6}
 };
 const plain={x:1.795,z:.72,look:'inlay',body:0x222835,trim:0x5a6675,accent:0x8fb8ff};
 const dressed=name=>dress[name]||plain;
 // The audience sees the housing first. With a blinder its front stays below the
 // lens; every housing is open towards the singer and overhead.
 function footHousing(name,k,x,y,z,side,dual){
   const {V,Q,box,tube,drum,ball,ring,shell}=k,{look,body,trim,accent}=dressed(name);
   const w=dual?.62:.40,f=z+.17,edge=x+side*(w/2+.035),inner=x-side*(w/2+.035);
   const slab=(h=.044,d=.34,colour=body,finish=0)=>box(x,y+h/2,z,w+.05,h,d,colour,finish);
   switch(look){
     case 'wedge':{
       slab(.05,.38);
       for(const s of [edge,inner])box(s,y+.075,z,.028,.15,.38,body,1);
       box(x,y+.045,f+.03,w+.10,.09,.022,body,1,Q(-.5));
       box(x,y+.092,f+.012,w+.06,.008,.008,accent,3);
       for(const s of [edge,inner])box(s,y+.153,z,.012,.006,.36,accent,3);
       break
     }
     case 'cage':{
       slab(.05,.40,body,1);
       for(let i=0;i<7;i++)box(x-w/2+.03+i*(w-.06)/6,y+.028,f+.034,.045,.036,.006,i%2?0x15100e:accent,0,Q(0,0,.5));
       for(const s of [edge,x,inner].slice(0,dual?3:2)){
         tube(V(s,y+.05,f),V(s,y+.27,z+.06),.011,trim,1);tube(V(s,y+.27,z+.06),V(s,y+.27,z-.08),.011,trim,1);tube(V(s,y+.27,z-.08),V(s,y+.05,z-.17),.011,trim,1)
       }
       for(const q of [z+.06,z-.08])tube(V(Math.min(edge,inner),y+.27,q),V(Math.max(edge,inner),y+.27,q),.011,trim,1);
       break
     }
     case 'crystal':{
       slab(.04,.34,body,1);
       const grow=(px,pz,h,r,lean)=>tube(V(px,y-.01,pz),V(px+lean,y+h,pz+.02),r,trim,1,5,.12);
       for(const s of [1,-1]){const e=x+s*(w/2+.06);grow(e,z+.05,.30,.062,s*.07);grow(e+s*.07,z-.06,.20,.05,s*.09);grow(e-s*.015,f+.03,.15,.042,s*.02)}
       for(let i=0;i<4;i++)grow(x-w*.32+i*w*.21,f+.045,.062+.018*(i%2),.034,.01*(i-1.5));
       box(x,y+.044,f+.004,w,.005,.006,accent,3);
       break
     }
     case 'lacquer':{
       slab(.08,.36,body,1);for(const h of [.012,.076])box(x,y+h,f+.012,w+.07,.012,.014,trim,1);
       for(const s of [edge,inner])box(s,y+.076,z,.014,.012,.37,trim,1);
       for(const s of [edge,inner]){tube(V(s,y,f+.01),V(s,y+.16,f+.01),.017,trim,1);ball(V(s,y+.178,f+.01),.027,trim,1)}
       for(let i=-1;i<=1;i++)ball(V(x+i*w*.27,y+.044,f+.014),.015,accent,3);
       break
     }
     case 'crate':{
       slab(.03,.40,body,2);
       for(let i=0;i<2;i++)box(x,y+.045+i*.052,f+.035,w+.10,.040,.018,i?trim:body,2);
       for(const s of [edge,inner]){box(s,y+.085,f+.030,.042,.17,.030,trim,2);box(s,y+.075,z,.018,.11,.36,body,2)}
       tube(V(edge,y+.14,f+.05),V(edge,y+.14,z-.12),.012,0xe2cfa2,0);
       break
     }
     case 'pod':{
       tube(V(x,y,z),V(x,y+.034,z),w*.66,body,1,40);tube(V(x,y+.034,z),V(x,y+.040,z),w*.60,trim,1,40);
       ring(V(x,y+.018,z),w*.665,.007,accent,3);
       break
     }
     case 'reef':{
       slab(.03,.34,body,0);
       [[-.5,.10,.115,.72],[-.24,.17,.085,.6],[.05,.18,.10,.52],[.33,.15,.09,.66],[.56,.04,.11,.8],[-.62,-.05,.085,.7]].forEach(([u,v,r,h],i)=>ball(V(x+u*w,y+.018,z+v),r,i%2?body:0x23606a,0,h));
       for(const s of [1,-1])for(let i=0;i<3;i++){const p=V(x+s*(w*.52+.03*i),y+.02,z+.02-.05*i);tube(p,p.clone().add(V(s*(.03+.02*i),.20-.03*i,.01)),.013,trim,0,6,.5);ball(p.clone().add(V(s*(.03+.02*i),.205-.03*i,.01)),.017,accent,3)}
       break
     }
     case 'andon':{
       slab(.03,.32,body,2);
       box(x,y+.175,f,w,.25,.012,accent,3);
       for(const s of [edge,inner])box(s,y+.17,f,.026,.32,.030,body,2);
       for(const h of [.045,.175,.315])box(x,y+h,f+.008,w+.05,.018,.020,body,2);
       box(x,y+.175,f+.008,.014,.25,.018,body,2);
       box(x,y+.338,f-.02,w+.14,.022,.09,trim,1);
       break
     }
     case 'shade':{
       slab(.04,.30,body,2);
       // Stepped brass reflectors, the profile of an old picture palace.
       [[.44,.19,0],[.31,.26,.016],[.18,.32,.032]].forEach(([a,h,q])=>{box(x,y+.03+h/2,f-.02+q,a,h,.016,trim,1);box(x,y+.03+h,f-.012+q,a+.014,.012,.022,body,1)});
       box(x,y+.17,f+.022,.012,.27,.008,accent,3);for(const s of [-1,1])box(x+s*.115,y+.13,f+.006,.010,.19,.008,accent,3);
       break
     }
     case 'scallop':{
       slab(.034,.30,body,2);
       // Fluted shell footlight, the kind that lines an opera apron.
       shell((u,v)=>{const a=Math.PI*(1-u),flute=1+.055*Math.abs(Math.sin(u*Math.PI*7)),q=.09+.91*v;
         return V(x+.27*Math.cos(a)*q*flute,y+.034+.31*Math.sin(a)*q*flute,f+.035-.11*q*q)},56,8,trim,1);
       ball(V(x,y+.045,f+.045),.032,trim,1);
       break
     }
     case 'toy':{
       box(x,y+.03,z,w+.03,.06,.30,body,0);box(x,y+.095,f-.02,w+.03,.07,.05,trim,0);
       for(const s of [-1,1]){tube(V(x+s*w*.3,y+.095,f+.004),V(x+s*w*.3,y+.095,f+.028),.028,0xf4ead2,0,18)}
       break
     }
     case 'gift':{
       // An open present: ribbon round the box, a bow on the lip, the lid behind.
       slab(.04,.36,body,2);
       box(x,y+.075,f+.022,w+.09,.13,.020,body,2);box(x,y+.142,f+.022,w+.12,.018,.032,trim,1);
       for(const s of [edge,inner])box(s,y+.075,z,.020,.13,.37,body,2);
       box(x,y+.072,f+.034,.055,.135,.008,trim,1);
       for(const s of [-1,1]){tube(V(x,y+.158,f+.034),V(x+s*.085,y+.196,f+.026),.030,trim,1,10,.35);tube(V(x,y+.152,f+.038),V(x+s*.060,y+.092,f+.046),.013,trim,1,6,.8)}
       ball(V(x,y+.160,f+.036),.021,trim,1);
       break
     }
     default:
       box(x,y+.022,z,w+.03,.044,.322,body,1);box(x,y+.048,z+.158,w+.03,.008,.008,trim,1);
       box(x,y+.022,f+.004,w*.7,.006,.004,accent,3)
   }
 }
 function hasBlinder(name){
   return !!apron[name]
 }
 // Neon fixed projector. The optics, aperture glass and beam solver share
 // one world transform. Truss models invert the yoke, never the scan axis.
 function buildProjectors(k,layout){
   const {root,T,shader,V,Q,box,place,geom,tube,foot}=k;
   const units=root.userData.laserUnits=[];
   const gains=root.userData.laserGains=[];
   const dark={value:0},glass={value:Array.from({length:4},()=>V())};
   // Use the venue's mesh batches and shadow pass for all stationary parts.
   const metal=shader(`
     uniform float blackout;
     void main(){
       vec3 n=normalize(norm);
       vec3 view=normalize(cameraPosition-worldP);
       float key=max(0.,dot(n,normalize(vec3(.25,.85,.50))));
       float back=max(0.,dot(n,normalize(vec3(0.,.55,-.85))));
       float rim=pow(1.-sat(dot(n,view)),2.4);
       vec3 ambient=mix(vec3(.12,.18,.28),vec3(.34,.06,.05),blackout);
       float highlight=pow(sat(dot(n,normalize(view+normalize(vec3(.6,.8,.26))))),25.);
       vec2 border=min(st,1.-st);
       float bevel=1.-smoothstep(.001,.011+fwidth(st.x),min(border.x,border.y));
       float brush=1.+.045*noise(worldP.xy*vec2(14.,790.));
       vec3 col=ink*brush*(.39+.69*key)+ambient*(.09+.29*back);
       col*=mix(vec3(1.),skylight,.19);
       col+=mix(vec3(.42,.55,.76),vec3(.95,.29,.16),blackout)*
          (rim*.22+.28*highlight+.085*bevel*(.38+key));
       col=mix(esMetal(col,n,view,.33),col,blackout);
       gl_FragColor=vec4(col*max(.24,showLight),1.);
     }`,{blackout:dark});
   const glassMat=shader(`
     uniform vec3 glassLight[4];
     void main(){
       vec3 flux=glassLight[int(ink.r*255.+.5)];
       vec2 uv=st*2.-1.;
       float core=exp(-dot(uv,uv)*9.);
       float reflection=.044*exp(-9.*pow(abs(uv.x-.29*uv.y+.5),2.));
       vec3 col=vec3(.02,.046,.078)+vec3(.53,.78,1.)*reflection+flux*(.62+core*.92);
       gl_FragColor=vec4(col,1.);
     }`,{glassLight:glass});
   const windowGeo=geom('projector-window',()=>new T.PlaneGeometry(.21,.042));
   const {body:graphite,trim:steel}=dressed(k.venue),black=0x090c12;
   for(const bank of ['deck','truss']){
     if(!layout[bank])continue;
     const [x,y,z,radius]=layout[bank];
     const elevated=bank==='truss',hung=elevated&&!layout.ring;
     const up=hung?-1:1;
     for(let side=0;side<2;side++){
       const sign=side*2-1,circuit=units.length;
       const pad=V(sign*x,hung?y-radius-.06:y,z);
       const centre=pad.clone().add(V(0,up*.26,0));
       const rot=Q(elevated?.16:-.34,sign*(elevated?.04:.13));
       const onHead=(u,v,w)=>V(u,v,w).applyQuaternion(rot).add(centre);
       const part=(u,v,w,a,b,c,colour,material=metal)=>{
         const p=onHead(u,v,w);
         box(p.x,p.y,p.z,a,b,c,colour,material,rot)
       };
       if(hung){
         for(const s of [-1,1]){
           const cx=pad.x+.14*s;
           tube(V(cx-.025,y,z),V(cx+.025,y,z),radius+.013,steel,metal,16);
           box(cx,y-radius-.038,z,.045,.076,.045,graphite,metal)
         }
       }else if(elevated){
         // TIDAL's circular truss takes a short, triangulated shelf.
         const a=V(sign*2.83,5.11,-4.48),b=V(sign*3,4.80,-4.48);
         tube(a,b,.037,steel,metal);
         for(const s of [-1,1]){
           const rail=V(pad.x+s*.155,pad.y,pad.z+.12);
           tube(a,rail,.021,graphite,metal);
           tube(b,rail,.018,steel,metal)
         }
       }else foot(pad.x,y,z,.80,.62,.82);
       box(pad.x,pad.y+up*.0225,z,.44,.045,.34,graphite,metal);
       box(pad.x,pad.y+up*.012,z+.17,.406,.011,.004,black,metal);
       for(const s of [-1,1])for(const d of [-1,1]){
         const pivot=pad.clone().add(V(.148*s,up*.044,.117*d));
         tube(pivot,pivot.clone().add(V(0,up*.006,0)),.014,black,metal);
         tube(pivot,pivot.clone().add(V(0,up*.009,0)),.0085,steel,metal,6)
       }
       for(const s of [-1,1]){
         box(pad.x+s*.195,pad.y+up*.15,z,.038,.26,.075,graphite,metal);
         tube(onHead(s*.171,0,0),onHead(s*.222,0,0),.033,black,metal,14);
         tube(onHead(s*.222,0,0),onHead(s*.229,0,0),.023,steel,metal,12);
         tube(onHead(s*.229,0,0),onHead(s*.234,0,0),.011,black,metal,6)
       }
       part(0,0,0,.36,.19,.30,graphite);
       part(0,.124,0,.24,.022,.031,steel);
       for(const s of [-1,1]){
         part(s*.107,.106,0,.026,.032,.031,steel);
         for(let j=0;j<5;j++)part(s*.181,0,-.129+j*.02,.003,.104,.009,black,0)
       }
       // Recessed glass, front vents and fasteners on the faceplate.
       part(0,0,.150,.342,.174,.003,0x141a20);
       part(0,.01,.151,.253,.079,.004,steel);
       part(0,.01,.154,.244,.069,.005,black);
       for(let i=-7;i<=7;i++)part(i*.013,-.051,.152,.006,.021,.003,0x010202);
       for(const s of [-1,1])for(const h of [-1,1]){
         tube(onHead(s*.157,h*.073,.151),onHead(s*.157,h*.073,.155),.005,steel,metal,8)
       }
       part(.135,-.055,.151,.018,.012,.004,0xffb038,3);
       const windowMatrix=place(windowGeo,onHead(0,.01,.158),V(1,1,1),rot,circuit<<16,glassMat);
       const origin=V().setFromMatrixPosition(windowMatrix);
       gains.push(1);
       const face=V(0,0,.54).applyQuaternion(rot);
       units.push({bank,side,circuit,pad,windowMatrix,origin,face,flux:glass.value[circuit]})
     }
   }
   return {units,gains,dark}
 }
 // The suspension points are on structural members, not coordinates inferred
 // from a camera crop. TIDAL already has a working centre follow on its grid.
 const followRail={
   celestia:[7.90,-.70],shore:[6.93,1.13],foundry:[8.494,3.51],aurora:[8.685,-.22],glacier:[7.95,2.1],
   vermilion:[6.6,-2.05],nocturne:[6.4,-1.64],philharmonic:[8.71,1],
   lumen:[7.48,4.29],kagura:[4.707,1.52],pocket:[7.82,1.16],abyss:[9.52,-5.72],noel:[8.65,1.25]
 };
 function installFollow(name,k){
   const {T,V,Y,Z,root,glowGroup,hooks,stageBeams,U,box,tube,black,iron,ink}=k;
   const suit=dressed(name);
   const cfg=LiveStageDefaults.lighting.performer;
   const central=stageBeams.find(l=>l.followSource||l.id==='Grid C');
   function register(kind,head){
     head.kind=kind;head.power=0;
     root.userData.specialFixtures.push(head);
     return head
   }
   function drive(lamp,power,rgb){
     lamp.power=power;
     lamp.faceMat.uniforms.pulse.value=power;
     if(rgb)lamp.faceMat.uniforms.colour.value.fromArray(rgb)
   }
   function hang(side){
     const [y,z]=followRail[name];
     const hook=V(side*3,y,z);
     if(name==='kagura'&&side)hook.set(side*2.15,4.707,-3.51);
     if(name==='philharmonic')tube(hook,V(0,12.66,z),.029,ink,1);
     if(name==='lumen')tube(V(0,y,3.63),hook,.034,black,1);
     if(name==='abyss'){
       const rim=V(hook.x,10.13,-6.078*Math.sqrt(1-(hook.x/9.64)**2));
       tube(rim,V(hook.x,y,rim.z),.048,iron,1);
       tube(V(hook.x,y,rim.z),hook,.044,iron,1)
     }
     return register(side?'wing':'follow',k.flyHead(hook,name==='kagura'?.68:.96,0xfdf8e6))
   }
   if(name==='pocket'){
     const [y,z]=followRail[name];
     tube(V(-15.76,y,z),V(15.76,y,z),.078,ink,1,16);
     for(const s of [-1,1])tube(V(s*15.76,y+2,z),V(s*12,y,z),.042,iron,1)
   }
   const key=central||hang(0);
   const spot=root.userData.followSpot={origin:key.origin,target:V(),dir:key.dir,power:0};
   // Wash and audience flash have separate optics. The array is bolted down,
   // so both lenses have constant axes and the burst modulates only current.
   function cell(kind,pivot,axis,side){
     const dir=axis.normalize(),at=d=>pivot.clone().addScaledVector(dir,d);
     const faceMat=k.ledFaceMat(0xffffff);
     const lens=new T.Mesh(k.geom('apron-glass',()=>new T.CircleGeometry(.069,24)),faceMat);
     lens.quaternion.setFromUnitVectors(Z,dir);lens.position.copy(at(.087));glowGroup.add(lens);
     tube(at(-.087),at(.056),.081,suit.body,1,20);
     for(let i=0;i<4;i++)tube(at(-.08+i*.019),at(-.074+i*.019),.084,suit.trim,1,24);
     tube(at(.056),at(.081),.091,suit.trim,1,24);
     // The lens points inwards, away from the audience. Light spilling onto
     // its metal lip still identifies the source from the front of the house.
     const lip=new T.Mesh(k.geom('apron-lip',()=>new T.CylinderGeometry(.095,.093,.026,28,1,true).rotateX(Math.PI/2)),
       new T.ShaderMaterial({uniforms:faceMat.uniforms,
         vertexShader:`varying float facing,v;void main(){
           v=uv.y;facing=max(0.,(normalMatrix*normal).y);
           gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
         fragmentShader:`uniform vec3 colour;uniform float pulse;varying float facing,v;
           void main(){vec3 reflection=vec3(.042,.055,.085)*(.32+.68*facing);
             gl_FragColor=vec4(reflection+colour*pulse*(.16+.52*v*v),1.);}`}));
     lip.position.copy(at(.071));lip.quaternion.copy(lens.quaternion);glowGroup.add(lip);
     // Submit just one pair on the opening shot, even if a close-up would
     // cull every footlight. The GPU clips them as usual and the first wide
     // shot no longer has to initialise their shaders and buffers on air.
     if(kind==='foot'&&side===-1&&typeof program60!=='undefined'&&program60){
       for(const mesh of [lens,lip]){
         mesh.frustumCulled=false;
         mesh.onAfterRender=function(){this.frustumCulled=true;delete this.onAfterRender}
       }
     }
     tube(at(.081),at(.086),.082,black,1,24);
     const axle=V(-dir.z,0,dir.x).normalize();
     for(const sign of [-1,1]){
       const pin=pivot.clone().addScaledVector(axle,.094*sign);
       tube(pin,pin.clone().addScaledVector(Y,-.124),.019,ink,1);
       tube(pivot,pin,.029,iron,1)
     }
     function fixturePose(){
       lens.updateWorldMatrix(true,false);
       return {origin:V().setFromMatrixPosition(lens.matrixWorld),dir:Z.clone().transformDirection(lens.matrixWorld)}
     }
     const o=register(kind,{faceMat,pivot,dir,side,origin:lens.position.clone(),fixturePose});
     o.drive=(gain,col)=>drive(o,gain,col);
     return o
   }
   const geometry=new T.CylinderGeometry(1,.055,1,48,1,true).translate(0,.5,0);
   const plane=new T.PlaneGeometry(2,2);
   const add={transparent:true,blending:T.AdditiveBlending,depthWrite:false};
   function shaft(){
     const colour={value:V()};
     const cone=new T.Mesh(geometry,new T.ShaderMaterial({...add,uniforms:{colour,...HazeWall.uniforms},
       vertexShader:HazeWall.vertex+`varying vec3 eye,n,axis;varying float h;
         void main(){
           vec4 p=modelViewMatrix*vec4(position,1.);
           h=uv.y;n=normalMatrix*normal;eye=-p.xyz;axis=modelViewMatrix[1].xyz;hazeAt=(modelMatrix*vec4(position,1.)).xyz;
           gl_Position=projectionMatrix*p;
         }`,
       fragmentShader:HazeWall.fragment+`varying vec3 eye,n,axis;varying float h;uniform vec3 colour;
         void main(){
           float edge=max(0.,dot(normalize(eye),normalize(n)));
           float beam=pow(edge,1.65)*(.12+.22*exp(-4.*h))*(1.-smoothstep(.85,1.,h));
           gl_FragColor=vec4(colour*beam*hazeClear(hazeAt)*hazeSmoke(hazeAt)*hazeSight(axis,normalize(eye),length(eye)),1.);
         }`}));
     const pool=new T.Mesh(plane,new T.ShaderMaterial({...add,uniforms:{colour},
       vertexShader:`varying vec2 st;void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
       fragmentShader:`varying vec2 st;uniform vec3 colour;
         void main(){float d=dot(st,st);gl_FragColor=vec4(colour*(.14*exp(-4.*d)+.17*(1.-smoothstep(.17,.78,d))),1.);}`}));
     pool.rotation.x=-Math.PI/2;
     cone.visible=pool.visible=false;cone.renderOrder=4;pool.renderOrder=2;glowGroup.add(cone,pool);
     return (o,axis,length,radius,power,rgb,fromFloor=false)=>{
       cone.visible=pool.visible=power>.001;
       if(!cone.visible)return;
       cone.position.copy(o);cone.quaternion.setFromUnitVectors(Y,axis);
       cone.scale.set(radius,length,radius);
       colour.value.fromArray(rgb).multiplyScalar(power);
       pool.position.copy(o).addScaledVector(axis,fromFloor?.34:length);
       pool.position.y=.009;pool.scale.set(radius*(fromFloor?.84:1.32),radius*(fromFloor?.91:1.56),1)
     }
   }
   const follow=shaft(),footlights=[],blinders=[],wings=[];
   const y=name==='tidal'?.002:name==='pocket'?-.0015:rig[name].deck[1];
   for(const side of [-1,1]){
     const dual=hasBlinder(name),w=dual?.55:.308;
     const x=side*suit.x,z=suit.z;
     box(x,y+.053,z,w-.024,.026,.275,black,1);
     footHousing(name,k,x,y,z,side,dual);
     k.foot(x,y,z,w*1.2,.39,.7);
     const pivot=V(x-(dual?side*.129:0),y+.174,z);
     const low=cell('foot',pivot,V(-side*.78,.54,-.35),side);
     low.draw=shaft();footlights.push(low);
     if(dual){
       const p=V(x+side*.129,y+.174,z);
       blinders.push(cell('blinder',p,V(side*.48,2.5,13).sub(p),side))
     }
     if(!stageBeams.length){
       const l=hang(side);
       l.side=side;l.draw=shaft();l.base=V(side*1.75,0,-1);wings.push(l)
     }
   }
   patchRows([...stageBeams,...wings,...root.userData.specialFixtures.filter(l=>l.kind==='back')],
     new Set(stageBeams.filter(l=>l.goboAperture).map(l=>l.pivot)));
   // Reuse the paired aperture positions and their faders. Small halls
   // without dedicated blinders use the outer face of the footlight case.
   const circuits=apron[name]||({kagura:[0,3],nocturne:[0,3],philharmonic:[0,3],noel:[0,4]})[name]||[0,1];
   const ports=[];
   for(const side of [-1,1]){
     const i=+(side>0),channel=circuits[i];
     const eye=blinders[i]?.origin||V(side*(suit.x+.10),y+.15,suit.z+.19);
     ports.push({origin:eye,channel,side});
     if(root.userData.houseRail){
       for(const [x,h,d] of root.userData.houseRail)ports.push({origin:V(side*x,h,d),channel,side,wing:h>.5})
     }
   }
   root.userData.houseRig={ports,level:U.showLight,crowd:name==='tidal'?8:null};
   const vector=V();
   hooks.push((t,en,c)=>{
     const a=c?.choreo,gain=root.userData.lampGains;
     const level=a&&c.master>0?Math.min(1.18,U.showLight.value/c.master)*(c.masterTrim??1):0;
     const live=!gain?.length||gain.some(g=>g>0);
     spot.power=(a?.follow||0)*Math.min(1,level*1.66)*(central?(gain?.[4]??1):+live)*(1-(c?.dark||0));
     spot.target.fromArray(a?.target||[0,1.4,0]);
     if(!central){
       key.point(vector.subVectors(spot.target,key.pivot));
       drive(key,spot.power,cfg.followColour)
     }
     follow(spot.origin,spot.dir,-spot.origin.y/spot.dir.y,cfg.followRadius,spot.power*(c?.hazeTrim??1),cfg.followColour);
     const dots=c?.ld?.effect==='magentaOutro'&&name!=='tidal'&&name!=='aurora';
     for(const l of footlights){
       const power=dots?level*c.ld.envelope*1.18*(gain?.[apron[name][+(l.side>0)]]??1):
         ['magentaOutro','layerBuild','soloFollow'].includes(c?.ld?.effect)?0:a?.mode==='outro'?level*1.62*(1-.77*a.top)*a.tailFade:
         a?.mode==='intro'?level*.36:0;
       const rgb=l.side<0?c?.rimLeft:c?.rimRight;
       l.drive(live?power*(c?.arena?.front??1):0,rgb);
       l.draw(l.origin,l.dir,3.36,1.16,(dots?0:l.power)*(c?.hazeTrim??1),rgb,true)
     }
     for(const l of wings){
       if(a)a.aim(vector,l.pivot,l.base);
       else vector.copy(l.base).addScaledVector(Z,.54*sin(t*.45));
       l.point(vector.sub(l.pivot));
       const rgb=a?(l.side<0?c.rimLeft:c.rimRight):c?c.color([.77,.79,.95],l.side):cfg.followColour;
       const level=a?c.group(0):.22;
       drive(l,live?(c?.ld?.level(level,l.pivot)??level)*U.showLight.value:0,rgb);
       l.draw(l.origin,l.dir,-l.origin.y/l.dir.y,.95,l.power*(a?c.haze:1),rgb)
     }
   });
   return blinders
 }
 function install(name,k){
   const layout=rig[name];k.venue=name;
   if(!layout)return;
   const blinders=installFollow(name,k);
   const {T,root,U,glowGroup,hooks,stageBeams}=k;
   const {laser:optics,laserBreak,blinder}=LiveStageDefaults.lighting.optics;
   const {units,gains,dark}=buildProjectors(k,layout);
   // The original cold blinder circuit remains separate from the projectors.
   const floor=hasBlinder(name)?{heads:blinders,dimmers:apron[name]}:null;
   const hitPoint=new T.Vector3();

   const m=new T.ShaderMaterial({
     transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,
     uniforms:{performer:U.singer,seconds:U.sec,extinction:{value:optics.attenuation},whiteMix:{value:optics.whiteMix},
       profile:{value:new T.Vector4(optics.sheet,optics.halo,optics.scattering,optics.core)}},
     vertexShader:`
       varying vec3 tone,point,emitter;varying vec2 st;varying float mode,stripes;
       void main(){
         vec3 a=instanceMatrix[0].xyz;
         vec3 b=instanceMatrix[1].xyz;
         vec3 width=instanceMatrix[2].xyz;
         mode=instanceMatrix[2].w;
         stripes=instanceMatrix[3].w;
         vec3 p=mix(a,b,uv.y);
         if(mode==1.)p+=width*position.x*2.*uv.y;
         vec4 c=modelViewMatrix*vec4(p,1.);
         if(mode==3.){
           if(width.z>0.){
             // Align the halo with the glass. A camera-facing quad would
             // intersect the faceplate and cut the glow in half off-axis.
             vec3 normalW=normalize(width);
             vec3 tangent=normalize(cross(vec3(0.,1.,0.),normalW));
             vec3 up=cross(normalW,tangent);
             vec3 offset=(tangent*position.x+up*position.y)*length(width);
             c=modelViewMatrix*vec4(p+offset+.002*normalW,1.);
           }else c.xy+=position.xy*width.x;
         }else if(mode!=1.){
           vec3 src=(modelViewMatrix*vec4(a,1.)).xyz;
           vec3 dir=mat3(modelViewMatrix)*(b-a);
           vec2 axis=src.xy*dir.z-dir.xy*src.z;
           vec2 normal=vec2(-axis.y,axis.x)/max(.00001,length(axis));
           // Slim collimated beam core with generous atmospheric scatter envelope.
           float widthM=max(.12,-c.z*.014)*(1.+1.15*uv.y);
           float w=mode==2.?(.13+uv.y*width.x):min(widthM,max(.0,-c.z)*.056/projectionMatrix[1][1]);
           if(mode==0.&&stripes<0.)w=max(.0,-c.z)*.015/projectionMatrix[1][1];
           c.xy+=normal*position.x*w;
         }
         emitter=a;point=p;tone=instanceColor;st=uv;
         if(mode==1.)st.x=(uv.x-.5)*uv.y;
         gl_Position=projectionMatrix*c;
       }`,
     fragmentShader:`
       uniform float performer,seconds,extinction,whiteMix;
       uniform vec4 profile;
       varying vec3 tone,point,emitter;varying vec2 st;varying float mode,stripes;
       float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
       float noise(vec2 p){
         vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
         return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
       }
       float fbm(vec2 p){
         return .56*noise(p)+.30*noise(p*2.2+vec2(3.7,-1.9))+.14*noise(p*4.5-vec2(1.2,4.3));
       }
       void main(){
         float fanU=mode>.5&&mode<1.5?2.*st.x/max(.00001,st.y):(st.x-.5)*2.;
         float d=abs(fanU);
         float z=distance(cameraPosition,point);
         float dist=distance(point,emitter);
         float tail=(1.-smoothstep(.76,1.,st.y))*smoothstep(.28,1.3,z);
         // Folded scan fields: a feathered curtain of haze with a few shafts
         // standing in it. No hard triangle edge, and no texture from the lens.
         if(stripes< -2.5){
           vec3 eye=vec3(0.,1.62,0.)-cameraPosition;
           vec3 sight=(point-cameraPosition)/max(.01,z);
           float along=dot(eye,sight);
           float clear=smoothstep(.15,.43,length(eye-sight*along));
           tail*=mix(1.,clear,performer*step(z,along))*exp(-extinction*dist)*smoothstep(0.,.014,st.y);
           float width=clamp(fwidth(fanU),.001,1.);
           float amp;
           // Perspective interpolation can round 1.0 down a ULP in the
           // fragment stage. A strict comparison would speckle the sheet.
           if(mode>.5){
             float feather=1.-smoothstep(.22,1.,d);
             float smoke=noise(point.xz*.46+vec2(point.y*.31,0.)+vec2(-.11,.05)*seconds)*.62
               +noise(point.xy*1.05+vec2(point.z*.4,0.)+vec2(.07,-.09)*seconds)*.38;
             // Shafts dissolve to their mean before they can alias on a far throw.
             float shafts=mix(.42,pow(.5+.5*cos(fanU*12.4+1.3*sin(seconds*.21)),2.6),1.-smoothstep(.10,.34,width*2.));
             amp=profile.x*feather*(.46+.92*shafts)*(.42+1.12*smoke)*(.52+1.5*exp(-.21*dist));
           }else{
             float sigma=sqrt(.034+.16*width*width);
             float smoke=.55+.85*noise(point.xz*.5+vec2(point.y*.4,0.)+vec2(-.11,.05)*seconds);
             amp=(.17*exp(-d*d/(sigma*sigma))/sigma+.34*exp(-3.6*d*d))*smoke;
           }
           gl_FragColor=vec4(tone*amp*tail,1.);
           return;
         }
         // Graphic ILDA lines share the shaft path, but have no sheet or broad haze.
         if(mode==0.&&stripes<0.){
           // Fade forward scatter in the narrow sightline to the eyes.
           // The projected path is otherwise identical for every camera.
           vec3 eye=vec3(0.,1.62,0.)-cameraPosition;
           vec3 sight=(point-cameraPosition)/max(.01,z);
           float along=dot(eye,sight);
           float clear=smoothstep(.14,.31,length(eye-sight*along));
           tail*=mix(1.,clear,performer*step(z,along));
           float pixel=2.*fwidth(st.x);
           float sigma=sqrt(.018+pixel*pixel*.12);
           float core=.47*exp(-d*d/(sigma*sigma))/sigma;
           float scatter=(stripes< -1.5?1.12:.56)*exp(-4.*d*d);
           gl_FragColor=vec4(tone*(core+scatter)*exp(-extinction*dist)*tail,1.);
           return;
         }
         // Realistic multi-octave arena hazer clouds drifting slowly through straight laser planes.
         vec2 h1=point.xz*.18+vec2(point.y*.16,0.)+seconds*vec2(-.09,-.045);
         vec2 h2=point.xy*.22+vec2(0.,point.z*.12)+seconds*vec2(.04,-.06);
         float mist=.52+.72*fbm(h1)+.24*fbm(h2);
         vec3 light;
         if(mode>2.5){
           vec2 f=st*2.-1.;float r=dot(f,f);
           light=tone*(.26*exp(-5.0*r)+1.45*exp(-42.*r)+2.1*exp(-220.*r)+.28*exp(-abs(f.y)*90.-f.x*f.x*5.));
           tail=smoothstep(.3,1.2,z);
         }else if(mode>.5){
           if(mode>1.5){
             light=tone*.43*exp(-5.*d*d)*(.85+.15*mist);
           }else{
             // Unified Volumetric Laser Curtain: glowing straight haze sheet + integrated straight
             // angular striations so beams melt organically into concert air instead of looking like sticks.
             float edge=1.-smoothstep(.26,1.,d);
             float rib=stripes>1.5?pow(.5+.5*cos((fanU*.5+.5)*(stripes-1.)*6.2831853),5.):0.;
             float body=.48+.68*rib;
             float nearBoost=.55+1.35*exp(-dist*.20);
             float peak=max(max(tone.r,tone.g),tone.b);
             vec3 sheetCol=mix(tone,vec3(peak),.14*rib);
             light=sheetCol*profile.x*edge*body*mist*nearBoost;
             tail*=smoothstep(0.,.012,st.y);
           }
         }else{
           // Razor-sharp hot core + vivid chromatic inner halo + billowing outer haze bloom.
           float w=clamp(fwidth(st.x)*2.,.01,1.);
           float sigma=sqrt(.0016+w*w*.11);
           float core=exp(-d*d/(sigma*sigma))*profile.w/sigma;
           float innerGlow=profile.y*exp(-16.*d*d);
           float outerHaze=profile.z*exp(-3.2*d*d)*mist;
           float peak=max(max(tone.r,tone.g),tone.b);
           float nearBoost=.62+1.25*exp(-dist*.22);
           light=(tone*(innerGlow+outerHaze)+mix(tone,vec3(peak),whiteMix)*core)*nearBoost;
           tail*=smoothstep(0.,.016,st.y);
         }
         if(mode<1.5)light*=exp(-extinction*dist);
         gl_FragColor=vec4(light*tail,1.);
       }`
   });
   const latticeCount=LiveStageDefaults.lighting.library.latticePerSide;
   const capacity=units.length*(Math.max(4,latticeCount,...optics.lines)+2)+(floor?4:0)+8;
   const rays=new T.InstancedMesh(new T.PlaneGeometry(1,1,1,12),m,capacity);
   rays.instanceMatrix.setUsage(T.DynamicDrawUsage);
   rays.renderOrder=8;rays.frustumCulled=false;rays.visible=false;glowGroup.add(rays);
   const mat=new T.Matrix4(),tint=new T.Color(),origin=new T.Vector3();
   // Three selects the instanced colour shader during venue preparation,
   // before the score emits its first laser.
   rays.setColorAt(0,tint);
   const paths=root.userData.opticalPaths=stageBeams.slice();
   const pool=Array.from({length:capacity},()=>({origin:new T.Vector3(),dir:new T.Vector3(),color:[0,0,0]}));
   root.userData.laser=rays;
   let n=0;
   function emit(mode,x,y,z,dx,dy,dz,col,power,stripes=0){
     if(power<.001||n>=capacity)return;
     mat.set(origin.x,x,dx,0,origin.y,y,dy,0,origin.z,z,dz,0,0,0,mode,stripes);
     rays.setMatrixAt(n,mat);
     rays.setColorAt(n,tint.fromArray(col).multiplyScalar(power));
     if(mode===0||mode===2&&stripes===0){
       const b=pool[n];
       b.kind=mode===2?'blinder':'laser';
       b.origin.copy(origin);b.dir.set(x,y,z).sub(origin);b.length=b.dir.length();
       b.dir.divideScalar(Math.max(.001,b.length));b.power=power;
       b.color[0]=col[0];b.color[1]=col[1];b.color[2]=col[2];paths.push(b)
     }
     n++
   }
   hooks.push((t,en,c)=>{
     n=0;paths.length=stageBeams.length;
     const master=U.showLight.value;
     const gain=(c?.laser||0)*Math.min(1.22,master*2.7);
     dark.value=c?.dark||0;
     for(const u of units)u.flux.set(0,0,0);
     if(gain>.002){
       scanFans(c,gain);
       if(c.backFan)backlight(c,gain)
     }
     if(floor){
       for(let side=0;side<2;side++){
         const head=floor.heads[side],trim=root.userData.lampGains?.[floor.dimmers[side]]??1;
         if(c?.ld?.effect==='magentaOutro'&&name!=='tidal'&&name!=='aurora'){
           // Park the outer lenses as coloured dots, with no blinder flare.
           const power=c.master>0?Math.min(1.18,master/c.master)*(c.masterTrim??1):0;
           head.drive(power*c.ld.envelope*1.18*trim*(c.arena?.front??1),c.rimLeft);
           continue
         }
         const power=(c?.blinder||0)*trim*Math.min(1,master*1.35);
         head.drive(power,blinder.colour);
         if(power<.001)continue;
         origin.copy(head.origin);
         hitPoint.copy(origin).addScaledVector(head.dir,(13-origin.z)/head.dir.z);
         emit(2,hitPoint.x,hitPoint.y,hitPoint.z,4.6,0,0,blinder.colour,power);
         emit(3,origin.x,origin.y,origin.z,3.45,0,0,blinder.colour,power)
       }
     }
     rays.visible=n>0;rays.count=n;
     if(n){rays.instanceColor.needsUpdate=true;rays.instanceMatrix.needsUpdate=true}
   });
   const ice=[.74,.93,1],cyan=[.13,.69,1],green=[.025,1,.14];
   function scanLines(c,gain,reach){
     const lattice=c.ld.effect==='iceLattice';
     const sway=c.scan.sweep-.5;
     for(const u of units){
       const sign=u.side*2-1;
       if(lattice?u.bank!=='truss':sign!==c.ld.side)continue;
       const flux=gain*gains[u.circuit];
       if(flux<.002)continue;
       const col=lattice?ice:green;
       u.flux.fromArray(col).multiplyScalar(flux);
       origin.copy(u.origin);
       const {x,y,z}=origin;
       emit(3,x,y,z,u.face.x,u.face.y,u.face.z,col,flux*.44);
       if(lattice){
         // A single long crossbar avoids doubling the brightness down the centre.
         if(sign<0)emit(0,-x,y,z+.85,0,0,0,cyan,flux*.85,-1);
         // Use a common height across the far throw of the two scanners.
         // Each ray clears eye level at the singer and has a real truss origin.
         for(let i=0;i<latticeCount;i++){
           const u=i/(latticeCount-1);
           // Space the intersections in elevation from the centre of
           // the stalls. Uniform world angles bunch up near the truss.
           const rake=.56-.48*u+.036*sway;
           const drop=1.05+.26*sway;
           const endX=-sign*drop/Math.tan(rake);
           const endY=3.02-drop;
           emit(0,endX,endY,reach,0,0,0,i%3===1?ice:cyan,flux*(i%3===1?.94:.76),-1);
         }
       }else{
         // Each diagonal is repeated from the same-side deck and truss glass.
         // Equal slopes (not identical targets) keep the two rays parallel in 3D.
         const dz=reach-z;
         for(let i=0;i<3;i++){
           const dx=-sign*(.49+.055*i+.065*sway)*dz;
           emit(0,x+dx,y+(.61+.055*sway)*dz,reach,0,0,0,green,flux*1.14,-2);
           if(i===1)emit(2,x+dx,y+(.61+.055*sway)*dz,reach,2.6,0,0,green,flux*.29,-2);
         }
       }
     }
   }
   // One continuous ILDA sweep folds at B. The two facets share the same
   // aperture-to-B edge, including its optical path. No vertices follow the camera.
   function scanPlanes(c,gain,reach){
     const {fan,phase,fanPower}=c.arena;
     const clock=Number.isFinite(phase)?phase:c.scan.clock/16;
     const breath=.5-.5*cos(clock*2*Math.PI),rock=sin(clock*2*Math.PI);
     const level=gain*sat(fanPower??1);
     if(level<.002)return;
     for(const u of units){
       const high=u.bank==='truss',sign=u.side*2-1;
       const power=level*gains[u.circuit];
       if(power<.002)continue;
       const col=c.deep?laserBreak.beam:u.side===0?(c.ld?.laserLeft||optics.colourLeft):(c.ld?.laserRight||optics.colourRight);
       origin.copy(u.origin);
       // Allow an inward rake over the audience. At the performer's plane
       // keep 1.25 m of clearance even on the smallest festival deck.
       const x=Math.abs(origin.x);
       const inner=high?-2.75:Math.max(-2.75,x-(x-1.25)*(reach-origin.z)/-origin.z);
       function panels(scale,x0,y0,x1,y1,x2,y2){
         const flux=power*scale;
         if(flux<.004)return;
         x0*=sign;x1*=sign;
         u.flux.fromArray(col).multiplyScalar(flux);
         emit(3,origin.x,origin.y,origin.z,u.face.x,u.face.y,u.face.z,col,flux*.62);
         emit(1,(x1+x0)*.5,(y1+y0)*.5,reach,(x1-x0)*.5,(y1-y0)*.5,0,col,flux,-3);
         emit(0,x0,y0,reach,0,0,0,col,flux*.34,-3);
         emit(0,x1,y1,reach,0,0,0,col,flux*.44,-3);
         if(x2==null)emit(0,(x0+x1)*.5,(y0+y1)*.5,reach,0,0,0,col,flux*.19,-3);
         if(x2!=null){
           x2*=sign;
           emit(1,(x2+x1)*.5,(y2+y1)*.5,reach,(x2-x1)*.5,(y2-y1)*.5,0,col,flux*.54,-3);
           emit(0,x2,y2,reach,0,0,0,col,flux*.26,-3);
         }
       }
       switch(fan){
         case 'fold':
           if(high)panels(.72,3.1,7.7+rock,9.6,3.35+breath,13,4.9+breath);
           else panels(1,inner+3.6*breath,8.1,3.7+2.8*breath,5.1+.4*rock,12,4.4+.6*rock);
           break;
         case 'canopy':
           // Small venues can open a high sky from the deck pair only.
           if(high||!layout.truss){
             const lift=(high?0:1.9)+1.52*breath;
             panels(.94,high?-1.7:.8,6.4+lift,6.5,3.75+lift*.54,13.7,5.1+lift*.75);
           }
           break;
         case 'split':
           if(!high){
             const spread=inner+(6.7-inner)*breath;
             panels(1,spread,7.8-3.3*breath,spread+2.9,7.8-3.8*breath);
           }
           break;
         case 'tunnel':{
           const r=1.4+1.8*breath,top=6.8+.64*rock;
           if(high)panels(.88,.03,top,r,top,r+2.5,4.3+.48*rock);
           else panels(.87,r+2.5,3+.58*rock,r+2.5,4.3+.48*rock,r,top);
           break;
         }
       }
     }
   }
   // Keep an upstage slice of the fan inside portrait framing. Both the
   // wide and tight cameras see this exact scan, from the same ILDA glass.
   // The terminating edge stays behind the performer even at full spread.
   function backlight(c,gain){
     const phase=c.scan.clock*Math.PI/8+c.ld.plan.side*.74;
     const fan=c.arena?.fan||c.scan.kind;
     const flip=sin(phase)*1.68;
     const greenOnly=c.ld.effect==='emeraldBlades',wire=c.ld.effect==='iceLattice';
     for(const u of units){
       if(u.bank!=='deck')continue;
       const side=u.side*2-1;
       if(greenOnly&&side!==c.ld.side)continue;
       const trim=c.arena?.fan?c.arena.fanPower:1;
       const power=gain*gains[u.circuit]*trim;
       if(power<.002)continue;
       origin.copy(u.origin);
       const col=wire?(u.side?ice:cyan):greenOnly?green:c.deep?laserBreak.beam:u.side?c.ld.laserRight:c.ld.laserLeft;
       const lead=fade(.5+side*flip);
       const level=power*(greenOnly?.78:wire?.42:.08+.59*lead);
       if(u.flux.lengthSq()<.001){
         u.flux.fromArray(col).multiplyScalar(level);
         emit(3,origin.x,origin.y,origin.z,u.face.x,u.face.y,u.face.z,col,level*.52)
       }
       // Two staggered diagonals with a slow counter-sweep. Aim at world
       // height on the centreline, independent of the dimensions of the deck.
       const sweep=sin(phase*1.5+.68*side);
       const h=(fan==='tunnel'?1.90:fan==='canopy'?1.73:1.57)+.32*sweep;
       const x=-origin.x,y=2*h-origin.y,z=-.26;
       const width=(fan==='split'?.3:fan==='tunnel'?.61:.45)+.14*c.scan.sweep;
       if(!wire&&!greenOnly)emit(1,x,y,z,0,width,0,col,level*.65,-3);
       emit(0,x,y-width,z,0,0,0,col,level*.86,-3);
       emit(0,x,y+width,z,0,0,0,col,level*.67,-3)
     }
   }
   function scanFans(c,gain){
     const {sweep,tilt,open,canopy,deck,dual}=c.scan;
     const [near,far]=optics.range;
     const reach=near+(far-near)*.62;
     const count=optics.lines[c.fx];
     const layered=!!layout.truss;
     if(c.arena?.fan==='off')return;
     if(c.arena?.fan&&c.arena.fan!=='auto'){
       scanPlanes(c,gain,reach);
       return;
     }
     if(layered&&(c.ld?.effect==='iceLattice'||c.ld?.effect==='emeraldBlades')){
       scanLines(c,gain,reach);
       return;
     }
     // Draw the sheet, aperture glint, individual shafts and lens paths
     // from the same glass centre, with no moving-head fallback.
     function emitBank(bank,inX,outX,inY,outY,zTarget,power,rayCount,sheetGain){
       if(power<.002)return;
       for(const u of units){
         if(u.bank!==bank)continue;
         const flux=power*gains[u.circuit]*gain;
         if(flux<.002)continue;
         const sign=u.side*2-1;
         const col=c.deep?laserBreak.beam:u.side===0?(c.ld?.laserLeft||optics.colourLeft):(c.ld?.laserRight||optics.colourRight);
         u.flux.fromArray(col).multiplyScalar(flux);
         origin.copy(u.origin);
         const x0=Math.abs(origin.x),dz=zTarget-origin.z;
         const aIn=Math.atan2(inX-x0,dz),aOut=Math.atan2(outX-x0,dz);
         const cx=(inX+outX)*.5,dx=(outX-inX)*.5;
         const cy=(inY+outY)*.5,dy=(outY-inY)*.5;
         emit(1,sign*cx,cy,zTarget,sign*dx,dy,0,col,flux*sheetGain);
         emit(3,origin.x,origin.y,origin.z,u.face.x,u.face.y,u.face.z,col,flux*.72);
         for(let i=0;i<rayCount;i++){
           const angle=aIn+(aOut-aIn)*i/(rayCount-1);
           const x=x0+Math.tan(angle)*dz;
           const y=inY+(outY-inY)*(x-inX)/(outX-inX);
           emit(0,sign*x,y,zTarget,0,0,0,col,flux*.88)
         }
       }
     }
     // Keep Neon's canopy / deck / combined phrases. In smaller venues
     // the floor pair plays the full phrase, without phantom overhead rays.
     if(layered){
       const power=c.deep?.55:sat(1.05*canopy+(c.scan.fixedBank?0:.22*deck)+.92*dual);
       // Clear the front-of-house camera even on the low circular truss.
       const yIn=c.deep?6.4-.78*sweep:6.85-1.16*sweep+.24*tilt;
       const yOut=c.deep?3.38+.63*sweep:3.03+1.07*(1-sweep)-.25*tilt;
       emitBank('truss',.30+1.4*deck,10.5+3.5*open,yIn,yOut,reach,power,count,1.12);
     }
     const power=c.deep?1.08:layered?sat((c.scan.fixedBank?0:.20*canopy)+1.06*deck+.88*dual):.82+.18*sweep;
     const inner=.48+1.35*sweep;
     emitBank('deck',inner,12.8-2.56*sweep,5.2+2.2*open,3+1.8*(1-open),
       near+2,power,count,1.20)
   }
 }
 function hasLaserPass(shot){
   if(!rig[track.world.scene]||quickTweaks.lessFx)return false;
   const step=Math.max(.26,track.beat||.5);
   for(let t=shot.start+step*.5;t<shot.end;t+=step){
     const c=score(t,{emptyStage:true},{shot});
     if(c.laser>.16)return true
   }
   return false
 }
 return {dressed,score,timeline,install,patchFixtures:patchRows,rig,preview,setOptions,supports,hasLaserPass,computeBeamFlare,flareGLSL};
})();
