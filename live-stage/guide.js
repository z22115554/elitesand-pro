'use strict';
window.StageGuide=(()=>{
 const root=document.getElementById('guide'),source=window.StageHandbook;
 const t=s=>window.StageLocale?.t(s)??s;
 let book,searchIndex;
 const standalone=root.tagName!=='DIALOG';
 const node=(tag,cls='',text)=>{
   const e=document.createElement(tag);
   if(cls)e.className=cls;
   if(text!=null)e.textContent=t(text);
   return e
 };
 const button=(cls,label,fn)=>{
   const b=node('button',cls,label);b.type='button';b.onclick=fn;return b
 };
 const indexOf=id=>Math.max(0,book.findIndex(p=>p.id===id));
 const number=i=>String(i+1).padStart(2,'0');
 const normalize=s=>s.toLowerCase().replace(/\s+/g,'').replaceAll('₂','2');
 // Translate before indexing and highlighting. A DOM-only translation leaves
 // search, chapter turns and the print edition in the original language.
 function localize(){
   const fields=x=>Array.isArray(x)?x.map(fields):t(x);
   book=source.map(p=>({...p,group:t(p.group),title:t(p.title),lead:t(p.lead),tags:t(p.tags),
     blocks:p.blocks.map(([type,...items])=>[type,...fields(items)])}));
   searchIndex=book.map(p=>normalize([p.group,p.title,p.tags,p.lead,...p.blocks.flat(2)].join(' ')));
 }
 localize();
 let current=0,search,nav,page,external,settings,footer,position;
 const shortcuts=[
   ['play','自動模式播放','空白鍵','basic'],['play','專業播放','P'],
   ['pvw1','預備第 1 機','1'],['pgm1','直切第 1 機','Shift + 1'],
   ['cut','CUT','Enter'],['autoSpace','AUTO','空白鍵'],['auto','AUTO','A'],
   ['resume','交還自動','R'],['oneShot','指定一鏡','N'],['keys','快捷鍵設定','Shift + K']
 ];
 function keyTable(){
   const box=node('div','guideKeys');
   for(const [id,title,defaultKey,mode='pro'] of shortcuts){
     const row=node('div'),value=standalone?defaultKey:window.StageKeys?.label(id,mode);
     row.append(node('span','',title),node('kbd','',value||'未設定'));box.append(row)
   }
   return box
 }
 function block([type,title,...items]){
   if(type==='signal'){
     const line=node('div','guideFlow');
     for(const [name,desc,cls] of [['PVW','檢查預備畫面','pvw'],['CUT   /   AUTO','切換或轉場',''],['PGM','觀眾看見的畫面','pgm']]){
       const cell=node('div',cls);
       cell.append(node('b','',name),node('span','',desc));line.append(cell)
     }
     return line
   }
   if(type==='swatches'){
     const row=node('div','guideColors');
     for(const [label,color] of [['主色','#FFAB46'],['副色','#78CFFF'],['背景','#101A32']]){
       const swatch=node('i');swatch.style.backgroundColor=color;
       const el=node('div');el.append(swatch,node('span','',label),node('code','',color));row.append(el)
     }
     row.setAttribute('aria-label',t('配色範例'));return row
   }
   if(type==='keys'){
     const el=node('div');el.append(node('h3','',standalone?'預設按鍵':'目前按鍵'),keyTable());return el
   }
   if(type==='note')return node('p','guideNote',title);
   const section=node('section'),list=node(type==='steps'?'ol':'dl');
   for(const [name,detail] of items){
     if(type==='steps'){
       const li=node('li');li.append(node('b','',name),node('span','',detail));list.append(li)
     }else{
       const item=node('div');item.append(node('dt','',name),node('dd','',detail));list.append(item)
     }
   }
   section.append(node('h3','',title),list);
   return section
 }
 function article(i,query=''){
   const p=book[i],a=node('article','guideArticle');
   a.append(node('div','guideKicker',t('聲嶼 Live Stage')+'    /    '+p.group+'    /    '+number(i)),node('h2','',p.title),
            node('p','guideLead',p.lead),...p.blocks.map(block));
   // The search string never goes through HTML or RegExp.
   if(query)for(const el of a.querySelectorAll('span,p,b,h2,h3,dt,dd')){
     const t=el.textContent,at=t.toLowerCase().indexOf(query.toLowerCase());
     if(at>=0)el.replaceChildren(t.slice(0,at),node('mark','',t.slice(at,at+query.length)),t.slice(at+query.length))
   }
   return a
 }
 function show(i,scrollNav=false){
   current=i;
   const p=book[i];
   if(standalone){
     if(location.hash!=='#'+p.id)history.replaceState(null,'','#'+p.id);
     document.title=p.title+' · '+t('聲嶼 Live Stage 操作手冊')
   }else if(external)external.href='操作手冊.html?lang='+encodeURIComponent(document.documentElement.lang)+'#'+p.id;
   page.replaceChildren(article(i,search.value.trim()));page.scrollTop=0;
   for(const b of nav.querySelectorAll('button[data-chapter]')){
     if(b.dataset.chapter===p.id){
       b.setAttribute('aria-current','page');
       if(scrollNav)b.scrollIntoView({block:'nearest',inline:'nearest'})
     }else b.removeAttribute('aria-current')
   }
   position.textContent=number(i)+' / '+book.length;
   const next=(d)=>{
     const t=i+d;
     if(!book[t])return node('span');
     const name=book[t].title;
     return button('guideTurn',d>0?name+'　›':'‹　'+name,()=>{
       search.value='';render(t);page.focus({preventScroll:true})
     })
   };
   footer.replaceChildren(next(-1),position,next(1))
 }
 function render(i=current){
   const terms=search.value.trim().split(/\s+/).filter(Boolean).map(normalize);
   let group='',hits=[];
   nav.replaceChildren();
   for(const [n,p] of book.entries()){
     if(!terms.every(term=>searchIndex[n].includes(term)))continue;
     hits.push(n);
     if(!terms.length&&p.group!==group){
       group=p.group;nav.append(node('div','guideGroup',group))
     }
     const b=button('',p.title,()=>show(n));
     b.dataset.chapter=p.id;b.prepend(node('small','',number(n)));nav.append(b)
   }
   if(terms.length)nav.prepend(node('div','guideGroup',t('找到 {0} 章').replace('{0}',hits.length)));
   if(hits.length)show(hits.includes(i)?i:hits[0],true);
   else{
     nav.append(button('guideReset','清除搜尋',()=>{search.value='';render();search.focus()}));
     page.replaceChildren(node('p','guideEmpty','找不到符合的章節，試試「色票」、「切鏡」或「字幕」。'));
     footer.replaceChildren()
   }
 }
 function mount(){
   const top=node('div','guideTop'),left=node('div','guideLeft'),right=node('div','guideRight');
   const title=node('h1','','操作手冊');title.id='guideTitle';top.append(title);
   if(standalone){
     top.append(button('','列印全冊',()=>window.print()));
     const edition=node('div','guidePrint'),cover=node('div','guideCover');
     cover.append(node('h1','','聲嶼 Live Stage　操作手冊'));
     edition.append(cover);
     let group;
     for(const [i,p] of book.entries()){
       if(group!==p.group){group=p.group;cover.append(node('h2','',group))}
       const section=article(i),entry=node('a');
       section.id='chapter-'+p.id;entry.href='#'+section.id;
       entry.append(node('b','',number(i)),p.title,node('span','',t('第 {0} 頁').replace('{0}',i+2)));
       cover.append(entry);edition.append(section)
     }
     root.append(edition)
   }else{
     external=node('a','','獨立閱讀');external.target='_blank';external.rel='noopener';
     external.title=t('另開視窗閱讀，亦可列印全冊');
     settings=button('','快捷鍵設定',()=>window.StageKeys.open());settings.id='guideKeys';
     // Only the standalone file demo ships the separate printable page.
     if(location.protocol==='file:')top.append(external);
     top.append(settings,button('','關閉手冊',()=>root.close()));
   }
   const searchBox=node('div','guideSearch');
   search=node('input');search.id='guideFind';search.placeholder=t('搜尋操作或功能');search.type='search';
   search.setAttribute('aria-label',t('搜尋手冊'));search.autocomplete='off';search.oninput=()=>render(-1);
   searchBox.append(search);
   nav=node('div','guideNav');nav.setAttribute('role','navigation');nav.setAttribute('aria-label',t('手冊章節'));
   page=node('div','guidePage');page.tabIndex=0;page.setAttribute('role','region');page.setAttribute('aria-label',t('章節內容'));
   footer=node('div','guideFooter');position=node('span');position.setAttribute('role','status');
   left.append(searchBox,nav);right.append(page,footer);root.append(top,left,right);
 }
 root.addEventListener('keydown',e=>{
     if(e.target===search&&e.key==='Escape'&&search.value){
       e.preventDefault();search.value='';render()
     }else if(e.target===search&&['Enter','ArrowDown'].includes(e.key)){
       e.preventDefault();nav.querySelector('button')?.focus()
     }else if((e.ctrlKey||e.metaKey)&&e.code==='KeyF'){
       e.preventDefault();search.focus();search.select()
     }
 });
 function open(id){
   if(!page)mount();
   if(!standalone){
     settings.disabled=!window.StageKeys||!window.ready;
     if(!root.open)root.showModal()
   }
   if(id||!page.firstChild){search.value='';render(id?indexOf(id):0)}
   if(!standalone)search.focus({preventScroll:true})
 }
 window.addEventListener('stage-language-change',()=>{
   localize();
   if(!page)return;
   const focus=document.activeElement===search;
   root.replaceChildren();
   mount();
   if(!standalone)settings.disabled=!window.StageKeys||!window.ready;
   render(current);
   if(focus)search.focus({preventScroll:true})
 });
 document.addEventListener('stagekeyschange',()=>{
   page?.querySelector('.guideKeys')?.replaceWith(keyTable())
 });
 if(standalone){
   window.addEventListener('beforeprint',()=>{document.title=t('聲嶼 Live Stage 操作手冊')});
   window.addEventListener('afterprint',()=>{document.title=book[current].title+' · '+t('聲嶼 Live Stage 操作手冊')});
   open(location.hash.slice(1)||'start');
   window.addEventListener('hashchange',()=>open(location.hash.slice(1)||'start'))
 }else document.getElementById('help').onclick=()=>open();
 return {open}
})();
