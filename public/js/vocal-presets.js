// 與 native/audio-engine/dsp/presets 共用效果順序，直播切換時沿用現有 DSP 鏈。
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VocalPresets = factory();
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';

  // EQ 依序為低架、中低頻、存在感與高架。音量補償放在最後的真峰值限制器前。
  // trim 是以 tools/measure-vocal-presets.js 測得的固定差值，不做即時自動增益。
  const profiles = [
    {
      id: 'natural', name: '自然原音', description: '保留原本音色，輕壓較大的聲音。',
      hp: 55, eq: [0, 0, 0, 0], threshold: -24, ratio: 2.25, attack: 16, release: 280,
      makeup: 2, deess: 0, trim: -1.4
    },
    {
      id: 'speech', name: '直播聊天', description: '收斂背景聲，讓說話音量更穩定。',
      hp: 90, gate: true, eq: [-1, -2, 2, 1.5], threshold: -30, ratio: 3, attack: 12, release: 170,
      makeup: 7, deess: 4, trim: -0.9
    },
    {
      id: 'radio', name: '電台主持', description: '加厚低頻，拉近說話的距離。',
      hp: 70, gate: true, eq: [2, -1.5, 2, 1], threshold: -30, ratio: 2.75, attack: 15, release: 210,
      makeup: 7, deess: 4, trim: -1.8
    },
    {
      id: 'acapella', name: '清唱', description: '保留呼吸和力度，加一點短殘響。',
      hp: 65, eq: [0, -1, 0.5, 1.5], threshold: -29, ratio: 2.4, attack: 16, release: 150,
      makeup: 3, deess: 2.5, room: { mix: 0.09, decaySec: 1.15, preDelayMs: 22 }, trim: 0.4
    },
    {
      id: 'singing', name: '流行歌', description: '人聲清晰靠前，尾音自然散開。',
      hp: 75, eq: [0, -1.5, 1.5, 2.5], threshold: -30, ratio: 2.5, attack: 12, release: 200,
      makeup: 5, deess: 3, room: { mix: 0.18, decaySec: 1.8, preDelayMs: 30 }, trim: 0
    },
    {
      id: 'ballad', name: '抒情慢歌', description: '留出起音，再接上溫暖的長殘響。',
      hp: 80, eq: [-1, -2, 1, 3], threshold: -32, ratio: 3, attack: 10, release: 220,
      makeup: 6, deess: 4, room: { mix: 0.32, decaySec: 3.2, preDelayMs: 60, highCutHz: 8000, hfDecayRatio: 0.4 }, trim: 2
    },
    {
      id: 'anime', name: '日系動漫', description: '提高明亮度，稍微加寬人聲。',
      hp: 95, eq: [-1, -2, 2.5, 3], threshold: -29, ratio: 3, attack: 8, release: 125,
      makeup: 6, deess: 4.5, double: 0.1, room: { mix: 0.14, decaySec: 1.4, preDelayMs: 26 }, trim: -0.4
    },
    {
      id: 'rock', name: '搖滾', description: '凸顯咬字和起音，減少尾音堆疊。',
      hp: 82, eq: [0.5, -2.5, 3, 1.5], threshold: -31, ratio: 4, attack: 14, release: 100,
      makeup: 7, deess: 4, double: 0.16, room: { mix: 0.08, decaySec: 0.85, preDelayMs: 18 }, trim: -0.25
    },
    {
      id: 'rnb', name: 'R&B', description: '保留低頻厚度，輕輕帶出轉音。',
      hp: 68, eq: [1.5, -0.5, 0.5, 1], threshold: -30, ratio: 2.8, attack: 16, release: 230,
      makeup: 5, deess: 3.5, echo: { mix: 0.07, timeMs: 225, feedback: 0.18 },
      room: { mix: 0.15, decaySec: 1.65, preDelayMs: 42, highCutHz: 7000 }, trim: 0.45
    },
    {
      id: 'ktv', name: 'KTV', description: '清楚的短回音搭配飽滿殘響。',
      hp: 85, eq: [-1, -1.5, 2, 2], threshold: -30, ratio: 3, attack: 10, release: 180,
      makeup: 6, deess: 3, echo: { mix: 0.2, timeMs: 185, feedback: 0.32 },
      room: { mix: 0.24, decaySec: 2.1, preDelayMs: 28 }, trim: 0.15
    },
    {
      id: 'concert', name: '演唱會', description: '明確的前聲和寬廣的舞台空間。',
      hp: 80, eq: [0, -2, 2.5, 2], threshold: -30, ratio: 3, attack: 12, release: 160,
      makeup: 6, deess: 3, echo: { mix: 0.1, timeMs: 365, feedback: 0.22 },
      room: { mix: 0.27, decaySec: 2.65, preDelayMs: 75, lowCutHz: 230 }, trim: -0.25
    },
    {
      id: 'dream', name: '空靈夢幻', description: '加倍人聲，讓回音和長殘響相互交疊。',
      hp: 105, eq: [-2, -1, 0.5, 3.5], threshold: -30, ratio: 2.6, attack: 15, release: 260,
      makeup: 6, deess: 4, double: 0.18, echo: { mix: 0.13, timeMs: 425, feedback: 0.28 },
      room: { mix: 0.36, decaySec: 4.2, preDelayMs: 66, lowCutHz: 270, highCutHz: 10500 }, trim: -0.9
    }
  ];

  function build(id, knobs = {}) {
    const p = profiles.find(item => item.id === id);
    if (!p) throw new RangeError(globalThis.I18n?.vocal?.('studio.error.missing','找不到人聲預設') ?? '找不到人聲預設');
    const delta = (key, limit) => {
      const v = knobs[key];
      return Number.isFinite(v) ? Math.min(limit, Math.max(-limit, v)) : 0;
    };
    const [bass, mid, presence, air] = p.eq;
    const roomMix = Math.max(0, (p.room?.mix || 0) + delta('space', 40) / 100);
    const echoMix = Math.max(0, (p.echo?.mix || 0) + delta('echo', 30) / 100);
    return {
      format: 'elitesand-vocal-chain', version: 1, name: p.name, description: p.description,
      chain: [
        { type: 'highpass', enabled: true, frequencyHz: p.hp, slopeDbPerOct: 12 },
        { type: 'gate', enabled: !!p.gate, thresholdDb: p.gate ? -48 : -55,
          hysteresisDb: 6, rangeDb: -12, ratio: 2, attackMs: 1, holdMs: p.gate ? 150 : 300, releaseMs: p.gate ? 200 : 400 },
        { type: 'compressor', enabled: true, thresholdDb: p.threshold - delta('compression', 10),
          ratio: p.ratio, kneeDb: 8, attackMs: p.attack, releaseMs: p.release, makeupDb: p.makeup },
        { type: 'deesser', enabled: !!p.deess, frequencyHz: p.gate ? 6000 : 6500,
          thresholdDb: -26, ratio: p.deess || 3, maxReductionDb: 6, attackMs: 0.5, releaseMs: 60 },
        { type: 'eq', enabled: true, outputGainDb: 0, bands: [
          { type: 'lowShelf', enabled: true, frequencyHz: 160, gainDb: bass + delta('body', 6), q: 0.7 },
          { type: 'bell', enabled: true, frequencyHz: 350, gainDb: mid, q: 1 },
          { type: 'bell', enabled: true, frequencyHz: 2800, gainDb: presence, q: 0.8 },
          { type: 'highShelf', enabled: true, frequencyHz: 8500, gainDb: air + delta('tone', 6), q: 0.7 }
        ] },
        { type: 'doubler', enabled: !!p.double, mix: p.double || 0, depthMs: 12, detuneCents: 6, stereo: 1 },
        { type: 'echo', timeMs: 320, feedback: 0.24, toneHz: 3000, flutter: 0, ...p.echo,
          enabled: echoMix > 0, mix: echoMix },
        { type: 'reverb', preDelayMs: 22, decaySec: 1.1, hfDecayRatio: 0.5, lowCutHz: 180,
          highCutHz: 9000, width: 1, wetOnly: false, ...p.room, enabled: roomMix > 0, mix: roomMix },
        { type: 'limiter', enabled: true, ceilingDb: -1.5, releaseMs: 80,
          inputGainDb: p.trim + delta('trim', 6), lookaheadMs: 1.5, truePeak: true }
      ]
    };
  }

  const list = profiles.map(({ id }) => ({ id, ...build(id) }));
  return { list, build };
});
