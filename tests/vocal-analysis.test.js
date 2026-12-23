'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { calibrate } = require('../public/js/vocal-analysis');

const samples = (dbs, n) => Array.from({ length: n }, (_, i) =>
  ({ inputPeakDb: dbs[i % dbs.length], inputClipSamples: 7, muted: true }));

test('校準讀取增益前的峰值，給絕對增益，保留最大聲樣本至少 6 dB 餘量', () => {
  const quiet = samples([-55], 12);
  const voice = samples([-31, -27, -16, -14], 48);
  const normal = calibrate(quiet, voice);
  assert.equal(normal.inputGainDb, 2);
  assert.equal(normal.gate.thresholdDb, -47);
  assert.equal(normal.gate.rangeDb, -12);
  assert.equal(normal.gate.enabled, true);
  assert.ok(normal.compression > 0 && normal.compression <= 4);
  voice[15].inputPeakDb = -1.2;
  assert.equal(calibrate(quiet, voice).inputGainDb, -5);
  const soft = calibrate(samples([-120], 12), samples([-40], 30));
  assert.equal(soft.inputGainDb, 6);
  assert.equal(soft.gate.enabled, false);
  assert.equal(soft.compression, 0);
});

test('無聲、樣本不足、發聲時間過短、底噪過高或原始輸入已削波時不建議放大', () => {
  const quiet = samples([-62], 10);
  const voice = samples([-17], 30);
  const clipped = samples([-17], 30);
  clipped.at(-1).inputClipSamples++;
  for (const [q, v] of [
    [[], voice], [quiet, []], [quiet, samples([-120], 20)], [quiet, samples([NaN], 20)],
    [quiet, samples([-20, -70, -70, -70, -70], 20)], [samples([-20], 10), voice],
    [quiet, clipped], [quiet, samples([0], 24)],
  ]) {
    const result = calibrate(q, v);
    assert.equal(result.ok, false);
    assert.ok(result.reason);
    assert.equal(result.inputGainDb, undefined);
  }
});

function player() {
  const analyserOutputs = [];
  const stCtx = {
    state: 'running',
    createChannelSplitter: () => ({
      connect: (node, index) => { node.channel = index; },
    }),
    createAnalyser() {
      const node = {
        getFloatTimeDomainData(buf) {
          buf.fill(0);
          buf[0] = node.channel === 0 ? 0.25 : -0.5;
        },
      };
      analyserOutputs.push(node);
      return node;
    },
  };
  const gain = () => ({
    context: stCtx, sinks: ['output'],
    connect(node) { this.sinks.push(node); },
    disconnect(node) {
      assert.ok(node && this.sinks.includes(node));
      this.sinks.splice(this.sinks.indexOf(node), 1);
    },
  });
  const box = {
    AppShared: {}, stCtx, stGain: gain(), dualStreamGain: gain(), dualStreamAudioEl: { paused: false, muted: false },
    dualRoutingWired: false, isPlaying: true, stActive: () => true, isSeeking: false,
    isDualAudioClickTestRunning: () => false, separationActive: true, loadedTrackEntryId: 'one',
    analyserOutputs,
  };
  box.window = box;
  const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
  vm.runInNewContext(read('vocal-analysis.js'), box);
  const source = read('app-playback.js');
  const start = source.indexOf('  AppShared.isPlaying =');
  const end = source.indexOf('  AppShared.christmasCardPlayback =', start);
  assert.ok(start > 0 && end > start);
  vm.runInNewContext(source.slice(start, end), box);
  return box;
}

test('峰值計由單路切至串流路，保留原始輸出，重複輪詢不重建節點', () => {
  const p = player();
  const read = p.AppShared.readVocalBacking;
  assert.equal(read().peakDb, null);
  assert.ok(Math.abs(read().peakDb + 6.02) < 0.01);
  assert.equal(p.stGain.sinks.length, 2);
  assert.equal(p.analyserOutputs.length, 2);
  p.dualRoutingWired = true;
  assert.equal(read().peakDb, null);
  assert.deepEqual(p.stGain.sinks, ['output']);
  assert.equal(p.dualStreamGain.sinks.length, 2);
  p.dualStreamAudioEl.paused = true;
  assert.equal(read(), null);
  p.VocalAnalysis.reset();
  assert.deepEqual(p.dualStreamGain.sinks, ['output']);
});

test('confirmed exclusive mix is never used as a vocal peak or balance recommendation', () => {
  const p = player();
  let backing = {track:'song',separated:true,peakDb:20*Math.log10(.25)};
  p.AppShared.readVocalBacking = () => backing;
  // Same input/output as test_singalong.cpp: silent mic and .25 backing
  // at the production .30 program gain. No physical output is involved.
  const sample = {inputPeakDb:-120,outputPeakDb:20*Math.log10(.075),muted:false};
  const measure = mix => p.VocalAnalysis.balance(mix ? sample : {...sample,inputPeakDb:-22},mix);
  for (let i=0;i<4;i++) measure(false);
  assert.equal(measure(false).deltaDb,-10); // ordinary route still compares a voice-only output
  for (let i=0;i<5;i++) {
    const m=measure(true);
    assert.equal(m.ok,false);
    assert.equal(m.vocalDb,null);
    assert.equal(m.deltaDb,null);
    assert.equal(m.adviceDb,null);
    assert.equal(m.backingDb,backing.peakDb);
    assert.match(m.reason,/輸出已含伴奏/);
  }
  assert.match(p.VocalAnalysis.balance({...sample,muted:true},true).reason,/靜音/);
  assert.equal(measure(false).ok,false); // no exclusive samples in a new ordinary estimate
  measure(false); measure(false);
  assert.equal(measure(false).deltaDb,-10);
  backing=null;
  assert.equal(measure(true).backingDb,null);
  assert.match(measure(true).reason,/輸出已含伴奏/); // not "play music to estimate"
});

test('mixer meter switches its label only for confirmed exclusive output in every locale', () => {
  const read = n => fs.readFileSync(path.join(__dirname,'../public/js',n),'utf8');
  const src=read('vocal-desk.js'), catalog=read('i18n.js');
  const a=src.indexOf('  const meters = ['), b=src.indexOf('  function measure(m)',a);
  assert.ok(a>=0 && b>a);
  const labels=Object.fromEntries(['mix.programOutput','analysis.mixedOutput','ui.voice'].map(key=>{
    const line=catalog.split('\n').find(v=>v.startsWith("    'vocal."+key+"':"));
    assert.ok(line,key);
    const row=JSON.parse(line.slice(line.indexOf('['),line.lastIndexOf(']')+1));
    assert.equal(row.length,5);
    assert.ok(row.every(s=>typeof s==='string' && s.length>0));
    return [key,row];
  }));
  const p=player(), nodes={};
  const make=()=>({children:[],style:{},append(...xs){this.children.push(...xs.map(x=>typeof x==='string'?{nodeValue:x}:x));this.firstChild=this.children[0];}});
  let lang=0;
  p.el=id=>(nodes[id]??=make());
  p.vx=(key,fallback)=>labels[key]?.[lang] || fallback;
  p.I18n={vocal:p.vx};
  p.document={createElement:make};p.editor={meter(){}};p.localLabels=[];p.exclusive=null;
  p.analysis=p.VocalAnalysis;
  p.AppShared.readVocalBacking=()=>({track:'one',separated:true,peakDb:20*Math.log10(.25)});
  vm.runInNewContext(src.slice(a,b),p);
  const m={inputPeakDb:-120,outputPeakDb:20*Math.log10(.075),muted:false};
  const out=nodes.levels.children[1];
  for (lang=0;lang<5;lang++) {
    p.exclusive={live:false}; // selected or waiting for native start, not yet active
    p.localLabels.forEach(fn=>fn());p.balance(m);
    assert.equal(out.firstChild.nodeValue,labels['ui.voice'][lang]);
    p.exclusive.live=true;
    p.balance(m);
    assert.equal(out.firstChild.nodeValue,labels['mix.programOutput'][lang]);
    assert.equal(out.children[2].textContent,'-22.5 dBFS');
    assert.equal(nodes.levels.children[0].children[2].textContent,'—');
    assert.equal(nodes.levels.children[2].children[2].textContent,'-12.0 dBFS');
    assert.equal(nodes.advice.textContent,labels['analysis.mixedOutput'][lang]);
    p.exclusive=null;p.balance(null); // failed start or stopped session
    assert.equal(out.firstChild.nodeValue,labels['ui.voice'][lang]);
    assert.equal(out.children[2].textContent,'—');
  }
});

test('平衡建議以短時多筆中位數估算，休止、靜音、換歌或降級時不沿用舊值', () => {
  const p = player();
  const read = (db, muted) => p.VocalAnalysis.balance({ outputPeakDb: db, muted });
  for (let i = 0; i < 4; i++) assert.equal(read(-16).ok, false);
  const estimate = read(-1);
  assert.equal(estimate.deltaDb, -10);
  assert.match(estimate.reason, /伴奏降低/);
  assert.equal(read(-16, true).deltaDb, null);
  assert.equal(read(-120).ok, false);
  for (let i = 0; i < 4; i++) read(-6);
  assert.equal(read(-6).deltaDb, 0);
  p.loadedTrackEntryId = 'two';
  assert.equal(read(-6).ok, false);
  p.stActive = () => false;
  assert.equal(read(-6).backingDb, null);
  assert.deepEqual(p.stGain.sinks, ['output']);
  p.isPlaying = false;
  assert.match(read(-6).reason, /播放伴奏/);
});
