'use strict';
(() => {
  const bridge = parent !== window && parent.PracticeCardSource;
  if (!bridge || !window.PracticeCardEngine) return;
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
  window.CardStudio = {
    receive: msg => engine.receiveObs(msg, id => bridge.asset(id), session => bridge.visible(session))
      .catch(err => console.error(err)),
  };
  engine.init().then(() => bridge.ready()).catch(err => console.error(err));
})();
