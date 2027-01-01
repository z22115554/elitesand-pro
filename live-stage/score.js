'use strict';
const typeChoices=[['auto','自動編排'],['side','留白排版'],['sideWide','寬景低位留白'],['sideStrong','寬景中位留白'],['solo','文字主畫面'],['mark','巨型後景字'],['pulse','關鍵字推近'],['orbit','環繞字帶'],['echo','上句殘影'],['fly','前景穿越'],['mask','字形轉場'],['stage','螢幕合演'],['gleam','光筆掃字'],['peel','立體翻頁'],['slats','交錯百葉'],['print','雙色套印'],['relay','上下句接唱'],['tide','波紋字浪'],['sub','只留字幕'],...spatialChoices];
const wallChoices=[['auto','跟隨演出'],['off','關閉'],['text','歌詞 PV'],['live','人物特寫'],['feed','指定機位'],['silk','VJ · 流光'],['tunnel','VJ · 星門'],['bars','VJ · 音浪'],
 ['eclipseVortex','VJ · 星雲漩渦'],['shutterGrid','VJ · 幾何光柵'],['monolithText','VJ · 巨幅字牆'],['radialSunburst','VJ · 放射光帶'],['kaleidoPrism','VJ · 稜鏡萬花筒'],['starfieldWarp','VJ · 星軌躍遷']];
const lightChoices=[['auto','跟隨段落'],['venue','原舞台'],['blue','冷色月光'],['warm','暖色聚光'],['violet','紫色逆光'],['show','節奏追光']];
const blendChoices=[['auto','依段落合成'],['normal','原色疊加'],['screen','濾色曝光'],['mist','柔邊局部'],['duo','雙色光影']];
const sectionName={intro:'前奏',verse:'主歌',pre:'預副歌',pre_chorus:'預副歌',prechorus:'預副歌',chorus:'副歌',ochisabi:'落副歌',interlude:'間奏',bridge:'橋段',outro:'尾奏'};
const cuesByTime=new Map();
let cueKey,liveLook=null;
function loadScore(){
 cueKey='livepv.switcher.show.'+encodeURIComponent(track.meta.id+'-'+track.meta.title+'-'+track.meta.duration);
 if(params.has('demo'))return;
 try{
   for(const [t,x] of JSON.parse(localStorage.getItem(cueKey)||'[]')){
      if(!Number.isFinite(t)||t<0||t>=track.meta.duration||!x)continue;
      if(x.cam!=null&&!channels.includes(x.cam))delete x.cam;
      for(const cue of [x,x.lockedOriginal]){
         if(cue?.typeStyle&&!VALID_LYRIC_TYPES.has(cue.typeStyle))delete cue.typeStyle
      }
      cuesByTime.set(t,x)
   }
 }catch{cuesByTime.clear()}
}
function saveScore(){
 if(params.has('demo'))return;
 try{localStorage.setItem(cueKey,JSON.stringify([...cuesByTime]))}catch{notice('本機無法儲存這首歌的 Cue')}
}
function editFor(a,b){
 // Timestamp anchors survive re-timing. More recent cues in a combined shot take priority.
 let result=null,last=-1;
 for(const [t,edit] of cuesByTime)if(t>=a-.001&&t<b-.001&&t>last){result=edit;last=t}
 return result
}
function remapShowCams(i=null){
 // Removing one numbered camera leaves the surviving cameras' live motions
 // intact. Replacing the full bank still discards all temporary overrides.
 const frozen=i==null?[]:[...busRig];
 busRig.clear();
 for(const [id,rig] of frozen){
   const next=id>i?id-1:id;
   if(id!==i&&channels.includes(next))busRig.set(next,rig)
 }
 bus.autoSrc=opts.keySrc;
 for(const raw of cuesByTime.values())for(const edit of [raw,raw.lockedOriginal].filter(Boolean)){
   for(const field of ['cam','keySrc']){
     if(i!=null&&edit[field]===i)delete edit[field];
     if(i!=null&&edit[field]>i)edit[field]--;
     if(!channels.includes(edit[field]))delete edit[field]
   }
 }
 if(!globalThis.VenueChange?.afterBuild?.(saveScore))saveScore()
}
const macros=[
 ['靜謐主歌','side','off','blue'],['暖光流影','gleam','silk','warm'],['副歌大字','mark','off','show'],
 ['文字主秀','solo','off','violet'],['舞台特寫','side','live','warm'],['光束間奏','slats','tunnel','show']
];
function setMacro(k){
 liveLook=k==null?null:macros[k];
 // A later selection, even of the same look, belongs to the operator again.
 setMacro.activation=liveLook?{}:null;
 for(const [i,b] of Array.from($('looks').children).entries())press(b,i===k);
 invalidate()
}
function sceneIntent(t,s=plan[atShot(t)],i=plan.indexOf(s),live=liveLook){
 if(session.play?.shot&&arguments.length===1)s=session.play.shot;
 const sec=s.section,edit=s.cueEdit;
 const patch=live===null&&arguments.length>3?null:globalThis.ProShow?.read(s,t);
 const chorus=sec==='chorus',end=track.hooks.at(-1)?.start??Infinity,final=chorus&&t>=end-.2;
 const instrumental=['intro','interlude','outro'].includes(sec);
 const requested=patch?.typeStyle||live?.[1]||edit?.typeStyle||opts.typeStyle;
 const fc=VALID_LYRIC_TYPES.has(requested)?requested:'auto';
 const wc=patch?.wall||live?.[2]||edit?.wall||opts.wall;
 const lc=patch?.light||live?.[3]||edit?.light||opts.light;
 const phrases=track.phrases,phrase=phrases[phrases.findLastIndex(p=>p.start<=t+.16)];
 const active=!track.musicOnly&&phrase&&t<phrase.end+.38;
 const frame=roleAt(s.rig,s.start+(s.end-s.start)*.46);
 const far=frame==='vistas'||frame==='figures';
 const serial=(track.world.seed>>>0)%31+i;
 const saved=edit?.show?.ldTrack;
 const style=saved?.scene===track.world.scene&&opts.fx&&!quickTweaks.lessFx&&saved.visual||storyLook(s,i,frame);
 let type=fc==='auto'?style.type:fc;
 const height=fc==='sideWide'?695:fc==='sideStrong'?435:undefined;
 if(height)type='side';
 let wall=wc==='auto'?(showHasWall?(style.wall==='off'?'silk':style.wall):'off'):wc;
 if(wc==='auto'&&fc!=='auto'&&['mark','orbit','solo','mask',...spatialLetters].includes(type))wall=showHasWall?'silk':'off';
 if(wc==='auto'&&type==='stage')wall=showHasWall?'text':'off';
 if(wall==='off'&&type==='stage')type='side';
 if(fc==='stage'&&wc==='auto')wall=showHasWall?'text':'off';
 if(fc==='stage'&&wc!=='auto'&&wc!=='text')type='side';
 if(fc==='auto'&&['text','live','feed'].includes(wall)&&['solo','mark','orbit'].includes(type))type='gleam';
 if(wall==='text'&&!active)wall=showHasWall?'silk':'off';
 if(track.musicOnly)type='sub';
 if(track.world.scene==='studio'){if(fc==='auto')type='sub';wall='off'}
 const light=lc!=='auto'?lc:s.light||style.light;
 const blend=opts.keyBlend==='auto'?'normal':opts.keyBlend;
 const intensity=lightAtTime(t,s,i,light);
 const insetY=type==='side'?(height??(fc==='auto'?style.insetY:undefined)):undefined;
 return {type,light,intensity,wall,blend,active,phrase,sec,chorus,final,fc,wc,serial,shot:s,i,insetY}
}
function paintCues(reuse=false){
 const old=$('marks'),duration=track.meta.duration;
 const look=s=>s.cueEdit?'set':s.key?'key':'';
 // Opacity and desk mode can reuse marks. A new song, cue or replaced strip
 // must still work even when the most recent full repaint hasn't run yet.
 if(reuse===true&&old._cueDuration===duration&&old.children.length===plan.length&&
    plan.every((s,i)=>old.children[i]._cueStart===s.start&&old.children[i].className===look(s)))return;
 old.replaceChildren();old._cueDuration=duration;
 for(const [i,s] of plan.entries()){
   const m=el('span');m._cueStart=s.start;m.style.left=100*s.start/duration+'%';
   m.className=look(s);old.append(m)
 }
}
let selectedShot=0;
function chooseCue(i,jump=true){
 print('result','');selectedShot=clamp(i,0,plan.length-1);const s=plan[selectedShot];
 const q=s.cueEdit;
 for(const k of ['cam','typeStyle','light','wall','transition','key','atmosphere'])$('q-'+k).value=q?.[k]??'';
 // Picking a Cue edits its shot. Only the standalone clock can audition it here.
 if(jump&&!window.StageHost?.active){audio.currentTime=s.start+Math.min(.9,(s.end-s.start)*.42);setMacro(null);release()}
 $('removeCue').disabled=!q;
 if($('showCue'))$('showCue').textContent=globalThis.ProShow?.authored(q)?'燈控與運鏡 · 已寫入':'燈控與運鏡';
 const take=window.ProShow?.cameras().find(([k])=>k===q?.show?.motion)?.[1];
 $('shotInfo').textContent=fmt(s.start)+' – '+fmt(s.end)+'　'+(sectionName[s.section]||s.section)+'　CAM '+(s.id+1)+' · '+(take||((motionNames[s.rig.choice]||s.rig.name)+' · '+motionLabel(s.rig)));
 for(const [j,b] of Array.from($('shotList').children).entries())press(b,j===selectedShot);
 if(!$('textSheet').hidden)selectLineAt(audio.currentTime);
 $('shotList').children[selectedShot]?.scrollIntoView({block:'nearest',inline:'center'})
}
function listCues(){
 const list=$('shotList');list.replaceChildren();delete list.dataset.live;
 for(const [i,s] of plan.entries()){
   const b=el('button');
   const label=sectionName[s.section]||s.section;
   b.append(el('small',fmt(s.start)),el('strong','CAM '+(s.id+1)),el('span',label+(s.key?' · KEY':'')));
   if(s.cueEdit)b.classList.add('authored');
   b.onclick=()=>chooseCue(i);
   list.append(b)
 }
}
function commitCue(clear=false){
 if(plan[selectedShot]?.cueEdit?.locked){print('result','此鏡已鎖定，請先在時間軸解鎖');return}
 const s=plan[selectedShot],edit=clear?{}:{...s.cueEdit};
 if(!clear)for(const k of ['cam','typeStyle','light','wall','transition','key','atmosphere']){
   const v=$('q-'+k).value;delete edit[k];if(v)edit[k]=k==='cam'?+v:v
 }
 if(edit.transition!==s.cueEdit?.transition){
   if(!edit.transition||edit.transition==='cut'||!edit.seconds)delete edit.seconds;
   if(edit.direction){edit.direction={...edit.direction};delete edit.direction.studioWipe}
 }
 if(edit.direction?.onlyMove&&(edit.transition!==s.cueEdit.transition||edit.key!==s.cueEdit.key)){
   edit.direction={...edit.direction};delete edit.direction.onlyMove
 }
 if(edit.cam!==s.cueEdit?.cam){
   delete edit.lockedRig;delete edit.direction;
   if(edit.cam!=null&&edit.show?.motion){
     edit.show={...edit.show};delete edit.show.motion;delete edit.show.cameraTake;
     if(!Object.keys(edit.show).length)delete edit.show
   }
 }
 // A slower cut rate can group authored Cues. Write at editFor's effective
 // anchor; only a clear (including an empty form) resets the whole shot.
 const write=Object.keys(edit).length>0;
 let anchor=null;
 for(const t of cuesByTime.keys())if(t>=s.start-.001&&t<s.end-.001){
   if(write)anchor=anchor==null?t:Math.max(anchor,t);
   else cuesByTime.delete(t)
 }
 if(write)cuesByTime.set(anchor??s.start,edit);
 saveScore();plan=schedule();paintCues();listCues();chooseCue(selectedShot);
 print('result',edit.key==='on'&&!plan[selectedShot].key?'需全身主鏡及半身疊影，本鏡已略過':clear?'已恢復這一鏡的自動編排':'已套用至這首歌');
 invalidate()
}
function initScore(){
 setupLinePanel();
 for(const [k,items] of Object.entries({typeStyle:typeChoices,wall:wallChoices,light:lightChoices,
   atmosphere:fields.find(f=>f[0]==='atmosphere')[2],
   transition:[['cut','CUT'],['glyph','字形遮罩'],...Object.entries(transitions)],key:[['on','要求配對'],['off','關閉']]})){
   fill($('q-'+k),[['','依全局設定'],...items]);
 }
 for(const [i,[title]] of macros.entries()){
   const b=el('button',title);b.onclick=()=>setMacro(macros[i]===liveLook?null:i);$('looks').append(b)
 }
 on('score',()=>{
   fill($('q-cam'),[['','自動機位'],...channels.map(c=>[c,camLabel(c)])]);
   switchSheet(false);$('scoring').showModal();listCues();chooseCue(atShot(audio.currentTime),false);
   print('result','');invalidate()
 });
 on('clearLook',()=>setMacro(null));on('saveCue',()=>commitCue());on('removeCue',()=>commitCue(true));
 on('cuePlay',playPause);on('cueCurrent',()=>chooseCue(atShot(audio.currentTime),false));
 $('cueSeek').max=track.meta.duration;
 $('cueSeek').oninput=()=>{audio.currentTime=+$('cueSeek').value;chooseCue(atShot(audio.currentTime),false);invalidate()};
 on('prevCue',()=>chooseCue(selectedShot-1));on('nextCue',()=>chooseCue(selectedShot+1));
 for(const k of liveFieldKeys){
   const list=fields.find(f=>f[0]===k)[2],node=$('live-'+k);
   fill(node,list);node.onchange=()=>pref(k,k==='fx'?+node.value:node.value)
 }
 $('wallSrc').onchange=e=>{opts.wallSrc=+e.target.value;pref('wall','feed')};
}
function scoreMonitor(t){
 if(!$('scoring').open)return;
 if(!$('textSheet').hidden)previewLine(t);
 const c=$('scoreView').getContext('2d');blit(c,pg.canvas);
 print('cuePlay',audio.paused?'播放':'暫停');print('scoreTime',fmt(t));$('cueSeek').value=t;
 const i=atShot(t);if($('shotList').dataset.live!==String(i)){
   for(const [j,b] of Array.from($('shotList').children).entries())b.classList.toggle('current',i===j);
   $('shotList').dataset.live=i
 }
 const pick=(list,k)=>list.find(x=>x[0]===k)?.[1]||'';
 print('lookState',(liveLook?liveLook[0]+'　·　':'')+[pick(typeChoices,frameLook.type),pick(wallChoices,frameLook.wall),pick(lightChoices,frameLook.light)].join('　／　'))
}
