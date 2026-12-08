(function (root) {
  'use strict';

  function start(part) {
    document.body.dataset.part = part;
    const stage = document.getElementById('christmas-card-stage');
    const t = (key, vars) => I18n.t(`christmas.cards.${key}`, vars);
    let payload = null;
    let version = 0;
    let exitTimer;
    let hideTimer;
    let cutoffTimer;
    let animation;

    function clear() {
      version += 1;
      clearTimeout(exitTimer);
      clearTimeout(hideTimer);
      clearTimeout(cutoffTimer);
      cancelAnimationFrame(animation);
      stage.hidden = true;
      stage.classList.remove('is-leaving');
      stage.replaceChildren();
    }

    function expire() {
      payload = null;
      clear();
      document.body.dataset.activity = 'hidden';
    }

    function armCutoff(until) {
      const remaining = until - Date.now();
      if (remaining <= 0) expire();
      else cutoffTimer = setTimeout(() => armCutoff(until), Math.min(remaining, 2147483647));
    }

    function scroll(grid) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      let startTime;
      function frame(now) {
        startTime ??= now;
        const overflow = Math.max(0, grid.offsetHeight - stage.clientHeight);
        const offset = Math.max(0, (now - startTime - 1500) * 0.024);
        if (overflow) stage.scrollTop = Math.min(offset % (overflow + 96), overflow);
        animation = requestAnimationFrame(frame);
      }
      animation = requestAnimationFrame(frame);
    }

    async function render() {
      clear();
      if (!payload?.active || payload.cutoff <= Date.now()) { expire(); return; }
      const { card: item, wall, cutoff } = payload;
      document.body.dataset.activity = 'open';
      armCutoff(cutoff);
      const token = version;
      if (part === 'card' && item && item.localUntil > Date.now()) {
        const image = await ChristmasCardArt.picture(item.card, { signature: item.signature, t });
        if (token !== version || item.localUntil <= Date.now()) return;
        stage.replaceChildren(image);
        stage.hidden = false;
        exitTimer = setTimeout(() => stage.classList.add('is-leaving'), Math.max(0, item.localUntil - Date.now() - 280));
        hideTimer = setTimeout(() => { stage.hidden = true; }, Math.max(0, item.localUntil - Date.now()));
      }
      if (part === 'cardwall' && wall?.cards.length) {
        const grid = document.createElement('div');
        grid.className = 'christmas-card-grid';
        for (const card of wall.cards) {
          const image = await ChristmasCardArt.picture(card, { signature: wall.signatures[card.signatureId], t });
          if (token !== version) return;
          grid.append(image);
        }
        stage.replaceChildren(grid);
        stage.scrollTop = 0;
        stage.hidden = false;
        scroll(grid);
      }
    }

    function draw() { render().catch(expire); }
    function receive(data) {
      if (!data?.active) { expire(); return; }
      const now = Date.now();
      payload = {
        ...data,
        cutoff: now + data.endsAt - data.serverTime,
        card: data.card && { ...data.card, localUntil: now + data.card.until - data.serverTime },
      };
      draw();
    }
    SocketClient.on('christmas:cards:overlay', receive);
    SocketClient.on(`christmas:cards:${part === 'card' ? 'single' : 'wall'}`, receive);
    SocketClient.on('christmas:cards:ended', expire);
    SocketClient.on('christmas:ended', expire);
    SocketClient.on('connection-change', (connected) => { if (!connected) expire(); });
    root.addEventListener('i18n:change', () => { if (payload) draw(); });
    SocketClient.init('christmas');
  }

  root.ChristmasCardOverlay = { start };
})(window);
