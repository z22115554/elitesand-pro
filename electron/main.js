'use strict';

const path = require('path');
const electron = require('electron');
const { app } = electron;
const { inspectUpdateLock } = require('./update-in-progress-lock');

// Electron resolves and caches the 'userData' special path from app.name the
// first time anything calls app.getPath('userData')/app.getPath('exe') touches
// path setup; a later app.setName() (shell.js start()) cannot change it
// afterwards. Without this, the media-preservation getPath('userData') call
// below runs first, locking userData to the package.json "name" default
// ("elitesand-pro") instead of the intended "Elitesand Pro" — silently
// pointing the whole app at an empty profile on every launch.
const isSpoutExperiment = process.env.ELITESAND_SPOUT_EXPERIMENT === '1';
app.setName(isSpoutExperiment ? 'Elitesand Pro Spout Lab' : 'Elitesand Pro');
app.setAppUserModelId?.(isSpoutExperiment ? 'com.elitesand.pro.spout-lab' : 'com.elitesand.pro');

// CP04's offscreen test window has an explicitly requested pixel canvas.
// On a high-DPI desktop Electron otherwise reports the shared texture in DIPs
// (for example 1280x720 for a requested 1920x1080), which is unsafe to pass
// to a native sender configured for the requested output. This is development
// opt-in only; normal Electron and OBS launches retain their existing DPI.
if (process.env.ELITESAND_SPOUT_DISPLAY_AUTOSTART === '1') {
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
}

const isPackaged = app.isPackaged;
const userDataPath = process.env.ELITESAND_SHELL_USER_DATA_DIR || app.getPath('userData');
const updateDataDir = path.join(path.resolve(userDataPath), 'data');
const updateLock = isPackaged && inspectUpdateLock(app.getPath('exe'), { dataDir: updateDataDir });

// During updater-v2 handoff the original Electron host has already exited, so
// the normal single-instance lock no longer protects the replacement window.
// A shortcut click here must exit immediately: keeping another Electron process
// alive (even just to show a dialog) can itself hold EXE/app.asar open and delay
// the updater. The visible warning is shown before the user confirms the update.
if (updateLock?.active) {
  // Keep the EXE available while the updater or watcher is working. If
  // recovery stopped, explain how to get the app open again.
  if (updateLock.recoveryPending && !updateLock.working) {
    app.whenReady().then(async () => {
      const { getCatalog } = require('./startup-update-i18n');
      const { OFFICIAL_GITHUB_OWNER, OFFICIAL_GITHUB_REPOSITORY } = require('../server/services/update-policy');
      const text = getCatalog(app.getLocale());
      const url = `https://github.com/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPOSITORY}/releases/latest`;
      const result = await electron.dialog.showMessageBox({
        type: 'error', title: text.title,
        message: updateLock.repairRequired ? text.recoveryRepairRequired : text.recoveryNeedsSignIn,
        detail: url, buttons: [text.exit, text.openInstaller], defaultId: 0, cancelId: 0, noLink: true,
      });
      if (result.response === 1) await electron.shell.openExternal(url);
    }).catch((error) => console.error('[Elitesand Pro] Update recovery notice failed:', error))
      .finally(() => app.exit(0));
  } else {
    app.exit(0);
  }
} else if (process.argv.includes('--elitesand-stage-restore') && process.platform === 'win32' && process.connected && typeof process.send === 'function') {
  require('../live-stage/integrations/host/role-stability.cjs').configureProfile(app);
  app.whenReady().then(() => require('../live-stage/integrations/host/recovery.cjs').desktop(app, electron.safeStorage).restore())
    .then(() => app.exit(0), () => app.exit(1));
} else if (process.argv.includes('--elitesand-live-stage') && ['win32','darwin'].includes(process.platform) && process.connected && typeof process.send === 'function') {
  require('../live-stage/integrations/host/stage-gpu.cjs');
} else {
  const { BrowserWindow, utilityProcess, dialog, shell, Tray, Menu, nativeImage, clipboard, powerSaveBlocker, ipcMain, screen, globalShortcut, desktopCapturer } = electron;
  const { createElectronShell, probeHealth } = require('./shell');
  const { createRecoveringHealthProbe } = require('./port-occupancy-recovery');

  const projectRoot = isPackaged
    ? app.getAppPath()
    : path.resolve(__dirname, '..');
  const shellRoot = isPackaged
    ? app.getAppPath()
    : path.resolve(__dirname, '..');
  let packagedResourceIntegrity = null;

  if (isPackaged) {
    // The utility-process server needs the physical installation root and the
    // Electron host PID for updater-v2. app.getAppPath() points inside app.asar,
    // so it must never be used as a writable update target.
    process.env.ELITESAND_INSTALL_ROOT = path.dirname(app.getPath('exe'));
    process.env.ELITESAND_HOST_PID = String(process.pid);
    process.env.ELITESAND_PACKAGED = '1';

    // Generated from the staged resources immediately before packaging. Keeping
    // this manifest inside app.asar means the ASAR integrity check protects the
    // hashes for executable tools which must remain outside the archive.
    packagedResourceIntegrity = require('./packaged-resource-integrity.generated');
  }

  // 顯示卡只能在 Electron 啟動前決定。安裝版的原生模組先核對雜湊才載入，
  // 核對不過或沒有 Spout 元件時，自動模式退回「高效能」。Spout 送出端拿同一個結果。
  {
    const gpuPreference = require('./gpu-preference');
    const userDataDir = process.env.ELITESAND_SHELL_USER_DATA_DIR
      ? path.resolve(process.env.ELITESAND_SHELL_USER_DATA_DIR)
      : app.getPath('userData');
    const adapters = gpuPreference.listAdapters({
      isPackaged,
      projectRoot,
      resourcesPath: process.resourcesPath,
      manifest: packagedResourceIntegrity,
      addonPath: process.env.ELITESAND_SPOUT_NATIVE_ADDON || '',
    });
    const plan = gpuPreference.plan({ env: process.env, saved: gpuPreference.load(userDataDir), adapters });
    if (plan.switch) app.commandLine.appendSwitch(...plan.switch);
    process.env.ELITESAND_APPLIED_GPU = JSON.stringify({ key: plan.key, name: plan.name, native: plan.native, mode: plan.mode });
    // 匿名統計的電腦等級：只有「廠牌:顯示記憶體區間」，伺服器端再驗一次白名單
    try { process.env.ELITESAND_GPU_CLASS = gpuPreference.usageClass(adapters, plan.key); } catch (_) { /* 不影響啟動 */ }
  }

  // Exit code 42 is reserved for a server shutdown that happens only after the
  // external updater has completed its ready-file handshake. The old shell saw
  // the utility process disappear and treated it as a crash, sometimes restarting
  // it while an update was trying to replace app files. Intercept that one code at
  // the Electron boundary and terminate the host immediately; updater-v2 waits on
  // ELITESAND_HOST_PID and will not replace EXE/app.asar until this process is gone.
  const updateAwareUtilityProcess = {
    fork(...args) {
      const child = utilityProcess.fork(...args);
      return new Proxy(child, {
        get(target, prop, receiver) {
          if (prop === 'on') {
            return (event, handler) => {
              if (event !== 'exit') return target.on(event, handler);
              return target.on('exit', (code, ...rest) => {
                if (code === 42 && isPackaged) {
                  app.exit(0);
                  return;
                }
                handler(code, ...rest);
              });
            };
          }
          // Electron UtilityProcess exposes native getters (notably pid) backed
          // by private fields. They must run with the real UtilityProcess as
          // `this`; using the Proxy receiver throws before the app can start.
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    },
  };

  // shell.start() acquires Electron's single-instance lock before it probes the
  // server port. Once that lock is ours, another healthy desktop host cannot be
  // the owner of a packaged Elitesand utility process. If an old crash/update left
  // that utility process behind and it is still holding port 3000 without serving
  // a valid health response, recover only that exact signed/product executable.
  // Development node.exe processes and unrelated applications are never killed.
  const recoveringHealthProbe = createRecoveringHealthProbe({
    baseProbe: probeHealth,
    isPackaged,
    currentExecutablePath: app.getPath('exe'),
  });

  const desktop = createElectronShell({
    app,
    BrowserWindow,
    utilityProcess: updateAwareUtilityProcess,
    dialog,
    shell,
    Tray,
    Menu,
    nativeImage,
    clipboard,
    powerSaveBlocker,
    ipcMain,
    screen,
    desktopCapturer,
    globalShortcut,
    projectRoot,
    shellRoot,
    packagedResourceIntegrity,
    probeHealthImpl: recoveringHealthProbe,
    safeStorage: electron.safeStorage,
  });

  desktop.start().then((result) => {
    if (!result?.started || !updateLock?.cleanupNeeded) return;
    const cleanup = utilityProcess.fork(require.resolve('./update-in-progress-lock'), [
      '--cleanup-update-workspaces', app.getPath('exe'), updateDataDir,
    ], { serviceName: 'Elitesand Update Workspace Cleanup', stdio: 'ignore' });
    cleanup.on('error', (error) => console.warn('[Elitesand Pro] Update workspace cleanup failed:', error));
  }).catch((error) => {
    // The visible startup error is handled by the shell. Keep a console trace
    // as well so development launches retain actionable diagnostics.
    console.error('[Elitesand Pro Electron]', error);
  });
}
