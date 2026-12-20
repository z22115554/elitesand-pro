'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/practice/card-pool.js'), 'utf8'), { window, setTimeout });
const { eligible, simulate, compose } = window.PracticeArtPool;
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
