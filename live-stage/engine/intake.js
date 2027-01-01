'use strict';
// Public entry for a host player. All times in the timed lyrics are ms, beats and total duration are seconds.
// Each call is independent. No disk lookup, song name routing, editor state or saved camera paths.
function makePlan({meta={},lyrics=[],beatmap,settings={}}){
 if(!beatmap?.energy?.length||!Number.isFinite(beatmap.duration)||beatmap.duration<2||beatmap.duration>86400)throw Error('需要至少兩秒的音樂分析');
 const {duration}=beatmap;
 const label=x=>String(x||'').normalize('NFC').replace(/[\u0000-\u001f]/g,' ').replace(/(?!\p{Script=Han})[\u{10000}-\u{10ffff}]/gu,'').trim();
 // Match the minimum usable pulse period in meter.js before allocating a grid.
 const bpm=Number.isFinite(beatmap.bpm)&&beatmap.bpm>=1&&beatmap.bpm<1200?beatmap.bpm:110;
 const grid=beatmap.beats?.length>1?Array.from(beatmap.beats):[];
 const period=grid.length?(grid.at(-1)-grid[0])/(grid.length-1):0;
 const valid=Number.isFinite(period)&&period>.05&&period<=duration&&
   grid.every((t,i)=>Number.isFinite(t)&&(!i||t>grid[i-1]));
 const beats=valid?grid:Array.from({length:Math.ceil(duration*bpm/60)},(_,i)=>i*60/bpm);
 const energyRate=Number.isFinite(beatmap.energyRate)&&beatmap.energyRate>0?beatmap.energyRate:50;
 const audio={ok:true,bpm,beats,energyRate,energy:Array.from(beatmap.energy,n=>Number.isFinite(n)?Math.round(bounded(n,0,255)):0),duration};
 const ordered=lyrics.map(l=>({ms:Number(l.ms??l.time),d:Number(l.d??l.duration)||0,text:label(l.text),w:l.w||(l.words||[]).map(w=>[label(w.text),Number(w.start)||0,Number(w.duration)||0])})).filter(l=>Number.isFinite(l.ms)&&l.ms>=0&&l.ms<duration*1000-150&&l.text)
 .sort((a,b)=>a.ms-b.ms);
 const rows=[];
 for(const row of ordered)if(/[^\p{Cf}\p{M}\s]/u.test(row.text)&&(!rows.length||row.ms-rows.at(-1).ms>=150))rows.push(row);
 const musicOnly=!rows.length;
 if(musicOnly){
   // Scheduling ticks only. The renderer never shows these as lyrics.
   let stride=bounded(8*60/bpm,2.4,6);
   for(let t=0;t<duration-.21;t+=stride)rows.push({ms:Math.round(t*1000),text:'·'.repeat(1+Math.floor(7*(audio.energy[Math.floor(t*audio.energyRate)]||0)/256)),w:[],d:Math.round(stride*1000)});
 }
 const input={meta:{title:label(meta.title),artist:label(meta.artist),filename:meta.filename||'',id:meta.id||'local-track',duration},audio,lyrics:rows};
 const options=preferences(settings),chosen=choosePulse(audio,musicOnly?[]:rows,options.meter);
 const p=direct({...input,audio:chosen,original:audio,options});p.musicOnly=musicOnly;p.source={meta:input.meta,lyrics:musicOnly?[]:rows,beatmap:audio};
 // A host may supply a normalized envelope without a sample rate. Keep its
 // fractions for drawing only, without amplifying byte-valued silence.
 const samples=beatmap.energy;
 if(samples.some(v=>v>0&&v<1)&&samples.every(v=>Number.isFinite(v)&&v>=0&&v<=1)){
   p.waveform={energy:samples,energyRate:Number.isFinite(beatmap.energyRate)&&beatmap.energyRate>0?energyRate:samples.length/duration};
 }
 if(musicOnly){p.cues.forEach(c=>c[2]='');p.layouts=[]}
 return p;
}
function parseText(text){
 const clean=text.replace(/^\uFEFF/,'').trim();
 let rows=[];
 if(/^[\[{]/.test(clean)&&/^\s*[\[{]\s*[{"]/.test(clean)){
   const data=JSON.parse(clean);rows=Array.isArray(data)?data:data.parsedLyrics||data.lines||data.lyrics;
   if(!Array.isArray(rows))throw Error('找不到逐行時間軸');
 }else{
   const offset=+(clean.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1]||0);
   for(const raw of clean.split(/\r?\n/)){
    const re=/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
    const line=raw.replace(re,'').replace(/<\d+:\d+(?:[.:]\d+)?>/g,'').trim();
    if(!line)continue;
    for(let m of raw.matchAll(re))rows.push({time:Math.max(0,+m[1]*60000+(+m[2])*1000+Number((m[3]||'').padEnd(3,'0'))-offset),text:line})
   }
 }
 if(!rows.length)throw Error('讀不到同步歌詞，請改用含 [00:01.00] 的 LRC 或聲嶼逐行 JSON');
 return rows
}
globalThis.LivePV=Object.freeze({plan:makePlan,parseText,at:motionAt});
async function loadLocal(){
 const dlg=$('importer'),sound=$('musicFile'),lrc=$('lyricFile'),msg=$('feedback'),go=$('generate');
 $('load').hidden=true;dlg.showModal();
 const back=()=>location.replace(location.pathname);
 dlg.oncancel=back;$('back').onclick=back;
 dlg.ondragover=e=>e.preventDefault();dlg.ondrop=e=>{
   e.preventDefault();
   for(const file of e.dataTransfer.files){
     let dest=/\.(lrc|json|txt)$/i.test(file.name)?lrc:sound;
     const dt=new DataTransfer();dt.items.add(file);dest.files=dt.files;
   }
 };
 return new Promise(resolve=>{
   go.onclick=async()=>{
    const f=sound.files[0],l=lrc.files[0];
    if(!f){msg.textContent='請先選擇音檔';return}
    go.disabled=true;
    try{
     msg.textContent='正在分析節拍、歌詞和鏡頭…';
     const lyrics=l?parseText(await l.text()):[];
     const {bpm,beats,energy,energyRate,duration}=await J.analyzeAudio(f);
     const beatmap={bpm,beats,energyRate,duration,energy:Array.from(energy,x=>x*255)};
     const p=makePlan({lyrics,beatmap,settings:settingsFromPage(),meta:{title:'',artist:''}});
     p.meta.title=f.name.replace(/\.[^/.]+$/,'');
     p.meta.url=URL.createObjectURL(f);addEventListener('pagehide',()=>URL.revokeObjectURL(p.meta.url),{once:true});
     const item=new Option(p.meta.title,'userfile',true,true);menu.add(item,0);item.selected=true;
     dlg.close();$('load').hidden=false;resolve(p)
    }catch(e){msg.textContent='無法載入。'+e.message;go.disabled=false}
   }
 })
}
