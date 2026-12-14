const SAMPLE_RATE = 8000;
const DEFAULT_DURATION = 20;
const DEFAULT_CHUNK_DURATION = 0.5;

class TimedRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.maxLength = 0;
    this.chunkLength = Math.round(DEFAULT_CHUNK_DURATION * SAMPLE_RATE);
    this.pendingBuffer = new Float32Array(this.chunkLength);
    this.pendingIndex = 0;
    this.totalSamples = 0;
    this.recording = false;

    this.port.onmessage = (event) => {
      const data = event.data || {};
      switch (data.message) {
        case "start": {
          const duration = Number(data.duration) > 0 ? Number(data.duration) : DEFAULT_DURATION;
          const chunkDuration =
            Number(data.chunkDuration) > 0 ? Number(data.chunkDuration) : DEFAULT_CHUNK_DURATION;
          this.maxLength = Math.round(duration * SAMPLE_RATE);
          this.chunkLength = Math.max(128, Math.round(chunkDuration * SAMPLE_RATE));
          this.pendingBuffer = new Float32Array(this.chunkLength);
          this.pendingIndex = 0;
          this.totalSamples = 0;
          this.recording = true;
          this.port.postMessage({ message: "[rec.js] Recording started" });
          break;
        }
        case "stop":
          this.recording = false;
          this.pendingIndex = 0;
          this.totalSamples = 0;
          break;
      }
    };
  }

  flushChunk() {
    if (this.pendingIndex <= 0) return;
    const chunk = this.pendingBuffer.slice(0, this.pendingIndex);
    this.pendingIndex = 0;
    this.port.postMessage(
      {
        message: "chunk",
        chunk,
        totalSamples: this.totalSamples,
        health: this.maxLength > 0 ? Math.min(1, this.totalSamples / this.maxLength) : 1,
      },
      [chunk.buffer],
    );
  }

  process(inputs) {
    if (!this.recording) return true;

    const channelL = inputs[0]?.[0];
    if (!channelL || !channelL.length) return true;

    const remaining = this.maxLength - this.totalSamples;
    if (remaining <= 0) {
      this.flushChunk();
      this.recording = false;
      this.port.postMessage({
        message: "finished",
        totalSamples: this.totalSamples,
      });
      return true;
    }

    const take = Math.min(channelL.length, remaining);
    let offset = 0;

    while (offset < take) {
      const space = this.chunkLength - this.pendingIndex;
      const copyLen = Math.min(space, take - offset);
      this.pendingBuffer.set(channelL.subarray(offset, offset + copyLen), this.pendingIndex);
      this.pendingIndex += copyLen;
      this.totalSamples += copyLen;
      offset += copyLen;

      if (this.pendingIndex >= this.chunkLength) {
        this.flushChunk();
      }
    }

    if (this.totalSamples >= this.maxLength) {
      this.flushChunk();
      this.recording = false;
      this.port.postMessage({
        message: "finished",
        totalSamples: this.totalSamples,
      });
    }

    return true;
  }
}

registerProcessor("timed-recorder", TimedRecorder);
