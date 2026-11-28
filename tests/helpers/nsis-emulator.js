'use strict';
// A SMALL APPROXIMATION OF NSIS, NOT NSIS.
//
// It interprets only the instruction subset used by the un.EsAi* uninstaller
// functions in electron/installer.nsh, against an in-memory, case-insensitive
// Windows-like file system with junctions and locked files, so their LOGIC
// (register save/restore, string slicing, jumps, link handling) runs in tests.
// It does not prove that the real makensis/Windows behave the same: string
// encodings, plug-ins (System::Call), MessageBox, file I/O and the uninstaller
// runtime are modelled, not executed. Any unsupported instruction throws, so
// a new construct in those functions forces this helper (and a reviewer) to
// look at it. Adapted from the independent reviewer's emulator.

function tokenize(line) {
  const out = [];
  let i = 0;
  while (i < line.length) {
    if (/\s/.test(line[i])) { i++; continue; }
    if (line[i] === '"' || line[i] === "'") {
      const q = line[i];
      let j = i + 1;
      while (j < line.length && line[j] !== q) j++;
      out.push({ s: line.slice(i + 1, j), q: true });
      i = j + 1;
      continue;
    }
    if (line[i] === ';') break; // trailing comment
    let j = i;
    while (j < line.length && !/\s/.test(line[j])) j++;
    out.push({ s: line.slice(i, j), q: false });
    i = j;
  }
  return out;
}

function load(src) {
  const fns = {};
  let cur = null;
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.replace(/^\s+/, '');
    if (!line || line.startsWith(';')) continue;
    let m;
    if ((m = line.match(/^Function (\S+)/))) { cur = { name: m[1], code: [], labels: {} }; fns[m[1]] = cur; continue; }
    if (line.startsWith('FunctionEnd')) { cur = null; continue; }
    if (!cur) continue;
    if ((m = line.match(/^([A-Za-z_][\w.]*):\s*$/))) { cur.labels[m[1]] = cur.code.length; continue; }
    cur.code.push(tokenize(line));
  }
  return fns;
}

function run(fns, name, env) {
  const regs = env.regs;
  const stack = env.stack;
  // $\r $\n, $(LangString) -> <Name>, $R0-$R9 / $0-$9, user Vars (kept in regs),
  // and built-in variables from env.vars ($INSTDIR, $APPDATA, $TEMP).
  const expand = (s) => s.replace(/\$\\r/g, '\r').replace(/\$\\n/g, '\n')
    .replace(/\$\(([A-Za-z]+)\)/g, (_, k) => `<${k}>`)
    .replace(/\$\{?(R[0-9]|[0-9]|[A-Za-z_][A-Za-z0-9_]*)\}?/g, (m, v) => (Object.hasOwn(regs, v) ? regs[v] : Object.hasOwn(env.vars, v) ? env.vars[v] : /^(R?[0-9])$/.test(v) ? '' : m));
  const reg = (t) => t.s.replace(/^\$/, '');
  const f = fns[name];
  if (!f) throw Error('no function ' + name);
  env.calls = env.calls || [];
  env.calls.push(name);
  let pc = 0;
  let steps = 0;
  const jump = (label) => {
    if (label === undefined || label === '' || label === '0') return;
    if (/^[+-]\d+$/.test(label)) { pc = pc - 1 + Number(label); return; }
    if (!(label in f.labels)) throw Error('unknown label ' + label + ' in ' + name);
    pc = f.labels[label];
  };
  const strcpy = (s, max, off) => {
    let start = off === undefined ? 0 : Number(off);
    if (start < 0) start = Math.max(0, s.length + start);
    let r = s.slice(start);
    if (max !== undefined && max !== '') { const n = Number(max); r = n < 0 ? r.slice(0, Math.max(0, r.length + n)) : r.slice(0, n); }
    return r;
  };
  while (pc < f.code.length) {
    if (++steps > 1e6) throw Error('runaway loop in ' + name);
    const t = f.code[pc++];
    const op = t[0].s;
    const a = t.slice(1).map((x) => x.s);
    switch (op) {
      case 'Push': stack.push(expand(a[0])); break;
      case 'Pop': if (!stack.length) throw Error('stack underflow in ' + name); regs[reg(t[1])] = stack.pop(); break;
      case 'Exch':
        if (!a.length) { const x = stack.pop(); const y = stack.pop(); stack.push(x, y); }
        else { const r = reg(t[1]); const top = stack.pop(); stack.push(regs[r] ?? ''); regs[r] = top; }
        break;
      case 'StrCpy': regs[reg(t[1])] = strcpy(expand(a[1]), a[2] !== undefined ? expand(a[2]) : undefined, a[3] !== undefined ? expand(a[3]) : undefined); break;
      case 'StrLen': regs[reg(t[1])] = String(expand(a[1]).length); break;
      case 'StrCmp': jump(expand(a[0]).toLowerCase() === expand(a[1]).toLowerCase() ? a[2] : a[3]); break;
      case 'IntCmp': { const x = Number(expand(a[0])); const y = Number(expand(a[1])); jump(x === y ? a[2] : x < y ? a[3] : a[4]); break; }
      case 'IntOp': {
        const x = Number(expand(a[1])); const o = a[2]; const y = Number(expand(a[3]));
        regs[reg(t[1])] = String(o === '&' ? (x & y) : o === '+' ? x + y : o === '-' ? x - y : NaN);
        break;
      }
      case 'Goto': jump(a[0]); break;
      case 'Call': run(fns, a[0], env); break;
      case 'ClearErrors': env.err = false; break;
      case 'IfErrors': jump(env.err ? a[0] : a[1]); break;
      case 'IfFileExists': jump(env.fs.exists(expand(a[0])) ? a[1] : a[2]); break;
      case 'IfSilent': jump(env.silent ? a[0] : a[1]); break;
      case 'System::Call': {
        const setEnv = a[0].match(/^kernel32::SetEnvironmentVariable\(t "([A-Z_]+)", t "(.*)"\) i$/);
        if (setEnv) { (env.envVars = env.envVars || {})[setEnv[1]] = expand(setEnv[2]); break; }
        const m = a[0].match(/^kernel32::GetFileAttributesW\(w (r\d|R\d|"[^"]*")\) i \.r(\d)$/);
        if (!m) throw Error('unsupported System::Call ' + a[0]);
        const src = m[1][0] === '"' ? expand(m[1].slice(1, -1)) : m[1][0] === 'r' ? regs[m[1].slice(1)] : regs['R' + m[1].slice(1)];
        regs[m[2]] = String(env.fs.attrs(src));
        break;
      }
      case 'FindFirst': {
        const list = env.fs.find(expand(a[2]));
        const h = 'h' + (env.h = (env.h || 0) + 1);
        env.handles[h] = list;
        regs[reg(t[1])] = h;
        if (!list.length) { env.err = true; regs[reg(t[2])] = ''; } else regs[reg(t[2])] = list.shift();
        break;
      }
      case 'FindNext': {
        const list = env.handles[expand(a[0])];
        if (!list || !list.length) { env.err = true; regs[reg(t[2])] = ''; } else regs[reg(t[2])] = list.shift();
        break;
      }
      case 'FindClose': break;
      case 'Delete': env.log.push('Delete ' + expand(a[0])); if (!env.fs.del(expand(a[0]))) env.err = true; break;
      case 'RMDir':
        if (a[0] === '/r' || a[0] === '/R') throw Error('RMDir /r is not allowed');
        env.log.push('RMDir ' + expand(a[0]));
        if (!env.fs.rmdir(expand(a[0]))) env.err = true;
        break;
      case 'MessageBox': {
        const text = expand(a[1]);
        env.log.push('MessageBox ' + a[0] + ' ' + text.replace(/\r\n/g, ' | '));
        const yes = env.answer === 'yes';
        const i = a.indexOf('IDYES');
        if (yes && i >= 0) jump(a[i + 1]);
        break;
      }
      case 'FileOpen': {
        const file = expand(a[1]);
        if (!env.fs.isFile(file)) { env.err = true; break; }
        env.file = { lines: env.fs.lines(file) };
        regs[reg(t[1])] = 'F';
        break;
      }
      case 'FileSeek': env.log.push('FileSeek ' + a.slice(1).join(' ')); break;
      case 'FileReadUTF16LE': if (!env.file.lines.length) { env.err = true; regs[reg(t[2])] = ''; } else regs[reg(t[2])] = env.file.lines.shift(); break;
      case 'FileClose': break;
      case 'nsExec::Exec': {
        // The child sees the environment variables set before it (env.envVars).
        const cmd = expand(a[0]);
        env.log.push('Exec ' + cmd);
        stack.push(String(env.onExec ? env.onExec(cmd, { ...(env.envVars || {}) }, env) : (env.execResult ?? '0')));
        break;
      }
      case 'GetTempFileName': {
        const file = `${env.vars.TEMP}\\nsa${(env.tmpCount = (env.tmpCount || 0) + 1)}.tmp`;
        env.fs.add(file, { file: true, lines: [] });
        regs[reg(t[1])] = file;
        break;
      }
      default: throw Error('unsupported instruction ' + op + ' in ' + name);
    }
  }
}

// customUnInstall is a macro, not a function. Only the ${IfNot} ${isUpdated}
// branch structure and calls of the functions named by `only` are executed;
// any other line (for example cleanup that another branch adds to the same
// macro) is skipped and listed in env.skippedMacroLines.
function runUninstallMacro(src, fns, env, { only = /^un\.EsData/ } = {}) {
  const body = src.slice(src.indexOf('!macro customUnInstall'), src.indexOf('!macroend', src.indexOf('!macro customUnInstall')));
  const lines = body.split(/\r?\n/).slice(1).map((line) => line.trim()).filter((line) => line && !line.startsWith(';'));
  let skip = false;
  for (const line of lines) {
    if (line === '${IfNot} ${isUpdated}') { skip = env.isUpdated === true; continue; }
    if (line === '${EndIf}') { skip = false; continue; }
    const call = line.match(/^Call (\S+)$/);
    if (call && only.test(call[1])) { if (!skip) run(fns, call[1], env); continue; }
    (env.skippedMacroLines = env.skippedMacroLines || []).push(line);
  }
}

// Case-insensitive Windows-like file system. Entries: { dir }, { junction:
// target }, { file, locked, lines }. A junction inside a path is followed;
// as the last element it is reported as a reparse point.
class VirtualFs {
  constructor() { this.n = new Map(); }
  key(p) { return p.toLowerCase(); }
  add(p, e = {}) { this.n.set(this.key(p), { name: p, ...e }); return this; }
  real(p, followLeaf = true) {
    const parts = p.split('\\');
    let cur = parts[0];
    for (let i = 1; i < parts.length; i++) {
      cur = cur + '\\' + parts[i];
      const e = this.n.get(this.key(cur));
      if (e && e.junction && (i < parts.length - 1 || followLeaf)) cur = e.junction;
    }
    return cur;
  }
  get(p, followLeaf = true) { return this.n.get(this.key(this.real(p, followLeaf))); }
  attrs(p) {
    const e = this.get(p, false);
    if (!e) return -1;
    return (e.dir || e.junction || e.dirJunction ? 0x10 : 0x20) | (e.junction || e.symlink ? 0x400 : 0);
  }
  exists(p) {
    if (p.endsWith('\\*.*')) { const e = this.get(p.slice(0, -4)); return !!(e && (e.dir || e.junction)); }
    return !!this.get(p);
  }
  isFile(p) { const e = this.get(p); return !!(e && !e.dir && !e.junction); }
  children(dir) {
    const r = this.key(this.real(dir));
    return [...this.n.values()].filter((e) => { const k = this.key(e.name); return k.startsWith(r + '\\') && !k.slice(r.length + 1).includes('\\'); });
  }
  find(pattern) {
    const i = pattern.lastIndexOf('\\');
    const dir = pattern.slice(0, i);
    const glob = pattern.slice(i + 1);
    const de = this.get(dir);
    if (!de) return [];
    const re = new RegExp('^' + glob.replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$', 'i');
    const names = ['.', '..', ...this.children(dir).map((e) => e.name.slice(e.name.lastIndexOf('\\') + 1))];
    return names.filter((n) => re.test(n));
  }
  del(p) {
    const e = this.get(p, false);
    if (!e || e.dir || e.junction || e.locked) return false;
    this.n.delete(this.key(e.name));
    return true;
  }
  rmdir(p) {
    const e = this.get(p, false);
    if (!e) return false;
    if (e.junction) { this.n.delete(this.key(e.name)); return true; } // removes the link, not the target
    if (e.dir && this.children(e.name).length === 0) { this.n.delete(this.key(e.name)); return true; }
    return false;
  }
  lines(p) { return (this.get(p).lines || []).slice(); }
  clone() { const c = new VirtualFs(); c.n = new Map([...this.n].map(([k, v]) => [k, { ...v }])); return c; }
  list() { return [...this.n.values()].map((e) => e.name + (e.junction ? ' -> ' + e.junction : e.dir ? '\\' : '')).sort(); }
}

module.exports = { load, run, runUninstallMacro, VirtualFs, tokenize };
