'use strict';
// Real Windows ACLs cannot be exercised here. These tests pin the PowerShell
// script's reviewable invariants and the Node-side parsing/decisions, using
// output shaped like what powershell.exe prints.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkPrivateRoot, parseVerdict, classifyFailure, SCRIPT } = require('../electron/ai-storage-acl');

test('verdict lines are parsed strictly; anything else is a retryable failure', () => {
  assert.deepEqual(parseVerdict('ELITESAND-ACL ok verified\r\n'), { state: 'ok', reason: 'verified' });
  assert.deepEqual(parseVerdict('WARNING: something\r\nELITESAND-ACL missing folder\r\n'), { state: 'missing', reason: 'folder' });
  assert.deepEqual(parseVerdict('ELITESAND-ACL unsafe owner'), { state: 'unsafe', reason: 'owner' });
  assert.deepEqual(parseVerdict('ELITESAND-ACL error UnauthorizedAccessException'), { state: 'transient', reason: 'powershell-error' });
  for (const junk of ['', 'ok', 'ELITESAND-ACL ok', 'ELITESAND-ACL OK verified', 'ELITESAND-ACL ok verified extra', 'xELITESAND-ACL ok verified', 'ELITESAND-ACL maybe x', 'ELITESAND-ACL ok Verified!']) {
    assert.equal(parseVerdict(junk).state, 'transient', junk);
  }
  // A path printed by some module cannot forge a verdict line with spaces in it.
  assert.equal(parseVerdict('ELITESAND-ACL ok C:\\Users\\x y').state, 'transient');
});

test('timeouts and spawn errors are transient, never "unsafe"', () => {
  assert.deepEqual(classifyFailure(Object.assign(Error('t'), { killed: true, signal: 'SIGTERM' })), { state: 'transient', reason: 'timeout' });
  assert.deepEqual(classifyFailure(Object.assign(Error('x'), { code: 'ENOENT' })), { state: 'transient', reason: 'spawn' });
  assert.deepEqual(classifyFailure(Object.assign(Error('x'), { code: 3 })), { state: 'transient', reason: 'powershell-error' });
});

function fakeExec(stdout, error = null, seen = []) {
  return (file, args, options, callback) => { seen.push({ file, args, options }); setImmediate(() => callback(error, stdout, '')); };
}
const base = { platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, existsSync: () => true };

test('checkPrivateRoot passes the path only through the environment and is asynchronous', async () => {
  const seen = [];
  const pending = checkPrivateRoot('D:\\Elitesand-Pro-AI-abc', { ...base, create: true, execFileImpl: fakeExec('ELITESAND-ACL ok verified\n', null, seen) });
  assert.equal(typeof pending.then, 'function');
  assert.deepEqual(await pending, { state: 'ok', reason: 'verified' });
  const call = seen[0];
  assert.equal(call.file, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(call.options.env.ELITESAND_AI_ACL_PATH, 'D:\\Elitesand-Pro-AI-abc');
  assert.equal(call.options.env.ELITESAND_AI_ACL_CREATE, '1');
  assert.ok(call.options.timeout > 0 && call.options.windowsHide);
  const script = Buffer.from(call.args[call.args.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le');
  assert.equal(script, SCRIPT);
  assert.ok(!script.includes('Elitesand-Pro-AI-abc'));
});

test('verdicts from the script win over exit status; no verdict maps by failure type', async () => {
  const run = (stdout, error) => checkPrivateRoot('D:\\x', { ...base, execFileImpl: fakeExec(stdout, error) });
  assert.deepEqual(await run('ELITESAND-ACL unsafe shared\n', null), { state: 'unsafe', reason: 'shared' });
  assert.deepEqual(await run('', Object.assign(Error('t'), { killed: true, signal: 'SIGTERM' })), { state: 'transient', reason: 'timeout' });
  assert.deepEqual(await run('ELITESAND-ACL error IOException\n', Object.assign(Error('exit 3'), { code: 3 })), { state: 'transient', reason: 'powershell-error' });
  assert.deepEqual(await checkPrivateRoot('D:\\x', { ...base, existsSync: () => false, execFileImpl: () => assert.fail('no spawn') }), { state: 'transient', reason: 'spawn' });
  assert.deepEqual(await checkPrivateRoot('D:\\x', { ...base, execFileImpl: () => { throw Object.assign(Error('blocked'), { code: 'EACCES' }); } }), { state: 'transient', reason: 'spawn' });
});

test('non-Windows and non-local paths are refused without running anything', async () => {
  const never = () => assert.fail('must not spawn');
  for (const [dir, platform] of [['D:\\x', 'darwin'], ['\\\\server\\share\\x', 'win32'], ['relative\\x', 'win32'], [null, 'win32']]) {
    assert.deepEqual(await checkPrivateRoot(dir, { ...base, platform, execFileImpl: never }), { state: 'unsafe', reason: 'not-local-drive' });
  }
});

test('the script compares SIDs, checks our folder, rejects links, and no longer judges ancestor permissions', () => {
  // SIDs only; localized account names such as "Administrators" never appear.
  assert.ok(SCRIPT.includes("'S-1-5-18'") && SCRIPT.includes("'S-1-5-32-544'"));
  assert.ok(SCRIPT.includes('[Security.Principal.SecurityIdentifier]'));
  assert.ok(!/NTAccount|Authenticated Users|BUILTIN\\/i.test(SCRIPT));
  assert.ok(SCRIPT.includes('$env:ELITESAND_AI_ACL_PATH'));
  // Our folder: owner, protected DACL, only trusted allow entries, our own full inheritable rule.
  for (const reason of ["'owner'", "'inherited'", "'shared'", "'own-rule'", "'not-empty'", "'link'", "'drive-type'", "'missing' 'folder'", "'missing' 'drive'", "'exists'"]) assert.ok(SCRIPT.includes(reason), reason);
  // The ancestor rule that disqualified D:\ (Authenticated Users: Modify) is gone.
  assert.ok(!SCRIPT.includes('DeleteSubdirectoriesAndFiles') && !SCRIPT.includes('Untrusted ancestor owner'));
  // Creating: the folder is created WITH its private ACL in one call (no window
  // with inherited permissions), refuses an existing folder, and is empty.
  assert.ok(!SCRIPT.includes('Set-Acl'));
  assert.ok(SCRIPT.includes('[IO.Directory]::CreateDirectory($p, $new)'));
  assert.ok(SCRIPT.indexOf("Verdict 'unsafe' 'exists'") < SCRIPT.indexOf('CreateDirectory($p, $new)'));
  assert.ok(SCRIPT.includes('SetAccessRuleProtection($true, $false)'));
  // Per start: the top-level component folders are checked as well (owner by SID, no foreign allow entries, no links).
  for (const name of ['ai-runtime', 'ai-models', 'align-runtime', 'section-runtime']) assert.ok(SCRIPT.includes(`'${name}'`), name);
  for (const reason of ["'component-link'", "'component-owner'", "'component-shared'"]) assert.ok(SCRIPT.includes(reason), reason);
  assert.ok(SCRIPT.indexOf("'component-owner'") > SCRIPT.indexOf("'own-rule'"), 'after the folder itself');
  // Every successful path ends in an explicit ok verdict; errors print "error".
  assert.equal((SCRIPT.match(/Verdict 'ok'/g) || []).length, 1);
  assert.ok(SCRIPT.includes("'ELITESAND-ACL error '"));
});

test('no streaming-software process check remains', () => {
  const acl = require('../electron/ai-storage-acl');
  assert.equal(acl.assertStreamingSoftwareClosed, undefined);
  const fs = require('node:fs');
  const path = require('node:path');
  for (const file of ['electron/ai-storage-acl.js', 'electron/ai-storage-startup.js', 'electron/shell.js', 'electron/ai-storage-i18n.js']) {
    const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.ok(!/Get-Process|stream[a-z]*labs?\b|obs\(32/i.test(text), file);
  }
});

test('a verdict about an existing folder at the new name is final, not retried, and that folder is never deleted', async () => {
  const run = (stdout) => checkPrivateRoot('D:\\Elitesand-Pro-AI-0123456789ab', { ...base, create: true, execFileImpl: fakeExec(stdout) });
  assert.deepEqual(await run('ELITESAND-ACL unsafe exists\n'), { state: 'unsafe', reason: 'exists' });
  assert.deepEqual(await run('ELITESAND-ACL unsafe component-owner\n'), { state: 'unsafe', reason: 'component-owner' });
});
