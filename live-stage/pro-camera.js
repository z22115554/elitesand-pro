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
 // Automatic and operator takes share the same physical keys and venue limits.
 const concert=register([['lowSweep','低掠升景'],['diveSweep','俯衝升景'],['diagonal','斜向推近'],
   ['arcPass','弧線環繞'],['dropReturn','俯衝回拉']].flatMap(([id,label])=>[[id,label+' · 左'],[id+'R',label+' · 右']]),'演唱會運鏡');
 const lenses=register(ConcertLenses.choices,'演唱會運鏡');
 const solos=globalThis.SoloCamera?.choices||[];
 for(const row of solos)register([row],SoloCamera.group(row[0]));
 const headlines=register(headlineMotions,'演唱會運鏡');
 const inserts=register([['emptyWide','舞台全貌'],['emptyRail','台口橫移'],['emptyLift','升空俯瞰'],
   ['emptyTour','舞台巡遊'],['emptyHouse','觀眾席空景']],'舞台空景');
 const rear=register([['houseView','背後看台'],['houseOpen','觀眾席開場'],['houseFarewell','觀眾席謝幕']],'場館運鏡');
 const moves=register([
   ['stageDolly','定焦推軌'],['stageDollyWide','廣角推軌'],
   ['stageCrane','貼地搖臂升景'],['stageCraneWide','大幅搖臂升景'],
   ['formationRail','低角橫移'],['formationOut','低角橫移外展']
 ],'軌道與搖臂');
 const stands=register([['standsRail','看台橫移']],'軌道與搖臂');
 const balcony=register(globalThis.LiveHall?.moves||[],'場館運鏡');
 const arena=register(arenaMotions,'場館運鏡');
 const audience=register(audienceMotions,'場館運鏡');
 const drive=register(driveMotions.map(id=>[id,motionNames[id]]),'動態運鏡');
 const accents=register([
   ['coldOpen','貼臉開場'],['coldReveal','全身揭幕'],['prePush','副歌前推近'],
   ['preLift','副歌前仰升蓄力'],['preSlant','副歌前斜切收臉'],['preCompress','副歌前壓縮蓄力'],
   ['chorusRelease','高角廣角釋放'],['chorusArc','低角大弧展開'],['chorusDive','高空俯衝展開'],['ochisabiLock','落副歌鎖定'],
   ['bridgePush','橋段降溫推鏡'],['eyePush','推近眼神'],['crashPush','衝鏡失焦'],
   ['venueWide','帶人舞台全景'],['beamWide','雷射全景']
 ],'段落運鏡');
 const mirror=register([['mirrorFloor','高俯鏡面']],'段落運鏡');
 const eyes=register([['eyeHold','雙眼特寫']],'臉部特寫');
 const pairs=register([['split1x3','三分割'],['linkedMotion','全景接半身']],'組合鏡頭');
 const beams=register([['beamOnly','光束空景']],'舞台空景');
 const studio=register([
   ['studioRack','防噴網轉焦'],['studioHalfRack','半身轉焦'],['studioWipe','黑柱遮接'],
   ['studioFace','近景微推'],['studioBust','半身微退'],['studioBody','全身微推'],['studioWide','遠景微退'],
   ['studioFaceOut','近景微退'],['studioBustIn','半身微推'],['studioBodyOut','全身微退'],['studioWideIn','遠景微推'],
   ['studioRackOut','防噴網轉焦微退'],['studioHalfRackOut','半身轉焦微退']
 ],'白棚運鏡');
 const routesForDesk=Object.entries({...portraitFamilies,settle:'八向移入',unfold:'拉至全身',approach:'推向局部',scan:'上下掃視'})
   .flatMap(([id,label])=>register(routeGroups[id].map(name=>[name,motionNames[name]]),label));
 function registerVenue(scene,profile){
   const empty=register(profile.emptyViews.map((v,i)=>{
     const key=v.lampTilt!=null?'bokehRack':'detail_'+scene+'_'+i;
     if(key!=='bokehRack')views.set(key,v);
     return [key,v.lampTilt!=null?'燈珠轉焦':v.name]
   }),'舞台空景');
   catalog.set(scene,scene==='studio'?[...studio,...eyes,...empty]:[
     ...(LiveStageDefaults.lighting.automaticLaserVenues.includes(scene)?concert:
       concert.filter(([id])=>/^(arcPass|dropReturn|diagonal)/.test(id))),...headlines,...lenses,...solos,...inserts,...rear,
     ...moves,...drive,...(LiveStageDefaults.lighting.automaticLaserVenues.includes(scene)?[...arena,...audience]:[]),
     ...(LiveLighting.rig[scene]?.truss?stands:[]),...accents,
     ...(['philharmonic','lumen','glacier','tidal','noel','celestia'].includes(scene)?mirror:[]),
     ...pairs,...beams,...empty,...eyes,...routesForDesk
   ])
 }
 for(const [scene,profile] of Object.entries(STAGE_PROFILES))registerVenue(scene,profile);
 const choices=(scene=track?.world?.scene)=>{
   const rows=catalog.get(scene)||[];
   return globalThis.LiveHall?.enabled(scene)?[...rows,...balcony]:rows
 };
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
 function concertTake(id,span){
   const sign=id.endsWith('R')?1:-1,kind=id.replace(/R$/,'');
   const {start,end}=span,duration=end-start;
   if(kind==='lowSweep'||kind==='diveSweep'){
     const base=kind==='lowSweep'?'arenaRise':'arenaBalcony';
     return arenaRig(span,base+(sign>0?'R':''),true)
   }
   if(kind==='diagonal')return formationRail(span,sign,'whiteMatrix',false,true);
   const yawCap=Math.min(42,sourceCapabilitiesFor().maxYawDeg),bank=Math.min(rollCapFor(),8);
   const frame=(at,h,y,yaw,tilt,roll)=>({at,v:[h,y,sign*clamp(yaw,-yawCap,yawCap),tilt,
     h/.63,0,sign*bank*roll]});
   // A low arc passes centre on a full figure; the dive pulls back from
   // eye level and settles into a level wide. Don't bank a tight portrait.
   const keys=kind==='arcPass'?[
     frame(0,4.45,1.39,39,-7,.85),frame(440,2.52,1.11,7,4,-.22),frame(1000,3.92,1.38,-37,12,0)
   ]:[
     frame(0,5.38,1.61,27,29,-.72),frame(405,2.14,1.28,12,4,0),
     frame(635,2.38,1.28,-5,-8,.33),frame(1000,5.95,1.67,-23,5,0)
   ];
   return {choice:id,name:labels.get(id),keys,crane:true,seconds:duration,curve:'smooth',after:'hold',edited:false}
 }
 function emptyTake(id,span){
   const {start,end}=span,duration=end-start;
   if(id==='emptyHouse')return {...HouseCrowd.house('open',span,1),emptyStage:true,name:labels.get(id)};
   const frame=(at,h,x,y,z,yaw,tilt,roll=0)=>({at,v:[h,1.5,yaw,tilt,h/.69,0,roll,x,y,z]});
   const keys=id==='emptyRail'?[
     frame(0,3.18,-3.22,1.25,-.65,-22,-10,-4),frame(1000,3.76,3.22,1.55,-.82,20,-7,3)
   ]:id==='emptyLift'?[
     frame(0,4.38,-.45,1.85,-1,23,-9),frame(1000,7.23,.25,1.70,-.83,-12,26)
   ]:id==='emptyTour'?[
     frame(0,2.7,-3.8,2.66,-2.1,-16,5),frame(535,5.8,0,3.24,-1.4,0,-10,4),frame(1000,3.37,3.64,2.46,-1.8,17,7)
   ]:[frame(0,7.6,0,2.7,-.94,-7,6),frame(1000,7.06,0,2.48,-.94,6,3)];
   return {choice:id,name:labels.get(id),emptyStage:true,aimMode:'empty',keys,seconds:duration,curve:'smooth',after:'hold'}
 }
 function build(motion,start,end){
   const duration=end-start,span={start,end};
   const seed=track.world.seed>>>0;
   const side=seed%2?1:-1;
   let rig,splitRigs,pair;
   if(balcony.some(([id])=>id===motion))rig=LiveHall.rig(motion,span,side);
   else if(globalThis.SoloCamera?.has(motion))rig=SoloCamera.build(motion,span,side,(seed%991)/990);
   else if(ConcertLenses.has(motion))rig=ConcertLenses.build(motion,span,side,(seed%991)/990);
   else if(concert.some(([id])=>id===motion))rig=concertTake(motion,span);
   else if(headlines.some(([id])=>id===motion))rig=headlineRig(motion,span,side,true);
   else if(inserts.some(([id])=>id===motion))rig=emptyTake(motion,span);
   else switch(motion){
     case 'houseView':case 'houseOpen':case 'houseFarewell':
       rig=HouseCrowd.house(motion==='houseOpen'?'open':motion==='houseFarewell'?'farewell':'chorus',span,side);break;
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
     case 'prePush':case 'preLift':case 'preSlant':case 'preCompress':
       rig=preChorusPushRig(start,duration,side,['prePush','preLift','preSlant','preCompress'].indexOf(motion),2);break;
     case 'chorusRelease':case 'chorusArc':case 'chorusDive':
       rig=chorusReleaseRig(start,duration,['chorusRelease','chorusArc','chorusDive'].indexOf(motion)+3*(seed%2),2);break;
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
     case 'studioRackOut':case 'studioHalfRackOut':case 'studioFaceOut':case 'studioBustIn':case 'studioBodyOut':case 'studioWideIn':
     case 'studioRack':case 'studioHalfRack':case 'studioFace':case 'studioBust':case 'studioBody':case 'studioWide':{
       const roles={studioBody:'figures',studioWide:'vistas',studioBust:'halves',studioHalfRack:'halves'};
       const out=motion.endsWith('Out')||motion==='studioBust'||motion==='studioWide';
       rig=studioTake(0,roles[motion.replace(/(In|Out)$/,'')]||'faces',start,duration,+out,motion.includes('Rack'));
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
 // A saved camera contains self-contained paths. No pointers to the song,
 // the clipboard or another CAM survive a copy. Times are source seconds.
 const clone=x=>JSON.parse(JSON.stringify(x));
 const segment=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>a;
 function validTake(take){
   if(take?.version!==1||!catalog.has(take.scene)||!segment(take.start,take.end)||
      typeof take.motion!=='string'||take.motion.length>128||typeof take.label!=='string'||take.label.length>128)return false;
   const ok=r=>!r?.cameraTake&&validShotRig(r)&&(!r.extent||Array.isArray(r.extent)&&r.extent.length<=1024&&
     r.extent.every(k=>Array.isArray(k?.v)&&k.v.length>=7&&k.v.every(Number.isFinite)))&&
     (!r.defocus||Number.isFinite(r.defocus.end)&&Number.isFinite(r.defocus.rack)&&r.defocus.rack>0)&&
     (!r.take||Object.hasOwn(cameraCurves,r.curve))&&(!r.target||Array.isArray(r.target)&&r.target.length===3&&r.target.every(Number.isFinite));
   const {pair,splitRigs,inserts}=take;
   if(!ok(take.rig)||(take.key||take.keyRig)&&!ok(take.keyRig))return false;
   if(take.opacity!=null&&(!Number.isFinite(take.opacity)||take.opacity<0||take.opacity>100))return false;
   if(pair&&(!segment(pair.from,pair.to)||!ok(pair.rig)))return false;
   if(splitRigs&&(!Array.isArray(splitRigs)||splitRigs.length!==3||!splitRigs.every(ok)))return false;
   return !inserts||Array.isArray(inserts)&&inserts.length<=4&&inserts.every((s,i)=>
     segment(s?.start,s?.end)&&ok(s.rig)&&(!i||s.start>=inserts[i-1].end-.00001))
 }
 function retime(take,start,end){
   if(!validTake(take)||!segment(start,end))return null;
   const from=take.start,to=take.end;
   const at=t=>start+(t-from)*(end-start)/(to-from);
   const rig=r=>rebaseRig(r,from,to,start,end);
   const next={...take,start,end,rig:rig(take.rig)};
   if(take.pair)next.pair={...take.pair,rig:rig(take.pair.rig),from:at(take.pair.from),to:at(take.pair.to)};
   if(take.splitRigs)next.splitRigs=take.splitRigs.map(rig);
   if(take.inserts)next.inserts=take.inserts.map(c=>({...c,start:at(c.start),end:at(c.end),rig:rig(c.rig)}));
   if(take.keyRig)next.keyRig=rig(take.keyRig);
   return next
 }
 function components(take){
   const parts=take.splitRigs?[...take.splitRigs]:[take.rig];
   if(take.pair)parts.push(take.pair.rig);
   if(take.inserts)for(const c of take.inserts)parts.push(c.rig);
   if(take.keyRig)parts.push(take.keyRig);
   return parts
 }
 function describe(r,shot){
   let motion=r.choice;
   if(shot?.split1x3)motion='split1x3';
   else if(shot?.linkedMotion)motion='linkedMotion';
   else if(shot?.specialMove==='beamOnly')motion='beamOnly';
   else if(r.studioPortrait){
     const role=r.choice.replace(/Studio$/,'');
     const out=r.keys[0].v[0]<r.keys.at(-1).v[0];
     motion=r.studioRack?(role==='faces'?'studioRack':'studioHalfRack')+(out?'Out':''):
       ({faces:out?'studioFaceOut':'studioFace',halves:out?'studioBust':'studioBustIn',
         figures:out?'studioBodyOut':'studioBody',vistas:out?'studioWide':'studioWideIn'})[role]
   }else if(r.lampTilt!=null)motion='bokehRack';
   else if(r.emptyStage)motion=choices().find(([,label])=>label===r.name)?.[0]||(r.aimMode?'custom':'beamOnly');
   else if(r.arenaSweep&&!r.headline)motion=(r.choice.startsWith('arenaBalcony')?'diveSweep':'lowSweep')+(r.choice.endsWith('R')?'R':'');
   else if(r.approach)motion='diagonal'+(r.keys[0].v[2]>0?'R':'');
   else if(r.formation==='iceLattice'&&r.dolly)motion='standsRail';
   else if(r.house&&r.choice!=='hallReverse')motion=r.keys[0].v[0]===2.8?'houseOpen':r.keys[0].v[0]===2.95?'houseFarewell':'houseView';
   else if(motion==='prePush'||motion==='chorusRelease')motion=accents.find(([,label])=>label===r.name)?.[0]||motion;
   return {motion,label:motion==='custom'?r.name:labels.get(motion)||motionNames[motion]||r.name||motion}
 }
 function capture(shot,t,offline=false){
   if(typeof track==='undefined'||!track?.world)return null;
   if(!offline){
     t??=audio.currentTime;
     shot??=session.play?.shot||plan[atShot(t)]
   }
   if(!shot?.rig)return null;
   t??=shot.start;
   const input=resolve(shot,t,false,offline);
   const manual=!offline&&(session.play?session.play.manualCamera:isManual());
   const source=input&&(!manual||input.live)?input:null;
   const r=source?.rig||(manual?programRig(bus.pg,t):shot.rig);
   if(!source&&r?.cameraTake)return offline?retime(r.cameraTake,shot.start,shot.end):clone(r.cameraTake);
   let start=source?.start??shot.start,end=source?.end??shot.end;
   if(!segment(start,end)||!r)return null;
   const auto=!source&&!manual;
   const take={version:1,scene:track.world.scene,start,end,rig:r,
     ...(source?{motion:source.motion,label:source.label}:describe(r,auto?shot:null))};
   const s=source||(auto?shot:{});
   if(s.splitRigs)take.splitRigs=s.splitRigs;
   if(s.pair)take.pair=s.pair;
   if(s.inserts?.length){
     take.inserts=s.inserts;
     if(!offline&&s.inserts.length>1){
       take.start=Math.min(start,s.inserts[0].start);
       take.end=Math.max(end,s.inserts.at(-1).end)
     }
   }
   if(s.specialMove)take.specialMove=s.specialMove;
   if(s.key&&s.keyRig)Object.assign(take,{key:true,keyRig:s.keyRig,src:s.src,
     opacity:s.opacity??s.cueEdit?.opacity??opts.opacity,blend:s.blend??s.cueEdit?.keyBlend??opts.keyBlend});
   // Linked automatic cameras span two score entries. Their shared transition
   // belongs to the first lens. The offline schedule keeps each entry's duration.
   if(auto&&shot.linkedMotion&&typeof plan!=='undefined'){
     const next=plan[atShot(start)+1];
     if(next?.rig&&next.start===end&&shot.length>0){
       take.pair={from:end-shot.length,to:end,rig:next.rig};
       if(!offline)take.end=next.end
     }
   }
   return validTake(take)?clone(take):null
 }
 // Physical flags and lens controls stay on the desk camera too. A simple
 // operator path needs no score clock. Multi-lens shots retain all their clocks.
 function asDraft(take,part=take.splitRigs?1:0,group=true){
   const r=components(take)[part],seconds=clamp(take.end-take.start,.05,60);
   const keys=clone(r.keys);
   for(const {v} of keys)if(r.emptyStage&&v.length===7)v.push(...(r.target||[0,v[1],0]));
   const result={keys,choice:'custom',seconds,curve:r.curve||'smooth',after:'hold',edited:true};
   if(r.headline||r.drivePath)result.lensChoice=r.choice;
   if(r.emptyStage)Object.assign(result,{aimMode:'empty',emptyStage:true});
   else if(r.aimMode)result.aimMode=r.aimMode;
   for(const k of ['soloLens','concertLens','headline','stationary','handheld','house','bokehRack','lampTilt',
     'aperture','focusDist','crane','dolly','eyes','drivePath','studioPortrait','studioRack','arena','arenaSweep',
     'formation','approach','defocus'])if(r[k]!=null)result[k]=clone(r[k]);
   if(result.defocus)result.defocus.end-=take.start;
   if(result.soloLens||result.concertLens||result.headline)result.stationary=true;
   if(keys.some(k=>k.v.some((v,i)=>limitAxis(v,i,result.headline)!==v)))result.longLens=true;
   if(group)Object.assign(result,{cameraTake:take,cameraPart:part});
   return result
 }
 function editable(id,seconds){
   if(!choices().some(([k])=>k===id))return null;
   const take={...build(id,0,seconds),version:1,scene:track.world.scene};
   return asDraft(take,undefined,!!(take.splitRigs||take.pair||take.rig.defocus||take.rig.eyes||take.rig.cueClock?.start))
 }
 function editCurrent(){
   if(typeof plan==='undefined'||!plan?.length||typeof setEditCam!=='function'||openEd())return false;
   const take=capture();
   if(!take)return false;
   if(rigs.length>=MAX_CAMS){notice('已達上限，可在機位編輯移除新增的機位');return false}
   setEditCam(rigs.length);
   switchDraft({...asDraft(take),name:take.label.slice(0,10),mount:'free',trigger:'take'});
   changed=true;checkpoint();$('editor').showModal();
   return true
 }
 // A group uses its own clock even when its parent CAM has been paused,
 // reversed, parked in preview or moved to another time in the song.
 function select(take,shot,t){
   const insert=take.inserts?.find(c=>c.start<=t&&t<c.end);
   const rig=insert?.rig||(take.pair&&t>=take.pair.to?take.pair.rig:take.rig);
   return {...take,time:t,shot:{...shot,proSource:shot,rig,specialMove:take.specialMove||take.motion,
     emptyStage:!!rig.emptyStage,split1x3:!!take.splitRigs,splitRigs:take.splitRigs,linkedMotion:take.motion==='linkedMotion'}}
 }
 function bank(r,t,shot,u){
   const take=r?.cameraTake;
   if(!take)return null;
   const time=mix(take.start,take.end,u??phase(r,t));
   return select(take,shot,time)
 }
 function resolve(shot,t,preroll=false,offline=false){
   const op=offline?shot.cueEdit?.show:window.ProShow?.read(shot,t);
   const id=op?.motion;
   if(typeof id!=='string'||!id||id==='captured'&&op.cameraTake?.scene!==track.world.scene)return null;
   const live=!offline&&!Number.isFinite(op.motionEnd);
   if(live&&preroll)return null;
   const start=!offline&&Number.isFinite(op.motionStart)?op.motionStart:shot.start;
   const count=globalThis.SoloCamera?.pulseCount(id);
   let end=offline?shot.end:op.motionEnd;
   if(live){
     const {min,max}=directorRuleFor('outro').crashPush;
     const span=id==='crashPush'||id==='eyePush'?clamp(track.beat*4,min,max):
       id.startsWith('pre')?3:id==='linkedMotion'?8:count?clamp(track.beat*(count+1),1.4,3.5):clamp(12*track.beat,4,8)/opts.pace;
     end=start+(id==='captured'&&op.cameraTake?op.cameraTake.end-op.cameraTake.start:span)
   }
   if(!segment(start,end)||id==='crashPush'&&t>=end)return null;
   if(sceneTrack!==track){cache.clear();sceneTrack=track}
   const key=[track.world.scene,id,start,end,opts.pace,live].join('|');
   let entry=cache.get(key);
   if(!entry||entry.source!==op.cameraTake){
     const next=id==='captured'?retime(op.cameraTake,start,end):
       choices().some(([k])=>k===id)?build(id,start,end):null;
     if(!next)return null;
     if(cache.size>=4)cache.delete(cache.keys().next().value);
     entry={source:op.cameraTake,take:{...next,live}};
     cache.set(key,entry)
   }
   return select(entry.take,shot,t)
 }
 function begin(shot,t,rescue,still){
   const active=session.play?.shot||shot;
   const input=rescue?null:resolve(active,t);
   const bypass=session.play?session.play.manualCamera:isManual();
   const native=!rescue&&!bypass&&active?.pair?select(active,active,t):null;
   const move=(!bypass||input?.live?input:null)||native||(!rescue?bank(programRig(bus.pg,t),t,active):null);
   if(!still)last=move?{motion:move.motion,label:move.label,start:move.start,end:move.end}:null;
   return move
 }
 // Use the actual incoming cue as PVW. A live override is PGM-only so the
 // operator can still take the preview camera to leave the special shot.
 function incoming(shot,t=audio.currentTime){
   const planned=session.play?.auto||bus.mode==='auto'&&!bus.locked&&!dispatch.next;
   if(planned&&shot?.id===bus.pv){
     const move=shot.cueEdit?.show?.motion&&resolve(shot,shot.start,true);
     if(move)return move;
     if(shot.pair)return select(shot,shot,t);
     if(shot.rig?.cameraTake)return bank(shot.rig,t,shot)
   }
   return bank(programRig(bus.pv,t),t,shot)
 }
 function warm(shot,t){
   const pinned=shot.cueEdit?.show?.motion?resolve(shot,Math.max(shot.start,t),true,true):null;
   const take=pinned||shot.rig?.cameraTake||shot;
   return components(take)
 }
 function distinct(a,b){
   const selected=s=>s.cueEdit?.show?.cameraTake||choices().find(([k])=>k===s.cueEdit?.show?.motion)?.[0];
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
   const auto=session.play?.auto||bus.mode==='auto'&&!bus.locked&&!dispatch.next;
   const r=auto?(globalThis.SoloCamera?.at(shot,frameLook.time)?.rig||shot.rig):programRig(bus.pg,audio.currentTime);
   return describe(r,auto?shot:null)
 }
 return {choices,registerVenue,editable,capture,editCurrent,validTake,retime,bank,asDraft,components,warm,
   safetyRig:(id,t,duration)=>build(id,t,t+duration).rig,
   all:()=>Array.from(labels),group:id=>groups.get(id),current:()=>last,onAir,isManual,begin,incoming,distinct,
   cut,restore:()=>{manualCamera=false}}
})();
