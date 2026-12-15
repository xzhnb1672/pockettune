<template>
  <n-flex class="song-recognition" :size="20" align="center" vertical>
    <div class="recognition-control">
      <n-button
        class="record-button"
        :class="{ recording: status === 'recording' }"
        :disabled="status === 'recognizing'"
        :loading="status === 'preparing'"
        type="primary"
        circle
        :aria-label="status === 'recording' ? '停止听歌识曲' : '开始听歌识曲'"
        @click="handleRecordButtonClick"
      >
        <template v-if="status !== 'preparing'" #icon>
          <n-spin v-if="status === 'recognizing'" :size="36" />
          <SvgIcon v-else name="Music" :size="42" />
        </template>
      </n-button>
      <Transition name="fade" mode="out-in">
        <div v-if="status === 'recording'" class="recording-status">
          <div class="waveform" aria-hidden="true">
            <span v-for="index in 5" :key="index" :style="{ animationDelay: `${index * 0.12}s` }" />
          </div>
          <n-text class="countdown">已听 {{ elapsedSeconds }} 秒</n-text>
          <n-text depth="3">
            正在聆听，最多 {{ MAX_LISTEN_DURATION }} 秒（剩余 {{ countdown }} 秒）
          </n-text>
          <n-button class="stop-button" size="small" strong secondary @click="stopRecognition">
            停止识别
          </n-button>
        </div>
        <div v-else class="status-text">
          <n-text>{{ statusText }}</n-text>
          <n-text v-if="status === 'idle'" depth="3">
            请靠近播放音源，最多聆听 {{ MAX_LISTEN_DURATION }} 秒，识别到即停
          </n-text>
          <n-button
            v-if="status === 'recognizing' || status === 'preparing'"
            class="stop-button"
            size="small"
            strong
            secondary
            @click="stopRecognition"
          >
            {{ status === 'preparing' ? '取消准备' : '取消识别' }}
          </n-button>
        </div>
      </Transition>
    </div>

    <n-alert v-if="errorMessage" type="warning" :bordered="false">
      {{ errorMessage }}
    </n-alert>

    <Transition name="fade">
      <n-card v-if="match" class="match-result" :bordered="false">
        <n-flex :wrap="false" align="center" :size="16">
          <s-image
            :src="match.cover"
            :size="88"
            :observe-visibility="false"
            class="cover"
            alt="歌曲封面"
          />
          <n-flex class="song-info" :size="4" vertical>
            <n-text class="song-name" strong>{{ match.name }}</n-text>
            <n-text depth="2">{{ match.artists }}</n-text>
            <n-text depth="3">匹配位置：{{ matchTime }}</n-text>
          </n-flex>
        </n-flex>
        <n-flex class="result-actions" justify="end">
          <n-button strong secondary :disabled="status !== 'success'" @click="resetRecognition">
            重新识别
          </n-button>
          <n-button type="primary" strong secondary @click="searchInApp">
            <template #icon>
              <SvgIcon name="Search" />
            </template>
            在本软件搜索
          </n-button>
        </n-flex>
      </n-card>
    </Transition>
  </n-flex>
</template>

<script setup lang="ts">
import request from "@/utils/request";
import { useRouter } from "vue-router";

const SAMPLE_RATE = 8000;
const MAX_LISTEN_DURATION = 20;
const WINDOW_DURATION = 3;
const RECOGNIZE_INTERVAL = 2;
const CHUNK_DURATION = 0.5;
const WINDOW_SAMPLES = SAMPLE_RATE * WINDOW_DURATION;
const INTERVAL_SAMPLES = SAMPLE_RATE * RECOGNIZE_INTERVAL;
const FALLBACK_FINISH_TIMEOUT = (MAX_LISTEN_DURATION + 1.5) * 1000;

const router = useRouter();
const AUDIO_ASSET_BASE = `${import.meta.env.BASE_URL}audio-match/`;

interface RecognitionSong {
  id: number;
  name: string;
  artists?: { name: string }[];
  album?: { name?: string; picUrl?: string };
  cover?: string;
}

interface RecognitionMatch {
  song: RecognitionSong;
  startTime?: number;
}

interface RecognitionResponse {
  data?: { result?: RecognitionMatch[] };
}

interface MatchResult {
  id: number;
  name: string;
  artists: string;
  cover?: string;
  startTime: number;
}

interface RecorderMessage {
  message: string;
  chunk?: Float32Array;
  totalSamples?: number;
  health?: number;
}

type RecognitionStatus = "idle" | "preparing" | "recording" | "recognizing" | "success";

declare global {
  interface Window {
    GenerateFP?: (recording: Float32Array) => Promise<string>;
  }
}

const status = ref<RecognitionStatus>("idle");
const errorMessage = ref("");
const match = ref<MatchResult | null>(null);
const elapsedSeconds = ref(0);
const countdown = ref(MAX_LISTEN_DURATION);

let audioContext: AudioContext | null = null;
let mediaStream: MediaStream | null = null;
let mediaSource: MediaStreamAudioSourceNode | null = null;
let recorderNode: AudioWorkletNode | null = null;
let countdownTimer: ReturnType<typeof setInterval> | undefined;
let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
let fingerprintPromise: Promise<void> | undefined;
let disposed = false;

let activeSessionId = 0;
let activeAbortController: AbortController | null = null;
let recordingStartedAt = 0;
let rollingBuffer = new Float32Array(0);
let totalSamples = 0;
let lastRecognizedTotalSamples = 0;
let hasAttempted = false;
let isRecognizing = false;
let recordingFinished = false;
let hadSuccessfulResponse = false;
let lastRequestError: unknown = null;

const statusText = computed(() => {
  switch (status.value) {
    case "preparing":
      return "正在准备麦克风…";
    case "recognizing":
      return "正在识别，请稍候…";
    case "success":
      return "识别成功";
    default:
      return "点击麦克风，开始听歌识曲";
  }
});

const matchTime = computed(() => {
  const seconds = Math.max(0, Math.floor((match.value?.startTime || 0) / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
});

/** 按依赖顺序加载 wasm 与指纹算法，重复打开时复用已加载脚本 */
const loadFingerprint = async (): Promise<void> => {
  if (typeof window.GenerateFP === "function") return;
  if (fingerprintPromise) return fingerprintPromise;

  fingerprintPromise = (async () => {
    for (const file of ["afp.wasm.js", "afp.js"]) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `${AUDIO_ASSET_BASE}${file}`;
        script.dataset.audioMatch = file;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load ${file}`));
        document.head.appendChild(script);
      });
    }
    if (typeof window.GenerateFP !== "function") {
      throw new Error("Audio fingerprint generator is unavailable");
    }
  })().catch((error) => {
    fingerprintPromise = undefined;
    throw error;
  });

  return fingerprintPromise;
};

const clearCountdown = () => {
  if (countdownTimer !== undefined) clearInterval(countdownTimer);
  countdownTimer = undefined;
};

const clearFallbackTimer = () => {
  if (fallbackTimer !== undefined) clearTimeout(fallbackTimer);
  fallbackTimer = undefined;
};

const syncElapsed = (seconds: number) => {
  const clamped = Math.min(
    MAX_LISTEN_DURATION,
    Math.max(elapsedSeconds.value, Math.floor(Math.max(0, seconds))),
  );
  elapsedSeconds.value = clamped;
  countdown.value = Math.max(0, MAX_LISTEN_DURATION - clamped);
};

const abortActiveRequest = () => {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
};

const resetRecognitionState = () => {
  rollingBuffer = new Float32Array(0);
  totalSamples = 0;
  lastRecognizedTotalSamples = 0;
  hasAttempted = false;
  isRecognizing = false;
  recordingFinished = false;
  hadSuccessfulResponse = false;
  lastRequestError = null;
};

/** 断开音频节点、停止所有音轨，关闭弹窗时也由卸载钩子调用 */
const releaseRecording = () => {
  clearCountdown();
  clearFallbackTimer();
  if (recorderNode) {
    try {
      recorderNode.port.postMessage({ message: "stop" });
    } catch {
      // 节点可能已断开，忽略停止消息异常
    }
    recorderNode.port.onmessage = null;
    recorderNode.disconnect();
    recorderNode = null;
  }
  mediaSource?.disconnect();
  mediaSource = null;
  mediaStream?.getTracks().forEach((track) => track.stop());
  mediaStream = null;
  const context = audioContext;
  audioContext = null;
  if (context && context.state !== "closed") void context.close().catch(() => undefined);
};

const appendChunk = (chunk: Float32Array) => {
  if (!chunk.length) return;
  totalSamples += chunk.length;

  if (chunk.length >= WINDOW_SAMPLES) {
    rollingBuffer = chunk.slice(chunk.length - WINDOW_SAMPLES);
    return;
  }

  const combinedLength = rollingBuffer.length + chunk.length;
  if (combinedLength <= WINDOW_SAMPLES) {
    const next = new Float32Array(combinedLength);
    next.set(rollingBuffer, 0);
    next.set(chunk, rollingBuffer.length);
    rollingBuffer = next;
  } else {
    const keepLength = WINDOW_SAMPLES - chunk.length;
    const next = new Float32Array(WINDOW_SAMPLES);
    next.set(rollingBuffer.subarray(rollingBuffer.length - keepLength), 0);
    next.set(chunk, keepLength);
    rollingBuffer = next;
  }
};

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "未获得麦克风权限，请在系统设置中允许应用使用麦克风后重试";
    }
    if (error.name === "NotFoundError" || error.name === "OverconstrainedError") {
      return "未找到可用的麦克风，请检查设备后重试";
    }
    if (error.name === "NotReadableError") {
      return "麦克风暂时不可用，请关闭占用麦克风的其他应用后重试";
    }
    if (error.message === "请求超时") {
      return "网络请求超时，请检查网络后重试";
    }
    if (error.message === "识别服务响应异常") {
      return "识别服务响应异常，请检查网络后重试";
    }
  }
  return "识别失败，请检查网络或麦克风后重试";
};

/** 只有拿到有效的业务响应才算网络请求成功，超时返回 null 不能标记成功 */
const isValidRecognitionResponse = (
  response: unknown,
): response is RecognitionResponse & { data: NonNullable<RecognitionResponse["data"]> } => {
  if (!response || typeof response !== "object") return false;
  const data = (response as RecognitionResponse).data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  return data.result == null || Array.isArray(data.result);
};

const shouldTriggerRecognition = (isFinal: boolean): boolean => {
  if (isRecognizing) return false;
  if (rollingBuffer.length < WINDOW_SAMPLES) return false;
  if (isFinal) return totalSamples > lastRecognizedTotalSamples;
  if (!hasAttempted) return true;
  return totalSamples - lastRecognizedTotalSamples >= INTERVAL_SAMPLES;
};

const finishWithoutMatch = (sessionId: number) => {
  if (disposed || sessionId !== activeSessionId) return;
  releaseRecording();
  status.value = "idle";
  errorMessage.value =
    !hadSuccessfulResponse && lastRequestError
      ? getErrorMessage(lastRequestError)
      : "没听出来，再试一次";
};

const triggerRecognition = async (sessionId: number) => {
  if (disposed || sessionId !== activeSessionId) return;
  if (!shouldTriggerRecognition(recordingFinished)) {
    if (recordingFinished && !isRecognizing) {
      finishWithoutMatch(sessionId);
    }
    return;
  }

  isRecognizing = true;
  hasAttempted = true;
  lastRecognizedTotalSamples = totalSamples;
  const windowSamples = new Float32Array(rollingBuffer.slice(-WINDOW_SAMPLES));

  try {
    await loadFingerprint();
  } catch (error) {
    console.error("加载音频指纹模块失败:", error);
    if (sessionId === activeSessionId) {
      isRecognizing = false;
    }
    if (disposed || sessionId !== activeSessionId) return;
    activeSessionId += 1;
    releaseRecording();
    status.value = "idle";
    errorMessage.value = getErrorMessage(error);
    return;
  }

  if (disposed || sessionId !== activeSessionId) {
    if (sessionId === activeSessionId) isRecognizing = false;
    return;
  }

  const controller = new AbortController();
  activeAbortController = controller;

  try {
    const audioFP = await window.GenerateFP!(windowSamples);
    if (disposed || sessionId !== activeSessionId) return;

    const response = await request<RecognitionResponse>({
      url: "/audio/match",
      method: "POST",
      params: { duration: WINDOW_DURATION, audioFP },
      signal: controller.signal,
    });
    if (disposed || sessionId !== activeSessionId) return;

    const responseValid = isValidRecognitionResponse(response);
    if (responseValid) {
      hadSuccessfulResponse = true;
      lastRequestError = null;
    } else if (!response) {
      // request 封装在超时时会返回 null，不能当作成功响应
      lastRequestError = new Error("请求超时");
    } else {
      // response 存在但 data 为空（服务端 5xx / 空响应体等），属于响应异常而非超时
      lastRequestError = new Error("识别服务响应异常");
    }

    const result = responseValid
      ? response.data.result?.find((item) => item?.song?.id)
      : undefined;
    if (result) {
      activeSessionId += 1;
      releaseRecording();
      const { song } = result;
      match.value = {
        id: song.id,
        name: song.name || "未知歌曲",
        artists:
          song.artists?.map((artist) => artist.name).filter(Boolean).join(" / ") || "未知歌手",
        cover: song.cover || song.album?.picUrl,
        startTime: Number(result.startTime) || 0,
      };
      status.value = "success";
      return;
    }
  } catch (error) {
    if (disposed || sessionId !== activeSessionId) return;
    console.warn("听歌识曲窗口请求失败:", error);
    lastRequestError = error;
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
    if (sessionId === activeSessionId) {
      isRecognizing = false;
    }
  }

  if (disposed || sessionId !== activeSessionId) return;

  if (recordingFinished) {
    if (shouldTriggerRecognition(true)) {
      void triggerRecognition(sessionId);
    } else {
      finishWithoutMatch(sessionId);
    }
  } else if (shouldTriggerRecognition(false)) {
    void triggerRecognition(sessionId);
  }
};

const handleRecordingFinished = (sessionId: number) => {
  if (disposed || sessionId !== activeSessionId || recordingFinished) return;
  recordingFinished = true;
  syncElapsed(MAX_LISTEN_DURATION);
  releaseRecording();
  if (isRecognizing) {
    status.value = "recognizing";
  } else if (shouldTriggerRecognition(true)) {
    status.value = "recognizing";
    void triggerRecognition(sessionId);
  } else {
    finishWithoutMatch(sessionId);
  }
};

const startRecognition = async () => {
  if (status.value === "preparing" || status.value === "recording" || status.value === "recognizing") {
    return;
  }
  const sessionId = ++activeSessionId;
  abortActiveRequest();
  releaseRecording();
  resetRecognitionState();

  status.value = "preparing";
  errorMessage.value = "";
  match.value = null;
  elapsedSeconds.value = 0;
  countdown.value = MAX_LISTEN_DURATION;

  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
    status.value = "idle";
    errorMessage.value = "当前环境不支持麦克风录音，请更新应用或系统 WebView 后重试";
    return;
  }

  try {
    // 优先请求权限，避免已拒绝权限时留下未使用的 AudioContext
    mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
    });
    if (disposed || sessionId !== activeSessionId) return releaseRecording();

    // 录音准备阶段预加载指纹脚本，避免首个 3 秒窗口触发时额外等待
    void loadFingerprint().catch(() => undefined);

    audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    await audioContext.resume();
    await audioContext.audioWorklet.addModule(`${AUDIO_ASSET_BASE}rec.js`);
    if (disposed || sessionId !== activeSessionId || !audioContext) return releaseRecording();

    recorderNode = new AudioWorkletNode(audioContext, "timed-recorder");
    // 部分 WebView 会忽略 8000Hz 请求，读取实际采样率交给 Worklet 重采样回 8kHz
    const actualSampleRate = audioContext.sampleRate || SAMPLE_RATE;
    mediaSource = audioContext.createMediaStreamSource(mediaStream);
    mediaSource.connect(recorderNode);
    recorderNode.port.onmessage = (event: MessageEvent<RecorderMessage>) => {
      if (disposed || sessionId !== activeSessionId) return;
      if (event.data.message === "chunk" && event.data.chunk instanceof Float32Array) {
        appendChunk(event.data.chunk);
        syncElapsed(totalSamples / SAMPLE_RATE);
        void triggerRecognition(sessionId);
      } else if (event.data.message === "finished") {
        handleRecordingFinished(sessionId);
      }
    };
    recorderNode.port.postMessage({
      message: "start",
      duration: MAX_LISTEN_DURATION,
      chunkDuration: CHUNK_DURATION,
      sampleRate: actualSampleRate,
    });
    recordingStartedAt = Date.now();
    status.value = "recording";
    countdownTimer = setInterval(() => {
      syncElapsed((Date.now() - recordingStartedAt) / 1000);
    }, 500);
    fallbackTimer = setTimeout(() => {
      handleRecordingFinished(sessionId);
    }, FALLBACK_FINISH_TIMEOUT);
  } catch (error) {
    console.error("启动听歌识曲失败:", error);
    releaseRecording();
    if (disposed || sessionId !== activeSessionId) return;
    status.value = "idle";
    errorMessage.value = getErrorMessage(error);
  }
};

const stopRecognition = () => {
  activeSessionId += 1;
  abortActiveRequest();
  releaseRecording();
  resetRecognitionState();
  status.value = "idle";
  errorMessage.value = "";
  elapsedSeconds.value = 0;
  countdown.value = MAX_LISTEN_DURATION;
};

const handleRecordButtonClick = () => {
  if (status.value === "recording") {
    stopRecognition();
    return;
  }
  void startRecognition();
};

const resetRecognition = () => {
  activeSessionId += 1;
  abortActiveRequest();
  releaseRecording();
  resetRecognitionState();
  status.value = "idle";
  match.value = null;
  errorMessage.value = "";
  elapsedSeconds.value = 0;
  countdown.value = MAX_LISTEN_DURATION;
};

const searchInApp = () => {
  if (!match.value) return;
  const artist = match.value.artists.split(" / ")[0] || "";
  const keyword = [match.value.name, artist !== "未知歌手" ? artist : ""]
    .filter(Boolean)
    .join(" ")
    .trim();
  window.$modal.destroyAll?.();
  router.push({ name: "search", query: { keyword } });
};

const handlePageHidden = () => {
  if (disposed) return;
  // P7：部分 WebView 在麦克风权限弹窗时会触发 hidden，preparing 阶段若直接 stop 会导致首启被静默中断。
  // 仅对已真正开始录音 / 识别的阶段停止；preparing 交给正常的权限 / 启动流程与 onBeforeUnmount 处理。
  if (status.value === "recording" || status.value === "recognizing") {
    stopRecognition();
    return;
  }
  if (status.value === "preparing") return;
  releaseRecording();
};

const handleVisibilityChange = () => {
  if (document.visibilityState === "hidden") {
    handlePageHidden();
  }
};

onMounted(() => {
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pagehide", handlePageHidden);
});

onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("pagehide", handlePageHidden);
  disposed = true;
  activeSessionId += 1;
  abortActiveRequest();
  releaseRecording();
});
</script>

<style scoped lang="scss">
.song-recognition {
  width: 100%;
  padding: 8px 0 4px;

  .recognition-control {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-height: 204px;
  }

  .record-button {
    width: 112px;
    height: 112px;
    margin-bottom: 20px;
    box-shadow: 0 8px 24px rgba(var(--primary), 0.2);

    &.recording {
      animation: recording-pulse 1.5s ease-in-out infinite;
    }

    :deep(.n-button__icon) {
      margin: 0;
    }
  }

  .recording-status,
  .status-text {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    text-align: center;
  }

  .countdown {
    font-size: 24px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .stop-button {
    margin-top: 4px;
  }

  .waveform {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 24px;

    span {
      width: 4px;
      height: 8px;
      border-radius: 2px;
      background-color: rgb(var(--primary));
      animation: waveform 0.8s ease-in-out infinite alternate;
    }
  }

  .n-alert {
    width: 100%;
  }

  .match-result {
    width: 100%;
    border-radius: 12px;

    .cover {
      flex-shrink: 0;
      overflow: hidden;
      border-radius: 8px;
    }

    .song-info {
      min-width: 0;

      .song-name {
        font-size: 16px;
      }
    }

    .result-actions {
      margin-top: 16px;
    }
  }
}

@keyframes recording-pulse {
  50% {
    box-shadow: 0 0 0 10px rgba(var(--primary), 0.12);
  }
}

@keyframes waveform {
  to {
    height: 24px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .record-button.recording,
  .waveform span {
    animation: none;
  }
}
</style>
