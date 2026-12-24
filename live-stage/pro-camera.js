'use strict';
// Camera recipes use the same rigs as the automatic director. Overrides are
// evaluated on the program bus. They never replace a saved rig or schedule.
window.ProCamera=(()=>{
 const labels=new Map(),groups=new Map(),catalog=new Map(),views=new Map();
 const cache=new Map();
 let last=null,sceneTrack=null,manualCamera=false;
 function register(rows,group){
   for(const [id,label] of rows){labels.set(id,label);groups.set(id,group)}
   return rows
 }
 const moves=register([
   ['stageDolly','定焦推軌'],['stageDollyWide','廣角推軌'],
   ['stageCrane','貼地搖臂升景'],['stageCraneWide','大幅搖臂升景'],
   ['formationRail','低角橫移'],['formationOut','低角橫移外展']
 ],'軌道與搖臂');
 const stands=register([['standsRail','看台橫移']],'軌道與搖臂');
 const arena=register(arenaMotions,'場館運鏡');
 const audience=register(audienceMotions,'場館運鏡');
 const drive=register(driveMotions.map(id=>[id,motionNames[id]]),'動態運鏡');
 const accents=register([
   ['coldOpen','貼臉開場'],['coldReveal','全身揭幕'],['prePush','副歌前推近'],
   ['chorusRelease','高角廣角釋放'],['ochisabiLock','落副歌鎖定'],
   ['bridgePush','橋段降溫推鏡'],['eyePush','推近眼神'],['crashPush','衝鏡失焦'],
   ['venueWide','帶人舞台全景'],['beamWide','雷射全景']
 ],'段落運鏡');
 const mirror=register([['mirrorFloor','高俯鏡面']],'段落運鏡');
 const eyes=register([['eyeHold','雙眼特寫']],'臉部特寫');
 const pairs=register([['split1x3','三分割'],['linkedMotion','全景接半身']],'組合鏡頭');
 const beams=register([['beamOnly','光束空景']],'舞台空景');
 const studio=register([
   ['studioRack','防噴網轉焦'],['studioHalfRack','半身轉焦'],['studioWipe','黑柱遮接'],
   ['studioFace','近景微推'],['studioBust','半身微退'],['studioBody','全身微推'],['studioWide','遠景微退']
 ],'白棚運鏡');
 const routesForDesk=Object.entries({...portraitFamilies,settle:'八向移入',unfold:'拉至全身',approach:'推向局部',scan:'上下掃視'})
   .flatMap(([id,label])=>register(routeGroups[id].map(name=>[name,motionNames[name]]),label));
 for(const [scene,profile] of Object.entries(STAGE_PROFILES)){
   const empty=register(profile.emptyViews.map((v,i)=>{
     const key=v.lampTilt!=null?'bokehRack':'detail_'+scene+'_'+i;
     if(key!=='bokehRack')views.set(key,v);
     return [key,v.lampTilt!=null?'燈珠轉焦':v.name]
   }),'舞台空景');
   catalog.set(scene,scene==='studio'?[...studio,...eyes,...empty]:[
     ...moves,...drive,...(LiveStageDefaults.lighting.automaticLaserVenues.includes(scene)?[...arena,...audience]:[]),
     ...(LiveLighting.rig[scene]?.truss?stands:[]),...accents,
     ...(['philharmonic','lumen','glacier','tidal','noel','celestia'].includes(scene)?mirror:[]),
     ...pairs,...beams,...empty,...eyes,...routesForDesk
   ])
 }
 const choices=(scene=track?.world?.scene)=>catalog.get(scene)||[];
 function standard(id,start,duration){
   // A stable side per family keeps the face and the lyric lane in register
   // across camera changes. Do not inherit a random CAM number's crop.
   const family=compositions[id]?.group;
   const rig=shotTemplate(family==='halves'||family==='faces'?1:0,id);
   const cap=Math.min(42,sourceCapabilitiesFor().maxYawDeg);
   for(const {v} of rig.keys){
     if(family==='vistas'&&['vistasHall','vistasRise','vistasBack'].includes(id))v[5]=0;
     if(family==='faces'&&id!=='facesTight'){
       v[0]=Math.max(.63,v[0]);
       v[5]=-clamp(Math.abs(v[5]),.32,.48);
     }
     v[2]=clamp(v[2],-cap,cap);
     if((family==='faces'||v[0]<1.12)&&DIRECTOR_RULES.constraints.closeupRollReset)v[6]=0;
   }
   return {...rig,name:motionNames[id],cueClock:{start,duration},after:'hold'}
 }
 function build(motion,start,end){
   const duration=end-start,span={start,end};
   const seed=track.world.seed>>>0;
   const side=seed%2?1:-1;
   let rig,splitRigs,pair;
   switch(motion){
     case 'eyeHold':{
       // A direct TAKE must already be on both eyes, even on a paused clock.
       const endView=compositions.facesTight.knots.at(-1).slice();
       rig={name:labels.get(motion),choice:motion,eyes:true,stationary:true,
         keys:[{at:0,v:endView}],seconds:duration,after:'hold',curve:'smooth'};
       break
     }
     case 'arenaRise':case 'arenaRiseR':case 'arenaBalcony':case 'arenaBalconyR':
     case 'arenaApron':case 'arenaApronR':case 'arenaStands':case 'arenaStandsR':
       rig=arenaRig(span,motion);break;
     case 'stageCrane':case 'stageCraneWide':
       rig=concertMove(span,'crane',side,motion==='stageCrane'?0:1);break;
     case 'stageDolly':case 'stageDollyWide':
       rig=concertMove({...span,role:motion==='stageDolly'?'figures':'vistas'},'dolly',side);break;
     case 'formationRail':case 'formationOut':case 'standsRail':
       rig=formationRail(span,side,motion==='standsRail'?'iceLattice':'whiteMatrix',motion==='formationOut');break;
     case 'mirrorFloor':rig=mirrorFloorRig(start,duration);break;
     case 'coldOpen':case 'coldReveal':case 'eyePush':case 'crashPush':rig=accentTake(motion,start,end);break;
     case 'venueWide':case 'beamWide':rig=singerWideRig(start,duration,side,motion==='beamWide');break;
     case 'prePush':rig=preChorusPushRig(start,duration,side);break;
     case 'chorusRelease':rig=chorusReleaseRig(start,duration,seed);break;
     case 'ochisabiLock':rig=ochisabiLockRig(start,duration);break;
     case 'bridgePush':rig=bridgeCooldownRig(start,duration,seed);break;
     case 'split1x3':
       splitRigs=buildSplit1x3Rigs(start,duration,seed);
       for(const r of splitRigs)r.cueClock={start,duration};
       rig=splitRigs[1];
       break;
     case 'linkedMotion':{
       const cut=start+duration*.56;
       const a={start,end:cut,rig:standard('vistasHall',start,cut-start)};
       const b={start:cut,end,rig:standard('halvesBreathe',cut,end-cut)};
       linkMotion(a,b,side);
       rig=a.rig;
       pair={rig:b.rig,from:cut-a.length,to:cut};
       break
     }
     case 'studioWipe':{
       const cut=start+Math.min(1.1,duration*.48),half=Math.min(.33,duration*.26);
       rig=studioTake(0,'halves',start,duration,0,false);
       pair={rig:studioTake(0,'faces',start,duration,1,false),from:cut-half,to:cut+half,wipe:true};
       break
     }
     case 'studioRack':case 'studioHalfRack':case 'studioFace':case 'studioBust':case 'studioBody':case 'studioWide':{
       const roles={studioBody:'figures',studioWide:'vistas',studioBust:'halves',studioHalfRack:'halves'};
       rig=studioTake(0,roles[motion]||'faces',start,duration,+(motion==='studioBust'||motion==='studioWide'),motion.endsWith('Rack'));
       break
     }
     case 'beamOnly':
       rig=emptyCutawayRig(0,start,duration,seed,{...span,specialMove:'beamOnly'});break;
     default:{
       const pick=motion==='bokehRack'?stageProfile(track.world.scene).emptyViews.find(v=>v.lampTilt!=null):views.get(motion);
       rig=driveMotions.includes(motion)?driveRig(motion,span,side):
         pick?emptyCutawayRig(0,start,duration,seed,null,false,pick):standard(motion,start,duration)
     }
   }
   rig.cueClock??={start,duration};
   return {motion,rig,splitRigs,pair,start,end,label:labels.get(motion)}
 }
 function resolve(shot,t,preroll=false){
   const op=window.ProShow?.read(shot,t);
   const id=op?.motion;
   if(!id)return null;
   const live=!Number.isFinite(op.motionEnd);
   if(live&&preroll)return null;
   const start=Number.isFinite(op.motionStart)?op.motionStart:shot.start;
   const {min,max}=directorRuleFor('outro').crashPush;
   const span=id==='crashPush'||id==='eyePush'?clamp(track.beat*4,min,max):
     id==='prePush'?3:id==='linkedMotion'?8:clamp(12*track.beat,4,8)/opts.pace;
   const end=live?start+span:op.motionEnd;
   if(end<=start||id==='crashPush'&&t>=end)return null;
   if(sceneTrack!==track){cache.clear();sceneTrack=track}
   const key=[track.world.scene,id,start,end,opts.pace,live].join('|');
   let take=cache.get(key);
   if(!take){
     if(!choices().some(([k])=>k===id))return null;
     if(cache.size>=4)cache.delete(cache.keys().next().value);
     take={...build(id,start,end),live};
     cache.set(key,take)
   }
   const rig=take.pair&&t>=take.pair.to?take.pair.rig:take.rig;
   return {...take,shot:{...shot,proSource:shot,rig,specialMove:id,emptyStage:!!rig.emptyStage,
     split1x3:!!take.splitRigs,splitRigs:take.splitRigs,linkedMotion:id==='linkedMotion'}}
 }
 function begin(shot,t,rescue,still){
   const input=rescue?null:resolve(session.play?.shot||shot,t);
   // Selecting PVW does not select PGM. Suppress scheduled camera cues only
   // after a real crosspoint change, leaving the other show fields untouched.
   const bypass=session.play?session.play.manualCamera:isManual();
   const move=bypass&&!input?.live?null:input;
   if(!still)last=move?{motion:move.motion,label:move.label,start:move.start,end:move.end}:null;
   return move
 }
 // Use the actual incoming cue as PVW. A live override is PGM-only so the
 // operator can still take the preview camera to leave the special shot.
 function incoming(shot){
   if(!shot?.cueEdit?.show?.motion||bus.mode!=='auto'||bus.locked||dispatch.next||shot.id!==bus.pv)return null;
   return resolve(shot,shot.start,true)
 }
 function distinct(a,b){
   const selected=s=>choices().find(([k])=>k===s.cueEdit?.show?.motion)?.[0];
   return selected(a)!==selected(b)
 }
 function cut(){
   window.TalkCamera?.cancel();
   manualCamera=true;
   window.ProShow?.releaseMotion?.()
 }
 function isManual(){return bus.mode!=='auto'&&manualCamera||dispatch.next?.i===bus.pg}
 function onAir(){
   if(window.TalkCamera?.active)return {motion:'talk',label:'聊天模式'};
   if(rescueBust.active)return {motion:'rescueBust',label:'固定半身'};
   if(last)return last;
   const shot=frameLook?.shot;
   if(!shot)return null;
   const auto=bus.mode==='auto'&&!bus.locked&&!dispatch.next;
   const r=auto?shot.rig:programRig(bus.pg,audio.currentTime);
   let motion=r.choice;
   if(auto&&shot.split1x3)motion='split1x3';
   else if(auto&&shot.linkedMotion)motion='linkedMotion';
   else if(auto&&shot.specialMove==='beamOnly')motion='beamOnly';
   else if(r.studioPortrait){
     const role=r.choice.replace(/Studio$/,'');
     motion=r.studioRack?(role==='faces'?'studioRack':'studioHalfRack'):
       ({faces:'studioFace',halves:'studioBust',figures:'studioBody',vistas:'studioWide'})[role]
   }else if(r.lampTilt!=null)motion='bokehRack';
   else if(r.emptyStage)motion=choices().find(([,label])=>label===r.name)?.[0]||'beamOnly';
   else if(r.formation==='iceLattice'&&r.dolly)motion='standsRail';
   return {motion,label:labels.get(motion)||motionNames[motion]||r.name}
 }
 return {choices,all:()=>Array.from(labels),group:id=>groups.get(id),current:()=>last,onAir,isManual,begin,incoming,distinct,
   cut,restore:()=>{manualCamera=false}}
})();
