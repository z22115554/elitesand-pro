(function () {
  'use strict';

  const styles = ['bauble', 'stocking', 'gingerbread', 'gift', 'snowflake'];
  const el = (suffix) => document.getElementById(`christmas-${suffix}`);
  const t = (key) => I18n.t(`christmas.${key}`);
  const params = new URLSearchParams(location.search);
  if (['card', 'cardwall'].includes(params.get('part'))) {
    ChristmasCardOverlay.start(params.get('part'));
    return;
  }
  const artSlots = fetch('/assets/christmas/manifest.json')
    .then((response) => response.ok ? response.json() : {})
    .then((data) => new Set(data.slots || []))
    .catch(() => new Set());

  async function fillArt(container, slot) {
    if (!(await artSlots).has(slot) || !container.isConnected) return;
    const img = new Image();
    img.alt = '';
    img.onload = () => {
      container.append(img);
      container.classList.add('has-art');
    };
    img.src = `/assets/christmas/${slot}.webp`;
  }
  fillArt(el('tree-art'), 'tree');
  fillArt(el('star'), 'star');
  fillArt(el('celebration'), 'celebration');

  const lights = [];
  // 由下往上分六層，每層沿樹枝弧線排列。
  const branches = [[81, 34, 7], [69, 30, 6], [57, 24, 5], [45, 18, 4], [33, 12, 3], [21, 6, 2]];
  for (const [height, width, count] of branches) {
    for (let i = 0; i < count; i++) {
      const position = (2 * i) / (count - 1) - 1;
      const light = document.createElement('i');
      light.style.left = `${50 + position * width}%`;
      light.style.top = `${height - position ** 2 * 5}%`;
      lights.push(light);
    }
  }
  el('lights').append(...lights);

  function buildTag(donation, { isNew, money, div }) {
    const tag = div(`christmas-tag${isNew ? ' is-new' : ''}`);
    tag.dataset.style = donation.style;
    const ornament = div('christmas-ornament');
    fillArt(ornament, donation.style);
    const label = div('christmas-tag-label');
    const name = div('christmas-tag-name');
    name.textContent = donation.name;
    const amount = div('christmas-tag-amount');
    amount.textContent = donation.originalAmount || money(donation.amount);
    label.append(name, amount);
    tag.append(ornament, label);
    return tag;
  }

  const candle = el('candle');
  let candleState = null;
  let candleTimer = null;
  let extinguishTimer = null;
  const candleDemo = params.get('part') === 'candle' && params.get('demo') === '1';
  function renderCandle() {
    candle.hidden = !candleState && !candleDemo;
    el('candle-name').textContent = candleDemo ? t('demoName') : candleState?.name || t('host');
  }
  SocketClient.on('christmas:candle', (state) => {
    clearTimeout(candleTimer);
    clearTimeout(extinguishTimer);
    candleState = state;
    renderCandle();
    if (!state || candleDemo) return;

    // 火焰在回復音量的階段熄滅，名牌維持原本的顯示時間。
    const remainingHold = state.holdUntil - state.serverTime;
    candleTimer = setTimeout(() => {
      candleState = null;
      renderCandle();
    }, Math.max(0, remainingHold + ChristmasVolume.FADE_MS));

    if (remainingHold > 0) {
      candle.dataset.phase = 'lit';
      extinguishTimer = setTimeout(() => {
        candle.dataset.phase = 'extinguishing';
      }, remainingHold);
    } else {
      candle.dataset.phase = 'extinguishing';
    }
  });
  window.addEventListener('i18n:change', () => {
    document.title = t('defaultTitle');
    renderCandle();
  });
  renderCandle();

  SeasonalOverlay.start({
    prefix: 'christmas',
    parts: ['tree', 'ornaments', 'candle'],
    styles,
    fallbackStyle: 'bauble',
    demoDonations: styles.map((style, index) => ({ id: `demo-${style}`, name: '', demo: true, amount: [50, 100, 300, 500, 1000][index], style })),
    transformState: (state) => ({
      ...state,
      title: state.title || t('defaultTitle'),
      doneText: state.doneText || t('defaultDone'),
      donations: state.donations.map((donation) => donation.anonymous ? { ...donation, name: t('anonymous') } : donation),
    }),
    ids: {
      panel: 'christmas-tree-panel', tagString: 'christmas-ornaments', thanks: 'christmas-thanks',
      total: 'christmas-total', goal: 'christmas-goal', title: 'christmas-title',
      done: 'christmas-done', creditsRoll: 'christmas-credits-roll',
    },
    pageDotsClass: 'christmas-dots',
    tagBodyClass: 'christmas-ornament',
    tagSlotPx: 126,
    tagEdgePx: 32,
    tagScaleKey: 'ornamentScale',
    scaleVars: { ornamentScale: '--ornament-scale', treeScale: '--tree-scale' },
    buildTag: (donation, tools) => buildTag(donation.demo ? { ...donation, name: t(`style.${donation.style}`) } : donation, tools),
    setProgress(progress) {
      const lit = Math.floor(progress * lights.length);
      lights.forEach((light, index) => light.classList.toggle('is-lit', index < lit));
      el('star').classList.toggle('is-lit', progress >= 1);
    },
    refreshLocale: true,
    celebrateMs: 2600,
  });
})();
