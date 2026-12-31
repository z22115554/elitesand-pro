'use strict';

// Verify the complete five-sample and edge suites against the files being
// delivered. This checks recorded renders only. --decode also recomputes
// every reference RGBA digest from the compressed PNGs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { root, commit, source, candidateSource, hash, write } = require('./compare-source');
const { decode } = require('./compare-stage');
const { values } = parseArgs({ options: { dir: { type: 'string' }, decode: { type: 'boolean' } } });
const folder = path.resolve(values.dir || path.join(root, '../alerts-39-all'));
const out = path.join(folder, 'baseline');
const read = (...args) => JSON.parse(fs.readFileSync(path.join(...args)));
const report = path.join(out, 'summary.json');

function verify(ref, current) {
  const rendererSHA256 = hash(JSON.stringify(current.files));
  const environment = read(out, 'environment.json');
  const ids = ref.cases.map(c => c.id);
  const modes = ['GUI', 'Code'];
  const result = {
    commit, rendererSHA256, environment, cases: ids.length, byEvent: {}, archives: {}, references: 0, comparisons: 0,
    blankReferences: [], identicalMetadata: {}, nativeDrawCalls: 0, decoded: !!values.decode,
  };
  for (const c of ref.cases) result.byEvent[c.event] = (result.byEvent[c.event] || 0) + 1;
  for (const mode of modes) {
    result.identicalMetadata[mode] = [];
    result.archives[mode] = {};
    const names = fs.readdirSync(path.join(folder, mode)).filter(n => n.endsWith('.esalert')).sort();
    assert.deepEqual(names, ids.map(id => id + '.esalert').sort(), mode + ' archive list');
    for (const id of ids) {
      result.archives[mode][id] = hash(fs.readFileSync(path.join(folder, mode, id + '.esalert')));
    }
  }
  for (const edges of [false, true]) {
    const dir = edges ? path.join(out, 'edges') : out;
    assert.deepEqual(read(dir, 'source.json'), read(out, 'source.json'));
    assert.deepEqual(read(dir, 'environment.json'), environment);
    assert.deepEqual(read(dir, 'cases.json'), ref.cases);
    assert.deepEqual(read(dir, 'comparison/renderers', rendererSHA256 + '.json'), current.files);
    const seen = new Set();
    for (const c of ref.cases) {
      const baseline = read(dir, 'results', c.id + '.json');
      assert.equal(baseline.commit, commit);
      assert.equal(baseline.id, c.id);
      const points = edges ? [0.12, c.duration - 0.12] : [0.1, 0.3, 0.5, 0.7, 0.9].map(p => p * c.duration);
      for (const t of points) assert(baseline.frames.some(f => f.t === Math.round(t * 1000) / 1000), c.id + ' missing ' + t);
      for (const frame of baseline.frames) {
        const key = c.id + '@' + frame.t;
        assert(!seen.has(key), 'Duplicate reference ' + key);
        seen.add(key);
        const bytes = fs.readFileSync(path.join(dir, frame.file));
        assert.equal(hash(bytes), frame.pngSHA256, key + ' PNG');
        if (values.decode) assert.equal(hash(decode(bytes)), frame.rgbaSHA256, key + ' RGBA');
        if (!frame.opaque && !frame.partial) result.blankReferences.push(key);
        result.references++;
      }
      for (const mode of modes) {
        const test = read(dir, 'comparison', mode, c.id + '.json');
        const key = mode + '/' + c.id;
        assert(!test.error && test.different === 0, key + ' failed');
        assert.equal(test.rendererSHA256, rendererSHA256, key + ' stale renderer');
        assert.equal(test.commit, commit);
        assert.equal(test.id, c.id);
        assert.equal(test.mode, mode);
        assert.equal(test.baseVisible, false, key + ' uses legacy base');
        assert.equal(test.archiveSHA256, result.archives[mode][c.id], key + ' archive changed');
        assert.equal(test.frames.length, baseline.frames.length, key + ' incomplete sample set');
        if (!edges && test.metadataIdentical) result.identicalMetadata[mode].push(c.id);
        test.frames.forEach((sample, i) => {
          const frozen = baseline.frames[i];
          assert.equal(sample.t, frozen.t, key);
          assert.equal(sample.nativeDrawCalls, 0, key + ' called native draw');
          assert.equal(sample.referenceSHA256, frozen.rgbaSHA256, key);
          assert.equal(sample.rgbaSHA256, frozen.rgbaSHA256, key);
          assert.equal(sample.equal, true, key);
          result.comparisons++;
        });
      }
    }
  }
  return result;
}

let ref, current;
try {
  assert(fs.existsSync(path.join(out, 'source.json')), 'Baseline not found');
  ref = source(out);
  current = candidateSource();
  const result = verify(ref, current);
  write(report, { complete: true, ...result });
  console.log('Verified', result.cases, 'cases,', result.references, 'reference frames and', result.comparisons, 'matches.', report);
} catch (e) {
  if (fs.existsSync(out)) write(report, { complete: false, error: e.message });
  console.error(e);
  process.exitCode = 1;
} finally {
  current?.cleanup();
  ref?.cleanup();
}
