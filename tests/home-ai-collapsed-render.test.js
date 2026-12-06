const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'home-ai-separation-panel.js'), 'utf8');
const flush = () => new Promise(setImmediate);

async function fixture({ count = 2, tagName = 'DETAILS', open = false, hidden = false } = {}) {
  let divs = 0, probes = 0, sequence = 0, onProgress;
  const timers = new Map(), windows = new Map(), nodes = new Map();
  function elem(tag) {
    if (tag === 'div') divs++;
    const listeners = new Map();
    return {
      className: '', dataset: {}, children: [], attributes: {}, hidden: false,
      addEventListener(name, fn) { listeners.set(name, fn); },
      trigger(name) { listeners.get(name)?.(); },
      setAttribute(name, value) { this.attributes[name] = value; },
      appendChild(child) {
        if (child.fragment) this.children.push(...child.children); else this.children.push(child);
      },
      append(...things) { this.children.push(...things); },
      set innerHTML(value) { this.children = []; },
    };
  }
  const panel = Object.assign(elem('details'), {
    tagName, hidden, open,
    querySelector(id) { if (!nodes.has(id)) nodes.set(id, elem('panel-child')); return nodes.get(id); },
  });
  const playlist = Array.from({ length: count }, (_item, i) => ({ id: String(i), title: 'Fixture ' + i }));
  const AppShared = { state: { playlist } };
  const window = {
    AppShared, I18n: { t: (key, args) => key + (args ? ':' + JSON.stringify(args) : '') },
    AiSeparation: {
      subscribe(fn) { onProgress = fn; },
      async getBundleStatus() { probes++; return { available: true }; },
      label() { return 'fixture processing'; },
    },
    addEventListener(name, fn) { windows.set(name, fn); },
  };
  const document = {
    querySelector() { return panel; },
    getElementById() { return null; },
    createDocumentFragment() { return Object.assign(elem('fragment'), { fragment: true }); },
    createElement: elem,
  };
  vm.runInNewContext(src, { window, document, AppShared,
    setTimeout(fn) { timers.set(++sequence, fn); return sequence; },
    clearTimeout(id) { timers.delete(id); },
  });
  await flush();
  const advance = () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } };
  const list = nodes.get('#home-ai-track-list');
  return {
    list, playlist, api: window.HomeAiSeparation,
    probes: () => probes, divs: () => divs, advance,
    open(next) { panel.open = next; panel.trigger('toggle'); },
    progress(data) { onProgress(data); advance(); },
    languageChange() { windows.get('i18n:change')?.(); advance(); },
  };
}

test('500 rows do not repaint during a dozen progress updates in a closed disclosure', async () => {
  const f = await fixture({ count: 500 });
  const before = f.divs();
  for (let i = 1; i <= 12; i++) f.progress({ trackId: '0', stage: 'processing', percent: i });
  assert.equal(f.divs() - before, 0);
  assert.equal(before, 0);
  assert.equal(f.list.children.length, 0);
  assert.equal(f.api.statusOf(f.playlist[0]).live.percent, 12);
  assert.equal(f.probes(), 1);
});

test('reopening paints the current progress and track data without another engine probe', async () => {
  const f = await fixture({ open: true });
  assert.equal(f.list.children.length, 2);
  f.open(false);
  f.playlist[0].title = 'Changed fixture';
  f.progress({ trackId: '0', stage: 'processing', percent: 63 });
  f.languageChange();
  assert.equal(f.list.children[0].children[0].textContent, 'Fixture 0');
  f.open(true);
  f.advance();
  assert.equal(f.list.children[0].children[0].textContent, 'Changed fixture');
  assert.match(f.list.children[0].children[1].textContent, /63%/);
  assert.equal(f.probes(), 1);
});

test('an ordinary visible panel still renders and receives new progress', async () => {
  const f = await fixture({ tagName: 'SECTION' });
  assert.equal(f.list.children.length, 2);
  f.progress({ trackId: '1', stage: 'processing', percent: 30 });
  assert.match(f.list.children[1].children[1].textContent, /30%/);
});
