/* Live activity snapshots are plain data. The server and editor drive the
 * same clock; callers decide when a cue should trigger an actual alert. */
(function (create) {
  if (typeof module === 'object' && module.exports) module.exports = create(require('./alert-events'));
  else window.AlertActivities = create(window.AlertEvents);
})(function (E) {
  'use strict';

  const phases = ['begin', 'progress', 'lock', 'end'];
  const warning = 10000, grace = 10000, thanks = 8000;
  const maxRows = 32, maxRetired = 256;
  const stamp = (n, fallback = 0) => Number.isFinite(n) && n >= 0 ? Math.floor(E.number(n, 1e14)) : fallback;
  const isVote = type => type === 'poll' || type === 'prediction';
  const clone = rows => rows.map(r => ({...r}));
  const totalOf = choices => E.number(choices.reduce((n, choice) => n + choice.value, 0));
  const active = row => row.phase === 'begin' || row.phase === 'progress';

  function project(row, clock) {
    const { expiresAt, startedAt, current, target } = row;
    const left = active(row) && expiresAt ? Math.max(0, expiresAt - clock) : 0;
    let progress = row.progress;
    if (target > 0) progress = current / target * 100;
    else if (isVote(row.type) && expiresAt > startedAt) progress = 100 * (1 - left / (expiresAt - startedAt));
    return { ...row, progress:Math.round(E.number(progress, 100) * 100) / 100,
      remaining:Math.ceil(left / 1000), clockOrigin:clock, choices:clone(row.choices), leaders:clone(row.leaders) };
  }

  // Keep the provider's answer for predictions. The highest bet is not
  // necessarily the winning outcome. A completed poll can have a tie.
  function winners(row) {
    if (!isVote(row.type) || row.phase !== 'end') return;
    if (['canceled','terminated','archived','invalid'].includes(row.key)) {
      row.winner = '';
      for (const c of row.choices) c.won = false;
      return;
    }
    if (!row.choices.some(c => c.won)) {
      if (row.winner) {
        for (const c of row.choices) c.won = row.winner === c.title;
      } else if (row.type === 'poll') {
        const top = Math.max(0, ...row.choices.map(c => c.value));
        for (const c of row.choices) c.won = top > 0 && c.value === top;
      }
    }
    if (!row.winner) row.winner = E.clean(row.choices.filter(c => c.won).map(c => c.title).join(' / '), 160);
  }

  function read(input, old, at, id) {
    const { type, phase } = input;
    const combined = { ...old, ...input };
    if (old && phase === 'end') {
      if (!input.choices?.length) combined.choices = old.choices;
      if (!input.leaders?.length) combined.leaders = old.leaders;
    }
    const live = E.live(combined);
    const voting = isVote(type);
    const total = voting && live.choices.length ? totalOf(live.choices) : live.total;
    const current = voting ? total : live.current;
    const metric = type === 'hype' && input.total != null ? 'total' : 'current';
    const delta = !old || input.recovery === true ? 0 : (metric === 'total' ? total : current) - old[metric];
    const row = {
      type, activityId:id, source:live.source || 'twitch', key:live.key, phase, at,
      startedAt:stamp(input.startedAt, old?.startedAt ?? at), expiresAt:stamp(input.expiresAt, old?.expiresAt),
      endedAt:phase === 'end' ? (old?.phase === 'end' ? old.endedAt : stamp(input.endedAt, at)) : 0,
      current, target:live.target, progress:live.progress, total, delta, level:live.level,
      title:live.title, unit:live.unit, winner:live.winner, choices:live.choices, leaders:live.leaders,
      recovery:input.recovery === true,
    };
    winners(row);
    return row;
  }

  // Ignore redeliveries and repeated snapshots that contain only a new
  // timestamp. The separate watermark still rejects older progress messages.
  function signature(row) {
    const { at, recovery, delta, ...visible } = row;
    return JSON.stringify(visible);
  }

  function create({ now = Date.now } = {}) {
    const states = new Map(), retired = new Set();
    const clock = () => stamp(now());
    // Present transient phases to the renderer without moving the provider
    // state machine backwards or firing an extra notification.
    function visible(entry,t) {
      const value=project(entry.row,t);
      if (active(value)) {
        if (entry.levelUntil>t) value.visualPhase='level';
        else if (value.expiresAt && value.expiresAt-t<=warning) value.visualPhase='ending';
      }
      return value;
    }
    const result = (entry, t, cues = [], changed = true) => ({
      changed, row:entry ? visible(entry,t) : null, cues,
    });
    function retire(key) {
      states.delete(key);
      retired.add(key);
      if (retired.size > maxRetired) retired.delete(retired.values().next().value);
    }
    function admit(row) {
      // Twitch can have several simultaneous goals, but only one live
      // Hype Train, poll or prediction of a given kind.
      if (row.type !== 'twitchGoal') {
        for (const [key, other] of states) {
          if (other.row.type !== row.type) continue;
          if (row.startedAt < other.row.startedAt || row.at < other.at) return false;
          retire(key);
        }
      }
      if (states.size >= maxRows) {
        const all = [...states];
        const victim = all.find(([,entry]) => entry.row.phase === 'end') ||
          all.find(([,entry]) => entry.row.type === 'twitchGoal');
        retire((victim || all[0])[0]);
      }
      return true;
    }
    function ending(entry, t, cues, silent) {
      const {row} = entry;
      const left = row.expiresAt - t;
      if (!entry.warned && active(row) && left > 0 && left <= warning) {
        entry.warned = true;
        if (!silent) cues.push('ending');
      }
    }
    function ingest(input) {
      const t = clock();
      const id = E.clean(input?.activityId, 128);
      if (!id || !E.activities.includes(input.type) || !phases.includes(input.phase) ||
        (input.phase === 'lock' && !isVote(input.type))) return result(null, t, [], false);
      const key = input.type + ':' + id;
      const old = states.get(key);
      const row = old?.row;
      const at = stamp(input.at, t);
      const eventId = E.clean(input.eventId, 200);
      const skip = () => result(old, t, [], false);
      if (retired.has(key) || (!old && input.phase === 'end' && input.recovery === true)) return skip();
      if (old) {
        if ((eventId && old.seen.has(eventId)) || at < old.at ||
          phases.indexOf(input.phase) < phases.indexOf(row.phase) || input.phase === 'begin') return skip();
      }
      const next = read(input, row, at, id);
      const expired = active(next) && next.expiresAt > 0 && t >= next.expiresAt;
      if (expired && next.type === 'prediction') next.phase = 'lock';
      if (!old && expired && next.type !== 'prediction' && t >= next.expiresAt + grace) return skip();
      if (!old && !admit(next)) return skip();
      const entry = old || {seen:new Set(), warned:false};
      if (eventId) {
        entry.seen.add(eventId);
        if (entry.seen.size > 64) entry.seen.delete(entry.seen.values().next().value);
      }
      entry.at = at;
      const sig = signature(next);
      if (old && old.signature === sig) {
        if (next.recovery) ending(entry, t, [], true);
        return skip();
      }
      entry.row = next;
      entry.signature = sig;
      if (next.phase === 'end' && row?.phase !== 'end') entry.removeAt = t + thanks;
      if (next.phase === 'lock' && next.type === 'poll') entry.removeAt = Math.max(t,next.expiresAt) + grace;
      states.set(key, entry);

      const cues = [];
      const silent = next.recovery || (expired && next.phase !== 'lock');
      if (!silent) {
        if (next.phase === 'progress') {
          const previousLevel = row?.level ?? E.number(input.previousLevel);
          const levelUp = next.type === 'hype' && previousLevel > 0 && next.level > previousLevel;
          if (levelUp) entry.levelUntil=t+2500;
          cues.push(levelUp ? 'level' : 'progress');
        } else if (next.phase !== row?.phase) cues.push(next.phase);
      }
      ending(entry, t, cues, silent);
      return result(entry, t, cues);
    }

    function tick() {
      const t = clock(), results = [];
      for (const [key, entry] of states) {
        const row = entry.row, expiry = row.expiresAt;
        if (entry.removeAt) {
          if (t < entry.removeAt) continue;
        } else if (row.type === 'prediction' && expiry && t >= expiry) {
          if (row.phase === 'lock') continue;
          entry.row = {...row, phase:'lock', at:t, delta:0, recovery:false};
          entry.signature = signature(entry.row);
          results.push(result(entry, t, ['lock']));
          continue;
        } else if (!expiry || t < expiry + grace) {
          const cues = [];
          const levelEnded = entry.levelUntil && t>=entry.levelUntil;
          if (levelEnded) delete entry.levelUntil;
          ending(entry, t, cues, false);
          if (cues.length || levelEnded && active(row)) {
            entry.row = {...row, at:t, delta:0, recovery:false};
            results.push(result(entry, t, cues));
          }
          continue;
        }
        retire(key);
        results.push({...result(entry, t), removed:true});
      }
      return results;
    }

    function snapshot() {
      const t = clock();
      return [...states.values()].map(entry => visible(entry,t));
    }
    function clear(type) {
      if (type === undefined) {
        states.clear();
        retired.clear();
      } else if (E.activities.includes(type)) {
        for (const [key, entry] of states) if (entry.row.type === type) states.delete(key);
        for (const key of retired) if (key.startsWith(type + ':')) retired.delete(key);
      }
    }
    return {ingest, snapshot, tick, clear};
  }

  function sample(type, phase = 'progress', options = {}) {
    if (!options || typeof options !== 'object') options = {};
    const index = ['begin','progress','level','ending','lock','end'].indexOf(phase);
    if (!E.activities.includes(type) || index < 0 || (phase === 'lock' && !isVote(type)) ||
      (phase === 'level' && type !== 'hype')) return null;
    const at = stamp(options.at, stamp(typeof options.now === 'function' ? options.now() : options.now, Date.now()));
    const id = E.clean(options.activityId, 128) || 'sample-' + type;
    const current = [100,650,120,890,980,1000][index];
    const target = 1000;
    const voting = isVote(type);
    const choices = E.sample().choices.map((c, i) => ({
      title:c.title, value:index === 0 ? 0 : c.value * index, won:phase === 'end' && i === 0,
    }));
    const titles = {hype:'Hype Train',twitchGoal:'1,000',poll:'Luna / Mika / Aki',prediction:'Luna / Mika / Aki'};
    const voteStatus = phase === 'end' ? (type === 'poll' ? 'completed' : 'resolved') : phase === 'lock' ? 'locked' : 'active';
    const keys = {hype:'regular',twitchGoal:'follow',poll:voteStatus,prediction:voteStatus};
    const ends = phase === 'end' || phase === 'lock';
    const seconds = [120,80,60,9,0,0][index];
    const sample = {
      type, activityId:id, source:'sample', at,
      phase:['level','ending'].includes(phase) ? 'progress' : phase, key:keys[type], title:titles[type],
      startedAt:Math.max(0, at - (120-seconds)*1000),
      expiresAt:type === 'twitchGoal' && phase !== 'ending' && !ends ? 0 : at + seconds*1000,
      level:type === 'hype' ? (index < 2 ? 1 : 2) : 0,
      current:voting ? totalOf(choices) : current, target:voting ? 0 : target,
      total:voting ? totalOf(choices) : current + (type === 'hype' && index >= 2 ? target : 0),
      choices:voting ? choices : [], leaders:type === 'hype' ? E.sample().leaders : [],
      winner:voting && phase === 'end' ? choices[0].title : '',
    };
    const clean = E.live({...sample, ...options});
    for (const k of ['title','key','source','unit','current','target','total','level','choices','leaders','winner']) sample[k] = clean[k];
    sample.startedAt = stamp(options.startedAt, sample.startedAt);
    sample.expiresAt = stamp(options.expiresAt, sample.expiresAt);
    sample.eventId = E.clean(options.eventId, 200) || [id,phase,at,sample.current,sample.level].join(':');
    // The isolated level preview has no preceding frames. A real stream
    // uses the previous level in its stored row.
    if (phase === 'level') sample.previousLevel = Math.max(0, sample.level - 1);
    if (options.recovery === true) sample.recovery = true;
    return sample;
  }
  return { create, sample };
});
