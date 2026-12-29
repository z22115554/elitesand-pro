'use strict';

const { isProgram } = require('./scanner');

const kinds = {
  command: 'Socket · 操作 → 伺服器', broadcast: 'Socket · 伺服器 → 畫面', local: '面板內部事件',
  invoke: 'IPC · 請求', ipc: 'IPC · 通知主程式', renderer: 'IPC · 通知畫面', http: 'HTTP · 前端 → API',
  bridge: 'Socket · 共用轉接', field: '同名欄位', helper: '共用函式', client: '角色字串',
};
const paired = new Set(['command', 'broadcast', 'local', 'invoke', 'ipc', 'renderer', 'http']);
const groupId = (type, key) => type + '/' + key;

function index(files) {
  const groups = new Map();
  const links = [];
  const facts = new Map();
  // Use the route's declared parameter name only when exactly one Express
  // pattern has this shape. A templated client URL is still a clue.
  const routes = new Map();
  for (const { endpoints } of files.values()) {
    for (const { type, key, role } of endpoints) {
      if (type !== 'http' || role !== 'receive') continue;
      const shape = key.replace(/\/:[\w]+(?=\/|$)/g, '/:param');
      if (!routes.has(shape)) routes.set(shape, new Set());
      routes.get(shape).add(key);
    }
  }
  for (const { file, endpoints, imports } of files.values()) {
    const local = [];
    facts.set(file, local);
    for (const { type, key, role, line, site } of endpoints) {
      const template = type === 'http' && role === 'send' && key.includes('/:param');
      const pattern = template && routes.get(key);
      const name = pattern?.size === 1 ? [...pattern][0] : key;
      const id = groupId(type, name);
      local.push({ type, key: name, role });
      if (!groups.has(id)) groups.set(id, { id, type, key: name, paired: paired.has(type), refs: [] });
      groups.get(id).refs.push({ file, role, line, site, ...(template ? { template: true } : {}) });
    }
    for (const { target, line } of imports) {
      const resolved = ['', '.js', '.cjs', '.mjs', '/index.js', '/index.cjs'].map(s => target + s).find(p => files.has(p));
      links.push({ source: file, request: target, target: resolved || target, line, resolved: !!resolved });
    }
  }
  return { groups, links, facts };
}

const side = (group, role) => group.refs.filter(r => r.role === role);
const connected = g => side(g, 'send').length && side(g, 'receive').length;
// A consumer file may still read the same field in a second branch. Compare
// the count per file and role, then narrow likely locations by context.
function reducedUses(old, now, changes) {
  const lost = [];
  for (const file of new Set(old.refs.filter(r => changes.has(r.file)).map(r => r.file))) {
    for (const role of new Set(old.refs.filter(r => r.file === file).map(r => r.role))) {
      const prev = old.refs.filter(r => r.file === file && r.role === role);
      const next = now.refs.filter(r => r.file === file && r.role === role);
      if (!next.length || next.length >= prev.length) continue;
      const rest = [...prev];
      for (const ref of next) {
        const match = rest.findIndex(r => r.site === ref.site);
        if (match >= 0) rest.splice(match, 1);
      }
      lost.push(...rest);
    }
  }
  return lost;
}

function compare(previous, current, changes) {
  const changedPaths = new Set(changes);
  const warnings = [];
  const add = (reason, group, refs) => warnings.push({ reason, id: group.id, refs });
  for (const group of previous.groups.values()) {
    const now = current.groups.get(group.id);
    if (now) {
      const reduced = reducedUses(group, now, changedPaths);
      if (reduced.length) add('同檔案內的引用減少，請比對原位置', group, reduced);
    }
    if (group.type === 'bridge' && !now) add('找不到共用事件轉接', group, group.refs);
    if (now && ['field', 'helper', 'client'].includes(group.type)) {
      const removed = new Set(group.refs.map(r => r.file));
      for (const ref of now.refs) removed.delete(ref.file);
      if (removed.size) add('同名線索從部分檔案消失', group,
        [...removed].map(file => group.refs.find(r => r.file === file)));
    }
    if (!group.paired || !connected(group)) continue;
    if (!now) {
      add('兩端一起移除或更名', group, group.refs);
      continue;
    }
    for (const role of ['send', 'receive']) {
      const old = side(group, role);
      const next = side(now, role);
      const label = role === 'send' ? '送出' : '接收';
      const gone = old.filter(ref => !next.some(r => r.file === ref.file));
      if (!next.length) add('找不到原有的' + label + '端', group, gone);
      else if (gone.length) add(label + '端檔案減少或搬移', group, gone);
    }
  }
  for (const group of current.groups.values()) {
    if (group.paired && !previous.groups.has(group.id) && !connected(group)) {
      add('新名稱只辨識到一端', group, group.refs);
    }
  }
  const resolved = new Map(previous.links.filter(l => l.resolved).map(l => [l.source + '\0' + l.request, l]));
  for (const link of current.links) {
    if (link.resolved) continue;
    const was = resolved.get(link.source + '\0' + link.request);
    if (was && changes.includes(was.target)) {
      warnings.push({ reason: '原有的檔案引用已無法解析', id: 'import/' + was.target, refs: [{ file: link.source, line: link.line }] });
    }
  }
  return warnings;
}

// Compare structural references, not line numbers. A reformat should not turn a
// common file (e.g. socket-handler.js) into an alert on every feature.
function signatures(facts) {
  const counts = new Map();
  for (const { key, type, role } of facts || []) {
    const name = groupId(type, key) + '\0' + role;
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  return counts;
}
function different(before, after) {
  const a = signatures(before);
  const b = signatures(after);
  return [...new Set([...a.keys(), ...b.keys()].filter(k => a.get(k) !== b.get(k)).map(k => k.split('\0')[0]))];
}

function build(snapshot, guides = []) {
  const { base, branch, head, files, changes, before } = snapshot;
  const previous = index(before);
  const current = index(files);
  const warnings = compare(previous, current, changes);
  for (const group of current.groups.values()) for (const ref of group.refs) delete ref.site;
  for (const warning of warnings) for (const ref of warning.refs) delete ref.site;
  const paths = [...files.keys()];
  const dynamic = [];
  const errors = [];
  for (const { file, error, dynamic: skips } of files.values()) {
    if (error) errors.push({ file, ...error });
    for (const skip of skips) dynamic.push({ file, ...skip });
  }
  const diff = changes.map(file => ({
    file, status: !files.has(file) ? '刪除' : !before.has(file) ? '新增' : '修改',
    ids: different(previous.facts.get(file), current.facts.get(file)),
    baselineUnknown: !!before.get(file)?.error,
  }));
  const ids = new Set(diff.flatMap(d => d.ids));
  const changedFiles = new Set(changes);
  const peers = [];
  for (const id of ids) {
    const group = current.groups.get(id);
    if (!group) continue;
    const files = [...new Set(group.refs.filter(r => !changedFiles.has(r.file)).map(r => r.file))];
    if (files.length) peers.push({ id, files });
  }
  peers.sort((a, b) => Number(current.groups.get(b.id).paired) - Number(current.groups.get(a.id).paired) ||
    a.files.length - b.files.length);
  const groups = [...current.groups.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
  for (const group of groups) group.changed = ids.has(group.id);
  const owners = new Map();
  for (const flow of guides) {
    for (const file of new Set(flow.nodes.flatMap(n => n.files))) {
      owners.set(file, (owners.get(file) || 0) + 1);
    }
  }
  const flows = guides.map(flow => {
    const nodes = flow.nodes.map(n => {
      const missing = n.files.filter(p => !files.has(p));
      const matches = changes.filter(p => n.files.includes(p));
      for (const p of missing) {
        if (!errors.some(e => e.file === p)) errors.push({ file: p, reason: '導覽引用的路徑已消失' });
      }
      const evidence = groups.filter(g => n.keys.includes(g.key) && g.refs.some(r => n.files.includes(r.file)));
      const unlinked = n.keys.filter(key => !evidence.some(g => g.key === key));
      if (!missing.length && unlinked.length) {
        errors.push({ file: n.files.join('、'), reason: flow.short + ' / ' + n.name + ' 找不到導覽線索 ' + unlinked.join('、') });
      }
      // A change to a shared router is weaker than a change to this node's
      // own event. Keep the former discoverable without lighting up every path.
      const direct = matches.filter(p => owners.get(p) === 1 ||
        diff.find(d => d.file === p).ids.some(id => n.keys.includes(id.slice(id.indexOf('/') + 1))));
      return { ...n, missing, unlinked, matches, direct, evidence: evidence.map(g => g.id) };
    });
    const touched = [...new Set(nodes.flatMap(n => n.matches))];
    const direct = [...new Set(nodes.flatMap(n => n.direct))];
    const related = [...new Set(nodes.flatMap(n => n.evidence))].filter(id => ids.has(id));
    const tests = paths.filter(p => p.startsWith('tests/') && flow.tests.test(p));
    return { ...flow, nodes, touched, direct, related, tests };
  });
  const programs = paths.filter(p => !p.startsWith('tests/') && isProgram(p) && !files.get(p).error).length;
  return { version: 1, head, base, branch, programs, paths, groups, kinds, flows, diff, peers, warnings, errors, dynamic,
    links: current.links.filter(l => l.resolved) };
}

module.exports = { build, index, compare };
