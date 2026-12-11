/**
 * 限時節慶募資活動面板（中秋、萬聖節）：手動輸入斗內、設定目標、預覽疊加層。
 * 真實資料在 server 端（server/services/seasonal-event.js），這裡只顯示 <prefix>:update 的結果。
 *
 * 每個活動一個分頁（.view[data-view=<prefix>]），元素 id 都以 <prefix>- 開頭，翻譯鍵以
 * <prefix>. 開頭；門檻輸入、網址與複製按鈕用 data-tier／data-overlay-url／data-overlay-copy，
 * 只在自己的分頁裡找。
 *
 * choices：帶「材料」的活動（萬聖節大鍋）。新增斗內的下拉送 ingredient 而不是 style，
 * 斗內列表的材料可以直接改（<prefix>:edit）；沒選材料＝choices.plain。
 */
(function () {
  'use strict';

  const locale = () => (window.I18n ? window.I18n.current() : 'zh-TW');
  const nf = { format: (n) => new Intl.NumberFormat(locale()).format(n) };
  const toast = (message, type) => window.AppShared?.showToast?.(message, type);
  const t = (key, vars) => (window.I18n ? window.I18n.t(key, vars) : key);

  function createPanel({ prefix, scaleFields, choices = null, showSource = false }) {
    const el = (suffix) => document.getElementById(`${prefix}-${suffix}`);
    const view = () => document.querySelector(`.view[data-view="${prefix}"]`);
    const inView = (selector) => [...(view()?.querySelectorAll(selector) || [])];
    const styleLabel = (style) => t(`${prefix}.style.${style}`);
    const overlayUrl = (suffix) => {
      const path = `/${prefix}${suffix || ''}`;
      return typeof AccessAuth !== 'undefined' ? AccessAuth.sourceUrl(path) : `${location.origin}${path}`;
    };
    let state = null;
    let configDirty = false;
    const scaleTimers = new Map();
    let scaleDragging = false;

    function renderSummary() {
      const goal = Math.max(state.goal || 1, 1);
      const percent = Math.min(Math.round((state.total / goal) * 100), 999);
      // 大鍋的頻道點數模式：總量是「份」不是金額。
      const amount = (n) => (state.unit === 'shares' ? `${nf.format(n)} ${t(`${prefix}.cauldron.unit`)}` : `NT$${nf.format(n)}`);
      el('summary-total').textContent = amount(state.total);
      el('summary-goal').textContent = `/ ${amount(goal)}`;
      el('summary-percent').textContent = `${percent}%`;
      el('summary-fill').style.width = `${Math.min(percent, 100)}%`;
    }

    function renderEndNotice() {
      const end = new Date(state.endsAt);
      const box = el('end-notice');
      if (!Number.isFinite(end.getTime())) { box.replaceChildren(); return; }
      const date = end.toLocaleString(locale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...(prefix === 'christmas' ? { timeZone: 'Asia/Taipei' } : {}) });
      const [before, after = ''] = t(`${prefix}.endNotice`).split('{date}');
      const strong = document.createElement('strong');
      strong.textContent = date;
      box.replaceChildren(before, strong, after);
    }

    function renderScales() {
      for (const [suffix, key] of scaleFields) {
        const percent = Math.round((Number(state[key]) || 1) * 100);
        if (!scaleDragging) el(suffix).value = percent;
        el(`${suffix}-val`).textContent = `${scaleDragging ? el(suffix).value : percent}%`;
      }
    }

    function renderConfig() {
      if (configDirty) return;
      el('config-title-input').value = state.title;
      el('config-done-text').value = state.doneText;
      el('config-goal').value = state.goal;
      el('config-base').value = state.base;
      inView('[data-tier]').forEach((input) => {
        input.value = state.tiers?.[input.dataset.tier] ?? '';
      });
    }

    // 活動是否結束由伺服器啟動時決定；結束後這次執行期間分頁不出現，進行中也不會中途消失。
    function setAvailable(active) {
      const nav = document.querySelector(`.nav-item[data-nav="${prefix}"]`);
      const viewNode = view();
      if (!nav || !viewNode) return;
      if (prefix === 'christmas') {
        viewNode.dataset.christmasEnded = String(!active);
        nav.hidden = false;
        viewNode.hidden = false;
        if (!active) {
          const target = document.getElementById('christmas-card-title');
          document.dispatchEvent(new CustomEvent('ui:reveal', { detail: { target } }));
        }
        return;
      }
      nav.hidden = !active;
      viewNode.hidden = !active;
      if (!active && (nav.classList.contains('active') || viewNode.classList.contains('is-active'))) {
        document.querySelector('.nav-item[data-nav="karaoke"]')?.click();
      }
    }

    function renderList() {
      const list = el('donation-list');
      const items = state.donations.slice().reverse();
      if (!items.length) {
        const empty = document.createElement('li');
        empty.className = 'bgm-track-empty';
        empty.textContent = t(`${prefix}.empty`);
        list.replaceChildren(empty);
        return;
      }
      list.replaceChildren(...items.map((d) => {
        const li = document.createElement('li');
        li.className = 'bgm-track-item';
        const label = document.createElement('span');
        label.className = 'bgm-track-title';
        label.textContent = d.anonymous ? t(`${prefix}.anonymous`) : d.name;
        const meta = document.createElement('span');
        meta.className = 'seasonal-donation-meta';
        const amount = document.createElement('span');
        amount.textContent = d.originalAmount
          ? t(`${prefix}.convertedAmount`, { original: d.originalAmount, twd: nf.format(d.amount) })
          : `NT$${nf.format(d.amount)}`;
        const style = choices ? choiceSelect(d) : document.createElement('span');
        if (!choices) {
          style.className = 'seasonal-style-chip';
          style.dataset.style = d.style;
          style.textContent = styleLabel(d.style);
          style.title = d.styleAuto ? t(`${prefix}.styleAuto`) : t(`${prefix}.styleManual`);
        }
        const time = document.createElement('span');
        if (choices) {
          const tag = document.createElement('span');
          tag.className = 'seasonal-style-chip';
          tag.dataset.style = d.style;
          tag.textContent = t(`${prefix}.tagStyle.${d.style}`);
          meta.append(tag);
        }
        time.className = 'sub';
        time.textContent = new Date(d.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn btn-sm btn-ghost';
        remove.textContent = t('common.delete');
        remove.addEventListener('click', () => removeDonation(d));
        if (showSource) {
          const source = document.createElement('span');
          source.className = 'sub';
          source.textContent = t(`${prefix}.source.${d.source === 'nekolive' ? 'nekolive' : 'manual'}`);
          meta.append(source);
        }
        meta.append(style, amount, time, remove);
        li.append(label, meta);
        return li;
      }));
    }

    // 記帳時忘了選材料：直接在列表上改。
    function choiceSelect(d) {
      const select = document.createElement('select');
      select.className = 'input seasonal-style-chip seasonal-choice-select';
      select.dataset.style = d.ingredient || choices.plain;
      select.setAttribute('aria-label', t(`${prefix}.styleAria`));
      for (const value of ['', ...choices.values]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value ? styleLabel(value) : t(`${prefix}.style.${choices.plain}`);
        select.append(option);
      }
      select.value = d.ingredient || '';
      select.addEventListener('change', () => send('edit', { id: d.id, ingredient: select.value || null }));
      return select;
    }

    function apply(next) {
      if (!next) return;
      state = next;
      renderSummary();
      renderEndNotice();
      renderScales();
      renderConfig();
      renderList();
    }

    function send(event, data, onOk) {
      SocketClient.sendWithCallback(`${prefix}:${event}`, data, (result) => {
        if (!result) return;
        if (!result.ok) { toast(t(result.inactive ? `${prefix}.toast.ended` : `${prefix}.toast.failed`), 'error'); return; }
        apply(result.state);
        onOk?.();
      });
    }

    function removeDonation(d) {
      window.DangerConfirm.request({
        requirePhrase: false,
        tone: 'neutral',
        title: t(`${prefix}.confirmDelete.title`),
        summary: `${d.anonymous ? t(`${prefix}.anonymous`) : d.name}　NT$${nf.format(d.amount)}`,
        impact: t(`${prefix}.confirmDelete.impact`),
        confirmLabel: t('common.delete'),
      }).then((ok) => { if (ok) send('remove', { id: d.id }); });
    }

    function fitPreview() {
      const frame = view()?.querySelector('.seasonal-preview-frame');
      const iframe = el('preview-iframe');
      if (!frame || !iframe) return;
      iframe.style.transform = `scale(${frame.clientWidth / 1920})`;
    }

    function wireUi() {
      el('add-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const name = el('add-name').value.trim();
        const amount = Number(el('add-amount').value);
        if (!name || !(amount > 0)) { toast(t(`${prefix}.toast.invalid`), 'error'); return; }
        const choice = el('add-style')?.value || undefined;
        send('donate', { name, amount, [choices ? 'ingredient' : 'style']: choice }, () => {
          el('add-name').value = '';
          el('add-amount').value = '';
          if (el('add-style')) el('add-style').value = '';
          el('add-name').focus();
        });
      });

      const configForm = el('config-form');
      configForm.addEventListener('input', () => { configDirty = true; });
      configForm.addEventListener('submit', (event) => {
        event.preventDefault();
        configDirty = false;
        send('config', {
          title: el('config-title-input').value,
          doneText: el('config-done-text').value,
          goal: Number(el('config-goal').value),
          base: Number(el('config-base').value),
          tiers: Object.fromEntries(inView('[data-tier]').map((input) => [input.dataset.tier, Number(input.value)])),
        }, () => toast(t(`${prefix}.toast.saved`), 'success'));
      });

      // 大小滑桿即時生效，不經過「儲存設定」；只送這個鍵，其他設定維持伺服器上的值。
      for (const [suffix, key] of scaleFields) {
        const input = el(suffix);
        input.addEventListener('input', () => {
          scaleDragging = true;
          el(`${suffix}-val`).textContent = `${input.value}%`;
          clearTimeout(scaleTimers.get(key));
          scaleTimers.set(key, setTimeout(() => send('config', { [key]: Number(input.value) / 100 }), 120));
        });
        input.addEventListener('change', () => { scaleDragging = false; });
      }

      el('clear').addEventListener('click', () => {
        window.DangerConfirm.request({
          title: t(`${prefix}.confirmClear.title`),
          summary: t(`${prefix}.confirmClear.summary`),
          impact: t(`${prefix}.confirmClear.impact`),
          phrase: t(`${prefix}.confirmClear.phrase`),
        }).then((ok) => { if (ok) send('clear'); });
      });

      inView('[data-overlay-copy]').forEach((button) => {
        button.addEventListener('click', () => {
          navigator.clipboard.writeText(overlayUrl(button.dataset.overlayCopy))
            .then(() => toast(t(`${prefix}.toast.copied`), 'success'))
            .catch(() => toast(t(`${prefix}.toast.copyFailed`), 'error'));
        });
      });

      // 父層 color-scheme 不會傳進 iframe；兩邊不一致時 iframe 會畫出白色畫布蓋掉預覽底色。
      const iframe = el('preview-iframe');
      iframe.addEventListener('load', () => {
        const doc = iframe.contentDocument;
        if (doc) doc.documentElement.style.colorScheme = getComputedStyle(document.documentElement).colorScheme || 'normal';
      });
      const previewMode = el('preview-mode');
      const refreshUrls = () => {
        inView('[data-overlay-url]').forEach((node) => {
          node.textContent = overlayUrl(node.dataset.overlayUrl);
        });
        const next = overlayUrl(previewMode.value);
        if (iframe.src !== next) iframe.src = next;
      };
      refreshUrls();
      previewMode.addEventListener('change', refreshUrls);
      window.addEventListener('access:source-token', refreshUrls);
      el('play-celebrate').addEventListener('click', () => {
        SocketClient.sendWithCallback(`${prefix}:celebrate`, null, (result) => {
          if (result?.ok) toast(t(`${prefix}.toast.celebrate`), 'success');
        });
      });
      el('play-credits').addEventListener('click', () => {
        SocketClient.sendWithCallback(`${prefix}:credits`, null, (result) => {
          if (result?.ok) toast(t(`${prefix}.toast.credits`), 'success');
        });
      });
      const frame = view()?.querySelector('.seasonal-preview-frame');
      if (frame && 'ResizeObserver' in window) new ResizeObserver(fitPreview).observe(frame);
    }

    SocketClient.on(`${prefix}:update`, apply);
    window.addEventListener('i18n:change', () => { if (state) apply(state); });
    SocketClient.on('connection-change', (connected) => {
      if (!connected) return;
      SocketClient.sendWithCallback(`${prefix}:get`, null, (result) => {
        if (result?.inactive) { setAvailable(false); return; }
        if (!result?.ok) return;
        setAvailable(true);
        apply(result.state);
      });
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireUi);
    else wireUi();
  }

  createPanel({
    prefix: 'christmas',
    scaleFields: [['ornament-scale', 'ornamentScale'], ['tree-scale', 'treeScale']],
    showSource: true,
  });

  function wireCandle() {
    const el = (key) => document.getElementById(`christmas-candle-${key}`);
    const form = el('form');
    if (!form || form.closest('section[hidden]')) return;
    const fields = ['volume', 'duration', 'cooldown', 'cost'];
    let dirty = false;
    let status = 'idle';
    const renderStatus = () => {
      el('status').textContent = status === 'idle' ? '' : t(`christmas.reward.${status}`);
    };
    function render(settings) {
      if (!settings) return;
      status = settings.status;
      renderStatus();
      if (dirty) return;
      for (const key of fields) el(key).value = settings[key];
      el('enabled').checked = settings.enabled;
    }
    form.addEventListener('input', () => { dirty = true; });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const input = Object.fromEntries(fields.map((key) => [key, Number(el(key).value)]));
      input.enabled = el('enabled').checked;
      dirty = false;
      SocketClient.sendWithCallback('christmas:candle:config', input, (result) => {
        if (!result?.ok) return toast(t('christmas.toast.failed'), 'error');
        render(result.settings);
        toast(t('christmas.toast.saved'), 'success');
      }, { timeoutMs: 30000 });
    });
    el('trigger').addEventListener('click', () => {
      SocketClient.sendWithCallback('christmas:candle:trigger', null, (result) => {
        if (!result?.ok) toast(t(`christmas.candleError.${result?.reason || 'idle'}`), 'error');
      });
    });
    SocketClient.on('christmas:candle:settings', render);
    SocketClient.on('connection-change', (connected) => {
      if (!connected) return;
      SocketClient.sendWithCallback('christmas:get', null, (result) => {
        if (result?.ok) SocketClient.sendWithCallback('christmas:candle:get', null, render);
      });
    });
    window.addEventListener('i18n:change', renderStatus);
  }

  function wireChristmasNekoLive() {
    const bar = document.getElementById('christmas-nekolive-shortcut');
    const hint = document.getElementById('christmas-nekolive-hint');
    const btn = document.getElementById('christmas-nekolive-connect');
    if (!bar || !hint || !btn) return;
    let neko = null;
    let busy = false;
    let notice = '';
    let statusRevision = 0;

    async function api(path, method = 'GET') {
      const fetcher = typeof PinAuth !== 'undefined' && typeof PinAuth.fetchWithPin === 'function'
        ? PinAuth.fetchWithPin.bind(PinAuth) : fetch;
      const response = await fetcher(path, { method, headers: { 'Content-Type': 'application/json' } });
      let data = null;
      try { data = await response.json(); } catch (_) { data = null; }
      if (!response.ok) throw Object.assign(new Error('NekoLive action not confirmed'), { status: response.status, code: data?.code });
      return data;
    }

    function adoptStatus(status) {
      if (typeof status?.connected !== 'boolean') return false;
      neko = status;
      statusRevision++;
      if ((notice === 'donation.nekoWaiting' || notice === 'donation.nekoConnectUnconfirmed')
        && status.connected && !status.needsReauth) notice = '';
      return true;
    }

    function render() {
      if (!neko || (neko.connected && !neko.needsReauth)) {
        bar.hidden = true;
        return;
      }
      bar.hidden = false;
      bar.classList.toggle('is-warn', !!neko.needsReauth || (!!notice && notice !== 'donation.nekoWaiting'));
      hint.textContent = notice
        ? t(notice)
        : t(neko.needsReauth ? 'christmas.nekoShortcutReauth' : 'christmas.nekoShortcutHint');
      btn.textContent = t(neko.needsReauth ? 'christmas.nekoShortcutReconnect' : 'donation.nekoConnect');
      btn.disabled = busy;
    }

    async function loadStatus() {
      const revision = statusRevision;
      try {
        const status = await api('/api/nekolive/status');
        if (!busy && revision === statusRevision) adoptStatus(status);
      } catch (_) { /* PIN 還沒驗或伺服器沒起來：維持隱藏 */ }
      render();
    }

    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const revision = ++statusRevision;
      notice = '';
      render();
      try {
        const result = await api('/api/nekolive/authorize', 'POST');
        if (typeof result?.url !== 'string' || !result.url.trim()) throw new Error();
        if (revision !== statusRevision && neko?.connected && !neko.needsReauth) return;
        window.open(result.url, '_blank', 'noopener');
        notice = 'donation.nekoWaiting';
      } catch (error) {
        notice = (error?.status === 401 || error?.status === 403) ? 'donation.nekoActionDenied'
          : error?.code === 'port_not_registered' ? 'donation.nekoPortNotRegistered' : 'donation.nekoConnectUnconfirmed';
        toast(t(notice), 'error');
      } finally {
        busy = false;
        render();
      }
    });

    SocketClient.on('nekolive:status', (status) => {
      if (adoptStatus(status)) render();
    });
    SocketClient.on('connection-change', (connected) => { if (connected) loadStatus(); });
    document.querySelector('.nav-item[data-nav="christmas"]')?.addEventListener('click', loadStatus);
    window.addEventListener('i18n:change', render);
    if (SocketClient.connected) loadStatus();
  }

  function wireChristmasExtras() {
    wireCandle();
    wireChristmasNekoLive();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireChristmasExtras);
  else wireChristmasExtras();
})();
