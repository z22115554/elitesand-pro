'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const D = require('../public/js/alert-design');
const B = require('../public/js/alert-brush');
const kits = require('../public/js/alert-motif-data');
const catalog = require('../public/alert-show/catalog.json');
const translations = require('../public/js/i18n').catalogs;
const layer = (kit, slot, params) => ({type:'effect',effect:'paint',brush:{
  kind:'motif',params:{pattern:kit.id,slot,...params},
}});

test('all motion sets have a unique address, selectable layers and translations in every locale', () => {
  const ids = new Set([...catalog.tiers,...catalog.donation].flatMap(t=>t.variants.map(v=>t.id+':'+v.index)));
  assert.deepEqual(new Set(kits.map(k=>k.sound)),ids);
  assert.equal(new Set(kits.map(k=>k.id)).size,ids.size);
  for (const k of kits) {
    assert.ok(k.slots.length>1);
    assert.equal(new Set(k.slots).size,k.slots.length);
    for(const slot of k.slots){
      const name=slot.split('.').pop();
      const label='alertDesign.'+(name.endsWith('Box')?'':'piece.')+name;
      for(const locale of B.languages)assert.ok(translations[locale][label],locale+' '+label);
      assert.equal(D.layer(layer(k,slot)).brush.params.slot,slot);
    }
  }
  for(const v of [layer({id:'constructor'},'plate'),layer(kits[0],'*'),layer(kits[0],'__proto__')])
    assert.throws(()=>D.layer(v),/INVALID_DESIGN/);
});

test('a new mixed project is portable across events, including animated timing and artwork selections', () => {
  const layers=[layer(kits[0],'plate',{ink:'strokes',firstInk:3,lastInk:10}),
    layer(kits.at(-1),'snow'),layer(kits[2],'heading',{text:'{name}',size:144,color:'#fe13ac'})];
  layers[0].tracks={'brush.params.shift':[{at:0,value:0},{at:2,value:3}]};
  for(const event of D.events){
    const [{tier,index}]=D.choices(event);
    const doc=D.normalize({version:1,event,tier,variant:index,duration:8,base:{visible:false},layers});
    assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(doc))),doc);
    assert.equal(D.poseAt(doc.layers[0],1,8).style.brush.params.shift,1.5);
    assert.equal(doc.layers[2].brush.params.size,144);
    assert.equal(doc.base.visible,false);
    assert.equal(doc.code.enabled,false);
  }
});

test('nested vector channels remain independent of their parents, original renderer and global state', () => {
  // Use a new geometry program without a catalog, original stage, or native
  // scene functions. Only the two supplied motion layer operations can paint.
  const pattern={id:'example',shape:'example',style:{},labels:{en:{title:'{name}'}},duration:6};
  const events=[];
  const ctx={
    globalAlpha:1,save(){},restore(){},
    fillRect(x){events.push(x);},strokeRect(){events.push('edge');},
    fillText(text){events.push(text);},strokeText(){},
  };
  const env={
    P:{lang:'en',name:'Viewer',amountText:'7',msg:'hello'},CFG:{old:true},bctx:{},
    AlertMotifData:[pattern],alertCard:{},alertCardStyle:{},
    AlertGeometryPrograms({part,stroke}){
      return {example(c,t){
        if(t<0)throw Error('stop');
        assert.equal(env.CFG.title,'Viewer');
        part(c,'disc',10,10,8,8,()=>{
          stroke(c,'fillRect',1);
          part(c,'star',10,10,8,8,()=>stroke(c,'fillRect',2));
          stroke(c,'strokeRect');
          stroke(c,'fillRect',3);
        });
      }};
    },
  };
  env.window=env;
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/alert-show/design-motifs'),'utf8'),env);
  const old=env.CFG,card=env.alertCard;
  const item=(p={})=>({params:{...B.read({kind:'motif'},6).params,...p},index:0,alpha:1});
  const paint=(entries,t=1)=>{
    events.length=0;
    env.AlertMotifs.render(ctx,pattern,t,new Map(entries));
    assert.equal(env.CFG,old);
    assert.equal(env.alertCard,card);
    return events.slice();
  };
  assert.deepEqual(paint([]),[]);
  assert.deepEqual(paint([['star',item()]]),[2]);
  assert.deepEqual(paint([['disc',item()]]),[1,'edge',3]);
  assert.deepEqual(paint([['disc',item({ink:'fills',firstInk:2})]]),[3]);
  assert.deepEqual(paint([['disc',{...item(),text:'Custom text'}],['star',item()]]),['Custom text',2]);
  assert.deepEqual(paint([['disc',item()],['star',item()]]),[1,2,'edge',3]);
  assert.throws(()=>paint([],-1),/stop/);
  assert.equal(env.CFG,old);
  assert.equal(env.alertCard,card);
});

test('bundled project names, layer labels and editable copy follow the six locales without changing source data', () => {
  const examples = require('../public/alert-show/official.json');
  const before = JSON.stringify(examples);
  const sources = new Set(Object.entries(translations['zh-TW'])
    .filter(([key]) => key.startsWith('alertDesign.example.layer.')).map(([,text]) => text));
  assert.deepEqual(B.languages, require('../public/js/i18n').LOCALES);
  for (const item of examples) {
    for (const layer of item.design.layers) {
      if (layer.label && /[\u4e00-\u9fff]/.test(layer.label)) assert.ok(sources.has(layer.label), layer.label);
    }
    for (const locale of B.languages) {
      const example = D.localizeExample(item, translations, locale);
      assert.equal(example.name, translations[locale]['alertDesign.example.name.' + item.id]);
      assert.equal(D.normalize(example.design).layers.length, item.design.layers.length);
      if (locale === 'es') {
        for (const layer of example.design.layers) {
          assert.doesNotMatch(layer.label || '', /[\u4e00-\u9fff]/);
          assert.doesNotMatch(layer.brush?.translations?.es?.text || layer.text || '', /[\u4e00-\u9fff]/);
        }
      }
    }
  }
  assert.equal(JSON.stringify(examples), before);
});

test('switching the broadcast language refreshes stock artwork only, with stable scene references per locale', () => {
  let locale = 'zh-TW';
  const mine = { event: 'follow', layers: [{ text: '歡迎登上星際列車' }] };
  const art = require('../server/services/audience-art').createAudienceArt({
    getLocale: () => locale, designs: { playbackDesign: () => mine },
  });
  const stock = () => art.resolve('studio:post', 'follow');
  const first = stock();
  locale = 'es';
  const second = stock();
  assert.notEqual(second, first);
  assert.equal(stock(), second);
  assert.ok(second.layers.some(l => l.text === translations.es['alertDesign.example.copy.train']));
  assert.equal(art.resolve('my-project', 'follow'), mine);
  assert.equal(mine.layers[0].text, '歡迎登上星際列車');
  locale = 'zh-TW';
  assert.equal(stock(), first);
});
