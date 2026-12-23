'use strict';
// The console overlays the score field by field. Rendering, PVW and seeking
// must be pure reads. Only desk.loop advances the on-air latch.
window.ProShow=(()=>{
 const catalog={
  hall:ArenaLD.looks,accent:ArenaLD.accents,gobo:ArenaLD.gobos,fan:ArenaLD.fans,
  ld:[['whiteMatrix','白光矩陣'],['eclipsePillars','月蝕護柱'],['iceLattice','冰白線網'],['emeraldBlades','單側綠刃'],
   ['checkerBeat','奇偶交閃'],['rippleChase','波浪追光'],['layerBuild','逐層亮燈'],['soloFollow','單束追光'],
   ['crownFan','皇冠展扇'],['crossSlash','雙側光刃'],['skySearch','巨蛋掃天'],['heartbeatPulse','心跳脈動'],
   ['prismWave','極光掃色'],['ballyhoo','軌道狂歡'],['strobeCascade','流星瀑布'],['cathedralBeams','聖殿光柱'],
   ['budokanHalo','武道館聖環'],['scissorSweep','雙翼剪刀斬'],['dominoDrop','骨牌連落'],['helixTwirl','雙螺旋光柱'],
   ['horizonBurst','地平線爆裂'],['vortexSpin','漩渦星雲'],['lightningSplit','雷霆裂空'],['pendulumSwing','巨擺鐘擺'],
   ['starburstBloom','星爆放射'],['laserCage','立體光牢'],['tidalSwell','潮汐湧浪'],['mirrorPulse','鏡像爆衝'],
   ['phoenixRise','鳳凰展翼'],['cyberGrid','賽博光網'],['spotlightDuel','雙光對決'],['fireflyDrift','星火漫舞'],
   ['thunderStomp','重鼓踏擊'],['grandFinale','武道館終章'],
   ['warmOutro','暖橘餘光'],['magentaOutro','洋紅餘光'],['strobeFreeze','白光頓點'],['off','略過陣型']],
  section:[['intro','開場追光'],['verse','主歌輕擺'],['pre_chorus','導歌聚攏'],['chorus','副歌展扇'],
   ['ochisabi','落副歌獨照'],['bridge','冷光定柱'],['interlude','間奏掃動'],['outro','尾奏收光']],
  sweep:[['parallel','平行橫掃'],['cross','內收斜掃'],['fan','寬扇展開'],['off','取消加掃']],
  laser:[['flat','天幕平掃'],['pyramid','地排展翼'],['prism','雙層稜鏡'],['laser','三段輪替'],['laserBreak','暗場綠光'],['off','關閉雷射']],
  palette:window.StagePalettes?.choices||Object.entries(LiveStageDefaults.lighting.palettes).map(([id,p])=>[id,p.label]),
  light:lightChoices.slice(1),wall:wallChoices.slice(1),typeStyle:typeChoices.slice(1)
 };
 const flashes={spark:.55,cryo:.28,confetti:2.4,blinder:.09,ld:.1};
 const titles={...ArenaLD.banks,hall:'場館',accent:'樂句',gobo:'地面投影',fan:'雷射光面',ld:'陣型',palette:'色票',section:'段落燈光',laser:'雷射',sweep:'掃動',light:'燈色',motion:'運鏡',solo:'單獨試燈',
   spark:'冷火花',cryo:'CO₂ 氣柱',confetti:'金銀彩帶',blinder:'冷藍強光',fog:'乾冰霧',dust:'前景光塵',
   master:'燈光亮度',haze:'光束霧感',speed:'掃動速度',vjSpeed:'動態速度',vjEnergy:'畫面能量',wall:'VJ',typeStyle:'文字 PV'};
 for(const k of ['spark','cryo','confetti','blinder','fog','dust'])catalog[k]=[['on','開啟'],['off','關閉']];
 const rate={master:0,haze:0,speed:.25,vjSpeed:.25,vjEnergy:0};
 for(const k of Object.keys(ArenaLD.banks))rate[k]=0;
 const arenaKeys=['hall','accent','gobo','fan',...Object.keys(ArenaLD.banks)];
 const standard=['wall','light','typeStyle'];
 const timed=['ld','motion','section','sweep','laser','blinder','cryo','spark','confetti','hall','accent','fan'];
 const ice=v=>v==='iceLattice'||v==='emeraldBlades';
 const pulse=(k,v)=>k==='accent'?v!=='off':k==='ld'?v==='strobeFreeze':Object.hasOwn(flashes,k)&&v==='on';
 const seconds=(k,v)=>k==='accent'?Math.max(.26,track.beat||.5)*(v==='lift'?4.4:1.94):
   k==='ld'?LiveStageDefaults.lighting.library.freezeDuration:k==='blinder'?.646:stageBurstSeconds(k);
 const empty=Object.freeze({});
 let live=empty,version=0,cached=null,cameraScene,choices=[],bank=null,bankInitial=[];
 const scene=()=>track.world.scene;
 function cameras(){
   if(cameraScene!==scene()){
     choices=window.ProCamera?.choices()||[];
     if(window.ProCamera)cameraScene=scene()
   }
   return choices
 }
 const zoneKey=(i,name=scene())=>'zone_'+name+'_'+i;
 function supported(k,v){
   if(arenaKeys.includes(k))return (!quickTweaks.lessFx||v==='off')&&ArenaLD.supports(scene(),k,v);
   if(k==='solo')return typeof v==='string'&&v.startsWith('zone_'+scene()+'_');
   if(k==='motion')return cameras().some(([id])=>v===id);
   if(k.startsWith('zone_'))return k.startsWith('zone_'+scene()+'_')&&Number.isFinite(v)&&v>=0&&v<=1;
   if(Object.hasOwn(rate,k)){
     if(!Number.isFinite(v)||v<rate[k]||v>2)return false
   }else if(k==='palette')return LiveLighting.supports(scene(),k,v);
   else if(!Object.hasOwn(catalog,k)||!catalog[k].some(([id])=>id===v))return false;
   if(k==='typeStyle')return !track.musicOnly&&VALID_LYRIC_TYPES.has(v)&&!(scene()==='studio'&&v==='stage');
   if(scene()==='studio')return false;
   if(k==='light')return true;
   if(quickTweaks.lessFx&&!['palette','master','haze'].includes(k)&&v!=='off')return false;
   if(k==='cryo'||k==='spark')return !!downstagePorts[scene()];
   if(['wall','vjSpeed','vjEnergy','fog','dust','confetti'].includes(k))return true;
   return LiveLighting.supports?.(scene(),k,v)??true
 }
 function filtered(data){
   const out={};
   for(const [k,v] of Object.entries(data||{}))if(supported(k,v))out[k]=v;
   return out
 }
 function replace(next){
   live=next;version++;cached=null;invalidate()
 }
 function release(){if(live!==empty)replace(empty)}
 function solo(key){
   if(live.solo===key)drop('solo');else set('solo',key)
 }
 function drop(...keys){
   if(!keys.some(k=>Object.hasOwn(live,k)))return;
   const next={...live};
   for(const k of keys){delete next[k];delete next[k+'Start']}
   replace(next)
 }
 // Respect the original single-hit cooldown across the automatic score,
 // saved cues and manual pads. Sliders, redraws and previews spend no hits.
 let lastBlinder=-Infinity,lastFreeze=-Infinity,manualHits=[];
 function freezeFits(at,s,save=false){
   const cfg=LiveStageDefaults.lighting.library;
   const hits=(LiveLighting.timeline()?.events||[]).filter(e=>e.effect==='strobeFreeze').map(e=>e.start);
   for(const shot of plan)if(shot!==s&&shot.cueEdit?.show?.ld==='strobeFreeze')hits.push(shot.start);
   if(!save)hits.push(...manualHits.filter(t=>!hits.some(h=>Math.abs(t-h)<.01)));
   return hits.length<cfg.freezeLimit&&hits.every(t=>Math.abs(at-t)>=cfg.freezeCooldown)
 }
 function set(key,value,t=audio.currentTime){
   if(session.play)return;
   if(value==null){drop(key);return}
   if(!supported(key,value))return;
   if(key==='motion')window.TalkCamera?.cancel();
   const now=nowSec();
   if(key==='ld'&&value==='strobeFreeze'){
     if(now-lastFreeze<2||!freezeFits(t,null)){
       const cfg=LiveStageDefaults.lighting.library;
       notice('白光頓點每曲最多 '+cfg.freezeLimit+' 次，需間隔 '+cfg.freezeCooldown+' 秒，含自動編排');return
     }
     lastFreeze=now;manualHits.push(t)
   }
   if(key==='blinder'&&value==='on'){
     if(now-lastBlinder<2){notice('請稍候再觸發冷藍強光');return}
     lastBlinder=now
   }
   const next={...live},s=plan[atShot(t)];
   if(key==='ld'||key==='laser'||key.startsWith('zone_')||arenaKeys.includes(key))delete next.solo;
   if(key==='fan'){delete next.laser;delete next.laserStart}
   if(key==='laser'||key==='ld'&&ice(value)){delete next.fan;delete next.fanStart}
   const oldLd=next.ld||s.cueEdit?.show?.ld;
   if(key==='ld'&&ice(value)){
     delete next.laser;delete next.laserStart
   }
   if(key==='typeStyle'&&value==='stage')next.wall='text';
   if(key==='typeStyle'&&value==='mask')notice('字形遮罩在轉場時顯示，可在切換台選「字形」再按 AUTO');
   if(key==='wall'&&value!=='text'&&next.typeStyle==='stage')delete next.typeStyle;
   if((['laser','fan'].includes(key)&&ice(oldLd))||((key==='section'||key==='sweep')&&oldLd&&
     !['rippleChase','checkerBeat','layerBuild','off'].includes(oldLd))){
     next.ld='off';next.ldStart=t
   }
   next[key]=value;
   if(timed.includes(key))next[key+'Start']=t;
   replace(next)
 }
 function tick(t){
   if(session.play||live===empty)return;
   for(const k of timed)if(live[k]!=null){
     const start=live[k+'Start'];
     const tail=(k==='ld'&&['warmOutro','magentaOutro'].includes(live[k]))||(k==='section'&&live[k]==='outro');
     if(k==='motion'&&live.motion==='crashPush'){
       const {min,max}=directorRuleFor('outro').crashPush;
       if(t>=start+clamp(track.beat*4,min,max)){drop(k);continue}
     }
     if(tail&&t>=start+Math.max(.26,track.beat||.5)*16)drop(k);
     else if(pulse(k,live[k])&&(t>=start+seconds(k,live[k])||t<start-.08))drop(k);
     else if(t<start-.08)replace({...live,[k+'Start']:t})
   }
 }
 function read(s,t){
   const preview=s?.scoreOnly;
   const play=preview?null:session.play,raw=preview?empty:play?play.show||empty:live;
   const q=s?.cueEdit?.show;
   if(!q&&raw===empty)return empty;
   const delta=play?.delta||0,paused=audio.paused;
   if(cached?.t===t&&cached.s===s&&cached.q===q&&cached.raw===raw&&cached.paused===paused&&
      cached.scene===scene()&&cached.less===quickTweaks.lessFx&&cached.delta===delta)return cached.out;
   const out=filtered(q);
   for(const key of timed)if(out[key]!=null){
     out[key+'Start']=s.start;
     out[key+'End']=s.end;
     if(pulse(key,out[key])&&t>=s.start+seconds(key,out[key]))delete out[key]
   }
   for(const [key,v] of Object.entries(raw)){
     if(key.endsWith('Start')||!supported(key,v))continue;
     if(timed.includes(key)){
       let start=(raw[key+'Start']??t)+delta;
       if(pulse(key,v)){
         if(t>=start+seconds(key,v)||t<start-.08)continue;
         if(paused&&Math.abs(t-start)<.05)start=t-(key==='accent'?seconds(key,v)*.24:flashes[key])
       }
       out[key+'Start']=start;delete out[key+'End']
     }
     out[key]=v
   }
   if(ice(out.ld)&&ice(raw.ld)){delete out.laser;delete out.fan}
   if(raw.fan)delete out.laser;
   if(raw.laser)delete out.fan;
   // Soloing a lamp bank also blanks the independent laser sources and
   // releases blackout effects. A single fader alone is never a solo.
   if(out.solo){
     out.ld='off';out.laser='off';out.blinder='off';
     for(let i=0;i<(scenery?.userData.lampGains?.length||0);i++)out[zoneKey(i)]=+(out.solo===zoneKey(i))
   }
   if(!out.ld&&(out.section||out.sweep&&out.sweep!=='off'))out.ld='off';
   cached={t,s,q,raw,paused,scene:scene(),less:quickTweaks.lessFx,delta,out};
   return out
 }
 // Zero is a real blackout on a circuit. Never write over an unrelated
 // operator's faders on frames where the console doesn't own the bank.
 function applyBanks(group,s,t){
   const levels=group?.userData?.lampGains;
   if(!levels)return;
   const patch=read(s,t);
   if(!bank&&!Object.keys(patch).some(k=>k.startsWith('zone_')))return;
   if(bank!==levels){bank=levels;bankInitial=Array.from(levels)}
   let active=false;
   for(let i=0;i<levels.length;i++){
     const v=patch[zoneKey(i)];
     if(v!=null)active=true;
     levels[i]=v??bankInitial[i]
   }
   if(!active)bank=null
 }
 // Keep track of the fields shared with the timeline, so removing this
 // console's edits also restores the old values (unless edited elsewhere).
 function authored(edit){
   return !!(edit?.show||standard.some(k=>edit?.showBase?.[k]?.value===edit?.[k]&&edit?.[k]!=null))
 }
 function store(clear=false){
   const t=audio.currentTime,i=atShot(t),s=plan[i];
   if(session.play||s.cueEdit?.locked){notice('請先結束回放或解鎖這一鏡');return}
   const q={...s.cueEdit},patch=filtered(live);
   delete patch.solo;
   if(clear){
     for(const k of standard){
       const entry=q.showBase?.[k];
       if(entry&&entry.value===q[k]){
         if(entry.before==null)delete q[k];else q[k]=entry.before
       }
     }
     delete q.showBase;
     delete q.show
   }else{
     if(!Object.keys(patch).length)return;
     if(patch.ld==='strobeFreeze'&&!freezeFits(s.start,s,true)){notice('本鏡起點與其他白光頓點太接近');return}
     if(patch.motion)window.ProCamera?.restore?.();
     for(const k of standard)if(patch[k]!=null){
       const old=q.showBase?.[k],before=old&&old.value===q[k]?old.before:q[k];
       q.showBase={...q.showBase,[k]:{value:patch[k],before}};
       q[k]=patch[k];delete patch[k]
     }
     const merged={...q.show,...patch};
     if(ice(patch.ld)){delete merged.laser;delete merged.fan}
     if(patch.fan)delete merged.laser;
     if(patch.laser)delete merged.fan;
     if(Object.keys(merged).length)q.show=merged
   }
   // Only replace the effective anchor if a slower cut rate grouped cues.
   const anchor=[...cuesByTime.keys()].filter(a=>a>=s.start-.001&&a<s.end-.001).sort((a,b)=>b-a)[0]??s.start;
   if(Object.keys(q).length)cuesByTime.set(anchor,q);else cuesByTime.delete(anchor);
   release();saveScore();plan=schedule();paintCues();invalidate();
   notice(clear?'已移除本鏡的演出設定':'已寫入第 '+(i+1)+' 鏡，從鏡頭起點觸發')
 }
 function memory(){
   const data=filtered(live);
   delete data.solo;
   for(const key of Object.keys(data))if(pulse(key,data[key]))delete data[key];
   return data
 }
 function recall(data){
   const values=filtered(data);
   for(const key of timed)if(values[key]!=null){
     if(pulse(key,values[key]))delete values[key];
     else values[key+'Start']=audio.currentTime
   }
   replace(values)
 }
 return {catalog,titles,rate,arenaKeys,zoneKey,read,applyBanks,supported,set,drop,release,solo,tick,store,memory,recall,cameras,authored,
   releaseMotion:()=>drop('motion'),snapshot:()=>({...live}),get version(){return version},get active(){return Object.keys(live).length>0}}
})();
