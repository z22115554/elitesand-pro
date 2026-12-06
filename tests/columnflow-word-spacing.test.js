'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const raw=fs.readFileSync(process.env.COLUMNFLOW_BASE || path.join(__dirname,'../public/js/lyric-template-columnflow.js'),'utf8');
const engine=fs.readFileSync(process.env.COLUMNFLOW_KARAOKE || path.join(__dirname,'../public/js/karaoke.js'),'utf8');
const anchor='  LyricTemplates.register({';
assert.ok(raw.includes(anchor));
const template=raw.replace(anchor,'  window.f={buildPlans,createColumn,applyGlyphStates};\n'+anchor);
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
 vm.runInContext([engine,read('public/js/lyric-motion-kernel.js'),template].join('\n'),box);
 const k=vm.runInContext('KaraokeEngine',box), m=vm.runInContext('LyricMotion',box);
 k.init({container,active,history});k.setFastMode(true);
 if(!container.children.some(n=>n.id==='columnflow-root'))registry.get('columnflow').mount(container);
 return {k,m,f:box.window.f};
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
 f.k.loadLyrics('[00:01.00]paper boats river','lrc');
 const line=f.k.getLyrics()[0];
 // 200px 高、20px 字：一欄 6 格。直立時 15 個字母要 3 欄、還會切在字中間；
 // 橫躺後一個字母約半格，兩個字一欄，第三個字整個換到下一欄。
 assert.deepEqual(chars(f.f.buildPlans([line],20,4)[0]),['paperboats','river']);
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
