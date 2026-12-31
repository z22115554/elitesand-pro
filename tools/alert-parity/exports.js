'use strict';
// Recheck each archive with the desktop importer and each ES5 program in
// the actual editor interpreter. Package only editor exports and their code.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const Zip=require('adm-zip');
const {root,hash,write}=require('./compare-source');
const folder=path.resolve(process.argv[2]||path.join(root,'../alerts-39-all'));
const D=require('../../public/js/alert-design');
const Interpreter=require('../../public/vendor/js-interpreter.min.js');
const isolated=require('../../tests/helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env,isolated.env);
const {createStore}=require('../../server/services/alert-designs');
const official=require('../../public/alert-show/official.json');
const cases=JSON.parse(fs.readFileSync(path.join(folder,'baseline','cases.json')));
const read=file=>fs.readFileSync(path.join(folder,file));
function generate(event,source){
  let result;
  const self={postMessage:data=>{result=data;}};
  vm.runInNewContext(fs.readFileSync(path.join(root,'public/alert-show/design-generate.js'),'utf8'),{
    self,importScripts:url=>{
      assert.equal(url,'/vendor/js-interpreter.min.js');
      self.JSInterpreter=Interpreter;
    },
  });
  const [v]=D.choices(event);
  const d=D.normalize({version:1,event,variant:v.index,tier:v.tier,duration:v.dur,layers:[]});
  d.base.visible=d.sound.enabled=false;
  self.onmessage({data:{source,raw:JSON.stringify(D.normalize(d))}});
  assert.ok(result?.result,'Generator did not produce JSON');
  return D.normalize(JSON.parse(result.result));
}
function collect(){
  const zip=new Zip();
  const records=[];
  function add(c,gui,code,script,dir){
    const record={id:c.id,files:{}};
    for(const file of [gui,code,script]){
      const bytes=read(file);
      record.files[file]=hash(bytes);
      const name=file===script?path.basename(file):file===gui?'GUI.esalert':'Code.esalert';
      zip.addFile(dir+'/'+name,bytes);
    }
    const store=createStore(path.join(isolated.env.ELITESAND_DATA_DIR,c.id));
    for(const [key,file] of [['GUI',gui],['Code',code]]){
      const {design}=store.importPackage(read(file)).item;
      assert.equal(design.event,c.event);
      assert.equal(design.base.visible,false);
      assert.equal(design.code.enabled,false);
      assert.ok(design.layers.length>0);
      if(c.officialId){
        const original=D.normalize(official.find(o=>o.id===c.officialId).design);
        assert.deepEqual(design.sound,original.sound);
        assert.deepEqual(design.audio,original.audio);
      }else if(c.tier){
        assert.deepEqual(design.sound,{enabled:true,asset:'',volume:100,source:c.tier+':'+c.variant,
          delay:0,fadeIn:0,fadeOut:0});
        assert.ok(!design.audio?.length);
      }
      if(key==='GUI')record.sound=design.sound;
      else assert.deepEqual(design.sound,record.sound);
      record[key]=design.layers.length;
      if(key==='Code')assert.deepEqual(generate(c.event,read(script).toString('utf8')),design);
    }
    records.push(record);
  }
  for(const c of cases){
    assert.match(c.id,/^[a-z0-9-]+$/);
    try{
      const label=c.name.replace(/[\\/:*?"<>|]/g,'_').replace(/[ .]+$/,'');
      add(c,'GUI/'+c.id+'.esalert','Code/'+c.id+'.esalert','ES5/'+c.id+'.js',c.id+' '+label);
    }catch(error){console.error(c.id);throw error;}
  }
  if(fs.existsSync(path.join(folder,'remix/first-snow-GUI.esalert'))){
    add({id:'first-snow',event:'follow'},'remix/first-snow-GUI.esalert','remix/first-snow-Code.esalert',
      'remix/first-snow.es5.js','remix 初雪來信');
  }
  const dest=path.join(folder,'Elitesand-alerts.zip');
  zip.writeZip(dest);
  const check=new Zip(dest);
  const entries=check.getEntries().filter(e=>!e.isDirectory);
  assert.equal(entries.length,records.length*3);
  const expected=records.flatMap(r=>Object.values(r.files)).sort();
  assert.deepEqual(entries.map(e=>hash(e.getData())).sort(),expected);
  write(path.join(folder,'exports.json'),{records,zipSHA256:hash(fs.readFileSync(dest))});
  console.log(records.length+' pairs, '+entries.length+' verified files.');
}
try{collect();}finally{isolated.cleanup();}
