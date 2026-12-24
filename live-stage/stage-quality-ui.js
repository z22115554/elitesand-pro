'use strict';
// Controls and warnings for venues listed in StageQuality.heavy. Everything
// here is desk DOM: nothing is ever drawn on the programme picture.
globalThis.StageQualityUI=(()=>{
 const idle={sync(){},frame(){}};
 if(typeof document==='undefined'||document.body?.dataset.obs==='1'||new URLSearchParams(location.search).get('obs')==='1')return idle;
 const Q=globalThis.StageQuality;
 const parts={},segs=[];
 let shown=null,built=false,quiet=false;
 const modes=[['full','精緻'],['performance','高效能']];
 const about={full:'即時鏡面倒影，完整的水晶、花瓣與細部雕花。需要較好的顯示卡。',
   performance:'關閉鏡面倒影，減少水晶、花瓣與雕花。場景構圖、燈光和段落變化都保留。'};
 function choose(mode){
   Q.set({mode,seen:true});hide();
   notice(mode==='full'?'已切換為精緻畫質':'已切換為高效能模式')
 }
 function seg(){
   const box=el('div',undefined,'seg');box.setAttribute('role','group');box.setAttribute('aria-label','舞台畫質');
   for(const [mode,label] of modes){
     const b=el('button',label);b.type='button';b.dataset.mode=mode;
     b.onclick=()=>{if(Q.state.mode!==mode)choose(mode)};box.append(b)
   }
   segs.push(box);return box
 }
 function more(text='畫質細項'){
   const b=el('button',text,'link qualityMore');b.type='button';b.onclick=open;return b
 }
 function check(id,title,detail){
   const label=el('label',undefined,'qualityCheck'),input=el('input'),copy=el('span');
   input.type='checkbox';input.id='quality-'+id;input.onchange=()=>Q.set({[id]:input.checked});
   copy.append(el('b',title),el('small',detail));label.append(input,copy);
   parts[id]=input;return label
 }
 function build(){
   if(built)return;
   built=true;
   const box=parts.box=el('dialog');box.id='qualityBox';box.setAttribute('aria-labelledby','qualityTitle');
   const head=el('div',undefined,'heading'),title=el('h2','舞台畫質'),shut=el('button','關閉');
   title.id='qualityTitle';shut.type='button';shut.onclick=()=>box.close();head.append(title,shut);
   parts.about=el('p');
   box.append(head,seg(),parts.about,
     check('mirror','鏡面倒影','地板即時映出整座舞台，最吃效能的一項。'),
     check('crystals','完整水晶與金箔','關閉後保留約三分之一。'),
     check('auto','變慢時自動切到高效能','連續幾秒跟不上時直接切換，不再詢問。'),
     el('small','設定存在這台電腦，不會寫進演出風格或影響別的舞台。','qualityFoot'));
   box.addEventListener('click',e=>{if(e.target===box)box.close()});
   document.body.append(box);

   const row=parts.row=el('div',undefined,'field');row.id='qualityRow';
   const name=el('span','舞台畫質','toneLabel');name.append(more());row.append(name,seg());
   const drawer=$('fullBasicDetails')||$('basics');drawer.before(row);

   const pro=parts.pro=el('button','畫質');pro.type='button';pro.id='qualityPro';
   pro.title='舞台畫質與高效能模式';pro.onclick=open;$('perf').before(pro);

   const note=parts.note=el('section');note.id='qualityNote';note.setAttribute('role','status');note.hidden=true;
   parts.text=el('p');parts.keep=el('button');parts.keep.type='button';
   parts.swap=el('button','切換高效能','primary');parts.swap.type='button';parts.swap.onclick=()=>choose('performance');
   parts.keep.onclick=()=>{if(note.dataset.kind==='slow')quiet=true;Q.set({seen:true});hide()};
   const acts=el('div');acts.append(parts.keep,more(),parts.swap);note.append(parts.text,acts);
   document.body.append(note);
   Q.watch(paint);paint()
 }
 function open(){build();paint();if(!parts.box.open)parts.box.showModal()}
 function hide(){if(built)parts.note.hidden=true}
 function show(kind,text,keep){
   parts.note.dataset.kind=kind;parts.text.textContent=text;parts.keep.textContent=keep;parts.note.hidden=false
 }
 function paint(){
   if(!built)return;
   const {state}=Q,full=state.mode==='full';
   for(const box of segs)for(const b of box.children)press(b,b.dataset.mode===state.mode);
   parts.about.textContent=about[state.mode];
   for(const id of ['mirror','crystals','auto']){parts[id].checked=state[id];parts[id].disabled=!full}
   parts.pro.textContent=full?'畫質 · 精緻':'畫質 · 高效能';
   if(!full)hide();
   if(typeof invalidate==='function')invalidate()
 }
 // Cheap enough for every readout: only a venue change touches the DOM.
 function sync(){
   if(!window.ready)return;
   const scene=typeof track!=='undefined'?track?.world?.scene:null;
   if(scene===shown)return;
   shown=scene;
   const heavy=Q.heavy.has(scene);
   if(!built&&!heavy)return;
   build();parts.row.hidden=parts.pro.hidden=!heavy;
   hide();
   if(heavy&&!Q.state.seen&&Q.state.mode==='full')
     show('first','「'+places[scene]+'」是最精緻的舞台，比其他舞台更吃顯示卡。開播前先播一段副歌，不順就用高效能模式。','維持精緻')
 }
 function frame(now,playing,target){
   const rate=Q.frame(now,playing,target);
   if(rate==null||!built)return;
   if(Q.state.auto){
     Q.set({mode:'performance'});notice('畫面變慢，已自動切換為高效能模式');return
   }
   if(!quiet)show('slow','畫面跟不上，目前約 '+rate+' FPS（目標 '+target+'）。切換高效能可減輕顯示卡負擔。','先不要')
 }
 addEventListener('stage-ready',sync,{once:true});
 return {sync,frame,open}
})();
