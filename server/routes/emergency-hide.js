'use strict';

/**
 * 緊急隱藏的唯一入口：改旗標、通知所有畫面，並讓會主動開演的服務一起收手。
 * 解除時也走這裡，載入新歌的自動解除才不會漏掉沒有收整包 state 的來源頁。
 */
function setEmergencyHide(ctx, io, hidden) {
  const on = hidden === true;
  ctx.playState.emergencyHide = on;
  io.emit(on ? 'emergency:hide' : 'emergency:show');
  ctx.overlayShow?.setHidden?.(on);
  if (on) ctx.onCardEmergencyHide?.();
}

module.exports = { setEmergencyHide };
