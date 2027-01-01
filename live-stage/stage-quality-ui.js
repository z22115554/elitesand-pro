'use strict';
// Controls and warnings for StageQuality. Everything here is desk DOM: nothing is
// ever drawn on the programme picture.
globalThis.StageQualityUI=(()=>{
 const idle={sync(){},frame(){}};
 if(typeof document==='undefined'||document.body?.dataset.obs==='1'||new URLSearchParams(location.search).get('obs')==='1')return idle;
 const Q=globalThis.StageQuality;
 const parts={},segs=[];
 let shown=null,built=false,asking=null;
 const modes=[['full','精緻'],['performance','高效能']],rates=[[60,'60 FPS'],[30,'30 FPS']];
 const about={full:'完整解析度與邊緣平滑。需要較好的顯示卡。',
   performance:'燈光、特效和歌詞都不變，只降低 3D 場景的細緻度。'};
 const aboutHeavy={full:'即時鏡面倒影，完整的水晶、花瓣與細部雕花。需要較好的顯示卡。',
   performance:'關閉鏡面倒影，減少水晶、花瓣與雕花。場景構圖、燈光和段落變化都保留。'};
 // The desk reloads for every song. "Not now" still holds until it is closed.
 const hushKey='livepv.stage.quality.hush';
 const hushed=step=>{try{return (sessionStorage.getItem(hushKey)||'').split(',').includes(step)}catch{return false}};
 const hush=step=>{try{sessionStorage.setItem(hushKey,[...new Set([...(sessionStorage.getItem(hushKey)||'').split(',').filter(Boolean),step])].join())}catch{}};
 function choose(mode){
   Q.set({mode,seen:true});hide();
   notice(mode==='full'?'已切換為精緻畫質':'已切換為高效能模式')
 }
 function chooseRate(fps){
   Q.set({fps});hide();
   notice(fps===60?'已改為 60 FPS':'已改為 30 FPS')
 }
 function seg(options,label,id,pick){
   const box=el('div',undefined,'seg');box.setAttribute('role','group');box.setAttribute('aria-label',label);
   for(const [value,text] of options){
     const b=el('button',text);b.type='button';b.dataset[id]=value;
     b.onclick=()=>{if(Q.state[id]!==value)pick(value)};box.append(b)
   }
   segs.push({box,id});return box
 }
 const modeSeg=()=>seg(modes,'舞台畫質','mode',choose);
 function more(text='畫質與幀率'){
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
   const head=el('div',undefined,'heading'),title=el('h2','畫質與幀率'),shut=el('button','完成');
   title.id='qualityTitle';shut.type='button';shut.onclick=()=>box.close();head.append(title,shut);
   parts.about=el('p');
   parts.extras=el('div');
   parts.extras.append(check('mirror','鏡面倒影','地板即時映出整座舞台，最吃效能的一項。'),
     check('crystals','完整水晶與金箔','關閉後保留約三分之一。'));
   box.append(head,modeSeg(),parts.about,parts.extras,
     el('h3','畫面幀率'),seg(rates,'畫面幀率','fps',chooseRate),
     el('p','30 FPS 約省一半負擔，動作會比較不滑順。歌詞和燈光仍跟著音樂。'),
     check('adapt','變慢時自動調整','勾選後不再詢問，依序切高效能、降到 30 FPS、降低場景解析度。'),
     el('small','設定存在這台電腦，不會寫進演出風格。所有舞台共用。','qualityFoot'));
   box.addEventListener('click',e=>{if(e.target===box)box.close()});
   document.body.append(box);

   const row=parts.row=el('div',undefined,'field');row.id='qualityRow';
   const name=el('span','舞台畫質','toneLabel');name.append(more());row.append(name,modeSeg());
   const drawer=$('fullBasicDetails')||$('basics');drawer.before(row);

   const pro=parts.pro=el('button','畫質');pro.type='button';pro.id='qualityPro';
   pro.title='舞台畫質與幀率';pro.onclick=open;$('perf').before(pro);

   const note=parts.note=el('section');note.id='qualityNote';note.setAttribute('role','status');note.hidden=true;
   parts.text=el('p');parts.keep=el('button');parts.keep.type='button';
   parts.swap=el('button','切換高效能','primary');parts.swap.type='button';parts.swap.onclick=()=>choose('performance');
   parts.half=el('button','降到 30 FPS');parts.half.type='button';parts.half.onclick=()=>chooseRate(30);
   parts.keep.onclick=()=>{if(note.dataset.kind==='slow')hush(asking);else Q.set({seen:true});hide()};
   const acts=el('div');acts.append(parts.keep,more(),parts.half,parts.swap);note.append(parts.text,acts);
   const dismiss=el('button','×','qualityClose');
   dismiss.type='button';dismiss.setAttribute('aria-label','關閉');dismiss.title='關閉';
   dismiss.onclick=parts.keep.onclick;note.append(dismiss);
   // A desk overlay only. Never draw it into the program canvas.
   $('pgPicture').append(note);
   Q.watch(paint);paint()
 }
 function open(){build();paint();if(!parts.box.open)parts.box.showModal()}
 function hide(){if(built)parts.note.hidden=true}
 function show(kind,text,keep){
   parts.half.hidden=kind!=='slow';parts.swap.hidden=kind==='slow'&&asking!=='performance';
   parts.half.classList.toggle('primary',parts.swap.hidden);
   parts.note.dataset.kind=kind;parts.text.textContent=text;parts.keep.textContent=keep;parts.note.hidden=false
 }
 function paint(){
   if(!built)return;
   const {state}=Q,full=state.mode==='full';
   for(const {box,id} of segs)for(const b of box.children)press(b,b.dataset[id]===String(state[id]));
   const heavy=Q.isHeavy();
   parts.about.textContent=(heavy?aboutHeavy:about)[state.mode];parts.extras.hidden=!heavy;
   for(const id of ['mirror','crystals','adapt'])parts[id].checked=state[id];
   parts.mirror.disabled=parts.crystals.disabled=!full;
   parts.pro.textContent=full?'畫質 · 精緻':'畫質 · 高效能';
   if(state.fps===30)parts.pro.append(' · 30 FPS');
   if(parts.note.dataset.kind==='slow'?Q.relief()!==asking:!full)hide();
   if(typeof invalidate==='function')invalidate()
 }
 // Cheap enough for every readout: only a venue change touches the DOM.
 function sync(){
   if(!window.ready)return;
   const scene=typeof track!=='undefined'?track?.world?.scene:null;
   if(scene===shown)return;
   shown=scene;
   build();paint();hide();
   if(Q.heavy.has(scene)&&!Q.state.seen&&Q.state.mode==='full')
     show('first','「'+places[scene]+'」是最精緻的舞台，比其他舞台更吃顯示卡。開播前先播一段副歌，不順就用高效能模式。','維持精緻')
 }
 function frame(now,playing,target){
   const rate=Q.frame(now,playing,target);
   if(rate==null||!built)return;
   const step=asking=Q.relief();
   if(Q.state.adapt){
     if(step==='performance'){Q.set({mode:step});notice('畫面變慢，已自動切換為高效能模式')}
     else if(step==='rate'){Q.set({fps:30});notice('畫面變慢，已自動降到 30 FPS')}
     else{Q.save();notice('畫面變慢，已自動降低場景解析度')}
     return hide()
   }
   if(hushed(step))return;
   show('slow',step==='performance'?'畫面跟不上，目前約 '+rate+' FPS（目標 '+target+'）。可以切換高效能，或把幀率降到 30 FPS。':
     '畫面還是跟不上，目前約 '+rate+' FPS（目標 '+target+'）。把幀率降到 30 FPS 可再減輕負擔。','先不要')
 }
 addEventListener('stage-ready',sync,{once:true});
 return {sync,frame,open}
})();
