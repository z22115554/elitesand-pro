'use strict';

/**
 * 預覽底圖「擷取視窗」（2026-12-01）：沒連上 OBS 時，讓面板改用 OBS 的「預覽投影」視窗（或整個螢幕）
 * 當預覽底圖，在聲嶼裡直接對位置。連得上 OBS 時面板優先用 OBS WebSocket 截圖（能依來源位置裁切）。
 *
 * 流程（全部由使用者自己按才會開始）：
 *   1. 面板要清單 → 這裡用 desktopCapturer 列出視窗／螢幕（小縮圖，只列一次）。
 *   2. 面板選好一個 → 這裡記下「下一次畫面擷取請求要給哪個來源」，10 秒內有效、只用一次。
 *   3. 面板呼叫 getDisplayMedia → 這裡的 setDisplayMediaRequestHandler 把那個來源交出去；
 *      面板拿到的是即時影像串流（不是每秒重拍所有視窗的截圖，負擔小很多）。
 * 只認主面板視窗（同一個 webContents、主框架、本機網址）；其他頁面或沒有先選來源的請求一律拒絕。
 * 影像只在面板裡當預覽，不存檔、不送到任何地方。
 */

const ARM_TTL_MS = 10000;
const THUMB = { width: 320, height: 180 };

function registerWindowCapture({ ipcMain, desktopCapturer, session, isPanelEvent, isPanelFrame, now = () => Date.now() }) {
  if (!ipcMain?.handle || !desktopCapturer?.getSources || !session?.setDisplayMediaRequestHandler) return false;
  let armed = null; // { id, at }

  ipcMain.handle('elitesand:capture-sources', async (event) => {
    if (!isPanelEvent(event)) return { ok: false, sources: [] };
    try {
      const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: THUMB, fetchWindowIcons: false });
      return {
        ok: true,
        sources: sources
          .filter((source) => source.thumbnail && !source.thumbnail.isEmpty())
          .map((source) => ({
            id: String(source.id),
            name: String(source.name || '').slice(0, 120),
            screen: String(source.id).startsWith('screen:'),
            thumb: source.thumbnail.toDataURL(),
          })),
      };
    } catch (error) {
      return { ok: false, sources: [], error: String(error?.message || error).slice(0, 200) };
    }
  });

  ipcMain.handle('elitesand:capture-arm', (event, id) => {
    if (!isPanelEvent(event) || typeof id !== 'string' || !/^(window|screen):[\w:.-]{1,80}$/.test(id)) return false;
    armed = { id, at: now() };
    return true;
  });

  session.setDisplayMediaRequestHandler(async (request, callback) => {
    const pick = armed;
    armed = null;
    if (!pick || now() - pick.at > ARM_TTL_MS || !isPanelFrame(request?.frame)) { callback({}); return; }
    try {
      const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
      const source = sources.find((item) => item.id === pick.id);
      callback(source ? { video: source } : {});
    } catch (_) {
      callback({});
    }
  });
  return true;
}

module.exports = { registerWindowCapture, ARM_TTL_MS };
