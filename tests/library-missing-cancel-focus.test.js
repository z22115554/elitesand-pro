const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');
const source = readFileSync(join(__dirname, '../public/js/media-library.js'), 'utf8');
const start = source.indexOf('  function renderMissingBatch()');
const end = source.indexOf('  missingBatchEl.addEventListener', start);
assert.ok(start >= 0 && end > start);

function fixture() {
  let locale = 'en';
  let markup = '';
  let writes = 0;
  const panel = {
    children: [],
    get innerHTML() { return markup; },
    set innerHTML(value) {
      markup = value;
      writes++;
      const match = value.match(/^<span>([^<]*)<\/span>[\s\S]*--ma-progress:(\d+%)[\s\S]*data-missing-batch="cancel">([^<]*)/);
      if (match) {
        let percent = match[2];
        this.children = [
          { tagName: 'SPAN', textContent: match[1] },
          { className: 'lib-missing-batch-progress', style: {
            getPropertyValue: () => percent,
            setProperty: (_, value) => { percent = value; writes++; },
          } },
          { dataset: { missingBatch: 'cancel' }, textContent: match[3] },
        ];
      } else this.children = [];
    },
  };
  const ctx = createContext({
    filterMode: 'missing-audio', missingBatchEl: panel, cache: [],
    window: { MissingAudio: { failureText: (code) => code } }, escapeHtml: String,
    tx: (key, params) => key === 'missingAudio.batch.running'
      ? `${locale} ${params.done}/${params.total}` : `${locale} ${key}`,
  });
  runInContext(source.slice(start, end), ctx);
  return {
    panel,
    get writes() { return writes; },
    render(state, lang = 'en', filter = 'missing-audio') {
      ctx.missingBatchState = state;
      ctx.filterMode = filter;
      locale = lang;
      ctx.renderMissingBatch();
    },
  };
}
const running = (done) => ({ running: true, done, total: 4 });

test('progress and locale updates keep the existing Cancel control and progress element', () => {
  const f = fixture();
  f.render(running(1));
  const [status, progress, cancel] = f.panel.children;
  f.render(running(2), 'zh');
  assert.equal(f.panel.children[2], cancel);
  assert.equal(f.panel.children[1], progress);
  assert.equal(status.textContent, 'zh 2/4');
  assert.equal(progress.style.getPropertyValue('--ma-progress'), '50%');
  assert.equal(cancel.textContent, 'zh missingAudio.cancel');
  const writes = f.writes;
  f.render(running(2), 'zh');
  assert.equal(f.writes, writes);
});

test('hiding suspends updates; finished output and a new Cancel control still replace old nodes', () => {
  const f = fixture();
  f.render(running(1));
  const cancel = f.panel.children[2];
  f.render(running(2), 'en', 'all');
  assert.ok(f.panel.hidden);
  assert.equal(f.panel.children[2], cancel);
  f.render(running(2));
  assert.ok(!f.panel.hidden);
  assert.equal(f.panel.children[2], cancel);
  f.render({ finished: true, ok: 2, failed: [{ title: 'Example', category: 'timeout' }] });
  assert.match(f.panel.innerHTML, /data-missing-batch="start" disabled/);
  assert.match(f.panel.innerHTML, /role="status"/);
  assert.match(f.panel.innerHTML, /Example：timeout/);
  f.render(running(0));
  assert.notEqual(f.panel.children[2], cancel);
});
