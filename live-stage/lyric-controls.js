'use strict';
// Live Stage only. These preferences follow the console style pack, including imported
// and replayed packs. No writes to the Elitesand Pro server or its display settings.
(() => {
 const families={
   auto:['依版面','"Noto Serif CJK TC",serif'],
   song:['明體','"Noto Serif TC","Noto Serif CJK TC","Yu Mincho","PMingLiU","Songti TC",serif'],
   sans:['黑體','"Noto Sans TC","Microsoft JhengHei","PingFang TC","Yu Gothic",sans-serif'],
   kai:['楷體','"DFKai-SB","BiauKai","Kaiti TC","KaiTi","Yu Mincho",serif'],
   mono:['等寬','"IBM Plex Mono",Consolas,"MS Gothic","MingLiU",monospace']
 };
 // Swatches reflect the active subtitle palette. A manual colour overrides both stages.
 const palette={accent:['強調色','#ffce89','#89512a'],text:['正文字色','#fffbec','#232029'],progress:['進度色','#ffbf66','#89512a'],stroke:['字幕描邊','#12101b','#fcfcfc']};
 const ranges={
   spacing:['字距',-4,20,0,'%'],
   strokeWidth:['描邊粗細',0,8,null,' px'],
   pvSize:['動態大小',65,130,100,'%'],
   pvHeight:['動態高度',-18,18,0,'%'],
   subSize:['字幕大小',65,150,100,'%'],
   bottom:['距底',4,26,8,'%'],
   shade:['底幕濃度',0,100,94,'%']
 };
 const choices={
   font:['字型',Object.entries(families).map(([v,[name]])=>[v,name])],
   weight:['粗細',[['auto','依版面'],['400','一般'],['600','中粗'],['800','粗體'],['900','特粗']]],
   align:['字幕對齊',[['left','左'],['center','中'],['right','右']]],
   follow:['逐字上色',[['auto','依舞台'],['on','開啟'],['off','關閉']]]
 };
 const defaults={accent:null,text:null,progress:null,stroke:null,font:'auto',weight:'auto',align:'center',follow:'auto'};
 for(const [key,[,,,v]] of Object.entries(ranges))defaults[key]=v;
 const isColor=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
 const isFamily=v=>typeof v==='string'&&v.length>0&&v.length<=256&&v===v.trim()&&!/[\x00-\x1f\x7f"\\<>]/.test(v);
 function normalize(raw){
   const next={...defaults};
   if(!raw||typeof raw!=='object')return next;
   for(const k of Object.keys(palette))if(isColor(raw[k]))next[k]=raw[k].toLowerCase();
   for(const [k,[,list]] of Object.entries(choices))if(list.some(([v])=>raw[k]===v))next[k]=raw[k];
   if(typeof raw.font==='string'&&raw.font.startsWith('local:')&&isFamily(raw.font.slice(6)))next.font=raw.font;
   for(const [k,[,min,max]] of Object.entries(ranges))if(Number.isFinite(raw[k]))next[k]=Math.round(Math.min(max,Math.max(min,raw[k])));
   return next
 }
 let source,state={...defaults},version=0,prepared=-1,lastAuthored,first=true;
 const schemes=new WeakMap();
 let panel,launcher,prevFocus,drag,position,fields={},studio=false;
 const hexFeedback=[];
 const colour=(key,white=studio)=>key==='stroke'?outlineColour(colour('text',white)):state[key]||palette[key][white?2:1];
 const darkText=fill=>J.contrast(fill,'#101014')<3.5;
 const outlineColour=fill=>state.stroke||palette.stroke[darkText(fill)?2:1];
 // An unset width retains the previous automatic contrast guard. Choosing a
 // colour makes it visible, but a deliberate 0 always wins, even on white.
 function outlineWidth(white=studio){
   return state.strokeWidth??(white?3:state.stroke||darkText(colour('text',white))||
     (state.follow!=='off'&&darkText(colour('progress',white)))?2:0)
 }
 function family(fallback){
   if(state.font==='auto'&&fallback)return fallback;
   return state.font.startsWith('local:')?'"'+state.font.slice(6)+'",'+families.sans[1]:families[state.font][1]
 }
 const get=id=>document.getElementById(id);
 function font(weight,size,fallback){
   return (state.weight==='auto'?weight:state.weight)+' '+size+'px '+family(fallback)
 }
 function refresh(){
   if(opts.lyricDetails===source)return;
   source=opts.lyricDetails;
   const old=state,next=normalize(source);
   if(Object.keys(next).every(k=>next[k]===old[k]))return;
   state=next;version++;
   if(state.font!==old.font||state.weight!==old.weight){
     J.metrics.clear();J.glyphs.clear()
   }
   sync()
 }
 // Keep the installed JIZURA layout algorithms, including vertical metrics, text
 // bounds and style-specific tracking. Its adapter installs faceOf at mount time.
 function prepare(){
   refresh();
   const white=track?.world?.scene==='studio';
   if(white!==studio){studio=white;sync()}
   if(prepared===version&&lastAuthored===authored)return false;
   if(first){
     first=false;
     const faceOf=J.faceOf,layout=J.layoutText;
     J.faceOf=key=>{
       const f=faceOf(key);
       if(state.font==='auto'&&state.weight==='auto')return f;
       return {...f,family:family(f.family),weight:state.weight==='auto'?f.weight:+state.weight,gf:null}
     };
     J.layoutText=item=>state.spacing?layout({...item,track:(item.track||0)+state.spacing/100}):layout(item);
   }
   prepared=version;lastAuthored=authored;
   // A new planning pass can replace styles independently of the mounted canvas.
   // Only palette changes need to touch the plan. Never re-roll choreography here.
   const seen=new Set();
   for(const {cut} of authored){
     const style=letterPlans.get(cut)?.style;
     if(!style||seen.has(style))continue;
     seen.add(style);
     if(!schemes.has(style))schemes.set(style,style.schemes);
     const original=schemes.get(style);
     style.schemes=state.accent||state.text?original.map(sc=>{
       const updated={...sc};
       if(state.text)updated.fg=state.text;
       if(state.accent){
         updated.accent=state.accent;
         if(sc.ink===sc.accent)updated.ink=state.accent;
         if(sc.grad)updated.grad=[state.accent,J.mix(state.accent,'#000000',.7)]
       }
       return updated
     }):original
   }
   return true
 }
 function receive(data){
   if(data===undefined)return;
   const next=normalize(data);
   if(Object.keys(next).every(k=>next[k]===state[k]))return;
   opts.lyricDetails=next;refresh();invalidate()
 }
 function commit(patch){
   let base=state;
   if(session.play&&typeof stopPass==='function'){
     stopPass();
     if(session.play?.stopping){
       // Returning from another venue is asynchronous. Merge slider changes
       // into the live desk that will be restored, never into the recorded take.
       const {undo}=session.play;
       undo.opts={...undo.opts,lyricDetails:normalize(patch?{...undo.opts.lyricDetails,...patch}:defaults)};
       return
     }
     base=opts.lyricDetails;
   }
   opts.lyricDetails=normalize(patch?{...base,...patch}:defaults);
   refresh();invalidate();
   if(!params.has('demo')&&!session.play)persist();
   window.ObsSync?.broadcast?.(true)
 }
 function make(tag,cls,label){
   const el=document.createElement(tag);
   if(cls)el.className=cls;
   if(label!=null)el.textContent=label;
   return el
 }
 function button(label,cls,action){
   const b=make('button',cls,label);b.type='button';b.addEventListener('click',action);return b
 }
 // Reuse the app's searchable virtual list. Its usual catalogue comes from
 // /api/fonts, which file:// does not have. Probe only a short common list
 // until the operator explicitly requests the full local font catalogue.
 function attachFontPicker(select){
   const native=typeof window.queryLocalFonts==='function';
   const strings={
     choose:'依版面',browse:'選擇歌詞字型',search:'搜尋字型',refresh:native?'讀取本機':'重新掃描',
     loading:'正在讀取字型…',empty:'找不到符合的字型',refreshFailedCached:'未取得完整清單，仍可選現有字型',
     loadFailedNoList:'無法取得字型清單'
   };
   window.I18n??={t:(key,p)=>key==='fonts.count'?p.count+' 個選項':key.startsWith('fonts.')?strings[key.slice(6)]:key};
   const presets=new Map(choices.font[1].slice(1).map(([k,label])=>[label,k]));
   const value=()=>state.font==='auto'?'':state.font.startsWith('local:')?state.font.slice(6):families[state.font][0];
   function common(){
     const names=[
       '微軟正黑體','Microsoft JhengHei','Microsoft JhengHei UI','新細明體','PMingLiU','細明體','MingLiU',
       '標楷體','DFKai-SB','Microsoft YaHei','SimSun','SimHei','KaiTi','Yu Gothic','Yu Mincho',
       'Meiryo','MS Gothic','MS Mincho','Malgun Gothic','PingFang TC','Songti TC','Kaiti TC',
       'Heiti TC','Hiragino Mincho ProN','Hiragino Sans','Noto Sans TC','Noto Serif TC','Noto Sans CJK TC',
       'Noto Serif CJK TC','Noto Sans JP','Noto Serif JP','Noto Sans SC','Noto Serif SC','Source Han Sans TW',
       'Source Han Serif TW','Arial','Georgia','Times New Roman','Verdana','Trebuchet MS','Consolas',
       'Segoe UI','Calibri','Cambria','Courier New','Tahoma','Impact','Helvetica Neue','Menlo','Plex','Mono'
     ];
     const ctx=document.createElement('canvas').getContext('2d');
     const width=family=>{ctx.font='48px '+family;return ctx.measureText('Wmli1 歌詞あ').width};
     const mono=width('monospace'),serif=width('serif');
     return names.filter(n=>width('"'+n+'",monospace')!==mono||width('"'+n+'",serif')!==serif)
   }
   let installed;
   function update(names){
     installed=names;
     const list=new Set([...presets.keys(),...names]);
     if(value())list.add(value());
     picker.setFonts([...list])
   }
   async function scan(){
     if(!native){update(common());return}
     const faces=await window.queryLocalFonts();
     const names=[...new Set(faces.map(f=>f.family).filter(isFamily))];
     if(!names.length)throw Error('No fonts available');
     update(names.sort(new Intl.Collator('zh-TW',{numeric:true}).compare))
   }
   const picker=window.ElitesandFontPicker.attach(select,'choose',scan,async()=>{
     if(!installed)update(common());
     else if(state.font.startsWith('local:')&&!installed.includes(value()))update(installed)
   });
   const wrapper=select.nextElementSibling;
   const popup=wrapper.querySelector('.font-picker-popup'),trigger=wrapper.querySelector('.font-picker-trigger');
   wrapper.querySelector('.font-picker-toolbar button').title=native?'允許瀏覽器讀取本機完整字型清單':'此瀏覽器僅支援常用字型掃描';
   wrapper.querySelector('input').addEventListener('focus',()=>requestAnimationFrame(()=>{
     if(!popup.hidden)popup.scrollIntoView({block:'nearest'})
   }));
   select.oninput=null;
   select.onchange=()=>{
     const name=select.value;
     commit({font:name?presets.get(name)||'local:'+name:'auto'})
   };
   fields.font=()=>{
     picker.sync(value());trigger.title=value()||'依版面';
     trigger.style.fontFamily=state.font==='auto'?'':family()
   }
 }
 function field(box,key){
   const row=make('div','lc-row'),id='lc-'+key;
   const label=make('label','', (palette[key]||ranges[key]||choices[key])[0]);
   const input=make(choices[key]?'select':'input');
   label.htmlFor=id;input.id=id;row.append(label,input);
   if(palette[key]){
     row.classList.add('lc-pigment');input.type='color';
     const hex=make('input','lc-hex');hex.type='text';hex.maxLength=7;hex.spellcheck=false;
     hex.setAttribute('aria-label',label.textContent+'色碼');
     const reset=button('自動','link',()=>commit({[key]:null}));
     reset.title=key==='stroke'?'依字幕明暗自動配色':'恢復依舞台配色';reset.setAttribute('aria-label',label.textContent+'恢復自動');
     const hint=make('small','lc-hex-error');hint.id=id+'-hex-error';hint.hidden=true;
     hint.setAttribute('role','status');
     row.append(hex,reset,hint);
     function feedback(show){
       if(hint.hidden===!show)return;
       hint.hidden=!show;
       if(show){
         hint.textContent='請輸入六位色碼，例如 #F4B855';
         hex.setAttribute('aria-invalid','true');hex.setAttribute('aria-describedby',hint.id)
       }else{
         hint.textContent='';hex.removeAttribute('aria-invalid');hex.removeAttribute('aria-describedby')
       }
     }
     hexFeedback.push(feedback);
     function read(){
       const value='#'+hex.value.trim().replace(/^#/,'');
       if(!isColor(value))return false;
       feedback(false);commit({[key]:value});return true
     }
     hex.onfocus=()=>hex.select();
     hex.oninput=read;
     hex.onkeydown=e=>{
       if(e.key==='Enter'){
         if(!read()){feedback(true);hex.select()}else hex.blur()
       }
       if(e.key==='Escape'){e.stopPropagation();hex.blur()}
     };
     hex.onblur=()=>{feedback(false);hex.value=colour(key).toUpperCase()};
     fields[key]=()=>{
       input.value=colour(key);reset.disabled=!state[key];
       if(document.activeElement!==hex){feedback(false);hex.value=input.value.toUpperCase()}
     }
   }else if(choices[key]){
     for(const [k,name] of choices[key][1])input.add(new Option(name,k));
     fields[key]=()=>input.value=state[key]
   }else{
     row.classList.add('lc-slider');
     input.type='range';const [,min,max,original,unit]=ranges[key];
     input.min=min;input.max=max;input.step=1;
     const out=make('output');out.htmlFor=id;row.append(out);
     fields[key]=()=>{
       const value=key==='strokeWidth'?outlineWidth():state[key];
       input.value=value;
       if(key==='strokeWidth'){
         const display=state.strokeWidth===null?'自動':value?value+unit:'關閉';
         if(window.StageLocale)window.StageLocale.write(out,display);
         else if(out.value!==display)out.value=display
       }else out.value=value+unit
     };
     if(key==='strokeWidth')input.title='設為 0 關閉，雙擊恢復自動粗細';
     input.ondblclick=()=>commit({[key]:original})
   }
   input.oninput=()=>commit({[key]:ranges[key]?+input.value:input.value});
   box.append(row)
 }
 function sync(){
   for(const fn of Object.values(fields))fn();
   if(!launcher)return;
   for(const chip of launcher.querySelectorAll('[data-tone]'))chip.style.background=colour(chip.dataset.tone)
 }
 function place(){
   if(!panel||panel.hidden)return;
   const frame=get('settings').getBoundingClientRect();
   const dock=view==='basic'&&frame.width>210&&innerWidth>815;
   panel.style.width=dock?frame.width+'px':'';
   const x=position?.x??(innerWidth<=815?(innerWidth-panel.offsetWidth)/2:dock?frame.x:12);
   const y=position?.y??(innerWidth<=815?innerHeight-panel.offsetHeight-8:dock?frame.y:Math.min(72,innerHeight*.09));
   panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,x))+'px';
   panel.style.top=Math.max(0,Math.min(innerHeight-panel.offsetHeight-6,y))+'px';
 }
 function close(){
   for(const feedback of hexFeedback)feedback(false);
   panel.hidden=true;position=drag=null;
   launcher.setAttribute('aria-expanded','false');
   if(prevFocus?.isConnected)prevFocus.focus({preventScroll:true})
 }
 function open(){
   if(!panel)return;
   if(!panel.hidden){close();return}
   prevFocus=document.activeElement;
   refresh();sync();panel.hidden=false;launcher.setAttribute('aria-expanded','true');
   place();get('lc-close').focus({preventScroll:true})
 }
 function init(){
   if(get('lyricControls')||!get('settings')||document.body.dataset.obs==='1')return;
   launcher=button('歌詞樣式','',open);launcher.id='openLyricControls';
   launcher.setAttribute('aria-controls','lyricControls');launcher.setAttribute('aria-expanded','false');
   const chips=make('span','lc-chips');chips.setAttribute('aria-hidden','true');
   for(const k of ['text','accent','progress']){const dot=make('i');dot.dataset.tone=k;chips.append(dot)}
   launcher.append(chips);
   const heading=get('settings').querySelector('.heading');
   if(heading)heading.after(launcher);else get('settings').append(launcher);
   const panelEl=make('section');panel=panelEl;panel.id='lyricControls';panel.hidden=true;
   panel.setAttribute('role','dialog');panel.setAttribute('aria-label','歌詞樣式');
   const head=make('div','lc-heading');
   const reset=button('還原預設','link',()=>commit(null));
   const done=button('完成','',close);done.id='lc-close';
   head.append(make('h2','','歌詞樣式'),reset,done);
   panel.append(head);
   const body=make('div','lc-body');
   for(const section of [['text','accent','progress'],['font','weight','spacing'],['pvSize','pvHeight'],['subSize','stroke','strokeWidth','align','bottom','shade','follow']]){
     const box=make('div','lc-group');
     section.forEach(key=>field(box,key));body.append(box)
   }
   panel.append(body);document.body.append(panel);
   attachFontPicker(get('lc-font'));
   head.onpointerdown=e=>{
     if(e.button!==0||e.target.closest('button'))return;
     const rect=panel.getBoundingClientRect();
     drag={x:e.clientX-rect.x,y:e.clientY-rect.y};head.setPointerCapture(e.pointerId)
   };
   head.onpointermove=e=>{
     if(!drag)return;position={x:e.clientX-drag.x,y:e.clientY-drag.y};place()
   };
   head.onlostpointercapture=()=>drag=null;
   addEventListener('resize',place);
   addEventListener('keydown',e=>{
     if(e.key==='Escape'&&!e.defaultPrevented&&!panel.hidden&&!document.querySelector('dialog[open]'))close()
   });
   for(const id of ['basic','pro','pack','score','timeline','openSong','reset','help']){
     get(id)?.addEventListener('click',()=>{if(!panel.hidden)close()})
   }
   sync()
 }
 window.openLyricControls=open;
 window.LiveLyrics={prepare,normalize,receive,font,colour,outlineWidth,outlineColour,get state(){return state},get revision(){return version}};
 document.addEventListener('DOMContentLoaded',init,{once:true})
})();
