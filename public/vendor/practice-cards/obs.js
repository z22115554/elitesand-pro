'use strict';
(() => {
  const bridge = parent !== window && parent.PracticeCardSource;
  if (!bridge || !window.PracticeCardEngine) return;
  const language = bridge.language?.();
  if (language?.catalog) {
    const { locale, catalog } = language;
    window.I18n = { current: () => locale, catalogs: { [locale]: catalog } };
    document.documentElement.lang = locale;
  }
  const $ = id => document.getElementById(id);
  const engine = window.PracticeCardEngine;
  engine.mountTheatre({
    root: $('obs-root'),
    sparkCanvas: $('spark'),
    stage: $('stage'),
    mount: $('mount'),
    case: $('case'),
    score: $('score'),
    meter: $('meter'),
    stamp: $('stamp'),
  }, { isObs: true });
  let cue, animation;
  function present() {
    if (!cue || animation) return;
    const { audience: { mode, duration, displayName, sound }, session, card: { spec } } = cue;
    const stage = $('stage'), stamp = $('stamp');
    stage.dataset.show = mode;
    const name = document.createElement('strong');
    name.textContent = displayName;
    const song = document.createElement('span');
    song.textContent = spec.grade + ' · ' + spec.song + ' · ' + Number(spec.score).toFixed(2);
    stamp.replaceChildren(name, song);
    if (sound) window.SFX?.enter();
    if (mode === 'grand') {
      for (let i = 0; i < 24; i++) {
        const spark = document.createElement('i');
        const angle = i * 2.4;
        spark.className = 'fan-glint';
        stage.append(spark);
        const x = Math.cos(angle), y = Math.sin(angle);
        spark.animate([
          { opacity: 0, transform: 'scale(0)' },
          { opacity: .92, offset: .34 },
          { opacity: 0, transform: 'translate(' + x*34 + 'svh,' + y*47 + 'svh) rotate(160deg) scale(.4)' },
        ], { duration: 1500 + (i%5)*210, delay: 100 + i*24, easing: 'ease-out' });
      }
    }
    let back = false;
    const start = performance.now();
    function pose(t) {
      const p = Math.min(1, (t-start)/duration);
      const target = mode !== 'light' && p > .44 && p < .75;
      if (target !== back) {
        back = target;
        engine.flip();
        if (sound) window.SFX?.flip();
      }
      const phase = p * Math.PI * (mode === 'grand' ? 5 : 3);
      engine.receiveObs({ kind: 'tilt', session, x: .14*Math.sin(phase), y: -.39*Math.cos(phase) });
      if (p < 1) animation = requestAnimationFrame(pose);
    }
    animation = requestAnimationFrame(pose);
    stamp.animate([{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
      { delay: 240, duration: 340, fill: 'backwards' });
    stage.animate([
      { opacity: 0, translate: mode === 'light' ? '14vw 0' : '0 8vh', scale: mode === 'grand' ? .45 : .85, rotate: '-9deg' },
      { opacity: 1, translate: '0 0', scale: 1.03, rotate: '1deg', offset: .72 },
      { opacity: 1, translate: '0 0', scale: 1, rotate: '0deg' },
    ], { duration: mode === 'light' ? 410 : 790, easing: 'ease-out' });
    stage.animate([{ opacity: 1 }, { opacity: 0, translate: '0 -3vh' }],
      { delay: duration-320, duration: 320, fill: 'forwards' });
  }
  window.CardStudio = {
    present,
    stop() { cancelAnimationFrame(animation); window.SFX?.stop(); },
    receive(msg) {
      if (msg.kind === 'start' && msg.audience) {
        cue = msg;
        if (cue.audience.sound) window.SFX?.enable(true);
      }
      return engine.receiveObs(msg, id => bridge.asset(id), session => bridge.visible(session))
        .catch(err => console.error(err));
    },
  };
  engine.init().then(() => bridge.ready()).catch(err => console.error(err));
})();
