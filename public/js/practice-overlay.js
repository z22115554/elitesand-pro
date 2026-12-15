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
  let show = null;
  function clearCards() {
    if (!show) return;
    clearTimeout(show.timer);
    show.frame.remove();
    show = null;
    root.classList.remove('card-showing');
  }
  function expire(ms) {
    clearTimeout(show.timer);
    show.timer = setTimeout(clearCards, ms);
  }
  window.PracticeCardSource = {
    async asset(id) {
      const url = new URL('/practice-cards/portrait/' + encodeURIComponent(id), location.origin);
      const source = new URLSearchParams(location.search).get('source');
      if (source) url.searchParams.set('source', source);
      const response = await fetch(url);
      if (!response.ok) throw Error('無法讀取收藏立繪');
      return response.blob();
    },
    ready() {
      if (!show) return;
      show.child = show.frame.contentWindow.CardStudio;
      for (const message of show.pending.values()) {
        if (message.kind === 'start') message.t += performance.now() - show.at;
        show.child.receive(message);
      }
      show.pending.clear();
    },
    visible(session) {
      if (show?.session !== session) return;
      root.classList.add('card-showing');
      show.frame.style.visibility = 'visible';
    },
  };
  function relay(message) {
    if (!message) return;
    if (message.kind === 'start') {
      clearCards();
      const frame = document.createElement('iframe');
      frame.id = 'card-source';
      frame.title = '演唱收藏卡';
      frame.src = '/vendor/practice-cards/obs.html';
      show = { session: message.session, at: performance.now(), hold: message.holdSeconds, pending: new Map(), frame };
      document.body.append(frame);
      expire(120000);
    }
    if (!show || show.session !== message.session) return;
    if (message.kind === 'stop') return clearCards();
    if (message.kind === 'finish') expire(show.hold * 1000);
    if (message.kind === 'move') expire(120000);
    if (show.child) show.child.receive(message);
    else show.pending.set(message.kind, message);
  }
  SocketClient.on('connection-change', connected => { if (!connected) clearCards(); });
  SocketClient.init('practice-overlay');
  SocketClient.on('practice:overlay', (message) => {
    if (!message) return;
    if (message.type === 'card-show') return relay(message.message);
    if (['song', 'clear', 'seek'].includes(message.type)) clearCards();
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
