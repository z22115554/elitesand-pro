'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/js/media-library.js'), 'utf8');

function fixture() {
  const rows = ['front', 'back'].map(id => {
    const box = { checked: false };
    const selected = new Set();
    return { dataset: { id }, box, selected,
      querySelector: selector => { assert.equal(selector, '.lib-select'); return box; },
      classList: { toggle(name, on) { if (on) selected.add(name); else selected.delete(name); } } };
  });
  const listeners = new Map();
  let fullPaints = 0, batchPaints = 0;
  const scope = {
    selectedIds: new Set(['filtered-out']),
    viewCache: [...rows.map(row => ({ id: row.dataset.id })), { id: 'outside-window' }],
    listEl: { querySelectorAll(selector) { assert.equal(selector, '.lib-row[data-id]'); return rows; } },
    document: { getElementById: id => ({ addEventListener: (_type, fn) => listeners.set(id, fn) }) },
    renderVirtualWindow(force) { assert.equal(force, true); fullPaints++; },
    renderBatchBar() { batchPaints++; },
  };
  const begin = source.indexOf("  document.getElementById('lib-select-all')?.addEventListener");
  const helper = source.indexOf('  function syncVisibleSelection()');
  const end = source.indexOf('  // 排進播放清單：', begin);
  assert.ok(begin >= 0 && end > begin);
  vm.runInNewContext(source.slice(helper >= 0 && helper < begin ? helper : begin, end), scope);
  return { rows, scope, listeners, fullPaints: () => fullPaints, batchPaints: () => batchPaints };
}

test('selecting/unselecting the filtered view keeps rendered rows and off-filter selections', () => {
  const f = fixture();
  const change = f.listeners.get('lib-select-all');
  change({ target: { checked: true } });
  assert.deepEqual([...f.scope.selectedIds], ['filtered-out', 'front', 'back', 'outside-window']);
  for (const r of f.rows) { assert.equal(r.box.checked, true); assert.ok(r.selected.has('is-selected')); }
  assert.equal(f.fullPaints(), 0);
  change({ target: { checked: false } });
  for (const r of f.rows) { assert.equal(r.box.checked, false); assert.ok(!r.selected.has('is-selected')); }
  assert.deepEqual([...f.scope.selectedIds], ['filtered-out']);
  assert.equal(f.fullPaints(), 0);
  assert.equal(f.batchPaints(), 2);
});

test('the Clear Selection button unchecks in place; actual batch reset can still render new row badges', () => {
  const f = fixture();
  f.listeners.get('lib-select-all')({ target: { checked: true } });
  f.listeners.get('lib-batch-clear')();
  assert.equal(f.scope.selectedIds.size, 0);
  for (const r of f.rows) { assert.equal(r.box.checked, false); assert.ok(!r.selected.has('is-selected')); }
  assert.equal(f.fullPaints(), 0);
  f.scope.clearSelection();
  assert.equal(f.fullPaints(), 1);
  assert.equal(f.batchPaints(), 3);
});

test('a changed full library snapshot retains only the same mounted keyboard checkbox', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.match(html, /class="view[^"\n]*" data-view="library"[\s\S]*id="library-list"/);
  let focusCalls = [], externalAfterPaint = false, nextUnavailable = '';
  const document = {activeElement:null, documentElement:{clientHeight:720}};
  class Node {
    constructor(tag, cls='') { this.tag = tag; this.className = cls; this.dataset = {}; this.style = {setProperty(){}}; this.children = []; this.parentElement = null; this.disabled = false;
      this.classList = {contains:c=>this.className.split(' ').includes(c),add:c=>{this.className+=' '+c;},toggle() {}}; }
    get isConnected() { return this === document.body || !!this.parentElement?.isConnected; }
    get childNodes() { return this.children; }
    matches(s) { if (s === '.lib-row[data-id]') return this.classList.contains('lib-row') && this.dataset.id !== undefined; return s.startsWith('.') ? this.classList.contains(s.slice(1)) : s === this.tag; }
    contains(node) { for (let n=node;n;n=n.parentElement) if(n===this)return true; return false; }
    closest(s) { for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null; }
    querySelectorAll(s) { return this.children.flatMap(n=>[...(n.matches(s)?[n]:[]),...n.querySelectorAll(s)]); }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    appendChild(n) { n.parentElement=this;this.children.push(n);return n; }
    replaceChildren(...nodes) {
      if (this.contains(document.activeElement) && document.activeElement !== this) document.activeElement=document.body;
      this.children.forEach(n=>{n.parentElement=null;});this.children=[];nodes.forEach(n=>this.appendChild(n));
      if(this===list && externalAfterPaint) document.activeElement=search;
    }
    set innerHTML(value) {
      // The actual row template supplies the checkbox class, type and checked attribute.
      this.replaceChildren();const m=value.match(/<input class="lib-select" type="checkbox"([^>]*)>/);
      if(m){const box=new Node('input','lib-select');box.checked=/\bchecked\b/.test(m[1]); if(this.dataset.id==='B'){box.disabled=nextUnavailable==='disabled';box.hidden=nextUnavailable==='hidden';}this.appendChild(box);}
    }
    setAttribute() {}
    getClientRects(){return this.isConnected&&!this.hidden?[{}]:[];}
    focus(options){focusCalls.push(options);document.activeElement=this;}
    getBoundingClientRect(){return {top:-120};}
  }
  const body=document.body=new Node('body');document.activeElement=body;
  const view=body.appendChild(new Node('div','view is-active'));
  const list=view.appendChild(new Node('div','library-list'));
  const search=view.appendChild(new Node('input'));const bar=view.appendChild(new Node('div'));
  const count=new Node('span');
  document.getElementById=id=>id==='lib-batch'?bar:id==='lib-batch-count'?count:null;
  document.createElement=tag=>new Node(tag);
  const mk=(id,playCount=0,hasLyrics=false)=>({id,title:id,artist:'Demo',playCount,hasLyrics,lyricsType:hasLyrics?'krc':null});
  const others=Array.from({length:24},(_,i)=>mk('demo-'+i,0));
  const base=[mk('A',30),mk('B',20),mk('D',10),mk('Hidden',100,true),...others];
  const selectedIds=new Set(['B','D','Hidden']),scroller={scrollTop:120};
  const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j);};
  const scope=vm.createContext({currentLayoutMetrics:()=>({cols:1,step:1,gap:0}),searchViewRaf:0,cancelAnimationFrame(){},document,window:{innerHeight:720},listEl:list,emptyEl:null,cache:[],viewCache:[],selectedIds,searchQuery:'',foldedSearchText:new WeakMap(),sortBy:'plays',filterMode:'no-lyrics',sortSelect:null,getActivePlaylist:()=>null,
    backingBatchSubmitting:false,practiceBatchPreparing:false,practiceBatch:null,wordBatch:null,virtualStart:0,virtualEnd:0,viewMode:'list',gridCols:1,VIRTUAL_OVERSCAN_ROWS:20,VIRTUAL_MAX_ROWS:100,
    layoutMetrics:()=>({cols:1,step:76,gap:8}),scrollParent:()=>scroller,restorePendingIds:new Map(),safeHttpUrl:()=>null,canReorderCollection:()=>false,
    escapeHtml:v=>String(v??''),tx:(key,vars)=>vars?.count===undefined?key:String(vars.count),tr:String,fmtDuration:String,fmtDate:String,coverProgressHtml:()=>'',missingAudioHtml:()=>'',separationButtonHtml:()=>'',editButtonHtml:()=>'',playlistButtonHtml:()=>'',removeButtonHtml:()=>''});
  vm.runInContext(cut('  function render(list) {','  function virtualSpacer(')+cut('  function virtualSpacer(', '  // 格狀卡片')+cut('  function renderLibraryRow(', '  // 歌曲庫實際捲動的是')+cut('  function hasBacking(it)', '  // ─── AI 人聲分離 ───'),scope);
  const renderedBox=id=>list.querySelectorAll('.lib-row[data-id]').find(r=>r.dataset.id===id)?.querySelector('.lib-select');
  scope.render(base);let old=renderedBox('B');assert.equal(old.checked,true);old.focus();focusCalls=[];
  for(let i=0;i<4;i++){
    scope.render([mk('C',40),mk('A',30+i),...base.slice(1)]);
    const next=renderedBox('B');assert.notEqual(next,old);assert.equal(old.isConnected,false);assert.equal(next.checked,true);
    assert.equal(document.activeElement,next);assert.equal(focusCalls.at(-1).preventScroll,true);assert.equal(scroller.scrollTop,120);assert.equal(count.textContent,'3');old=next;
  }
  scope.render(base.filter(t=>t.id!=='B'));assert.equal(document.activeElement,body);assert.deepEqual([...selectedIds],['D','Hidden']);
  scope.render(base);assert.equal(document.activeElement,body);assert.equal(renderedBox('B').checked,false);
  search.focus();scope.render(base);assert.equal(document.activeElement,search);
  for(const unavailable of ['disabled','hidden']){renderedBox('B').focus();nextUnavailable=unavailable;scope.render(base);assert.equal(document.activeElement,body);nextUnavailable='';scope.render(base);}
  renderedBox('B').focus();externalAfterPaint=true;scope.render(base);assert.equal(document.activeElement,search);externalAfterPaint=false;
  renderedBox('B').focus();view.className='view';scope.render(base);assert.equal(document.activeElement,body);
});
