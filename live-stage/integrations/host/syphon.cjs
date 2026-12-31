'use strict';
const {loadSyphon, PROGRAM} = require('../../../electron/syphon');

// Keep IOSurface pointers inside the stage process. The sandboxed desk only
// receives VideoFrames from Electron's own sharedTexture transfer channel.
function createMacStage(native = loadSyphon()) {
  const supported = native.supported();
  const slot = 3;
  let started = false;
  return {
    frame:() => supported ? native.frame() : null,
    release:seq => native.release(seq),
    findSender:() => (supported && native.findSender()) || {found:false},
    closeInput:() => native.closeInput(),
    startPGM() {
      if (!supported) throw Error('這台 Mac 無法使用 Metal，請改用「開啟純舞台視窗」。');
      if (!started) native.start(slot,PROGRAM);
      started = true;
    },
    sendPGM:handle => native.publish(slot,handle,1920,1080),
    getStatus:() => native.status(slot),
    closePGM() {
      if (started) native.stop(slot);
      started = false;
    },
  };
}
module.exports = {createMacStage};
