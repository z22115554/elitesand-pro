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
