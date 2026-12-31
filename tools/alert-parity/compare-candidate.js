'use strict';

const path = require('node:path');
const fs = require('node:fs');
const AdmZip = require('adm-zip');
const { mediaType, sniffFormat, mediaId, MAX_FILE } = require('../../server/services/alert-media');
const { hash, write, commit, rendererInputs } = require('./compare-source');
const { decode, now, ms } = require('./compare-stage');

function open(file, D, catalog) {
  const MiB = 1024 * 1024;
  if (fs.statSync(file).size > 53 * MiB) throw Error('Oversized archive');
  const bytes = fs.readFileSync(file), zip = new AdmZip(bytes);
  if (zip.getEntryCount() > 1025) throw Error('Too many package entries');
  const media = new Map();
  let doc, total = 0;
  for (const entry of zip.getEntries()) {
    const { entryName: name, header } = entry;
    const manifest = name === 'design.json';
    const type = mediaType(name), url = '/alert-show/media/' + name;
    if (entry.isDirectory || (header.flags & 1) || !header.size ||
      (manifest ? doc || header.size > 4 * MiB : !type || media.has(url) || header.size > MAX_FILE)) {
      throw Error('Invalid archive entry ' + name);
    }
    if (!manifest && (total += header.size) > 48 * MiB) throw Error('Oversized media');
    const body = entry.getData();
    if (body.length !== header.size) throw Error('Corrupt entry ' + name);
    if (manifest) doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    else {
      const ext = sniffFormat(body);
      if (!ext || mediaId(body, ext) !== name) throw Error('Invalid media ' + name);
      media.set(url, { body, contentType: type });
    }
  }
  if (doc?.version !== 1 || !doc.design || !doc.name) throw Error('Invalid design.json');
  // The zip is read directly. Never install it into the user's library or
  // enable disabled code on import. Play exactly the exported settings.
  const design = D.normalize(doc.design, catalog);
  const assets = new Set(D.assets(design));
  if (media.size !== assets.size || [...assets].some(id => !media.has('/alert-show/media/' + id))) {
    throw Error('Missing or extra assets');
  }
  if (design.base.visible !== false) throw Error('Legacy base is visible');
  return { design, media, archiveSHA256: hash(bytes) };
}

// Strict RGBA, no threshold or incidental RGB/alpha exclusions.
function differences(ref, rgba, width) {
  if (ref.length !== rgba.length) throw Error('Pixel buffer size mismatch');
  let different = 0, alpha = 0, maxDelta = 0, total = 0, x0 = width, y0 = Infinity, x1 = -1, y1 = -1;
  for (let i = 0; i < ref.length; i += 4) {
    if (ref[i] === rgba[i] && ref[i+1] === rgba[i+1] && ref[i+2] === rgba[i+2] && ref[i+3] === rgba[i+3]) continue;
    different++;
    if (ref[i+3] !== rgba[i+3]) alpha++;
    const x = (i / 4) % width, y = Math.floor(i / (width * 4));
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    for (let channel = 0; channel < 4; channel++) {
      const diff = Math.abs(ref[i+channel] - rgba[i+channel]);
      total += diff;
      maxDelta = Math.max(maxDelta, diff);
    }
  }
  return { different, alpha, maxDelta, meanAbsDelta: total / rgba.length, bounds: different ? [x0, y0, x1, y1] : null };
}

async function compare({ opts, cases, out, stage, current, original, times, verify, reference, batch, summary }) {
  const D = require(path.join(current.dir, 'js/alert-design.js'));
  const catalog = require(path.join(current.dir, 'alert-show/catalog.json'));
  const folder = path.join(out, 'comparison');
  const rendererSHA256 = hash(JSON.stringify(current.files));
  write(path.join(folder, 'renderers', rendererSHA256 + '.json'), current.files);
  function reuse(file, id, mode, archiveSHA256, slots) {
    if (!opts.refresh || !fs.existsSync(file)) return;
    const prior = JSON.parse(fs.readFileSync(file));
    if (prior.error || prior.different !== 0 || prior.id !== id || prior.mode !== mode ||
        prior.commit !== commit || prior.archiveSHA256 !== archiveSHA256 || prior.baseVisible !== false ||
        prior.frames.length !== slots.length || !/^[a-f0-9]{64}$/.test(prior.rendererSHA256)) return;
    const manifest = path.join(folder, 'renderers', prior.rendererSHA256 + '.json');
    if (!fs.existsSync(manifest)) return;
    const files = JSON.parse(fs.readFileSync(manifest));
    if (hash(JSON.stringify(files)) !== prior.rendererSHA256 ||
        hash(JSON.stringify(rendererInputs(files, current.dir))) !== rendererSHA256) return;
    for (let i = 0; i < slots.length; i++) {
      const f = prior.frames[i], ref = slots[i];
      if (!f.equal || f.t !== ref.t || f.nativeDrawCalls !== 0 ||
          f.referenceSHA256 !== ref.rgbaSHA256 || f.rgbaSHA256 !== ref.rgbaSHA256) return;
      verify(ref);
    }
    if (prior.rendererSHA256 !== rendererSHA256) prior.fullManifestSHA256 = prior.rendererSHA256;
    return { ...prior, rendererSHA256 };
  }
  const summaries = {};
  for (const mode of ['GUI', 'Code']) {
    const dir = opts[mode.toLowerCase()];
    if (!dir) continue;
    const target = path.join(folder, mode);
    const start = now();
    const reports = await batch(cases, async c => {
      const begin = now();
      const report = path.join(target, c.id + '.json');
      const result = { id: c.id, mode, rendererSHA256, commit, frames: [], runs: [] };
      try {
        const frozen = reference(c);
        if (frozen.id !== c.id || frozen.commit !== commit) throw Error('Wrong frozen reference');
        const slots = times(c, frozen).map(t => {
          const f = frozen.frames.find(frame => frame.t === t);
          if (!f) throw Error('Reference frame missing at ' + t);
          return f;
        });
        const file = path.resolve(dir, c.id + '.esalert');
        const { design, media, archiveSHA256 } = open(file, D, catalog);
        if (design.event !== c.event || design.duration !== c.duration) throw Error('Event or duration mismatch');
        const prior = reuse(report, c.id, mode, archiveSHA256, slots);
        if (prior) {
          Object.assign(result, prior);
          return { ...summary(result), different: 0, reused: true, metadataIdentical: prior.metadataIdentical,
            archiveSHA256, designSHA256: prior.designSHA256 };
        }
        const designSHA256 = hash(JSON.stringify(design));
        const source = original(c);
        const metadataIdentical = !!source && designSHA256 === hash(JSON.stringify(D.normalize(source, catalog)));
        Object.assign(result, { archiveSHA256, designSHA256, metadataIdentical, layers: design.layers.length,
          baseVisible: design.base.visible, tier: design.tier, variant: design.variant });
        // A blank editor project may legitimately use a different hidden
        // base. The stage gets the exported tier/variant as in real playback.
        const player = await stage.player({ ...c, tier: design.tier, variant: design.variant }, design, media, true);
        const run = { prepareMs: ms(now() - begin) };
        result.runs.push(run);
        let different = 0;
        try {
          for (const ref of slots) {
            const bytes = verify(ref);
            const { frame, rgba, png } = await player.sample(ref.t);
            frame.referenceSHA256 = ref.rgbaSHA256;
            frame.equal = ref.rgbaSHA256 === frame.rgbaSHA256;
            if (!frame.equal) {
              different++;
              if (bytes) {
                const data = decode(bytes);
                if (hash(data) !== ref.rgbaSHA256) throw Error('Reference hash mismatch at ' + ref.t);
                frame.delta = differences(data, rgba, stage.config.viewport.width);
              }
              if (different <= 5) {
                frame.file = 'frames/' + c.id + '/' + Math.round(ref.t * 1e6) + '.png';
                const filename = path.join(target, frame.file);
                fs.mkdirSync(path.dirname(filename), { recursive: true });
                fs.writeFileSync(filename, png);
              }
            }
            result.frames.push(frame);
          }
        } finally {
          await player.close();
          run.totalMs = ms(now() - begin);
          run.frames = result.frames.length;
        }
        if (different) process.exitCode = 1;
        result.different = different;
        return { ...summary(result), different, metadataIdentical, archiveSHA256, designSHA256 };
      } catch (e) {
        result.error = e.message;
        throw e;
      } finally {
        write(report, result);
      }
    });
    const checked = reports.filter(r => !r.error);
    const different = checked.reduce((n, r) => n + r.different, 0);
    const samples = checked.reduce((n, r) => n + r.samples, 0);
    const errors = reports.length - checked.length;
    summaries[mode] = {
      commit, rendererSHA256, opts, runMs: ms(now() - start), samples, different, errors,
      reused: reports.filter(r => r.reused).length, cases: reports,
    };
    if (!opts.watch) write(path.join(target, 'report.json'), summaries[mode]);
    console.log(mode, samples, 'frames,', different, 'different,', errors, 'case errors');
  }
  return summaries;
}

module.exports = compare;
module.exports.differences = differences;
module.exports.open = open;
