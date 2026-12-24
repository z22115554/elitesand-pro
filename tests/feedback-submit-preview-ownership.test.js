'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-feedback.js'), 'utf8');

// The complete panel binds real handlers to mock controls. All requests stay in this fixture.
function fixture(s){
  const nodes = new Map(), drafts = new Map(), calls = [], pending = [], toasts = [];
  let diagnosticReads = 0, nextReadOnly = false;
  const noop=()=>{};
  const element=id=>{
    if(!nodes.has(id)){
      const handlers=new Map();
      const fields={value:'',checked:false,hidden:false,disabled:false,textContent:'',dataset:{},
        tagName:id==='feedback-type'?'SELECT':'INPUT',classList:{toggle:noop,remove:noop},
        addEventListener(type,fn){handlers.set(type,[...(handlers.get(type)||[]),fn]);},
        emit(type){return (handlers.get(type)||[]).map(fn=>fn({target:fields}))[0];},
        contains:()=>false,focus:noop,
      };
      nodes.set(id,fields);
    }
    return nodes.get(id);
  };
  const document={getElementById:element,addEventListener:noop,querySelectorAll:()=>[]};
  const window={addEventListener:noop,AppShared:{showToast:(...x)=>toasts.push(x)},I18n:{t:(key,v)=>v?.id?key+':'+v.id:key,current:()=>'en',apply:noop}};
  const localStorage={getItem:k=>drafts.get(k)||null,setItem:(k,v)=>drafts.set(k,v),removeItem:k=>drafts.delete(k)};
  const def=body=>({ok:!!body.ok,json:async()=>body});
  let id=0;
  const PinAuth={fetchWithPin(url,options){
    const data=JSON.parse(options.body);
    calls.push([url,data]);
    if (url === '/api/feedback/preview') {
      const confirmation = nextReadOnly ? {} : { previewId: 'fake-' + (++id) };
      const canSubmit = !nextReadOnly;
      nextReadOnly = false;
      return Promise.resolve(def({ ok: true, ...confirmation, canSubmit, preview: 'preview:' + data.title, byteLength: 15 }));
    }
    if(url==='/api/feedback/submit') return new Promise(resolve=>pending.push(x=>resolve(def(x))));
    throw Error('unexpected request');
  }};
  element('feedback-type').value = 'obs';
  element('feedback-description').value = 'Synthetic report from the local proof fixture.';
  element('feedback-steps').value = '1. Open the local issue panel. 2. Enter a synthetic example.';
  new Function('window','document','fetch','PinAuth','localStorage','navigator','setTimeout',s)(window,document,
    async()=>({ok:true,json:async()=>({enabled:true})}),PinAuth,localStorage,
    { get mediaDevices() { diagnosticReads += 1; throw Error('must not touch diagnostic media'); } }, noop);
  const title=element('feedback-title'),diagnostics=element('feedback-include-diagnostics'),
    submit=element('feedback-submit-btn'),status=element('feedback-status'),preview=element('feedback-preview-text');
  return { calls, pending, toasts, submit, status, preview, diagnosticReads: () => diagnosticReads,
    readOnlyNextPreview: () => { nextReadOnly = true; },
    optOut(){diagnostics.checked=false;diagnostics.emit('change');},
    edit(value){title.value=value;title.emit('input');},
    title:()=>title.value,
    pickType(value){const type=element('feedback-type');type.value=value;type.emit('change');},
    hintHidden:()=>element('feedback-suggestion-text').hidden,
    draft:()=>JSON.parse(localStorage.getItem('elitesand-feedback-draft-v1')||'null'),
    previewNow:()=>element('feedback-preview-btn').emit('click'),
    submitNow:()=>submit.emit('click'),
  };
}
const submits = f => f.calls.filter(([route]) => route === '/api/feedback/submit').map(([, body]) => body);
const preview = async (f, title) => { f.edit(title); await f.previewNow(); };

test('a successful previous submission leaves a newer confirmed report sendable', async () => {
  const f = fixture(source);
  f.optOut();
  await preview(f, 'Report A fixture');
  const first = f.submitNow();
  await preview(f, 'Report B fixture');
  assert.equal(f.submit.hidden, false);
  assert.equal(f.submit.disabled, true);
  assert.equal(f.preview.textContent, 'preview:Report B fixture');
  assert.deepEqual(submits(f), [{ previewId: 'fake-1' }]);
  f.pending[0]({ ok: true, reportId: 'result-a' });
  await first;
  assert.equal(f.submit.hidden, false);
  assert.equal(f.submit.disabled, false);
  assert.equal(f.status.textContent, '');
  assert.equal(f.preview.textContent, 'preview:Report B fixture');
  assert.equal(f.draft().title, 'Report B fixture');
  assert.equal(f.draft().includeDiagnostics, false);
  assert.equal(f.diagnosticReads(), 0);
  assert.deepEqual(f.toasts, [['feedback.submitted:result-a', 'success']]);
  assert.deepEqual(submits(f), [{ previewId: 'fake-1' }]);
  const second = f.submitNow(); // This explicit click must still be available, with B's own preview ID.
  assert.deepEqual(submits(f), [{ previewId: 'fake-1' }, { previewId: 'fake-2' }]);
  f.pending[1]({ ok: true, reportId: 'result-b' });
  await second;
  assert.equal(f.submit.hidden, true);
  assert.equal(f.status.textContent, 'feedback.submitted:result-b');
  assert.equal(f.draft(), null);
});

test('old success leaves the newer copy-only preview in its server-authorized state', async () => {
  const f = fixture(source);
  f.optOut();
  await preview(f, 'Report A fixture');
  const first = f.submitNow();
  f.readOnlyNextPreview();
  await preview(f, 'Copy-only report fixture');
  const copyState = f.status.textContent;
  assert.equal(copyState, 'feedback.relayDisabled');
  f.pending[0]({ ok: true, reportId: 'result-a' });
  await first;
  assert.equal(f.status.textContent, copyState);
  assert.equal(f.preview.textContent, 'preview:Copy-only report fixture');
  assert.equal(f.submit.hidden, true);
  assert.equal(f.draft().title, 'Copy-only report fixture');
  assert.deepEqual(submits(f), [{ previewId: 'fake-1' }]);
});

test('finishing a replaced draft clears only the previous pending line, not the new draft', async () => {
  const f = fixture(source);
  f.optOut();
  await preview(f, 'Report A fixture');
  const first = f.submitNow();
  f.edit('Not yet previewed draft');
  assert.equal(f.status.textContent, 'feedback.submitting');
  f.pending[0]({ ok: true, reportId: 'result-a' });
  await first;
  assert.equal(f.status.textContent, '');
  assert.equal(f.submit.hidden, true);
  assert.equal(f.draft().title, 'Not yet previewed draft');
  assert.equal(f.draft().includeDiagnostics, false);
  assert.deepEqual(submits(f), [{ previewId: 'fake-1' }]);
});

test('failure and manual same-preview retry retain the existing acknowledgement controls', async () => {
  const f = fixture(source);
  f.optOut();
  await preview(f, 'Original report fixture');
  const first = f.submitNow();
  f.pending[0]({ ok: false, code: 'NETWORK_ERROR' });
  await first;
  assert.equal(f.submit.hidden, false);
  assert.equal(f.submit.disabled, false);
  assert.equal(f.status.textContent, 'feedback.errorNetwork feedback.fallbackCopy');
  assert.equal(f.draft().title, 'Original report fixture');
  const again = f.submitNow();
  assert.deepEqual(submits(f), [{ previewId: 'fake-1' }, { previewId: 'fake-1' }]);
  f.pending[1]({ ok: true, reportId: 'manual-retry' });
  await again;
  assert.equal(f.status.textContent, 'feedback.submitted:manual-retry');
  assert.equal(f.submit.hidden, true);
  assert.equal(f.draft(), null);
});

test('the feature-suggestion hint shows only while that report type is selected', () => {
  const f = fixture(source);
  assert.equal(f.hintHidden(), true, 'another type starts without the hint');
  f.pickType('feature-request');
  assert.equal(f.hintHidden(), false);
  assert.equal(f.draft().type, 'feature-request', 'the draft is still saved');
  f.pickType('lyrics');
  assert.equal(f.hintHidden(), true);
});
