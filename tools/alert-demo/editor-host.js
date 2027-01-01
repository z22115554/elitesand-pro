/* The demo has no control connection. Preview opens a second local stage. */
window.AlertEditorHost = {
  request: window.AlertDemoStore.request,
  settings: done => done({ settings: { alerts: { volume:70, character:{} } } }),
  trial({ design, sample, name }) { window.AlertDemo.preview(design, sample, name); },
  media: asset => window.AlertDemoMedia(asset),
  initial() {
    return { event: window.AlertDemo.event(), template:new URLSearchParams(location.search).get('template') };
  },
};
