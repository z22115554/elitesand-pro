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
