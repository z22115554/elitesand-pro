'use strict';

const fs = require('node:fs');
const path = require('node:path');

function parse(args) {
  const options = { name: 'index' };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--review') options.review = true;
    else if (arg === '--base' && args[i + 1] && !args[i + 1].startsWith('-')) options.base = args[++i];
    else if (arg === '--name' && /^[a-z][a-z0-9-]{0,48}$/.test(args[i + 1] || '')) options.name = args[++i];
    else throw Error('用法 npm run map -- [--base <Git 版本>] [--name <輸出名稱>]');
  }
  return options;
}

function render(data) {
  const file = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return file('template.html')
    .replace('/* MAP_STYLE */', () => file('map.css'))
    .replace('/* MAP_SCRIPT */', () => file('view.js'))
    .replace('/* MAP_DATA */', () => json);
}

function report(map, destination) {
  const title = '[功能地圖] ';
  const print = s => console.log(title + s);
  print(map.branch + ' · ' + map.base.slice(0, 9) + ' → 工作區 · ' + map.programs + ' 個 JS / HTML 檔 · ' + map.diff.length + ' 個範圍內變更');
  const diff = new Set(map.diff.map(d => d.file));
  const indirect = [];
  for (const flow of map.flows) {
    if (flow.direct.length) {
      const nodes = flow.nodes.filter(n => !n.direct.length).map(n => n.name);
      print(flow.name + (nodes.length ? ' · 一起核對 ' + nodes.join('、') : ' · ' + flow.review[0]));
    } else if (flow.touched.length || flow.related.length) indirect.push(flow.short);
  }
  if (indirect.length) print('僅共用檔案或同名線索 · ' + indirect.join('、'));
  for (const { id, files } of map.peers.slice(0, 5)) {
    print(id + ' · 另見 ' + files.slice(0, 3).join('、') + (files.length > 3 ? ' 等 ' + files.length + ' 個檔案' : ''));
  }
  for (const w of map.warnings) {
    const ref = w.refs[0];
    print('請核對 ' + w.reason + ' · ' + w.id + ' · ' + ref.file + ':' + ref.line);
  }
  for (const item of map.errors.filter(e => diff.has(e.file) || !e.line)) print(item.file + ' · ' + item.reason);
  if (map.dynamic.length || map.errors.length) {
    print(map.dynamic.length + ' 處動態呼叫、' + map.errors.length + ' 個檔案需另查。靜態關聯不保證執行結果。');
  }
  print(destination);
}

function main(args) {
  const options = parse(args);
  const root = path.resolve(__dirname, '../..');
  const { snapshot } = require('./repository');
  const { build } = require('./graph');
  const data = build(snapshot(root, options.base), require('./flows'));
  const html = render(data);
  const output = path.join(root, '.local', 'impact-map');
  fs.mkdirSync(output, { recursive: true });
  const prefix = path.join(output, options.name);
  fs.writeFileSync(prefix + '.json', JSON.stringify(data, null, 2) + '\n');
  fs.writeFileSync(prefix + '.html', html);
  report(data, path.relative(root, prefix + '.html'));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  try { main(args); } catch (error) {
    // A missing Git checkout or optional dev tooling must never change the
    // result of the existing suite. Explicit scans still fail loudly.
    console.error('[功能地圖] 本次未更新，請勿沿用舊結果。' + error.message);
    if (!args.includes('--review')) process.exitCode = 1;
  }
}
module.exports = { parse, render, main };
