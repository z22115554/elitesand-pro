/* The demo has no control connection. Preview opens a second local stage. */
window.AlertEditorHost = {
  localPreview: true,
  request: window.AlertDemoStore.request,
  settings: done => done({ settings: { alerts: { volume:70, character:{} } } }),
  trial({ design, sample, name }) { window.AlertDemo.preview(design, sample, name); },
  media: asset => window.AlertDemoMedia(asset),
  initial() {
    const params = new URLSearchParams(location.search);
    return { event:window.AlertDemo.event(), template:params.get('template'), blank:params.get('blank') === '1' };
  },
};
