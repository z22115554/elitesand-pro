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
