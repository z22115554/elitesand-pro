'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/practice/card-pool.js'), 'utf8'), { window, setTimeout });
const { eligible, simulate, compose, reusableStock, hasChanges } = window.PracticeArtPool;
const rows = [35,30,30,5].map((weight,i) => ({
  profileId: String(i), slot: 'slot' + i, weight, series: i === 3 ? '2' : 'all',
  minGrade: i === 3 ? 'SSR' : 'N', hidden: i === 3, limit: i === 3 ? 2 : 0,
  portrait: { signature: 'ink' + i, assetId: 'local-' + i },
}));

test('pool preview observes grade and series and replenishes simulated stock between trials', () => {
  const grades = ['N','R','SR','SSR','UR','LR'];
  assert.equal(eligible(rows, grades, 'SR','2').length,3);
  assert.equal(eligible(rows, grades, 'LR','1').length,3);
  assert.equal(eligible(rows, grades, 'SSR','2').length,4);
  for (const n of [100,1000]) {
    const counts = simulate(rows,n,() => .999);
    assert.equal(counts.get('3'),2);
    assert.equal(counts.get('2'),n-2);
  }
  assert.equal(simulate(rows,1,() => .35).get('1'),1);
});

test('only reuse a recent inventory check for the same event revision and bound account', () => {
  const pool = {id: 'winter', revision: 3};
  const account = {login: 'host', bound: true};
  const stock = {pool: pool.id, revision: 3, login: account.login, checked: 100};
  assert.ok(reusableStock(stock, pool, account, 60_099));
  assert.equal(reusableStock(stock, pool, account, 60_100), false);
  assert.equal(reusableStock(stock, pool, account, 50), false);
  assert.equal(reusableStock(stock, {...pool, id: 'summer'}, account, 101), false);
  assert.equal(reusableStock(stock, {...pool, revision: 4}, account, 101), false);
  assert.equal(reusableStock(stock, pool, {...account, login: 'another'}, 101), false);
  assert.equal(reusableStock(stock, pool, {...account, bound:false}, 101), false);
  assert.equal(reusableStock(stock, pool, undefined, 101), false);
  assert.equal(reusableStock({pool:pool.id}, pool, account, 101), false);
});

test('an unfinished edition limit stays required across row edits and a restored draft; explicit zero still means unlimited',async()=>{
  const source=fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8');
  // The only simulated validity rules here are those on the shipped number inputs.
  class Node {
    constructor(tag,cls,...kids){Object.assign(this,{tag,cls,children:[],dataset:{},events:{},style:{},classList:{add(){},toggle(){}}});this.append(...kids);}
    append(...kids){this.children.push(...kids.filter(Boolean));}
    replaceChildren(...kids){this.children=[];this.append(...kids);}
    nodes(){return this.children.filter(n=>n instanceof Node).flatMap(n=>[n,...n.nodes()]);}
    addEventListener(k,f){this.events[k]=f;} setAttribute(){} before(){} scrollIntoView(){}
    get isConnected(){return true;}
    set value(v){this.raw=String(v??'');} get value(){return this.raw??'';}
    get valueAsNumber(){return this.value===''?NaN:Number(this.value);}
    reportValidity(){return this.disabled||(this.type!=='number'?(!this.required||!!this.value):
      this.value!==''&&Number.isInteger(this.valueAsNumber)&&this.valueAsNumber>=this.min&&this.valueAsNumber<=this.max);}
    querySelectorAll(sel){return sel==='input[type=number]'?this.nodes().filter(n=>n.type==='number'):[];}
  }
  for(const explicit of [0,7]){
    const el=(tag,cls,...kids)=>new Node(tag,cls,...kids);
    const root=el('div'), saved=[],session=new Map(),events={};
    const profiles=['base','rare','extra'].map(id=>({id,name:id})),settings={artPool:{id:'live',revision:1,name:'Test',startAt:'',endAt:'',
      entries:[{profileId:'base',minGrade:'N',series:'all',hidden:false,weight:10,limit:0}]}};
    const helpers={el,t:k=>k,notify(){},localTimeInput:v=>v,asset:async()=>{throw Error('no art');},
      makeSelect:(name,_opts,value,select)=>Object.assign(el('select'),{name,value,select}),
      makeBtn:(name,act)=>Object.assign(el('button'),{name,act}),reload:async()=>paint(),
      rpc:async(key,p)=>{assert.equal(key,'update');saved.push(p.artPool);settings.artPool={...p.artPool,revision:2};}};
    let win;
    function boot(){
      win={ElitesandShell:{},I18n:{t:k=>k},addEventListener:(k,f)=>{events[k]=f}};
      vm.runInNewContext(source,{window:win,document:{dispatchEvent(){}},CustomEvent:class{},structuredClone,clearTimeout,
        sessionStorage:{getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)}});
      paint();
    }
    function paint(){root.replaceChildren();win.PracticeArtPool.render(root,{getMeta:()=>({grades:[{id:'N'},{id:'LR'}],series:[{index:0,title:'All'}]})},
      {profiles,settings},helpers);}
    const find=name=>root.nodes().filter(n=>n.name===name),add=id=>find('art.add')[0].select(id);
    const limits=()=>root.nodes().filter(n=>n.type==='number'&&n.max===500);
    const input=v=>{const n=limits()[1];n.value=v;n.oninput();};
    boot();assert.equal(limits()[0].disabled,true);add('rare');input(10);input('');
    for(const b of find('art.apply'))await b.act();
    assert.equal(saved.length,0);
    add('extra');assert.equal(limits()[1].value,'');
    find('art.remove')[2].act();assert.equal(limits()[1].value,'');
    events.pagehide();boot();assert.equal(limits()[1].value,'');
    for(const v of ['',-1,501,2.5]){input(v);for(const b of find('art.apply'))await b.act();}
    assert.equal(saved.length,0);
    input(explicit);await find('art.apply')[explicit===0?0:1].act();
    assert.equal(saved.length,1);assert.equal(saved[0].entries.find(e=>e.profileId==='rare').limit,explicit);
    assert.equal(limits()[1].disabled,true);assert.equal(limits()[1].value,String(explicit));
  }
});

test('unsaved changes include first event, copies and edits, but exclude a blank or reverted editor', () => {
  const blank = {id:'', name:'', startAt:'', endAt:'', entries:[]};
  const saved = {...blank, id:'event1', name:'Winter', entries:rows};
  const baseline = JSON.stringify(saved);
  assert.equal(hasChanges(null, baseline), false);
  assert.equal(hasChanges(blank, baseline), false);
  assert.equal(hasChanges({...blank, name:'first'}, 'null'), true);
  assert.equal(hasChanges({...blank, entries:rows}, baseline), true);
  const draft = structuredClone(saved);
  assert.equal(hasChanges(draft, baseline), false);
  draft.entries[0].weight++;
  assert.equal(hasChanges(draft, baseline), true);
  draft.entries[0].weight--;
  assert.equal(hasChanges(draft, baseline), false);
});

test('open card pool follows saved campaign boundaries without changing an unsaved form', () => {
  const source=fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8');
  const at=Date.parse('2026-12-21T12:00:00Z'),end=at+3600000;
  let clock=at-30000,seq=0;
  const timers=new Map(),listeners={},requests=[];
  class Clock extends Date {static now(){return clock}}
  class N {
    constructor(tag,cls,...kids){Object.assign(this,{tag,cls,kids:[],events:{},dataset:{},style:{},
      classList:{add(){},toggle(){}}});this.append(...kids);}
    append(...kids){this.kids.push(...kids.filter(Boolean));}
    replaceChildren(...kids){this.kids=[];this.append(...kids);}
    setAttribute(key,val){this[key]=val;}
    addEventListener(k,fn){(this.events[k]??=[]).push(fn);}
    before(){} scrollIntoView(){}
    find(pred){if(pred(this))return this;for(const k of this.kids)if(k instanceof N){const hit=k.find(pred);if(hit)return hit}}
  }
  const root=new N('main'),doc={hidden:false,dispatchEvent(){},addEventListener:(k,fn)=>{listeners[k]=fn;},
    getElementById:id=>root.find(n=>n.id===id)};
  const w={addEventListener(){},removeEventListener(){}};
  vm.runInNewContext(source,{window:w,document:doc,Date:Clock,structuredClone,CustomEvent:class{},
    setTimeout:(fn,ms)=>{timers.set(++seq,{fn,at:clock+ms});return seq;},clearTimeout:id=>timers.delete(id)});
  const el=(tag,cls,...kids)=>new N(tag,cls,...kids);
  const helpers={el,t:k=>k,makeBtn:(k,fn)=>Object.assign(el('button'),{onclick:fn}),
    makeSelect:()=>el('select'),localTimeInput:s=>s||'',rpc:(...args)=>requests.push(args),
    reload:()=>requests.push('reload'),asset:()=>Promise.resolve(null)};
  const pool={id:'winter',name:'Winter',startAt:new Date(at).toISOString(),endAt:new Date(end).toISOString(),
    entries:[{profileId:'p',weight:10,minGrade:'N',series:'all',limit:0,hidden:false}],removed:[]};
  const render=p=>{root.replaceChildren();w.PracticeArtPool.render(root,{getMeta:()=>({grades:[{id:'N'}],series:[{index:0,title:'x'}]})},
    {settings:{artPool:p},profiles:[]},helpers);return root.find(n=>n.role==='status'&&n.cls==='pc-section-sub'&&n.textContent);};
  const now=n=>{clock=n;for(const [id,timer] of [...timers])if(timer.at<=clock){timers.delete(id);timer.fn();}};
  const header=render(pool);assert.equal(header.textContent,'Winter · periodUpcoming');
  const group=root.find(n=>n.cls==='pc-pool-card pc-art-editor'),name=root.find(n=>n.placeholder==='art.placeholder');
  const start=root.find(n=>n.type==='datetime-local'&&n.value===pool.startAt),finish=root.find(n=>n.type==='datetime-local'&&n.value===pool.endAt);
  start.value='2027-01-01T10:00';start.oninput();finish.value='2027-01-01T11:00';finish.oninput();
  name.value='unsaved name';name.oninput();for(const cb of group.events.input)cb();
  const draft='art.draft　｜　Winter · ';
  assert.equal(header.textContent,draft+'periodUpcoming');
  const scheduledStart=[...timers.values()][0]?.at;
  now(at-1);assert.equal(header.textContent,draft+'periodUpcoming');
  now(at);assert.equal(header.textContent,draft+'art.active');assert.equal(scheduledStart,at);
  assert.equal([...timers.values()][0].at,end);
  now(end-1);assert.equal(header.textContent,draft+'art.active');
  doc.hidden=true;listeners.visibilitychange?.();now(end+4000);
  doc.hidden=false;listeners.visibilitychange?.();assert.equal(header.textContent,draft+'periodEnded');
  assert.equal(name.value,'unsaved name');assert.equal(start.value,'2027-01-01T10:00');assert.equal(finish.value,'2027-01-01T11:00');assert.deepEqual(requests,[]);assert.equal(timers.size,0);
  clock=at+1000;const reopened=render(pool);assert.ok(reopened.textContent.endsWith('Winter · art.active'));
  now(end-1);assert.ok(reopened.textContent.endsWith('art.active'));
  now(end);assert.ok(reopened.textContent.endsWith('periodEnded'));assert.equal(timers.size,0);
  const paused=render({...pool,paused:true});now(end+5000);assert.ok(paused.textContent.endsWith('art.paused'));
  assert.equal(timers.size,0);
  clock=at-30000;const prior=render(pool);const late=[...timers.values()][0].fn;
  const other=render({...pool,id:'summer',name:'Summer',startAt:'',endAt:''});
  now(at);late();assert.ok(other.textContent.endsWith('Summer · art.active'));
  assert.ok(prior.textContent.endsWith('Winter · periodUpcoming'),'detached header is never changed');
  root.replaceChildren();late();assert.equal(timers.size,0);assert.deepEqual(requests,[]);
});

test('panel composes each portrait separately and sends only scoped baked materials', async () => {
  const variants = ['a','b','c'].map(seriesId => ({ seriesId, signature:'host' }));
  const engine = { async audienceMaterials({portrait}, options) {
    assert.ok(options.every(v => v.signature === portrait.signature));
    return Object.fromEntries(options.map(v => [v.seriesId, {print: 'baked',depth: 'depth'}]));
  }};
  const input = { variants, artPool: {entries:rows} };
  const out = await compose(engine,input,null,() => true);
  assert.equal(Object.keys(out).length,12);
  assert.ok(out['slot3:c']);
  assert.ok(!JSON.stringify(out).includes('local-'));
  assert.equal(variants[0].signature,'host');
  assert.equal(await compose(engine,input,null,n=>n<2),null);
});
