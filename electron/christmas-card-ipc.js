'use strict';

const fs = require('node:fs');
const { defaultExportDirectory, exportCard } = require('../server/utils/christmas-card-files');

function createChristmasCardIpc({ window, dialog, shell, dataDir }) {
  let selected = null;
  let lastExport = null;

  return async (event, action, data) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return { ok: false };
    try {
      if (action === 'choose') {
        const picked = await dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] });
        if (picked.canceled || !picked.filePaths?.[0]) return { ok: true, canceled: true };
        selected = fs.realpathSync(picked.filePaths[0]);
        return { ok: true };
      }
      if (action === 'write') {
        const folder = data?.custom ? selected : defaultExportDirectory(dataDir, data?.date);
        if (!folder || fs.realpathSync(folder) !== folder || !fs.statSync(folder).isDirectory()) return { ok: false };
        exportCard(folder, data);
        lastExport = folder;
        return { ok: true };
      }
      if (action === 'open' && lastExport && fs.realpathSync(lastExport) === lastExport && fs.statSync(lastExport).isDirectory()) {
        return { ok: (await shell.openPath(lastExport)) === '' };
      }
    } catch (_) {
      return { ok: false };
    }
    return { ok: false };
  };
}

module.exports = { createChristmasCardIpc };
