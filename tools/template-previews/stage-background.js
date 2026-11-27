'use strict';

/**
 * 模板預覽的共用背景：一張深色的假直播畫面（1920×1080 SVG），中間站一個假主播人形。
 * 全部用幾何圖形畫成，不引用任何外部素材；目的是讓人看出歌詞擺在哪、會不會擋到主播。
 */

function stageBackgroundSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="room" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a1d2e"/>
      <stop offset="0.62" stop-color="#12141f"/>
      <stop offset="1" stop-color="#0a0b12"/>
    </linearGradient>
    <radialGradient id="lampA" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#7c5cff" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#7c5cff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="lampB" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#22c4c9" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#22c4c9" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="spot" cx="0.5" cy="0.45" r="0.5">
      <stop offset="0" stop-color="#3a3f63" stop-opacity="0.9"/>
      <stop offset="1" stop-color="#3a3f63" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4a4f78"/>
      <stop offset="1" stop-color="#2a2d46"/>
    </linearGradient>
    <linearGradient id="hair" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5b5f94"/>
      <stop offset="1" stop-color="#383b60"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#room)"/>
  <!-- 牆上的層架與窗格：低對比，只給空間感 -->
  <g fill="none" stroke="#2a2e45" stroke-width="6">
    <rect x="150" y="150" width="420" height="300" rx="10"/>
    <line x1="360" y1="150" x2="360" y2="450"/>
    <line x1="150" y1="300" x2="570" y2="300"/>
  </g>
  <g fill="#232741">
    <rect x="1380" y="250" width="380" height="14" rx="4"/>
    <rect x="1380" y="420" width="380" height="14" rx="4"/>
    <rect x="1410" y="180" width="46" height="70" rx="6"/>
    <rect x="1470" y="200" width="34" height="50" rx="6"/>
    <rect x="1600" y="350" width="90" height="70" rx="8"/>
  </g>
  <circle cx="300" cy="760" r="330" fill="url(#lampA)"/>
  <circle cx="1650" cy="640" r="300" fill="url(#lampB)"/>
  <ellipse cx="960" cy="560" rx="620" ry="520" fill="url(#spot)"/>
  <!-- 桌面 -->
  <rect x="0" y="930" width="1920" height="150" fill="#0d0e16"/>
  <rect x="0" y="926" width="1920" height="6" fill="#262a40"/>
  <!-- 假主播：頭、頭髮、耳機、肩膀 -->
  <g>
    <path d="M610 1080 C620 870 760 790 960 790 C1160 790 1300 870 1310 1080 Z" fill="url(#body)"/>
    <rect x="905" y="690" width="110" height="130" rx="40" fill="#3d4166"/>
    <path d="M770 520 C760 330 860 250 960 250 C1060 250 1160 330 1150 520 C1150 640 1120 760 1180 820 C1080 800 1060 720 1050 680 L870 680 C860 720 840 800 740 820 C800 760 770 640 770 520 Z" fill="url(#hair)"/>
    <ellipse cx="960" cy="520" rx="150" ry="180" fill="#545a88"/>
    <path d="M800 470 C800 300 1120 300 1120 470" fill="none" stroke="#6c71a8" stroke-width="18" stroke-linecap="round"/>
    <rect x="770" y="450" width="48" height="110" rx="20" fill="#6c71a8"/>
    <rect x="1102" y="450" width="48" height="110" rx="20" fill="#6c71a8"/>
    <path d="M610 1080 C620 870 760 790 960 790 C1160 790 1300 870 1310 1080" fill="none" stroke="#8b90c9" stroke-opacity="0.35" stroke-width="5"/>
  </g>
  <!-- 麥克風 -->
  <g fill="#1b1d2c" stroke="#30344f" stroke-width="4">
    <rect x="1240" y="760" width="60" height="120" rx="28"/>
    <rect x="1262" y="880" width="16" height="50"/>
  </g>
  <!-- 假直播介面：LIVE 標籤 -->
  <g font-family="Arial, sans-serif" font-weight="700">
    <rect x="40" y="36" width="118" height="44" rx="8" fill="#e53950"/>
    <text x="99" y="66" font-size="24" fill="#fff" text-anchor="middle">● LIVE</text>
    <rect x="170" y="36" width="104" height="44" rx="8" fill="#000" fill-opacity="0.45"/>
    <text x="222" y="66" font-size="22" fill="#cfd3ea" text-anchor="middle">1,024</text>
  </g>
</svg>`;
}

function stageBackgroundDataUrl() {
  return `data:image/svg+xml;base64,${Buffer.from(stageBackgroundSvg()).toString('base64')}`;
}

module.exports = { stageBackgroundSvg, stageBackgroundDataUrl };
