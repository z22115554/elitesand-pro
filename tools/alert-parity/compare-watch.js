'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { commit, write } = require('./compare-source');

// Consume both independent streams as files appear. Keep every batch even
// if an author exports the same ID again. A timeout is a failed run, with
// the missing IDs listed explicitly in each mode's report.
module.exports = async function watch({ opts, cases, out, invoke }) {
  const batch = Number(opts.batch || 8), timeout = Number(opts.idle || 1200) * 1000;
  if (!Number.isSafeInteger(batch) || batch < 1 || !Number.isFinite(timeout) || timeout < 1000) {
    throw Error('Invalid --batch (files) or --idle (seconds)');
  }
  const folder = path.join(out, 'comparison');
  fs.mkdirSync(folder, { recursive: true });
  const history = fs.mkdtempSync(path.join(folder, 'watch-'));
  const modes = ['GUI', 'Code'].filter(mode => opts[mode.toLowerCase()]).map(mode => ({
    mode, dir: opts[mode.toLowerCase()], done: new Map(), summaries: new Map(),
  }));
  let sequence = 0, last = Date.now();
  function publish(state) {
    const results = cases.map(c => state.summaries.get(c.id) || { id: c.id, missing: true });
    const summary = {
      commit, opts, history: path.basename(history),
      samples: results.reduce((n, r) => n + (r.samples || 0), 0),
      different: results.reduce((n, r) => n + (r.different || 0), 0),
      errors: results.filter(r => r.error).length, missing: results.filter(r => r.missing).length,
      cases: results,
    };
    write(path.join(folder, state.mode, 'report.json'), summary);
    write(path.join(history, state.mode + '.json'), summary);
    return summary;
  }
  console.log('Watching', modes.map(m => m.dir).join(', '), 'for', cases.length, 'cases each. History:', history);
  while (true) {
    let complete = true, idle = true;
    for (const state of modes) {
      const { mode, dir, done } = state;
      const pending = [];
      for (const c of cases) {
        const file = path.resolve(dir, c.id + '.esalert');
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        if (!stat || Date.now() - stat.mtimeMs < 1500) {
          complete = false;
          done.delete(c.id);
          state.summaries.delete(c.id);
          continue;
        }
        const token = stat.size + ':' + stat.mtimeMs;
        if (done.get(c.id) === token) continue;
        complete = false;
        pending.push({ c, token });
        if (pending.length === batch) break;
      }
      if (!pending.length) continue;
      idle = false;
      const ids = pending.map(p => p.c.id);
      const options = { ...opts, gui: undefined, code: undefined, [mode.toLowerCase()]: dir, only: ids.join(',') };
      console.log('Batch', ++sequence, mode, ids.join(','));
      const reports = (await invoke(options, pending.map(p => p.c)))[mode];
      const dest = path.join(history, String(sequence).padStart(4, '0') + '-' + mode);
      write(path.join(dest, 'report.json'), reports);
      for (const [i, result] of reports.cases.entries()) {
        const file = result.id + '.json';
        const details = JSON.parse(fs.readFileSync(path.join(folder, mode, file), 'utf8'));
        write(path.join(dest, file), details);
        for (const frame of details.frames) {
          if (!frame.file) continue;
          const target = path.join(dest, frame.file);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.copyFileSync(path.join(folder, mode, frame.file), target);
        }
        state.summaries.set(result.id, { ...result, rendererSHA256: reports.rendererSHA256, batch: sequence });
        done.set(result.id, pending[i].token);
      }
      const s = publish(state);
      console.log(mode, done.size + '/' + cases.length, s.different, 'different frames,', s.errors, 'case errors');
      last = Date.now();
    }
    if (complete) return;
    if (idle && Date.now() - last > timeout) {
      for (const state of modes) publish(state);
      throw Error('Timed out waiting for files. See ' + history);
    }
    if (idle) await delay(1500);
  }
};
