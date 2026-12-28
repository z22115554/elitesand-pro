// First-time setup for the vocal mixer: one step at a time, one main button.
// It only reads the mixer's state and presses its existing actions, so the
// stream check and these steps can never disagree about installing or wiring.
(function (root) {
  'use strict';
  const vx = (key,tw,vars) => globalThis.I18n?.vocal?.(key,tw,vars) ?? tw.replace(/\{(\w+)\}/g,(_,k)=>vars?.[k]??_);
  const STEPS = ['plugin','voice','obs','send'];
  const button = (id,label,disabled = false) => ({id,label,disabled});
  const old = s => s.plugin === 'different' || s.wasOld;

  // Why viewers can't hear the mix yet. `go` opens the step that fixes it.
  function blocked(key,plugin) {
    switch (key) {
      case 'noObs': return plugin === 'absent'
        ? {text:vx('next.plugin','OBS 還沒裝聲嶼外掛，觀眾還聽不到混音。'),go:vx('next.install','去安裝')}
        : {text:vx('next.link','OBS 還沒接上聲嶼，觀眾還聽不到混音。'),go:vx('next.wire','去接線')};
      case 'noBackup': return {text:vx('next.backup','還沒設定備援麥克風，所以不能送出。'),go:vx('next.wire','去接線')};
      case 'mismatch': return {text:vx('next.rate','OBS 的取樣率不是 48 kHz。請到 OBS「設定 → 音訊」改成 48 kHz，再重開 OBS。')};
      case 'multipleSources': return {text:vx('next.twice','OBS 裡有兩個以上的「聲嶼人聲」，聲音可能重複。請只留一個。')};
      case 'muted': return {text:vx('next.muted','「聲嶼人聲」在 OBS 裡被靜音了，請解除靜音。')};
      case 'locked': return {text:vx('next.locked','OBS 目前固定用備援麥克風。請在 OBS「聲嶼人聲 → 屬性」按「重新啟用自動切換」。')};
      default: return null;
    }
  }

  // The scene on air has no usable vocal source: say which one, and offer to add it.
  const absent = ({scene,here}) => !here
    ? {text:vx('next.off','場景「{scene}」沒有啟用聲嶼人聲，觀眾在這裡聽不到混音。更新外掛後，可以一次加到所有場景。',{scene}),go:vx('setup.update','更新外掛')}
    : here === 'hidden'
    ? {text:vx('next.hidden','「聲嶼人聲」在場景「{scene}」裡被關掉了，觀眾聽不到混音。請到 OBS 的來源清單，按它旁邊的眼睛打開。',{scene})}
    : {text:vx('next.absent','場景「{scene}」還沒加聲嶼人聲，觀眾在這裡聽不到混音。',{scene}),go:vx('scenes.addHere','加到這個場景')};

  function done(s) {
    const linked = s.obs?.code === 'ready' && s.obs.bridge === 'ok' && !s.canWire;
    return {
      plugin:!s.updating && (s.plugin === 'installed' || (old(s) ? s.keepOld : s.obs?.code === 'ready')),
      voice:s.running && s.voiceOk,
      obs:linked,
      send:linked && s.onAir
    };
  }

  function plugin(s) {
    const update = old(s);
    const title = update ? vx('setup.pluginOld','更新 OBS 外掛') : vx('setup.plugin','安裝 OBS 外掛');
    const main = button('install',update ? vx('setup.update','更新外掛') : vx('setup.install','安裝外掛'));
    const alt = update ? button('keep',vx('setup.keep','先用舊版')) : button('manual',vx('setup.manual','可攜版手動安裝'));
    if (s.installing) return {title,text:vx('setup.installing','安裝中，請稍候…'),main:{...main,disabled:true}};
    if (update && ['absent','installed'].includes(s.plugin)) return s.legacy || s.plugin === 'absent'
      ? {title,alt,main:button('manual',vx('setup.manualOpen','看手動安裝')),text:vx('setup.portable','目前開著的 OBS 用的是舊版外掛。可攜版 OBS 要手動更新；一般版請重開 OBS 再看一次。')}
      : {title,text:vx('setup.pluginDone','外掛已經是最新版。'),main:button('refresh',vx('setup.next','下一步'))};
    switch (s.plugin) {
      case 'absent': return {title,main,alt,text:vx('setup.pluginWhy','外掛讓 OBS 收得到聲嶼處理過的聲音。請先完全關閉 OBS（包含右下角的系統匣），再按安裝。')};
      case 'different': return {title,main,alt,text:vx('setup.pluginUpdate','OBS 裡的是舊版外掛。請先完全關閉 OBS（包含右下角的系統匣），再按更新。正在直播的話，請下播後再更新。')};
      case 'obs_open': return {title,main,alt,alert:true,text:vx('setup.obsOpen','OBS 還開著。請完全關閉 OBS（包含右下角的系統匣），再按一次。')};
      case 'installed': return {title,text:vx('setup.pluginDone','外掛已經是最新版。'),main:button('refresh',vx('setup.next','下一步'))};
      case 'checking': case '': case undefined:
        return {title,text:vx('setup.checking','正在檢查外掛…'),main:{...main,disabled:true}};
      case 'verify_failed': case 'install_failed': return {title,main,alt,alert:true,
        text:vx('setup.failed','外掛沒有裝成功。請確認 OBS 已完全關閉，再按一次；還是不行的話，請改用手動安裝。')};
      default: return {title,alert:true,text:s.pluginNote || vx('setup.failed','外掛沒有裝成功。請確認 OBS 已完全關閉，再按一次；還是不行的話，請改用手動安裝。'),
        main:button('manual',vx('setup.manualOpen','看手動安裝'))};
    }
  }

  function voice(s) {
    const title = vx('setup.voice','選麥克風和音色');
    if (!s.running) {
      if (s.scanError) return {title,pick:true,alert:true,text:s.scanError,main:button('scan',vx('setup.rescan','重新掃描'),s.busy)};
      return {title,pick:true,alert:!!s.startError,main:button('start',vx('setup.listen','開始收音'),s.busy || !s.mic),
        text:s.startError || (s.mic ? vx('setup.voiceWhy','按「開始收音」，然後對著麥克風說句話。音色之後隨時可以換。')
          : vx('setup.pickMic','先選你平常用的麥克風，再挑一種音色。'))};
    }
    return {title,pick:true,level:true,alt:button('stop',vx('setup.otherMic','換麥克風'),s.busy),
      main:button('voice',vx('setup.next','下一步'),!s.heard),alert:!s.heard && s.quiet,
      text:s.heard ? vx('setup.heard','收到聲音了。') : s.quiet
        ? vx('setup.silent','還沒收到聲音。檢查麥克風的靜音鍵和音量，或換一支試試。')
        : vx('setup.speak','對著麥克風說句話，下面的音量條會跟著動。')};
  }

  function obs(s) {
    const title = vx('setup.obs','打開 OBS，讓聲嶼接線'), o = s.obs || {};
    const waiting = button('wait',vx('setup.waitObs','等待 OBS…'),true);
    const help = button('check',vx('setup.details','看詳細檢查'));
    if (s.wiring) return {title,text:vx('setup.wiring','正在接線…'),main:button('wire',vx('setup.wire','自動接線'),true)};
    if (o.code === 'ready') {
      if (s.canAdd) return {title,scenes:s.scenes,alert:!!s.sceneNote,text:s.sceneNote || absent(o).text,
        main:button('add',s.more ? vx('scenes.add','加到勾選的場景') : absent(o).go,s.busy)};
      if (o.bridge === 'inactive' && o.here !== 'on') return {title,alert:true,text:absent(o).text,
        main:o.here ? help : button('renew',vx('setup.update','更新外掛'))};
      if (s.canWire) return {title,scenes:s.scenes,alert:!!s.wireNote,main:button('wire',vx('setup.wire','自動接線'),s.busy || !s.mic),
        alt:s.wireNote ? help : null,
        text:s.wireNote || vx('setup.wireWhy','找到場景「{scene}」。按下後，聲嶼會加一個「聲嶼人聲」來源。你原本的麥克風會留著當備援，聲嶼中斷時自動接手。',{scene:o.scene})+
          (o.live ? ' '+vx('setup.wireLive','OBS 正在輸出，變更前會再問你一次。') : '')};
      return {title,alert:true,text:vx('setup.conflict','這個場景裡的「聲嶼人聲」還不能用，可能被關掉、靜音，或接到別的地方。'),main:help};
    }
    switch (o.code) {
      case 'multiple': return {title,alert:true,main:waiting,text:vx('setup.oneObs','開了不只一個 OBS，請只留一個。')};
      case 'no_scene': return {title,alert:true,main:waiting,text:vx('setup.scene','請在 OBS 選好你直播用的場景。')};
      case 'changed': return {title,main:button('refresh',vx('setup.reread','讀取新場景')),text:vx('setup.moved','OBS 換了場景。請切到你直播用的場景，再按「讀取新場景」。')};
      case 'outdated': return {title,alert:true,main:button('renew',vx('setup.update','更新外掛')),text:vx('setup.tooOld','這版外掛太舊，沒辦法自動接線，請先更新。')};
      case 'live': return {title,alert:true,main:waiting,text:vx('setup.liveOld','直播或錄影中，舊版外掛無法接線。請結束後再繼續。')};
      default: return {title,main:waiting,text:vx('setup.openObs','請打開 OBS，切到你直播用的場景，聲嶼會自動找到它。')};
    }
  }

  function send(s) {
    const title = vx('setup.send','送到 OBS，錄一段確認');
    const main = button('send',vx('setup.sendNow','送到 OBS'),s.busy || !s.linked);
    const trouble = button('trouble',vx('setup.trouble','聽起來不對'));
    if (s.onAir) return {title,alt:trouble,main:button('finish',vx('setup.finish','完成')),
      text:vx('setup.sent','切換好了。請在 OBS 錄 10 秒聽聽看：歌聲和伴奏都有，而且沒有重複。伴奏照你原本的方式收就好。')};
    const issue = blocked(s.stateKey);
    if (issue && s.stateKey !== 'noObs') return {title,alert:true,main,alt:trouble,text:issue.text};
    if (s.armed) return {title,main:button('send',vx('setup.switching','切換中…'),true),
      text:vx('setup.settle','正在切換，大約 10 秒。請先停一下不要出聲，聲嶼會趁安靜時換過去。')};
    if (!s.linked) return {title,main,text:vx('setup.linking','正在等 OBS 連上聲嶼…')};
    return {title,main,text:vx('setup.sendWhy','觀眾現在聽到的還是你原本的麥克風。按下後，會換成聲嶼處理過的聲音。')};
  }

  const paint = {plugin,voice,obs,send};
  function view(s) {
    const finished = done(s);
    // Updating the plugin comes first when the user asked for it.
    const step = STEPS.find(id=>!finished[id]) || 'send';
    return {step,index:STEPS.indexOf(step),done:finished,...paint[step](s)};
  }

  // `desk` supplies state() and the actions named by the buttons above.
  function create({el,desk}) {
    let timer, list = '', level = 0;
    const text = (node,value) => { if (node.textContent !== value) node.textContent = value; };
    const titles = () => ({plugin:vx('setup.plugin','安裝 OBS 外掛'),voice:vx('setup.voice','選麥克風和音色'),
      obs:vx('setup.obs','打開 OBS，讓聲嶼接線'),send:vx('setup.send','送到 OBS，錄一段確認')});
    const options = (select,items,value) => {
      const key = JSON.stringify(items);
      if (select.dataset.items !== key) {
        select.dataset.items = key;
        select.replaceChildren(...items.map(([id,name])=>new Option(name,id)));
      }
      if (document.activeElement !== select && select.value !== value) select.value = value;
    };
    function set(node,item) {
      node.hidden = !item;
      if (!item) return;
      text(node,item.label);
      node.dataset.act = item.id;
      node.disabled = !!item.disabled;
    }
    function draw() {
      const s = desk.state(), v = view(s);
      if (desk.settled?.(s)) return;
      const names = titles();
      text(el('step-count'),vx('setup.count','第 {n} 步，共 4 步',{n:v.index+1}));
      const key = STEPS.map(id=>v.done[id]?1:0).join('')+v.step;
      if (list !== key) {
        list = key;
        for (const id of STEPS) {
          const row = el('step-'+id);
          row.dataset.state = id === v.step ? 'now' : v.done[id] ? 'done' : 'later';
          row.toggleAttribute('aria-current',id === v.step);
          if (id === v.step) row.querySelector('.vx-step-main').append(el('step-body'));
        }
      }
      for (const id of STEPS) {
        text(el('step-name-'+id),id === v.step ? v.title : names[id]);
        text(el('step-said-'+id),id !== v.step && v.done[id] ? desk.summary(id,s) : '');
      }
      const body = el('step-text');
      text(body,v.text);
      body.toggleAttribute('data-alert',!!v.alert);
      el('step-pick').hidden = !v.pick;
      if (v.pick) {
        options(el('step-mic'),s.mics,s.mic);
        options(el('step-tone'),s.tones,s.tone);
        el('step-mic').disabled = s.running || s.busy;
        el('step-tone').disabled = s.busy;
      }
      el('scenes').hidden = !v.scenes;
      el('step-level').hidden = !v.level;
      if (v.level) {
        level = Math.max(s.level,level*.8);
        el('step-level').firstElementChild.style.width = Math.round(level*100)+'%';
      }
      set(el('step-go'),v.main);
      el('step-skip').hidden = v.main.id === 'finish';
      set(el('step-alt'),v.alt);
    }
    const press = event => {
      const act = event.currentTarget.dataset.act;
      if (!event.isTrusted || !act) return;
      Promise.resolve(desk.act(act,event)).finally(()=>{ if (timer) draw(); });
      draw();
    };
    el('step-go').onclick = press;
    el('step-alt').onclick = press;
    el('step-mic').onchange = () => { desk.pickMic(el('step-mic').value); draw(); };
    el('step-tone').onchange = () => desk.pickTone(el('step-tone').value);
    return {
      start() { clearInterval(timer); list = ''; level = 0; timer = setInterval(draw,200); draw(); },
      stop() { clearInterval(timer); timer = 0; }
    };
  }
  const api = {STEPS,view,blocked,absent,create};
  if (typeof module === 'object') module.exports = api;
  else root.VocalSetup = api;
})(globalThis);
