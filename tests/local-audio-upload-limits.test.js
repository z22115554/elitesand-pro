'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const vm = require('node:vm');
const multer = require('multer');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const api = read('server/routes/api.js');

async function uploadFixture(t, { fixtureBytes } = {}) {
  const downloadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-upload-limits-'));
  const codes = [];
  const activeLimits = [];
  const start = api.indexOf('// ─── Multer 設定（本地檔案上傳）');
  const end = api.indexOf('// ─── Multer 設定（歌詞檔案上傳）', start);
  assert.ok(start >= 0 && end > start);
  const configure = (options) => {
    activeLimits.push(options.limits);
    return multer(fixtureBytes ? { ...options, limits: { ...options.limits, fileSize: fixtureBytes } } : options);
  };
  configure.diskStorage = multer.diskStorage;
  const handle = vm.runInNewContext(api.slice(start, end) + '\n' +
    "typeof receiveAudioUpload === 'function' ? receiveAudioUpload : upload.array('files', 50)", {
    fs, path, Buffer, crypto, multer: configure, downloadsDir, log: { warn: code => codes.push(code) },
  });
  let routeCalls = 0, forwardedErrors = 0;
  const server = http.createServer((req, res) => {
    res.status = code => { res.statusCode = code; return res; };
    res.json = value => { res.setHeader('content-type','application/json'); res.end(JSON.stringify(value)); };
    if (req.headers['fixture-pin'] !== 'ok') return res.status(403).json({ error:'PIN required' });
    handle(req, res, (error) => {
      if (error) {
        forwardedErrors++;
        if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({ error: '請求內容超過允許大小' });
        }
        return res.status(error.status || 500).json({ error: error.status === 400 ? error.message : 'internal error' });
      }
      routeCalls++;
      res.status(200).json({ count: req.files.length });
    });
  });
  t.after(() => new Promise((resolve) => {
    server.close(() => {
      fs.rmSync(downloadsDir, { recursive:true, force:true });
      resolve();
    });
    server.closeAllConnections();
  }));
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  return {
    activeLimits, codes, routeCalls: () => routeCalls, forwardedErrors: () => forwardedErrors,
    files: () => fs.readdirSync(downloadsDir),
    async post(parts, pin=true) {
      const form = new FormData();
      for(const [filename,size] of parts) form.append('files',new Blob([Buffer.alloc(size)]),filename);
      const response = await fetch('http://127.0.0.1:'+server.address().port+'/upload', {
        method:'POST', headers:pin ? {'fixture-pin':'ok'} : {}, body:form,
      });
      return { status:response.status, data:await response.json() };
    },
  };
}

test('actual Multer rejects 21 files with a count-specific message and rolls back stored files', async (t) => {
  const f = await uploadFixture(t);
  const files = Array.from({length:21},(_,i)=>['fixture-'+i+'.wav',1]);
  assert.equal(f.activeLimits[0].files,20);
  assert.equal((await f.post(files,false)).status,403);
  assert.deepEqual(f.files(),[]);
  const reply = await f.post(files);
  assert.equal(reply.status,413);
  assert.deepEqual(reply.data,{error:'請求內容超過允許大小',code:'LOCAL_AUDIO_UPLOAD_TOO_MANY',limit:20});
  assert.deepEqual(f.files(),[]);
  assert.deepEqual(f.codes,['LOCAL_AUDIO_UPLOAD_TOO_MANY']);
  assert.equal(f.routeCalls(),0);
  const accepted = await f.post(files.slice(0,20));
  assert.deepEqual(accepted,{status:200,data:{count:20}});
  assert.equal(f.files().length,20);
});

test('actual Multer size error reports the per-file limit, while type errors still use the old handler', async (t) => {
  const f = await uploadFixture(t,{fixtureBytes:16});
  assert.equal(f.activeLimits[0].fileSize,200*1024*1024);
  const reply = await f.post([['normal.wav',8],['oversize.wav',17]]);
  assert.equal(reply.status,413);
  assert.deepEqual(reply.data,{error:'請求內容超過允許大小',code:'LOCAL_AUDIO_UPLOAD_FILE_TOO_LARGE',limit:200});
  assert.equal(f.routeCalls(),0);
  assert.deepEqual(f.files(),[]);
  assert.deepEqual(f.codes,['LOCAL_AUDIO_UPLOAD_FILE_TOO_LARGE']);
  const badType = await f.post([['notes.txt',1]]);
  assert.equal(badType.status,400);
  assert.equal(f.forwardedErrors(),1);
  assert.equal(badType.data.code,undefined);
});

function pickerFixture(kind, I18n) {
  const posts = [], notices = [], statuses = [], outcomes = [], memberships = [];
  const handlers = new Map();
  const file = { files: [], value: '', addEventListener(event, handler) { handlers.set(event, handler); } };
  const folder = { disabled: false, addEventListener() {} };
  const ctx = {
    window: { I18n }, SharedUtils: { escapeHtml: String },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
    FormData: class {
      constructor() { this.files = []; }
      append(field, item) { assert.equal(field, 'files'); this.files.push(item.name); }
    },
    PinAuth: { fetchWithPin(route, options) {
      assert.equal(route, '/api/upload');
      assert.equal(options.method, 'POST');
      posts.push(options.body.files);
      const response = outcomes.shift() || { success: true, tracks: options.body.files.map(name => ({ id: name })) };
      return Promise.resolve({ ok: response.success, json: async () => response });
    } },
    say(key, vars, tone) { statuses.push([I18n.t(key, vars), tone]); },
    t: I18n.t, refreshLibrary() {}, requestPlaylist() {},
    SocketClient: { sendWithCallback(event, data, callback) {
      assert.equal(event, 'bgm:addTracks');
      memberships.push(Array.from(data.trackIds));
      callback({ ok: true });
    } },
    folder, file, el(id) { return id.endsWith('-input') ? file : folder; },
  };
  const part = (src, a, b) => {
    const start = src.indexOf(a), end = src.indexOf(b, start + a.length);
    assert.ok(start >= 0 && end > start, a);
    return src.slice(start, end);
  };
  vm.createContext(ctx);
  vm.runInContext(read('public/js/app-shared.js'), ctx);
  ctx.AppShared = { ...ctx.window.AppShared, showToast: (message, tone) => notices.push([message, tone]) };
  vm.runInContext(read('public/js/error-handler.js'), ctx);
  if (kind === 'library') {
    vm.runInContext(part(read('public/js/library-add.js'), '  // 本機檔案：上傳中', '  // 整張歌曲庫卡片'), ctx);
  } else {
    const src = read('public/js/app-bgm.js');
    vm.runInContext(part(src, '  async function uploadLocalFiles(', '  function wireUi(')
      + part(src, "    const uploadButton = el('bgm-upload-button')", "    const list = el('bgm-track-list')"), ctx);
  }
  return {
    posts, notices, statuses, outcomes, memberships,
    async select(files) {
      file.files = files;
      file.value = 'selected';
      handlers.get('change')();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(file.value, '');
      assert.equal(folder.disabled, false);
    },
  };
}

for (const kind of ['library', 'bgm']) test(kind + ' omits only oversized selections before sending, with a localized explanation', async () => {
  const I18n = require('../public/js/i18n.js');
  const limit = 200 * 1024 * 1024;
  const oversized = { name: 'Studio-export.wav', size: limit + 1 };
  const another = { name: 'Long-album.wav', size: limit + 123 };
  const atLimit = { name: 'Exactly-200-MiB.wav', size: limit };
  const small = { name: 'Small.wav', size: 1024 };
  const unsupportedSmall = { name: 'leave-format-to-server.txt', size: 10 };
  for (const locale of I18n.LOCALES) {
    I18n.setLocale(locale, { persist: false });
    const f = pickerFixture(kind, I18n);
    await f.select([oversized]);
    assert.deepEqual(f.posts, [], kind);
    const failure = kind === 'library' ? f.statuses.at(-1)[0] : f.notices.at(-1)[0];
    assert.match(failure, /Studio-export\.wav/);
    assert.match(failure, /200 MiB/);

    await f.select([oversized, small, another, atLimit]);
    assert.deepEqual(f.posts, [['Small.wav', 'Exactly-200-MiB.wav']], kind);
    const warning = f.notices.findLast(([, tone]) => tone === 'warning')?.[0];
    assert.match(warning, /Studio-export\.wav/);
    assert.match(warning, /Long-album\.wav/);
    assert.doesNotMatch(warning, /Small\.wav|Exactly-200/);
    if (kind === 'bgm') assert.deepEqual(f.memberships, [['Small.wav', 'Exactly-200-MiB.wav']]);

    // Even an unsupported name under the size limit still reaches the
    // existing server rules; this check must not add a format/MIME gate.
    f.outcomes.push({ success: false, error: 'old type rejection' });
    await f.select([unsupportedSmall]);
    assert.deepEqual(f.posts[1], ['leave-format-to-server.txt']);
    const fallback = kind === 'library' ? f.statuses.at(-1)[0] : f.notices.at(-1)[0];
    assert.match(fallback, /old type rejection/);

    f.outcomes.push({ success: false, code: 'LOCAL_AUDIO_UPLOAD_FILE_TOO_LARGE', limit: 200 });
    await f.select([atLimit]);
    assert.deepEqual(f.posts[2], ['Exactly-200-MiB.wav']);
    const serverLimit = kind === 'library' ? f.statuses.at(-1)[0] : f.notices.at(-1)[0];
    assert.match(serverLimit, /200 MiB/, 'keep server limit as authority even for the exact browser boundary');
  }
});

test('shared import notices use five locales and fall back on old or unknown responses', () => {
  const I18n = require('../public/js/i18n.js');
  const window = { I18n };
  vm.runInNewContext(read('public/js/app-shared.js'), {
    window, document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]},
  });
  const hint = window.AppShared.getAudioUploadFailure;
  const results = new Set();
  for (const locale of I18n.LOCALES) {
    I18n.setLocale(locale,{persist:false});
    const qty = hint({code:'LOCAL_AUDIO_UPLOAD_TOO_MANY',limit:20});
    const size = hint({code:'LOCAL_AUDIO_UPLOAD_FILE_TOO_LARGE',limit:200});
    assert.match(qty,/20/);
    assert.match(size,/200 MiB/);
    assert.doesNotMatch(qty+size,/\{limit\}|import\.audioUpload/);
    results.add(qty+size);
  }
  assert.equal(results.size,5);
  assert.equal(hint({code:'arbitrary server text',limit:20}), '');
  assert.equal(hint({code:'LOCAL_AUDIO_UPLOAD_TOO_MANY',limit:'bad'}), '');
  assert.match(hint({failedFiles:['fixture.wav']}),/fixture\.wav/);
  assert.match(api, /router\.post\('\/upload', requirePin, receiveAudioUpload, async/);
});

test('library file selection rejects an oversized batch before multipart or PIN; the server limit still admits all selected tracks', async (t) => {
  const f = await uploadFixture(t);
  const limit = f.activeLimits[0].files;
  const I18n = require('../public/js/i18n.js');
  const window = { I18n };
  vm.runInNewContext(read('public/js/app-shared.js'), {
    window, document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[]},
  });

  const source = read('public/js/library-add.js');
  const from = source.lastIndexOf('  // ', source.indexOf('  let uploading = false;'));
  const to = source.indexOf("  folder.addEventListener('click'", from);
  assert.ok(from >= 0 && to > from);
  const notices = [], requests = [], parts = [];
  const folder = { disabled:false };
  let multipart = 0, refreshes = 0;
  const upload = vm.runInNewContext(source.slice(from,to)+'\nupload', {
    say:(...args)=>notices.push(args), folder,
    AppShared:window.AppShared,
    FormData:class {
      constructor() { multipart++; }
      append(key,file) { parts.push([key,file.name]); }
    },
    PinAuth:{ async fetchWithPin(url, {method}) {
      requests.push([url,method]);
      return { json:async()=>({ success:true, tracks:parts.map(([,name])=>({name})) }) };
    } },
    refreshLibrary:()=>refreshes++,
  });
  const files = Array.from({ length:limit+1 }, (_,i)=>({ name:'fixture-'+i+'.wav' }));
  for (const locale of I18n.LOCALES) {
    I18n.setLocale(locale,{persist:false});
    await upload(files);
    const [key, vars, tone] = notices.at(-1);
    assert.equal(key,'import.uploadFailed');
    assert.equal(tone,'error');
    assert.equal(vars.message, I18n.t('import.audioUploadTooMany',{ limit }));
    assert.equal(folder.disabled,false);
  }
  assert.equal(multipart,0);
  assert.equal(requests.length,0);
  assert.equal(refreshes,0);
  await upload(files.slice(0,limit));
  assert.equal(multipart,1);
  assert.deepEqual(requests,[['/api/upload','POST']]);
  assert.deepEqual(parts,files.slice(0,limit).map(file=>['files',file.name]));
  assert.equal(refreshes,1);
  assert.equal(folder.disabled,false);
  assert.equal(notices.at(-1)[0],'library.add.uploaded');
  assert.equal(notices.at(-1)[1].count,limit);
});
