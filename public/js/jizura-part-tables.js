/**
 * 文字PV 的部件表（自選部件＋2026-11-28 放出的上游部件）。轉接層（lyric-template-jizura.js）與面板共用：
 * 面板的提示文字要引用「再開高耗能會多出幾個恐怖部件」這類數字，從這裡算，不寫死。
 * 瀏覽器：window.JizuraPartTables；Node：module.exports。
 *
 * OPTIN_PARTS／OPTIN_LAYOUTS：[key, needs, tier, sidesOk]／[key, needs, where(, cov)]。
 *   needs 位元：1＝高耗能、2＝大面積、4＝恐怖風、8＝閃爍類（2026-11-28 新增；全部需要的開關都開才會用）。
 *   tier：q 安靜段也可用／n 標準＋狂放／c 只給狂放。where：1 全畫面、2 兩側、3 兩者。
 *   證據：2026-11-11 以前的列在 tests/fixtures/jizura-optin-audit.json（Windows i5-13500／RTX 3060 實測）；
 *   2026-11-28 放出的列在 tests/fixtures/jizura-release-audit.json（沙盒軟體繪製，source: sandbox-software-2026-11-28，
 *   要在實機重測）。
 * RELEASE（2026-11-28 業主決定：只擋真的壞掉的；全畫面蓋到主播不是理由；超過效能門檻的放「高耗能」後面）：
 *   ext        擴充部件池（兩側與全畫面都可用；擴充或華麗以上才用）：[key, tier]
 *   extLayouts 擴充版面（全畫面＋兩側）：[key, quietOk]
 *   fullOnly   只給全開（拆筆畫的進退場，同 FLAIR_FULL_PARTS 的規則）
 *   fx／trans  全開的全畫面才用：[key, needs]
 *   bg         後景頁的背景圖形（小修後放出）：[key, needs, quietOk]
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.JizuraPartTables = api;
    // 面板：把提示文字裡的數字換成從表算出來的值
    if (window.I18n && typeof window.I18n.setVars === 'function') window.I18n.setVars(api.hintVars());
  } else if (root) root.JizuraPartTables = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const OPTIN_HEAVY = 1;
  const OPTIN_LARGE = 2;
  const OPTIN_HORROR = 4;
  const OPTIN_FLASHY = 8;
  const OPTIN_PARTS_BASE = {
    enter: [
      ['hrBlinkCreep', 4, 'n', 1], ['hrJumpScare', 6, 'c', 1], ['hrUneasy', 4, 'n', 1], ['hrVhold', 4, 'c', 1],
      ['hrMirrorSnap', 4, 'c', 1], ['hrManifest', 4, 'q', 1], ['hrClawReveal', 4, 'n', 1], ['knWordSlam', 2, 'c', 1],
      ['knReplaceIn', 1, 'c', 1], ['knWordSpin', 1, 'n', 1], ['tyKeyFirst', 1, 'n', 1], ['tyLineWipe', 1, 'q', 1],
      ['xfHolesMerge', 1, 'n', 1], ['xfSpiral', 1, 'n', 1], ['xfCrossOpen', 1, 'n', 1], ['xfTwoFields', 1, 'c', 1],
      ['xfStripSort', 1, 'c', 1], ['xfEqualizer', 1, 'c', 1], ['xfDiagStrips', 1, 'n', 1], ['xfRingDial', 1, 'c', 1],
      ['xgPushBar', 1, 'n', 1], ['xgWallHit', 2, 'c', 1], ['xgStampLift', 2, 'n', 1], ['xgPaperFall', 1, 'q', 1],
      ['xgComet', 2, 'c', 1], ['xgFillDock', 1, 'n', 1], ['xgBlockSink', 2, 'n', 1], ['hzAlreadyThere', 4, 'q', 1],
      ['hzUnwatched', 4, 'n', 1], ['hzShakyHand', 4, 'n', 1], ['hzFloorSeep', 4, 'n', 1], ['hzTooClose', 4, 'c', 1],
      ['hzWrongGlyph', 4, 'c', 1], ['hzFromScratch', 4, 'c', 1], ['hzLateSnap', 4, 'n', 1], ['hzLampSweep', 4, 'n', 1],
      ['kzPunchThrough', 1, 'c', 1], ['kzTowerUnstack', 1, 'n', 1], ['tzBaseAlign', 1, 'n', 1], ['wzMisu', 2, 'q', 1],
      ['wzSeigaiha', 2, 'q', 1],
    ],
    exit: [
      ['hrPulledDown', 4, 'c', 1], ['hrLookBack', 4, 'n', 1], ['hrTurnAway', 4, 'q', 1], ['hrShiver', 4, 'c', 1],
      ['hrFlickerDie', 4, 'c', 1], ['hrDrain', 4, 'n', 1], ['xiMothHoles', 1, 'q', 1], ['xiRedact', 2, 'c', 1],
      ['xjDoubleVision', 2, 'c', 1], ['hzOutOfLight', 4, 'q', 1], ['hzTaken', 4, 'c', 1], ['hzRetinal', 4, 'c', 1],
      ['hzDragCorner', 4, 'n', 1], ['hzFlatline', 4, 'n', 1], ['hzShadowOff', 6, 'n', 1], ['hzBackAway', 4, 'q', 1],
      ['tzSelectDelete', 2, 'c', 1], ['wzSumiNijimi', 2, 'q', 1],
    ],
    hold: [
      ['hrTwitch', 4, 'c', 1], ['hrStare', 4, 'n', 1], ['hrLagOne', 4, 'q', 1], ['hrFlickerLight', 4, 'c', 1],
      ['xkHeatHaze', 1, 'c', 1], ['xkLoudWeight', 1, 'n', 1], ['xkCradle', 1, 'q', 1], ['hzSlowBreath', 4, 'q', 1],
      ['hzLoneTremor', 4, 'c', 1], ['hzPassing', 4, 'n', 1], ['hzPresence', 4, 'q', 1], ['hzLoom', 5, 'n', 1],
    ],
    cam: [
      ['hrNervous', 4, 'c', 1], ['hzCreepFreeze', 4, 'q', 1], ['hzGlanceBack', 4, 'n', 1], ['hzHeldBreath', 4, 'q', 1],
      ['hzColdShiver', 4, 'c', 1],
    ],
    treat: [
      ['hrEroded', 4, 'n', 1], ['hrRedact', 6, 'n', 1], ['hrDoubleExp', 4, 'c', 1], ['tyHeadRules', 1, 'q', 1],
      ['hzUneven', 4, 'n', 1], ['hzHairlines', 4, 'c', 1], ['hzColdRim', 4, 'n', 1], ['hzHusk', 4, 'n', 1],
      ['hzDragMarks', 6, 'n', 1], ['kzSpeedShadow', 1, 'c', 1], ['kzOnionSkin', 1, 'n', 1], ['kzStepShear', 1, 'c', 1],
      ['xoGraphFill', 1, 'n', 1], ['xoHalfScreen', 1, 'n', 1], ['xoContour', 2, 'c', 1], ['xoCutLine', 2, 'n', 1],
      ['xoTwinOutline', 1, 'c', 1], ['xoBlobKnock', 2, 'n', 1], ['xoBandExtrude', 2, 'n', 1], ['xoFloorShadow', 1, 'q', 1],
      ['xoHollowBlock', 1, 'n', 1], ['xoBlowUp', 2, 'c', 1], ['xoThread', 1, 'q', 1], ['xoHiliter', 2, 'n', 1],
      ['xoAltWeight', 1, 'n', 1], ['xoMixedFills', 1, 'n', 1], ['xoHalfKnock', 2, 'n', 1], ['xoOverlapKern', 2, 'n', 1],
    ],
    decor: [
      ['hrScratches', 6, 'c', 1], ['hrSigil', 6, 'n', 1], ['hrWatchEye', 4, 'n', 1], ['hrStaticPatch', 7, 'c', 1],
      ['hrDustBeam', 4, 'q', 1], ['hrDrips', 6, 'n', 1], ['hrCracks', 4, 'c', 1], ['tyTextRule', 2, 'q', 1],
      ['tyBigPunct', 2, 'n', 1], ['xlGapFrame', 2, 'q', 1], ['xlSketchBox', 2, 'n', 1], ['xlBubbleLine', 2, 'n', 1],
      ['xlDoubleRule', 2, 'q', 1], ['xlArrowRules', 2, 'n', 1], ['xlSlur', 2, 'q', 1], ['xlLadder', 2, 'c', 1],
      ['xlCaliper', 2, 'n', 1], ['xlSeam', 2, 'q', 1], ['xmPendulum', 2, 'q', 1], ['xmDominoes', 2, 'n', 1],
      ['xmPong', 1, 'c', 1], ['xmConveyor', 2, 'n', 1], ['xmStairs', 2, 'n', 1], ['xmIsoCubes', 2, 'n', 1],
      ['xmSlide', 2, 'c', 1], ['xmGears', 2, 'n', 1], ['xmSortBars', 2, 'c', 1], ['xmPie', 2, 'n', 1],
      ['xmHatch', 3, 'n', 1], ['xmPolyGrow', 2, 'q', 1], ['xmTriLattice', 2, 'c', 1], ['xmDotWave', 2, 'c', 1],
      ['xmContour', 2, 'q', 1], ['xmMoire', 2, 'c', 1], ['xmSpiro', 2, 'q', 1], ['xmIris', 2, 'n', 1],
      ['xmWhirl', 2, 'c', 1], ['xmWaves', 2, 'q', 1], ['xnMicroPara', 2, 'q', 1], ['xnAsciiGauge', 1, 'c', 1],
      ['xnTicker', 2, 'c', 1], ['hzPairEyes', 4, 'n', 1], ['hzPeeker', 4, 'n', 1], ['hzFootprints', 4, 'n', 1],
      ['hzStrayGlyph', 4, 'c', 1], ['hzFingers', 4, 'n', 1], ['hzHandprints', 6, 'n', 1], ['hzBareBulb', 6, 'n', 1],
      ['hzDoorAjar', 4, 'n', 1], ['hzCobweb', 4, 'q', 1], ['hzFilmDirt', 4, 'c', 1], ['wzShippo', 2, 'q', 1],
      ['wzYagasuri', 2, 'n', 1], ['wzUroko', 2, 'c', 1], ['wzMizuhiki', 2, 'q', 1], ['wzYukiwa', 2, 'q', 1],
      ['wzChidori', 2, 'q', 1], ['wzTake', 2, 'q', 1], ['wzKazaguruma', 2, 'q', 1],
    ],
  };
  // [key, needs, where]：where 1＝全畫面可用、2＝兩側可用
  const OPTIN_LAYOUTS_BASE = [
    ['knSlamStack', 2, 3], ['knSwapCenter', 1, 3], ['knZoomDive', 2, 3], ['knFlowSnap', 1, 3],
    ['knTypeSlam', 2, 3], ['knRhythmCuts', 2, 3], ['knGearWords', 2, 3], ['knReflow', 1, 3],
    ['knPadGrid', 2, 3], ['tyKeySplit', 1, 3], ['tyCropGiant', 1, 3], ['tyCross', 1, 3],
    ['tyBandHide', 2, 3], ['tyRuby', 1, 3], ['tyJustify', 1, 3], ['tyIndexTable', 1, 3],
    ['tySplitType', 1, 3], ['tyErode', 1, 3], ['tyVRuler', 1, 3], ['tyFullTrack', 1, 3],
    ['tyStatCount', 1, 3], ['tyMargin', 1, 3], ['tyRotBlock', 1, 3], ['tySquare', 1, 3],
    ['kzConveyor', 1, 3], ['kzSwingKnock', 1, 3], ['kzReadLens', 1, 3], ['kzGateSwing', 1, 3],
    ['kzSlingshot', 1, 3], ['kzTiltTray', 1, 3], ['kzRelay', 1, 3], ['kzInchworm', 1, 3],
    ['xaPullQuote', 1, 3], ['xaReceipt', 3, 3], ['xaCatalogCard', 3, 3], ['xaTimetable', 2, 3],
    ['xaThumbIndex', 1, 3], ['xaColumns', 2, 3], ['xaInitialPlate', 1, 3], ['xaHalfKnock', 3, 3],
    ['xaWaybill', 2, 3], ['xaTriBand', 2, 3], ['xaAirmail', 3, 3], ['xaFigure', 2, 3],
    ['xaLineNumbers', 2, 3], ['xaPunchCard', 2, 3], ['xaBlockquote', 1, 3], ['xaScreenplay', 1, 3],
    ['xaTearTabs', 3, 3], ['xaBrace', 1, 3], ['xaNutrition', 2, 3], ['xaDogEar', 2, 3],
    ['xaRuleSpecimen', 1, 3], ['xaSwatchFan', 3, 3], ['xbHalfDisc', 3, 3], ['xbDiagSplit', 3, 3],
    ['xbChevronChain', 3, 3], ['xbTwistFrames', 3, 3], ['xbIsoStack', 3, 3], ['xbPolyTrack', 1, 3],
    ['xbPrimitives', 3, 3], ['xbArcPoster', 1, 3], ['xbZiggurat', 3, 3], ['xbHoneycomb', 3, 3],
    ['xbShear', 3, 3], ['xbPatternPanel', 2, 3], ['xbDiamond', 2, 3], ['xbShapeLens', 3, 3],
    ['xbConstruct', 2, 3], ['xbGolden', 2, 3], ['xbVenn', 3, 3], ['xbSlitDisc', 2, 3],
    ['xbDial', 1, 3], ['xbStripeDisc', 2, 3], ['xbWedge', 3, 3], ['xbGraph', 1, 3],
    ['xbCircleFit', 3, 3], ['xbTriangleSet', 3, 3], ['xcBrowser', 3, 3], ['xcPlayer', 2, 3],
    ['xcLoading', 3, 3], ['xcMapPin', 2, 3], ['xcVending', 3, 3], ['xcFolder', 2, 3],
    ['xcScoreboard', 3, 3], ['xcWeather', 3, 3], ['xcBattery', 3, 3], ['xcPopups', 3, 3],
    ['xcGauge', 1, 3], ['xcChipCard', 3, 3], ['xcPaperCup', 3, 3], ['xcTshirt', 3, 3],
    ['xcHandheld', 3, 3], ['xcBlackboard', 3, 3], ['xcTruck', 3, 3], ['xcPlate', 3, 3],
    ['xcDropdown', 3, 3], ['xcSelect', 3, 3], ['xcRadio', 2, 3], ['xcFloppy', 3, 3],
    ['xcMegaphone', 1, 3], ['xcDrawers', 3, 3], ['xcPoll', 3, 3], ['xcAwning', 2, 3],
    ['xdHelix', 1, 3], ['xdConstellation', 1, 3], ['xdUpSide', 1, 3], ['xdPivotFan', 3, 3],
    ['xdSlowSpread', 1, 3], ['xdBentRoad', 1, 3], ['xdStaff', 1, 3], ['xdOverlap', 2, 3],
    ['xdKaraoke', 1, 3], ['xdPassing', 1, 3], ['xdChecker', 2, 3], ['xdSquareWave', 1, 3],
    ['xdAxisAlt', 1, 3], ['xdSkewSweep', 1, 3], ['xdStretchEcho', 3, 3], ['xdRipple', 1, 3],
    ['xdTrace', 3, 3], ['xdTide', 3, 3], ['tzWarichu', 1, 3], ['tzDetail', 3, 3],
    ['tzAxis', 1, 3], ['tzSlash', 1, 3], ['tzHorizon', 1, 3], ['tzFunnel', 1, 3],
    ['tzZoomBox', 1, 3], ['tzPointSym', 1, 3], ['tzCanon', 1, 3], ['wzByobu', 2, 3],
    ['wzNobori', 2, 3], ['wzSenjafuda', 2, 3], ['wzAndon', 2, 3], ['wzShikishi', 2, 3],
    ['wzBanzuke', 2, 3], ['wzTenugui', 2, 3], ['wzChikkan', 2, 3], ['wzShogi', 2, 3],
    ['wzNoshi', 2, 3], ['wzGenjiGumo', 2, 3], ['wzTorii', 2, 3], ['wzUchiwa', 3, 3],
    ['wzSudare', 3, 3], ['hrFlashlight', 6, 3], ['hrDoorGap', 6, 3], ['hrWallScrawl', 5, 3],
    ['hrCctv', 7, 3], ['hrOuija', 7, 3], ['hrMissing', 7, 3], ['hrWrongOne', 5, 3],
    ['hrRisingDark', 6, 3], ['hrRedacted', 5, 3], ['hrStaticTv', 6, 3], ['hrSpiritPhoto', 6, 3],
    ['hrWrongShadow', 7, 3], ['hzKeyhole', 6, 3], ['hzEmptyRoom', 4, 3], ['hzWrongCopy', 7, 3],
    ['hzHangSign', 6, 3], ['hzElevator', 4, 3], ['hzReflection', 7, 3], ['hzFogWindow', 7, 3],
    ['hzVoicemail', 6, 3], ['hzStreetLamp', 6, 3], ['hzTornNote', 6, 3], ['hzUnderDoor', 4, 3],
    ['hzSlats', 6, 3], ['hzStoppedClock', 5, 3], ['hzCloser', 7, 3], ['hzStairs', 6, 3],
  ];
  // ─── 2026-11-28 放出（jizura-release-audit.json；由稽核的 blocked.json 產生）───
  const RELEASE = {
    ext: {
      enter: [
        ['slice', 'c'], ['scramble', 'c'], ['slideWhole', 'n'], ['domino', 'n'], ['fold', 'n'],
        ['unroll', 'q'], ['strokeDraw', 'q'], ['outlineFill', 'n'], ['splitJoin', 'n'], ['vSlice', 'c'],
        ['shutter', 'n'], ['iris', 'n'], ['blinds', 'n'], ['checker', 'c'], ['randomOrder', 'c'],
        ['bounceBig', 'n'], ['squashDrop', 'n'], ['glitchIn', 'c'], ['echoIn', 'n'], ['whip', 'n'],
        ['waveIn', 'n'], ['spiralIn', 'n'], ['resolve', 'c'], ['magnet', 'n'], ['cursorSweep', 'n'],
        ['springIn', 'n'], ['pendulum', 'q'], ['rollIn', 'n'], ['slingshot', 'n'], ['rockSettle', 'n'],
        ['bounceBall', 'n'], ['snapRail', 'n'], ['fanOpen', 'q'], ['cylinder', 'n'], ['shuffle', 'c'],
        ['stopMotion', 'n'], ['ripple', 'q'], ['zipper', 'n'], ['tiltUp', 'n'], ['stickerPeel', 'n'],
        ['noteUnfold', 'q'], ['tornJoin', 'n'], ['splitFlap', 'c'], ['glint', 'n'], ['loupe', 'q'],
        ['filmFeed', 'c'], ['heatHaze', 'c'], ['interlace', 'c'], ['loadingBar', 'c'], ['dither', 'c'],
        ['odometer', 'c'], ['matrixRain', 'c'], ['hatchFill', 'n'], ['brushReveal', 'q'], ['inkDrop', 'q'],
        ['quarters', 'n'], ['printRegister', 'n'], ['echoCount', 'c'], ['liquidFill', 'q'], ['clockWipe', 'n'],
        ['bubbles', 'q'], ['tokoroten', 'n'], ['xfSunburst', 'n'],
      ],
      hold: [
        ['shimmer', 'q'], ['colorRun', 'n'], ['skewWobble', 'c'], ['beatHop', 'n'], ['hWave', 'n'],
        ['orbitSmall', 'q'], ['jelly', 'n'], ['scanBand', 'c'], ['noiseDrift', 'q'], ['zoomSlow', 'q'],
        ['stretchPulse', 'n'], ['echoTrail', 'c'], ['windGust', 'n'], ['dangle', 'q'], ['eqBounce', 'n'],
        ['glintSweep', 'q'], ['flipSwap', 'c'], ['shadowSway', 'q'], ['magnetJiggle', 'c'], ['typeRattle', 'c'],
        ['pluckString', 'n'], ['wzFurin', 'q'],
      ],
      exit: [
        ['slice', 'c'], ['scatter', 'n'], ['glitch', 'c'], ['foldOut', 'n'], ['squash', 'c'],
        ['collapse', 'n'], ['twist', 'n'], ['waveOut', 'n'], ['undraw', 'q'], ['outlineOut', 'n'],
        ['irisClose', 'n'], ['blindsClose', 'n'], ['checkerOut', 'c'], ['splitApart', 'n'], ['vSliceDrop', 'c'],
        ['melt', 'c'], ['scrambleOut', 'c'], ['glitchDissolve', 'c'], ['echoOut', 'q'], ['whipOut', 'n'],
        ['gravity', 'n'], ['burn', 'c'], ['shatterLite', 'c'], ['crumpleOut', 'n'], ['tearOut', 'n'],
        ['scorchOut', 'c'], ['scanOut', 'c'], ['stripesOut', 'n'], ['halftoneOut', 'q'], ['eraserOut', 'q'],
        ['vacuumOut', 'n'], ['sandOut', 'q'], ['shredOut', 'n'], ['dominoOut', 'n'], ['hingeOut', 'n'],
        ['rocketOff', 'n'], ['bounceOff', 'n'], ['balloonOff', 'q'], ['deflateOut', 'n'], ['hazeOut', 'q'],
        ['glassBreak', 'c'], ['zipOut', 'n'], ['clapShut', 'n'], ['slotOut', 'c'], ['clockOut', 'n'],
        ['matrixOut', 'c'], ['tornadoOut', 'n'], ['rollUpOut', 'n'], ['snakeOut', 'q'], ['flutterOut', 'q'],
        ['rollOff', 'n'], ['fanClose', 'n'], ['rgbSplitOut', 'c'], ['shockOut', 'n'], ['floodOut', 'q'],
        ['slashOut', 'n'], ['mosaicOut', 'c'], ['scribbleOut', 'n'], ['candleOut', 'q'], ['xjPanSmear', 'c'],
      ],
      decor: [
        ['grid', 'n'], ['stripes', 'n'], ['blobs', 'n'], ['bars', 'c'], ['shapes', 'n'],
        ['counter', 'n'], ['rings', 'n'], ['slash', 'c'], ['barcode', 'c'], ['reticle', 'c'],
        ['radar', 'c'], ['timecodeBar', 'c'], ['dateStamp', 'q'], ['qrBlock', 'c'], ['glitchRects', 'c'],
        ['concentricSquares', 'q'], ['triangleSpin', 'c'], ['lineBurst', 'n'], ['plusGrid', 'q'], ['guides', 'q'],
        ['spiralLine', 'q'], ['halftonePatch', 'n'], ['checkerStrip', 'n'], ['rainStreaks', 'c'], ['bokeh', 'q'],
        ['speedCorner', 'c'], ['risingParticles', 'c'], ['brushStroke', 'n'], ['tapePieces', 'n'], ['scribbleCircle', 'n'],
        ['crossOut', 'n'], ['highlightMark', 'n'], ['watermarkKanji', 'q'], ['verticalStrip', 'q'], ['romajiLine', 'q'],
        ['kamon', 'q'], ['seigaiha', 'q'], ['asanoha', 'q'], ['hanabi', 'q'], ['chochin', 'q'],
        ['shimenawa', 'q'], ['sensu', 'q'], ['tsukiKumo', 'q'], ['momiji', 'q'], ['namiGashira', 'n'],
        ['kasumi', 'q'], ['hexGrid', 'c'], ['spectrumRing', 'c'], ['dataColumns', 'c'], ['spinner', 'c'],
        ['headingTape', 'c'], ['glyphLock', 'c'], ['atomOrbit', 'c'], ['circuit', 'c'], ['swatches', 'n'],
        ['ruledLines', 'q'], ['registration', 'c'], ['punchHoles', 'q'], ['staple', 'n'], ['paperClip', 'n'],
        ['indexTabs', 'n'], ['vines', 'q'], ['cloudPuffs', 'q'], ['starField', 'q'], ['moonPhases', 'q'],
        ['bubbles', 'q'], ['smoke', 'q'], ['dandelion', 'q'], ['memphis', 'n'],
        ['zigzagRibbon', 'n'], ['polkaPatch', 'q'], ['stripeCircle', 'n'], ['decoCorners', 'q'], ['halfCircles', 'q'],
        ['loopArrows', 'n'], ['starburst', 'n'], ['tally', 'n'], ['cursorClick', 'c'], ['windowChrome', 'c'],
        ['progressBar', 'c'], ['toggleSwitch', 'n'], ['notifBell', 'n'], ['likeCounter', 'n'], ['mediaControls', 'n'],
        ['volumeBars', 'c'], ['xlFocusHunt', 'q'], ['xnAxes', 'q'], ['xnCalendar', 'n'],
      ],
      treat: [
        ['outlineFill', 'n'], ['doubleOutline', 'n'], ['extrude', 'n'], ['strike', 'c'], ['halftone', 'n'],
        ['stripes', 'n'], ['hatch', 'c'], ['dotted', 'q'], ['alternate', 'n'], ['wide', 'n'],
        ['tall', 'q'], ['echoOutline', 'c'], ['emphasisDots', 'q'], ['chrome', 'n'], ['rainbow', 'n'],
        ['glitchSplit', 'c'], ['shadowStack', 'n'], ['stencilGap', 'c'], ['waterline', 'q'], ['karaoke', 'n'],
        ['sizeWave', 'n'], ['rotateAlt', 'n'], ['baselineShift', 'n'], ['fauxBold', 'n'], ['circled', 'n'],
        ['reflection', 'q'], ['inline', 'n'], ['gradientSweep', 'n'], ['kerningWide', 'q'], ['outlineOffset', 'n'],
        ['toneShadow', 'n'], ['fadeChars', 'q'], ['cutShift', 'c'], ['spotChar', 'n'], ['xoDiagSplit', 'c'],
        ['xoEmboss', 'q'],
      ],
      cam: [
        ['floatNoise', 'q'], ['vertigo', 'c'], ['spiralIn', 'n'], ['jelly', 'n'], ['dutch', 'c'],
        ['bounce', 'n'], ['roll', 'c'],
      ],
    },
    extLayouts: [
      ['tyLineFocus', 1], ['xdFourUp', 0],
    ],
    fullOnly: {
      enter: ['assemble', 'crumple', 'windBlown', 'strokeOrder'],
      exit: ['explode', 'drift', 'dissolve'],
    },
    optin: {
      enter: [
        ['blur', 1, 'q', 0], ['flicker', 8, 'c', 1], ['blurStagger', 1, 'q', 0], ['zoomOut', 2, 'c', 1],
        ['inkBleed', 1, 'q', 0], ['neonOn', 9, 'c', 0], ['zoomAlt', 1, 'c', 0], ['overexpose', 1, 'c', 0],
        ['backlight', 3, 'q', 0], ['lightLeak', 3, 'q', 0], ['crtOn', 8, 'c', 1], ['invertBox', 10, 'n', 1],
        ['shadowFirst', 1, 'n', 0], ['xgFocusHunt', 1, 'q', 0],
      ],
      hold: [
        ['glitchtick', 8, 'c', 1], ['glitchJump', 8, 'c', 1], ['glowFlicker', 9, 'q', 0], ['flashBox', 8, 'c', 1],
        ['focusRack', 1, 'q', 0], ['xkFocusBreath', 1, 'q', 0],
      ],
      exit: [
        ['fall', 1, 'c', 0], ['blur', 1, 'q', 0], ['zoomThrough', 2, 'n', 1], ['blurOutStagger', 1, 'q', 0],
        ['backspace', 2, 'c', 1], ['sweepCover', 2, 'n', 1], ['peelOff', 1, 'n', 0], ['overexposeOut', 3, 'q', 0],
        ['lampOff', 9, 'c', 0], ['hrSwallow', 6, 'n', 1], ['xiInverseBand', 2, 'n', 1], ['xjFocusPull', 1, 'q', 0],
        ['xjThroughFocus', 1, 'c', 0], ['hzThumbSmear', 4, 'n', 1], ['wzShojiKage', 2, 'q', 1],
      ],
      decor: [
        ['lightLeak', 2, 'q', 1], ['sunRays', 2, 'q', 1],
      ],
      treat: [
        ['hrInkBleed', 5, 'n', 0], ['longShadow', 2, 'n', 1], ['softShadow', 1, 'q', 0], ['glow', 2, 'c', 1],
        ['boxed', 2, 'n', 1], ['neonOutline', 1, 'c', 0], ['sticker', 3, 'n', 0], ['monoGrid', 2, 'q', 1],
        ['focusPull', 1, 'q', 0], ['ransom', 2, 'c', 1],
      ],
      cam: [
        ['barrelRoll', 1, 'c', 0], ['focusIn', 1, 'q', 0], ['rackFocus', 1, 'q', 0], ['earthquake', 1, 'c', 0],
        ['snapPan', 1, 'c', 0], ['hrDutchSnap', 4, 'n', 1], ['knReadPan', 1, 'n', 0], ['whipIn', 1, 'c', 0],
        ['crashZoom', 1, 'c', 0], ['shakeHard', 1, 'c', 0], ['stepZoom', 1, 'c', 0], ['xqFocusHunt', 1, 'c', 0],
        ['kzSkidStop', 1, 'c', 0],
      ],
    },
    // [key, needs, where, 全畫面覆蓋率]
    optinLayouts: [
      ['tile', 3, 1, 0.597], ['wave', 1, 1, 0.148], ['huge', 3, 1, 0.454],
      ['gloss', 2, 3, 0.526], ['subtitleBar', 3, 1, 1], ['splitScreen', 2, 3, 0.566],
      ['panels', 3, 1, 0.671], ['filmstrip', 3, 1, 0.544], ['tunnel', 1, 1, 0.193],
      ['wordCloud', 1, 1, 0.144], ['crossBands', 3, 1, 0.308], ['neon', 1, 1, 0.223],
      ['keycaps', 2, 3, 0.352], ['zoomRepeat', 3, 1, 0.82], ['circleWords', 1, 1, 0.101],
      ['dotMatrix', 3, 1, 0.661], ['magazine', 3, 1, 0.653], ['newspaper', 3, 1, 0.924],
      ['vinyl', 3, 1, 0.485], ['cassette', 3, 1, 0.536], ['bookSpine', 3, 1, 0.759],
      ['polaroid', 3, 1, 0.684], ['stampSheet', 2, 3, 0.655], ['postcard', 3, 1, 0.588],
      ['letterPaper', 3, 1, 0.686], ['calendar', 2, 3, 0.44], ['chochin', 2, 3, 0.438],
      ['stationSign', 2, 3, 0.532], ['noren', 2, 3, 0.558], ['omikuji', 2, 3, 0.648],
      ['shoji', 3, 1, 1], ['nameTag', 2, 3, 0.52], ['stickyNotes', 2, 3, 0.527],
      ['karuta', 3, 1, 0.583], ['cylinder', 1, 1, 0.235], ['flipCards', 2, 3, 0.611],
      ['flag', 3, 1, 0.364], ['pile', 2, 3, 0.309], ['magnets', 3, 1, 0.907],
      ['bulbs', 3, 1, 0.579], ['billboard', 3, 1, 0.412], ['crowdBubbles', 2, 3, 0.366],
      ['crossword', 2, 3, 0.573], ['wordSearch', 3, 1, 0.859], ['puzzle', 3, 1, 0.407],
      ['shadowPlay', 3, 1, 0.479], ['kaleido', 3, 1, 0.637], ['dominoes', 1, 1, 0.248],
      ['burst', 3, 1, 0.604], ['wall', 3, 1, 0.802], ['zipper', 2, 3, 1],
      ['glitchGrid', 3, 1, 0.765], ['mosaicTiles', 3, 1, 0.533], ['contour', 3, 1, 0.647],
      ['halftoneBig', 2, 3, 0.357], ['xbCompGrid', 3, 1, 0.36], ['xbGradBars', 3, 1, 0.462],
      ['xcSheet', 3, 1, 0.463], ['xdCyclic', 1, 1, 0.134],
    ],
    fx: [
      ['zoom', 1], ['pixelSort', 0], ['interlace', 1], ['macroBlock', 0], ['halftone', 0],
      ['duotone', 0], ['ditherBit', 0], ['kaleido', 1], ['lightRays', 0], ['anamorphic', 0],
      ['heartbeat', 1], ['dustScratches', 0], ['filmAdvance', 1], ['ripple', 1], ['focusLines', 0],
      ['speedLines', 0], ['starGlint', 0], ['colorBars', 0], ['zoomStutter', 0], ['edgeDetect', 0],
      ['shatter', 1], ['defocus', 0], ['snapshot', 1], ['hrPassingShadow', 4], ['panelWipe', 0],
      ['irisTrans', 0], ['doors', 0], ['blindsTrans', 0], ['rgbSplit', 1], ['smear', 0],
      ['vhsRoll', 1], ['trackingNoise', 0], ['posterize', 1], ['hueShift', 1], ['tileShift', 1],
      ['filmBurn', 0], ['waveWarp', 0], ['pixelDrift', 0], ['lightSweep', 0], ['crtOff', 0],
      ['xrColumnDrop', 1], ['xrQuadCycle', 1], ['xrFlipTiles', 0], ['xrWaist', 1], ['xrSyncBend', 1],
      ['xrAccordion', 0], ['xrDiscTurn', 1], ['xrStretchWave', 0], ['xrDiagSlice', 0], ['xrRibbonTwist', 0],
      ['xrSlotReel', 1], ['xrCrossSplit', 0], ['xrWaterMirror', 0], ['xrBandRepeat', 0], ['xrNested', 1],
      ['xrThumbRow', 0], ['xrLoupe', 0], ['xrEdgeBars', 0], ['xrSpotlight', 0], ['xrExposureDip', 0],
      ['xrTileLights', 0], ['xrCrosshair', 0], ['xrZebra', 0], ['xrCrossFringe', 1], ['xrStripeMosaic', 0],
      ['xrFourTints', 0], ['xrScanBurst', 0], ['xrDotWave', 0], ['xrDropout', 0], ['xrTapeCrease', 0],
      ['xrMoire', 0], ['xrPixelSparks', 0], ['xrLetterSnap', 0], ['xrBlink', 0], ['xrBorderPunch', 0],
      ['xrCornerFold', 0], ['hzTear', 5], ['hzDrain', 4], ['hzClosingDark', 4], ['hzColdBreath', 4],
      ['hzFaint', 5], ['hzUpside', 4], ['kzShockArcs', 0], ['kzDustLanding', 0], ['kzBulldoze', 0],
      ['tzRuleFlash', 0], ['tzKnockBand', 0], ['tzColumnShift', 0], ['tzRegTicks', 0], ['tzGridFlash', 0],
      ['tzFrameStep', 0], ['wzHyoshigi', 0], ['wzShojiPass', 0], ['wzSumiShibuki', 0], ['wzOrime', 0],
      ['wzHanafubuki', 0], ['wzMaku', 0],
    ],
    trans: [
      ['hzSlideDown', 6], ['hzLinger', 6],
    ],
    bg: [
      ['bigChar', 0, 1], ['tzBgNumField', 0, 0], ['tzBgBigDigits', 0, 1], ['tzBgGlyphField', 0, 1], ['wzBgTatewaku', 0, 1],
    ],
  };
  const OPTIN_PARTS = {};
  for (const [g, rows] of Object.entries(OPTIN_PARTS_BASE)) OPTIN_PARTS[g] = rows.concat(RELEASE.optin[g] || []);
  for (const [g, rows] of Object.entries(RELEASE.optin)) if (!OPTIN_PARTS[g]) OPTIN_PARTS[g] = rows.slice();
  const OPTIN_LAYOUTS = OPTIN_LAYOUTS_BASE.concat(RELEASE.optinLayouts);
  // 「蓋住畫面」的大板版面（雜誌、報紙、看板、卡帶…）：全畫面覆蓋率 ≥ 0.4
  const COVER_LAYOUTS = RELEASE.optinLayouts.filter((r) => r[3] >= 0.4).map((r) => r[0]);

  // 濃厚恐怖再開高耗能會多出的恐怖部件數（needs 同時有恐怖與高耗能；不含閃爍類的）。
  // flashExcludeFull：置中／偏左／偏右另外排除的（轉接層的 DENSE_FLASH_EXCLUDE_FULL）
  function heavyHorrorCount(flashExcludeFull) {
    const ex = new Set(flashExcludeFull || []);
    const rows = Object.values(OPTIN_PARTS).flat().map((r) => [r[0], r[1], r[3] ? 3 : 1]).concat(OPTIN_LAYOUTS.map((r) => [r[0], r[1], r[2]]));
    const hit = rows.filter(([, needs]) => (needs & OPTIN_HORROR) && (needs & OPTIN_HEAVY) && !(needs & OPTIN_FLASHY));
    return { total: hit.length, sides: hit.filter(([, , where]) => where & 2).length, other: hit.filter(([k, , where]) => (where & 1) && !ex.has(k)).length };
  }

  // 濃厚恐怖在置中／偏左／偏右不收的兩個版面（大面積暗幕明滅，見轉接層 DENSE_FLASH_EXCLUDE_FULL 的說明）
  const DENSE_FLASH_EXCLUDE_FULL = ['hzStreetLamp', 'hzCloser'];
  // 面板提示文字用的數字（i18n 的 {jzHeavyHorror}／{jzHeavyHorrorSides}／{jzHeavyHorrorOther}）
  function hintVars() {
    const c = heavyHorrorCount(DENSE_FLASH_EXCLUDE_FULL);
    return { jzHeavyHorror: Math.max(c.sides, c.other), jzHeavyHorrorSides: c.sides, jzHeavyHorrorOther: c.other };
  }

  return Object.freeze({ OPTIN_HEAVY, OPTIN_LARGE, OPTIN_HORROR, OPTIN_FLASHY, OPTIN_PARTS, OPTIN_LAYOUTS, RELEASE, COVER_LAYOUTS,
    DENSE_FLASH_EXCLUDE_FULL, heavyHorrorCount, hintVars });
}));
