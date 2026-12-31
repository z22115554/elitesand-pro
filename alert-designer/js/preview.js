window.AlertDemoPlay = (frame, message, origin) => {
  frame.contentWindow.postMessage(message, origin);
};
