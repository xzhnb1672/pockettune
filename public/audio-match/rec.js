const DEFAULT_SAMPLE_RATE = 8000;
const TARGET_SAMPLE_RATE = 8000;
const DEFAULT_DURATION = 20;
const DEFAULT_CHUNK_DURATION = 0.5;

class TimedRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.maxLength = 0;
    this.inputSampleRate = DEFAULT_SAMPLE_RATE;
    this.chunkLength = Math.round(DEFAULT_CHUNK_DURATION * this.inputSampleRate);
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
          // 使用 AudioContext 实际采样率计算采集窗口与分片长度，缺省回退到 8000Hz
          const sampleRate =
            Number(data.sampleRate) > 0 ? Number(data.sampleRate) : DEFAULT_SAMPLE_RATE;
          this.inputSampleRate = sampleRate;
          this.maxLength = Math.round(duration * sampleRate);
          this.chunkLength = Math.max(128, Math.round(chunkDuration * sampleRate));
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

  /** 将实际采样率的输入重采样为 8kHz，保持 3 秒 8kHz 指纹窗口语义 */
  resampleChunk(input) {
    if (this.inputSampleRate === TARGET_SAMPLE_RATE) return input;
    const ratio = this.inputSampleRate / TARGET_SAMPLE_RATE;
    const outputLength = Math.max(1, Math.round(input.length / ratio));
    const output = new Float32Array(outputLength);

    if (ratio > 1) {
      // 降采样：对每个输出点覆盖的输入区间求平均，降低混叠影响
      for (let i = 0; i < outputLength; i++) {
        const start = Math.floor(i * ratio);
        const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
        let sum = 0;
        for (let j = start; j < end; j++) sum += input[j];
        output[i] = sum / (end - start);
      }
    } else {
      // 升采样：线性插值
      const maxIndex = input.length - 1;
      for (let i = 0; i < outputLength; i++) {
        const position = Math.min(maxIndex, i * ratio);
        const left = Math.floor(position);
        const right = Math.min(maxIndex, left + 1);
        const frac = position - left;
        output[i] = input[left] + (input[right] - input[left]) * frac;
      }
    }
    return output;
  }

  flushChunk() {
    if (this.pendingIndex <= 0) return;
    const rawChunk = this.pendingBuffer.slice(0, this.pendingIndex);
    this.pendingIndex = 0;
    const chunk = this.resampleChunk(rawChunk);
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
