'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { list, build } = require('../public/js/vocal-presets');
const types = ['highpass', 'gate', 'compressor', 'deesser', 'eq', 'doubler', 'echo', 'reverb', 'limiter'];

test('人聲音色表有十二種不同效果，保留同一條低延遲 DSP 鏈', () => {
  assert.equal(list.length, 12);
  for (const field of ['id', 'name', 'chain']) {
    assert.equal(new Set(list.map(item => JSON.stringify(item[field]))).size, list.length);
  }
  for (const { id, ...template } of list) {
    assert.deepEqual(build(id), template);
    assert.equal(template.format, 'elitesand-vocal-chain');
    assert.equal(template.version, 1);
    assert.deepEqual(template.chain.map(item => item.type), types);
    assert.equal(template.chain[1].enabled, ['speech', 'radio'].includes(id));
    assert.ok(template.chain[4].bands.length <= 5);
    const limiter = template.chain.at(-1);
    assert.ok(limiter.enabled && limiter.truePeak && limiter.ceilingDb <= -1);
    assert.equal(limiter.lookaheadMs, 1.5);
  }
  assert.throws(() => build('not-built-in'), RangeError);
});

test('相對旋鈕會夾限，不累加，不污染其他個人音色', () => {
  const edges = { tone: 6, body: 6, compression: 10, echo: 30, space: 40, trim: 6 };
  for (const { id } of list) {
    const source = build(id);
    const p = build(id, edges);
    const get = type => p.chain.find(x => x.type === type);
    const raw = type => source.chain.find(x => x.type === type);
    assert.equal(get('compressor').thresholdDb, raw('compressor').thresholdDb - 10);
    assert.equal(get('eq').bands[0].gainDb, raw('eq').bands[0].gainDb + 6);
    assert.equal(get('eq').bands.at(-1).gainDb, raw('eq').bands.at(-1).gainDb + 6);
    assert.equal(get('limiter').inputGainDb, raw('limiter').inputGainDb + 6);
    for (const type of ['echo', 'reverb']) {
      assert.ok(get(type).enabled && get(type).mix > raw(type).mix && get(type).mix <= 1);
      const off = build(id, { echo: -30, space: -40 }).chain.find(x => x.type === type);
      assert.equal(off.enabled, false);
      assert.equal(off.mix, 0);
    }
    assert.deepEqual(p, build(id, Object.fromEntries(Object.keys(edges).map(k => [k, 99]))));
    assert.deepEqual(source, build(id, { compression: '5', body: null, tone: NaN, trim: Infinity }));
    get('eq').bands[0].gainDb = 900;
    assert.deepEqual(build(id), source);
  }
});
