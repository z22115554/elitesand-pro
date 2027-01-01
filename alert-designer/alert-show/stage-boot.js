(function() {
  "use strict";
  var src = new URLSearchParams(location.search);
  var out = new URLSearchParams();
  out.set("bg", "0");
  out.set("tier", "sub");
  out.set("dither", "0");
  var keep = ["mute"];
  keep.forEach(function(key) {
    if (src.has(key)) out.set(key, src.get(key));
  });
  history.replaceState(null, "", location.pathname + "?" + out.toString());
  if (document.currentScript?.dataset.runtime === "engine.js") {
    var boards = src.get("boards") === "1";
    var loading;
    var runtime = {
      boards,
      load: function() {
        if (!loading) loading = new Promise(function(resolve, reject) {
          var script = document.createElement("script");
          script.src = "engine.js";
          script.onload = function() {
            if (window.ready) resolve();
            else reject(new Error("ENGINE"));
          };
          script.onerror = function() {
            reject(new Error("ENGINE"));
          };
          document.head.appendChild(script);
        });
        return loading;
      }
    };
    window.AlertStageRuntime = runtime;
    if (boards) document.getElementById("c").style.display = "none";
    else runtime.load().catch(function() {
    });
  }
  var online = [];
  var local = document.getElementById("stage-fonts");
  online.forEach(function(href) {
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.media = "print";
    link.onload = function() {
      link.media = "all";
    };
    link.href = href;
    if (local && local.parentNode) local.parentNode.insertBefore(link, local);
    else document.head.appendChild(link);
  });
})();
