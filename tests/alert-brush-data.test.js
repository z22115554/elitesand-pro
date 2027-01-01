'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const isolated=require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env,isolated.env);
after(isolated.cleanup);
const {createStore}=require('../server/services/alert-designs');
const D=require('../public/js/alert-design');
const B=require('../public/js/alert-brush');
const Data=require('../public/js/alert-brush-data');
const M=require('../public/js/alert-motion');
const I18n=require('../public/js/i18n');
const params=(kind,raw)=>B.read({kind,params:raw},8).params;
const items=p=>params('collection',p);
const gauge=p=>params('gauge',p);
const paint=(kind,p,extra={})=>({type:'effect',effect:'paint',brush:{kind,params:p},...extra});
const project=layers=>D.normalize({version:1,event:'raid',tier:'r1',variant:0,duration:8,base:{visible:false},layers});
const env=(values,t=3)=>({values,x:100,y:50,t,m:t,elapsed:t,lang:'en',pk:0});

function recording(){
  const c={globalAlpha:1,events:[],stack:[]};
  for(const key of ['translate','rotate','scale','arc','moveTo','lineTo','bezierCurveTo','rect',
    'roundRect','drawImage','clip','fillRect','fillText','strokeText','fill','stroke']){
    c[key]=(...args)=>c.events.push({key,args,alpha:c.globalAlpha,color:c.fillStyle});
  }
  c.save=()=>c.stack.push({globalAlpha:c.globalAlpha,fillStyle:c.fillStyle,strokeStyle:c.strokeStyle});
  c.restore=()=>Object.assign(c,c.stack.pop());
  c.clearRect=()=>{c.events=[];};
  c.getTransform=()=>({a:1,b:0,c:0,d:1,e:0,f:0});
  c.setTransform=c.beginPath=c.closePath=()=>{};
  c.createLinearGradient=()=>({addColorStop(){}});
  return c;
}
function render(kind,p,e){
  const c=recording();
  Data.draw(c,kind,p,e);
  assert.equal(c.stack.length,0);assert.equal(c.globalAlpha,1);
  for(const op of c.events)for(const n of op.args)if(typeof n==='number')assert.ok(Number.isFinite(n),op.key);
  return c.events;
}
const texts=ops=>ops.filter(v=>v.key==='fillText').map(v=>v.args[0]);

test('entries use session time, anonymize names and filter before counting a page',()=>{
  const clockOrigin=1700000000000;
  const values={clockOrigin,entries:[
    {name:'Alpha',at:clockOrigin-200,value:3,type:'sub'},
    {name:'Private',anonymous:true,value:5,type:'chat',at:clockOrigin+500},
    {name:'{message}',value:8,type:'bits',at:clockOrigin+1500},
    {name:'Delta',value:15,type:'chat',at:clockOrigin+5000},
  ],message:'hidden'};
  const p=items({limit:2,text:'{rank}. {name} {type} {value}'});
  assert.deepEqual(texts(render('collection',p,env(values,0))),['1. Alpha sub 3']);
  for(const [lang,label] of Object.entries({'zh-TW':'匿名',en:'Anonymous',ja:'匿名',ko:'익명','zh-CN':'匿名',es:'Anónimo'})){
    const e={...env(values),lang};
    const result=texts(render('collection',p,e));
    assert.deepEqual(result,['2. '+label+' chat 5','3. {message} bits 8']);
    assert.ok(!result.join('').includes('Private'));
  }
  const filtered=items({typeFilter:'SUB, chat',audience:'named',low:3,high:10});
  assert.deepEqual(Data.rows(filtered,env(values,7)).map(r=>r.name),['Alpha']);
  assert.equal(Data.rows(items({audience:'anonymous'}),env(values))[0].name,'Anonymous');
  assert.deepEqual(Data.rows(items({firstRank:2,lastRank:4,stride:2}),env(values,6)).map(r=>r.rank),[2,4]);
});

test('virtual counts are bounded, pageable, replayable and support arbitrary own numeric fields',()=>{
  const p=items({source:'variable',variable:'{tickets}',unit:.1,limit:3,overflow:'pages',pageSeconds:2});
  const ranks=t=>Data.rows(p,env({tickets:.8},t)).map(v=>v.rank);
  assert.deepEqual(ranks(0),[1,2,3]);
  assert.deepEqual(ranks(2),[4,5,6]);
  assert.deepEqual(ranks(4),[7,8]);
  assert.deepEqual(ranks(0),ranks(6));
  assert.equal(Data.rows(p,env(Object.create({tickets:100}))).length,0);
  assert.equal(Data.rows(p,env({tickets:.3})).length,3);
  const huge=items({source:'fixed',count:1e9,limit:1e9});
  const page=Data.rows(huge,env({}));
  assert.equal(page.length,240);assert.equal(page.at(-1).rank,1e9);
  assert.equal(Data.rows({...huge,overflow:'first'},env({}))[0].rank,1);
});

test('bars share the same scale across pages even when icon size changes',()=>{
  const values={choices:[{title:'Blue',value:50},{title:'Gold',value:30},{title:'Pink',value:20}]};
  const p=items({layout:'bars',source:'choices',compare:'sum',limit:2,overflow:'first',
    text:'{name} {value} {percent}%',thresholds:[{minValue:45,size:140,color:'#12cd34'}]});
  const result=render('collection',p,env(values));
  assert.deepEqual(texts(result),['Blue 50 50%','Gold 30 30%']);
  const widths=result.filter(v=>v.key==='fillRect');
  assert.equal(widths[0].color,'#12cd34');
  assert.ok(Math.abs(widths[0].args[2]/widths[1].args[2]-5/3)<1e-6);
  assert.equal(Data.rows({...p,compare:'largest'},env(values))[0].fraction,1);
  assert.equal(Data.rows({...p,compare:'fixedMax',maxValue:125},env(values))[0].fraction,.4);
  const leader=Data.rows({...p,source:'leaders'},env({leaders:[{anonymous:true,name:'secret',value:5}]}));
  assert.equal(leader[0].name,'Anonymous');
});

test('all placements and motion presets are deterministic on seek, including degenerate path nodes',()=>{
  const src=Data.specs.collection.params;
  for(const layout of src.layout)for(const motion of src.motion){
    const p=items({source:'fixed',count:9,seed:123,layout,motion,travel:.2,
      nodes:[{u:0,v:0},{u:0,v:0},{u:70,v:100}],relative:true,closed:true});
    const sample=t=>render('collection',p,{...env({},t),box:{x:8,y:2}});
    const first=sample(1.3);
    assert.deepEqual(first[0].args,[108,52]);
    assert.equal(texts(first).length,9);
    sample(2.31);
    assert.deepEqual(sample(1.3),first);
  }
});

test('gauge maps positive, descending, empty and dynamic ranges and images keep their aspect',()=>{
  const p=gauge({variable:'current',from:25,to:125,targetKey:'target'});
  assert.equal(Data.reading(p,{current:50,target:75}).fraction,.5);
  assert.equal(Data.reading(p,{current:5,target:25}).fraction,0);
  assert.equal(Data.reading(p,{current:20,target:5}).fraction,.25);
  assert.equal(Data.reading({...p,variable:'amount'},{amount:'NT$ 75'}).fraction,.5);
  const e={...env({current:75}),image:{naturalWidth:160,naturalHeight:80}};
  for(const shape of Data.specs.gauge.params.shape){
    const config={...p,shape,segments:9,reverse:true,verticalFill:true};
    const commands=render('gauge',config,e);
    assert.deepEqual(texts(commands),['50%']);
    if(shape==='image'){
      const passes=commands.filter(c=>c.key==='drawImage');
      assert.equal(passes.length,2);
      assert.deepEqual(passes[0].args.slice(1),[-100,-50,200,100]);
      assert.equal(passes[1].alpha,1);
    }
  }
  const quarter=gauge({variable:'',manual:25,shape:'vertical',areaWidth:400,areaHeight:60,radius:0});
  assert.deepEqual(Data.bounds('gauge',quarter),{w:60,h:400});
  const active=render('gauge',quarter,e).filter(c=>c.key==='rect'&&c.args[3]===100);
  assert.deepEqual(active[0].args,[-30,100,60,100]);
});

test('the real composer reads updated lists on the same stage and samples independent brush tracks',()=>{
  const window={AlertDesign:D,AlertBrush:B,AlertBrushData:Data,AlertMotion:M,AlertPieces:{filters:()=>''}};
  const context=vm.createContext({window});
  for(const id of ['design-composition','design-brush']){
    const file=require.resolve('../public/alert-show/'+id);
    vm.runInContext(fs.readFileSync(file,'utf8'),context,{filename:file});
  }
  const design=project([paint('collection',{source:'leaders',text:'{name} {value}',stagger:0,appear:0}),
    paint('gauge',{variable:''},{tracks:{'brush.params.manual':[{at:0,value:0},{at:2,value:100}]}})]);
  const values={leaders:[{name:'One',value:2}]};
  const comp=window.AlertComposition.expand(design,values,[]);
  const c=recording();
  const renderer=window.AlertBrushRenderer.create({comp,design,values,canvas:{style:{},getContext:()=>c},lang:'ko'});
  const painter=renderer.make(design.layers[0]);
  const at=t=>{painter.ink(t);return texts(c.events);};
  assert.deepEqual(at(1),['One 2','50%']);
  values.leaders.push({name:'No leak',anonymous:true,value:3});
  assert.deepEqual(at(2),['One 2','익명 3','100%']);
  assert.deepEqual(at(0),['One 2','익명 3','0%']);
  assert.ok(!JSON.stringify(design).includes('No leak'));
});

test('packages retain data brushes and media, discard runtime lists and reject oversized tables',async()=>{
  const db=id=>createStore(path.join(isolated.env.ELITESAND_DATA_DIR,id));
  const source=db('source');
  const {asset}=source.upload(fs.readFileSync(path.join(__dirname,'../public/img/live-stage/guide/obs-tools.png')));
  const record={name:'DO-NOT-SERIALIZE',value:1};
  const d=project([paint('collection',{source:'entries',entries:[record],icon:'custom',layout:'path'},{asset}),
    paint('gauge',{shape:'image',icon:'custom',leaders:[record]},{asset})]);
  assert.equal(JSON.stringify(d).includes('DO-NOT-SERIALIZE'),false);
  assert.deepEqual(D.assets(d),[asset]);
  const {item}=source.save({name:'Indicators',design:d});
  const restored=db('target').importPackage(await source.exportPackage(item.id)).item;
  assert.deepEqual(restored.design,d);
  for(const raw of [{nodes:[{}]},{nodes:Array(33).fill({})},{thresholds:Array(17).fill({})}]){
    assert.throws(()=>items(raw),/INVALID_DESIGN/);
  }
});

test('data sections and special editor labels are available in all supported locales',()=>{
  for(const messages of Object.values(I18n.catalogs)){
    for(const k of ['selection','arrangement','style','caption','animation','geometry','barLength',
      'barThickness','variableHint','index','name','rank','percent','value','type']){
      assert.ok(messages['alertDesign.brush.data.'+k]?.trim(),k);
    }
  }
});
