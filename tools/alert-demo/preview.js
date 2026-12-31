// Run in the pop-out's own window. The stage accepts messages only from
// its direct parent, including in the browser demo.
window.AlertDemoPlay = (frame, message, origin) => {
  frame.contentWindow.postMessage(message, origin);
};
