<template>
  <div
    :class="['qq-vinyl-cover', { playing: statusStore.playStatus }]"
    @pointerdown.stop
    @pointerup="onCoverPointerUp"
  >
    <!-- 顶部极简唱针 -->
    <div class="vinyl-stylus" aria-hidden="true">
      <div class="stylus-pivot" />
      <div class="stylus-arm" />
      <div class="stylus-head" />
    </div>

    <!-- 外圈微光托环 -->
    <div class="vinyl-halo">
      <!-- 黑胶唱片盘（播放时旋转，暂停时停留在当前角度） -->
      <div class="vinyl-disc">
        <!-- 唱片细纹与高光反光层 -->
        <div class="vinyl-grooves" aria-hidden="true" />
        <div class="vinyl-sheen" aria-hidden="true" />

        <!-- 中心圆形专辑封面 -->
        <div class="vinyl-art">
          <s-image
            :key="coverUrl"
            :src="coverUrl"
            cache-type="covers"
            :observe-visibility="false"
            object-fit="cover"
            class="vinyl-art-img"
          />
          <!-- 动态封面 -->
          <Transition name="fade" mode="out-in">
            <video
              v-if="dynamicCover && settingStore.dynamicCover"
              ref="videoRef"
              :src="dynamicCover"
              :poster="coverUrl"
              :class="['vinyl-dynamic', { loaded: dynamicCoverLoaded }]"
              muted
              autoplay
              playsinline
              preload="auto"
              disablepictureinpicture
              @loadeddata="dynamicCoverLoaded = true"
              @ended="dynamicCoverEnded"
              @error="onDynamicCoverError"
              @stalled="onDynamicCoverError"
            />
          </Transition>
          <!-- 中心轴心点 -->
          <div class="vinyl-spindle" aria-hidden="true" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { songDynamicCover } from "@/api/song";
import { useBlobURLManager } from "@/core/resource/BlobURLManager";
import { useMusicStore, useSettingStore, useStatusStore } from "@/stores";
import { isLogin } from "@/utils/auth";
import { isElectron } from "@/utils/env";
import { isEmpty } from "lodash-es";

const musicStore = useMusicStore();
const statusStore = useStatusStore();
const settingStore = useSettingStore();

// 本地歌曲高清封面
const localCoverDataUrl = ref<string>("");

// 动态封面
const dynamicCover = ref<string>("");
const dynamicCoverLoaded = ref<boolean>(false);
const videoRef = ref<HTMLVideoElement | null>(null);

const coverUrl = computed(() => {
  if (localCoverDataUrl.value) return localCoverDataUrl.value;
  return musicStore.getSongCover("l");
});

const cleanupLocalCover = () => {
  localCoverDataUrl.value = "";
};

const cleanupDynamicCover = () => {
  if (videoRef.value) {
    videoRef.value.pause();
    videoRef.value.src = "";
    videoRef.value.load();
  }
  dynamicCover.value = "";
  dynamicCoverLoaded.value = false;
};

const { start: dynamicCoverStart, stop: dynamicCoverStop } = useTimeoutFn(
  () => {
    dynamicCoverLoaded.value = true;
    videoRef.value?.play();
  },
  2000,
  { immediate: false },
);

const getLocalCover = async () => {
  if (!isElectron || !musicStore.playSong.path || musicStore.playSong.type === "streaming") {
    cleanupLocalCover();
    return;
  }
  const blobURLManager = useBlobURLManager();
  const blobURL = blobURLManager.getBlobURL(musicStore.playSong.path);
  if (blobURL) {
    localCoverDataUrl.value = blobURL;
    return;
  }
  try {
    const coverData = (await window.electron.ipcRenderer.invoke(
      "get-music-cover",
      musicStore.playSong.path,
    )) as { data: ArrayBuffer; format: string } | null;
    if (coverData) {
      const blob = new Blob([coverData.data], { type: coverData.format });
      const reader = new FileReader();
      localCoverDataUrl.value = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.onabort = reject;
        reader.readAsDataURL(blob);
      });
    } else {
      localCoverDataUrl.value = "";
    }
  } catch (error) {
    console.error("获取本地封面失败:", error);
    localCoverDataUrl.value = "";
  }
};

const getDynamicCover = async () => {
  if (
    isLogin() !== 1 ||
    musicStore.playSong.path ||
    !musicStore.playSong.id ||
    !settingStore.dynamicCover
  ) {
    cleanupDynamicCover();
    return;
  }
  dynamicCoverStop();
  dynamicCoverLoaded.value = false;
  try {
    const result = await songDynamicCover(musicStore.playSong.id);
    if (!isEmpty(result.data) && result?.data?.videoPlayUrl) {
      dynamicCover.value = String(result.data.videoPlayUrl).replace(/^http:\/\//i, "https://");
    } else {
      dynamicCover.value = "";
    }
  } catch {
    dynamicCover.value = "";
  }
};

const dynamicCoverEnded = () => {
  dynamicCoverLoaded.value = false;
  dynamicCoverStart();
};

const onDynamicCoverError = () => {
  cleanupDynamicCover();
  dynamicCoverStop();
};

// 双击封面切换全局歌词偏移
const onDoubleClickCover = () => {
  if (!settingStore.globalLyricOffsetEnabled || !settingStore.globalLyricOffsetDoubleClickApply) {
    return;
  }
  const currentSongId = musicStore.playSong?.id;
  if (!currentSongId) return;

  const offsetValue = settingStore.globalLyricOffsetValue;
  const currentOffset = statusStore.getSongOffset(currentSongId);
  const sign = offsetValue > 0 ? "+" : "";

  if (settingStore.globalLyricOffsetAlwaysApply) {
    if (currentOffset === offsetValue) {
      statusStore.setSongOffset(currentSongId, -offsetValue);
      window.$message?.success("本歌曲将临时关闭偏移");
    } else {
      statusStore.resetSongOffset(currentSongId);
      window.$message?.success(`已恢复全局偏移: ${sign}${offsetValue}ms`);
    }
  } else {
    if (currentOffset === offsetValue) {
      statusStore.resetSongOffset(currentSongId);
      window.$message?.success(`已关闭单曲偏移: ${sign}${offsetValue}ms`);
    } else {
      statusStore.setSongOffset(currentSongId, offsetValue);
      window.$message?.success(`已开启单曲偏移: ${sign}${offsetValue}ms`);
    }
  }
};

let lastTapAt = 0;
let lastTapX = 0;
let lastTapY = 0;
const DOUBLE_TAP_DELAY = 320;
const DOUBLE_TAP_DISTANCE = 24;

const onCoverPointerUp = (event: PointerEvent) => {
  if (event.pointerType === "mouse" && event.button !== 0) return;

  const now = Date.now();
  const dx = event.clientX - lastTapX;
  const dy = event.clientY - lastTapY;
  const isDoubleTap =
    now - lastTapAt <= DOUBLE_TAP_DELAY && Math.hypot(dx, dy) <= DOUBLE_TAP_DISTANCE;

  if (isDoubleTap) {
    lastTapAt = 0;
    onDoubleClickCover();
    return;
  }

  lastTapAt = now;
  lastTapX = event.clientX;
  lastTapY = event.clientY;
};

watch(
  () => [musicStore.playSong.id, settingStore.dynamicCover],
  () => getDynamicCover(),
);

watch(
  () => musicStore.playSong.path,
  () => getLocalCover(),
  { immediate: true },
);

onMounted(() => {
  getDynamicCover();
  getLocalCover();
});

onBeforeUnmount(() => {
  dynamicCoverStop();
  cleanupDynamicCover();
  cleanupLocalCover();
});
</script>

<style lang="scss" scoped>
@keyframes qqVinylSpin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.qq-vinyl-cover {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: clamp(220px, 64vw, 300px);
  aspect-ratio: 1 / 1;
  user-select: none;
  padding-top: 14px;

  // 顶部极简唱针
  .vinyl-stylus {
    position: absolute;
    top: -12px;
    left: 50%;
    width: 24px;
    height: 76px;
    margin-left: -12px;
    transform-origin: 12px 10px;
    transform: rotate(-28deg);
    transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
    z-index: 4;
    pointer-events: none;

    .stylus-pivot {
      position: absolute;
      top: 2px;
      left: 4px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 35%, #f0f0f0 0%, #9b9ea4 65%, #4b4e54 100%);
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
    }

    .stylus-arm {
      position: absolute;
      top: 14px;
      left: 10px;
      width: 4px;
      height: 46px;
      border-radius: var(--qq-radius-pill, 999px);
      background: linear-gradient(90deg, #b8bbc2 0%, #ffffff 50%, #80848c 100%);
      box-shadow: 0 2px 4px rgba(0, 0, 0, 0.35);
    }

    .stylus-head {
      position: absolute;
      top: 56px;
      left: 6px;
      width: 12px;
      height: 18px;
      border-radius: 4px;
      background: linear-gradient(180deg, #d7d9de 0%, #6f737b 100%);
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.45);
    }
  }

  // 外圈玻璃微光环
  .vinyl-halo {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 8px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: var(--qq-shadow-player, 0 10px 40px rgba(0, 0, 0, 0.28));
  }

  // 黑胶唱片盘本体
  .vinyl-disc {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle, #181a1d 0%, #101214 58%, #1d2024 72%, #0c0d0f 100%);
    animation: qqVinylSpin 24s linear infinite;
    animation-play-state: paused;
    will-change: transform;
    transform: translateZ(0);
    overflow: hidden;
  }

  // 同心圆唱片细纹
  .vinyl-grooves {
    position: absolute;
    inset: 4px;
    border-radius: 50%;
    background: repeating-radial-gradient(
      circle at center,
      rgba(255, 255, 255, 0.04) 0px,
      rgba(255, 255, 255, 0.04) 1px,
      transparent 1px,
      transparent 4px
    );
    pointer-events: none;
  }

  // 金属光泽斜角反光
  .vinyl-sheen {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(
      from 35deg,
      rgba(255, 255, 255, 0) 0deg,
      rgba(255, 255, 255, 0.09) 32deg,
      rgba(255, 255, 255, 0) 68deg,
      rgba(255, 255, 255, 0) 180deg,
      rgba(255, 255, 255, 0.07) 212deg,
      rgba(255, 255, 255, 0) 248deg,
      rgba(255, 255, 255, 0) 360deg
    );
    pointer-events: none;
  }

  // 中心圆形专辑封面
  .vinyl-art {
    position: relative;
    width: 66%;
    height: 66%;
    border-radius: 50%;
    overflow: hidden;
    border: 3px solid rgba(15, 17, 18, 0.92);
    box-shadow:
      0 0 0 1px rgba(255, 255, 255, 0.14),
      0 6px 18px rgba(0, 0, 0, 0.48);
    z-index: 2;

    .vinyl-art-img {
      width: 100%;
      height: 100%;

      :deep(img) {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: 50%;
      }
    }

    .vinyl-dynamic {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
      opacity: 0;
      transition: opacity 0.6s ease;

      &.loaded {
        opacity: 1;
      }
    }

    // 中心微小唱片轴孔
    .vinyl-spindle {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      background: var(--qq-player-bg, #0f1112);
      border: 2px solid rgba(255, 255, 255, 0.24);
      box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.7);
      pointer-events: none;
    }
  }

  // 仅在播放时旋转与下压唱针
  &.playing {
    .vinyl-stylus {
      transform: rotate(-6deg);
    }

    .vinyl-disc {
      animation-play-state: running;
    }
  }
}
</style>
