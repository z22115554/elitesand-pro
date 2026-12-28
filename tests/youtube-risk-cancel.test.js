'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const { assessYouTubeImport } = require('../server/utils/youtube-import-risk');
const src=fs.readFileSync(path.join(__dirname,'../public/js/app-youtube-import.js'),'utf8');
const part=(a,b)=>{
  const x=src.indexOf(a),y=src.indexOf(b,x);
  assert.ok(x>=0&&y>x);
  return src.slice(x,y);
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const ok={success:true,track:{id:'fixture',title:'Fixture'}};

function riskDocument() {
  const nodes = new Map();
  return {getElementById(id){
    if(!nodes.has(id)){
      const listeners=new Map();
      nodes.set(id,{hidden:true, checked:false, focus(){}, listeners,
        addEventListener(event,cb){listeners.set(event,cb);},
        removeEventListener(event,cb){if(listeners.get(event)===cb)listeners.delete(event);},
        click(){listeners.get('click')?.({target:this});}});
    }
    return nodes.get(id);
  }};
}

function setup({warning=true, disabled=false, inspect, inspectReply}={}){
  const sent = [], writes = [];
  const document = riskDocument();
  const context={
    window:{},document,AbortController,setTimeout,
    activeRiskAssessment:null,riskWarningsDisabled:()=>disabled,
    setRiskWarningsDisabled(value){writes.push(value);},
    renderRiskAssessment:()=>true,
    t:key=>key,tr:x=>x, AppShared:{showToast(){}},
    ytImportJobs:[],ytImportQueue:[],ytImportActive:false,ytImportDoneCount:0,activeRequestIds:new Set(),
    activeImportJob:null,
    updateJob(job,patch){Object.assign(job,patch);if(job.onUpdate)job.onUpdate(job);},
    ...(!inspectReply ? { inspectWithAuthFallback: inspect || (async () => ({ warning })) } : {}),
    notifyFfmpegInvalidated(){},renderWorkCenter(){},setYtProgressQueue(){},setYtProgressQueueResult(){},setYtProgress(){},
    PinAuth:{fetchWithPin(route,{body}){
      const data=JSON.parse(body);
      if(route.endsWith('/cancel')){
        sent.push({route,data});
        return Promise.resolve({ok:true,json:async()=>({ok:true})});
      }
      if (route === '/api/youtube/inspect' && inspectReply) {
        sent.push({route, data});
        return Promise.resolve(inspectReply(data));
      }
      return new Promise(resolve=>sent.push({route,data,reply:()=>resolve({ok:true,json:async()=>ok})}));
    }},
  };
  vm.createContext(context);
  vm.runInContext([
    part('  function confirmRiskAssessment(', '  function requestBrowserCookieRetry('),
    part('  function cancelQueuedJob(', "  workCenterList?.addEventListener('click'"),
    part('  function youtubeRequestBody(', '  async function inspectWithAuthFallback('),
    part('  function queueYouTubeImport(', '  function fetchYouTube('),
  ].join('\n'),context);
  if (inspectReply) vm.runInContext(part('  async function inspectWithAuthFallback(', '  function jobLabelParts('), context);
  return {sent,writes,context,node:name=>document.getElementById('youtube-risk-'+name),
    queue:(options, url='https://www.youtube.com/watch?v=synthetic01')=>context.queueYouTubeImport(url,{
      skipPlaylistInsert:true,silentFailure:true,...options,
    }).catch(error=>error),
    cancel:()=>context.cancelImportJob(context.activeImportJob),
  };
}
const downloads=f=>f.sent.filter(x=>x.route==='/api/youtube');

test('cancelling a job with the preference checked closes the prompt without saving or dispatching',async()=>{
  const f=setup();
  const outcome=f.queue();
  await tick();
  assert.equal(f.node('modal').hidden,false);
  f.node('disable').checked=true;
  await f.cancel();
  assert.equal(f.node('modal').hidden,true);
  assert.equal(f.node('skip').listeners.size,0);
  assert.equal(f.node('proceed').listeners.size,0);
  assert.deepEqual(f.writes,[]);
  assert.equal((await outcome).code,'IMPORT_CANCELLED');
  f.node('proceed').click();
  assert.equal(downloads(f).length,0);
  assert.equal(f.context.activeRiskAssessment,null);
});

test('backdrop is dismissal, while an explicit skip or proceed can remember the checked preference',async()=>{
  const backdrop=setup(),skip=setup(),proceed=setup();
  const a=backdrop.queue(),b=skip.queue(),c=proceed.queue();
  await tick();
  for(const f of [backdrop,skip,proceed]) f.node('disable').checked=true;
  backdrop.node('modal').click();
  skip.node('skip').click();
  proceed.node('proceed').click();
  await tick();
  assert.equal((await a).code,'IMPORT_SKIPPED');
  assert.deepEqual(backdrop.writes,[]);
  assert.equal(downloads(backdrop).length,0);
  assert.equal((await b).code,'IMPORT_SKIPPED');
  assert.deepEqual(skip.writes,[true]);
  assert.equal(downloads(skip).length,0);
  assert.deepEqual(proceed.writes,[true]);
  assert.equal(downloads(proceed).length,1);
  downloads(proceed)[0].reply();
  assert.equal((await c).id,'fixture');
});

test('even a just-confirmed or bypassed prompt cannot start an already cancelled download',async()=>{
  const prompt=setup(),a=prompt.queue();
  await tick();
  prompt.node('proceed').click();
  await prompt.cancel();
  await tick();
  assert.equal(downloads(prompt).length,0);
  assert.equal((await a).code,'IMPORT_CANCELLED');

  const disabled=setup({disabled:true});
  const b=disabled.queue({onUpdate(job){
    if(job.messageKey==='import.stage.checkPassed') disabled.cancel();
  }});
  await tick();
  assert.equal(disabled.node('modal').hidden,true);
  assert.deepEqual(disabled.writes,[]);
  assert.equal(downloads(disabled).length,0);
  assert.equal((await b).code,'IMPORT_CANCELLED');
});

test('ordinary unwarned imports do not prompt or change preferences',async()=>{
  const f=setup({warning:false});
  const p=f.queue({isBatch:true});
  await tick();
  assert.equal(f.node('modal').hidden,true);
  assert.deepEqual(f.writes,[]);
  assert.equal(downloads(f).length,1);
  downloads(f)[0].reply();
  assert.equal((await p).id,'fixture');
});

test('import risk reasons combine independently across durations, categories and titles', () => {
  const durations = [
    [undefined, null], [0, null], [1, 'too-short'], [59, 'too-short'],
    [60, null], [61, null], [899, null], [900, null], [901, 'too-long'], ['901', 'too-long'],
  ];
  const categories = [
    [{}, false], [{ category: 'music' }, false], [{ category: '  Gaming  ' }, true],
    [{ categories: ['Music', 'Education'] }, true],
  ];
  const titles = [
    ['Live cover', false], ['Podcasting song', false], ['(GAMEPLAY) recording', true], ['【專訪】歌手', true],
  ];
  for (const [duration, durationReason] of durations) {
    for (const [category, categoryRisk] of categories) {
      for (const [title, titleRisk] of titles) {
        const result = assessYouTubeImport({ duration, title, ...category });
        const reasons = [durationReason, categoryRisk || titleRisk ? 'non-music' : null].filter(Boolean);
        const explanation = JSON.stringify({ duration, title, ...category });
        assert.deepEqual(result.warningTypes, reasons, explanation);
        assert.equal(result.warning, reasons.length > 0, explanation);
        assert.equal(result.warnings.length, reasons.length, explanation);
        assert.ok(result.warnings.every(warning => warning.trim()), explanation);
      }
    }
  }
});

test('interleaved single and playlist imports share one ordered download slot through confirm and skip', { timeout: 5000 }, async () => {
  const decisions = ['safe', 'proceed', 'skip'];
  for (const first of decisions) {
    for (const second of decisions) {
      for (const third of decisions) {
        for (const batchFirst of [false, true]) {
          const jobs = [first, second, third].map((decision, index) => ({
            decision,
            isBatch: index === 1 ? !batchFirst : batchFirst,
            url: 'https://www.youtube.com/watch?v=synthetic0' + index,
          }));
          const byUrl = new Map(jobs.map(job => [job.url, job]));
          const inspected = [];
          const f = setup({
            async inspect({ url }) {
              inspected.push(url);
              return assessYouTubeImport({ duration: byUrl.get(url).decision === 'safe' ? 60 : 59 });
            },
          });
          const pending = jobs.map(job => f.queue({ isBatch: job.isBatch }, job.url));
          const expectedRequests = [];
          for (const [index, job] of jobs.entries()) {
            await tick();
            assert.deepEqual(inspected, jobs.slice(0, index + 1).map(entry => entry.url));
            assert.equal(f.node('modal').hidden, job.decision === 'safe');
            if (job.decision !== 'safe') {
              assert.deepEqual(downloads(f).map(request => request.data.url), expectedRequests);
              f.node(job.decision).click();
            }
            if (job.decision === 'skip') {
              assert.equal((await pending[index]).code, 'IMPORT_SKIPPED');
              assert.deepEqual(downloads(f).map(request => request.data.url), expectedRequests);
              continue;
            }

            await tick();
            expectedRequests.push(job.url);
            const dispatched = downloads(f);
            assert.deepEqual(dispatched.map(request => request.data.url), expectedRequests);
            assert.equal(dispatched.at(-1).data.isBatch, job.isBatch);
            assert.equal(inspected.length, index + 1, 'a pending download still owns the queue');
            dispatched.at(-1).reply();
            assert.equal((await pending[index]).id, 'fixture');
          }
          assert.equal(f.context.ytImportActive, false);
          assert.equal(f.context.ytImportQueue.length, 0);
          assert.equal(f.node('modal').hidden, true);
        }
      }
    }
  }
});


test('the risk preference survives reloading and the real reset control re-enables prompts', async () => {
  const storage = new Map();
  const source = part('  const RISK_WARNING_DISABLED_KEY', '  function formatDuration(')
    + part('  function confirmRiskAssessment(', '  function requestBrowserCookieRetry(');
  for (const choice of ['skip', 'proceed']) {
    const openPanel = () => {
      const document = riskDocument();
      const context = vm.createContext({
        document, activeRiskAssessment: null, renderRiskAssessment: () => true,
        AppShared: { showToast() {} }, t: key => key,
        localStorage: { setItem: (key, value) => storage.set(key, value), getItem: key => storage.get(key),
          removeItem: key => storage.delete(key) },
      });
      vm.runInContext(source, context);
      return { context, node: name => document.getElementById('youtube-risk-' + name) };
    };
    const assess = { warning: true };
    const panel = openPanel();
    const confirmation = panel.context.confirmRiskAssessment(assess);
    panel.node('disable').checked = true;
    panel.node(choice).click();
    assert.equal(await confirmation, choice === 'proceed');
    assert.equal(panel.node('preference').hidden, false);

    const reloaded = openPanel();
    assert.equal(reloaded.node('preference').hidden, false);
    assert.equal(await reloaded.context.confirmRiskAssessment(assess), true);
    assert.equal(reloaded.node('modal').hidden, true);
    reloaded.node('reset').click();
    assert.equal(reloaded.node('preference').hidden, true);
    const afterReset = openPanel();
    const prompt = afterReset.context.confirmRiskAssessment(assess);
    assert.equal(afterReset.node('modal').hidden, false);
    afterReset.node('skip').click();
    assert.equal(await prompt, false);
    assert.equal(storage.size, 0);
  }
});

test('the Twitch request card shows concrete assessed reasons and still reads older duration-only requests', () => {
  const { serializePendingRequest } = require('../server/services/twitch-service/requests');
  const twitch = fs.readFileSync(path.join(__dirname, '../public/js/app-twitch.js'), 'utf8');
  const utils = fs.readFileSync(path.join(__dirname, '../public/js/shared-utils.js'), 'utf8');
  const start = twitch.indexOf('  function renderRequests()');
  const end = twitch.indexOf('  async function confirmRequest(', start);
  assert.ok(start >= 0 && end > start);
  const rows = [];
  const pending = new Map();
  const context = vm.createContext({
    pending, busy: new Map(), t: key => key, window: {},
    el: id => (id === 'twitch-requests-list' ? { appendChild: row => rows.push(row) } : {}),
    document: { createElement: () => ({ querySelector: () => ({ addEventListener() {} }) }) },
  });
  vm.runInContext(utils + '\nconst { escapeHtml } = window.SharedUtils;\n' + twitch.slice(start, end), context);
  const render = (assessment, durationWarning) => {
    pending.set('fixture', serializePendingRequest({ requestId: 'fixture', assessment, durationWarning }));
    context.renderRequests();
    return rows.pop().innerHTML;
  };
  const reasonsIn = html => Array.from(html.matchAll(/class="pi-badge twitch-req-warning">⚠ ([^<]+)/g), match => match[1]);

  for (const duration of [undefined, 59, 60, 900, 901]) {
    for (const categories of [['Music'], ['Gaming', 'Singing & dancing']]) {
      const assessment = assessYouTubeImport({ duration, categories, title: 'Fixture song' });
      for (const oldDurationWarning of [false, true]) {
        const rendered = reasonsIn(render(assessment, oldDurationWarning));
        const expected = assessment.warnings.length
          ? assessment.warnings.join('；').replaceAll('&', '&amp;')
          : oldDurationWarning ? 'twitch.request.durationWarning' : '';
        assert.deepEqual(rendered, expected ? [expected] : []);
      }
    }
  }
  assert.match(render(null, true), /twitch.request.durationWarning/);
});

test('after audio setup Later, warned batch items skip without a prompt while inspect failures stay authoritative', { timeout: 5000 }, async () => {
  const list = Array.from({ length: 20 }, (_, index) => 'https://example.invalid/watch?v=fixture-' + index);
  const inspectReply = ({ url }) => {
    const index = list.indexOf(url);
    if (index === 2) return { ok: false, json: async () => ({ error: 'Fixture unavailable' }) };
    if (index === 3) return { ok: false, json: async () => ({ code: 'YOUTUBE_RATE_LIMITED' }) };
    if (index === 4) return { ok: false, json: async () => ({ code: 'YOUTUBE_AUTH_REQUIRED', accountFallback: true }) };
    return { ok: true, json: async () => ({
      success: true,
      assessment: assessYouTubeImport({ duration: index === 0 ? 120 : 59 }),
    }) };
  };
  const f = setup({ inspectReply });
  let settleSetup;
  let setupCalls = 0;
  f.context.window.AudioComponentSetup = {
    ensureReady() {
      setupCalls += 1;
      return setupCalls === 1 ? new Promise(resolve => { settleSetup = resolve; }) : Promise.resolve(true);
    },
  };
  const pending = list.map(url => f.queue({ isBatch: true }, url));
  await tick();
  assert.equal(setupCalls, 1);
  assert.equal(f.node('modal').hidden, true);
  settleSetup(false); // existing AudioComponentSetup false result after Later
  await tick();
  assert.equal(f.node('modal').hidden, true, 'a skipped download must not wait on a risk decision');
  assert.equal(f.context.ytImportActive, false);
  assert.deepEqual(f.sent.map(({ route, data }) => [route, data.url]),
    list.map(url => ['/api/youtube/inspect', url]));
  assert.deepEqual((await Promise.all(pending)).map(error => error.code), [
    'IMPORT_SKIPPED', 'IMPORT_SKIPPED', 'IMPORT_METADATA_UNAVAILABLE', 'YOUTUBE_RATE_LIMITED',
    'YOUTUBE_AUTH_REQUIRED', ...list.slice(5).map(() => 'IMPORT_SKIPPED'),
  ]);
  assert.equal(setupCalls, 1);
  assert.deepEqual(f.writes, []);
  assert.equal(downloads(f).length, 0);

  const retry = f.queue({ isBatch: true }, list[1]); // new drain, real risk choice again
  await tick();
  assert.equal(f.node('modal').hidden, false);
  assert.equal(downloads(f).length, 0);
  f.node('proceed').click();
  await tick();
  assert.equal(setupCalls, 2);
  assert.equal(downloads(f).length, 1);
  downloads(f)[0].reply();
  assert.equal((await retry).id, 'fixture');
});

test('same-drain single links and ordinary batch risk choices retain their existing prompt', { timeout: 5000 }, async () => {
  const f = setup({ inspect: async ({url}) => ({ warning: !url.endsWith('first') }) });
  let checks = 0;
  f.context.window.AudioComponentSetup = { async ensureReady() { checks += 1; return false; } };
  const first = f.queue({ isBatch: true }, 'https://example.invalid/first');
  const single = f.queue({ isBatch: false }, 'https://example.invalid/single');
  await tick();
  assert.equal((await first).code, 'IMPORT_SKIPPED');
  assert.equal(f.node('modal').hidden, false);
  f.node('disable').checked = true;
  f.node('skip').click();
  assert.equal((await single).code, 'IMPORT_SKIPPED');
  assert.deepEqual(f.writes, [true]);
  assert.equal(downloads(f).length, 0);
  assert.equal(checks, 1);

  const ready = setup();
  ready.context.window.AudioComponentSetup = { async ensureReady() { return true; } };
  const batch = ready.queue({ isBatch: true });
  await tick();
  assert.equal(ready.node('modal').hidden, false);
  ready.node('skip').click();
  assert.equal((await batch).code, 'IMPORT_SKIPPED');
  assert.equal(downloads(ready).length, 0);
});

test('cancelling one setup waiter is not a batch-wide decline', { timeout: 5000 }, async () => {
  const f = setup({ inspect: async ({url}) => ({ warning: !url.endsWith('first') }) });
  let checks = 0;
  f.context.window.AudioComponentSetup = { ensureReady({ signal }) {
    if (++checks > 1) return Promise.resolve(true);
    return new Promise(resolve => signal.addEventListener('abort', () => resolve(false), { once: true }));
  } };
  const first = f.queue({ isBatch: true }, 'https://example.invalid/first');
  const next = f.queue({ isBatch: true }, 'https://example.invalid/next');
  await tick();
  await f.cancel();
  assert.equal((await first).code, 'IMPORT_CANCELLED');
  await tick();
  assert.equal(f.node('modal').hidden, false);
  f.node('proceed').click();
  await tick();
  assert.equal(checks, 2);
  assert.equal(downloads(f).length, 1);
  downloads(f)[0].reply();
  assert.equal((await next).id, 'fixture');
});
