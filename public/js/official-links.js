(() => {
  'use strict';

  // Browser buttons and Electron's exact external-link allowlist use the same destinations.
  const downloads = 'https://github.com/z22115554/elitesand-pro/releases';
  const sites = new Map([
    [downloads, '官方下載'],
    ['https://www.threads.com/@elitesand.pro', 'Threads'],
    ['https://x.com/ElitesandPro', 'X'],
  ]);

  if (typeof module === 'object' && module.exports) {
    module.exports = { isOfficialLink: (url) => sites.has(url) };
    return;
  }

  document.querySelectorAll('[data-official-links]').forEach((row) => {
    sites.forEach((label, url) => {
      const link = document.createElement('a');
      link.className = 'btn btn-sm' + (url === downloads ? ' btn-primary' : '');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = label;
      if (url === downloads) link.dataset.i18n = 'officialLinks.download';
      row.appendChild(link);
    });

    const feedback = document.createElement('button');
    feedback.type = 'button';
    feedback.className = 'btn btn-sm btn-ghost';
    feedback.dataset.i18n = 'feedback.launchBtn';
    feedback.dataset.officialFeedback = '';
    feedback.setAttribute('aria-haspopup', 'dialog');
    feedback.setAttribute('aria-controls', 'feedback-modal');
    feedback.textContent = '回報問題';
    row.appendChild(feedback);
  });
})();
