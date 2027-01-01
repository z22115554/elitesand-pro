'use strict';

// The original event switches still belong to overlay-show. Expose a view of
// them under the same channel contract without saving a second set of flags.
const E = require('../../public/js/alert-events');
const D = require('../../public/js/alert-design');
const { catalogs, DEFAULT_LOCALE } = require('../../public/js/i18n');

const controls = {
  sub:['alerts','subEnabled'], resub:['alerts','subEnabled'],
  follow:['alerts','followEnabled'], gift:['alerts','giftEnabled'],
  raid:['raid','enabled'], donation:['donations','enabled'],
};
function firstPreset(type) {
  const first = D.choices(type)[0];
  return ['preset', type, first.tier, first.index].join(':');
}
function project(type, settings, library) {
  const [group, key] = controls[type];
  const designId = library.active[type] || '';
  return {
    enabled:settings[group][key], designId,
    revision:library.items.find(item => item.id === designId)?.revision || '',
    staged:library.staged.includes(designId),
  };
}

function classicChannels({show, designs, art, compare, invalid, getLocale = () => DEFAULT_LOCALE}) {
  function all(library) {
    const settings = show.getSettings();
    return Object.fromEntries(E.native.map(type => [type,project(type,settings,library)]));
  }
  function save(type, value, expected) {
    const library = art.library();
    const before = project(type,show.getSettings(),library);
    compare(expected,before);
    const {enabled,designId} = value || {};
    if (typeof enabled !== 'boolean' || typeof designId !== 'string') invalid();
    art.check([designId]);
    const [group, key] = controls[type];
    let notPersisted = false;
    if (designId !== before.designId) {
      const record = library.items.find(item => item.id === designId);
      try {
        if (!designId || record?.event === type && !library.staged.includes(designId)) {
          designs.activate({event:type,id:designId});
        } else {
          // Conversions and selections with a pending edit are independent
          // works. Never replace the source or publish its other bindings.
          const design = art.resolve(designId,type,true);
          const source = record || library.examples.find(row => row.id === designId);
          const label = source?.name || design.tier.toUpperCase() + ' · ' + (design.variant + 1);
          designs.save({design,name:(art.title(type)+' · '+label).slice(0,80),apply:true});
        }
      } catch (err) {
        if (err.code === 'LIMIT_EXCEEDED') invalid(err.code,413);
        if (err.code === 'NOT_FOUND') invalid(err.code,404);
        throw err;
      }
    }
    if (enabled !== before.enabled) {
      show.updateSettings({[group]:{[key]:enabled}},() => {notPersisted = true;});
    }
    return {...project(type,show.getSettings(),art.library()),notPersisted};
  }
  function preview(type,config,sample) {
    if (typeof config?.designId !== 'string') invalid();
    const id = config.designId || firstPreset(type);
    art.check([id]);
    const payload = E.message(type, {
      ...sample, name:E.clean(sample.name,60), message:E.clean(sample.message,400), amount:sample.amountText,
    });
    if (type === 'follow') payload.titleOverride = (catalogs[getLocale()] || catalogs[DEFAULT_LOCALE])['alertShow.followTitle'];
    return {payload, design:art.resolve(id,type,true)};
  }
  return {all,save,preview};
}
module.exports = {classicChannels};
