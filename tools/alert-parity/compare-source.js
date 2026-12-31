'use strict';

// Always read the reference and its case definitions from the designated Git
// tree. A newer checkout, including any uncommitted brush changes, is used
// only for the candidate renderer.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const AdmZip = require('adm-zip');

const commit = 'cb30b83787ece6843e543b6ea1d3489985b48398';
const root = path.resolve(__dirname, '../..');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function write(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

function source(out) {
  const temp = path.join(root, '.local/parity-compare');
  fs.mkdirSync(temp, { recursive: true });
  const dir = fs.mkdtempSync(path.join(temp, 'ref-'));
  const zip = path.join(dir, 'source.zip');
  execFileSync('git', ['archive', '--format=zip', '--output=' + zip, commit,
    'public/alert-show', 'public/js', 'public/vendor/js-interpreter.min.js'],
  { cwd: root, windowsHide: true });
  const archive = new AdmZip(zip);
  // Write only the requested public sources from this fixed Git tree. No
  // archive permissions or symlinks are restored into the new scratch folder.
  for (const entry of archive.getEntries()) {
    if (entry.isDirectory) continue;
    if (!/^public\/(?:alert-show\/|js\/|vendor\/js-interpreter\.min\.js$)/.test(entry.entryName) ||
        entry.entryName.split('/').some(part => !part || part === '.' || part === '..' || /[:\\]/.test(part))) {
      throw Error('Unexpected entry in reference archive');
    }
    const file = path.resolve(dir, entry.entryName);
    if (!file.startsWith(dir + path.sep)) throw Error('Unexpected reference path');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, entry.getData(), { flag: 'wx' });
  }
  const files = Object.fromEntries(archive.getEntries().filter(e => !e.isDirectory)
    .map(e => [e.entryName, hash(e.getData())]));
  const frozen = path.join(dir, 'public');
  const catalog = require(path.join(frozen, 'alert-show/catalog.json'));
  const official = require(path.join(frozen, 'alert-show/official.json'));
  const D = require(path.join(frozen, 'js/alert-design.js'));
  const followTitle = require(path.join(frozen, 'js/i18n.js')).catalogs['zh-TW']['alertShow.followTitle'];
  const cases = D.events.flatMap(event => D.choices(event, catalog).map(({ tier, index, name, dur }) => ({
    id: [event, tier, index].join('-'), event, tier, variant: index, name, duration: dur, officialId: null,
  })));
  for (const { id, name, design } of official) {
    const { event, tier, variant, duration } = design;
    cases.push({ id: 'official-' + id, event, tier, variant, name, duration, officialId: id });
  }
  if (cases.length !== 105 || new Set(cases.map(c => c.id)).size !== cases.length) throw Error('Unexpected case list');
  for (const c of cases) {
    const { event, tier } = c;
    c.values = {
      name: 'Mika',
      n: event === 'raid' ? c.officialId ? 500 : ({ r1: 5, r2: 24, r3: 120, r4: 500 })[tier]
        : event === 'gift' ? Number(tier.slice(1)) : 0,
      months: event === 'resub' ? 6 : 0,
      message: event === 'donation' || event === 'resub' ? '謝謝你的歌聲！' : '',
      amountText: event === 'donation' ? 'NT$ 500' : '',
      lang: 'zh-TW', titleOverride: event === 'follow' ? followTitle : '',
    };
  }
  const fingerprint = { commit, files, casesSHA256: hash(JSON.stringify(cases)) };
  for (const [name, data] of [['source.json', fingerprint], ['cases.json', cases]]) {
    const file = path.join(out, name);
    if (!fs.existsSync(file)) write(file, data);
    else if (JSON.stringify(JSON.parse(fs.readFileSync(file, 'utf8'))) !== JSON.stringify(data)) {
      throw Error('Frozen ' + name + ' differs. Choose a new --out folder.');
    }
  }
  return { frozen, cases, official, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

// Project older full-public manifests on the same rendering inputs. If the
// stage HTML changes its own hash changes, forcing a new capture regardless.
function rendererInputs(files, dir) {
  const html = fs.readFileSync(path.join(dir, 'alert-show/stage.html'), 'utf8');
  const scripts = new Set([...html.matchAll(/<script\b[^>]*\bsrc=["'](\/js\/[^"']+)["']/gi)]
    .map(match => 'public' + match[1].split('?')[0]));
  if (!scripts.has('public/js/alert-design.js')) throw Error('Cannot determine stage dependencies');
  return Object.fromEntries(Object.entries(files).filter(([name]) =>
    name.startsWith('public/alert-show/') || scripts.has(name) || name === 'public/vendor/js-interpreter.min.js'));
}

// Freeze the working renderer per invocation, too. Edits made while a large
// suite runs take effect on the next invocation, never half way through a set.
function candidateSource() {
  const dir = fs.mkdtempSync(path.join(root, '.local/parity-compare/current-'));
  const files = {};
  function copy(name) {
    const origin = path.join(root, name), dest = path.join(dir, name);
    const info = fs.lstatSync(origin);
    if (info.isDirectory()) {
      for (const child of fs.readdirSync(origin).sort()) copy(name + '/' + child);
    } else if (info.isFile()) {
      const bytes = fs.readFileSync(origin);
      files[name] = hash(bytes);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes);
    } else throw Error('Not a static file: ' + name);
  }
  for (const name of ['public/alert-show', 'public/js', 'public/vendor/js-interpreter.min.js']) copy(name);
  const snapshot = path.join(dir, 'public');
  return { dir: snapshot, files: rendererInputs(files, snapshot), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
module.exports = { commit, root, source, candidateSource, rendererInputs, hash, write };
