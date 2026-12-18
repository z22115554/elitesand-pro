'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const AdmZip = require('adm-zip');

const { safeRemove } = require('../server/utils/safe-remove');
const {
  BACKUP_FORMAT_VERSION,
  inspectCurrentData,
  createBackupBuffer,
  inspectBackupBuffer,
} = require('../server/services/backup-archive');
const {
  ROLLBACK_PREFIX,
  stageRestore,
  getPendingRestoreStatus,
  cancelPendingRestore,
  ackPendingClientPrefs,
  applyPendingRestoreIfNeeded,
} = require('../server/services/backup-restore-apply');
const { createBackupRouter } = require('../server/routes/api/backup');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function seedSampleSourceData(dataDir) {
  // 1. state.json 同時包含白名單欄位與應被嚴格排除的機敏／即時欄位
  writeJson(path.join(dataDir, 'state.json'), {
    schemaVersion: 3,
    savedAt: 1700000000000,
    playlist: [
      {
        id: 'yt-abc12345678',
        entryId: 'entry-1',
        url: 'https://www.youtube.com/watch?v=abc12345678',
        videoId: 'abc12345678',
        title: '夜に駆ける',
        artist: 'YOASOBI',
        source: 'youtube',
        filename: 'abc12345678.mp3',
        vocalsFile: 'abc12345678-vocals.wav',
        instrumentalFile: 'abc12345678-inst.wav',
        separationStatus: 'ready',
        pitchShift: -2,
        playbackRate: 1.0,
      },
    ],
    style: 'cute',
    lyricSettings: {
      template: 'jizura',
      fontFamily: '"Noto Sans TC", sans-serif',
      lyricTemplateSettings: {
        classic: { fontFamily: 'GenJyuuGothic-Medium, sans-serif' },
      },
    },
    setlistLayout: 'minimal-board',
    setlistTemplateStyles: { 'minimal-board': { fontFamily: 'M PLUS Rounded 1c' } },
    twitchRequestSettings: { enabled: true, blacklist: ['badword'], secretToken: 'MUST_NOT_LEAK' },
    bgmSettings: { enabled: true, playing: true, volume: 0.35 },
    trackVolume: { 'yt-abc12345678': 82 },
    trackOffsets: { 'yt-abc12345678': -120 },
    oneTimeFixes: { jizuraNoLeftRight: true, debugIndicatorsOff: true },
    jizuraNoLeftRight: true,
    // 以下一律禁止進入備份：
    isPlaying: true,
    currentTime: 77.5,
    currentTrackIndex: 0,
    currentTrack: { id: 'yt-abc12345678' },
    playback: { currentTrackId: 'yt-abc12345678', playedEntryIds: ['entry-1'] },
    session: { active: true, startedAt: 1700000000000, songs: [{ id: 'yt-abc12345678' }] },
    sungHistory: [{ id: 'yt-abc12345678' }],
    audioDeviceId: 'hw-device-xyz',
    dualAudioStreamDevice: 'vb-cable-1',
    micLatencyMs: 65,
    obsWsPassword: 'SUPER_SECRET_OBS_PASSWORD',
    pinHash: 'sha256:SUPER_SECRET_PIN_HASH',
  });

  // 2. library.json + library-lyrics/
  writeJson(path.join(dataDir, 'library.json'), {
    schemaVersion: 2,
    entries: {
      'yt-abc12345678': {
        id: 'yt-abc12345678',
        url: 'https://www.youtube.com/watch?v=abc12345678',
        videoId: 'abc12345678',
        title: '夜に駆ける',
        artist: 'YOASOBI',
        source: 'youtube',
        filename: 'abc12345678.mp3',
        vocalsFile: 'abc12345678-vocals.wav',
        instrumentalFile: 'abc12345678-inst.wav',
        separationStatus: 'ready',
        pitchShift: -2,
        playbackRate: 1.05,
        lyricsType: 'krc',
        songKey: 'F minor',
        playCount: 5,
      },
      'local-001': {
        id: 'local-001',
        title: '原創伴奏 Demo',
        artist: 'My Band',
        source: 'local',
        filename: 'local-001.wav',
        originalName: 'demo-track.wav',
        lyricsType: 'lrc',
        playCount: 2,
      },
    },
  });
  writeJson(path.join(dataDir, 'library-lyrics', 'aaa111.json'), {
    id: 'yt-abc12345678',
    lyrics: '[00:01.00]沈むように溶けてゆくように',
    parsedLyrics: [{ time: 1000, text: '沈むように溶けてゆくように' }],
    manualLyrics: null,
  });

  // 3. 其他安全資料檔
  writeJson(path.join(dataDir, 'playlists.json'), {
    schemaVersion: 1,
    playlists: [{ id: 'pl-1', name: '歌回精選', trackIds: ['yt-abc12345678', 'local-001'] }],
  });
  writeJson(path.join(dataDir, 'bgm-playlist.json'), {
    schemaVersion: 1,
    trackIds: ['local-001'],
    updatedAt: 1700000000000,
  });
  writeJson(path.join(dataDir, 'song-notes.json'), {
    schemaVersion: 1,
    notes: { 'yt-abc12345678': { songNote: '副歌前換氣', lines: [{ time: 12000, text: '合成歌詞', note: '此句輕唱' }], updatedAt: 1700000000000 } },
  });
  writeJson(path.join(dataDir, 'song-keys.json'), { 'yt-abc12345678': { tonicPc: 5, mode: 'minor' } });
  writeJson(path.join(dataDir, 'practice-history.json'), { schemaVersion: 1, attempts: [{ trackId: 'yt-abc12345678', score: 92 }] });
  writeJson(path.join(dataDir, 'overlay-show-settings.json'), {
    schemaVersion: 1,
    settings: { enabled: true, donations: { enabled: true } },
  });
  writeJson(path.join(dataDir, 'player-mode.json'), {
    schemaVersion: 1,
    mode: 'live',
    requestMode: 'review',
    autoplay: true,
    playlists: [{ id: 'pm-1', url: 'https://www.youtube.com/playlist?list=PL12345', title: 'Lo-fi', entries: [] }],
    memory: { 'yt:abc12345678': { offsetMs: 150 } },
    queue: { items: [{ key: 'yt:abc12345678' }], index: 0 }, // 即時播放佇列不應匯出
  });

  // 4. 自訂圖片與客製模板
  fs.mkdirSync(path.join(dataDir, 'backgrounds'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'backgrounds', 'bg-1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));
  fs.mkdirSync(path.join(dataDir, 'alert-show'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'alert-show', 'girl.webp'), Buffer.from('RIFF0000WEBP', 'ascii'));
  fs.mkdirSync(path.join(dataDir, 'typewriter-stickers'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'typewriter-stickers', 's1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

  writeJson(path.join(dataDir, 'custom-templates', 'installed.json'), {
    version: 1,
    templates: { 'x-neon': { id: 'x-neon', rev: '0123456789abcdef', version: '1.0.0' } },
  });
  writeJson(path.join(dataDir, 'custom-templates', 'dev-mode.json'), {
    enabled: true,
    folder: 'C:\\secret-dev-machine\\my-template',
  });
  fs.mkdirSync(path.join(dataDir, 'custom-templates', 'packages', 'x-neon', '0123456789abcdef'), { recursive: true });
  fs.writeFileSync(
    path.join(dataDir, 'custom-templates', 'packages', 'x-neon', '0123456789abcdef', 'manifest.json'),
    JSON.stringify({ id: 'x-neon', version: '1.0.0' }),
    'utf8',
  );

  // 5. 植入大量嚴禁匯出的機敏／登入／本機檔
  writeJson(path.join(dataDir, 'twitch-auth.json'), { accessToken: 'SECRET_TWITCH_ACCESS_TOKEN', refreshToken: 'SECRET_TWITCH_REFRESH' });
  fs.writeFileSync(path.join(dataDir, 'nekolive-auth.sealed'), Buffer.from('SECRET_NEKOLIVE_SEALED_BLOB'));
  writeJson(path.join(dataDir, 'auth.json'), { pinHash: 'SECRET_AUTH_PIN_HASH' });
  writeJson(path.join(dataDir, 'device-access.json'), { sourceToken: 'SECRET_SOURCE_TOKEN', controllers: ['SECRET_CTRL'] });
  writeJson(path.join(dataDir, 'eula-acceptance.json'), { accepted: true, version: '2.4.0' });
  writeJson(path.join(dataDir, 'install-id.json'), { id: 'SECRET_INSTALL_ID' });
  writeJson(path.join(dataDir, 'song-request-relay.json'), { hostSecret: 'SECRET_RELAY_HOST_KEY' });
  writeJson(path.join(dataDir, 'twitch-history.json'), [{ user: 'viewer1' }]);
  writeJson(path.join(dataDir, 'twitch-requests.json'), [{ user: 'viewer2' }]);
  writeJson(path.join(dataDir, 'twitch-session.json'), { active: true });
  writeJson(path.join(dataDir, 'twitch-refund-retries.json'), []);
  writeJson(path.join(dataDir, 'usage-telemetry.json'), { enabled: true });
  writeJson(path.join(dataDir, '.session-marker'), { clean: true });
  writeJson(path.join(dataDir, 'import-temp-registry.json'), { files: [] });
}

test('匯出備份檔：包含白名單資料、字型與本機曲偵測，且嚴格不含任何憑證、機敏或即時狀態', () => {
  const srcDir = makeTempDir('elitesand-backup-src-');
  try {
    seedSampleSourceData(srcDir);

    const rawClientPrefs = {
      'vk-theme': 'light',
      'elitesand-ui-locale': 'ja',
      'elitesand.templateMemory.v1': '{"enabled":true}',
      'elitesand.templatePreviews': '0',
      'es-prompter-appearance': JSON.stringify({ fontFamily: 'Kiwi Maru' }),
      'elitesand-practice-prefs': JSON.stringify({ allowOctave: false, scoreMode: 'strict', micDeviceId: 'SECRET_MIC_ID' }),
      // 下列鍵絕不可進入備份：
      'es-pin': 'SECRET_CLIENT_PIN_9999',
      'elitesand-controller-token': 'SECRET_CONTROLLER_TOKEN',
      'vk-dual-audio-stream-device': 'SECRET_STREAM_DEVICE',
      'obs-ws-password': 'SECRET_OBS_WS_PW',
    };

    const summary = inspectCurrentData({ dataDir: srcDir, clientPrefs: rawClientPrefs });
    assert.equal(summary.songCount, 2);
    assert.equal(summary.lyricCount, 1);
    assert.equal(summary.savedPlaylistsCount, 1);
    assert.equal(summary.customTemplatesCount, 1);
    assert.equal(summary.localOnlyCount, 1);
    assert.ok(summary.fonts.includes('Noto Sans TC'));
    assert.ok(summary.fonts.includes('GenJyuuGothic-Medium'));
    assert.ok(summary.fonts.includes('M PLUS Rounded 1c'));
    assert.ok(summary.fonts.includes('Kiwi Maru'));

    const { buffer, filename, manifest } = createBackupBuffer({
      dataDir: srcDir,
      appVersion: '1.3.3',
      clientPrefs: rawClientPrefs,
    });
    assert.match(filename, /^elitesand-backup-\d{8}-\d{4}\.zip$/);
    assert.equal(manifest.formatVersion, BACKUP_FORMAT_VERSION);
    assert.equal(manifest.counts.songs, 2);
    assert.equal(manifest.counts.lyrics, 1);
    assert.equal(manifest.counts.customTemplates, 1);

    const zip = new AdmZip(buffer);
    const entryNames = zip.getEntries().map((e) => e.entryName);
    assert.ok(entryNames.includes('manifest.json'));
    assert.ok(entryNames.includes('data/state.json'));
    assert.ok(entryNames.includes('data/library.json'));
    assert.ok(entryNames.includes('data/library-lyrics/aaa111.json'));
    assert.ok(entryNames.includes('data/playlists.json'));
    assert.ok(entryNames.includes('data/bgm-playlist.json'));
    assert.ok(entryNames.includes('data/song-notes.json'));
    const backedUpSongNotes = JSON.parse(zip.readAsText('data/song-notes.json'));
    assert.equal(backedUpSongNotes.notes['yt-abc12345678'].songNote, '副歌前換氣');
    assert.deepEqual(backedUpSongNotes.notes['yt-abc12345678'].lines, [{ time: 12000, text: '合成歌詞', note: '此句輕唱' }]);
    assert.ok(entryNames.includes('data/song-keys.json'));
    assert.ok(entryNames.includes('data/practice-history.json'));
    assert.ok(entryNames.includes('data/overlay-show-settings.json'));
    assert.ok(entryNames.includes('data/player-mode.json'));
    assert.ok(entryNames.includes('data/backgrounds/bg-1.png'));
    assert.ok(entryNames.includes('data/alert-show/girl.webp'));
    assert.ok(entryNames.includes('data/typewriter-stickers/s1.png'));
    assert.ok(entryNames.includes('data/custom-templates/installed.json'));
    assert.ok(entryNames.includes('data/custom-templates/packages/x-neon/0123456789abcdef/manifest.json'));

    // 安全斷言：任何機敏／登入／本機檔名皆不可出現
    for (const forbidden of [
      'twitch-auth.json',
      'nekolive-auth.sealed',
      'auth.json',
      'device-access.json',
      'eula-acceptance.json',
      'install-id.json',
      'song-request-relay.json',
      'twitch-history.json',
      'twitch-requests.json',
      'twitch-session.json',
      'twitch-refund-retries.json',
      'usage-telemetry.json',
      '.session-marker',
      'import-temp-registry.json',
      'custom-templates/dev-mode.json',
    ]) {
      assert.ok(!entryNames.some((n) => n.endsWith(forbidden)), `備份檔絕不可包含 ${forbidden}`);
    }

    // 掃描所有 ZIP 條目內容：任何機敏字串皆不可外洩
    const allContents = zip.getEntries().map((e) => e.getData().toString('utf8')).join('\n');
    for (const secret of [
      'SECRET_TWITCH_ACCESS_TOKEN',
      'SECRET_TWITCH_REFRESH',
      'SECRET_NEKOLIVE_SEALED_BLOB',
      'SECRET_AUTH_PIN_HASH',
      'SECRET_SOURCE_TOKEN',
      'SECRET_CTRL',
      'SECRET_INSTALL_ID',
      'SECRET_RELAY_HOST_KEY',
      'SUPER_SECRET_OBS_PASSWORD',
      'SUPER_SECRET_PIN_HASH',
      'MUST_NOT_LEAK',
      'SECRET_CLIENT_PIN_9999',
      'SECRET_CONTROLLER_TOKEN',
      'SECRET_STREAM_DEVICE',
      'SECRET_OBS_WS_PW',
      'SECRET_MIC_ID',
      'secret-dev-machine',
    ]) {
      assert.ok(!allContents.includes(secret), `備份內容絕不可包含機敏值：${secret}`);
    }

    // state.json 檢查：保留白名單欄位，不含即時狀態與硬體裝置，保留一次性遷移旗標
    const exportedState = JSON.parse(zip.readAsText('data/state.json'));
    assert.equal(exportedState.isPlaying, undefined);
    assert.equal(exportedState.currentTime, undefined);
    assert.equal(exportedState.currentTrackIndex, undefined);
    assert.equal(exportedState.playback, undefined);
    assert.equal(exportedState.session, undefined);
    assert.equal(exportedState.sungHistory, undefined);
    assert.equal(exportedState.audioDeviceId, undefined);
    assert.equal(exportedState.dualAudioStreamDevice, undefined);
    assert.equal(exportedState.micLatencyMs, undefined);
    assert.equal(exportedState.obsWsPassword, undefined);
    assert.equal(exportedState.pinHash, undefined);
    assert.equal(exportedState.bgmSettings.playing, false);
    assert.equal(exportedState.bgmSettings.enabled, true);
    assert.equal(exportedState.oneTimeFixes.jizuraNoLeftRight, true);
    assert.equal(exportedState.jizuraNoLeftRight, true);
    assert.equal(exportedState.playlist[0].vocalsFile, null);
    assert.equal(exportedState.playlist[0].instrumentalFile, null);
    assert.equal(exportedState.playlist[0].separationStatus, 'none');

    // library.json 檢查：分離軌已清除，metadata 完整保留
    const exportedLib = JSON.parse(zip.readAsText('data/library.json'));
    assert.equal(exportedLib.entries['yt-abc12345678'].vocalsFile, null);
    assert.equal(exportedLib.entries['yt-abc12345678'].instrumentalFile, null);
    assert.equal(exportedLib.entries['yt-abc12345678'].separationStatus, 'none');
    assert.equal(exportedLib.entries['yt-abc12345678'].pitchShift, -2);
    assert.equal(exportedLib.entries['yt-abc12345678'].songKey, 'F minor');

    // player-mode.json 檢查：不含 queue 即時播放佇列
    const exportedPlayer = JSON.parse(zip.readAsText('data/player-mode.json'));
    assert.equal(exportedPlayer.queue, undefined);
    assert.equal(exportedPlayer.playlists.length, 1);
    assert.equal(exportedPlayer.memory['yt:abc12345678'].offsetMs, 150);

    // clientPrefs 檢查
    assert.equal(manifest.clientPrefs['vk-theme'], 'light');
    assert.equal(manifest.clientPrefs['es-pin'], undefined);
    assert.deepEqual(JSON.parse(manifest.clientPrefs['elitesand-practice-prefs']), {
      allowOctave: false,
      scoreMode: 'strict',
    });
  } finally {
    safeRemove(srcDir);
  }
});

test('安全驗證：拒絕 zip-slip 路徑穿越、未來格式版本、禁止檔案與缺少 manifest', () => {
  // 1. zip-slip 路徑穿越（adm-zip addFile 會正規化名稱，需直接設定 entryName 模擬惡意 ZIP）
  const slipZip = new AdmZip();
  slipZip.addFile('manifest.json', Buffer.from(JSON.stringify({ formatVersion: 1, app: 'elitesand-pro', appVersion: '1.3.3' })));
  slipZip.addFile('placeholder.txt', Buffer.from('pwned'));
  slipZip.getEntries()[1].entryName = '../../evil.txt';
  const slipRes = inspectBackupBuffer(slipZip.toBuffer(), { currentAppVersion: '1.3.3' });
  assert.equal(slipRes.ok, false);
  assert.ok(['PATH_TRAVERSAL', 'UNSAFE_PATH'].includes(slipRes.code));

  // 2. 未來 formatVersion: 999
  const futureZip = new AdmZip();
  futureZip.addFile('manifest.json', Buffer.from(JSON.stringify({ formatVersion: 999, app: 'elitesand-pro', appVersion: '9.0.0' })));
  const futureRes = inspectBackupBuffer(futureZip.toBuffer(), { currentAppVersion: '1.3.3' });
  assert.equal(futureRes.ok, false);
  assert.equal(futureRes.code, 'UNSUPPORTED_FORMAT_VERSION');

  // 3. 嘗試夾帶機敏憑證檔
  const authZip = new AdmZip();
  authZip.addFile('manifest.json', Buffer.from(JSON.stringify({ formatVersion: 1, app: 'elitesand-pro', appVersion: '1.3.3' })));
  authZip.addFile('data/twitch-auth.json', Buffer.from('{"accessToken":"evil"}'));
  const authRes = inspectBackupBuffer(authZip.toBuffer(), { currentAppVersion: '1.3.3' });
  assert.equal(authRes.ok, false);
  assert.equal(authRes.code, 'FORBIDDEN_ENTRY');

  // 4. 缺少 manifest.json
  const noManifestZip = new AdmZip();
  noManifestZip.addFile('data/state.json', Buffer.from('{}'));
  const noManifestRes = inspectBackupBuffer(noManifestZip.toBuffer(), { currentAppVersion: '1.3.3' });
  assert.equal(noManifestRes.ok, false);
  assert.equal(noManifestRes.code, 'MISSING_MANIFEST');

  // 5. 較新 appVersion 但相同 formatVersion → 允許但帶警告
  const newerAppZip = new AdmZip();
  newerAppZip.addFile('manifest.json', Buffer.from(JSON.stringify({ formatVersion: 1, app: 'elitesand-pro', appVersion: '2.5.0', counts: {} })));
  const newerAppRes = inspectBackupBuffer(newerAppZip.toBuffer(), { currentAppVersion: '1.3.3' });
  assert.equal(newerAppRes.ok, true);
  assert.equal(newerAppRes.newerAppVersion, true);
  assert.ok(newerAppRes.warnings.some((w) => w.code === 'NEWER_APP_VERSION'));
});

test('完整排程 → 啟動前套用還原往返：保留目標機機敏檔、建立回滾備份、寫入結果與待套用偏好', () => {
  const srcDir = makeTempDir('elitesand-backup-roundtrip-src-');
  const dstDir = makeTempDir('elitesand-backup-roundtrip-dst-');
  try {
    seedSampleSourceData(srcDir);
    const { buffer } = createBackupBuffer({
      dataDir: srcDir,
      appVersion: '1.3.3',
      clientPrefs: { 'vk-theme': 'light', 'elitesand-ui-locale': 'en' },
    });

    // 在目標電腦先建立既有資料與不可被覆寫的機敏檔案
    writeJson(path.join(dstDir, 'state.json'), { schemaVersion: 3, style: 'old-style', playlist: [] });
    writeJson(path.join(dstDir, 'twitch-auth.json'), { accessToken: 'TARGET_MACHINE_TWITCH_TOKEN' });
    fs.writeFileSync(path.join(dstDir, 'nekolive-auth.sealed'), Buffer.from('TARGET_NEKOLIVE_SEALED'));
    writeJson(path.join(dstDir, 'eula-acceptance.json'), { accepted: true, targetOnly: true });
    writeJson(path.join(dstDir, 'device-access.json'), { sourceToken: 'TARGET_SOURCE_TOKEN' });
    writeJson(path.join(dstDir, 'custom-templates', 'dev-mode.json'), { enabled: true, folder: 'D:\\target-dev' });

    // 步驟 1：排程還原
    const staged = stageRestore({ dataDir: dstDir, buffer, currentAppVersion: '1.3.3' });
    assert.equal(staged.ok, true);
    assert.equal(staged.requiresRestart, true);

    const statusBefore = getPendingRestoreStatus({ dataDir: dstDir });
    assert.equal(statusBefore.pending, true);
    assert.equal(statusBefore.plan.sourceAppVersion, '1.3.3');

    // 執行中不覆寫目標資料
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'state.json'), 'utf8')).style, 'old-style');

    // 步驟 2：啟動前套用
    const applied = applyPendingRestoreIfNeeded({ dataDir: dstDir, appVersion: '1.3.3' });
    assert.equal(applied.applied, true);
    assert.equal(applied.ok, true);
    assert.equal(applied.counts.songs, 2);
    assert.equal(applied.counts.lyrics, 1);

    // 驗證還原後的資料完整落地
    const restoredState = JSON.parse(fs.readFileSync(path.join(dstDir, 'state.json'), 'utf8'));
    assert.equal(restoredState.style, 'cute');
    assert.equal(restoredState.playlist.length, 1);
    assert.equal(restoredState.trackVolume['yt-abc12345678'], 82);
    assert.equal(fs.existsSync(path.join(dstDir, 'library-lyrics', 'aaa111.json')), true);
    assert.equal(fs.existsSync(path.join(dstDir, 'playlists.json')), true);
    const restoredSongNotes = JSON.parse(fs.readFileSync(path.join(dstDir, 'song-notes.json'), 'utf8'));
    assert.equal(restoredSongNotes.notes['yt-abc12345678'].songNote, '副歌前換氣');
    assert.deepEqual(restoredSongNotes.notes['yt-abc12345678'].lines, [{ time: 12000, text: '合成歌詞', note: '此句輕唱' }]);
    assert.equal(fs.existsSync(path.join(dstDir, 'backgrounds', 'bg-1.png')), true);
    assert.equal(fs.existsSync(path.join(dstDir, 'alert-show', 'girl.webp')), true);
    assert.equal(fs.existsSync(path.join(dstDir, 'custom-templates', 'installed.json')), true);
    assert.equal(fs.existsSync(path.join(dstDir, 'custom-templates', 'packages', 'x-neon', '0123456789abcdef', 'manifest.json')), true);

    // 驗證目標機機敏與本機檔完全未動
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'twitch-auth.json'), 'utf8')).accessToken, 'TARGET_MACHINE_TWITCH_TOKEN');
    assert.equal(fs.readFileSync(path.join(dstDir, 'nekolive-auth.sealed'), 'utf8'), 'TARGET_NEKOLIVE_SEALED');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'eula-acceptance.json'), 'utf8')).targetOnly, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'device-access.json'), 'utf8')).sourceToken, 'TARGET_SOURCE_TOKEN');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'custom-templates', 'dev-mode.json'), 'utf8')).folder, 'D:\\target-dev');

    // 驗證回滾備份已建立且不含機敏檔
    const rollbackFolders = fs.readdirSync(dstDir).filter((n) => n.startsWith(ROLLBACK_PREFIX));
    assert.equal(rollbackFolders.length, 1);
    const rollbackPath = path.join(dstDir, rollbackFolders[0]);
    assert.equal(JSON.parse(fs.readFileSync(path.join(rollbackPath, 'state.json'), 'utf8')).style, 'old-style');
    assert.equal(fs.existsSync(path.join(rollbackPath, 'twitch-auth.json')), false);

    // 驗證 pending 目錄已清理，且寫入 pendingClientPrefs 與 lastRestoreResult
    const statusAfter = getPendingRestoreStatus({ dataDir: dstDir });
    assert.equal(statusAfter.pending, false);
    assert.equal(statusAfter.pendingClientPrefs.prefs['vk-theme'], 'light');
    assert.equal(statusAfter.lastResult.ok, true);
    assert.equal(statusAfter.lastResult.localOnlyCount, 1);

    // ack 後清除 pendingClientPrefs
    ackPendingClientPrefs({ dataDir: dstDir });
    assert.equal(getPendingRestoreStatus({ dataDir: dstDir }).pendingClientPrefs, null);

    // 連續套用 3 次以上時，回滾備份最多保留 2 份
    for (let i = 0; i < 3; i++) {
      stageRestore({ dataDir: dstDir, buffer, currentAppVersion: '1.3.3' });
      applyPendingRestoreIfNeeded({ dataDir: dstDir, appVersion: '1.3.3', now: new Date(Date.now() + (i + 1) * 2000) });
    }
    const afterMany = fs.readdirSync(dstDir).filter((n) => n.startsWith(ROLLBACK_PREFIX));
    assert.ok(afterMany.length <= 2, `回滾備份最多保留 2 份，實際 ${afterMany.length}`);
  } finally {
    safeRemove(srcDir);
    safeRemove(dstDir);
  }
});

test('套用中途失敗時自動回滾原資料且不阻塞下次啟動', () => {
  const srcDir = makeTempDir('elitesand-backup-fail-src-');
  const dstDir = makeTempDir('elitesand-backup-fail-dst-');
  try {
    seedSampleSourceData(srcDir);
    const { buffer } = createBackupBuffer({ dataDir: srcDir, appVersion: '1.3.3' });

    writeJson(path.join(dstDir, 'state.json'), { schemaVersion: 3, style: 'preserve-me', playlist: [] });
    writeJson(path.join(dstDir, 'twitch-auth.json'), { accessToken: 'KEEP_ME' });

    stageRestore({ dataDir: dstDir, buffer, currentAppVersion: '1.3.3' });
    const outcome = applyPendingRestoreIfNeeded({
      dataDir: dstDir,
      appVersion: '1.3.3',
      _beforeWriteHook: (rel) => {
        if (rel === 'library.json') throw new Error('模擬磁碟寫入失敗');
      },
    });
    assert.equal(outcome.applied, true);
    assert.equal(outcome.ok, false);
    assert.equal(outcome.rolledBack, true);

    // 原本的 state.json 與 twitch-auth.json 都完好無缺
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'state.json'), 'utf8')).style, 'preserve-me');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dstDir, 'twitch-auth.json'), 'utf8')).accessToken, 'KEEP_ME');
    // pending 已清理，下次啟動不會重複卡住
    assert.equal(getPendingRestoreStatus({ dataDir: dstDir }).pending, false);
  } finally {
    safeRemove(srcDir);
    safeRemove(dstDir);
  }
});

test('取消還原遇到占用或讀取受阻，不誤報已取消；解除後可重試且不再套用', () => {
  const dataDir = makeTempDir('backup-cancel-');
  try {
    const file = path.join(dataDir, 'state.json');
    writeJson(file, { schemaVersion: 3, playlist: [], style: 'source' });
    const { buffer } = createBackupBuffer({ dataDir, appVersion: '1.3.3' });
    writeJson(file, { schemaVersion: 3, playlist: [], style: 'target' });
    const before = fs.readFileSync(file);
    assert.equal(stageRestore({ dataDir, buffer, currentAppVersion: '1.3.3' }).ok, true);
    const denied = () => { throw Object.assign(new Error('access denied'), { code: 'EACCES' }); };
    const locked = { ...fs, unlinkSync: denied };
    const unreadable = { ...fs, lstatSync: denied, existsSync: () => false };
    for (const fsImpl of [locked, unreadable]) {
      assert.throws(() => cancelPendingRestore({ dataDir, fsImpl }), /無法確認已移除換機還原排程/);
      assert.equal(getPendingRestoreStatus({ dataDir }).pending, true);
    }
    assert.deepEqual(cancelPendingRestore({ dataDir }), { ok: true, cancelled: true });
    assert.deepEqual(cancelPendingRestore({ dataDir }), { ok: true, cancelled: false });
    assert.equal(applyPendingRestoreIfNeeded({ dataDir, appVersion: '1.3.3' }).applied, false);
    assert.deepEqual(fs.readFileSync(file), before);
  } finally {
    safeRemove(dataDir);
  }
});

test('取消排程後只剩計畫檔或備份檔，確認缺少另一項即可，不會套用', () => {
  const dataDir = makeTempDir('backup-partial-');
  try {
    writeJson(path.join(dataDir, 'state.json'), { schemaVersion: 3, playlist: [] });
    const { buffer } = createBackupBuffer({ dataDir, appVersion: '1.3.3' });
    for (const held of ['plan.json', 'archive.zip']) {
      assert.equal(stageRestore({ dataDir, buffer, currentAppVersion: '1.3.3' }).ok, true);
      const fsImpl = { ...fs, unlinkSync(file) {
        if (path.basename(file) === held) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
        fs.unlinkSync(file);
      } };
      assert.equal(cancelPendingRestore({ dataDir, fsImpl }).ok, true);
      assert.equal(getPendingRestoreStatus({ dataDir }).pending, false);
      assert.equal(applyPendingRestoreIfNeeded({ dataDir, appVersion: '1.3.3' }).applied, false);
      assert.equal(cancelPendingRestore({ dataDir }).cancelled, true);
      assert.equal(cancelPendingRestore({ dataDir }).cancelled, false);
    }
  } finally {
    safeRemove(dataDir);
  }
});

test('HTTP API：播放中封鎖 stage-restore (409 stop_playback_first)、停止後允許排程與取消', async () => {
  const dataDir = makeTempDir('elitesand-backup-api-');
  let playing = true;
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createBackupRouter({
    dataDir,
    appVersion: '1.3.3',
    requirePin: (_req, _res, next) => next(),
    isPlaybackActive: () => playing,
  }));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    seedSampleSourceData(dataDir);

    // 1. status
    const stRes = await fetch(`${base}/api/backup/status`);
    assert.equal(stRes.status, 200);
    const stJson = await stRes.json();
    assert.equal(stJson.ok, true);
    assert.equal(stJson.summary.songCount, 2);
    assert.equal(stJson.pendingRestore, null);

    // 2. export
    const expRes = await fetch(`${base}/api/backup/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientPrefs: { 'vk-theme': 'dark', 'es-pin': '9999' } }),
    });
    assert.equal(expRes.status, 200);
    assert.match(expRes.headers.get('content-disposition') || '', /elitesand-backup-\d{8}-\d{4}\.zip/);
    const zipBuf = Buffer.from(await expRes.arrayBuffer());
    assert.ok(zipBuf.length > 50);

    // 3. inspect
    const inspRes = await fetch(`${base}/api/backup/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: zipBuf,
    });
    assert.equal(inspRes.status, 200);
    const inspJson = await inspRes.json();
    assert.equal(inspJson.ok, true);
    assert.equal(inspJson.preview.counts.songs, 2);

    // 4. 播放中 stage-restore 必須回 409 stop_playback_first
    playing = true;
    const blockedRes = await fetch(`${base}/api/backup/stage-restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: zipBuf,
    });
    assert.equal(blockedRes.status, 409);
    const blockedJson = await blockedRes.json();
    assert.equal(blockedJson.code, 'stop_playback_first');

    // 5. 停止播放後允許 stage-restore
    playing = false;
    const okRes = await fetch(`${base}/api/backup/stage-restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: zipBuf,
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.requiresRestart, true);

    // 6. cancel-restore
    const cancelRes = await fetch(`${base}/api/backup/cancel-restore`, { method: 'POST' });
    assert.equal(cancelRes.status, 200);
    const cancelJson = await cancelRes.json();
    assert.equal(cancelJson.ok, true);
    assert.equal(cancelJson.cancelled, true);
    assert.equal(getPendingRestoreStatus({ dataDir }).pending, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    safeRemove(dataDir);
  }
});

test('匯出前在換機卡上提醒 ZIP 未加密、含筆記且不宜附在回報，並提供五語', () => {
  const indexHtml = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const card = indexHtml.match(/<section class="card" id="machine-backup-card"[\s\S]*?<\/section>/)?.[0];
  assert.ok(card);
  assert.match(card, /id="backup-export-privacy-note" data-i18n="backup\.exportPrivacy">[^<]*未加密[^<]*歌曲筆記[^<]*問題回報附件/);
  assert.match(card, /id="backup-export-btn"[^>]*aria-describedby="backup-export-privacy-note"/);
  const i18n = require('../public/js/i18n');
  const texts = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'].map((locale) => i18n.catalogs[locale]?.['backup.exportPrivacy']);
  assert.equal(new Set(texts).size, 5);
  assert.ok(texts.every((text) => typeof text === 'string' && text !== 'backup.exportPrivacy'));
});

test('結構契約：啟動順序、PIN 保護、NEW 標記與無 emoji 規範皆符合專案鐵則', () => {
  const root = path.join(__dirname, '..');
  const serverIndex = fs.readFileSync(path.join(root, 'server', 'index.js'), 'utf8');
  const shellSource = fs.readFileSync(path.join(root, 'electron', 'shell.js'), 'utf8');
  const backupApi = fs.readFileSync(path.join(root, 'server', 'routes', 'api', 'backup.js'), 'utf8');
  const backupUi = fs.readFileSync(path.join(root, 'public', 'js', 'app-settings-backup.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const newBadges = fs.readFileSync(path.join(root, 'public', 'js', 'new-badges.js'), 'utf8');
  const settingsSlim = fs.readFileSync(path.join(root, 'public', 'js', 'settings-slim.js'), 'utf8');

  // 啟動前套用必須早於 customTemplates / stateStore / socketHandler
  const applyPos = serverIndex.indexOf('applyPendingRestoreIfNeeded');
  const customTplPos = serverIndex.indexOf("require('./services/custom-template-store')");
  const socketPos = serverIndex.indexOf("require('./routes/socket-handler')");
  assert.ok(applyPos > 0 && applyPos < customTplPos && applyPos < socketPos, 'server/index.js 必須在載入資料模組之前執行 applyPendingRestoreIfNeeded');

  // Electron shell 必須在 startServer() 之前執行 applyPendingRestoreIfNeeded
  const shellApplyPos = shellSource.indexOf('applyPendingRestoreIfNeeded');
  const shellStartServerPos = shellSource.indexOf('startServer();', shellApplyPos);
  assert.ok(shellApplyPos > 0 && shellStartServerPos > shellApplyPos, 'electron/shell.js 必須在 startServer() 之前執行 applyPendingRestoreIfNeeded');

  // 每條 backup HTTP 路由皆需掛 requirePin
  const routes = [...backupApi.matchAll(/router\.(get|post)\('([^']+)',\s*([^,]+)/g)];
  assert.ok(routes.length >= 6);
  for (const [, method, routePath, firstArg] of routes) {
    assert.equal(firstArg.trim(), 'requirePin', `${method.toUpperCase()} ${routePath} 必須掛 requirePin`);
  }

  // 前端必須使用 PinAuth.fetchWithPin、卡片標記 NEW、無 emoji
  assert.ok(backupUi.includes('PinAuth.fetchWithPin'));
  assert.ok(indexHtml.includes('id="machine-backup-card"') && indexHtml.includes('data-new-feature="machine-backup"'));
  assert.ok(indexHtml.includes('/js/app-settings-backup.js'));
  assert.ok(newBadges.includes("'machine-backup':"));
  assert.ok(settingsSlim.includes("'machine-backup-card'"));

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  assert.equal(emojiRe.test(backupUi), false, 'app-settings-backup.js 不可包含 emoji');
  const cardBlock = indexHtml.slice(indexHtml.indexOf('id="machine-backup-card"'), indexHtml.indexOf('id="app-update-card"'));
  assert.equal(emojiRe.test(cardBlock), false, '換機備份卡片 HTML 不可包含 emoji');
});

function backupPreviewPanel() {
  const handlers = new Map();
  const visible = new Map();
  const notifications = [];
  const pending = new Map();
  const submissions = [];
  const dialogs = [];
  let resolveConfirmation;
  const mkEl = (id) => ({
    id, hidden: true, disabled: false, value: '', textContent: '',
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(event, fn) { handlers.set(id + ':' + event, fn); },
  });
  const get = (id) => {
    if (!visible.has(id)) visible.set(id, mkEl(id));
    return visible.get(id);
  };
  const fetch = async (url, options) => {
    if (url.endsWith('/inspect')) return new Promise((resolve) => pending.set(options.body, resolve));
    if (url.endsWith('/stage-restore')) {
      submissions.push(options.body);
      return { ok: true, json: async () => ({ ok: true }) };
    }
    return { ok: true, json: async () => ({ ok: true }) };
  };
  const script = fs.readFileSync(path.join(__dirname, '../public/js/app-settings-backup.js'), 'utf8');
  require('node:vm').runInNewContext(script, {
    window: {
      AppShared: { showToast: (text) => notifications.push(text) },
      DangerConfirm: { request: (args) => {
        dialogs.push(args.summary);
        return new Promise((resolve) => { resolveConfirmation = resolve; });
      } },
    },
    document: { getElementById: get, readyState: 'loading', addEventListener() {} },
    fetch,
  });
  const flush = () => new Promise(setImmediate);
  return {
    visible: get, notifications, submissions, dialogs,
    startConfirm() { return handlers.get('backup-preview-stage-btn:click')(); },
    accept() { resolveConfirmation(true); },
    async choose(name) {
      handlers.get('backup-restore-input:change')({ target: { files: [{ arrayBuffer: async () => name }] } });
      await flush();
    },
    async reply(name, version) {
      const ok = Boolean(version);
      pending.get(name)({
        ok, json: async () => ok
          ? { ok, preview: { appVersion: version, counts: { songs: version === '1.3.4' ? 3 : 1 } } }
          : { ok, error: 'fixture read failure' },
      });
      await flush();
    },
  };
}

test('換機備份預覽保留最後選取檔案，舊回覆或失敗不覆蓋', async () => {
  const ui = backupPreviewPanel();
  await ui.choose('early');
  await ui.choose('late');
  await ui.reply('late', '1.3.4');
  await ui.reply('early', '1.3.3');
  assert.match(ui.visible('backup-preview-meta').textContent, /1\.3\.4/);
  assert.match(ui.visible('backup-preview-counts').textContent, /歌曲 3 首/);

  await ui.choose('old-error');
  await ui.choose('new-ok');
  await ui.reply('new-ok', '1.3.4');
  await ui.reply('old-error', null);
  assert.deepEqual(ui.notifications, []);
  assert.equal(ui.visible('backup-status-msg').textContent, '');
});

test('換機備份確認屬於當時預覽；切檔須重新確認', async () => {
  const ui = backupPreviewPanel();
  await ui.choose('old');
  await ui.reply('old', '1.3.3');
  const previous = ui.startConfirm();
  await ui.choose('new');
  await ui.reply('new', '1.3.4');
  ui.accept();
  await previous;
  assert.deepEqual(ui.submissions, []);

  const current = ui.startConfirm();
  assert.match(ui.dialogs.at(-1), /1\.3\.4/);
  ui.accept();
  await current;
  assert.deepEqual(ui.submissions, ['new']);
});

function createBackupStatusPanel({ writes = new Map(), quickTemplates = false, blockedKeys = new Set() } = {}) {
  const vm = require('node:vm');
  const nodes = new Map();
  const pending = [];
  const toasts = [];
  const bus = new EventTarget();
  bus.AppShared = { showToast(message) { toasts.push(message); } };
  bus.LyricTemplates = { available: () => ['classic', 'pulse', 'facet'], current: () => null };
  const localStorage = {
    setItem(key, value) {
      if (blockedKeys.has(key)) throw new Error('storage disabled');
      writes.set(key, value);
    },
    getItem: (key) => writes.get(key),
    removeItem: (key) => writes.delete(key),
  };
  let onAuth;
  const mockNode = (id) => {
    if (!nodes.has(id)) nodes.set(id, {
      hidden: true, disabled: false, textContent: '',
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(name, listener) { this[name] = listener; },
    });
    return nodes.get(id);
  };
  const ui = fs.readFileSync(path.join(__dirname, '../public/js/app-settings-backup.js'), 'utf8');
  const ctx = vm.createContext({
    document: { readyState: 'complete', getElementById: mockNode },
    window: bus,
    SocketClient: { on(name, callback) { if (name === 'auth:ok') onAuth = callback; } },
    CustomEvent,
    localStorage,
    fetch(route, options) {
      return new Promise((resolve) => pending.push({
        route, options, respond: (body) => resolve({ ok: true, json: async () => ({ ok: true, ...body }) }),
      }));
    },
  });
  vm.runInContext(ui, ctx);
  if (quickTemplates) {
    ctx.document = {
      ...ctx.document,
      getElementById: (id) => id === 'template-memory-toggle' ? mockNode(id) : null,
    };
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/quick-templates.js'), 'utf8'), ctx);
  }
  function respond(route, body) {
    const i = pending.findIndex((req) => req.route === '/api/backup/' + route);
    assert.notEqual(i, -1, route);
    pending.splice(i, 1)[0].respond(body);
  }
  const tick = () => new Promise(setImmediate);
  return { node: mockNode, pending, reauth: onAuth, respond, tick, toasts, writes, templates: bus.QuickTemplates };
}

test('取消未確認時保留同頁重試：晚到的舊排程或無權讀取時的空快照都不提示重啟', async () => {
  const f = createBackupStatusPanel();
  const plan = { sourceAppVersion: '1.3.3' };
  const warning = '目前無法確認已取消。重新啟動前，請先排除檔案占用或權限問題，再按一次取消。';
  const catalogs = require('../public/js/i18n').catalogs;
  const texts = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'].map((locale) => catalogs[locale]['backup.cancelUnconfirmed']);
  assert.equal(texts[0], warning);
  assert.equal(new Set(texts).size, 5);
  assert.ok(texts.every((text) => typeof text === 'string' && text.trim()));
  const restart = f.node('backup-restart-btn');
  const cancel = f.node('backup-cancel-pending-btn');
  f.respond('status', { pendingRestore: plan });
  await f.tick();
  restart.hidden = false;
  const stale = f.reauth();
  const first = cancel.click();
  f.respond('cancel-restore', { ok: false, code: 'BACKUP_CANCEL_FAILED', error: '舊版錯誤' });
  await first;
  assert.equal(f.toasts.at(-1), warning);
  f.respond('status', { pendingRestore: plan });
  await stale;
  assert.equal(f.node('backup-pending-text').textContent, warning);
  const check = f.reauth();
  f.respond('status', { pendingRestore: null });
  await check;
  assert.equal(f.node('backup-pending-box').hidden, false);
  assert.equal(f.node('backup-pending-text').textContent, warning);
  assert.equal(restart.hidden, true);
  assert.equal(cancel.disabled, false);
  const retry = cancel.click();
  f.respond('cancel-restore', { cancelled: true });
  await f.tick();
  f.respond('status', { pendingRestore: null });
  await retry;
  assert.equal(f.node('backup-pending-box').hidden, true);
});

test('其他拒絕取消原因保留原提示，不誤導為檔案占用', async () => {
  const f = createBackupStatusPanel();
  f.respond('status', { pendingRestore: { sourceAppVersion: '1.3.3' } });
  await f.tick();
  const before = f.node('backup-pending-text').textContent;
  const cancel = f.node('backup-cancel-pending-btn').click();
  f.respond('cancel-restore', { ok: false, code: 'LOCAL_DESKTOP_REQUIRED', error: '只能在本機操作' });
  await cancel;
  assert.equal(f.toasts.at(-1), '只能在本機操作');
  assert.equal(f.node('backup-pending-text').textContent, before);
});

test('a delayed backup status does not bring back a restore plan that was just cancelled', async () => {
  const f = createBackupStatusPanel();
  const plan = { sourceAppVersion: '1.3.3' };
  f.respond('status', { pendingRestore: plan });
  await f.tick();
  assert.equal(f.node('backup-pending-box').hidden, false);

  const stale = f.reauth(); // takes its snapshot before the cancellation
  const oldStatus = f.pending.shift();
  const cancelling = f.node('backup-cancel-pending-btn').click();
  f.respond('cancel-restore', {});
  await f.tick();
  f.respond('status', { pendingRestore: null, summary: { songCount: 2 } });
  await cancelling;
  assert.equal(f.node('backup-pending-box').hidden, true);

  oldStatus.respond({ pendingRestore: plan, summary: { songCount: 1 }, pendingClientPrefs: { prefs: { 'vk-theme': 'dark' } } });
  await f.tick();
  // If a stale response tries to acknowledge preferences, allow it to finish so assertions can detect the overwrite.
  if (f.pending.some(x => x.route.endsWith('/ack-client-prefs'))) f.respond('ack-client-prefs', {});
  await stale;
  assert.equal(f.node('backup-pending-box').hidden, true);
  assert.match(f.node('backup-current-summary').textContent, /歌曲 2 首/);
  assert.equal(f.writes.has('vk-theme'), false);
});

test('backup status resumed after the preference acknowledge cannot restore an older result notice', async () => {
  const f = createBackupStatusPanel();
  f.respond('status', { pendingClientPrefs: { prefs: { 'vk-volume': '0.4' } }, lastRestoreResult: { ok: true, appliedAt: '2026-01-01T00:00:00Z', counts: { songs: 1 } } });
  await f.tick();
  assert.equal(f.writes.get('vk-volume'), '0.4');
  const current = f.reauth();
  f.respond('status', { lastRestoreResult: null });
  await current;
  f.respond('ack-client-prefs', {});
  await f.tick();
  assert.equal(f.node('backup-last-result-box').hidden, true);
  assert.equal(f.toasts.length, 0);
});

<<<<<<< HEAD

const QUICK_SLOTS = 'elitesand.quickTemplates.v1';
const TEMPLATE_MEMORY = 'elitesand.templateMemory.v1';
const restoredTemplates = {
  appliedAt: '2026-01-01T00:00:00Z',
  prefs: {
    [QUICK_SLOTS]: JSON.stringify({ version: 1, slots: ['classic', 'pulse'] }),
    [TEMPLATE_MEMORY]: JSON.stringify({ enabled: true, base: 'pulse' }),
  },
};

test('換機還原後快捷模板即時可用，先編輯第一槽也保留第二槽；舊 ACK 重試不覆蓋', async () => {
  const f = createBackupStatusPanel({ quickTemplates: true });
  assert.deepEqual(Array.from(f.templates.slots()), ['', '', '', '', '']);
  f.respond('status', { pendingClientPrefs: restoredTemplates });
  await f.tick();
  assert.deepEqual(Array.from(f.templates.slots()), ['classic', 'pulse']);
  assert.equal(f.node('template-memory-toggle').checked, true);
  f.templates.setSlot(0, 'facet');
  assert.deepEqual(JSON.parse(f.writes.get(QUICK_SLOTS)).slots, ['facet', 'pulse']);

  // 第一個 ACK 尚未完成，另一個面板已取到同一份待套用設定。
  const sibling = createBackupStatusPanel({ quickTemplates: true, writes: f.writes });
  sibling.respond('status', { pendingClientPrefs: restoredTemplates });
  await sibling.tick();
  assert.deepEqual(Array.from(sibling.templates.slots()), ['facet', 'pulse']);
  assert.deepEqual(JSON.parse(sibling.writes.get(QUICK_SLOTS)).slots, ['facet', 'pulse']);
  f.respond('ack-client-prefs', {});
  sibling.respond('ack-client-prefs', {});
});

test('換機還原備份沒有快捷模板鍵時保留目標面板的槽位與記憶設定', async () => {
  const initial = new Map([
    [QUICK_SLOTS, JSON.stringify({ version: 1, slots: ['facet', 'pulse'] })],
    [TEMPLATE_MEMORY, JSON.stringify({ enabled: true, base: 'facet' })],
  ]);
  const f = createBackupStatusPanel({ quickTemplates: true, writes: initial });
  f.respond('status', { pendingClientPrefs: { appliedAt: restoredTemplates.appliedAt, prefs: { 'vk-volume': '0.4' } } });
  await f.tick();
  f.respond('ack-client-prefs', {});
  assert.deepEqual(Array.from(f.templates.slots()), ['facet', 'pulse']);
  assert.deepEqual(JSON.parse(f.writes.get(TEMPLATE_MEMORY)), { enabled: true, base: 'facet' });
});

test('快捷模板存入失敗不送 ACK，下一次能補套用且不重套已成功的設定', async () => {
  const blockedKeys = new Set([QUICK_SLOTS]);
  const f = createBackupStatusPanel({ quickTemplates: true, blockedKeys });
  f.respond('status', { pendingClientPrefs: restoredTemplates });
  await f.tick();
  assert.equal(f.pending.some(x => x.route.endsWith('/ack-client-prefs')), false);
  assert.deepEqual(Array.from(f.templates.slots()), ['', '', '', '', '']);
  assert.equal(f.node('template-memory-toggle').checked, true);

  // 本機在下次重試前改了已成功匯入的模板記憶設定；不要覆蓋。
  const toggle = f.node('template-memory-toggle');
  toggle.checked = false;
  toggle.change();
  blockedKeys.clear();
  const retry = f.reauth();
  f.respond('status', { pendingClientPrefs: restoredTemplates });
  await f.tick();
  f.respond('ack-client-prefs', {});
  await retry;
  assert.deepEqual(Array.from(f.templates.slots()), ['classic', 'pulse']);
  assert.equal(toggle.checked, false);
});

// #814: 關閉還原通知與 ACK 偏好是兩個動作。
test('換機還原：模板寫入失敗時按知道了只收通知，重連後收到重試才 ACK，使用者已改的記憶不被蓋回', async () => {
  const blockedKeys = new Set([QUICK_SLOTS]);
  const f = createBackupStatusPanel({ quickTemplates: true, blockedKeys });
  f.respond('status', { pendingClientPrefs: restoredTemplates, lastRestoreResult: { ok: true, counts: { songs: 17 } } });
  await f.tick();
  assert.equal(f.pending.length, 0);
  assert.equal(f.node('backup-last-result-box').hidden, false);
  const dismiss = f.node('backup-dismiss-result-btn').click();
  assert.equal(f.pending[0].route, '/api/backup/ack-client-prefs');
  assert.deepEqual(JSON.parse(f.pending[0].options.body), { dismissLastResult: true, preservePending: true });
  f.respond('ack-client-prefs', {});
  await dismiss;
  assert.equal(f.node('backup-last-result-box').hidden, true);
  const toggle = f.node('template-memory-toggle');
  toggle.checked = false;
  toggle.change();
  blockedKeys.clear();
  const retry = f.reauth();
  f.respond('status', { pendingClientPrefs: restoredTemplates });
  await f.tick();
  assert.equal(f.pending.length, 1);
  assert.deepEqual(JSON.parse(f.pending[0].options.body), {});
  f.respond('ack-client-prefs', {});
  await retry;
  assert.deepEqual(Array.from(f.templates.slots()), ['classic', 'pulse']);
  assert.equal(toggle.checked, false);
  assert.equal(f.node('backup-last-result-box').hidden, true);
  assert.equal(f.pending.length, 0);
});

test('換機 ACK：只有明確關通知並保留偏好時才延後，舊呼叫、一般 ACK 與有意清除不變', async () => {
  const dataDir = makeTempDir('backup-preserve-pending-');
  const app = express();
  app.use(express.json());
  let permit = false;
  app.use('/api', createBackupRouter({ dataDir, requirePin: (_req, res, next) => permit ? next() : res.status(401).end() }));
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  function seed() {
    writeJson(path.join(dataDir, 'pending-client-prefs.json'), restoredTemplates);
    writeJson(path.join(dataDir, 'last-restore-result.json'), { ok: true, counts: { songs: 17 } });
  }
  const read = () => getPendingRestoreStatus({ dataDir });
  const post = body => fetch(base + '/api/backup/ack-client-prefs', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  try {
    seed();
    const dismiss = { dismissLastResult: true, preservePending: true };
    assert.equal((await post(dismiss)).status, 401);
    assert.deepEqual(read().pendingClientPrefs, restoredTemplates);
    assert.equal(read().lastResult.ok, true);
    permit = true;
    for (const [body, keepPending, keepNotice] of [
      [{}, false, true],
      [{ dismissLastResult: true }, false, false],
      [{ dismissLastResult: false, preservePending: true }, false, true],
      [{ preservePending: true }, false, true],
      [{ dismissLastResult: true, preservePending: 'true' }, false, false],
      [{ dismissLastResult: true, preservePending: false }, false, false],
      [{ dismissLastResult: true, preservePending: 1 }, false, false],
      [dismiss, true, false],
    ]) {
      seed();
      const res = await post(body);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.deepEqual(read().pendingClientPrefs, keepPending ? restoredTemplates : null, JSON.stringify(body));
      assert.equal(Boolean(read().lastResult), keepNotice, JSON.stringify(body));
    }
    assert.equal((await post(dismiss)).status, 200);
    assert.deepEqual(read().pendingClientPrefs, restoredTemplates);
    assert.equal((await post({})).status, 200);
    assert.equal(read().pendingClientPrefs, null);
    assert.equal(read().lastResult, null);
    assert.equal((await post(dismiss)).status, 200);
    assert.equal(read().pendingClientPrefs, null);
  } finally {
    await new Promise(resolve => server.close(resolve));
    safeRemove(dataDir);
  }
});

=======
test('desktop-owned restore preferences remain pending until the desktop panel confirms them', t => {
  const srcDir = makeTempDir('elitesand-backup-preferences-src-');
  const dstDir = makeTempDir('elitesand-backup-preferences-dst-');
  t.after(() => { safeRemove(srcDir); safeRemove(dstDir); });
  seedSampleSourceData(srcDir);
  const { buffer } = createBackupBuffer({
    dataDir: srcDir, appVersion: '1.3.4', clientPrefs: { 'vk-theme': 'light' },
  });
  assert.equal(stageRestore({ dataDir: dstDir, buffer, currentAppVersion: '1.3.4' }).ok, true);
  assert.equal(applyPendingRestoreIfNeeded({ dataDir: dstDir, appVersion: '1.3.4' }).ok, true);

  const router = createBackupRouter({ dataDir: dstDir, requirePin: (_req, _res, next) => next() });
  // Unit-test the authorization decision directly; there is no socket or LAN traffic in this test.
  function evaluatePolicy(method, pathname, client) {
    const action = router.stack.find(layer => layer.route?.path === pathname && layer.route.methods[method]).route;
    let code = 200, payload;
    const req = { method: method.toUpperCase(), socket: { remoteAddress: client }, body: {} };
    const res = {
      set() { return this; }, status(value) { code = value; return this; },
      json(value) { payload = value; return this; },
    };
    let i = 0;
    const next = () => action.stack[i++].handle(req, res, next);
    next();
    return { code, payload };
  }
  const remote = evaluatePolicy('get', '/backup/status', '203.0.113.5');
  assert.equal(remote.code, 200);
  assert.equal(remote.payload.isLoopback, false);
  assert.equal(remote.payload.summary.songCount, 2, 'read-only backup summary still works');
  assert.equal(remote.payload.pendingClientPrefs, null);
  assert.equal(evaluatePolicy('post', '/backup/ack-client-prefs', '203.0.113.5').code, 403);
  assert.equal(getPendingRestoreStatus({ dataDir: dstDir }).pendingClientPrefs.prefs['vk-theme'], 'light');

  for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
    const desk = evaluatePolicy('get', '/backup/status', address);
    assert.equal(desk.code, 200);
    assert.equal(desk.payload.isLoopback, true);
    assert.equal(desk.payload.pendingClientPrefs.prefs['vk-theme'], 'light');
  }
  assert.equal(evaluatePolicy('post', '/backup/ack-client-prefs', '::ffff:127.0.0.1').payload.ok, true);
  assert.equal(getPendingRestoreStatus({ dataDir: dstDir }).pendingClientPrefs, null);
});

test('a remote panel hides its restore notice locally without changing desktop preferences', async () => {
  const f = createBackupStatusPanel();
  f.respond('status', {
    isLoopback: false, summary: { songCount: 2 },
    lastRestoreResult: { ok: true, appliedAt: '2026-01-01T00:00:00Z', counts: { songs: 2 } },
  });
  await f.tick();
  assert.equal(f.node('backup-restore-pick-btn').disabled, true);
  assert.equal(f.node('backup-last-result-box').hidden, false);
  assert.match(f.node('backup-current-summary').textContent, /歌曲 2 首/);
  await f.node('backup-dismiss-result-btn').click();
  assert.equal(f.node('backup-last-result-box').hidden, true);
  assert.equal(f.pending.some(({ route }) => route.endsWith('/ack-client-prefs')), false);
  assert.equal(f.writes.size, 0);

  const reconnect = f.reauth();
  f.respond('status', {
    isLoopback: false, lastRestoreResult: { ok: true, appliedAt: '2026-01-01T00:00:00Z', counts: { songs: 2 } },
  });
  await reconnect;
  assert.equal(f.node('backup-last-result-box').hidden, true, 'reauth does not reopen a previously dismissed notice');
  assert.equal(f.toasts.length, 1);

  const nextRestore = f.reauth();
  f.respond('status', {
    isLoopback: false, lastRestoreResult: { ok: true, appliedAt: '2026-01-01T00:01:00Z', counts: { songs: 3 } },
  });
  await nextRestore;
  assert.equal(f.node('backup-last-result-box').hidden, false, 'a different restore is still visible');
  assert.equal(f.toasts.length, 2);
});
>>>>>>> 2709e82d (fix: 換機還原僅由本機面板套用瀏覽器偏好 [skip ci])
