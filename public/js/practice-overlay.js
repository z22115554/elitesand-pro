/**
 * OBS 練唱疊加層：唯讀，跟著面板送來的 practice:overlay 畫音軌、評等與結算。
 * clientType 'practice-overlay' 豁免 PIN（鐵則 14），伺服器只把練唱資料轉給這個房間；連上時伺服器先補送外觀與目前的歌。
 */
(function () {
  'use strict';

  const root = document.getElementById('practice-stage');
  if (!root || typeof PracticeEngine === 'undefined') return;
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);
  const engine = PracticeEngine.createPracticeEngine({ role: 'source', root, t });

  const showcase = root.querySelector('[data-practice-showcase]');
  let trackId = null;
  function showRecap(recap) {
    if (typeof PracticeShowcase !== 'undefined') PracticeShowcase.render(showcase, recap, t);
  }

  // Mount the WebGL view only during a show. Cache the latest pose while fonts
  // load and keep the original clock, so a slow source can catch up directly.
  let show = null, cardsHidden = false;
  const fading = new Set();
  function clearCards() {
    if (!show) return;
    clearTimeout(show.timer);
    show.child?.stop?.();
    show.frame.remove();
    show = null;
    root.classList.remove('card-showing');
  }
  function clearAllCards() {
    clearCards();
    for (const frame of fading) frame.remove();
    fading.clear();
    window.PracticeCardReport?.clear();
  }
  function setCardsHidden(hidden) {
    cardsHidden = hidden;
    if (hidden) clearAllCards();
  }
  function expire(ms) {
    clearTimeout(show.timer);
    show.timer = setTimeout(clearCards, ms);
  }
  window.PracticeCardSource = {
    // Each new reveal takes the OBS source's current (possibly pinned) locale.
    // Never restart a show or replay its sound to change languages mid-animation.
    language() {
      const locale = window.I18n?.current?.();
      return locale ? { locale, catalog: window.I18n.catalogs?.[locale] } : null;
    },
    async asset(id) {
      const url = new URL('/practice-cards/portrait/' + encodeURIComponent(id), location.origin);
      const source = new URLSearchParams(location.search).get('source');
      if (source) url.searchParams.set('source', source);
      const response = await fetch(url);
      if (!response.ok) throw Error(t('practice.cards.reveal.assetError'));
      return response.blob();
    },
    ready() {
      if (!show?.frame.contentWindow?.CardStudio) return;
      show.child = show.frame.contentWindow.CardStudio;
      for (const message of show.pending.values()) {
        if (message.kind === 'start') message.t += performance.now() - show.at;
        show.child.receive(message);
      }
      show.pending.clear();
    },
    visible(session) {
      if (show?.session !== session) return;
      if (show.audience) {
        show.ack?.(true);
        show.ack = null;
        return;
      }
      root.classList.add('card-showing');
      show.frame.style.visibility = 'visible';
    },
  };
  function relay(message, ack) {
    if (!message) return;
    if (message.kind === 'start') {
      clearCards();
      const frame = document.createElement('iframe');
      frame.id = 'card-source';
      frame.title = t('practice.cards.reveal.title');
      frame.src = '/vendor/practice-cards/obs.html';
      show = { audience: message.audience, ack, session: message.session, at: performance.now(), hold: message.holdSeconds, pending: new Map(), frame };
      document.body.append(frame);
      expire(120000);
    }
    if (!show || show.session !== message.session) return;
    if (message.kind === 'stop') {
      if (show.audience && show.visible) {
        show.child.stop?.();
        const frame = show.frame;
        frame.removeAttribute('id');
        frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:none;pointer-events:none;visibility:visible';
        frame.animate([{opacity:1},{opacity:0}], {duration:110,fill:'forwards'});
        fading.add(frame);
        setTimeout(() => { fading.delete(frame); frame.remove(); }, 130);
        clearTimeout(show.timer);
        show = null;
        root.classList.remove('card-showing');
        return;
      }
      return clearCards();
    }
    if (message.kind === 'present' && show.audience && show.child) {
      root.classList.add('card-showing');
      show.frame.style.visibility = 'visible';
      show.visible = true;
      show.child.present();
      expire(show.hold * 1000 + 500);
      return;
    }
    if (message.kind === 'finish') expire(show.hold * 1000);
    if (message.kind === 'move') expire(120000);
    if (show.child) show.child.receive(message);
    else show.pending.set(message.kind, message);
  }
  SocketClient.on('connection-change', connected => { if (!connected) clearAllCards(); });
  SocketClient.on('emergency:hide', () => setCardsHidden(true));
  SocketClient.on('emergency:show', () => setCardsHidden(false));
  // Loading a new track also resets the server flag, without an emergency:show.
  SocketClient.on('state:sync', state => {
    if (typeof state?.emergencyHide === 'boolean' && cardsHidden !== state.emergencyHide)
      setCardsHidden(state.emergencyHide);
    // Main playback need not produce practice frames (no microphone or guide).
    if (state?.isPlaying === true && state.currentTrack) window.PracticeCardReport?.clear();
  });
  SocketClient.init('practice-overlay');
  SocketClient.on('practice:overlay', (message, ack) => {
    if (!message) return;
    if (cardsHidden && (message.type === 'card-report' || message.type === 'card-show')) return;
    if (message.type === 'card-report') {
      if (!show && message.report) window.PracticeCardReport?.present(message.report);
      return;
    }
    if ((message.type === 'card-show' && message.message?.kind === 'start') ||
        ['song','seek','clear'].includes(message.type) || message.clock?.playing) window.PracticeCardReport?.clear();
    if (message.type === 'card-show') return relay(message.message, ack);
    if (!show?.audience && ['song', 'clear', 'seek'].includes(message.type)) clearCards();
    if (show?.audience && message.type === 'frame' && message.clock?.playing) clearCards();
    if (message.type === 'song') {
      trackId = message.song ? (message.song.trackId || message.song.key) : null;
      showRecap(null);
    }
    if (message.type === 'clear' || message.type === 'seek') {
      if (message.type === 'clear') trackId = null;
      showRecap(null);
    }
    if (message.type === 'recap') {
      if (!message.recap || (trackId && message.recap.trackId === trackId)) showRecap(message.recap);
      return;
    }
    engine.receive(message);
    if (message.type === 'song') root.classList.toggle('has-song', !!message.song);
    if (message.type === 'clear') root.classList.remove('has-song');
  });
})();
