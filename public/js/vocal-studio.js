// Live-console editor for the existing native DSP, with no new audio stream.
(() => {
  'use strict';
  if (!window.electronVocal) return;
  const vx = (key, tw, vars) => globalThis.I18n?.vocal?.(key, tw, vars) ?? tw.replace(/\{(\w+)\}/g, (token,k)=>vars?.[k] ?? token);
  const lib=window.VocalLibrary, schema=window.VocalFields;
  const names={highpass:'高通',gate:'噪音門',denoise:'降噪',compressor:'壓縮',deesser:'齒音',eq:'等化器',
    reverb:'混響',echo:'回音',doubler:'加倍',saturation:'飽和',limiter:'限幅'};
  const labels={
    enabled:'此段啟用',
    thresholdDb:'門檻',hysteresisDb:'遲滯',rangeDb:'衰減範圍',ratio:'比例',attackMs:'起音',releaseMs:'釋放',
    holdMs:'保持',makeupDb:'補償',kneeDb:'轉折',frequencyHz:'頻率',maxReductionDb:'最大衰減',
    outputGainDb:'輸出增益',gainDb:'增益',q:'Q 值',slopeDbPerOct:'斜率',preDelayMs:'預延遲',decaySec:'衰減',
    hfDecayRatio:'高頻衰減比',lowCutHz:'低切',highCutHz:'高切',mix:'效果量',width:'寬度',sizeMs:'空間大小',
    early:'早期反射',modulation:'調變',diffusion:'擴散',ceilingDb:'上限',inputGainDb:'輸入補償',
    preLookaheadMs:'額外前瞻',reductionDb:'降噪量',noiseWindowSec:'估計時間',freezeProfile:'固定噪音特徵',
    depthMs:'深度',detuneCents:'音差',stereo:'立體寬度',driveDb:'驅動',toneHz:'音色',cutHz:'低切',
    outputDb:'輸出補償',timeMs:'間隔',feedback:'回授',flutter:'抖動',pingPong:'左右交替',tempo:'速度'
  };
  const unit=k=>k.endsWith('Ms')?'ms':k.endsWith('Sec')?'s':k.endsWith('Db')?'dB':k.endsWith('Hz')?'Hz':
    k==='tempo'?'BPM':k==='slopeDbPerOct'?'dB/oct':k==='detuneCents'?'ct':'';
  const types={lowShelf:'低架',bell:'鐘形',highShelf:'高架',highpass:'低切',lowpass:'高切'};
  const rooms={
    hall:[32,2.8,.55,130,.65,1.2],room:[8,.72,.42,35,.25,1.8],plate:[18,1.8,.82,52,1,.25],
  };
  const hints={
    limiter:'末端固定 1.5 ms 真峰值保護。額外前瞻只增加送出延遲。',
    denoise:'降噪會增加送出延遲，乾聲監聽維持原路徑。',
    saturation:'暖化聲音，從少量開始。原音監聽不套用此效果。',
    gate:'降低比例可柔化噪音門。加長保持可保留字尾。',
    reverb:'空間樣式會套用一組可微調的混響參數。',
    eq:'拖曳節點調整頻率與增益。下方可選頻段、輸入數值。',
    deesser:'錄一段乾聲後可單聽齒音頻段，不改變直播效果。'
  };
  const create=(tag,props={})=>Object.assign(document.createElement(tag),props);
  const limit=(v,min,max)=>Math.min(max,Math.max(min,v));
  const svgRoot='http://www.w3.org/2000/svg';
  function svgNode(tag,attrs) {
    const node=document.createElementNS(svgRoot,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    return node;
  }
  function chart(eq) {
    const s=svgNode('svg',{viewBox:'0 0 500 126',role:'img','aria-label':eq?vx('studio.eqChart', '等化器響應預覽'):vx('studio.compChart', '壓縮輸入輸出曲線')});
    for (const y of [12,62,112]) s.append(svgNode('line',{x1:10,y1:y,x2:490,y2:y}));
    for (let i=0;i<=6;i++) {
      const x=10+80*i;
      const label=svgNode('text',{x,y:124,'text-anchor':i===0?'start':i===6?'end':'middle'});
      label.textContent=eq?['20','63','200','632','2k','6.3k','20k Hz'][i]:String(i*10-60)+(i===6?' dB':'');
      s.append(svgNode('line',{x1:x,x2:x,y1:12,y2:112}),label);
    }
    const path=svgNode('polyline',{class:'vx-curve'});
    s.append(path);
    return {s,path};
  }
  // Web Audio computes the preview response only. Audio stays in the native engine.
  let offline;
  function equalizer(host,bands,at,select,commit) {
    const {s,path}=chart(true);
    const x=f=>10+160*Math.log10(f/20), y=g=>62-g*50/18;
    function draw() {
      const f=new Float32Array(161),sum=new Float32Array(f.length);
      for(let i=0;i<f.length;i++) f[i]=20*10**(3*i/160);
      offline ??= new OfflineAudioContext(1,1,48000);
      const mag=new Float32Array(f.length),phase=new Float32Array(f.length);
      for (const b of bands) {
        if (!b.enabled) continue;
        const type=b.type==='bell'?'peaking':b.type.toLowerCase();
        const cut=type.endsWith('pass');
        const node=offline.createBiquadFilter();
        node.type=type;
        node.frequency.value=b.frequencyHz;
        node.Q.value=cut?20*Math.log10(b.q):b.q;
        node.gain.value=b.gainDb;
        node.getFrequencyResponse(f,mag,phase);
        for (let i=0;i<f.length;i++) sum[i]+=20*Math.log10(Math.max(1e-9,mag[i]));
        if (cut && b.slopeDbPerOct===24) {
          node.Q.value=20*Math.log10(Math.SQRT1_2);
          node.getFrequencyResponse(f,mag,phase);
          for (let i=0;i<f.length;i++) sum[i]+=20*Math.log10(Math.max(1e-9,mag[i]));
        }
      }
      path.setAttribute('points',Array.from(sum,(db,i)=>(10+3*i)+','+y(limit(db,-18,18))).join(' '));
    }
    draw();
    bands.forEach((b,i)=>{
      const dot=svgNode('circle',{cx:x(b.frequencyHz),cy:y(b.type.endsWith('pass')?0:b.gainDb),
        r:i===at?6:4.5,class:(i===at?'vx-chosen ':'')+(b.enabled?'':'vx-dormant')});
      const title=svgNode('title',{});
      title.textContent=vx('studio.bandTitle', '第 {n} 段 · {hz} Hz', {n:i+1,hz:b.frequencyHz});
      dot.append(title);
      let start;
      dot.onpointerdown=e=>{
        if (e.button!==0) return;
        start={id:e.pointerId,x:e.clientX,y:e.clientY,b:{...b}};
        dot.setPointerCapture(e.pointerId);
      };
      function sample(e) {
        if (Math.hypot(e.clientX-start.x,e.clientY-start.y)<2) {
          if (start.lastX===undefined) return;
          // Back at the grab point, including its click offset: restore without quantizing.
          Object.assign(b,start.b);
          start.lastX=undefined;
        } else {
          if (start.lastX===e.clientX && start.lastY===e.clientY) return;
          const pos=new DOMPoint(e.clientX,e.clientY).matrixTransform(s.getScreenCTM().inverse());
          b.frequencyHz=limit(Math.round(20*10**((pos.x-10)/160)),20,20000);
          if (!b.type.endsWith('pass')) b.gainDb=limit(Math.round((62-pos.y)*18/5)/10,-18,18);
          b.enabled=true;
          start.lastX=e.clientX;start.lastY=e.clientY;
        }
        dot.setAttribute('cx',x(b.frequencyHz));
        dot.setAttribute('cy',y(b.type.endsWith('pass')?0:b.gainDb));
        dot.classList.toggle('vx-dormant',!b.enabled);
        draw();
      }
      dot.onpointermove=e=>{
        if (start && start.id===e.pointerId && dot.hasPointerCapture(e.pointerId)) sample(e);
      };
      dot.onpointercancel=()=>{if(start) Object.assign(b,start.b); start=null;select(at);};
      dot.onpointerup=e=>{
        if (!start || e.pointerId!==start.id) return;
        sample(e);
        const moved=JSON.stringify(start.b)!==JSON.stringify(b);
        start=null;
        if (moved) commit(i); else select(i);
      };
      s.append(dot);
    });
    host.append(s);
  }
  function compression(host,c) {
    const {s,path}=chart(false);
    const points=[];
    for(let v=-60;v<=0;v+=.5) {
      const dx=v-c.thresholdDb,k=c.kneeDb;
      const over=dx<=-k/2?0:dx>=k/2?dx:(dx+k/2)**2/(2*k);
      const out=v+c.makeupDb-over*(1-1/c.ratio);
      points.push((10+(v+60)*8)+','+limit(12-out*100/60,12,112));
    }
    s.append(svgNode('line',{x1:10,x2:490,y1:112,y2:12}));
    path.setAttribute('points',points.join(' '));
    host.append(s);
  }
  function editor({el,change,solo,audition,liveScope,interrupted}) {
    let active='eq', band=0, index=-1, editing=false;
    const panel=el('fx-fields'), plot=el('chart');
    function draw(profile,hasTake=false,inDraft=false) {
      const p=lib.flatten(profile), list=p.studio.chain;
      const pos=list.findIndex(e=>e.type===active), fx=list[pos];
      // Legacy live presets insert denoise at the engine, but omit saturation.
      index=profile.studio?pos:list.filter(e=>e.type!=='saturation').findIndex(e=>e.type===active);
      editing=inDraft;
      // A completed gesture belongs to the live role displayed when this form was drawn.
      const owner=inDraft?null:liveScope?.();
      const stale=()=>owner!=null && owner!==liveScope();
      const refresh=()=>stale()?interrupted?.():draw(profile,hasTake,inDraft);
      const save=()=>stale()?interrupted?.():change(p);
      const focused=document.activeElement?.dataset;
      const focusKey=focused?.param?'param':focused?.slider && panel.contains(document.activeElement)?'slider':null, focus=focused?.[focusKey];
      el('fx').replaceChildren(...list.map(e=>{
        const b=create('button',{type:'button',textContent:vx('studio.fx.'+e.type,names[e.type]),className:'btn btn-sm btn-ghost'});
        b.dataset.fx=e.type;
        b.setAttribute('aria-pressed',String(e.type===active));
        b.toggleAttribute('data-on',e.enabled);
        b.title=e.enabled?vx('studio.on', '已啟用'):vx('studio.bypass', '已略過');
        b.onclick=()=>{active=e.type;refresh();};
        return b;
      }));
      const on=el('fx-on');
      on.checked=fx.enabled;
      on.disabled=active==='limiter';
      on.onchange=()=>{fx.enabled=on.checked;save();};
      for(const [id,di] of [['up',-1],['down',1]]) {
        const btn=el(id);
        btn.disabled=active==='limiter' || pos+di<0 || pos+di>=list.length-1;
        btn.onclick=()=>{[list[pos],list[pos+di]]=[list[pos+di],list[pos]];save();};
      }
      el('fx-hint').textContent=hints[active]?vx('studio.hint.'+active,hints[active]):'';
      el('gr').textContent='';
      plot.replaceChildren();
      panel.replaceChildren();
      function select(label,key,values,selected,apply) {
        const wrap=create('label',{textContent:label}), input=create('select');
        input.dataset.param=key;
        for (const [v,name] of Object.entries(values)) input.add(new Option(name,v));
        input.value=String(selected);
        input.onchange=()=>apply(input.value);
        wrap.append(input);
        panel.append(wrap);
      }
      function field(object,k,spec) {
        const [kind,min,limitMax]=spec;
        const label=vx('studio.param.'+k,labels[k]||k);
        if (kind==='slope' || kind==='cutSlope') {
          const steps=kind==='slope'?[6,12,18,24]:[12,24];
          select(label,k,Object.fromEntries(steps.map(n=>[n,n+' dB/oct'])),object[k],v=>{object[k]=+v;save();});
          return;
        }
        const wrap=create('label',{textContent:label});
        const input=create('input',{type:kind==='b'?'checkbox':'number'});
        input.dataset.param=k;
        input.setAttribute('aria-label',label);
        if (kind==='b') {
          input.checked=object[k];
          input.onchange=()=>{object[k]=input.checked;save();};
          wrap.append(input);
        } else {
          const max=k==='ceilingDb'?-.5:limitMax;
          const step=k.endsWith('Hz') || k==='tempo' ? 1 : (k==='attackMs' || max<=10) ? .01 : .1;
          const range=create('input',{type:'range',min,max,step,value:object[k]});
          const suffix=unit(k);
          Object.assign(input,{min,max,step,value:object[k]});
          range.dataset.slider=k;
          range.setAttribute('aria-label',vx('studio.slider', '{label}滑桿', {label}));
          const commit=v=>{
            if (!Number.isFinite(v)) return refresh();
            object[k]=limit(v,min,max);
            if (k==='timeMs') p.studio.beats=0;
            save();
          };
          input.onchange=()=>commit(input.valueAsNumber);
          range.oninput=()=>{
            input.value=range.value;
            if (hasTake && audition) {
              object[k]=range.valueAsNumber;
              if (k==='timeMs') p.studio.beats=0;
              audition(p);
            }
          };
          range.onchange=()=>commit(range.valueAsNumber);
          wrap.append(range,input,create('small',{textContent:suffix}));
        }
        panel.append(wrap);
      }
      if (active==='eq') {
        const item=fx.bands[band];
        equalizer(plot,fx.bands,band,i=>{band=i;refresh();},i=>{band=i;fx.enabled=true;save();});
        const bands=fx.bands.map((it,i)=>[i,(i+1)+' · '+it.frequencyHz+' Hz'+(it.enabled?'':' · '+vx('studio.off', '關'))]);
        select(vx('studio.band', '頻段'),'band',Object.fromEntries(bands),band,v=>{band=+v;refresh();});
        const filters=Object.fromEntries(Object.entries(types).map(([k,v])=>[k,vx('studio.filter.'+k,v)]));
        select(vx('studio.type', '類型'),'type',filters,item.type,v=>{item.type=v;item.enabled=true;save();});
        for (const k of ['enabled','frequencyHz','q',item.type.endsWith('pass')?'slopeDbPerOct':'gainDb'])
          field(item,k,schema.BAND_FIELDS[k]);
      }
      if (active==='compressor') compression(plot,fx);
      if (active==='reverb') {
        select(vx('studio.space', '空間'),'room',{
          '':vx('studio.custom', '自訂'), hall:vx('studio.hall', 'Hall · 音樂廳'),
          room:vx('studio.room', 'Room · 房間'), plate:vx('studio.plate', 'Plate · 板式')
        },'',v=>{
          if (!v) return;
          [fx.preDelayMs,fx.decaySec,fx.hfDecayRatio,fx.sizeMs,fx.diffusion,fx.early]=rooms[v];
          fx.mix ||= .18;
          fx.enabled=true;
          save();
        });
      }
      if (active==='echo') {
        field(p.studio,'tempo',['n',40,260]);
        select(vx('studio.sync', '拍速同步'),'beats',{
          '0':vx('studio.syncOff', '關閉'),'.25':vx('studio.sixteenth', '十六分音符'),'.5':vx('studio.eighth', '八分音符'),
          '.75':vx('studio.dotted', '附點八分'),'1':vx('studio.beat1', '一拍'),
          '1.5':vx('studio.beat15', '一拍半'),'2':vx('studio.beat2', '兩拍'),
          '3':vx('studio.beat3', '三拍'),'4':vx('studio.beat4', '四拍')
        },
          String(p.studio.beats).replace(/^0\./,'.'),v=>{p.studio.beats=+v;save();});
        el('fx-hint').textContent=vx('studio.hint.echo', '依指定 BPM 換算，限 70–1800 ms。手動改間隔會解除同步。');
      }
      for (const [k,spec] of Object.entries(schema.FIELDS[active])) {
        if (['enabled','bands','lookaheadMs','truePeak','wetOnly'].includes(k)) continue;
        field(fx,k,spec);
      }
      if (active==='deesser') {
        const listen=create('button',{type:'button',className:'btn btn-sm',textContent:vx('studio.solo', '單聽齒音'),disabled:!hasTake});
        listen.onclick=solo;
        panel.append(listen);
      }
      if (focus) Array.from(panel.querySelectorAll('[data-'+focusKey+']')).find(n=>n.dataset[focusKey]===focus)?.focus({preventScroll:true});
    }
    function meter(m) {
      const reading=m?.fx?.[index]?.grDb;
      const label=editing?vx('studio.editing', '試聽編輯中'):Number.isFinite(reading)&&['limiter','gate','compressor','deesser','denoise'].includes(active)
        ?vx('studio.reduction', '衰減 {db} dB', {db:Math.abs(reading).toFixed(1)}):'';
      if (el('gr').textContent!==label) el('gr').textContent=label;
    }
    return {draw,meter};
  }
  window.VocalStudio={editor};
})();
