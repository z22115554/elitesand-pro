// 音樂在 48 kHz 的圖上已經套過移調、音量、響度校正。只封裝送到桌面引擎，
// 不回放到 AudioContext，也不從系統輸出或麥克風取樣。
class ExclusiveMusicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.packet = new Int16Array(480 * 2);
    this.offset = 0;
    this.active = true;
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') this.active = false;
    };
  }

  process(inputs, outputs) {
    if (!this.active) return false;
    const [left, right = left] = inputs[0];
    const frames = outputs[0][0].length;
    for (let i = 0; i < frames; ++i) {
      // 空檔仍保留時鐘。主執行緒只轉送目前播放中的那條鏈。
      this.packet[this.offset++] = this.s16(left?.[i]);
      this.packet[this.offset++] = this.s16(right?.[i]);
      if (this.offset === this.packet.length) {
        const pcm = this.packet.buffer;
        this.port.postMessage(pcm, [pcm]);
        this.packet = new Int16Array(480 * 2);
        this.offset = 0;
      }
    }
    return true;
  }

  s16(value) {
    return Number.isFinite(value) ? Math.max(-32768, Math.min(32767, Math.round(value * 32768))) : 0;
  }
}

registerProcessor('exclusive-music', ExclusiveMusicProcessor);
