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
  assert.deepEqual(Array.from(visible.glyphs,({el})=>el.style.marginInlineStart??''),['','','','0.36em','','','']);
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
 f.k.loadLyrics('[00:01.00]ab cd','lrc');
 const line=f.k.getLyrics()[0],p=f.f.buildPlans([line],20,4)[0];
 assert.deepEqual(Array.from(p.segments,s=>Array.from(s,g=>g.char).join('')),['ab','cd']);
 const x=f.f.createColumn(p,20);
 assert.equal(x.glyphs[2].el.style.marginInlineStart,undefined);
 assert.ok(x.glyphs[2].startMs>x.glyphs[1].startMs);
});
test('vertical CSS inline axis drives the gap rather than adding visible glyphs',()=>{
 const css=read('public/css/display.css');
 assert.match(css,/\.cf-col\s*\{[^}]*writing-mode:\s*vertical-rl/);
});
