'use strict';
// The hall, projectors and deck share a musical clock, not the switcher's shot clock.
// Only the low-cost sample() runs per view. compile() belongs to the song sheet.
window.ArenaLD=(()=>{
 const sat=x=>Math.max(0,Math.min(1,x));
 const smooth=x=>{x=sat(x);return x*x*(3-2*x)};
 const frac=v=>v-Math.floor(v);
 const looks=[['isolate','人物獨照'],['apron','台口展開'],['relay','兩翼接力'],['house','全場齊放'],['echo','看台回應'],['rest','收光留白'],['off','原舞台']];
 const accents=[['lift','收束再開'],['answer','樂句回應'],['off','停用重音']];
 const fans=[['fold','立體折面'],['canopy','高空天幕'],['split','對開光扇'],['tunnel','縱深隧道'],['off','關閉']];
 const gobos=[['iris','旋轉扇葉'],['spokes','放射光芒'],['rings','斷環光紋'],['shards','晶體碎光'],['off','關閉']];
 const banks={overhead:'頂排',front:'前排',wings:'側翼',screen:'主屏',deck:'台階環境',crowd:'觀眾席',wave:'看台波位',arenaKey:'人物主光',fanPower:'光面亮度',goboPower:'投影亮度'};
 const valid=(list,k)=>list.some(([v])=>k===v);
 function supports(scene,k,v){
   if(scene==='studio')return false;
   const venue=globalThis.StageLibrary?.get(scene);
   if(venue){
     const enabled=venue.config.lights!=='original'&&venue.lights>0;
     if(k==='hall')return (venue.config.hall||enabled)&&valid(looks,v);
     if(k==='accent')return enabled&&valid(accents,v);
     if(k==='gobo')return enabled&&!!venue.projectors&&valid(gobos,v);
     if(!Number.isFinite(v)||v<0||v>1)return false;
     if(k==='wave'||k==='crowd')return !!venue.config.hall;
     if(k==='arenaKey')return true;
     if(k==='goboPower')return enabled&&!!venue.projectors;
     return enabled&&['front','wings','overhead','deck'].includes(k)
   }
   if(k==='fan')return valid(fans,v);
   if(k==='fanPower')return Number.isFinite(v)&&v>=0&&v<=1;
   if(!LiveStageDefaults.lighting.automaticLaserVenues.includes(scene))return false;
   if(k==='hall')return valid(looks,v);
   if(k==='accent')return valid(accents,v);
   if(k==='gobo')return valid(gobos,v);
   return Object.hasOwn(banks,k)&&Number.isFinite(v)&&v>=0&&v<=1
 }
 function compile(parts,style,beat,salt,scene){
   // Older song sheets pass a boolean. New sheets carry the actual venue.
   const full=typeof scene==='boolean'?scene:supports(scene,'hall','echo');
   const perBar=track.audio?.timeSignature==='3/4'?3:4,bar=beat*perBar;
   const strong=style==='rock'||track.audio?.visualPace==='fast';
   const soft=style==='minimal'||style==='ballad',lines=track.phrases||[];
   const grid=track.audio?.beats||[],zero=track.zero||0;
   const hit=t=>{
     const q=zero+Math.round((t-zero)/beat)*beat;
     let best=q;
     for(const b of grid)if(Number.isFinite(b)&&Math.abs(t-b)<Math.abs(t-best))best=b;
     return best
   };
   const d=track.audio?.energy||[],hz=track.audio?.energyRate||50;
   const intensity=t=>(d[Math.round(Math.max(0,t)*hz)]??125)/255;
   const shows=parts.filter(p=>p.label==='chorus'),phrases=[],accents=[];
   const addAccent=(kind,at,weight)=>{
     const start=kind==='lift'?at-1.55*beat:at-.42*beat,end=at+(kind==='lift'?2.85:1.52)*beat;
     if(start>=0&&!accents.some(a=>a.start<end+bar&&a.end+bar>start))accents.push({kind,start,at,end,weight})
   };
   for(const p of shows){
     const near=lines.find(l=>l.start>=p.start-.13&&l.start<=p.start+beat*.75);
     const entry=near?.start??p.start;
     const previous=lines.findLast(l=>l.end<=entry+.025);
     const space=previous?Math.max(0,entry-previous.end):beat;
     const contrast=sat((intensity(entry+.09)-intensity(entry-.20))*2.8);
     const depth=sat((strong?.72:.44)+.25*sat(space/beat)+.18*contrast);
     addAccent('lift',Math.abs(hit(entry)-entry)<.10?hit(entry):entry,depth)
   }
   let interlude=0,verse=0;
   for(const p of parts){
     const label=p.label,chorus=shows.indexOf(p),refrain=chorus>=0,last=refrain&&shows.length>1&&chorus===shows.length-1;
     const breakPart=['interlude','rap','solo'].includes(label);
     const pass=breakPart?interlude++:label==='verse'?verse++:Math.max(0,chorus);
     if(breakPart&&p.end-p.start>bar*2&&p.energy>.42)addAccent('answer',hit(p.start+bar),.73);
     const span=bar*(soft?6:4);
     let start=p.start;
     for(let i=0;start<p.end-.001;i++){
       const next=hit(p.start+span*(i+1));
       const end=p.end-next>1.35*bar&&next>start?next:p.end;
       const key=(salt+pass*3+i)>>>0;
       let hall='apron',fan=null,gobo='off';
       if(refrain){
         hall=last?['house',full?'echo':'relay','house'][i%3]:['apron','relay','house'][i%3];
         if(soft&&!last)hall=i%2?'relay':'apron';
         fan=last?['tunnel','fold','canopy'][i%3]:['split','canopy','fold'][(i+(shows.length===1?salt%3:0))%3];
         gobo=last?(i%2?'shards':'spokes'):(i%2?'iris':'rings')
       }else if(breakPart){
         hall=full&&pass%2===0?'echo':'relay';
         fan=['fold','tunnel','canopy'][key%3];gobo=key%2?'shards':'iris'
       }else if(label==='pre_chorus'){
         hall=i%2?'apron':'relay';gobo='iris'
       }else if(label==='outro')hall='rest';
       else if(['intro','ochisabi','bridge'].includes(label)){
         hall='isolate';gobo=label==='bridge'?'rings':'off'
       }else{
         hall=(soft?['isolate','apron']:['apron','relay','apron',full?'echo':'relay'])[(i+pass)%(soft?2:4)];
         gobo=['rings','iris','off','shards'][key%4];
         if(!soft&&strong&&i>0&&i%3===2&&p.energy>.5)fan=key%2?'split':'fold'
       }
       phrases.push({start,end,hall,fan,gobo:full?gobo:'off',pass,chorus,last,label});
       start=end
     }
     // Choose just one answering accent on an actual attack in a long phrase.
     if((refrain||label==='verse'||breakPart)&&p.end-p.start>bar*5){
       let best=.14,at;
       for(let n=perBar*2;n*beat<p.end-p.start-2*bar;n++){
         const t=hit(p.start+n*beat);
         const level=Math.max(intensity(t),intensity(t+.06));
         const weight=(level-intensity(t-.13))*.85+level*.19+(n%perBar===0?.11:0);
         if(weight>best){at=t;best=weight}
       }
       if(at!=null&&(!soft||refrain))addAccent('answer',at,Math.min(.86,.42+best*.43))
     }
   }
   return {perBar,bar,accents:accents.sort((a,b)=>a.start-b.start),phrases,soft,strong}
 }
 // Each row sets the balance of the space. The actual motor/fixture solver remains
 // authoritative for pointing, lens colour, follow spot and hard-white interlocks.
 const levels={
   isolate:[.22,.10,.11,.29,.20,.08,.84],
   apron:[.83,.88,.46,.80,.64,.21,1],
   relay:[.88,.85,.94,.70,.50,.56,.96],
   house:[1,.98,.95,1,.88,1,1],
   echo:[.63,.52,.58,.61,.38,1,.91],
   rest:[.85,1,.22,.23,.41,.28,.91],
   off:[1,1,1,1,1,1,1]
 };
 const levelKeys=['overhead','front','wings','screen','deck','crowd','arenaKey'];
 function sample(c,t,s,patch,name,auto,canFan){
   const sheet=c.ld.plan.arena,manualFan=patch.fan&&patch.fan!=='off';
   if(!sheet&&!manualFan){
     // A bright venue can still have the older manual laser look running.
     if(patch.fan==='off')c.laser=0;
     else if(patch.fanPower!=null)c.laser*=patch.fanPower;
     return
   }
   const p=sheet?.phrases.find(e=>e.start<=t&&e.end>t);
   const beat=c.beat,bar=sheet?.bar||4*beat;
   const live=!!patch.hall,disabled=patch.hall==='off';
   const time=live?patch.hallStart??s.start:p?.start??0;
   const clock=(t-time)/beat,one=frac(clock),cycle=frac(clock*beat/(bar*2));
   const section=!!(auto&&p&&!disabled);
   const mode=patch.hall||(section?p.hall:'off');
   const chosen=levels[mode]||levels.off;
   const a={hall:mode,phase:frac((t-(patch.fanStart??track.zero??0))*(patch.speed??1)/(bar*4)),wave:cycle};
   const wave=.5-.5*Math.cos(cycle*2*Math.PI);
   const main=section&&p.chorus>=0;
   const follow=section&&!main&&!live;
   const emphasis=Math.exp(-one*4.1)*(.38+.62*c.energy);
   for(let k=0;k<levelKeys.length;k++)a[levelKeys[k]]=chosen[k];
   if(mode==='relay'){
     a.overhead*=.46+.54*wave;
     a.front*=1-.63*wave;
     a.wings*=.61+.39*(1-wave);
     a.screen*=.70+.30*wave
   }
   if(mode==='echo'){a.crowd=.72+.28*emphasis;a.screen*=.67+.33*wave}
   if(mode==='house'||mode==='apron'){
     a.front*=.72+.28*emphasis;a.overhead*=.76+.24*wave;
     a.crowd*=.69+.31*wave
   }
   if(follow&&p.label==='verse'){
     a.overhead*=.77;a.front*=.64;a.deck*=.66;a.wings*=.63;
     a.screen*=.81;a.crowd*=.70
   }
   if(follow&&p.label==='pre_chorus'){
     const u=smooth((t-p.start)/(p.end-p.start));
     a.overhead=.69+.30*u;a.front=.43+.46*u;a.screen=.47+.49*u;a.wings=.46+.42*u
   }
   if(main&&!live&&!p.last){a.crowd*=.66;a.wings*=.88}
   if(mode!=='off'&&mode!=='rest'&&mode!=='isolate'){
     a.wave=frac((t-time)/(bar*(mode==='echo'?1:2)))
   }
   const accent=patch.accent;
   const manual=accent&&accent!=='off';
   const start=patch.accentStart??s.start;
   const event=manual?{kind:accent,at:start+(accent==='lift'?1.55:.42)*beat,weight:1}:
     section&&!accent&&!live?sheet.accents.find(e=>t>=e.start&&t<e.end):null;
   const kind=event?.kind;
   let focus=0;
   if(event){
     const u=(t-event.at)/beat;
     a.accent=kind;
     if(kind==='lift'){
       const inTime=smooth((u+1.55)/.93)*event.weight;
       const lift=(delay,rise)=>1-inTime*(1-smooth((u-delay)/rise));
       a.overhead*=lift(.50,.88);a.front*=lift(.31,.55);
       a.wings*=lift(.70,.83);a.crowd*=lift(1.05,1.65);
       a.deck*=lift(.70,1.15);a.screen*=lift(-.10,.39);
       a.arenaKey*=1-.26*inTime*(1-smooth((u+.13)/.84));
       focus=inTime*(1-smooth((u-.26)/.89))
     }else{
       const answer=(x)=>smooth((u+.42-x)/.34)*(1-smooth((u-.23-x)/.68))*event.weight;
       a.screen*=1-.66*answer(0);a.overhead*=1-.58*answer(.19);
       a.deck*=1-.54*answer(.12);a.wings+=answer(.38)*(1-a.wings);
       a.front+=answer(.08)*(1-a.front);a.crowd+=answer(.62)*(1-a.crowd)
     }
   }
   const spec=c.ld.effect,formation=c.ld.formation,protectedLook=!!formation||c.ld.hard||['magentaOutro','iceLattice','emeraldBlades','layerBuild','soloFollow','warmOutro'].includes(spec);
   if(protectedLook&&!live){
     for(const k of levelKeys)a[k]=1;
     a.wave=-1;focus=0;a.accent=null
   }
   if(formation&&!live){
     a.screen=formation.screen;a.deck=formation.deck;a.wings=formation.wings;a.crowd=formation.crowd;
     if(spec==='houseRelay')a.wave=.5-.5*Math.cos(formation.clock*Math.PI/4)
   }
   if(mode==='off'&&spec!=='houseRelay')a.wave=-1;
   // A responding row rotates as one unit. Drive the real motor target so
   // the lens, footprint, light on the singer and shafts stay co-axial.
   if(!protectedLook&&mode!=='off'&&mode!=='rest'&&mode!=='isolate'&&!patch.sweep){
     if(c.sec==='verse'||c.sec==='interlude'||c.sec==='solo'||c.sec==='rap'){
       const relay=mode==='relay'||mode==='echo';
       const scale=relay?1:.56;
       // Heads waiting their turn hold the same rake, half open.
       const rake=(orig,at)=>{
         const openness=.52-.46*Math.cos(2*Math.PI*at);
         return (out,pivot,base,floor)=>{
           orig(out,pivot,base,floor);
           const side=Math.sign(pivot.x),width=Math.abs(pivot.x);
           const x=side*(floor?.98+width*.53+2.5*openness:1.32+width*(.43+.46*openness));
           out.x+=(x-out.x)*scale;
           out.z+=((floor?-.86:1.2)+.68*Math.sin(at*2*Math.PI)-out.z)*scale;
           if(floor)out.y+=(5.45-out.y)*scale;
           return out
         }
       };
       c.choreo.aim=rake(c.choreo.aim,cycle);
       if(c.choreo.anchor)c.choreo.anchor.aim=rake(c.choreo.anchor.aim,.5);
       const hazeTrim=c.hazeTrim??1;
       c.haze+=hazeTrim*(relay?.88:.51)*(.68+.32*wave);
       if(c.deep&&section){
         // A silhouette still needs light in the air. Breathe back to a
         // readable edge between the downbeats without lifting the blacks.
         c.dark*=.69+.17*wave;
         c.master=Math.max(c.master,.46*(c.masterTrim??1));
         c.haze+=.51*hazeTrim
       }
       a.front=Math.max(a.front,relay?.62:.51);
       a.overhead=Math.max(a.overhead,.61);
       a.screen=Math.max(a.screen,relay?.73:.58)
     }
   }
   if(mode==='isolate'&&!protectedLook&&c.sec!=='intro'&&c.sec!=='ochisabi')focus=Math.max(.73,focus);
   if(focus>0&&!patch.solo){
     c.choreo.follow=Math.max(c.choreo.follow,focus*.91);
     c.choreo.rim=Math.max(c.choreo.rim,focus*.59)
   }
   // Leave the existing monochrome LD and explicit old-style laser scenes intact.
   a.fan=null;
   if(patch.fan==='off'){a.fan='off';c.laser=0}
   else if(canFan&&manualFan){
     a.fan=patch.fan;
     c.laser=.94+.06*emphasis
   }else if(canFan&&section&&!protectedLook&&p.fan&&(!live||!['rest','isolate'].includes(mode))){
     a.fan=p.fan;
     const edge=smooth((t-p.start)/.22)*smooth((p.end-t)/.22);
     const laserLevel=main?(p.last?1:.93):p.label==='verse'?.44:.84;
     // Chase turns the fixtures on and off, not the parallel laser layer.
     const chase=spec==='checkerBeat'||spec==='rippleChase';
     if(!chase)c.laser=laserLevel*edge*(.89+.11*emphasis)*(c.fx===2?1:.78)*
       (1-focus)*(c.sec==='chorus'?smooth((t-(sheet.phrases.find(q=>q.chorus===p.chorus)?.start??p.start))/(beat*1.18)):1)
   }else if(section&&live&&canFan&&!protectedLook&&(mode==='rest'||mode==='isolate'))c.laser=0;
   a.fanPower=patch.fanPower??1;
   if(!a.fan&&patch.fanPower!=null)c.laser*=patch.fanPower;
   a.goboManual=!!patch.gobo;
   a.gobo=patch.gobo||(section&&!protectedLook&&c.sec!=='pre_chorus'?p.gobo:'off');
   a.goboPower=patch.goboPower??(a.goboManual?.94:(.72+.16*emphasis+.08*wave)*(1-.85*focus));
   a.projectPair=a.gobo!=='off'&&a.goboPower>0&&!patch.sweep&&!protectedLook&&
      c.sec!=='bridge'&&c.sec!=='pre_chorus'&&
      (a.goboManual||!['isolate','rest'].includes(mode));
   for(const k of levelKeys)if(patch[k]!=null)a[k]=patch[k];
   if(patch.wave!=null)a.wave=patch.wave;
   if(patch.solo)return;
   c.arena=a;
   c.choreo.key*=a.arenaKey;
   // The venue applies bank trims after LD patterns, which can replace the
   // base intensity. A deck fader must not also dim the singer or the VJ.
 }
 return {compile,sample,supports,banks,looks,accents,fans,gobos}
})();
