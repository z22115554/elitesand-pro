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


// Run the production pool form with a deferred decode/upload/profile. No real files or RPC.
function importOwnershipDesk(hold) {
  let root, release, reject, signal;
  const started=new Promise(ok=>{signal=ok;}), pending=new Promise((ok,no)=>{release=ok;reject=no;});
  const trace=[],profiles=[{id:'base',name:'Base',assetId:'base.png'}],notices=[],applied=[];
  class Node {
    constructor(tag,cls,...kids){Object.assign(this,{tag,cls,kids:[],events:{},dataset:{},style:{},classList:{add(){},toggle(){}}});this.append(...kids);}
    append(...kids){for(const k of kids.filter(Boolean)){this.kids.push(k);if(typeof k==='object')k.parent=this;}}
    get isConnected(){return this===root||!!this.parent?.isConnected;}
    replaceChildren(...kids){for(const k of this.kids)if(typeof k==='object')k.parent=null;this.kids=[];this.append(...kids);}
    all(){return this.kids.filter(k=>typeof k==='object').flatMap(k=>[k,...k.all()]);}
    querySelector(s){return s==='.pc-art-editor'?this.all().find(n=>n.cls?.includes('pc-art-editor')):null;}
    querySelectorAll(s){return s==='input[type=number]'?this.all().filter(n=>n.type==='number'):[];}
    addEventListener(k,f){(this.events[k]??=[]).push(f);}
    setAttribute(){} before(){} scrollIntoView(){} closest(){return null;} reportValidity(){return true;}
  }
  async function at(stage,name){trace.push(stage+':'+name);if(stage===hold&&name==='one'){signal();await pending;}}
  const el=(...a)=>new Node(...a),w={I18n:{t:k=>k},addEventListener(){},removeEventListener(){}};
  const source=fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8');
  vm.runInNewContext(source,{window:w,structuredClone,clearTimeout,CustomEvent:class {},document:{dispatchEvent(){}}});
  const engine={getMeta:()=>({grades:[{id:'N'},{id:'LR'}],series:[{index:0,title:'One'}]}),decodePortrait:f=>at('decode',f.name.split('.')[0])};
  const settings={profileId:'base',artPool:{id:'event',revision:1,name:'Event',startAt:'',endAt:'',
    entries:[{profileId:'base',weight:10,minGrade:'N',series:'all',limit:0,hidden:false}]}};
  root=el('div','');
  function show(){root.replaceChildren();w.PracticeArtPool.render(root,engine,{profiles:[...profiles],settings:structuredClone(settings)},{
    el,t:k=>k,makeBtn:(label,fn)=>Object.assign(el('button','',label),{label,fn}),makeSelect:(_label,_options,value)=>Object.assign(el('select',''),{value}),
    asset:async()=>null, localTimeInput:v=>v,notify:m=>notices.push(m),reload:async()=>show(),
    upload:async f=>{const name=f.name.split('.')[0];await at('upload',name);return {assetId:name+'.png'};},
    rpc:async(action,p)=>{if(action==='save-profile'){await at('save',p.name);const profile={...p,id:p.name};profiles.push(profile);return profile;}
      assert.equal(action,'update');applied.push(structuredClone(p));return settings;}
  });}
  show();
  return {trace,notices,profiles,applied,started,release,reject,show,
    click:k=>root.all().find(n=>n.label===k).fn(),
    batch:()=>{const f=root.all().find(n=>n.type==='file');f.files=['one','two'].map(n=>({name:n+'.png',size:1}));return f.events.change[0]();}};
}
test('pool batch never starts later portrait writes for a replaced draft; an already sent save stays saved',async()=>{
  const stages=['decode','upload','save'];
  for (const [i,stage] of stages.entries()) for (const fail of [false,true]) {
    const x=importOwnershipDesk(stage),done=x.batch();await x.started;
    await x.click('art.duplicate'); // header action replaces the actual draft, not just its DOM
    if(fail)x.reject(Error('old draft error'));else x.release();
    await done;
    assert.deepEqual(x.trace,stages.slice(0,i+1).map(s=>s+':one'));
    assert.deepEqual(x.notices,[]);
    assert.deepEqual(x.profiles.map(p=>p.id),stage==='save'&&!fail?['base','one']:['base']);
    assert.deepEqual(x.applied,[]);
    await x.click('art.activate');await x.click('common.confirm');
    assert.deepEqual(Array.from(x.applied[0].artPool.entries,r=>r.profileId),['base']);
  }
});
test('current pool batch stays usable across normal import, its own failure and reopening the same draft',async()=>{
  for (const mode of ['normal','error','reopen']) {
    const x=importOwnershipDesk('decode'),done=x.batch();await x.started;
    if(mode==='reopen')x.show(); // replacing the form does not itself replace its draft
    if(mode==='error')x.reject(Error('current decode failed'));else x.release();
    await done;
    const one=['decode:one','upload:one','save:one'];
    assert.deepEqual(x.trace,mode==='error'?['decode:one']:mode==='reopen'?one:one.concat(['decode:two','upload:two','save:two']));
    assert.deepEqual(x.notices.map(e=>e.message),mode==='error'?['current decode failed']:[]);
    assert.deepEqual(x.applied,[]);
    x.show();await x.click('art.apply');
    assert.deepEqual(Array.from(x.applied[0].artPool.entries,r=>r.profileId),mode==='error'?['base']:mode==='reopen'?['base','one']:['base','one','two']);
  }
});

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


// No files or cards are issued: defer each decode/upload/profile ACK independently.
function batchImportDesk() {
  const source = fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8');
  class N {
    constructor(tag,cls,...kids) { Object.assign(this,{tag,cls,children:[],events:{},dataset:{},style:{},classList:{add(){},toggle(){}}}); this.append(...kids); }
    append(...kids) {for (const k of kids.filter(Boolean)) {this.children.push(k);if(typeof k==='object') k.parent=this;}}
    get isConnected() {return this===root || !!this.parent?.isConnected;}
    replaceChildren(...kids) {for(const k of this.children) if(typeof k==='object') k.parent=null;this.children=[];this.append(...kids);}
    nodes() {return this.children.filter(k=>typeof k==='object').flatMap(k=>[k,...k.nodes()]);}
    querySelector(sel) {return sel==='.pc-art-editor'?this.nodes().find(n=>n.cls?.includes('pc-art-editor')):null;}
    querySelectorAll(sel) {return sel==='input[type=number]'?this.nodes().filter(n=>n.type==='number'):[];}
    addEventListener(k,f) {(this.events[k]??=[]).push(f);}
    setAttribute() {} before() {} scrollIntoView() {} closest() {return null;} reportValidity() {return true;}
  }
  const root=new N('div',''), window={I18n:{t:k=>k},addEventListener(){},removeEventListener(){}};
  const settings={profileId:'base',artPool:{id:'event',revision:1,name:'First',startAt:'',endAt:'',
    entries:[{profileId:'base',weight:10,minGrade:'N',series:'all',limit:0,hidden:false}]}};
  const profiles=[{id:'base',name:'Base',assetId:'fixture'}],pending=[],saved=[],notices=[];
  function wait(stage) { let finish,fail;const go=new Promise((y,n)=>{finish=y;fail=n;});pending.push({stage,finish,fail});return go; }
  const el=(tag,cls,...kids)=>new N(tag,cls,...kids);
  vm.runInNewContext(source,{window,structuredClone,clearTimeout,document:{dispatchEvent(){}},CustomEvent:class {}});
  const engine={getMeta:()=>({grades:[{id:'N'},{id:'LR'}],series:[{index:0,title:'One'}]}),decodePortrait:()=>wait('decode')};
  let renders=0;
  function show() {
    renders++;root.replaceChildren();
    window.PracticeArtPool.render(root,engine,{settings:structuredClone(settings),profiles:[...profiles]},{
      el,t:k=>k,makeBtn:(name,click)=>Object.assign(el('button','',name),{name,click}),
      makeSelect:(_k,_opts,value)=>Object.assign(el('select',''),{value}),localTimeInput:v=>v,notify:m=>notices.push(m),
      asset:async()=>{throw Error('fixture only');},upload:()=>wait('upload'),
      rpc:async(action,p)=>{
        if(action==='save-profile') {const n=await wait('profile');profiles.push(n);return n;}
        assert.equal(action,'update');saved.push(structuredClone(p));return settings;
      },reload:async()=>show()
    });
  }
  show();
  const names=()=>root.nodes().find(n=>n.type==='text');
  const buttons=name=>root.nodes().filter(n=>n.name===name);
  const type=value=>{const n=names();n.value=value;n.oninput();for(const fn of root.querySelector('.pc-art-editor').events.input)fn();};
  const batch=(...ids)=>{const file=root.nodes().find(n=>n.type==='file');file.files=ids.map(id=>({name:id+'.png',size:12}));
    return file.events.change[0]();};
  // Yield to cross-realm await chains without timing assumptions.
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  async function step(stage,value,fail=false) {
    await tick();const job=pending.shift();assert.equal(job?.stage,stage);
    if(fail)job.fail(Error('synthetic import error'));else job.finish(value);
    await tick();
  }
  return {root,settings,profiles,saved,notices,show,renders:()=>renders,buttons,type,batch,step,away:()=>root.replaceChildren()};
}
test('pool quick apply cannot publish half a batch, including a reopened form and a failed second image',async()=>{
  for(const scenario of ['complete','retry','acceptPartial']) {
    const failSecond=scenario!=='complete';
    const x=batchImportDesk();x.type('Updated');
    let buttons=x.buttons('art.apply');assert.equal(buttons.length,2);assert.equal(buttons[0].hidden,false);
    const done=x.batch('p2','p3');
    async function blocked() {
      for(const b of buttons) {await b.click();assert.equal(x.saved.length,0);}
      for(const b of buttons) assert.equal(b.disabled,true);
    }
    await blocked();await x.step('decode');await blocked();
    await x.step('upload',{assetId:'img2'});await blocked();
    await x.step('profile',{id:'p2',name:'P2',assetId:'img2'});await blocked();
    if(failSecond) {
      x.away();x.show();buttons=x.buttons('art.apply');await blocked();
      await x.step('decode',null,true);
    } else {
      await x.step('decode');await x.step('upload',{assetId:'img3'});await blocked();
      await x.step('profile',{id:'p3',name:'P3',assetId:'img3'});
    }
    await done;
    assert.equal(x.saved.length,0);assert.equal(x.notices.some(msg=>msg?.message==='synthetic import error'),failSecond);
    const fresh=x.buttons('art.apply');assert.equal(fresh.length,2);
    for(const b of fresh) assert.equal(!!b.disabled,false);
    if(scenario==='retry') {
      const retry=x.batch('p3');await x.step('decode');await x.step('upload',{assetId:'img3'});
      await x.step('profile',{id:'p3',name:'P3',assetId:'img3'});await retry;
    }
    await x.buttons('art.apply')[0].click();
    assert.deepEqual(Array.from(x.saved[0].artPool.entries,r=>r.profileId),scenario==='acceptPartial'?['base','p2']:['base','p2','p3']);
    assert.equal(x.saved[0].artPoolRevision,1);
  }
});
test('an earlier replacement confirmation cannot apply the pre-import snapshot while loading',async()=>{
  const x=batchImportDesk();await x.buttons('art.duplicate')[0].click();x.type('Replacement');
  await x.buttons('art.activate')[0].click();
  const confirm=x.buttons('common.confirm')[0],done=x.batch('late');
  await confirm.click();assert.equal(x.saved.length,0);
  await x.step('decode');await x.step('upload',{assetId:'lateArt'});
  await x.step('profile',{id:'late',name:'Late',assetId:'lateArt'});await done;
  assert.equal(x.saved.length,0);
  await x.buttons('art.activate')[0].click();await x.buttons('common.confirm')[0].click();
  assert.deepEqual(Array.from(x.saved[0].artPool.entries,r=>r.profileId),['base','late']);
});
test('a departed import does not lock a new campaign, write it, or navigate back',async()=>{
  const x=batchImportDesk();x.type('First draft');
  const old=x.buttons('art.apply')[0],done=x.batch('late');
  await x.step('decode');await x.step('upload',{assetId:'lateArt'});
  await x.buttons('art.duplicate')[0].click();
  const save=x.buttons('art.activate')[0];
  assert.ok(save);assert.equal(!!save.disabled,false);
  const before=x.renders();await old.click();assert.equal(x.saved.length,0);
  await x.step('profile',{id:'late',name:'Late',assetId:'lateArt'});await done;
  assert.equal(x.renders(),before);assert.equal(x.saved.length,0);assert.equal(!!save.disabled,false);
  x.type('New campaign');await save.click();await x.buttons('common.confirm')[0].click();
  assert.deepEqual(Array.from(x.saved[0].artPool.entries,r=>r.profileId),['base']);
  assert.equal(x.saved[0].artPool.name,'New campaign');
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

function artEditor() {
  const source = fs.readFileSync(path.join(__dirname, '../public/js/practice/card-pool.js'), 'utf8');
  const events={}, session=new Map(), writes=[], notices=[];
  const tr=k=>k, copy=value=>JSON.parse(JSON.stringify(value));
  class Node {
    constructor(tag,cls,...kids) {
      Object.assign(this,{tag,cls,children:[],style:{},dataset:{},events:{},classList:{add(){},toggle(){}}});
      this.append(...kids);
    }
    get isConnected() { return this===root || !!this.parent?.isConnected; }
    append(...kids) {
      for(const child of kids.filter(v=>v!=null)) {
        this.children.push(child); if(typeof child==='object') child.parent=this;
      }
    }
    replaceChildren(...kids) {
      for(const child of this.children) if(typeof child==='object') child.parent=null;
      this.children=[]; this.append(...kids);
    }
    before(child) { this.parent?.append(child); }
    setAttribute() {} scrollIntoView() {} closest() {return null;}
    addEventListener(type,cb) {(this.events[type]??=[]).push(cb);}
    reportValidity() { return true; }
    nodes() {return this.children.filter(v=>typeof v==='object').flatMap(n=>[n,...n.nodes()]);}
    querySelector(sel) {return sel==='.pc-art-editor' ? this.nodes().find(n=>n.cls.includes('pc-art-editor')) : null;}
    querySelectorAll(sel) {return sel==='input[type=number]' ? this.nodes().filter(n=>n.type==='number') : [];}
  }
  const root=new Node('div',''), window={ElitesandShell:true,I18n:{t:tr},addEventListener:(k,f)=>{events[k]=f;}};
  const sessionStorage={getItem:k=>session.get(k),setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
  vm.runInNewContext(source,{window,sessionStorage,clearTimeout,structuredClone:copy,
    document:{dispatchEvent(){}},CustomEvent:class {}});
  const settings={profileId:'p',artPool:{id:'spring',revision:1,name:'Active',startAt:'',endAt:'',
    entries:[{profileId:'p',weight:10,minGrade:'N',series:'all',limit:0,hidden:false}]}};
  const el=(tag,cls,...kids)=>new Node(tag,cls,...kids), engine={getMeta:()=>({grades:[{id:'N'},{id:'LR'}],series:[{index:0,title:'One'}]})};
  let reads=0;
  const render=()=>{
    root.replaceChildren();
    window.PracticeArtPool.render(root,engine,{settings:copy(settings),profiles:[{id:'p',name:'P',assetId:'synthetic'}]},{
      el,t:tr,makeBtn:(label,click)=>Object.assign(el('button','',label),{label,click}),
      makeSelect:(_key,_choices,value)=>Object.assign(el('select',''),{value}),
      localTimeInput:v=>v,notify:(m,type)=>notices.push([m,type]),asset:async()=>{throw Error('no image');},
      rpc:(action,patch)=>{
        if(action==='summary') return Promise.resolve({settings:copy(settings)});
        assert.equal(action,'update');
        return new Promise((resolve,reject)=>writes.push({patch,resolve,reject}));
      },
      reload:async()=>{reads++;render();},
    });
  };
  const button=label=>root.nodes().find(n=>n.label===label);
  const type=name=>{
    const f=root.nodes().find(n=>n.type==='text'); f.value=name; f.oninput();
    for(const fn of root.querySelector('.pc-art-editor').events.input||[]) fn();
  };
  const persisted=()=>{events.pagehide();return JSON.parse(session.get('practice-card-pool-draft-v1')||'null')?.draft?.name??null;};
  const accept=index=>{
    const w=writes[index];settings.artPool={...copy(w.patch.artPool),id:w.patch.artPool.id||'new',revision:settings.artPool.revision+1};
    w.resolve(copy(settings));
  };
  render();
  return {settings,root,writes,notices,render,type,button,persisted,accept,reads:()=>reads,
    save:()=>button('art.apply').click(),away:()=>root.replaceChildren()};
}

test('a late art pool save never clears a reopened editor with new unsaved text or silently submits it',async()=>{
  const x=artEditor();
  x.type('Submitted A'); const a=x.save(); x.away(); x.render(); x.type('Unsaved B');
  assert.equal(x.persisted(),'Unsaved B');
  x.accept(0); await a; x.type('Further B');
  assert.equal(x.persisted(),'Further B'); assert.equal(x.writes.length,1); assert.equal(x.reads(),0);
  const b=x.save();
  assert.equal(x.writes[1].patch.artPoolRevision,1); // No guessed revision to overwrite a newer server edit.
  x.writes[1].reject(Error('revision conflict')); await b;
  assert.ok(x.button('art.loadLatest')); assert.equal(x.persisted(),'Further B');
  await x.button('art.loadLatest').click(); assert.equal(x.persisted(),null);
});

test('a confirmed and unchanged reopened editor rereads the server revision; a departed page is not reopened',async()=>{
  for(const returnBefore of [true,false]){
    const x=artEditor(); x.type('First'); const a=x.save();
    x.away(); if(returnBefore) x.render(); x.accept(0); await a;
    assert.equal(x.reads(),Number(returnBefore)); assert.equal(x.persisted(),null);
    if(!returnBefore) x.render();
    x.type('Second'); const b=x.save();
    assert.equal(x.writes[1].patch.artPoolRevision,2);
    x.accept(1); await b; assert.equal(x.persisted(),null);
  }
});

test('older pool responses do not clear a copied campaign, dismiss a different server conflict, or release a newer save',async()=>{
  const copy=artEditor(); copy.type('Submitted'); const a=copy.save(); copy.away(); copy.render();
  await copy.button('art.duplicate').click(); copy.type('New campaign'); copy.accept(0); await a;
  assert.equal(copy.persisted(),'New campaign'); assert.equal(copy.writes.length,1);
  const other=artEditor();other.type('Submitted');const old=other.save();other.away();
  const confirmed={...structuredClone(other.settings),artPool:{...structuredClone(other.settings.artPool),name:'Submitted',revision:2}};
  other.settings.artPool={...other.settings.artPool,id:'different',revision:3};other.render();
  other.writes[0].resolve(confirmed);await old;
  assert.ok(other.button('art.loadLatest'));assert.equal(other.reads(),0);assert.equal(other.persisted(),'Submitted');
  for(const earlierWins of [true,false]) {
    const x=artEditor(); x.type('First'); const first=x.save(); x.away(); x.render();
    x.type('Next'); const next=x.save();
    if(earlierWins) {
      x.accept(0); await first;
      assert.equal(x.persisted(),'Next'); assert.equal(x.root.querySelector('.pc-art-editor').inert,true);
      x.writes[1].reject(Error('stale')); await next;
      assert.equal(x.persisted(),'Next'); assert.ok(x.button('art.loadLatest'));
    } else {
      x.accept(1); await next; x.type('Another edit');
      x.writes[0].reject(Error('stale')); await first; assert.equal(x.persisted(),'Another edit');
    }
    assert.equal(x.writes.length,2);
  }
});

function poolPictures() {
  const source=fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8');
  const reads=[],decodes=[],paints=[],closes=[];
  let root;
  class Element {
    constructor(tag,cls,...kids){Object.assign(this,{tag,cls,kids:[],dataset:{},style:{},classList:{add(){},toggle(){}}});this.append(...kids);}
    append(...kids){for(const k of kids.filter(Boolean)){this.kids.push(k);if(typeof k==='object')k.parent=this;}}
    get isConnected(){return this===root||!!this.parent?.isConnected;}
    replaceChildren(...kids){for(const k of this.kids)if(typeof k==='object')k.parent=null;this.kids=[];this.append(...kids);}
    all(){return this.kids.filter(k=>typeof k==='object').flatMap(k=>[k,...k.all()]);}
    addEventListener(){} setAttribute(){} before(){}
    getContext(){return {drawImage:(bm,...args)=>{this.painted=bm.id;paints.push([bm.id,...args]);}};}
  }
  function later(trace,id) {
    let ok,fail;const pending=new Promise((yes,no)=>{ok=yes;fail=no;});
    trace.push({id,ok,fail});return pending;
  }
  const w={I18n:{t:k=>k},addEventListener(){},removeEventListener(){}};
  vm.runInNewContext(source,{window:w,structuredClone,clearTimeout,CustomEvent:class{},document:{dispatchEvent(){}},
    createImageBitmap:id=>later(decodes,id)});
  const el=(...args)=>new Element(...args),profiles=Array.from({length:6},(_,i)=>({id:'p'+i,name:'P'+i,assetId:'art'+i}));
  root=el('div','');
  function open(){root.replaceChildren();w.PracticeArtPool.render(root,{getMeta:()=>({grades:[{id:'N'},{id:'LR'}],series:[{index:0,title:'One'}]})},
    {profiles,settings:{}},{el,t:k=>k,makeBtn:(label,fn)=>Object.assign(el('button',''),{label,fn}),
      makeSelect:(label,opts,value,fn)=>Object.assign(el('select',''),{label,value,fn}),asset:id=>later(reads,id),localTimeInput:v=>v});}
  open();
  const items=label=>root.all().filter(n=>n.label===label);
  return {reads,decodes,paints,closes,profiles,open,leave:()=>root.replaceChildren(),
    add:i=>items('art.add')[0].fn('p'+i),remove:i=>items('art.remove')[i].fn(),
    pics:()=>root.all().filter(n=>n.cls==='pc-art-picture'),
    finish:d=>d.ok({id:d.id,width:2400,height:3200,close:()=>closes.push(d.id)})};
}

const pictureTick=()=>new Promise(resolve=>setImmediate(resolve));

test('pool sequential selection decodes six local portraits once and retains each thumbnail crop and order',async()=>{
  const x=poolPictures();
  for(let i=0;i<6;i++){
    const a=x.reads.length,b=x.decodes.length;
    x.add(i);for(const rd of x.reads.slice(a))rd.ok(rd.id);await pictureTick();
    for(const d of x.decodes.slice(b))x.finish(d);await pictureTick();
  }
  assert.equal(x.reads.length,6);assert.equal(x.decodes.length,6);
  assert.deepEqual(x.pics().map(n=>n.painted),['art0','art1','art2','art3','art4','art5']);
  assert.deepEqual(x.closes,x.pics().map(n=>n.painted));
  for(const [i,p] of x.paints.entries())assert.deepEqual(p,['art'+i,0,0,100,3200*(100/2400)]);
  assert.ok(x.pics().every(n=>n.width===100 && n.height===120));
});

test('pool pending thumbnails belong to their current profile and canvas; removed or closed rows cannot paint',async()=>{
  const x=poolPictures();x.add(0);const old=x.pics()[0], first=x.reads[0];
  x.add(1);assert.equal(x.pics()[0],old);assert.equal(x.reads.length,2);
  x.remove(0);x.add(0);const replacement=x.pics()[0];assert.notEqual(old,replacement);
  first.ok(first.id);x.reads[1].ok('art1');x.reads[2].ok('art0');await pictureTick();
  assert.deepEqual(x.decodes.map(d=>d.id),['art1','art0']);
  x.profiles[0].assetId='updated';x.add(2);
  x.finish(x.decodes[1]);x.finish(x.decodes[0]);await pictureTick();
  assert.deepEqual(x.paints.map(p=>p[0]),['art1']);assert.deepEqual(x.closes,['art0','art1']);
  assert.deepEqual(x.reads.slice(3).map(d=>d.id),['updated','art2']);
  x.reads[3].ok('updated');await pictureTick();x.leave();x.finish(x.decodes.at(-1));x.reads[4].ok('art2');await pictureTick();
  assert.deepEqual(x.paints.map(p=>p[0]),['art1']);assert.deepEqual(x.closes,['art0','art1','updated']);
  assert.equal(x.decodes.length,3);
  x.open();assert.deepEqual(x.reads.slice(5).map(d=>d.id),['updated','art1','art2']);
});

test('failed pool thumbnails can retry on the next row change; shared art remains two distinct row canvases',async()=>{
  const x=poolPictures();x.profiles[1].assetId='art0';x.add(0);x.reads[0].fail(Error('read'));await pictureTick();
  assert.equal(x.pics()[0].title,'loadArtFailed');
  x.add(1);assert.equal(x.reads.length,3);assert.notEqual(x.pics()[0],x.pics()[1]);
  for(const r of x.reads.slice(1))r.ok(r.id);await pictureTick();
  x.decodes[0].fail(Error('decode'));x.finish(x.decodes[1]);await pictureTick();
  assert.equal(x.pics()[0].title,'loadArtFailed');const second=x.pics()[1];
  x.add(2);assert.equal(x.reads.length,5);assert.equal(x.pics()[1],second);
  for(const r of x.reads.slice(3))r.ok(r.id);await pictureTick();
  for(const d of x.decodes.slice(2))x.finish(d);await pictureTick();
  assert.deepEqual(x.pics().map(n=>n.painted),['art0','art0','art2']);
});

test('a re-added portrait in the same campaign uses its original issued stock', {
  skip: !process.getBuiltinModule?.('node:sqlite'),
}, async t => {
  const os=require('node:os'),{createHash}=require('node:crypto'),express=require('express');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'card-stock-fixture-'));
  for(const k of ['DATA','LOGS','DOWNLOADS'])process.env['ELITESAND_'+k+'_DIR']=dir;
  const {createPracticeCards}=require('../server/services/practice-cards');
  const {createPublisher}=require('../server/services/practice-card-drops');
  const {mountPracticeCardRoutes}=require('../server/routes/practice-cards');
  const {createWorker}=await import('../cloudflare/cards-worker/src/index.mjs');
  const store=createPracticeCards({dir:path.join(dir,'album')});
  const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  t.after(()=>{db.close();store.close();fs.rmSync(dir,{recursive:true,force:true})});
  db.exec(fs.readFileSync(path.join(__dirname,'../cloudflare/cards-worker/schema.sql'),'utf8'));
  const env={DB:{prepare(query){const stmt=db.prepare(query);return {bind(...args){return {
    first:()=>stmt.get(...args),run:()=>stmt.run(...args),
  }}}}}};
  // This is a synthetic snapshot of past ordinary issuance, not an actual
  // claim or external transaction. The real Worker inventory query reads it.
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6jyFcAAAAASUVORK5CYII=','base64');
  const {assetId}=store.putAsset(png,'image/png');
  const base=store.saveProfile({name:'Base',assetId});
  const rare=store.saveProfile({name:'Sold-out',assetId});
  const row=(profileId,limit,weight)=>({profileId,weight,limit,minGrade:'N',series:'all',hidden:false});
  const baseRow=row(base.id,0,1),rareRow=row(rare.id,2,999);
  const campaign=store.update({artPool:{id:'',name:'Winter',entries:[baseRow,rareRow]}}).artPool;
  const slot=id=>createHash('sha256').update(id).digest('hex').slice(0,32);
  const put=db.prepare('INSERT INTO art_stock(issuer,pool,slot,cap,issued) VALUES(?,?,?,?,?)');
  const baseStock=put.run('twitch:42',campaign.id,slot(base.id),0,0);
  db.prepare('INSERT INTO art_unlimited(stock_id,issued) VALUES(?,?)').run(baseStock.lastInsertRowid,4);
  put.run('twitch:42',campaign.id,slot(rare.id),2,2);
  const saved=store.update({artPool:{...campaign,entries:[baseRow],
    removed:[baseRow,rareRow,{...rareRow,limit:0}]}}).artPool;
  // Stale editor history never overrides the server's original cap or
  // duplicates an active profile in the saved removed list.
  assert.deepEqual(saved.removed,[rareRow]);
  const endpoint='https://cards.example',worker=createWorker(()=> 'twitch:42',()=>{},()=>{});
  let time=Date.now(),inventoryReads=0;
  const publisher=createPublisher({endpoint,clientId:'test',now:()=>time,request:async(url,init)=>{
    if(url.startsWith(endpoint+'/')){
      assert(url.endsWith('/v1/manage/inventory'));
      inventoryReads++;
      assert.doesNotMatch(init.body,new RegExp(rare.id));
      return worker.fetch(new Request(url,init),env);
    }
    return Response.json({device:{device_code:'fixture',user_code:'FIXTURE',expires_in:300},
      token:{access_token:'fixture-token'},validate:{user_id:'42',client_id:'test',login:'fixture',expires_in:600}}
      [url.split('/').pop()]);
  }});
  await publisher.handle('bind');time+=6000;await publisher.handle('bind');
  const app=express();app.use(express.json());
  mountPracticeCardRoutes(app,()=>store,publisher);
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const local='http://127.0.0.1:'+server.address().port;

  class N {
    constructor(tag,cls,...kids){Object.assign(this,{tag,cls,kids:[],events:{},dataset:{},style:{},isConnected:true,
      classList:{add(){},toggle(){}}});this.append(...kids)}
    append(...kids){this.kids.push(...kids.filter(Boolean))}
    replaceChildren(...kids){this.kids=[];this._text=undefined;this.append(...kids)}
    get textContent(){return this._text??this.kids.map(k=>k instanceof N?k.textContent:String(k)).join('')}
    set textContent(value){this._text=String(value);this.kids=[]}
    setAttribute(k,v){this[k]=v}
    addEventListener(k,fn){(this.events[k]??=[]).push(fn)}
    querySelectorAll(selector){return this.all(n=>selector==='input[type=number]'?n.tag==='input'&&n.type==='number':
      selector==='button, select'&&['button','select'].includes(n.tag))}
    all(pred){return [this,...this.kids.flatMap(k=>k instanceof N?k.all(()=>true):[])].filter(pred)}
    find(pred){return this.all(pred)[0]}
    reportValidity(){return true}
    before(){} scrollIntoView(){}
  }
  const root=new N('main');
  const doc={hidden:false,dispatchEvent(){},addEventListener(){},getElementById:id=>root.find(n=>n.id===id)};
  const w={addEventListener(){},removeEventListener(){}};
  const math=Object.create(Math);Object.defineProperty(math,'random',{value:()=>.999});
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/js/practice/card-pool.js'),'utf8'),{
    window:w,document:doc,Date,structuredClone,Math:math,CustomEvent:class{},
    setTimeout:()=>1,clearTimeout(){},
    PinAuth:{fetchWithPin:(relative,init)=>fetch(local+relative,init)},
  });
  const el=(tag,cls,...kids)=>new N(tag,cls,...kids);
  const tr=(key,vars)=>key+(vars?':'+Object.values(vars).join(','):'');
  const helpers={el,t:tr,makeBtn:(label,fn)=>Object.assign(el('button','',label),{onclick:fn,label}),
    makeSelect:(label,items,value,choose)=>Object.assign(el('select'),{label,items,value,choose}),
    localTimeInput:s=>s||'',asset:()=>Promise.reject(Error('synthetic thumbnail omitted')),reload:()=>render(),
    notify:assert.fail};
  const render=()=>{root.replaceChildren();w.PracticeArtPool.render(root,{getMeta:()=>({
    grades:['N','R','SR','SSR','UR','LR'].map(id=>({id})),series:[{index:0,title:'x'}],
  })},store.summary(),helpers)};
  const rareRowUI=()=>root.all(n=>n.cls==='pc-art-row').find(n=>n.find(k=>k.cls==='pc-art-name').textContent==='Sold-out');
  const dataFor=n=>({stock:n.find(k=>k.cls==='pc-art-stock').textContent,
    odds:n.find(k=>k.cls==='pc-art-rate').find(k=>k.tag==='strong').textContent,
    simulated:n.find(k=>k.cls==='pc-art-rate').find(k=>k.tag==='small').textContent});
  render();
  root.find(n=>n.label==='art.add').choose(rare.id);
  const rareControl=rareRowUI();
  assert(rareControl.find(n=>n.type==='number'&&n.disabled),'the existing slot cap is locked');
  await root.find(n=>n.label==='art.inventory').onclick();
  await root.find(n=>n.label==='art.run:100').onclick();
  assert.equal(inventoryReads,1);
  const display=dataFor(rareRowUI());
  assert.deepEqual(display,{stock:'art.issued:2 · art.soldOut',odds:'—',simulated:'0 / 100'});
  const regular=root.all(n=>n.cls==='pc-art-row').find(n=>n.find(k=>k.cls==='pc-art-name').textContent==='Base');
  assert.equal(dataFor(regular).stock,'art.issued:4 · art.infinite');
  assert.equal(store.summary().settings.artPool.entries.length,1,'querying an unsaved draft never applies it');
  assert.deepEqual(store.summary().settings.artPool.removed,[rareRow]);
  // Same-campaign historical limits receive the same mismatch guard as active rows.
  db.prepare('UPDATE art_stock SET cap=3 WHERE pool=? AND slot=?').run(campaign.id,slot(rare.id));
  await assert.rejects(publisher.handle('inventory',{login:'fixture',pool:campaign.id},store),{status:409});
  db.prepare('UPDATE art_stock SET cap=2 WHERE pool=? AND slot=?').run(campaign.id,slot(rare.id));
  // A defensive check also refuses an inconsistent loaded snapshot rather
  // than yielding two stock rows for the same ID.
  const beforeDuplicate=inventoryReads;
  await assert.rejects(publisher.handle('inventory',{login:'fixture',pool:campaign.id},{
    summary:()=>({settings:{artPool:{...saved,removed:[baseRow,rareRow]}}}),
  }),{status:409});
  assert.equal(inventoryReads,beforeDuplicate,'invalid duplicate local metadata makes no Worker request');
  await root.find(n=>n.label==='art.duplicate').onclick();
  const separate=dataFor(rareRowUI());
  assert.equal(separate.stock,'');
  assert.notEqual(separate.odds,'—');
  assert(!rareRowUI().find(n=>n.type==='number'&&n.disabled));
  const restored=store.update({artPool:{...saved,entries:[baseRow,rareRow]}}).artPool;
  assert.equal(restored.id,campaign.id);
  const same=await publisher.handle('inventory',{login:'fixture',pool:restored.id},store);
  assert.deepEqual(same.stock.find(e=>e.profileId===rare.id),{profileId:rare.id,limit:2,issued:2});
  const newPool=store.update({artPool:{id:'',name:'Spring',entries:[baseRow,rareRow]}}).artPool;
  assert.notEqual(newPool.id,campaign.id);
  const fresh=await publisher.handle('inventory',{login:'fixture',pool:newPool.id},store);
  assert.equal(fresh.stock.find(e=>e.profileId===rare.id).issued,0);
  assert.equal(db.prepare('SELECT issued FROM art_stock WHERE pool=? AND slot=?').get(campaign.id,slot(rare.id)).issued,2);
});
