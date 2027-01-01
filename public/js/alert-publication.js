/* Store the old live design only while the saved draft differs. A queued
 * notification keeps its own immutable reference. IDs never leave the library. */
(function (create) {
  if (typeof module === 'object' && module.exports) module.exports = create();
  else window.AlertPublication = create();
})(function () {
  'use strict';
  function linked(state, external = []) {
    return new Set([...Object.values(state.active), ...state.rules.filter(r => r.enabled).flatMap(r => r.targets), ...external]);
  }
  function validate(state, raw, normalize, check) {
    if (!raw) return;
    check(Array.isArray(raw) && raw.length <= state.items.length);
    const ids = new Set();
    state.published = raw.map(row => {
      const item = state.items.find(i => i.id === row.id);
      check(item && !ids.has(row.id) && item.design.event === row.design?.event);
      ids.add(row.id);
      return {id:row.id, design:normalize(row.design)};
    });
  }
  function update(state, item, body, isLinked, check) {
    const previous = state.items.find(i => i.id === item.id);
    if (body.expectedRevision != null) check(body.expectedRevision === (previous?.revision || ''), 'CONFLICT');
    const saved = state.published?.find(row => row.id === item.id);
    const rest = (state.published || []).filter(row => row.id !== item.id);
    if (body.isolate && previous && isLinked && body.apply !== true) {
      check(item.design.event === previous.design.event, 'DESIGN_IN_USE');
      const design = saved?.design || previous.design;
      if (JSON.stringify(item.design) !== JSON.stringify(design)) rest.push({id:item.id,design});
    }
    return rest;
  }
  function status(state, external = []) {
    const staged = (state.published || []).map(row => row.id);
    const refs = [...linked(state,external)];
    return { ...(staged.length ? {staged} : {}), ...(refs.length ? {linked:refs} : {}) };
  }
  return { validate, linked, update, status };
});
