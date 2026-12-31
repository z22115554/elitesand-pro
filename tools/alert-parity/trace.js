'use strict';

// node tools/alert-parity/trace.js --root <folder containing GUI and Code> [--resume] [--id sub-sub-0] [--debug]
// This is a full-length command comparison, independent of the sampled RGBA check.
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { open } = require('./compare-candidate');
const { candidateSource, commit, hash, source, write } = require('./compare-source');
const { launch } = require('./trace-browser');
const routes = ['GUI', 'Code'];
const { values: options } = parseArgs({ options: {
  root: { type: 'string' }, id: { type: 'string', multiple: true },
  resume: { type: 'boolean' }, debug: { type: 'boolean' }
} });
if (!options.root) throw Error('Supply --root <directory with GUI and Code exports>');
const root = path.resolve(options.root), out = path.join(root, 'trace');
const tool = hash(['trace.js', 'trace-browser.js', 'trace-canvas.js'].map(f => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n'));

function compare(ref, test) {
  if (ref.samples.length !== test.samples.length) throw Error('Frame count mismatch');
  const different = [], counts = [];
  for (let i = 0; i < ref.samples.length; i++) {
    const [n, a, b] = ref.samples[i], [m, u, v] = test.samples[i];
    if (n !== m) counts.push(i);
    if (n !== m || a !== u || b !== v) different.push(i);
  }
  return { different, counts };
}

async function diagnose(player, c, design, i) {
  const a = await player.run(c, null, i);
  const b = await player.run(c, design, i);
  const first = a.diagnostic.findIndex((x, j) => {
    const y = b.diagnostic[j];
    return !y || y.sum[0] !== x.sum[0] || y.sum[1] !== x.sum[1];
  });
  const j = first < 0 ? a.diagnostic.length : first;
  return { frame: i, index: j, reference: a.diagnostic.slice(j, j + 2), candidate: b.diagnostic.slice(j, j + 2) };
}

async function main() {
  const ref = source(path.join(out, 'reference'));
  let local, player;
  try {
    const legacy = ref.cases.filter(c => !c.officialId && c.id !== 'raid-r4-0');
    if (legacy.length !== 100) throw Error('Unexpected legacy case count');
    const cases = options.id ? options.id.map(id => {
      const c = legacy.find(item => item.id === id);
      if (!c) throw Error('Unknown legacy case ' + id);
      return c;
    }) : legacy;
    local = candidateSource();
    const D = require(path.join(local.dir, 'js/alert-design.js'));
    const catalog = require(path.join(local.dir, 'alert-show/catalog.json'));
    const renderer = hash(JSON.stringify(local.files));
    write(path.join(out, 'source-' + renderer + '.json'), local.files);
    player = await launch(ref.frozen, local.dir);
    const summary = { commit, renderer, tool, chromium: player.version, fps: 60, expected: cases.length,
      samples: '[paint count including clears, ordered checksum A, ordered checksum B]',
      scope: 'All Canvas 2D paint calls, including intermediate surfaces, at i/60 < duration. No full-frame raster, DOM, audio or pixel assertion.',
      results: [], missing: [], errors: [], frames: 0, comparisons: 0, different: 0, counts: 0, nativeCalls: 0 };
    const index = path.join(out, options.id ? 'subset.json' : 'summary.json');
    const info = { commit, renderer, tool, chromium: player.version };
    for (const c of cases) {
      const start = Date.now();
      try {
        const files = routes.map(key => path.join(root, key, c.id + '.esalert'));
        if (!files.every(f => fs.existsSync(f))) {
          summary.missing.push(c.id);
          continue;
        }
        const inputs = files.map(f => open(f, D, catalog));
        const blank = D.choices(c.event, catalog)[0];
        for (const { design: d, media } of inputs) {
          if (media.size || d.code.enabled || d.base.visible || d.event !== c.event || d.tier !== blank.tier ||
              d.variant !== blank.index || !d.layers.length || d.layers.some(l => l.brush?.kind !== 'motif' || l.effect !== 'paint'))
            throw Error('Expected a blank-base export with independent motif layers');
        }
        const file = path.join(out, 'cases', c.id + '.json');
        let record;
        if (options.resume && fs.existsSync(file)) {
          const prior = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (Object.keys(info).every(k => info[k] === prior[k]) &&
              routes.every((key, i) => inputs[i].archiveSHA256 === prior[key]?.archiveSHA256)) record = prior;
        }
        if (!record) {
          const reference = await player.run(c);
          record = { ...info, id: c.id, values: c.values, reference };
          for (const [i, key] of routes.entries()) {
            const { design, archiveSHA256 } = inputs[i];
            const result = await player.run(c, design);
            const diff = compare(reference, result);
            record[key] = { archiveSHA256, layers: design.layers.length, ...result, ...diff };
            if (options.debug && diff.different.length)
              record[key].diagnostic = await diagnose(player, c, design, diff.different[0]);
          }
          write(file, record);
        }
        const item = { id: c.id, frames: record.reference.samples.length,
          calls: Object.values(record.reference.totals).reduce((a, b) => a + b, 0) };
        summary.frames += item.frames;
        for (const key of routes) {
          const result = record[key];
          item[key] = { different: result.different.length, counts: result.counts.length, first: result.different[0] };
          summary.comparisons += item.frames;
          summary.different += item[key].different;
          summary.counts += item[key].counts;
          summary.nativeCalls += result.nativeCalls;
        }
        summary.results.push(item);
        console.log(summary.results.length, c.id, item.frames, 'frames', item.calls, 'commands',
          'diff', item.GUI.different, item.Code.different, 'in', (Date.now() - start) / 1000, 's');
      } catch (e) {
        summary.errors.push({ id: c.id, error: e.message });
        console.error(c.id, e.message);
      } finally { write(index, summary); }
    }
    console.log(JSON.stringify({ ...summary, results: summary.results.length, errors: summary.errors.length }));
    if (summary.different || summary.missing.length || summary.errors.length || summary.nativeCalls) process.exitCode = 1;
  } finally {
    if (player) await player.close();
    local?.cleanup();
    ref.cleanup();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
