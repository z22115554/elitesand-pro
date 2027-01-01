/* 回報圖片只留在這次開啟的面板，不寫草稿、本機檔案或外部網址。
 * 前端只傳重新取樣的靜態 WebP；Node 與中繼另驗檔頭、尺寸、長度。
 */
(function () {
  'use strict';
  const MAX_FILES = 3;
  const MAX_BYTES = 360 * 1024;
  const t = (key, vars) => window.I18n.t('feedback.' + key, vars);

  async function decode(file) {
    if (!file.size || file.size > 12 * 1024 * 1024) throw new Error('size');
    const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    const bytes = String.fromCharCode(...header);
    if (!bytes.startsWith('\x89PNG\r\n\x1a\n') && !bytes.startsWith('\xff\xd8\xff') &&
        !(bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP')) throw new Error('format');
    // 限制原圖長寬，再製作 bitmap 與預覽。
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = url;
      });
      const { naturalWidth: w, naturalHeight: h } = img;
      if (!w || !h || w * h > 32 * 1024 * 1024 || w > 8192 || h > 8192) throw new Error('dimensions');
      return await createImageBitmap(file);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Chromium 會自動加上 ICCP。只抽出重新繪製的 VP8 影格，重建不含其他區塊的容器。
  function simpleWebp(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    for (let i = 12; i + 8 <= bytes.length;) {
      const size = view.getUint32(i + 4, true);
      const end = i + 8 + size + (size % 2);
      if (end > bytes.length) break;
      if (view.getUint32(i) === 0x56503820) {
        const out = new Uint8Array(12 + end - i);
        out.set(bytes.subarray(0, 12));
        out.set(bytes.subarray(i, end), 12);
        new DataView(out.buffer).setUint32(4, out.length - 8, true);
        return out;
      }
      i = end;
    }
    throw new Error('encoding');
  }

  async function encode(file) {
    const bitmap = await decode(file);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    try {
      for (const [edge, quality] of [[1920, .94], [1920, .80], [1440, .78], [1080, .72], [800, .65]]) {
        const ratio = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
        canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(done => canvas.toBlob(done, 'image/webp', quality));
        if (blob?.type !== 'image/webp') throw new Error('codec');
        const out = simpleWebp(await blob.arrayBuffer());
        if (out.length > MAX_BYTES) continue;
        let result = '';
        for (let n = 0; n < out.length; n += 8192) result += String.fromCharCode(...out.subarray(n, n + 8192));
        return btoa(result);
      }
      throw new Error('size');
    } finally {
      bitmap.close();
      canvas.width = canvas.height = 0;
    }
  }

  function create({ changed, refresh }) {
    const byId = id => document.getElementById('feedback-' + id);
    const area = byId('image-area');
    const picker = byId('image-files');
    const modal = byId('modal');
    const add = byId('image-add');
    const list = byId('images');
    const status = byId('image-state');
    const review = byId('image-review');
    const preview = byId('image-preview');
    const consent = byId('image-consent');
    let items = [], reviewed = [], error = '', pending = false, generation = 0;
    const batches = [];

    function renderList(target, values, removable) {
      target.replaceChildren();
      target.hidden = !values.length;
      values.forEach((data, index) => {
        const figure = document.createElement('figure');
        const zoom = document.createElement('button');
        zoom.type = 'button';
        zoom.className = 'feedback-thumb';
        zoom.setAttribute('aria-expanded', 'false');
        const img = document.createElement('img');
        img.src = 'data:image/webp;base64,' + data;
        img.alt = t('zoomImage', { n: index + 1 });
        img.draggable = false;
        zoom.appendChild(img);
        zoom.addEventListener('click', () => {
          const expanded = figure.classList.toggle('is-expanded');
          zoom.setAttribute('aria-expanded', String(expanded));
          if (expanded) zoom.scrollIntoView({ block: 'nearest' });
        });
        figure.appendChild(zoom);
        if (removable) {
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.disabled = pending;
          remove.className = 'btn btn-sm btn-ghost';
          remove.textContent = t('removeImage', { n: index + 1 });
          remove.addEventListener('click', () => {
            items.splice(index, 1);
            error = '';
            changed();
            render();
            add.focus();
          });
          figure.appendChild(remove);
        }
        target.appendChild(figure);
      });
    }

    function render() {
      renderList(list, items, true);
      renderList(preview, reviewed, false);
      status.hidden = !pending && !error && !items.length;
      status.classList.toggle('feedback-error', !!error);
      status.textContent = status.hidden ? '' : t(pending ? 'imageBusy' : (error || 'imageReady'), {
        n: items.length,
        kb: Math.ceil(items.reduce((total, data) => total + data.length * .75, 0) / 1024),
      });
      add.disabled = pending || items.length >= MAX_FILES;
      refresh();
    }

    async function receive(files) {
      if (!files.length || modal.hidden) return;
      changed();
      // Paste and drop can arrive while the file picker batch is encoding.
      // Count in-flight images too, and keep each selection atomic.
      const queued = batches.reduce((count, batch) => count + batch.length, 0);
      if (items.length + queued + files.length > MAX_FILES) { error = 'imageLimit'; render(); return; }
      batches.push(files);
      if (pending) return;
      const current = ++generation;
      pending = true;
      error = '';
      render();
      try {
        while (batches.length) {
          const next = [];
          try {
            for (const file of batches[0]) {
              next.push(await encode(file));
              if (current !== generation) return;
            }
            items = items.concat(next);
          } catch (_) {
            if (current !== generation) return;
            error = 'imageInvalid';
          }
          batches.shift();
        }
      } finally {
        if (current === generation) { pending = false; render(); }
      }
    }

    add.addEventListener('click', () => picker.click());
    picker.addEventListener('change', () => {
      const files = Array.from(picker.files);
      picker.value = '';
      receive(files);
    });
    modal.addEventListener('paste', event => {
      const files = Array.from(event.clipboardData?.files || []);
      if (!files.length) return;
      event.preventDefault();
      receive(files);
    });
    modal.addEventListener('dragover', event => {
      if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
      event.preventDefault();
      event.stopPropagation();
      area.classList.add('is-dragging');
    });
    modal.addEventListener('dragleave', event => {
      if (!modal.contains(event.relatedTarget)) area.classList.remove('is-dragging');
    });
    modal.addEventListener('drop', event => {
      area.classList.remove('is-dragging');
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length) return;
      event.preventDefault();
      event.stopPropagation();
      receive(files);
    });
    consent.addEventListener('change', refresh);

    function resetReview() {
      consent.checked = false;
      review.hidden = true;
      reviewed = [];
      preview.replaceChildren();
    }

    return {
      fields: () => items.length ? { schemaVersion: 2, attachments: [...items] } : { schemaVersion: 1 },
      busy: () => pending,
      hasImages: () => items.length > 0 || pending,
      approved: () => !items.length || (!review.hidden && reviewed.length === items.length && consent.checked),
      review(values = [], canSend) {
        if (!Array.isArray(values) || items.length !== values.length || items.some((item, i) => item !== values[i])) return false;
        reviewed = values;
        review.hidden = !values.length;
        consent.parentElement.hidden = !canSend;
        renderList(preview, reviewed, false);
        refresh();
        return true;
      },
      clear() {
        generation++;
        pending = false;
        batches.length = 0;
        items = [];
        area.classList.remove('is-dragging');
        error = '';
        resetReview();
        render();
      },
      resetReview,
      render,
    };
  }
  window.FeedbackImages = Object.freeze({ create });
})();
