'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const raw=fs.readFileSync(process.env.COLUMNFLOW_BASE || path.join(__dirname,'../public/js/lyric-template-columnflow.js'),'utf8');
const engine=fs.readFileSync(process.env.COLUMNFLOW_KARAOKE || path.join(__dirname,'../public/js/karaoke.js'),'utf8');
const anchor='  LyricTemplates.register({';
assert.ok(raw.includes(anchor));
const template=raw.replace(anchor,'  window.f={buildPlans,createColumn,applyGlyphStates,render:computeAndRender,shown:()=>Array.from(cols.keys()).sort((a,b)=>a-b),col:ord=>cols.get(ord)};\n'+anchor);
function fixture({height=720,variant='sen'}={}){
 const body=node(),container=node(),active=node(),history=node(),registry=new Map();
 body.dataset.columnflowVariant=variant;
 function node(){
  const classes=new Set();const rect={left:0,right:40,top:0,bottom:40,width:40,height:40};
  return {children:[],dataset:{},style:{setProperty(n,v){this[n]=v;}},textContent:'',
   classList:{add(...v){v.forEach(c=>classes.add(c));},remove(...v){v.forEach(c=>classes.delete(c));},toggle(c,v){if(v)classes.add(c);else classes.delete(c);},contains:c=>classes.has(c)},
   clientHeight:height,clientWidth:1200,getBoundingClientRect:()=>rect,querySelector:()=>null,querySelectorAll:()=>[],
   appendChild(n){n.parentNode=this;this.children.push(n);},removeChild(n){this.children=this.children.filter(x=>x!==n);n.parentNode=null;},
   set innerHTML(_){this.children=[];},setAttribute(){}};
 }
 const box=vm.createContext({console:{log(){},warn(){}},StylePresets:{init(){},getParams:()=>({animation:{}})},
  LyricTemplates:{register(t){registry.set(t.id,t);},get:id=>registry.get(id),has:id=>registry.has(id)},
  document:{body,documentElement:{},createElement:()=>node()},window:{innerHeight:height,innerWidth:1200},
  getComputedStyle:()=>({getPropertyValue:()=>''}),setTimeout(){},
 });
 vm.runInContext([read('public/js/shared-utils.js'),engine,read('public/js/lyric-motion-kernel.js'),template].join('\n'),box);
 const k=vm.runInContext('KaraokeEngine',box), m=vm.runInContext('LyricMotion',box);
 k.init({container,active,history});k.setFastMode(true);
 if(!container.children.some(n=>n.id==='columnflow-root'))registry.get('columnflow').mount(container);
 return {k,m,f:box.window.f,body,box,template:registry.get('columnflow')};
}
const flat=p=>p.segments.flat();
const sample='[00:20.00]<600>Sky<0,200> <200,100>blue<300,300>';
test('timed English separator becomes an unanimated inline gap without moving the glyph clock',()=>{
 for(const variant of ['sen','fuda']){
  const f=fixture({variant});
  const parsed=[{time:20000,duration:600,text:'Sky blue',words:[{text:'Sky',start:0,duration:200},{text:' ',start:200,duration:100},{text:'blue',start:300,duration:300}]}];
  f.k.loadLyrics(sample,'krc',parsed);const lines=f.k.getLyrics();
  assert.equal(lines[0].text,'Sky blue');
  const p=f.f.buildPlans(lines,24,4)[0],g=flat(p);
  assert.equal(g.length,7);assert.equal(g[3].char,'b');assert.equal(g[3].startMs,20300);
  assert.equal(g[3].wordGapBefore,true);
  const visible=f.f.createColumn(p,24);
  // 英文整個字橫躺成一塊：字距留在「字」這一塊的前面，不在字母上
  assert.deepEqual(Array.from(visible.glyphs,({el})=>el.style.marginInlineStart??''),['','','','','','','']);
  assert.equal(visible.words.length,2);
  assert.deepEqual(Array.from(visible.words,w=>w.firstGlyph),[0,3]);
  assert.deepEqual(Array.from(visible.words,w=>w.el.style.marginInlineStart??''),['','0.36em']);
  assert.equal(visible.glyphs[3].el.parentNode,visible.words[1].el);
  f.f.applyGlyphStates(visible,20250,true);assert.equal(visible.glyphs[3].el.classList.contains('cf-on'),false);
  f.f.applyGlyphStates(visible,20300,true);assert.equal(visible.glyphs[3].el.classList.contains('cf-cur'),true);
 }
});
test('plain English LRC keeps spacing after punctuation, but CJK and unspaced spans do not grow gaps',()=>{
 const f=fixture();
 f.k.loadLyrics('[00:01.00]Hello, world\n[00:05.00]天 空\n[00:09.00]あ い\n[00:11.00]하 늘\n[00:15.00]unbroken\n[00:20.00]１２ ３４','lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),24,4);
 assert.deepEqual(Array.from(plans, p=>Array.from(flat(p).filter(g=>g.wordGapBefore),g=>g.char)),[['w'],[],[],[],[],[]]);
});
test('when the column must wrap there is no leading gap or extra timing on the next column',()=>{
 const f=fixture({height:100});
 f.k.loadLyrics('[00:01.00]abcd efgh','lrc');
 const line=f.k.getLyrics()[0],p=f.f.buildPlans([line],20,4)[0];
 assert.deepEqual(Array.from(p.segments,s=>Array.from(s,g=>g.char).join('')),['abcd','efgh']);
 const x=f.f.createColumn(p,20);
 assert.equal(x.glyphs[4].el.style.marginInlineStart,undefined);
 assert.equal(x.words[1].el.style.marginInlineStart,undefined);
 assert.ok(x.glyphs[4].startMs>x.glyphs[3].startMs);
});
const chars=p=>Array.from(p.segments,s=>Array.from(s,g=>g.char).join(''));
const sideways=p=>Array.from(flat(p).filter(g=>g.sideways),g=>g.char).join('');
test('English words lie sideways as whole words; a lone letter and one or two digits stay upright',()=>{
 const f=fixture();
 f.k.loadLyrics("[00:01.00]凌晨的 Tokyo 還亮著\n[00:05.00]第 2 次的 24 小時 A 計畫 OK\n[00:09.00]Don't say goodbye, 我還在\n[00:13.00]全部都是中文 2 次\n[00:17.00]Room 1024 I do",'lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),24,4);
 assert.equal(sideways(plans[0]),'Tokyo');
 assert.equal(sideways(plans[1]),'OK');            // 2、24、A 直立
 assert.equal(sideways(plans[2]),"Don'tsaygoodbye,"); // 撇號、逗號跟著英文字
 assert.equal(sideways(plans[3]),'');
 assert.equal(sideways(plans[4]),'Room1024Ido');   // 英文句子裡的單一字母、長數字一起橫躺
 const words=new Set(flat(plans[2]).filter(g=>g.sideways).map(g=>g.wordId));
 assert.equal(words.size,3);
});
test('a sideways English word takes less column room than upright letters and is never split across columns',()=>{
 const f=fixture({height:200});
 f.k.loadLyrics('[00:01.00]paper boats river\n[00:05.00]paper boats river stone','lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),20,4);
 // 200px 高、20px 字：直立時 15 個字母要 3 欄、還會切在字中間；橫躺後一個字母約半格。
 // 三個字只比一欄長一點點：現在整句縮小一點排成一欄，不再把第三個字單獨換到下一欄。
 assert.deepEqual(chars(plans[0]),['paperboatsriver']);
 assert.ok(plans[0].scale>=0.85&&plans[0].scale<1);
 // 四個字真的放不下：平均切成兩欄，而且只切在字跟字之間。
 assert.deepEqual(chars(plans[1]),['paperboats','riverstone']);
});
test('paper-tag look groups each sideways word into one tag element that lights up with its first letter',()=>{
 const f=fixture({variant:'fuda'});
 f.k.loadLyrics('[00:20.00]<600>Sky<0,200> <200,100>blue<300,300>','krc',[{time:20000,duration:600,text:'Sky blue',words:[{text:'Sky',start:0,duration:200},{text:' ',start:200,duration:100},{text:'blue',start:300,duration:300}]}]);
 const p=f.f.buildPlans(f.k.getLyrics(),24,4)[0],x=f.f.createColumn(p,24);
 f.f.applyGlyphStates(x,20100,true);
 assert.deepEqual(Array.from(x.words,w=>w.el.classList.contains('cf-on')),[true,false]);
 f.f.applyGlyphStates(x,20300,true);
 assert.deepEqual(Array.from(x.words,w=>w.el.classList.contains('cf-on')),[true,true]);
 f.f.applyGlyphStates(x,20000,true); // 倒帶
 assert.deepEqual(Array.from(x.words,w=>w.el.classList.contains('cf-on')),[true,false]);
 f.f.applyGlyphStates(x,99999,false);
 assert.deepEqual(Array.from(x.words,w=>w.el.classList.contains('cf-on')),[true,true]);
});
test('vertical CSS inline axis drives the gap rather than adding visible glyphs',()=>{
 const css=read('public/css/display.css');
 assert.match(css,/\.cf-col\s*\{[^}]*writing-mode:\s*vertical-rl/);
});

// ─── 以下四組：只超出一點點就縮小、換欄要平均又自然、新句不蓋舊句、兩位數字擠一格 ───
// 測試環境量不到實際字高，模板會退回固定值：一個直立字高 1.34 個字級、一欄寬 1.6 個字級。
const cjk=n=>Array.from({length:n},(_,i)=>String.fromCodePoint(0x4e00+i*7)).join('');
const lrc=texts=>texts.map((t,i)=>`[00:${String(1+i*3).padStart(2,'0')}.00]${t}`).join('\n');
const lens=p=>Array.from(p.segments,s=>s.length);
// 把「詞」固定成每 size 個字一組，測試結果才不會跟著執行環境的分詞字典變
const stubWords=(f,size)=>{f.m.buildDisplayWords=words=>{const out=[];words.forEach((w,i)=>{if(i%size===0)out.push({graphemes:[]});out[out.length-1].graphemes.push(...f.m.buildGraphemeTimings(w));});return out;};};
test('a line that is only slightly too long shrinks into one column instead of wrapping',()=>{
 const f=fixture({height:500});stubWords(f,1);
 // 500px 高、20px 字：一欄不縮小放得下 16 個字。
 f.k.loadLyrics(lrc([cjk(16),cjk(17),cjk(18),cjk(19)]),'lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),20,4);
 assert.deepEqual(lens(plans[0]),[16]);assert.equal(plans[0].scale,1);
 for(const p of [plans[1],plans[2]]){
  assert.equal(p.segments.length,1);            // 多一兩個字：不換欄
  assert.ok(p.scale>=0.85&&p.scale<1,String(p.scale)); // 整句縮小，但不低於 85%
  const x=f.f.createColumn(p,20);
  assert.equal(x.el.style.fontSize,`${Number((20*p.scale).toFixed(2))}px`);
 }
 // 再長就得縮到 85% 以下：這時才換欄，而且不會剩一個字孤伶伶一欄
 assert.equal(plans[3].segments.length,2);assert.equal(plans[3].scale,1);
 assert.ok(Math.min(...lens(plans[3]))>=9);
});
test('a real wrap uses the fewest columns and spreads the glyphs evenly',()=>{
 const small=fixture({height:260});stubWords(small,1);
 small.k.loadLyrics(lrc([cjk(14)]),'lrc');
 assert.deepEqual(lens(small.f.buildPlans(small.k.getLyrics(),20,4)[0]),[7,7]); // 不是 11＋3
 const f=fixture({height:500});stubWords(f,1);
 f.k.loadLyrics(lrc([cjk(28),cjk(50)]),'lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),20,4);
 assert.deepEqual(lens(plans[0]),[14,14]);
 assert.deepEqual(lens(plans[1]).sort(),[16,17,17]);
});
test('wraps prefer punctuation, then word boundaries, and keep punctuation on the right side of the break',()=>{
 const f=fixture({height:500});stubWords(f,2);
 f.k.loadLyrics(lrc([
  cjk(12)+'，'+cjk(16),           // 逗號在平均切點前兩個字：斷在逗號後
  cjk(14)+'，'+cjk(14),           // 平均切點剛好在逗號前：逗號不能跑到下一欄開頭
  cjk(13)+'「'+cjk(13)+'」',      // 平均切點剛好在上引號後：上引號不能留在欄尾，改成從上引號開始新的一欄
  cjk(26),                        // 沒有標點：詞是兩個字一組，不把詞切開
  cjk(10)+' '+cjk(16),            // 中文句子裡的空白是分段：斷在空白處
 ]),'lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),20,4);
 assert.deepEqual(lens(plans[0]),[13,16]);assert.equal(chars(plans[0])[0].slice(-1),'，');
 assert.deepEqual(lens(plans[1]),[15,14]);
 assert.deepEqual(lens(plans[2]),[13,15]);assert.equal(chars(plans[2])[1][0],'「');
 for(const p of plans)for(const col of chars(p)){
  assert.doesNotMatch(col,/^[，。」』）、！？]/u);
  assert.doesNotMatch(col,/[「『（]$/u);
 }
 assert.equal(lens(plans[3])[0]%2,0);
 assert.deepEqual(lens(plans[4]),[10,16]);
});
test('wraps never cut an English word and never leave a single glyph in the last column',()=>{
 for(const height of [160,200,260,340]){
  const f=fixture({height});
  const texts=['paper boats river stone bridge lantern harbor','slow rivers carry every quiet lantern home again tonight','走到 harbor 的盡頭再回頭看 lantern 還亮著嗎','a b c d e f g h i j k l m n o p'];
  f.k.loadLyrics(lrc(texts),'lrc');
  f.f.buildPlans(f.k.getLyrics(),20,4).forEach((p,i)=>{
   const words=texts[i].split(/\s+/).flatMap(w=>/^[a-z]+$/.test(w)?[w]:Array.from(w));
   // 每一欄都剛好是完整的字接起來的：把各欄接回去要等於原句，而且欄的邊界都落在字的邊界上
   let rest=words.slice();
   for(const col of chars(p)){
    let taken='';
    while(taken.length<col.length&&rest.length)taken+=rest.shift();
    assert.equal(taken,col,`${height}px：${texts[i]} → ${chars(p).join(' / ')}`);
   }
   assert.equal(rest.length,0);
   if(p.segments.length>1)assert.ok(p.segments[p.segments.length-1].length>=2,`${height}px：${chars(p).join(' / ')}`);
  });
 }
});
// 一首很擠的歌：每句都很長，最多留六句，全部擠在同一側
const crowded=()=>lrc(Array.from({length:14},(_,i)=>cjk(i%3===0?44:i%3===1?30:9)));
const visibleAt=(plans,idx,maxLines)=>plans.filter(p=>p.ord<=idx&&p.ord>idx-maxLines&&p.hideAt>idx);
const overlap=(a,b)=>a.left<b.left+b.width&&b.left<a.left+a.width&&a.top<b.top+b.height&&b.top<a.top+a.height;
test('placement keeps every visible line clear of the others, inside the root and outside the centre safe zone',()=>{
 for(const placement of ['left','right','split'])for(const maxLines of [1,2,4,6])for(const variant of ['sen','fuda']){
  const f=fixture({variant});f.body.dataset.columnflowPlacement=placement;
  f.k.loadLyrics(crowded(),'lrc');
  const plans=f.f.buildPlans(f.k.getLyrics(),34,maxLines);
  const tag=`${placement} ${maxLines} ${variant}`;
  for(const p of plans){
   const b=p.box;
   assert.ok(b.left>=8&&b.left+b.width<=1200-8&&b.top>=0&&b.top+b.height<=720-8,`${tag} 第 ${p.ord} 句跑出畫面`);
   // 預設安全距離 11%：中央 39%～61% 不能有直行
   assert.ok(b.left+b.width<=1200*0.39||b.left>=1200*0.61,`${tag} 第 ${p.ord} 句進了中央保留區`);
   if(placement!=='split')assert.equal(b.left<600?'left':'right',placement);
   // 被擠掉一定是被「比較新、而且同時在畫面上」的句子擠掉
   if(p.hideAt!==Infinity)assert.ok(p.hideAt>p.ord&&p.hideAt<p.ord+maxLines,tag);
  }
  for(let idx=0;idx<plans.length;idx+=1){
   const seen=visibleAt(plans,idx,maxLines);
   assert.ok(seen.includes(plans[idx]),`${tag}：正在唱的句子一定看得到`);
   for(const a of seen)for(const b of seen)if(a.ord<b.ord)assert.equal(overlap(a.box,b.box),false,`${tag}：第 ${a.ord} 句跟第 ${b.ord} 句疊在一起`);
  }
 }
});
test('when there is no free spot the covered older line fades out early, and the picture depends only on the time',()=>{
 const f=fixture();f.body.dataset.columnflowPlacement='left';f.body.dataset.columnflowMaxLines='6';
 f.k.loadLyrics(crowded(),'lrc');const lines=f.k.getLyrics();
 const plans=f.f.buildPlans(lines,34,6);
 // 同樣的歌詞跟設定，再算一次，落點跟「被誰擠掉」完全一樣
 const again=f.f.buildPlans(lines,34,6);
 assert.deepEqual(Array.from(again,p=>[p.box.left,p.box.top,p.hideAt]),Array.from(plans,p=>[p.box.left,p.box.top,p.hideAt]));
 const pushed=plans.filter(p=>p.hideAt!==Infinity);
 assert.ok(pushed.length>0,'這首歌要擠到有句子被提早擠掉，才測得到這條路');
 const expected=idx=>Array.from(visibleAt(plans,idx,6),p=>p.ord);
 const at=ord=>lines[plans[ord].lineIndex].time+10;
 // 正常往前播：每一刻畫面上的句子就是「視窗內、還沒被擠掉」的那些
 const elOf=new Map();
 for(let idx=0;idx<plans.length;idx+=1){
  f.f.render(at(idx),lines);
  assert.deepEqual(Array.from(f.f.shown()),expected(idx),`播到第 ${idx} 句`);
  for(const p of pushed)if(p.hideAt===idx&&elOf.has(p.ord))assert.equal(elOf.get(p.ord).classList.contains('cf-dead'),true,'被擠掉的句子走原本的淡出');
  f.f.shown().forEach(ord=>elOf.set(ord,f.f.col(ord).el));
  f.f.render(at(idx)+16,lines);  // 下一幀：被擠掉的不會又冒出來
  assert.deepEqual(Array.from(f.f.shown()),expected(idx));
 }
 // 倒帶到「擠人的那一句」出現之前：被擠掉的句子照原位回來
 const victim=pushed[0];
 f.f.render(at(victim.hideAt-1),lines);
 assert.ok(f.f.shown().includes(victim.ord));
 assert.equal(f.f.col(victim.ord).el.style.left,`${victim.box.left}px`);
 assert.equal(f.f.col(victim.ord).el.style.top,`${victim.box.top}px`);
 // 再往前、往後亂跳：畫面只跟時間有關，跟怎麼跳到這裡無關
 for(const idx of [plans.length-1,2,victim.hideAt,0,7,victim.hideAt+1,5]){
  f.f.render(at(idx),lines);
  assert.deepEqual(Array.from(f.f.shown()),expected(idx),`跳到第 ${idx} 句`);
  for(const ord of f.f.shown())assert.equal(f.f.col(ord).el.style.left,`${plans[ord].box.left}px`);
 }
});
test('split placement moves a line to the other side before pushing an older line out',()=>{
 const one=fixture();one.body.dataset.columnflowPlacement='left';
 const both=fixture();both.body.dataset.columnflowPlacement='split';
 const count=f=>{f.k.loadLyrics(crowded(),'lrc');return f.f.buildPlans(f.k.getLyrics(),34,4).filter(p=>p.hideAt!==Infinity).length;};
 assert.ok(count(both)<count(one));
});
test('exactly two digits among CJK text share one cell and light up with the first digit',()=>{
 const text='第 2 次的 24 小時\n[00:05.00]2046 年的夏天\n[00:09.00]倒數 10 9 8\n[00:13.00]１２ 月的 3.14 倍\n[00:17.00]Room 24 的 12 點';
 const f=fixture();f.k.loadLyrics('[00:01.00]'+text,'lrc');
 const plans=f.f.buildPlans(f.k.getLyrics(),20,4);
 const cells=p=>Array.from(flat(p),g=>g.char);
 assert.deepEqual(cells(plans[0]),['第','2','次','的','24','小','時']);
 assert.deepEqual(cells(plans[1]),['2','0','4','6','年','的','夏','天']);   // 三位以上照舊
 assert.deepEqual(cells(plans[2]),['倒','數','10','9','8']);
 assert.deepEqual(cells(plans[3]),['１','２','月','的','3','.','1','4','倍']); // 全形數字、小數不並排
 assert.deepEqual(cells(plans[4]).slice(-3),['的','12','點']);
 assert.equal(sideways(plans[4]),'Room24');                                  // 接在英文後面的數字照舊跟著橫躺
 // 佔一格：7 個字的句子就是 7 格高
 assert.ok(Math.abs(plans[0].heightPx-7*20*1.34)<0.01);
 // 跟著第一個數字的時間亮：拿舊的直立排法（不並排）來對時間
 const old=fixture();old.body.dataset.columnflowLatin='upright';old.k.loadLyrics('[00:01.00]'+text,'lrc');
 const apart=flat(old.f.buildPlans(old.k.getLyrics(),20,4)[0]);
 assert.deepEqual(Array.from(apart,g=>g.char),['第','2','次','的','2','4','小','時']);
 const pair=flat(plans[0])[4];
 assert.equal(pair.startMs,apart[4].startMs);
 const x=f.f.createColumn(plans[0],20);
 assert.equal(x.glyphs.length,7);
 assert.equal(x.glyphs[4].el.className,'cf-g cf-tcy');assert.equal(x.glyphs[4].el.textContent,'24');
 assert.equal(x.glyphs[3].el.className,'cf-g');
 f.f.applyGlyphStates(x,pair.startMs-1,true);assert.equal(x.glyphs[4].el.classList.contains('cf-on'),false);
 f.f.applyGlyphStates(x,pair.startMs,true);assert.equal(x.glyphs[4].el.classList.contains('cf-cur'),true);
 assert.match(read('public/css/display.css'),/\.cf-g\.cf-tcy\s*\{[^}]*text-combine-upright:\s*all/);
});

function changeFaceFixture(text,entrance='native'){
 const f=fixture({height:280});
 const face={fontFamily:'Narrow',fontWeight:'400',getPropertyValue:()=>''};
 f.body.dataset.columnflowEntrance=entrance;
 f.box.getComputedStyle=()=>face;
 const canvas={measureText(s){
  // 兩字型的既有英文抽樣同寬，只有歌詞裡的單字母與橫躺置中不同。
  const wide=face.fontFamily==='Wide'||face.fontWeight==='700';
  return {width:s.length>1?120:wide?30:7,actualBoundingBoxAscent:wide||face.fontFamily==='Raised'?20:12};
 }};
 const create=f.box.document.createElement;
 f.box.document.createElement=tag=>tag==='canvas'?{getContext:()=>canvas}:create(tag);
 f.k.loadLyrics(lrc([text,'後一句']),'lrc');
 const ctx={getLyrics:()=>f.k.getLyrics(),getCurrentTimeMs:()=>2500};
 f.template.onSeek(2500,ctx);
 return {...f,face,ctx,apply:()=>f.template.onSettings({},ctx)};
}
test('an installed Latin font change rewraps the paused column without replaying already lit glyphs',()=>{
 for(const entrance of ['native','drift']){
  const q=changeFaceFixture('Well well well well well',entrance);
  const before=q.f.col(0);assert.ok(before.onCount>0&&before.onCount<before.glyphs.length);
  q.apply();assert.equal(q.f.col(0),before);
  q.face.fontFamily='Wide';q.apply();
  const after=q.f.col(0);
  assert.notEqual(after,before);
  assert.ok(after.el.children.length>before.el.children.length);
  assert.equal(after.onCount,before.onCount);assert.equal(after.currentGlyph,before.currentGlyph);
  assert.deepEqual(Array.from(after.glyphs,g=>[g.el.textContent,g.startMs]),Array.from(before.glyphs,g=>[g.el.textContent,g.startMs]));
  for(const [i,{el}] of after.glyphs.entries()){
   assert.equal(el.classList.contains('cf-on'),i<before.onCount);
   assert.equal(el.style.animationName==='none',i<before.onCount&&entrance==='drift');
  }
  q.apply();assert.equal(q.f.col(0),after);
  q.template.onSeek(1000,q.ctx);q.template.onFrame(2600,q.ctx);
  assert.equal(q.f.col(0),after);assert.ok(after.onCount>=before.onCount);
  assert.notEqual(after.glyphs[before.onCount-1].el.style.animationName,'none');
 }
});
test('weight changes use the installed font; unrelated changes and upright lines retain their nodes',()=>{
 for(const text of ['Well well well well well','今日は空が明るい','今天的天空很藍']){
  const q=changeFaceFixture(text),before=q.f.col(0);
  q.face.color='red';q.apply();assert.equal(q.f.col(0),before);
  q.face.fontWeight='700';q.apply();
  if(text.startsWith('Well'))assert.ok(q.f.col(0).el.children.length>before.el.children.length);
  else assert.equal(q.f.col(0),before);
 }
});
test('typing an unresolved family does not replay the column; equal widths still update the Latin baseline',()=>{
 const q=changeFaceFixture('Well well well well well','drift');
 const item=q.f.col(0),style=item.el.parentNode.style;
 const before=style['--cf-lat-nudge'];
 for(const name of ['R','Ra','Rai','Raised']){
  q.face.fontFamily=name;q.apply();assert.equal(q.f.col(0),item);
  if(name!=='Raised')assert.equal(style['--cf-lat-nudge'],before);
 }
 assert.notEqual(style['--cf-lat-nudge'],before);
 q.template.onLyricsLoaded([],q.ctx);q.template.destroy();
});
