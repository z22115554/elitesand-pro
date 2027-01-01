'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness() {
  const els = new Map();
  const frames = [];
  const docListeners = {};

  function makeEl(id) {
    const classes = new Set();
    const handlers = {};
    const node = {
      id,
      hidden: true,
      textContent: '',
      value: '',
      placeholder: '',
      disabled: false,
      focusCalls: 0,
      classList: {
        has: (k) => classes.has(k),
        remove: (k) => classes.delete(k),
        toggle: (k, on) => (on ? classes.add(k) : classes.delete(k)),
      },
      addEventListener(type, fn) { handlers[type] = fn; },
      focus() {
        node.focusCalls += 1;
        document.activeElement = node;
      },
      click() { handlers.click?.({ target: node }); },
      trigger(type, event = {}) { handlers[type]?.({ target: node, preventDefault() {}, ...event }); },
    };
    return node;
  }

  const triggerBtn = makeEl('trigger-btn');
  triggerBtn.hidden = false;

  const document = {
    activeElement: triggerBtn,
    getElementById(id) {
      if (!els.has(id)) els.set(id, makeEl(id));
      return els.get(id);
    },
    addEventListener(type, fn) { docListeners[type] = fn; },
    contains(el) { return el === triggerBtn || Array.from(els.values()).includes(el); },
  };

  const context = {
    document,
    window: { I18n: { t: (k, v) => (v ? `${k}:${JSON.stringify(v)}` : k), translate: (v) => v } },
    requestAnimationFrame: (fn) => frames.push(fn),
    AbortController,
  };
  vm.createContext(context);
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'danger-confirm.js'), 'utf8');
  vm.runInContext(src, context);

  return {
    DangerConfirm: context.window.DangerConfirm,
    PanelConfirm: context.window.PanelConfirm,
    document,
    triggerBtn,
    frames,
    flushFrames() {
      while (frames.length > 0) frames.shift()();
    },
    pressEscape(event = {}) {
      docListeners.keydown?.({ key: 'Escape', preventDefault() {}, ...event });
    },
    node: (id) => document.getElementById(`danger-confirm-${id}`),
  };
}

test('A broadcast prompt can focus Cancel without changing the next prompt', async () => {
  const h = createHarness();
  const trial = h.PanelConfirm.request({ title: 'Test in OBS', focusCancel: true });
  h.flushFrames();
  assert.equal(h.document.activeElement, h.node('cancel'));
  h.node('cancel').click();
  assert.equal(await trial, false);
  const ordinary = h.PanelConfirm.request({ title: 'Normal' });
  h.flushFrames();
  assert.equal(h.document.activeElement, h.node('submit'));
  h.node('submit').click();
  assert.equal(await ordinary, true);
});

test('two DangerConfirm.request() calls serialize FIFO with independent DOM and results', async () => {
  const h = createHarness();
  const modal = h.node('modal');
  const title = h.node('title');
  const summary = h.node('summary');
  const phrase = h.node('phrase');
  const input = h.node('input');
  const submit = h.node('submit');
  const cancel = h.node('cancel');

  let p1Settled = false;
  let p2Settled = false;
  const p1 = h.DangerConfirm.request({
    title: 'First Title',
    summary: 'First Summary',
    phrase: 'DELETE',
  }).then((v) => { p1Settled = true; return v; });
  const p2 = h.DangerConfirm.request({
    title: 'Second Title',
    summary: 'Second Summary',
    phrase: 'REPLACE',
  }).then((v) => { p2Settled = true; return v; });

  // First modal is open; second has not opened or settled yet.
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, 'First Title');
  assert.equal(summary.textContent, 'First Summary');
  assert.equal(phrase.textContent, 'DELETE');
  assert.equal(submit.disabled, true);

  await Promise.resolve();
  assert.equal(p1Settled, false);
  assert.equal(p2Settled, false);

  // Confirm first modal.
  input.value = 'DELETE';
  input.trigger('input');
  assert.equal(submit.disabled, false);
  submit.click();

  assert.equal(await p1, true);
  assert.equal(p1Settled, true);
  assert.equal(p2Settled, false);

  // Second modal opens immediately with its own fields and empty input.
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, 'Second Title');
  assert.equal(summary.textContent, 'Second Summary');
  assert.equal(phrase.textContent, 'REPLACE');
  assert.equal(input.value, '');
  assert.equal(submit.disabled, true);

  // Cancel second modal.
  cancel.click();
  assert.equal(await p2, false);
  assert.equal(modal.hidden, true);
});

test('requestSimple() followed by colliding choose() opens choose() right after and resolves alternate', async () => {
  const h = createHarness();
  const modal = h.node('modal');
  const title = h.node('title');
  const alternate = h.node('alternate');
  const warning = h.node('warning');
  const submit = h.node('submit');
  const inputField = h.node('input-field');

  const p1 = h.PanelConfirm.request({
    title: 'Simple Confirm',
    summary: 'Are you sure?',
    confirmLabel: 'Proceed',
  });
  const p2 = h.PanelConfirm.choose({
    title: 'Three Choice',
    summary: 'Pick one',
    confirmLabel: 'Primary',
    alternateLabel: 'Later',
    warning: 'Live warning!',
    focusAlternate: true,
  });

  // While p1 is active, alternate and warning remain hidden.
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, 'Simple Confirm');
  assert.equal(alternate.hidden, true);
  assert.equal(warning.hidden, true);
  assert.equal(inputField.hidden, true);

  submit.click();
  assert.equal(await p1, true);

  // Immediately after p1 closes, choose() is displayed with alternate & warning.
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, 'Three Choice');
  assert.equal(alternate.hidden, false);
  assert.equal(alternate.textContent, 'Later');
  assert.equal(warning.hidden, false);
  assert.equal(warning.textContent, 'Live warning!');

  h.flushFrames();
  assert.equal(h.document.activeElement, alternate);

  alternate.click();
  assert.equal(await p2, 'alternate');
  assert.equal(modal.hidden, true);
  assert.equal(alternate.hidden, true);
  assert.equal(warning.hidden, true);
});

test('aborting queued request() or choose() removes it immediately and resolves false/null without opening', async () => {
  const h = createHarness();
  const modal = h.node('modal');
  const title = h.node('title');
  const submit = h.node('submit');

  const c2 = new AbortController();
  const c3 = new AbortController();

  const p1 = h.PanelConfirm.request({ title: 'Active' });
  const p2 = h.DangerConfirm.request({ title: 'Queued Danger', phrase: 'YES', signal: c2.signal });
  const p3 = h.PanelConfirm.choose({ title: 'Queued Choose', alternateLabel: 'Alt', signal: c3.signal });
  const p4 = h.PanelConfirm.request({ title: 'Surviving' });

  // Abort both queued entries while p1 is still active.
  c2.abort();
  c3.abort();

  assert.equal(await p2, false);
  assert.equal(await p3, null);
  // Active modal must remain open and unaffected.
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, 'Active');

  // Close p1 -> jumps directly to p4, skipping aborted p2 & p3.
  submit.click();
  assert.equal(await p1, true);
  assert.equal(modal.hidden, false);
  assert.equal(title.textContent, 'Surviving');

  h.pressEscape();
  assert.equal(await p4, false);
  assert.equal(modal.hidden, true);
});

test('focus is captured on first open and restored only after the entire queue drains', async () => {
  const h = createHarness();
  const submit = h.node('submit');
  const input = h.node('input');

  assert.equal(h.document.activeElement, h.triggerBtn);
  assert.equal(h.triggerBtn.focusCalls, 0);

  const p1 = h.PanelConfirm.request({ title: 'One' });
  h.flushFrames();
  assert.equal(h.document.activeElement, submit);

  const p2 = h.DangerConfirm.request({ title: 'Two', phrase: 'OK' });

  // Close p1 -> p2 opens; triggerBtn must NOT receive focus yet.
  submit.click();
  assert.equal(await p1, true);
  assert.equal(h.triggerBtn.focusCalls, 0);
  h.flushFrames();
  assert.equal(h.document.activeElement, input);
  assert.equal(h.triggerBtn.focusCalls, 0);

  // Close p2 -> queue is now empty, so focus returns to triggerBtn.
  h.node('cancel').click();
  assert.equal(await p2, false);
  assert.equal(h.triggerBtn.focusCalls, 1);
  assert.equal(h.document.activeElement, h.triggerBtn);
});

test('enforces MAX_QUEUE = 20 and validates phrase/DOM before enqueuing', async () => {
  const h = createHarness();
  const submit = h.node('submit');

  const first = h.PanelConfirm.request({ title: 'First' });
  // Invalid phrase while another modal is active resolves false immediately.
  assert.equal(await h.DangerConfirm.request({ title: 'Bad', phrase: '   ' }), false);

  const queued = [];
  for (let i = 0; i < 20; i += 1) {
    queued.push(h.PanelConfirm.request({ title: `Q${i}` }));
  }
  // 21st queued item exceeds MAX_QUEUE = 20 and resolves immediately.
  assert.equal(await h.PanelConfirm.request({ title: 'Overflow' }), false);
  assert.equal(await h.PanelConfirm.choose({ title: 'Overflow Choose', alternateLabel: 'Alt' }), null);

  submit.click();
  assert.equal(await first, true);
  for (let i = 0; i < 20; i += 1) {
    assert.equal(h.node('title').textContent, `Q${i}`);
    submit.click();
    assert.equal(await queued[i], true);
  }
  assert.equal(h.node('modal').hidden, true);
});

test('a matching preedit or held key does not confirm or cancel a typed action', async () => {
  for (const key of ['Enter', 'Escape']) {
    const h = createHarness();
    const input = h.node('input');
    const request = h.DangerConfirm.request({ phrase: '清空媒體庫' });
    h.flushFrames();
    input.value = '清空媒體庫';
    input.trigger('input');
    assert.equal(h.node('submit').disabled, false);
    const press = (event) => {
      if (key === 'Enter') input.trigger('keydown', { key, ...event });
      else h.pressEscape({ target: input, ...event });
    };
    for (const state of [{ isComposing: true }, { keyCode: 229 }, { repeat: true }]) {
      press({ ...state, preventDefault() { assert.fail('leave composition keys to the input'); } });
      assert.equal(h.node('modal').hidden, false);
      assert.equal(h.document.activeElement, input);
      assert.equal(input.value, '清空媒體庫');
    }
    press({});
    assert.equal(await request, key === 'Enter');
    assert.equal(h.node('modal').hidden, true);
  }
});

test('aborting a typed preedit keeps queued phrases and untyped dialogs independent', async () => {
  const h = createHarness();
  const input = h.node('input');
  const abort = new AbortController();
  const first = h.DangerConfirm.request({ phrase: '還原', signal: abort.signal });
  const next = h.DangerConfirm.request({ phrase: '清理音檔' });
  const simple = h.PanelConfirm.request({ title: '確認' });
  h.flushFrames();
  input.value = '還原';
  input.trigger('keydown', { key: 'Enter', isComposing: true });
  abort.abort();
  assert.equal(await first, false);
  h.flushFrames();
  assert.equal(input.value, '');
  input.value = '還原';
  input.trigger('keydown', { key: 'Enter' });
  assert.equal(h.node('phrase').textContent, '清理音檔');
  input.value = '清理音檔';
  input.trigger('input');
  h.node('submit').click();
  assert.equal(await next, true);
  h.flushFrames();
  assert.equal(h.document.activeElement, h.node('submit'));
  h.pressEscape({ target: h.node('submit') });
  assert.equal(await simple, false);
});
