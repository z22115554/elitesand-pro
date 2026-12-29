'use strict';

const $ = s => document.querySelector(s);
const map = JSON.parse($('#snapshot').textContent);
const main = $('#main');
const search = $('#search');
const groups = new Map(map.groups.map(g => [g.id, g]));
const changed = new Map(map.diff.map(d => [d.file, d]));
const channelCount = map.groups.filter(g => g.paired).length;
const iconPaths = {
  diff: 'M5 3v18M19 3v4a6 6 0 0 1-6 6H5M15 5l4-3 4 3M2 18l3 3 3-3',
  browse: 'M3 4h6v6H3zM15 14h6v6h-6zM9 7h4a5 5 0 0 1 5 5v2M7 14v5m-3-2h6',
  scope: 'M8 3H3v5m0 8v5h5m8 0h5v-5M21 8V3h-5M6 12h12',
  branch: 'M6 3v18M18 3v4a6 6 0 0 1-6 6H6M3 5l3-3 3 3M15 5l3-3 3 3',
};
function icon(name) {
  return `<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${iconPaths[name]}"/></svg>`;
}
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const url = (...parts) => '#' + parts.map(p => encodeURIComponent(p)).join('/');
const number = n => String(n).padStart(2, '0');
const subtitle = s => `<div class="subhead">${esc(s)}</div>`;
const section = (label, body) => `<div class="block"><span class="mini">${esc(label)}</span>${body}</div>`;
const tag = (text, href, css = '') => `<a class="pill ${css}" href="${href}">${esc(text)}</a>`;
const button = (text, href) => `<a class="button" href="${href}">${esc(text)}</a>`;
const pills = parts => `<div class="pills">${parts.join('')}</div>`;
const note = text => `<div class="empty">${esc(text)}</div>`;
const source = (file, line) => line ? file + ':' + line : file;
const badge = file => changed.has(file) ? '<i class="dot" title="檔案異動"></i>' : '';
const fileRow = (file, line, copy = true) => `<div class="row"><a class="file" href="${url('browse','file',file)}">${badge(file)}${esc(source(file, line))}</a>${copy ? `<button class="copy" data-copy="${esc(source(file, line))}" aria-label="複製 ${esc(source(file,line))}">複製</button>` : ''}</div>`;
const fileList = files => `<div class="files">${files.map(f => fileRow(f)).join('')}</div>`;
const flowLink = f => tag(f.short, url('flow', f.id));
const directions = { command: '送往伺服器', broadcast: '送往畫面', local: '面板內部', invoke: '請求', ipc: '通知主程式', renderer: '通知畫面' };
const groupLink = g => {
  const duplicate = map.groups.some(other => other.key === g.key && other.type !== g.type);
  const label = duplicate ? (directions[g.type] || map.kinds[g.type]) + ' · ' + g.key : g.key;
  return tag(label, url('browse', 'event', g.id), g.changed ? 'gold' : '');
};
const flowBy = id => map.flows.find(f => f.id === id) || map.flows[0];
const unique = items => [...new Set(items)];

function nav(page, flow) {
  function entry(href, label, prefix, count, active) {
    return `<a class="navitem${active ? ' active' : ''}" ${active ? 'aria-current="page"' : ''} href="${href}">${prefix}${esc(label)}<span class="counter">${count}</span></a>`;
  }
  $('#version').innerHTML = `${icon('branch')} ${esc(map.branch)} <span>·</span> ${esc(map.head.slice(0,9))}`;
  $('#nav').innerHTML = '<div class="navlabel">工作區</div>' +
    entry('#diff', '這次改動', icon('diff'), map.warnings.length ? '<span class="gold">' + map.warnings.length + ' 待核對</span>' : map.diff.length, page === 'diff') +
    entry('#browse', '連線與檔案', icon('browse'), map.groups.length, page === 'browse') +
    entry('#scope', '掃描範圍', icon('scope'), '', page === 'scope') +
    '<div class="navrule"></div><div class="navlabel">功能路徑</div>' +
    map.flows.map((f,i) => entry(url('flow', f.id), f.short, `<span class="num">${number(i+1)}</span>`,
      f.direct.length ? '<i class="dot" title="直接相關的變更"></i>' : '', page === 'flow' && flow === f)).join('');
  $('#about').innerHTML = `本機靜態快照<br>${map.programs} 個 JS / HTML 檔<br>${channelCount} 組事件與 API<a href="#scope">查看限制與更新方式 ↗</a>`;
}

function flowView(f, index) {
  const n = f.nodes[index] || f.nodes.find(a => a.column === 1);
  const i = f.nodes.indexOf(n);
  const columns = ['操作與來源', '共用處理', '相關畫面與輸出'].map((title, col) => {
    const nodes = f.nodes.map((item, j) => item.column === col ? `<button class="node ${j === i ? 'on' : ''}" data-node="${j}" data-col="${col}" aria-pressed="${j === i}"><strong>${item.direct.length ? '<i class="dot"></i>' : ''}${esc(item.name)}</strong><small>${esc(item.caption)}</small></button>` : '').join('');
    return `<div class="col"><span class="mini">${title}</span><div>${nodes}</div></div>`;
  }).join('');
  const evidence = n.evidence.map(id => groups.get(id));
  const channels = evidence.filter(g => g.paired);
  const clues = evidence.filter(g => !g.paired);
  const filePaths = n.files.map(file => {
    const first = evidence.flatMap(g => g.refs).find(r => r.file === file);
    return n.missing.includes(file) ? '' : fileRow(file, first?.line);
  }).join('');
  main.innerHTML = `
    <div class="spread"><div>${subtitle('路徑 ' + number(map.flows.indexOf(f)+1) + '  /  ' + f.tag)}<h1>${esc(f.name)}</h1></div>
    ${button(f.direct.length ? f.direct.length + ' 個相關檔案有改動 →' : '查看這次改動 →', '#diff')}</div>
    <p class="desc">${esc(f.note)}</p>
    <div class="diagram"><div class="graph"><svg class="wires" aria-hidden="true"></svg>${columns}</div>
    <div class="legend"><span>人工整理的路徑 · 點選節點查看原始碼與連線</span><div class="marks"><span><i class="dot outline"></i>目前選取</span><span><i class="dot"></i>直接相關的變更</span></div></div></div>
    <div class="bottom"><div>
      <div class="spread"><h2>${esc(n.name)}</h2><small>${n.files.length} 個檔案</small></div>
      ${channels.length ? section('程式連線', pills(channels.map(groupLink))) : ''}
      ${clues.length ? section('欄位與識別線索', pills(clues.map(groupLink))) : ''}
      ${!evidence.length ? '<p class="desc">此節點由人工定位。可點選檔案查看直接引用。</p>' : ''}
      ${section('原始碼位置', filePaths)}
      ${n.unlinked.map(key => `<p class="gold">找不到導覽線索 ${esc(key)}</p>`).join('')}
      ${n.missing.map(file => `<p class="gold">找不到路徑 ${esc(file)}</p>`).join('')}
    </div><div><h2>改動時一起核對</h2>
      ${f.review.map((s,j) => `<div class="check"><span class="num">${number(j+1)}</span><span>${esc(s)}</span></div>`).join('')}
      <details><summary>相關測試檔 · ${f.tests.length} 份，依檔名列出</summary>${fileList(f.tests)}</details>
    </div></div>`;
  main.querySelectorAll('[data-node]').forEach(el => el.addEventListener('click', () => {
    location.hash = url('flow', f.id, el.dataset.node);
  }));
  draw();
}

function draw() {
  const svg = $('.wires');
  if (!svg || !svg.clientWidth) return;
  const box = svg.getBoundingClientRect();
  const hub = $('.node[data-col="1"]');
  function edge(node, right) {
    const r = node.getBoundingClientRect();
    return [Math.round((right ? r.right : r.left) - box.left), Math.round(r.top + r.height/2 - box.top)];
  }
  svg.innerHTML = [...main.querySelectorAll('.node:not([data-col="1"])')].map(node => {
    const left = node.dataset.col === '0';
    const [x,y] = edge(left ? node : hub, true);
    const [u,v] = edge(left ? hub : node, false);
    const mid = (u+x)/2;
    const color = node.classList.contains('on') || hub.classList.contains('on') ? '#c89f47' : '#68675e';
    return `<path d="M${x} ${y} C${mid} ${y},${mid} ${v},${u-2} ${v}" fill="none" stroke="${color}" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="3" fill="${color}"/><path d="M${u-7} ${v-4}l6 4-6 4z" fill="${color}"/>`;
  }).join('');
}

const roles = { send:'送出端', receive:'接收端', use:'引用', property:'物件或解構欄位', write:'直接賦值', call:'呼叫', definition:'定義' };
function groupDetail(g) {
  const related = map.flows.filter(f => f.nodes.some(n => n.evidence.includes(g.id)));
  let text = subtitle(map.kinds[g.type]) + `<h2 class="mono">${esc(g.key)}</h2>`;
  if (g.paired) text += '<p>依名稱及方向配對。是否收到、資料內容和執行順序需另外驗證。</p>';
  else text += '<p>這些位置使用相同名稱，可能代表不同物件或角色。請查核實際資料來源。</p>';
  if (g.refs.some(r => r.template)) text += '<p>部分網址依參數位置比對，實際帶入的值需另查。</p>';
  if (related.length) text += section('功能路徑', pills(related.map(flowLink)));
  for (const role of g.paired ? ['send','receive'] : unique(g.refs.map(r => r.role))) {
    const refs = g.refs.filter(r => r.role === role);
    const files = unique(refs.map(r => r.file));
    text += section(roles[role] + ' · ' + files.length + ' 個檔案', files.length ? files.map(file => {
      const lines = refs.filter(r => r.file === file).map(r => r.line);
      return fileRow(file, lines[0]) + (lines.length > 1 ? `<details><summary>其餘 ${lines.length-1} 處</summary>${lines.slice(1).map(line => fileRow(file, line)).join('')}</details>` : '');
    }).join('') : '<p>未辨識到直接連線，可能經由動態名稱或其他轉接。</p>');
  }
  if (g.type === 'broadcast') text += section('共用轉接', groups.has('bridge/socket.onAny') ? groupLink(groups.get('bridge/socket.onAny')) : '<span class="gold">未辨識到 socket.onAny</span>');
  return text;
}

function fileDetail(file) {
  const related = map.flows.filter(f => f.nodes.some(n => n.files.includes(file)) || f.tests.includes(file));
  const matches = map.groups.filter(g => g.refs.some(r => r.file === file));
  const inputs = map.links.filter(l => l.target === file);
  const outputs = map.links.filter(l => l.source === file);
  const skipped = map.errors.find(e => e.file === file);
  const diff = changed.get(file);
  let text = subtitle(diff ? diff.status + ' · 原始碼' : '原始碼') + `<h2 class="mono">${esc(file)}</h2>`;
  text += `<button class="copy" data-copy="${esc(file)}">複製路徑</button>`;
  if (skipped) text += `<p class="gold">${esc(skipped.reason)}</p>`;
  if (related.length) text += section('功能路徑', pills(related.map(flowLink)));
  for (const [type,label] of Object.entries(map.kinds)) {
    const items = matches.filter(g => g.type === type);
    if (items.length) text += section(label, pills(items.map(groupLink)));
  }
  if (inputs.length) text += section('哪些檔案引用它', inputs.map(l => fileRow(l.source, l.line)).join(''));
  if (outputs.length) text += section('它引用哪些檔案', outputs.map(l => fileRow(l.target, null, false)).join(''));
  const dynamic = map.dynamic.filter(r => r.file === file);
  if (dynamic.length) text += section('動態呼叫 · 需另查', dynamic.map(r => `<div>${esc(map.kinds[r.type] || r.type)} · 第 ${r.line} 行</div>`).join(''));
  if (!matches.length && !inputs.length && !outputs.length) text += '<p>索引中沒有直接連線。測試、樣式、Python 與原生檔案只列路徑。</p>';
  return text;
}

function browse(kind, key, term) {
  const q = term.trim().toLowerCase();
  const match = s => s.toLowerCase().includes(q);
  const rows = [
    ...map.flows.filter(f => q && match([f.name,f.short,f.tag,...f.nodes.map(n=>n.name)].join(' '))).map(f => ['flow',f.id,f.name,'功能路徑']),
    ...map.groups.filter(g => match(g.key + ' ' + map.kinds[g.type])).map(g => ['event',g.id,g.key,map.kinds[g.type]]),
    ...map.paths.filter(match).map(p => ['file',p,p,'檔案']),
  ];
  const selected = rows.find(r => r[0] === kind && r[1] === key) || rows[0];
  main.innerHTML = `${subtitle('CODE  /  INDEX')}<div class="spread"><h1>連線與檔案</h1><span class="dim">${rows.length} 筆</span></div>
    <p class="desc">搜尋事件、欄位或檔案路徑。點選連線即可追到兩端的程式位置。</p>`;
  if (!selected) {
    main.innerHTML += note('找不到相符項目，請縮短關鍵字或換用檔名。');
    return;
  }
  const [type,id] = selected;
  const f = type === 'flow' && flowBy(id);
  const detail = f ? subtitle(f.tag) + '<h2>' + esc(f.name) + '</h2><p>' + esc(f.note) + '</p><br>' + button('開啟功能路徑 →',url('flow',id))
    : type === 'file' ? fileDetail(id) : groupDetail(groups.get(id));
  main.innerHTML += `<div class="split"><div class="results"></div><div class="detail">${detail}</div></div>`;
  const list = $('.results');
  const visible = selected[0] === 'flow' ? rows : [selected, ...rows.filter(r => r !== selected)];
  let shown = 0;
  function more() {
    list.querySelector('button')?.remove();
    const batch = visible.slice(shown,shown+120);
    list.insertAdjacentHTML('beforeend',batch.map(r => {
      const [kind, key, label, hint] = r;
      const link = kind === 'flow' ? url('flow', key) : url('browse',kind,key,term);
      return `<a class="item ${r === selected ? 'active' : ''}" href="${link}"><b>${esc(label)}</b><small>${esc(hint)}</small></a>`;
    }).join(''));
    shown += batch.length;
    if (shown < visible.length) {
      list.insertAdjacentHTML('beforeend', '<button class="button">顯示更多</button>');
      list.querySelector('button').addEventListener('click', more);
    }
  }
  more();
}

function diffView() {
  const { base, diff, warnings } = map;
  const concerns = map.flows.filter(f => f.touched.length || f.related.length)
    .sort((a,b) => (b.related.length-a.related.length) || (b.touched.length-a.touched.length));
  const direct = concerns.filter(f => f.direct.length);
  const shared = concerns.filter(f => !f.direct.length);
  const related = shared.map(f => `<div class="rule">${flowLink(f)}${pills(f.related.map(id => groupLink(groups.get(id))))}${fileList(f.touched)}</div>`).join('');
  const peers = map.peers.map(d => `<details><summary>${esc(groups.get(d.id).key)} · 另有 ${d.files.length} 個檔案</summary>${fileList(d.files)}</details>`).join('');
  const warningsHtml = warnings.map(w => {
    const g = groups.get(w.id);
    const link = g ? groupLink(g) : '<code>' + esc(w.id) + '</code>';
    return `<div class="mark">${esc(w.reason)}　${link}${w.refs.map(r => `<div class="mono">${esc(source(r.file,r.line))}</div>`).join('')}</div>`;
  }).join('');
  main.innerHTML = `${subtitle('GIT  /  ' + base.slice(0,9) + ' → 工作區')}<h1>這次改動</h1>
    <p class="desc">包含已提交、暫存、未暫存和新增檔案。消失位置的行號採用基準版本，請核對移除或搬移是否符合原意。</p>
    <div class="bottom"><div><h2>接線提醒 · ${warnings.length}</h2>
      ${warningsHtml || '<p class="desc">沒有辨識到新缺口。名稱相同仍可能有資料或時序差異。</p>'}
      ${map.errors.filter(e => changed.has(e.file)).map(e => `<p class="gold">${esc(e.file)} · ${esc(e.reason)}</p>`).join('')}
      <div class="rule"><h2>變更檔案 · ${diff.length}</h2></div>
      ${diff.map(d => `<div class="row"><small>${esc(d.status)}</small>${d.status === '刪除' ? `<code>${esc(d.file)}</code>` : fileRow(d.file, null, false)}</div>${pills(d.ids.map(id => groups.has(id) ? groupLink(groups.get(id)) : `<code>${esc(id)}</code>`))}`).join('') || note('掃描範圍內沒有檔案變更。')}
    </div><div><h2>一起核對的功能</h2>
      ${direct.map(f => `<div class="rule"><div class="spread">${flowLink(f)}<small>${f.direct.length} 個相關檔案有改動</small></div><p class="desc">${esc(f.review[0])}</p>${f.related.length ? pills(f.related.map(id => groupLink(groups.get(id)))) : ''}</div>`).join('') || note('尚未對應到導覽路徑。')}
      ${peers ? section('同一名稱也出現在這些未改動的檔案', peers) : ''}
      ${related ? `<details><summary>僅共用檔案或同名線索 · ${shared.length} 條路徑</summary>${related}</details>` : ''}
      <div class="rule">${button('查看掃描限制 →', '#scope')}</div>
    </div></div>`;
}

function scopeView() {
  main.innerHTML = `${subtitle('SCOPE  /  LOCAL')}<h1>掃描範圍</h1>
    <p class="desc">這份本機快照不會自行更新。在專案執行 <code>npm test</code> 時會自動重建，也可單獨執行 <code>npm run map</code>。</p>
    ${section('版本比較', `<p>基準 <code>${esc(map.base)}</code><br>工作區 <code>${esc(map.head)}</code></p>
    <p>優先比較與 main 的共同祖先。若工作區與基準相同，則比較上一筆提交。可用 <code>npm run map -- --base HEAD~2</code> 指定版本。</p>`)}
    ${section('程式能直接指出的位置', `<p>解析 ${map.programs} 個 JS / HTML 檔案。依字面名稱、方向與常用封裝整理 Socket、Electron IPC、部分 /api 路由和本機檔案引用。語法解析不會啟動程式。</p>`)}
    ${section('需要人工確認', '<p>功能路徑依程式結構整理。欄位同名、相同角色字串或共用檔案只能提示關聯。資料內容、時序、連線權限、畫面與硬體結果需另驗。</p><p>測試、CSS、Python、原生程式和指定打包腳本只列檔名。外部套件、行內腳本、雲端專案與其他工具不在掃描範圍。動態分派、別名和未支援的封裝可能漏列。</p>')}
    <details open><summary>未解析或路徑失效 · ${map.errors.length}</summary>${map.errors.map(e => `<div>${esc(e.reason)}　<code>${esc(e.file)}</code></div>`).join('')}</details>
    <details><summary>動態名稱與路徑 · ${map.dynamic.length} 處</summary>${map.dynamic.map(d => `<div class="row"><small>${esc(map.kinds[d.type] || d.type)}</small>${fileRow(d.file,d.line,false)}</div>`).join('')}</details>`;
}

function route() {
  const parts = location.hash.slice(1).split('/').map(x => { try { return decodeURIComponent(x); } catch { return ''; } });
  const [page, kind, key, term = ''] = parts;
  const current = !page && map.warnings.length ? 'diff' : ['browse','diff','scope'].includes(page) ? page : 'flow';
  const flow = flowBy(kind);
  nav(current, flow);
  const active = document.querySelector('.navitem.active');
  if (active && window.innerWidth <= 920) {
    const nav = $('#nav');
    nav.scrollLeft = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }
  search.value = current === 'browse' ? term : '';
  if (current === 'browse') browse(kind,key,term);
  else if (current === 'diff') diffView();
  else if (current === 'scope') scopeView();
  else flowView(flow, Number(key));
}
search.addEventListener('input', () => {
  history.replaceState(null, '', url('browse','','',search.value));
  route();
});
window.addEventListener('keydown', event => {
  if (event.key === '/' && event.target !== search && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    search.focus();
    search.select();
  }
});
let timer;
main.addEventListener('click', async event => {
  const target = event.target.closest('[data-copy]');
  if (!target) return;
  try {
    await navigator.clipboard.writeText(target.dataset.copy);
    $('#toast').textContent = '已複製位置';
  } catch { $('#toast').textContent = '無法存取剪貼簿，請選取路徑複製'; }
  clearTimeout(timer);
  timer = setTimeout(() => { $('#toast').textContent = ''; }, 1800);
});
window.addEventListener('hashchange', route);
window.addEventListener('resize', draw);
document.fonts.ready.then(draw);
route();
