class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = 0;
    this.muted = false;
    this.port.onmessage = (event) => {
      if (event.data && event.data.type === "mute") {
        this.muted = Boolean(event.data.muted);
      }
    };
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    const length = channel ? channel.length : 128;
    const block = new Float32Array(length);
    if (channel && !this.muted) {
      block.set(channel);
    }
    this.port.postMessage({
      type: "block",
      frame: this.frame,
      samples: block,
      missed: !channel,
    });
    this.frame += length;
    return true;
  }
}

registerProcessor("capture-processor", CaptureProcessor);
