'use strict';
// UI-only language layer. The song, render canvases, preset keys and host
// messages keep their original values. Only trusted local dictionaries load.
window.StageLocale = (() => {
  const codes = ['zh-TW','en','ja','ko','zh-CN','es'];
  function normalize(code) {
    return typeof code==='string' && /^es(?:[-_][a-z0-9]+)*$/i.test(code.trim()) ? 'es' : code;
  }
  const requested = normalize(new URLSearchParams(location.search).get('lang'));
  let locale = codes.includes(requested) ? requested : 'zh-TW';
  let index = codes.indexOf(locale) - 1;
  const phrases = new Map(), patterns = new Map(), cache = new Map();
  let ordered = [];
  const original = new WeakMap();
  const attrs = ['title','aria-label','aria-description','aria-valuetext','placeholder','alt','label'];
  // Leave each user-supplied option alone, but translate the control's accessible name.
  const skip = 'script,style,textarea,svg,[translate=no],[contenteditable=true],:is(#library,#obsTarget,#eyeMesh,#lineSelect) option,#hostSong,#obsScene,#obsPrevious,#obsStage,#eyeModel,#nextLyric,#lyrics,#lyric,#line,#songTitle,#songName,.lyricText,.lyricsText';
  const han = /[\u3400-\u9fff]/;
  const blanks = /\{(\d+)\}/g;
  const attrEscape = s => s.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
  function add(table) {
    for (const [source, row] of Object.entries(table)) {
      if (!Array.isArray(row) || row.length !== codes.length - 1 || row.some(v=>typeof v!=='string'||!v.trim())) continue;
      const key = source.trim();
      if (!key) continue;
      phrases.set(key,row);
      const slots = Array.from(key.matchAll(blanks),m=>m[1]);
      if (!slots.length || !han.test(key)) continue;
      const chunks=key.split(/\{\d+\}/g);
      const fixed=chunks.reduce((a,b)=>a.length>b.length?a:b);
      const re=new RegExp('^'+chunks.map(attrEscape).join('([\\s\\S]*?)')+'$');
      // Re-enter the dictionary only for slots containing UI vocabulary.
      // Scene names, song text, filenames and other user values stay literal.
      const labels=/^(?:原始 |自動（|預備 |預覽 · Shift|大螢幕 · |下一鏡|就緒 · |待機 · |預覽與調整 KEY |調度機位|選擇轉場|自動 · )/.test(key)||key.endsWith('交還自動')||
        /改綁到|^播放／暫停（|^\{0\}（|^\{0\} · (?:增加|減少|接管|已鎖定|目前設定|本次有效|快照)/.test(key);
      patterns.set(key,{re,slots,fixed,row,labels,weight:chunks.join('').length});
    }
    // Prefer complete messages over short, generic suffixes such as “{0} 秒”.
    ordered=Array.from(patterns.values()).sort((a,b)=>b.weight-a.weight);
    cache.clear();
  }
  function lookup(s,depth=0) {
    if (index<0 || !s || depth>3) return s;
    const direct=phrases.get(s);
    if(direct)return direct[index];
    if(!han.test(s)||s.length>1500)return s;
    const key=s.trim();
    if(key!==s)return s.replace(key,()=>lookup(key,depth+1));
    if(cache.has(s))return cache.get(s);
    let translated='';
    for(const {fixed,re,slots,row,labels} of ordered){
      if(!s.includes(fixed))continue;
      const m=re.exec(s);
      if(!m)continue;
      translated=row[index].replace(blanks,(_,i)=>{
        const value=m[slots.indexOf(i)+1]??'';
        return labels?lookup(value,depth+1):value;
      });
      break;
    }
    if(!translated) {
      const parts=s.split(/(\s+·\s+|\n+|　+|(?<=。)(?=.)|(?<=！)(?=.)|(?<=？)(?=.))/);
      // English, Spanish and Korean separate sentences with a space; the source does not.
      const gap=locale==='en'||locale==='ko'||locale==='es'?' ':'';
      translated=parts.length>1?parts.map((part,i)=>i%2?part||gap:lookup(part,depth+1)).join(''):s;
    }
    if(depth===0){
      if(cache.size>=1200)cache.clear();
      cache.set(s,translated);
    }
    return translated;
  }
  function localize(node,attr) {
    const value=attr?node.getAttribute(attr):node.data;
    if(!value)return;
    let map=original.get(node);
    const last=map?.[attr];
    const source=last?.shown===value?last.source:value;
    if(!last&&!han.test(source)&&!phrases.has(source.trim()))return;
    const key=source.trim();
    if(!key)return;
    const close=key==='關閉'&&(attr?node:node.parentElement)?.matches('[data-close],.close,#workFloatClose,.qualityClose,#keyTuneClose,[aria-label="關閉"]');
    const shown=source.replace(key,()=>close&&index>=0?['Close','閉じる','닫기','关闭','Cerrar'][index]:lookup(key));
    if(shown===value)return;
    if(!map)original.set(node,map=Object.create(null));
    map[attr]={source,shown};
    if(attr)node.setAttribute(attr,shown);
    else {
      const el=node.parentElement;
      if(el?.tagName==='OPTION'&&!el.hasAttribute('value'))el.value=el.value;
      node.data=shown;
    }
  }
  // High-frequency status writers compare the source too. This prevents
  // rebuilding translated text on every frame or status poll.
  function write(el,value) {
    const text=String(value??'');
    const last=original.get(el.firstChild)?.[''];
    if(last&&last.source===text&&el.textContent===last.shown)return;
    if(el.textContent!==text)el.textContent=text;
  }
  function walk(node) {
    if(node.nodeType===3){localize(node,'');return}
    if(node.nodeType!==1||node.matches(skip))return;
    for(const a of attrs)if(node.hasAttribute(a))localize(node,a);
    for(let child=node.firstChild;child;child=child.nextSibling)walk(child);
  }
  const observer=new MutationObserver(list=>{
    if(index<0)return;
    for(const r of list){
      const el=r.target.nodeType===3?r.target.parentElement:r.target;
      if(!el?.isConnected||el.closest(skip))continue;
      if(r.type==='attributes')localize(el,r.attributeName);
      else if(r.type==='characterData')localize(r.target,'');
      else for(const n of r.addedNodes)if(n.isConnected)walk(n);
    }
  });
  function apply(){
    observer.disconnect();
    document.documentElement.lang=locale;
    walk(document.body);
    const title=document.querySelector('title');
    if(title)walk(title);
    if(index>=0)observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributeFilter:attrs});
  }
  function set(next){
    next=normalize(next);
    if(!codes.includes(next)||locale===next)return;
    locale=next;index=codes.indexOf(next)-1;cache.clear();
    apply();
    window.dispatchEvent(new CustomEvent('stage-language-change',{detail:{locale}}));
  }
  document.documentElement.lang=locale;
  document.addEventListener('DOMContentLoaded',apply,{once:true});
  return Object.freeze({ add, t:s=>typeof s==='string'?lookup(s):s, current:()=>locale, set, apply, write });
})();
