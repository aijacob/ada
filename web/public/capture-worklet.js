// ADA's microphone, read on the audio thread: chunks (4096 samples unless asked otherwise) go to the page in
// order, so nothing is lost when the page is busy drawing or transcribing.
class AdaCapture extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.size = (o && o.processorOptions && o.processorOptions.size) || 4096;
    this.buf = new Float32Array(this.size);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer]);
          this.buf = new Float32Array(this.size);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("ada-capture", AdaCapture);
