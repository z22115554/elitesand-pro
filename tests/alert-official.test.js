'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);

const D = require('../public/js/alert-design');
const catalog = require('../public/alert-show/catalog.json');
const official = require('../public/alert-show/official.json');
const { register, template } = require('../tools/register-alert-template');
const { createStore } = require('../server/services/alert-designs');
const dir = name => path.join(isolated.env.ELITESAND_DATA_DIR, name);

test('legacy engine keeps its original tier and variant slots; add new templates to official.json', () => {
  const holiday = ['聖誕雪橇', '聖誕樹點燈', '雪花水晶球'];
  const tiers = [
    ['sub', '滑入卡片', '和紙便條', '泡泡', '郵票蓋章', '對話框'],
    ['g1', '卡片禮物', '禮盒開箱', '扭蛋機', '紙飛機', '霓虹招牌'],
    ['g5', '斜橫帶', '抽卡翻牌', '小彈珠台', '衝線拍照', '單發煙火'],
    ['g10', 'PUSH 按鈕', '幸運大轉盤', '鎖定掃描', 'VS 對決', '號外'],
    ['g25', '金扉', '寶箱', '火箭', '舞台大幕', '十連抽'],
    ['g50', '拉霸 777', '保留變化＋機關合體', '擲骰ゾロ目', '流星墜落', '演唱會轉播'],
    ['g100', '神降臨', '時間逆轉', '宇宙創世', '巨大化', '全回轉'],
    ['r1', '小船靠港', '登船證蓋章'],
    ['r2', '船隊進港', '吉祥物遊行'],
    ['r3', '警報・雷達・大浪', '擠爆滿員'],
    ['r4', '大艦隊來襲', '傳送門艦隊'],
  ];
  const donations = [
    ['d1', '降落傘禮物', '聖誕吊牌', '小水晶球'],
    ['d2', '月夜雪橇', '聖誕燈串', '搖一搖水晶球'],
    ['d3', '禮物雨', '聖誕小樹', '水晶球發光'],
    ['d4', ...holiday],
  ];
  function slots(rows, start) {
    return rows.map(({ id, variants }) => [id, ...variants.map(({ index, name }, i) => {
      assert.equal(index, start + i, id);
      return name;
    })]);
  }
  assert.deepEqual(slots(catalog.tiers, 0), tiers.map(t => [...t, ...holiday]));
  assert.deepEqual(slots(catalog.donation, 8), donations);
});

test('official templates are self-contained, editable layers with a stable JSON round trip', async () => {
  const ids = new Set(official.map(item => item.id));
  assert.equal(ids.size, official.length);
  assert.ok(ids.has('ocean') && ids.has('post'));
  const output = dir('official.json');
  const db = createStore(dir('library'));
  for (const item of official) {
    const { id, name, design } = item;
    assert.equal(design.base.visible, false);
    assert.deepEqual(design.code, { enabled: false, html: '', css: '', js: '' });
    assert.deepEqual(D.assets(design), []);
    assert.ok(design.layers.length > 0);
    assert.deepEqual(D.normalize(design, catalog), design);
    for (const layer of design.layers) assert.deepEqual(D.layer(layer, design.duration), layer);
    const saved = db.save({ name, design }).item;
    const file = dir('template.esalert');
    fs.writeFileSync(file, await db.exportPackage(saved.id));
    assert.deepEqual(register(id, file, undefined, output), item);
    db.remove(saved.id);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(output, 'utf8')), official);
});

test('registration requires editable layers without scripts, legacy scenes or local dependencies', () => {
  const design = { version: 1, event: 'follow', tier: 'sub', variant: 0, base: { visible: false },
    layers: [{ type: 'text', text: '{name}' }] };
  const check = patch => template('demo', '測試', { ...design, ...patch });
  assert.equal(check({}).design.layers[0].text, '{name}');
  assert.throws(() => check({ base: { visible: true } }), /原版演出/);
  assert.throws(() => check({ layers: [] }), /圖層/);
  assert.throws(() => check({ code: { enabled: false, draw: 'return []' } }), /程式碼/);
  assert.throws(() => check({ layers: [{ type: 'text', systemFont: 'Local' }] }), /字型/);
  assert.throws(() => check({ audio: [{ asset: 'a'.repeat(64) + '.wav' }] }), /素材/);
  assert.throws(() => check({ sound: { source: 'r4:99' } }), /音效/);
});
