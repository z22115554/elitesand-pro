'use strict';
// Layer 1 (director-rules.json) + Layer 2 (song-timeline.json) engine for 聲嶼 Live Stage.
// Shared across Auto-Director, Pro Switcher, Rescue Bust, Basic One-Click UI, and future local MCP AI overrides.

const DEFAULT_DIRECTOR_RULES = (typeof LiveStageDefaults!=='undefined'
  ? LiveStageDefaults : require('./schema/live-stage-defaults.js')).rules;

const STYLE_PERSONALITIES = {
  concert: {
    title: '大型演唱會',
    pace: 1.0, rate: 0.64, fx: 2, transition: 'cut', seconds: 0.8,
    weights: [4, 3, 2, 4, 3, 3],
    holdScale: 0.96, hardCutRatio: 0.81,
    allowSplit1x3: true, maxSplits: 2,
    allowFlash: true, flashThreshold: 0.22, flashCooldown: 3,
    allowDoubleExposure: true, keyGap: 6,
    allowVenueWide: true, maxVenueWide: 2,
    allowLinked: true, maxLinked: 1,
    lyricPolicy: 'rich', forceWall: true, forceLed: true
  },
  studio: {
    title: '電視音番',
    pace: 0.88, rate: 0.64, fx: 1, transition: 'cut', seconds: 0.8,
    weights: [3, 6, 4, 2, 1, 1],
    holdScale: 1.02, hardCutRatio: 0.95,
    allowSplit1x3: false, maxSplits: 0,
    allowFlash: false, flashThreshold: 0.99, flashCooldown: 99,
    allowDoubleExposure: true, keyGap: 9,
    allowVenueWide: true, maxVenueWide: 1,
    allowLinked: true, maxLinked: 1,
    lyricPolicy: 'clean', forceWall: false, forceLed: false
  },
  ballad: {
    title: '抒情 MV',
    pace: 0.72, rate: 0.64, fx: 1, transition: 'mix', seconds: 1.6,
    weights: [4, 4, 4, 1, 1, 1],
    holdScale: 1.18, hardCutRatio: 0.78,
    allowSplit1x3: false, maxSplits: 0,
    allowFlash: false, flashThreshold: 0.99, flashCooldown: 99,
    allowDoubleExposure: true, keyGap: 5,
    allowVenueWide: true, maxVenueWide: 2,
    allowLinked: true, maxLinked: 2,
    lyricPolicy: 'calm', forceWall: false, forceLed: false
  },
  cinema: {
    title: '電影長鏡',
    pace: 0.45, rate: 0.4, fx: 1, transition: 'mix', seconds: 2.0,
    weights: [3, 4, 4, 3, 3, 1],
    holdScale: 1.48, hardCutRatio: 0.82,
    allowSplit1x3: false, maxSplits: 0,
    allowFlash: false, flashThreshold: 0.99, flashCooldown: 99,
    allowDoubleExposure: true, keyGap: 8,
    allowVenueWide: true, maxVenueWide: 3,
    allowLinked: true, maxLinked: 2,
    lyricPolicy: 'minimal', forceWall: false, forceLed: false
  },
  rock: {
    title: '搖滾／偶像現場',
    pace: 1.36, rate: 1.0, fx: 2, transition: 'cut', seconds: 0.45,
    weights: [3, 4, 3, 3, 5, 3],
    holdScale: 0.84, hardCutRatio: 0.78,
    allowSplit1x3: true, maxSplits: 3,
    allowFlash: true, flashThreshold: 0.17, flashCooldown: 2,
    allowDoubleExposure: true, keyGap: 7,
    allowVenueWide: true, maxVenueWide: 1,
    allowLinked: false, maxLinked: 0,
    lyricPolicy: 'rich', forceWall: true, forceLed: false
  },
  lyricpv: {
    title: '文字 PV 敘事',
    pace: 0.86, rate: 0.64, fx: 2, transition: 'cut', seconds: 1.0,
    weights: [5, 2, 1, 5, 2, 2],
    holdScale: 1.06, hardCutRatio: 0.90,
    allowSplit1x3: false, maxSplits: 0,
    allowFlash: true, flashThreshold: 0.24, flashCooldown: 5,
    allowDoubleExposure: true, keyGap: 10,
    allowVenueWide: true, maxVenueWide: 2,
    allowLinked: false, maxLinked: 0,
    lyricPolicy: 'typography', forceWall: false, forceLed: false
  },
  minimal: {
    title: '純淨清唱',
    pace: 0.45, rate: 0.4, fx: 0, transition: 'cut', seconds: 1.4,
    weights: [6, 6, 2, 1, 0, 0],
    holdScale: 1.24, hardCutRatio: 0.96,
    allowSplit1x3: false, maxSplits: 0,
    allowFlash: false, flashThreshold: 0.99, flashCooldown: 99,
    allowDoubleExposure: false, keyGap: 99,
    allowVenueWide: false, maxVenueWide: 0,
    allowLinked: false, maxLinked: 0,
    lyricPolicy: 'sub', forceWall: false, forceLed: false
  }
};

function resolveEffectiveStyle(styleKey, audioObj, sceneName) {
  if (styleKey === 'fast') return 'fast';
  if (styleKey && styleKey !== 'auto' && STYLE_PERSONALITIES[styleKey]) return styleKey;
  if(sceneName==='studio')return 'minimal';
  const pace = audioObj?.visualPace || 'mid';
  const hotRms = audioObj?.pulse?.hotRms ?? 0.84;
  const bpm = audioObj?.bpm || 110;
  // Tempo alone cannot distinguish a power ballad or half-time rock song.
  if ((pace === 'slow' || bpm < 92) && hotRms < .78) return 'ballad';
  if (pace === 'fast' && (hotRms >= .84 || bpm >= 142) ||
      pace === 'mid' && bpm >= 126 && hotRms >= .90) return 'rock';
  return 'concert';
}

function activeStylePersonality() {
  const key = resolveEffectiveStyle(
    typeof opts !== 'undefined' ? opts.style : 'auto',
    typeof track !== 'undefined' ? track?.audio : null,
    typeof track !== 'undefined' ? track?.world?.scene : ''
  );
  const style=key==='fast'?STYLE_PERSONALITIES.rock:STYLE_PERSONALITIES[key] || STYLE_PERSONALITIES.studio;
  const profile=directorProfileFor(key);
  return {key,...style,flashCooldown:profile.flashCooldown??style.flashCooldown,
    hardCutRatio:profile.hardCutMinRatio??style.hardCutRatio,
    weights:profile.weights,pace:profile.motionSpeed,rate:profile.cutRate,
    fx:profile.fxLevel,seconds:profile.transitionSec,transition:profile.defaultTransition};
}

let DIRECTOR_RULES = JSON.parse(JSON.stringify(DEFAULT_DIRECTOR_RULES));
let activeSourceType = 'cutout';
const quickTweaks = { steady: false, moreSinger: false, lessFx: false };
let lastMcpPatchReport = {
  valid: true,
  fallbackApplied: false,
  reason: 'none',
  rejectedTargets: []
};

const VALID_SECTIONS = new Set(['intro', 'verse', 'pre_chorus', 'chorus', 'ochisabi', 'interlude', 'bridge', 'outro']);
const VALID_ROLES = new Set(['vistas', 'figures', 'halves', 'faces', 'emptyStage']);
const VALID_TRANSITIONS = new Set(['cut', 'mix', 'flash', 'wipe', 'dip', 'dve', 'glyph',
  'venueZoom','venueBeam','venueLed','venueCrowd','slash']);
const VALID_LIGHTS = new Set(['auto', 'venue', 'blue', 'warm', 'violet', 'show']);
const VALID_WALLS = new Set(['auto', 'off', 'text', 'live', 'feed', 'silk', 'tunnel', 'bars',
 'eclipseVortex', 'shutterGrid', 'monolithText', 'radialSunburst', 'kaleidoPrism', 'starfieldWarp']);
const VALID_ATMO = new Set(['auto', 'off', 'mist', 'dust', 'rays', 'laser', 'laserBreak', 'confetti']);
const VALID_LYRIC_TYPES = new Set([
  'auto', 'side', 'sideWide', 'sideStrong', 'solo', 'mark', 'pulse', 'orbit', 'echo', 'fly', 'mask', 'stage',
  'gleam', 'peel', 'slats', 'print', 'relay', 'tide', 'sub', 'floor', 'halo', 'columnText'
]);

function directorRuleFor(sectionLabel) {
  return DIRECTOR_RULES.sections[sectionLabel] || DIRECTOR_RULES.sections.verse;
}
function directorProfileFor(key) {
  return DIRECTOR_RULES.profiles[key] || DIRECTOR_RULES.profiles.mid;
}
function hardCutMinFor(style) {
  const base=DIRECTOR_RULES.constraints.hardCutMinRatio;
  const profile=directorProfileFor(style.key);
  // A stricter supplied global limit still wins. Gentle profiles retain the house budget.
  const useProfile=profile.hardCutMinRatio!=null&&!quickTweaks.lessFx&&opts.fx>0&&
    track.world.scene!=='studio'&&base===DEFAULT_DIRECTOR_RULES.constraints.hardCutMinRatio;
  return Math.max(style.hardCutRatio,useProfile?profile.hardCutMinRatio:base);
}
function sourceCapabilitiesFor(kind = activeSourceType) {
  return DIRECTOR_RULES.sourceCapabilities[kind] || DIRECTOR_RULES.sourceCapabilities.cutout;
}
function rollCapFor(kind = activeSourceType) {
  return DIRECTOR_RULES.constraints.rollMaxDegBySource[kind] ?? 15;
}
function loadDirectorRules(custom) {
  if (!custom?.profiles || !custom?.sections) return {valid:false,reason:'missing_required_sections_or_profiles'};
  // Apply only known properties and retain nested safety defaults in partial packs.
  const merge=(base,patch)=>{
    if(patch===undefined)return base;
    if(Array.isArray(base)){
      if(!Array.isArray(patch)||!patch.length||patch.some(v=>typeof v!==typeof base[0]))throw Error('array');
      return patch.slice();
    }
    if(base && typeof base==='object'){
      if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('object');
      for(const k of Object.keys(base))base[k]=merge(base[k],patch[k]);
      return base;
    }
    if(typeof base!==typeof patch||typeof patch==='number'&&!Number.isFinite(patch))throw Error('type');
    return patch;
  };
  try{
    const next=merge(JSON.parse(JSON.stringify(DEFAULT_DIRECTOR_RULES)),custom);
    const range=r=>r.min>=.5&&r.max>=r.min&&r.max<=60;
    for(const p of Object.values(next.profiles)){
      if(p.hardCutMinRatio!=null&&(p.hardCutMinRatio<0||p.hardCutMinRatio>1||
        !Number.isInteger(p.flashCooldown)||p.flashCooldown<1))throw Error('profile');
      if(!range(p.holdRangeSec)||p.weights.length<6||!p.weights.some(x=>x>0)||p.weights.some(x=>x<0)||
        !(p.motionSpeed>0&&p.motionSpeed<=4&&p.cutRate>=.1&&p.cutRate<=4)||!VALID_TRANSITIONS.has(p.defaultTransition))throw Error('profile');
    }
    for(const s of Object.values(next.sections)){
      if(!range(s.holdSeconds)||!s.shotPool.every(r=>VALID_ROLES.has(r))||!s.shotPool.some(r=>r!=='emptyStage')||
        !s.transitions.every(k=>VALID_TRANSITIONS.has(k))||!VALID_LIGHTS.has(s.lighting))throw Error('section');
    }
    const c=next.constraints;
    if(!/^\d+\.\d+\.\d+$/.test(next.version)||c.hardCutMinRatio<0||c.hardCutMinRatio>1||
       c.minHardCutAngleDeg<0||c.minHardCutAngleDeg>90||c.mixMinScaleJump<1||c.mixMinScaleJump>3||
       next.bpmPolicy.beatSnapWindowSec<0||next.bpmPolicy.beatSnapWindowSec>.5)throw Error('constraints');
    DIRECTOR_RULES=next;
  }catch(error){return {valid:false,reason:'invalid_'+error.message}}
  return {valid:true,version:DIRECTOR_RULES.version};
}

function resolveSongMultiplier() {
  const pulse = track?.audio?.pulse;
  if (pulse?.half) return 0.5;
  if (pulse?.double) return 2;
  return 1;
}

function exportSongTimeline() {
  if (typeof track === 'undefined' || !track || !Array.isArray(plan) || !plan.length) return null;
  const parts = (sourceShots?.parts || track.meta.sections || []).map((s, idx) => ({
    start: +Number(s.start || 0).toFixed(3),
    end: +Math.max(Number(s.start || 0) + 0.01, Number(s.end || track.meta.duration)).toFixed(3),
    label: VALID_SECTIONS.has(s.label) ? s.label : 'verse',
    index: Number.isInteger(s.index) ? s.index : idx,
    last: Boolean(s.last),
    energy: +Math.max(0, Math.min(1, Number(s.energy ?? 0.5))).toFixed(3),
    isOchisabi: Boolean(s.isOchisabi || s.label === 'ochisabi')
  }));

  const cuesOut = plan.map((s, i) => {
    const edit = s.cueEdit || {};
    const rawRole = s.emptyStage ? 'emptyStage' : (VALID_ROLES.has(s.role) ? s.role : 'figures');
    const rawTrans = s.length > 0 && VALID_TRANSITIONS.has(s.transition) ? s.transition : 'cut';
    const rawLight = sceneIntent(s.start,s,i,null).light;
    const rawWall = edit.wall || s.wall || 'auto';
    const rawType = edit.typeStyle || s.lyricType || 'auto';
    const rawAtmo = edit.atmosphere || s.atmosphere || 'auto';
    const keyEnabled = Boolean(s.key);
    const keySrc = s.src != null ? s.src : (opts.keySrc ?? 2);
    const keyOpacity = Math.max(0, Math.min(100, Number(edit.opacity ?? opts.opacity ?? 33)));
    return {
      id: s.cueId || ('cue-' + String(i + 1).padStart(3, '0')),
      start: +Number(s.start).toFixed(3),
      end: +Math.max(Number(s.start) + 0.01, Number(s.end)).toFixed(3),
      section: VALID_SECTIONS.has(s.section) ? s.section : 'verse',
      cam: Math.max(0, Math.min(11, Number(s.id || 0))),
      role: rawRole,
      rigChoice: String(s.rig?.choice || presets[s.id] || 'figuresFront'),
      transition: rawTrans,
      transitionSec: rawTrans === 'cut' ? 0 : +Math.max(0, Math.min(10, Number(s.length || 0))).toFixed(3),
      lighting: VALID_LIGHTS.has(rawLight) ? rawLight : 'auto',
      wall: VALID_WALLS.has(rawWall) ? rawWall : 'auto',
      lyricType: VALID_LYRIC_TYPES.has(rawType) ? rawType : 'auto',
      atmosphere: VALID_ATMO.has(rawAtmo) ? rawAtmo : 'auto',
      key: {
        enabled: keyEnabled,
        src: typeof keySrc === 'number' ? Math.max(0, Math.min(11, keySrc)) : 'still',
        opacity: keyEnabled ? keyOpacity : 0
      },
      split1x3: Boolean(s.split1x3),
      emptyStage: Boolean(s.emptyStage),
      locked: Boolean(edit.locked),
      overrideBy: s.overrideBy || (edit.locked || edit.cam != null || edit.transition ? 'user' : 'auto')
    };
  });

  const wallPolicy = opts.wall === 'off' ? 'always_off' : opts.wall === 'auto' ? 'auto' : 'always_on';
  const generatedBy = cuesOut.some(c => c.overrideBy === 'mcp')
    ? 'mcp'
    : cuesOut.some(c => c.overrideBy === 'user')
      ? 'manual'
      : 'auto';

  return {
    schemaVersion: '1.0.0',
    generatedBy,
    songId: String(track.meta.id || 'local-track'),
    meta: {
      title: String(track.meta.title || 'Untitled'),
      artist: String(track.meta.artist || ''),
      duration: +Math.max(0.1, Number(track.meta.duration || 1)).toFixed(3)
    },
    tempo: {
      rawBpm: +Math.max(1, Number(track.audio.rawBpm || track.audio.bpm || 110)).toFixed(2),
      resolvedBpm: +Math.max(1, Number(track.audio.bpm || 110)).toFixed(2),
      multiplier: resolveSongMultiplier(),
      timeSignature: track.audio.timeSignature === '3/4' ? '3/4' : '4/4',
      visualPace: ['slow', 'mid', 'fast'].includes(track.audio.visualPace) ? track.audio.visualPace : 'mid',
      reason: String(track.audio.pulse?.reason || 'raw')
    },
    stage: {
      scene: String(track.world?.scene || 'philharmonic'),
      showHasWall: Boolean(typeof showHasWall !== 'undefined' ? showHasWall : false),
      wallPolicy
    },
    sections: parts,
    cues: cuesOut,
    mcpPatchContract: {
      rulesVersion: DIRECTOR_RULES.version,
      respectLockedCues: true,
      valid: Boolean(lastMcpPatchReport.valid),
      fallbackApplied: Boolean(lastMcpPatchReport.fallbackApplied),
      reason: String(lastMcpPatchReport.reason || 'none'),
      rejectedTargets: Array.isArray(lastMcpPatchReport.rejectedTargets) ? lastMcpPatchReport.rejectedTargets.slice() : []
    }
  };
}

function applyTimelinePatch(patch) {
  const report = {
    patchId: patch?.patchId || ('patch-' + Date.now()),
    valid: true,
    fallbackApplied: false,
    reason: 'ok',
    appliedCount: 0,
    rejectedTargets: []
  };
  if (!patch || typeof patch !== 'object' || !Array.isArray(patch.operations)) {
    report.valid = false;
    report.fallbackApplied = true;
    report.reason = 'invalid_patch_envelope';
    lastMcpPatchReport = report;
    return report;
  }
  if (!Array.isArray(plan) || !plan.length) {
    report.valid = false;
    report.fallbackApplied = true;
    report.reason = 'timeline_not_initialized';
    lastMcpPatchReport = report;
    return report;
  }
  const respectLocked = patch.respectLockedCues !== false;
  const caps = sourceCapabilitiesFor();
  const finishEdit = typeof timelineMonitor === 'function' && timelineMonitor.beginPatch?.();
  let scoreChanged = false;

  for (const op of patch.operations) {
    if (!op || !['cue', 'section'].includes(op.scope) || typeof op.targetId !== 'string' || !op.fields || typeof op.fields !== 'object') {
      report.fallbackApplied = true;
      report.rejectedTargets.push(String(op?.targetId || 'unknown'));
      continue;
    }
    if (op.scope === 'section') {
      const [label, idxStr] = op.targetId.split('#');
      const idx = Number(idxStr);
      const sec = (sourceShots?.parts || []).find(s => s.label === label && (Number.isNaN(idx) || s.index === idx));
      if (!sec) {
        report.fallbackApplied = true;
        report.rejectedTargets.push(op.targetId);
        continue;
      }
      if (typeof op.fields.isOchisabi === 'boolean') {
        sec.isOchisabi = op.fields.isOchisabi;
        if (op.fields.isOchisabi) sec.label = 'ochisabi';
        report.appliedCount++;
      }
      continue;
    }

    // Cue-level patch
    const cueIdx = plan.findIndex((s, i) => (s.cueId || ('cue-' + String(i + 1).padStart(3, '0'))) === op.targetId);
    if (cueIdx < 0) {
      report.fallbackApplied = true;
      report.rejectedTargets.push(op.targetId);
      continue;
    }
    const shot = plan[cueIdx];
    if (respectLocked && shot.cueEdit?.locked) {
      report.fallbackApplied = true;
      report.rejectedTargets.push(op.targetId + ':locked');
      continue;
    }
    const f = op.fields;
    const edit = { ...shot.cueEdit };
    let changed = false;

    if (typeof f.cam === 'number' && Number.isInteger(f.cam) && f.cam >= 0 && f.cam < rigs.length) {
      shot.id = f.cam;
      if (typeof rigs[f.cam] !== 'undefined') shot.rig = copy(rigs[f.cam]);
      edit.cam = f.cam;
      if (edit.locked) edit.lockedRig = copy(shot.rig);
      changed = true;
    }
    if (typeof f.transition === 'string' && VALID_TRANSITIONS.has(f.transition)) {
      shot.transition = f.transition === 'cut' ? 'mix' : f.transition;
      if (f.transition === 'cut') shot.length = 0;
      else if (typeof f.transitionSec === 'number' && f.transitionSec > 0 && f.transitionSec <= 10) {
        shot.length = Math.min(f.transitionSec, (shot.end - shot.start) * 0.45);
      } else if (!shot.length) {
        shot.length = Math.min(f.transition === 'flash' ? 0.42 : opts.seconds, (shot.end - shot.start) * 0.4);
      }
      edit.transition = f.transition;
      if (shot.length) edit.seconds = shot.length;
      else delete edit.seconds;
      changed = true;
    } else if (typeof f.transitionSec === 'number' && f.transitionSec >= 0 && f.transitionSec <= 10) {
      shot.length = Math.min(f.transitionSec, (shot.end - shot.start) * 0.45);
      edit.transition = shot.length ? shot.transition : 'cut';
      if (shot.length) edit.seconds = shot.length;
      else delete edit.seconds;
      changed = true;
    }
    if (typeof f.lighting === 'string' && VALID_LIGHTS.has(f.lighting)) {
      edit.light = f.lighting;
      changed = true;
    }
    if (typeof f.wall === 'string' && VALID_WALLS.has(f.wall)) {
      edit.wall = f.wall;
      changed = true;
    }
    if (typeof f.lyricType === 'string' && VALID_LYRIC_TYPES.has(f.lyricType)) {
      edit.typeStyle = f.lyricType;
      changed = true;
    }
    if (typeof f.atmosphere === 'string' && VALID_ATMO.has(f.atmosphere)) {
      edit.atmosphere = f.atmosphere;
      changed = true;
    }
    if (typeof f.split1x3 === 'boolean') {
      shot.split1x3 = f.split1x3 && !shot.key && !shot.emptyStage;
      edit.split1x3 = shot.split1x3;
      if(shot.split1x3)shot.splitRigs=buildSplit1x3Rigs(shot.start,shot.end-shot.start,cueIdx);
      changed = true;
    }
    if (typeof f.emptyStage === 'boolean' && f.emptyStage && typeof emptyCutawayRig === 'function') {
      shot.rig = emptyCutawayRig(shot.id, shot.start, shot.end - shot.start, cueIdx + 7);
      shot.emptyStage = true;
      shot.key = false;
      shot.split1x3 = false;
      edit.emptyStage = true;
      edit.split1x3 = false;
      edit.key = 'off';
      delete edit.keySrc;
      changed = true;
    }
    if (f.key && typeof f.key === 'object') {
      if (f.key.enabled === false) {
        shot.key = false;
        edit.key = 'off';
        delete edit.keySrc;
        changed = true;
      } else if (f.key.enabled === true && caps.allowDoubleExposure && typeof pairClear === 'function') {
        const src = typeof f.key.src === 'number' && rigs[f.key.src] ? f.key.src : (shot.src ?? 2);
        const cand = rigs[src];
        const mid = shot.start + (shot.end - shot.start) * 0.5;
        if (cand && !shot.emptyStage && pairClear(snapshot(shot.rig, mid), snapshot(cand, mid))) {
          shot.key = true;
          shot.src = src;
          shot.keyRig = cand;
          shot.split1x3 = false;
          edit.key = 'on';
          edit.keySrc = src;
          edit.split1x3 = false;
          if (Number.isFinite(f.key.opacity)) edit.opacity = clamp(f.key.opacity, 0, 100);
          changed = true;
        } else {
          report.fallbackApplied = true;
          report.rejectedTargets.push(op.targetId + ':double_exposure_unsafe');
        }
      }
    }
    if (changed) {
      // Keep the same effective timestamp as editFor() when several authored
      // cues are grouped at a slower cut rate. Leave earlier anchors intact.
      let anchor;
      for (const t of cuesByTime.keys()) {
        if (t >= shot.start - .001 && t < shot.end - .001 && (anchor == null || t > anchor)) anchor = t;
      }
      cuesByTime.set(anchor ?? shot.start, edit);
      shot.cueEdit = edit;
      shot.overrideBy = 'mcp';
      scoreChanged = true;
      report.appliedCount++;
    }
  }
  if (report.rejectedTargets.length && !report.appliedCount) {
    report.valid = false;
    report.reason = 'all_operations_rejected';
  } else if (report.rejectedTargets.length) {
    report.reason = 'partial_fallback';
  }
  lastMcpPatchReport = report;
  if (scoreChanged) {
    saveScore();
    paintCues();
    if ($('scoring')?.open) {
      listCues();
      chooseCue(selectedShot, false);
    }
  }
  if (report.appliedCount) {
    if (finishEdit) finishEdit();
    if (typeof invalidate === 'function') invalidate();
  }
  return report;
}

if (typeof module !== 'undefined') {
  module.exports = { DEFAULT_DIRECTOR_RULES, STYLE_PERSONALITIES, resolveEffectiveStyle, activeStylePersonality, loadDirectorRules, directorRuleFor, directorProfileFor, sourceCapabilitiesFor, rollCapFor };
}
