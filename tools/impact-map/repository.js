'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { scan, isProgram } = require('./scanner');

const roots = ['public', 'server', 'electron', 'live-stage', 'native', 'ai', 'practice-cards', 'tests', 'tools'];
const limit = 4 * 1024 * 1024;
const tracked = p => !/(?:^|\/)(?:\.|vendor\/|node_modules\/|third[-_]party\/|dist\/|build\/)|\.min\./i.test(p) &&
  (/^(?:public|server|electron|live-stage|native|ai|practice-cards)\/.+\.(?:[cm]?js|html|css|py|cpp|h|inc)$/.test(p) ||
   ['public/alert-show/official.json', 'tools/register-alert-template.js', 'tools/alert-demo/build.js', 'tools/alert-demo/editor-host.js'].includes(p) ||
   p === 'live-stage/integrations/spout/build-native.cmd' || p === 'tools/package-live-stage.js' ||
   /^tools\/(?:build-(?:installer|portable|spout-native)|prepare-spout-native)\.ps1$/.test(p) ||
   /^tests\/.+\.(?:[cm]?js|py)$/.test(p));

// Worktree versus a Git commit, including staged, unstaged, untracked and deleted paths.
// Only changed blobs need to be parsed twice. No checkout, hooks or writes to the index.
function snapshot(root, requested) {
  function git(args, input) {
    return execFileSync('git', args, { cwd: root, input, windowsHide: true, maxBuffer: 128 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'] });
  }
  const read = (...args) => git(args).toString('utf8').trimEnd();
  const tryRead = (...args) => { try { return read(...args); } catch { return ''; } };
  const list = (...args) => read(...args).split('\0').filter(Boolean);
  const head = read('rev-parse', 'HEAD');
  const branch = tryRead('branch', '--show-current') || 'HEAD';
  const fork = tryRead('merge-base', 'main', head);
  let base = requested ? read('rev-parse', '--verify', '--end-of-options', requested + '^{commit}') : fork || head;
  const others = list('ls-files', '-z', '--others', '--exclude-standard', '--', ...roots).filter(tracked);
  const diff = ref => list('diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-only', '-z', ref, '--', ...roots).filter(tracked);
  let modified = diff(base);
  if (!requested && base === head && !modified.length && !others.length) {
    base = tryRead('rev-parse', '--verify', 'HEAD^') || head;
    modified = diff(base);
  }
  const changes = new Set([...modified, ...others]);
  const names = [...new Set([...list('ls-files', '-z', '--cached', '--', ...roots).filter(tracked), ...others])].sort();
  const files = new Map();
  const realRoot = fs.realpathSync(root);
  for (const file of names) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    const stat = fs.lstatSync(full);
    if (!stat.isFile() || stat.size > limit || !fs.realpathSync(full).startsWith(realRoot + path.sep)) {
      files.set(file, { ...scan(file, ''), error: { line: 1, reason: '連結、非一般檔案或超過 4 MB' } });
    } else {
      files.set(file, scan(file, isProgram(file) && !file.startsWith('tests/') ? fs.readFileSync(full, 'utf8') : ''));
    }
  }
  const before = new Map(files);
  for (const file of changes) before.delete(file);
  const blobs = [];
  if (changes.size) {
    for (const item of list('ls-tree', '-rlz', base, '--', ...roots)) {
      const [info, file] = [item.slice(0, item.indexOf('\t')), item.slice(item.indexOf('\t') + 1)];
      if (!changes.has(file)) continue;
      const [mode, , oid, size] = info.split(/\s+/);
      if (!/^100/.test(mode) || Number(size) > limit) {
        before.set(file, { ...scan(file, ''), error: { line: 1, reason: '基準檔案未解析' } });
      } else if (!isProgram(file) || file.startsWith('tests/')) before.set(file, scan(file, ''));
      else blobs.push({ file, oid });
    }
  }
  if (blobs.length) {
    const data = git(['cat-file', '--batch'], blobs.map(b => b.oid + '\n').join(''));
    let offset = 0;
    for (const { file, oid } of blobs) {
      const end = data.indexOf(10, offset);
      const [hash, type, size] = data.toString('ascii', offset, end).split(' ');
      if (hash !== oid || type !== 'blob' || !/^\d+$/.test(size)) throw Error('無法讀取基準檔案 ' + file);
      before.set(file, scan(file, data.toString('utf8', end + 1, end + 1 + Number(size))));
      offset = end + 2 + Number(size);
    }
  }
  return { branch, base, head, before, files, changes: [...changes].sort() };
}
module.exports = { snapshot, tracked };
