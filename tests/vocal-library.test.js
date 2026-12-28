'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../public/js/vocal-library');
test('個人音色可重建，不共用效果設定，也不夾帶裝置識別', () => {
  const item = lib.create('ballad',-3);
  item.gate = {enabled:true,thresholdDb:-38,rangeDb:-12};
  item.knobs.space = 12;
  const saved = lib.decode(lib.encode({...item,deviceId:'not allowed'}));
  assert.deepEqual(saved,item);
  assert.equal(lib.chain(saved).chain.find(e=>e.type==='gate').thresholdDb,-38);
  assert.notDeepEqual(lib.chain(saved),lib.chain(lib.create('ballad')));
  assert.equal(lib.chain(saved).chain.at(-1).truePeak,true);
});
test('拒絕無效格式、未知音色和越界補償', () => {
  for (const value of ['','{}','x'.repeat(17000),'{']) assert.throws(()=>lib.decode(value));
  const ok = lib.create('natural');
  for (const bad of [{id:'unknown'},{knobs:{trim:7}},{gain:Infinity},{name:' '},{gate:{enabled:true}}])
    assert.throws(()=>lib.clean({...ok,...bad}));
});

test('個人預設未完整讀回時不會覆寫舊庫；另存、更新、刪除、匯入都遵守，單檔匯出仍可用',async()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j)};
  const defs=section('  function persist(next,index)', '  // The dry take');
  const startup=section('  try {\n    const saved = JSON.parse(localStorage.getItem(storeKey)', '  let locale=');
  const current={...lib.create('singing'),name:'Current'},old={...lib.create('ballad'),name:'Original'};
  const item={...lib.create('radio'),name:'Imported'},text=lib.encode(item);
  function start(raw,readError=false){
    const nodes={},form={},writes=[],downloads=[],messages=[],sceneWrites=[];
    let content=raw,job;
    const el=k=>nodes[k]??={dataset:{},value:'',select(){},showModal(){this.open=true},close(){this.open=false},
      querySelector:q=>q==='form'?form:{focus(){}}};
    const ctx={profiles:[],selected:-1,current,live:current,draft:null,slot:'a',appliedScope:'global',
      presetScopeVersion:0,busy:false,songSource:'',lib,storeKey:'fixture',render(){},el,
      localStorage:{getItem(){if(readError)throw Error('unavailable');return content},
        setItem(key,next){assert.equal(key,'fixture');writes.push(next);content=next}},
      vx:(_k,tw,args)=>tw.replace(/\{(\w+)\}/g,(_,k)=>args?.[k]??''),
      notice:(m,error)=>messages.push([m,!!error]),scenes:{snapshot:()=>({scope:'global'}),update:(...a)=>sceneWrites.push(a)},
      document:{createElement:()=>({click(){}})},URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL(){}},
      Blob:class {constructor(parts){downloads.push(parts[0])}},setTimeout(){}};
    ctx.run=fn=>job=Promise.resolve().then(fn).catch(e=>ctx.notice(e.message,true));
    vm.runInNewContext(defs+startup,ctx);
    const submit=async(mode)=>{el(mode).onclick();el('label').value='New item';form.onsubmit({submitter:{value:'ok'},preventDefault(){}});await job};
    const importOne=async()=>{el('file').files=[{size:text.length,text:async()=>text}];await el('file').onchange()};
    return {ctx,el,writes,downloads,messages,sceneWrites,submit,importOne,raw:()=>content};
  }
  for(const [raw,failed] of [
    [JSON.stringify([old,item]),true],['{',false],['{}',false],
    [JSON.stringify([old,{...old,knobs:{tone:7}}]),false],
    [JSON.stringify(Array.from({length:81},(_,n)=>({...old,name:String(n)}))),false],
  ]){
    const f=start(raw,failed);assert.equal(f.ctx.profiles.length,0);
    // Even a stale edit dialog must not turn an unreadable bank into a new one.
    f.ctx.profiles.push(old);f.ctx.selected=0;
    for(const mode of ['save','update','remove'])await f.submit(mode);
    await f.importOne();f.el('export').onclick();
    assert.deepEqual(f.writes,[]);assert.equal(f.raw(),raw);assert.deepEqual(f.ctx.profiles,[old]);
    assert.deepEqual(f.sceneWrites,[]);assert.equal(f.ctx.current,current);
    assert.equal(f.messages.length,5);assert.ok(f.messages.every(([m,e])=>e&&/匯出/.test(m)));
    assert.deepEqual(f.downloads,[lib.encode(current)]);
  }
  for(const raw of [null,'','[]',JSON.stringify([old])]){
    const f=start(raw),prefix=raw&&raw!=='[]'?['Original']:[];
    await f.submit('save');await f.importOne();
    assert.deepEqual(JSON.parse(f.raw()).map(p=>p.name),[...prefix,'New item','Imported']);
    assert.equal(f.writes.length,2);await f.submit('update');await f.submit('remove');
    assert.deepEqual(JSON.parse(f.raw()).map(p=>p.name),[...prefix,'Imported']);
    assert.equal(f.writes.length,4);assert.equal(f.messages.some(([,e])=>e),false);
  }
});

// 高架 dB、低架 dB、壓縮閾值 dB、殘響 %、回音 %、限幅前增益 dB。
const defaults = {
  natural:  [0,    0, -24,  0,  0, -1.4],
  speech:   [1.5, -1, -30,  0,  0, -0.9],
  radio:    [1,    2, -30,  0,  0, -1.8],
  acapella: [1.5,  0, -29,  9,  0,  0.4],
  singing:  [2.5,  0, -30, 18,  0,  0],
  ballad:   [3,   -1, -32, 32,  0,  2],
  anime:    [3,   -1, -29, 14,  0, -0.4],
  rock:     [1.5,0.5, -31,  8,  0, -0.25],
  rnb:      [1,  1.5, -30, 15,  7,  0.45],
  ktv:      [2,   -1, -30, 24, 20,  0.15],
  concert:  [2,    0, -30, 27, 10, -0.25],
  dream:    [3.5, -2, -30, 36, 13, -0.9]
};
const keys = ['tone', 'body', 'compression', 'space', 'echo', 'trim'];
const steps = [0.5, 0.5, 1, 1, 1, 0.05];
const spans = [6, 6, 10, 40, 30, 6];
function dspValues(profile) {
  const { chain } = lib.chain(profile);
  const get = type => chain.find(e => e.type === type);
  const bands = get('eq').bands;
  return [
    bands.at(-1).gainDb, bands[0].gainDb, get('compressor').thresholdDb,
    get('reverb').mix * 100, get('echo').mix * 100, get('limiter').inputGainDb
  ];
}
test('十二組音色的滑桿以實際 DSP 基值與步進呈現，邊界可達且 v1 往返不失真', () => {
  assert.deepEqual(require('../public/js/vocal-presets').list.map(p => p.id), Object.keys(defaults));
  for (const [id, values] of Object.entries(defaults)) {
    const profile = lib.create(id, -3);
    profile.gate = { enabled: true, thresholdDb: -51, rangeDb: -8 };
    const before = lib.encode(profile);
    const controls = lib.ranges(profile);
    assert.deepEqual(Object.keys(controls), keys);
    for (const [i, key] of keys.entries()) {
      const value = values[i], step = steps[i];
      const min = i === 3 || i === 4 ? 0 : value - spans[i];
      const max = value + spans[i];
      assert.deepEqual(controls[key], { value, min, max, step }, id + ' ' + key);
      assert.ok(Math.abs(dspValues(profile)[i] - value) < 1e-8);
      for (const target of [min, min + step, value, max]) {
        const units = (target - min) / step;
        assert.ok(Math.abs(units - Math.round(units)) < 1e-8);
        const next = lib.withValue(profile, key, target);
        const saved = lib.encode(next);
        assert.equal(JSON.parse(saved).version, 1);
        const read = lib.decode(saved);
        assert.deepEqual(read, next);
        assert.ok(Math.abs(lib.ranges(read)[key].value - target) < 1e-8);
        assert.ok(Math.abs(dspValues(read)[i] - target) < 1e-8);
        assert.deepEqual(lib.withValue(read, key, value), profile);
      }
      assert.throws(() => lib.withValue(profile, key, min - step));
      assert.throws(() => lib.withValue(profile, key, max + step));
      assert.equal(lib.encode(profile), before);
    }
  }
});
test('舊版濕聲超扣顯示零，不影響其他差值，首格可從零啟動', () => {
  const old = lib.create('rnb', 4);
  old.knobs = { tone: 0.5, body: 1, compression: 3, space: -40, echo: -30, trim: -0.5 };
  const item = lib.decode(lib.encode(old));
  const ranges = lib.ranges(item);
  assert.deepEqual(keys.map(key => ranges[key].value), [1.5, 2.5, -33, 0, 0, -0.05]);
  const less = lib.withValue(item, 'compression', -28);
  assert.deepEqual(less.knobs, { ...old.knobs, compression: -2 });
  const audible = lib.withValue(lib.withValue(less, 'space', 1), 'echo', 1);
  assert.deepEqual(audible.knobs, { ...less.knobs, space: -14, echo: -6 });
  assert.deepEqual(lib.decode(lib.encode(audible)), audible);
  assert.deepEqual(item, old);
});
test('拒絕未知滑桿、非數值和不合法音色', () => {
  const p = lib.create('ktv');
  for (const key of ['toString', '__proto__', 'gain', ['trim']]) assert.throws(() => lib.withValue(p, key, 1));
  for (const v of [null, undefined, '0', NaN, Infinity]) assert.throws(() => lib.withValue(p, 'trim', v));
  assert.throws(() => lib.ranges({ ...p, id: 'unknown' }));
});

// Display-only fixture: inject the already-known bank-read result and
// ordinary in-memory profiles. No storage API, device, audio, or IPC is used.
function personalPresetBankViewFixture({unreadable=false,profiles=[],selected=-1}={}) {
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const read=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
  const source=read('js/vocal-desk.js'),html=read('index.html');
  const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j);};
  const nodes=new Map(),events=new Map(),used=[],choices=[];
  const warningMarkup=html.match(/<p\b[^>]*\bid="vx-user-warning"[^>]*>/)?.[0];
  const el=id=>{
    if(id==='user-warning'&&!warningMarkup)return null;
    if(!nodes.has(id)){
      let content='';
      nodes.set(id,{children:[],value:'',hidden:id==='user-warning',writes:0,attrs:{},get textContent(){return content;},
        set textContent(v){content=String(v);this.writes++;},
        toggleAttribute(k,v){if(v)this.attrs[k]='';else delete this.attrs[k];},setAttribute(k,v){this.attrs[k]=String(v);},
        replaceChildren(...items){this.children=items;},add(n){this.children.push(n);}});
    }
    return nodes.get(id);
  };
  const window={
    addEventListener(name,fn){events.set(name,fn);},
    dispatchEvent(event){events.get(event.type)?.(event);}
  };
  const locale=vm.createContext({window,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}}});
  vm.runInContext(read('js/i18n.js'),locale);
  const i18n=window.I18n;
  i18n.setLocale('zh-TW',{persist:false,updateQuery:false});
  const current=selected>=0?profiles[selected]:lib.create('singing');
  const scope=vm.createContext({steps:{},paintNext(){},away:null,deviceScanError:null,paintTune(){},paintBacking(){},window,lib,el,current,selected,profiles,personalPresetsUnreadable:unreadable,
    held:false,draft:null,exclusive:null,desk:{dataset:{mode:'simple'}},controls:{},tones:[],
    deviceList:null,running:false,sampling:false,stateKey:'idle',localLabels:[],
    vx:(k,tw,v)=>i18n.vocal(k,tw,v),
    Option:class{constructor(label,value){this.textContent=label;this.value=value;}},
    paintScene(){},renderPicks(){},sync(){},showHotkeys(){},populateDevices(){throw Error('unexpected device access');},
    run:fn=>fn(),choose:(profile,index,options)=>choices.push({profile,index,options}),
    balance(){},paintCalibration(){},state(){},paintEdit(){},refreshObsLocale(){},editor:{draw(){used.push('draw');}}});
  const api=vm.runInContext(part('  const personalPresetWarning =','  function paintEdit(')
    +part('  function notice(text','  const messages =')
    +part('  function render()','  function resetCalibration()')
    +part("  el('user').onchange =","  function persist(")
    +part('  let locale=window.I18n?.current();','  balance(null);\n  render();')
    +'\n({render,notice,personalPresetWarning})',scope);
  if(unreadable)api.notice(api.personalPresetWarning(),true);
  api.render();
  return {api,el,scope,i18n,window,warningMarkup,used,choices,
    setLocale(lang){i18n.setLocale(lang,{persist:false,updateQuery:false});}};
}

test('personal preset bank display preserves an unavailable warning after ordinary notices and locale refresh',()=>{
  const f=personalPresetBankViewFixture({unreadable:true});
  const current=f.scope.current;
  assert.equal(f.el('notice').textContent,f.i18n.t('vocal.obs.profiles'));
  // Same shared notice function used elsewhere, but do not invoke any operation.
  f.api.notice('Unrelated ordinary message');
  f.api.render();
  assert.equal(f.el('notice').textContent,'Unrelated ordinary message');
  assert.notEqual(f.el('user').children[0].textContent,f.i18n.t('vocal.scene.none'),'unreadable must not look like an empty bank');
  assert.ok(f.warningMarkup&&/role="status"/.test(f.warningMarkup));
  assert.equal(f.el('user-warning').hidden,false);
  assert.equal(f.el('user-warning').textContent,f.i18n.t('vocal.obs.profiles'));
  const writes=f.el('user-warning').writes;f.api.render();assert.equal(f.el('user-warning').writes,writes);
  for(const locale of ['en','ja','ko','zh-CN','zh-TW']){
    f.setLocale(locale);
    assert.equal(f.el('notice').textContent,'');
    assert.equal(f.el('user').children[0].textContent,f.i18n.t('vocal.scene.presetsUnavailable'));
    assert.equal(f.el('user-warning').textContent,f.i18n.t('vocal.obs.profiles'));
    assert.equal(f.el('user-warning').hidden,false);
    assert.equal(f.el('user').value,'');
    assert.deepEqual(f.scope.profiles,[]);
    assert.equal(f.scope.current,current);
  }
  assert.deepEqual(f.used,[]);
});

test('personal preset bank display keeps the ordinary empty and populated choices without a failure warning',()=>{
  const named=lib.clean({...lib.create('ballad'),name:'Synthetic custom tone'});
  for(const [profiles,selected,key] of [[[],-1,'none'],[[named],-1,'chooseMine'],[[named],0,'backToStock']]){
    const f=personalPresetBankViewFixture({profiles,selected});
    const current=f.scope.current;
    for(const locale of f.i18n.LOCALES){
      f.setLocale(locale);
      assert.equal(f.el('user').children[0].textContent,f.i18n.t('vocal.scene.'+key));
      assert.equal(f.el('user').value,selected>=0?'0':'');
      assert.deepEqual(f.el('user').children.slice(1).map(x=>x.textContent),profiles.map(x=>x.name));
      const warning=f.el('user-warning');
      if(warning){assert.equal(warning.hidden,true);assert.equal(warning.textContent,'');}
      assert.equal(f.scope.current,current);
    }
    assert.deepEqual(f.scope.profiles,profiles);
    assert.deepEqual(f.used,[]);
  }
});


test('personal preset clear selection accurately labels the existing reset-to-built-in action',()=>{
  const named=lib.clean({...lib.withValue(lib.create('dream'),'tone',2),name:'Synthetic personal tone'});
  const stock=lib.create(named.id);
  assert.notDeepEqual(named.knobs,stock.knobs);
  const f=personalPresetBankViewFixture({profiles:[named],selected:0});
  const labels={
    'zh-TW':'改回內建音色',en:'Reset to built-in tone',ja:'内蔵音色に戻す',
    ko:'기본 음색으로 되돌리기','zh-CN':'改回内置音色'
  };
  for(const [locale,label] of Object.entries(labels)){
    f.setLocale(locale);
    const select=f.el('user');
    assert.equal(select.value,'0');
    assert.equal(select.children[0].value,'');
    assert.equal(select.children[0].textContent,label);
    // Invoke production onchange with choose replaced by a no-op recorder.
    // This is an action label, not merely an empty-value placeholder.
    select.value='';
    select.onchange();
    assert.deepEqual(f.choices.at(-1).profile,stock);
    assert.equal(f.choices.at(-1).index,-1);
    // Ordinary personal choices keep the same identity and handler contract.
    select.value='0';
    select.onchange();
    assert.equal(f.choices.at(-1).profile,named);
    assert.equal(f.choices.at(-1).index,0);
    assert.equal(f.choices.at(-1).options.absolute,true);
    f.api.render();
    assert.equal(select.children[0].textContent,label);
    assert.equal(select.value,'0');
  }
  // Once no personal preset is selected, keep a neutral placeholder rather
  // than claim that the current tone is necessarily the built-in one.
  f.scope.selected=-1;
  f.api.render();
  assert.equal(f.el('user').children[0].textContent,f.i18n.t('vocal.scene.chooseMine'));
  assert.equal(f.el('user').value,'');
  assert.equal(f.scope.current,named);
  assert.deepEqual(f.scope.profiles,[named]);
  assert.deepEqual(f.used,[]);
});
