'use strict';

// Check that the selected paint layer actually controls the visible pixels.
// node tools/alert-parity/compare-probe.js ../alerts-39-all/GUI sub-sub-0:titleBox:0.5 gift-g50-4:heading:0.9
// A modifier may intentionally have no standalone pixels. Verify it changes
// the other layers, e.g. --modifier ../alerts-39-all/GUI gift-g5-1:exit:end
// Samples refer to the fraction of each notice's duration. No package is
// changed. Negative controls are kept separate from parity scores.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { root, candidateSource, hash, write, commit } = require('./compare-source');
const { launch, decode } = require('./compare-stage');
const { open, differences } = require('./compare-candidate');

async function main() {
  const modifier = process.argv[2] === '--modifier';
  const [folder, ...requests] = process.argv.slice(modifier ? 3 : 2);
  if (!folder || !requests.length) throw Error('Usage: compare-probe.js DIR id:slot:fraction [...]');
  const baseline = path.resolve(folder, '../baseline');
  const cases = JSON.parse(fs.readFileSync(path.join(baseline, 'cases.json')));
  const temp = path.join(root, '.local/parity-compare');
  fs.mkdirSync(temp, { recursive: true });
  const current = candidateSource();
  let stage;
  try {
    const D = require(path.join(current.dir, 'js/alert-design.js'));
    const catalog = require(path.join(current.dir, 'alert-show/catalog.json'));
    stage = await launch(current.dir);
    assert.deepEqual(stage.config, JSON.parse(fs.readFileSync(path.join(baseline, 'environment.json'))));
    for (const request of requests) {
      const [id, slot, phase] = request.split(':');
      if (!/^[\w-]+$/.test(id) || !/^[\w.-]+$/.test(slot)) throw Error('Invalid probe');
      const c = cases.find(c => c.id === id);
      const edge = ['start', 'end'].includes(phase);
      const out = edge ? path.join(baseline, 'edges') : baseline;
      const t = phase === 'start' ? 0.12 : Math.round((phase === 'end' ? c.duration - 0.12 : c.duration * Number(phase)) * 1000) / 1000;
      const reference = JSON.parse(fs.readFileSync(path.join(out, 'results', id + '.json')));
      assert.equal(reference.commit, commit);
      const frozen = reference.frames.find(f => f.t === t);
      if (!frozen?.file) throw Error('Reference PNG missing at ' + t);
      const original = decode(fs.readFileSync(path.join(out, frozen.file)));
      assert.equal(hash(original), frozen.rgbaSHA256);
      const { design, media, archiveSHA256 } = open(path.join(folder, id + '.esalert'), D, catalog);
      const layers = design.layers;
      const index = layers.findIndex(l => l.brush?.kind === 'motif' && l.brush.params.slot === slot);
      if (index === -1) throw Error('No layer for ' + request);
      const only = layers[index];
      const report = { id, slot, t, archiveSHA256, rendererSHA256: hash(JSON.stringify(current.files)), frames: {} };
      const dir = path.join(out, 'probes', path.basename(folder), [id, slot, Math.round(t * 1000)].join('-'));
      fs.mkdirSync(dir, { recursive: true });
      async function render(label, changed) {
        const altered = D.normalize({ ...design, layers: changed }, catalog);
        const player = await stage.player({ ...c, tier: design.tier, variant: design.variant }, altered, media, true);
        try {
          const { frame, png, rgba } = await player.sample(t);
          fs.writeFileSync(path.join(dir, label + '.png'), png);
          report.frames[label] = { ...frame, comparedToOriginal: differences(original, rgba, stage.config.viewport.width) };
          return rgba;
        } finally { await player.close(); }
      }
      try {
        const removed = await render('removed', layers.filter((_, i) => i !== index));
        const hidden = await render('hidden', layers.map((l,i) => i === index ? { ...l, visible: false } : l));
        assert(hidden.equals(removed), 'Hiding and deleting the selected layer should agree');
        assert(!removed.equals(original) && removed.some(Boolean), 'Deleting a visible layer must make a partial change');
        if (modifier) {
          console.log(request, 'OK');
          continue;
        }
        const empty = await render('empty', []);
        const single = await render('single', [only]);
        const dx = 64;
        const moved = await render('moved', [{ ...only, x: only.x + dx }]);
        const pitch = stage.config.viewport.width * 4;
        const expected = Buffer.alloc(single.length);
        for (let off = 0; off < single.length; off += pitch) {
          single.copy(expected, off + dx * 4, off, off + pitch - dx * 4);
        }
        report.translation = differences(expected, moved, pitch / 4);
        assert(!empty.some(Boolean), 'No layers must yield transparent black');
        assert(!single.equals(empty) && !single.equals(original), 'A selected layer must paint its own visible subregion');
        assert(!single.equals(moved) && moved.equals(expected), 'Layer did not translate the requested number of pixels');
        console.log(request, 'OK');
      } catch (e) {
        report.error = e.message;
        process.exitCode = 1;
        console.error(request, e.message);
      } finally { write(path.join(dir, 'report.json'), report); }
    }
  } finally {
    if (stage) await stage.close();
    current.cleanup();
  }
}

main().catch(e => { console.error(e); process.exitCode = 1; });
