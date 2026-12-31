'use strict';

// node tools/alert-parity/compare.js --baseline [--only id,id --times 0.2,1.5 | --fps 60]
// node tools/alert-parity/compare.js --gui ../alerts-39-all/GUI --code ../alerts-39-all/Code
// Add --watch to the last command to check files as they're exported.
// --refresh reuses an exact successful match only if the browser, complete
// stage inputs, package, reference and requested time slots still match.
// --edges keeps a separate suite under <out>/edges for both 120 ms samples.
// --hash-only stores new reference hashes without PNGs. To recover a PNG
// rerun --baseline without --hash-only. The previous hash must match.
// Use --out to choose a separate baseline. --list only prepares cases.json.
// Slots are additive. A comparison uses all recorded samples unless filtered.
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { root, commit, source, candidateSource, hash, write } = require('./compare-source');
const { launch, now, ms } = require('./compare-stage');

const { values: opts } = parseArgs({ options: Object.fromEntries([
  ...['baseline', 'list', 'hash-only', 'watch', 'edges', 'refresh'].map(k => [k, { type: 'boolean' }]),
  ...['out', 'only', 'times', 'fps', 'jobs', 'gui', 'code', 'batch', 'idle'].map(k => [k, { type: 'string' }]),
]) });
const jobs = Number(opts.jobs || 1);
const out = path.resolve(opts.out || path.join(root, '../alerts-39-all/baseline'), opts.edges ? 'edges' : '.');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const slot = t => String(Math.round(t * 1e6)).padStart(9, '0');
const byTime = (a, b) => a.t - b.t;
const resultPath = c => path.join(out, 'results', c.id + '.json');

function times(c, recorded) {
  let list;
  if (opts.edges) list = [0.12, Math.round((c.duration - 0.12) * 1000) / 1000];
  else if (opts.fps !== undefined) {
    const fps = Number(opts.fps);
    if (!Number.isInteger(fps) || fps < 1 || fps > 120) throw Error('--fps must be 1..120');
    list = Array.from({ length: Math.ceil(c.duration * fps - 1e-9) }, (_, i) => i / fps);
  } else if (opts.times !== undefined) list = opts.times.split(',').map(t => t.trim() ? Number(t) : NaN);
  else if (recorded) list = recorded.frames.map(frame => frame.t);
  else list = [0.1, 0.3, 0.5, 0.7, 0.9].map(x => Math.round(x * c.duration * 1000) / 1000);
  if (!list.length || list.some(t => !(t >= 0 && t < c.duration))) throw Error('Requested time is outside ' + c.id);
  const sorted = Array.from(new Set(list)).sort((a,b) => a - b);
  if (new Set(sorted.map(slot)).size !== sorted.length) throw Error('Time slots are too close');
  return sorted;
}

function original(src, c) {
  if (!c.officialId) return undefined;
  const entry = src.official.find(o => o.id === c.officialId);
  if (!entry) throw Error('Missing original ' + c.id);
  return entry.design;
}

function verify(frame) {
  if (frame.hashOnly) return null;
  const bytes = fs.readFileSync(path.join(out, frame.file));
  if (hash(bytes) !== frame.pngSHA256) throw Error('Damaged baseline ' + frame.file);
  return bytes;
}

async function capture(stage, src, c) {
  const start = now();
  const file = resultPath(c);
  const result = fs.existsSync(file) ? read(file) : { id: c.id, commit, frames: [], runs: [] };
  if (result.id !== c.id || result.commit !== commit) throw Error('Wrong baseline ' + file);
  const needed = times(c).filter(t => {
    const stored = result.frames.find(f => slot(f.t) === slot(t));
    if (!stored) return true;
    if (stored.t !== t) throw Error('Conflicting time slot ' + t);
    if (stored.hashOnly && !opts['hash-only']) return true;
    verify(stored);
    return false;
  });
  if (needed.length) {
    fs.mkdirSync(path.join(out, 'frames', c.id), { recursive: true });
    const player = await stage.player(c, original(src, c));
    const run = { prepareMs: ms(now() - start), frames: 0 };
    result.runs.push(run);
    try {
      for (const t of needed) {
        const { frame, png } = await player.sample(t);
        if (opts['hash-only']) frame.hashOnly = true;
        else {
          const existing = result.frames.find(f => f.t === t);
          if (existing && existing.rgbaSHA256 !== frame.rgbaSHA256) {
            throw Error('Baseline changed while restoring PNG for ' + c.id + ' @ ' + t);
          }
          frame.file = 'frames/' + c.id + '/' + slot(t) + '.png';
          frame.pngSHA256 = hash(png);
          fs.writeFileSync(path.join(out, frame.file), png);
        }
        const index = result.frames.findIndex(f => f.t === t);
        if (index === -1) result.frames.push(frame);
        else result.frames[index] = frame;
        run.frames++;
        if (run.frames % 60 === 0) write(file, result);
      }
    } finally {
      await player.close();
      run.totalMs = ms(now() - start);
      result.frames.sort(byTime);
      write(file, result);
    }
  }
  return summary(result);
}

function summary(result) {
  const { frames, runs } = result;
  const sum = key => ms(frames.reduce((a, f) => a + f[key], 0));
  return {
    id: result.id, samples: frames.length, drawMs: sum('drawMs'), captureMs: sum('captureMs'),
    worstDrawMs: Math.max(...frames.map(f => f.drawMs)),
    totalMs: ms(runs.reduce((total, run) => total + run.totalMs, 0)),
    blank: frames.filter(f => !f.opaque && !f.partial).map(f => f.t),
  };
}

async function batch(cases, fn) {
  const results = [];
  let i = 0;
  async function worker() {
    while (i < cases.length) {
      const index = i++, c = cases[index];
      try {
        const result = await fn(c);
        results[index] = result;
        console.log(c.id, result.samples, 'samples,', result.totalMs + ' ms', result.different || '');
      } catch (e) {
        results[index] = { id: c.id, error: e.message };
        console.error('FAIL', c.id, e.message);
        process.exitCode = 1;
      }
    }
  }
  await Promise.all(Array.from({ length: jobs }, worker));
  return results;
}

async function main() {
  if (!(opts.baseline || opts.list || opts.gui || opts.code)) throw Error('Select --list, --baseline or --gui/--code DIR');
  if (!Number.isInteger(jobs) || jobs < 1 || jobs > 4 || [opts.times, opts.fps, opts.edges].filter(v => v !== undefined).length > 1) {
    throw Error('Invalid --jobs or conflicting time flags');
  }
  const src = source(out);
  let stage;
  try {
    const requested = opts.only?.split(',');
    const cases = requested ? src.cases.filter(c => requested.includes(c.id)) : src.cases;
    if (requested && requested.length !== cases.length) throw Error('Unknown or duplicate --only IDs');
    if (opts.list) console.log(cases.length, 'cases in', path.join(out, 'cases.json'));
    if (!(opts.baseline || opts.gui || opts.code)) return;
    const environment = path.join(out, 'environment.json');
    function check() {
      if (JSON.stringify(read(environment)) !== JSON.stringify(stage.config)) throw Error('Browser environment changed. Choose a different --out.');
    }
    if (opts.baseline) {
      stage = await launch(src.frozen);
      if (!fs.existsSync(environment)) write(environment, stage.config);
      check();
      const started = now();
      const results = await batch(cases, c => capture(stage, src, c));
      const errors = results.filter(r => r.error);
      const all = src.cases.map(c => {
        if (errors.some(e => e.id === c.id)) return errors.find(e => e.id === c.id);
        return fs.existsSync(resultPath(c)) ? summary(read(resultPath(c))) : { id: c.id, missing: true };
      });
      const samples = all.reduce((s,r) => s + (r.samples || 0), 0);
      write(path.join(out, 'report.json'), { commit, samples, runMs: ms(now() - started), opts, cases: all });
      console.log('Frozen:', samples, 'frames,', errors.length, 'errors,', all.filter(r => r.missing).length, 'missing cases');
      await stage.close();
      stage = null;
    }
    if (opts.gui || opts.code) {
      const compare = require('./compare-candidate');
      async function invoke(options, selected) {
        const current = candidateSource();
        try {
          stage = await launch(current.dir);
          check();
          return await compare({ opts: options, cases: selected, out, stage, current, original: c => original(src, c),
            times, verify, reference: c => read(resultPath(c)), batch, summary });
        } finally {
          if (stage) await stage.close();
          stage = null;
          current.cleanup();
        }
      }
      if (opts.watch) await require('./compare-watch')({ opts, cases, out, invoke });
      else await invoke(opts, cases);
    }
  } finally {
    if (stage) await stage.close();
    src.cleanup();
  }
}

main().catch(err => { console.error(err); process.exitCode = 1; });
