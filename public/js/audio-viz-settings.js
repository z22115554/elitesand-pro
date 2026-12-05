/**
 * 音波背景（歌詞後景來源畫的頻譜圖形）的設定：預設值與清理。
 *
 * 伺服器（lyric-settings:update 的白名單）、歌詞後景頁與面板共用這一份。
 * 設定存在歌詞設定的 audioViz 欄位，是通用設定：不屬於任何一個歌詞模板，切模板、套預設都不會動到它。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AudioVizSettings = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STYLES = ['ring', 'wave', 'mirror'];
  const COLOR_MODES = ['lyric', 'custom'];
  const DEFAULTS = Object.freeze({
    on: false,
    style: 'ring',        // 'ring' 圓環｜'wave' 底部波浪｜'mirror' 左右鏡射長條
    colorMode: 'lyric',   // 'lyric' 跟著歌詞的強調色｜'custom' 用下面兩個顏色
    color1: '#ffb86b',
    color2: '#8a7dff',
    size: 100,            // 圖形大小（%，50–200）
    opacity: 100,         // 濃淡（%，20–100）
    ringX: 50,            // 圓環中心（畫面的 %，0–100）
    ringY: 45,
  });

  function int(value, min, max, fallback) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }
  function color(value, fallback) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
  }

  /** 任何輸入都回傳一份完整、合法的設定；不是物件就回傳預設值 */
  function sanitize(value) {
    const v = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {
      on: v.on === true,
      style: STYLES.includes(v.style) ? v.style : DEFAULTS.style,
      colorMode: COLOR_MODES.includes(v.colorMode) ? v.colorMode : DEFAULTS.colorMode,
      color1: color(v.color1, DEFAULTS.color1),
      color2: color(v.color2, DEFAULTS.color2),
      size: int(v.size, 50, 200, DEFAULTS.size),
      opacity: int(v.opacity, 20, 100, DEFAULTS.opacity),
      ringX: int(v.ringX, 0, 100, DEFAULTS.ringX),
      ringY: int(v.ringY, 0, 100, DEFAULTS.ringY),
    };
  }

  return { DEFAULTS, STYLES, COLOR_MODES, sanitize };
}));
