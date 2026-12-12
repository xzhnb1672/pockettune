<script lang="ts">
type MobilePageType = "comment" | "info" | "lyric";
let savedPageType: MobilePageType = "info";
</script>

<template>
  <div
    ref="mobileStart"
    :class="['full-player-mobile', { 'pad-portrait': isPadDevice }]"
    :style="{
      '--lyric-h-offset': lyricHeaderHorizontalPadding,
      '--pad-portrait-lrc-size': padPortraitLyricSize,
      '--pad-portrait-lrc-tran-size': padPortraitLyricTranSize,
      '--pad-portrait-lrc-roma-size': padPortraitLyricRomaSize,
    }"
  >
    <div ref="topBarRef" class="top-bar">
      <!-- 左：下拉收起 -->
      <div
        class="btn"
        role="button"
        aria-label="收起播放页"
        @click.stop="statusStore.showFullPlayer = false"
      >
        <SvgIcon name="Down" :size="26" />
      </div>
      <!-- 中：页面指示切换（多页显示页签，单页显示歌曲信息） -->
      <div v-if="totalPages > 1" class="top-tabs" @click.stop>
        <span
          v-if="hasComment"
          :class="['top-tab', { active: currentPageType === 'comment' }]"
          @click.stop="pageIndex = commentIdx"
        >
          评论
        </span>
        <span
          :class="['top-tab', { active: currentPageType === 'info' }]"
          @click.stop="pageIndex = infoIdx"
        >
          歌曲
        </span>
        <span
          v-if="hasLyric"
          :class="['top-tab', { active: currentPageType === 'lyric' }]"
          @click.stop="pageIndex = lyricIdx"
        >
          歌词
        </span>
      </div>
      <div v-else class="top-song-meta">
        <span class="top-song-name text-hidden">{{ topSongName }}</span>
        <span class="top-song-artist text-hidden">{{ artistName }}</span>
      </div>
      <!-- 右：纯净歌词 / 横屏沉浸式入口 -->
      <div
        v-if="showPureLyricButton && currentPageType === 'lyric'"
        :class="['btn pure-btn', { open: statusStore.pureLyricMode }]"
        role="button"
        aria-label="切换纯净歌词"
        @click.stop="togglePureLyricMode"
      >
        <SvgIcon name="TextPlay" :size="24" />
      </div>
      <div
        v-else-if="canEnterImmersive"
        class="btn"
        role="button"
        aria-label="进入横屏沉浸式"
        @click.stop="enterImmersive"
      >
        <SvgIcon name="Fullscreen" :size="22" />
      </div>
      <div v-else class="btn-placeholder" aria-hidden="true" />
    </div>

    <!-- 下拉手势捕获区：信息页覆盖顶栏 + 封面区域；歌词页限定在歌曲信息块 -->
    <div ref="dragHandleRef" class="drag-handle" :style="dragHandleStyle" aria-hidden="true" />

    <div
      :class="[
        'mobile-content',
        { swiping: isHorizontalSwipe, 'no-transition': pageTransitionDisabled },
      ]"
      :style="{ transform: contentTransform, '--page-count': totalPages }"
      @click.stop
    >
      <div v-if="hasComment" class="page comment-page">
        <PlayerComment :active="pageIndex === commentIdx" embedded class="mobile-comment" />
      </div>

      <div class="page info-page">
        <div ref="coverSectionRef" class="cover-section">
          <QQVinylCover />
        </div>

        <div class="info-group">
          <div class="song-info-bar">
            <div class="info-section">
              <PlayerData :center="false" :light="false" class="mobile-data" />
            </div>
          </div>

          <!-- 歌词预览：当前行高亮 + 上下淡出，点击展开全屏歌词 -->
          <div
            v-if="hasLyric"
            class="lyric-preview"
            role="button"
            aria-label="展开全屏歌词"
            @click.stop="openFullLyric"
          >
            <PlayerLyric
              v-if="currentPageType === 'info' || isHorizontalSwipe"
              class="lyric-preview-inner"
            />
          </div>

          <!-- 次级操作行：收藏、评论、音质、添加到歌单、更多 -->
          <QQSecondaryActions :has-comment="hasComment" @open-comment="pageIndex = commentIdx" />

          <div class="progress-section" data-no-page-swipe>
            <PlayerSlider class="player qq-player-slider" :show-tooltip="false" />
            <div class="time-row">
              <span class="time" @click="toggleTimeFormat">{{ timeDisplay[0] }}</span>
              <span class="time" @click="toggleTimeFormat">{{ timeDisplay[1] }}</span>
            </div>
          </div>

          <!-- 主控制区：播放模式 / 上一首 / 大圆绿底播放暂停 / 下一首 / 播放队列 -->
          <div class="control-section" data-no-page-swipe>
            <n-dropdown
              v-if="musicStore.playSong.type !== 'radio' && !statusStore.personalFmMode"
              :options="playModeOptions"
              trigger="click"
              placement="top-start"
              :show-arrow="false"
              :style="playModeMenuStyle"
              @select="handlePlayModeSelect"
            >
              <div
                :class="['mode-btn', 'play-mode-btn', { active: isPlayModeActive }]"
                role="button"
                :aria-label="`循环模式：${statusStore.repeatModeLabel}`"
              >
                <SvgIcon :name="statusStore.repeatIcon" :size="22" />
                <span class="mode-label">{{ statusStore.repeatModeLabel }}</span>
              </div>
            </n-dropdown>
            <div
              v-else-if="statusStore.personalFmMode"
              class="mode-btn"
              role="button"
              aria-label="不喜欢"
              @click.stop="trashPersonalFm"
            >
              <SvgIcon name="ThumbDown" :size="20" />
            </div>
            <div v-else class="placeholder" />

            <div
              class="ctrl-btn"
              role="button"
              aria-label="上一首"
              @click.stop="player.nextOrPrev('prev')"
            >
              <SvgIcon name="SkipPrev" :size="32" />
            </div>

            <n-button
              :loading="statusStore.playLoading"
              class="play-btn"
              type="primary"
              strong
              circle
              aria-label="播放或暂停"
              @click.stop="player.playOrPause()"
            >
              <template #icon>
                <Transition name="fade" mode="out-in">
                  <SvgIcon
                    :key="statusStore.playStatus ? 'Pause' : 'Play'"
                    :name="statusStore.playStatus ? 'Pause' : 'Play'"
                    :size="32"
                  />
                </Transition>
              </template>
            </n-button>

            <div
              class="ctrl-btn"
              role="button"
              aria-label="下一首"
              @click.stop="player.nextOrPrev('next')"
            >
              <SvgIcon name="SkipNext" :size="32" />
            </div>

            <n-badge
              v-if="showPortraitPlaylistButton"
              :value="dataStore.playList?.length ?? 0"
              :show="settingStore.showPlaylistCount"
              :max="9999"
            >
              <div
                class="mode-btn"
                role="button"
                aria-label="播放队列"
                @click.stop="statusStore.playListShow = true"
              >
                <SvgIcon name="PlayList" :size="22" />
              </div>
            </n-badge>
            <div v-else class="placeholder" />
          </div>
        </div>
      </div>

      <div v-if="hasLyric" class="page lyric-page">
        <div class="lyric-header">
          <div
            class="lyric-cover"
            data-no-page-swipe
            @pointerdown.stop
            @pointerup="onLyricCoverPointerUp"
          >
            <s-image
              :src="musicStore.getSongCover('s')"
              cache-type="covers"
              class="lyric-cover-image"
            />
          </div>
          <div class="lyric-info">
            <div class="name text-hidden">
              {{
                settingStore.hideBracketedContent
                  ? removeBrackets(musicStore.playSong.name)
                  : musicStore.playSong.name
              }}
            </div>
            <div class="artist text-hidden">{{ artistName }}</div>
          </div>
          <div
            v-if="musicStore.playSong.type !== 'radio'"
            class="action-btn"
            @click.stop="
              toLikeSong(musicStore.playSong, !dataStore.isLikeSong(musicStore.playSong.id))
            "
          >
            <SvgIcon
              :name="dataStore.isLikeSong(musicStore.playSong.id) ? 'Favorite' : 'FavoriteBorder'"
              :size="24"
              :class="{ liked: dataStore.isLikeSong(musicStore.playSong.id) }"
            />
          </div>
        </div>
        <div class="lyric-main">
          <PlayerLyric />
        </div>
      </div>
    </div>

    <div v-if="totalPages > 1" class="pagination">
      <div
        v-for="i in totalPages"
        :key="i"
        :class="['dot', { active: pageIndex === i - 1 }]"
        @click="pageIndex = i - 1"
      />
    </div>

    <!-- 移动端竖屏频谱：贴底浮层，与封面/歌词页共享展示 -->
    <PlayerSpectrum
      v-if="settingStore.showSpectrums"
      class="mobile-spectrum"
      :color="statusStore.mainColor ? `rgb(${statusStore.mainColor})` : 'rgb(239 239 239)'"
      :show="true"
      :height="56"
    />
  </div>
</template>

<script setup lang="ts">
import { useSwipe } from "@vueuse/core";
import { useMusicStore, useStatusStore, useDataStore, useSettingStore } from "@/stores";
import { usePlayerController } from "@/core/player/PlayerController";
import { useSongManager } from "@/core/player/SongManager";
import { useTimeFormat } from "@/composables/useTimeFormat";
import { useDevice } from "@/composables/useDevice";
import { useOrientationTransition } from "@/composables/useOrientationTransition";
import { isCapacitorAndroid } from "@/utils/env";
import { toLikeSong } from "@/utils/auth";
import { removeBrackets } from "@/utils/format";
import { renderIcon } from "@/utils/helper";
import { getFontSize } from "@/utils/style";
import type { RepeatModeType } from "@/types/shared/play-mode";
import type { DropdownOption } from "naive-ui";
import QQVinylCover from "./qq/QQVinylCover.vue";
import QQSecondaryActions from "./qq/QQSecondaryActions.vue";

const musicStore = useMusicStore();
const statusStore = useStatusStore();
const settingStore = useSettingStore();
const dataStore = useDataStore();
const player = usePlayerController();
const songManager = useSongManager();
const { timeDisplay, toggleTimeFormat } = useTimeFormat();

// 顶栏单页歌曲名
const topSongName = computed(() => {
  const raw = musicStore.playSong.name || "未知曲目";
  return settingStore.hideBracketedContent ? removeBrackets(raw) : raw;
});

// 循环模式：顺序播放 / 列表循环 / 单曲循环；随机播放作为独立开关
// 按钮上直接显示当前循环模式名称，窄屏手机上无需 hover 也能看到
const isPlayModeActive = computed(
  () => statusStore.shuffleMode !== "off" || statusStore.repeatMode !== "off",
);

// 播放模式菜单：深色不透明底，避免继承播放页半透明主题后文字看不清
const playModeMenuStyle = {
  "--n-color": "rgba(24, 26, 30, 0.96)",
  "--n-text-color": "#f2f2f2",
  "--n-option-text-color": "#f2f2f2",
  "--n-option-text-color-hover": "#ffffff",
  "--n-option-text-color-active": "#31c27c",
  "--n-option-color-hover": "rgba(49, 194, 124, 0.18)",
  "--n-option-color-active": "rgba(49, 194, 124, 0.12)",
  borderRadius: "12px",
  boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
};

const playModeOptions = computed<DropdownOption[]>(() => {
  const mark = (active: boolean) => (active ? "  ✓" : "");
  return [
    {
      key: "off",
      label: `顺序播放${mark(statusStore.repeatMode === "off")}`,
      icon: renderIcon("Repeat"),
    },
    {
      key: "list",
      label: `列表循环${mark(statusStore.repeatMode === "list")}`,
      icon: renderIcon("Repeat"),
    },
    {
      key: "one",
      label: `单曲循环${mark(statusStore.repeatMode === "one")}`,
      icon: renderIcon("RepeatSong"),
    },
    { key: "divider", type: "divider" },
    {
      key: "shuffle",
      label: `${statusStore.shuffleMode === "off" ? "开启随机播放" : "关闭随机播放"}${mark(statusStore.shuffleMode !== "off")}`,
      icon: renderIcon(statusStore.shuffleIcon),
    },
  ];
});

const handlePlayModeSelect = (key: string | number) => {
  if (key === "shuffle") {
    player.toggleShuffle(statusStore.shuffleMode === "off" ? "on" : "off");
    return;
  }
  player.toggleRepeat(key as RepeatModeType);
};

const trashPersonalFm = () => {
  songManager.personalFMTrash(musicStore.personalFMSong?.id, () => player.nextOrPrev("next"));
};

const LYRIC_HEADER_MAX_PADDING = 60;

// 沉浸式横屏入口：方向锁交给 native SENSOR_LANDSCAPE
// 走硬件层 isPhoneDevice，防止平板竖屏（布局是手机 UI）误冒出沉浸式入口
const { isPadDevice, isPhoneDevice, isPhonePortrait } = useDevice();
const canEnterImmersive = computed(() => isCapacitorAndroid && isPhoneDevice.value);
// 纯净模式按钮：手机竖屏 / 平板竖屏 + 有歌词 + 非电台
const showPureLyricButton = computed(
  () => isPhonePortrait.value && musicStore.isHasLrc && musicStore.playSong.type !== "radio",
);
const showPortraitPlaylistButton = computed(
  () => isPhonePortrait.value && !statusStore.personalFmMode,
);
const togglePureLyricMode = () => {
  statusStore.pureLyricMode = !statusStore.pureLyricMode;
};
// 接入电影感切换协调器：Backdrop + Hero + Stagger 三层动效
const orientationTransition = useOrientationTransition();
const enterImmersive = async () => {
  await orientationTransition.enter(musicStore.songCover);
};

// Hero 流转的起点位置（竖屏 cover 容器）
const coverSectionRef = ref<HTMLElement | null>(null);
watch(coverSectionRef, (el) => orientationTransition.setCoverEl(el, "portrait"));
onBeforeUnmount(() => orientationTransition.setCoverEl(null, "portrait"));

const mobileStart = ref<HTMLElement | null>(null);
const topBarRef = ref<HTMLElement | null>(null);
const dragHandleRef = ref<HTMLElement | null>(null);

// 歌词/评论可用性
const hasLyric = computed(() => musicStore.isHasLrc && musicStore.playSong.type !== "radio");
// 纯净模式下仍保留评论页：用户可从最左侧滑出，按需查看评论
const hasComment = computed(() => {
  if (musicStore.playSong.path) return false;
  if (settingStore.fullscreenPlayerElements?.comments === false) return false;
  const id = musicStore.playSong.id;
  return typeof id === "number" && id > 0;
});

// 总页数（信息页恒存在，评论/歌词按需）
const totalPages = computed(() => 1 + (hasComment.value ? 1 : 0) + (hasLyric.value ? 1 : 0));
// 页面顺序: [评论 | 信息 | 歌词]
// 评论页索引（恒为 0，若不存在则 -1）
const commentIdx = computed(() => (hasComment.value ? 0 : -1));
// 信息页索引（评论存在则后移一位）
const infoIdx = computed(() => (hasComment.value ? 1 : 0));
// 歌词页索引（在信息页之后）
const lyricIdx = computed(() => (hasLyric.value ? infoIdx.value + 1 : -1));

// 上次访问的页面类型 → 当前布局下的实际索引；不存在则回退到信息页
const resolveSavedPageIndex = (type: MobilePageType): number => {
  if (type === "comment" && hasComment.value) return commentIdx.value;
  if (type === "lyric" && hasLyric.value) return lyricIdx.value;
  return infoIdx.value;
};

// 默认落在「信息」页，并尽量恢复上次浏览的页面类型
const pageIndex = ref(resolveSavedPageIndex(savedPageType));
const pageTransitionDisabled = ref(false);
const pageSwipeBlocked = ref(false);
let pageTransitionTimer = 0;
let lastLyricCoverTapAt = 0;
let lastLyricCoverTapX = 0;
let lastLyricCoverTapY = 0;

const LYRIC_COVER_DOUBLE_TAP_DELAY = 320;
const LYRIC_COVER_DOUBLE_TAP_DISTANCE = 24;

const applyGlobalLyricOffsetToCurrentSong = () => {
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

// 歌词页封面使用双点，避免和移动端下滑手势冲突
const onLyricCoverPointerUp = (event: PointerEvent) => {
  event.stopPropagation();
  if (event.cancelable) event.preventDefault();
  if (event.pointerType === "mouse" && event.button !== 0) return;

  const now = Date.now();
  const dx = event.clientX - lastLyricCoverTapX;
  const dy = event.clientY - lastLyricCoverTapY;
  const isDoubleTap =
    now - lastLyricCoverTapAt <= LYRIC_COVER_DOUBLE_TAP_DELAY &&
    Math.hypot(dx, dy) <= LYRIC_COVER_DOUBLE_TAP_DISTANCE;

  if (isDoubleTap) {
    lastLyricCoverTapAt = 0;
    applyGlobalLyricOffsetToCurrentSong();
    return;
  }

  lastLyricCoverTapAt = now;
  lastLyricCoverTapX = event.clientX;
  lastLyricCoverTapY = event.clientY;
};

const lyricHeaderHorizontalPadding = computed(() => {
  const padding = Math.max(0, settingStore.lyricHorizontalOffset);
  return `${Math.min(padding, LYRIC_HEADER_MAX_PADDING)}px`;
});

const padPortraitLyricSize = computed(() =>
  getFontSize(Math.min(settingStore.lyricFontSize, 40), settingStore.lyricFontSizeMode),
);
const padPortraitLyricTranSize = computed(() =>
  getFontSize(Math.min(settingStore.lyricTranFontSize, 20), settingStore.lyricFontSizeMode),
);
const padPortraitLyricRomaSize = computed(() =>
  getFontSize(Math.min(settingStore.lyricRomaFontSize, 16), settingStore.lyricFontSizeMode),
);

// 当前页面类型
const currentPageType = computed<MobilePageType>(() => {
  if (pageIndex.value === commentIdx.value) return "comment";
  if (pageIndex.value === lyricIdx.value) return "lyric";
  return "info";
});

// 点击歌词预览展开全屏歌词
const openFullLyric = () => {
  if (lyricIdx.value >= 0) {
    pageIndex.value = lyricIdx.value;
  }
};

// 下拉关闭手势捕获区：信息页覆盖顶栏 + 封面区域；歌词页限定在歌曲信息块
const dragHandleStyle = computed(() => {
  if (currentPageType.value === "info") {
    return {
      top: "0",
      left: "0",
      right: "0",
      height: "calc(40px + var(--mobile-safe-top) + var(--page-zoom-100vh, 100vh) * 0.32)",
    };
  }
  if (currentPageType.value === "lyric") {
    return {
      top: "calc(52px + var(--mobile-safe-top))",
      // 歌词页保留下滑手势，但避开左侧封面区域，防止封面双点被捕获层吃掉
      left: "calc(20px + var(--lyric-h-offset, 0px) + 72px)",
      right: "72px",
      height: "74px",
    };
  }
  return {
    top: "0",
    left: "0",
    right: "0",
    height: "calc(56px + var(--mobile-safe-top))",
  };
});

// 顶部区域下拉关闭：整个全屏播放器（含背景蒙层）跟手下移，露出底部主页面
let dragValue = 0;
const CLOSE_THRESHOLD = 120;
const REVEAL_DISTANCE = 480;
const SPRING_TRANSITION =
  "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s cubic-bezier(0.22, 1, 0.36, 1)";

// 缓存目标元素，避免 touchmove 每帧 DOM 查询
let parentEl: HTMLElement | null = null;
let mainEl: HTMLElement | null = null;
let rafId = 0;
let pendingDy = 0;

const writeStyles = (dy: number) => {
  if (parentEl) {
    if (dy <= 0) {
      parentEl.style.transform = "";
    } else {
      const scale = Math.max(0.92, 1 - dy / 2400);
      parentEl.style.transform = `translate3d(0, ${dy}px, 0) scale(${scale})`;
    }
  }
  if (mainEl) {
    if (dy <= 0) {
      mainEl.style.opacity = "";
      mainEl.style.transform = "";
    } else {
      const progress = Math.min(dy / REVEAL_DISTANCE, 1);
      mainEl.style.opacity = String(progress);
      mainEl.style.transform = `scale(${0.9 + progress * 0.1})`;
    }
  }
};

// 通过 rAF 节流，避免 touchmove 高频写样式导致掉帧
const scheduleFlush = (dy: number) => {
  pendingDy = dy;
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    writeStyles(pendingDy);
  });
};

const beginDrag = () => {
  parentEl = (mobileStart.value?.parentElement as HTMLElement | null) ?? null;
  mainEl = document.getElementById("main");
  // 拖动期间禁用过渡 + 提示合成层，避免每帧重排
  if (parentEl) {
    parentEl.style.transition = "none";
    parentEl.style.willChange = "transform";
    parentEl.style.transformOrigin = "50% 0";
    parentEl.style.borderRadius = "28px";
    parentEl.style.backfaceVisibility = "hidden";
    parentEl.style.contain = "paint";
  }
  if (mainEl) {
    mainEl.style.transition = "none";
    mainEl.style.willChange = "transform, opacity";
  }
};

const clearWillChange = () => {
  if (parentEl) parentEl.style.willChange = "";
  if (mainEl) mainEl.style.willChange = "";
};

const resetInlineStyles = () => {
  if (parentEl) {
    parentEl.style.transition = "";
    parentEl.style.transform = "";
    parentEl.style.borderRadius = "";
    parentEl.style.transformOrigin = "";
    parentEl.style.willChange = "";
    parentEl.style.backfaceVisibility = "";
    parentEl.style.backdropFilter = "";
    parentEl.style.contain = "";
  }
  if (mainEl) {
    mainEl.style.transition = "";
    mainEl.style.opacity = "";
    mainEl.style.transform = "";
    mainEl.style.willChange = "";
  }
};

// 方向锁，避免左右翻页手势触发下拉
let directionLock: "h" | "v" | null = null;
let dragStarted = false;
const DIRECTION_LOCK_TOLERANCE = 8;

const { lengthX: topLengthX, lengthY: topLengthY } = useSwipe(dragHandleRef, {
  threshold: 0,
  passive: true,
  onSwipeStart: () => {
    directionLock = null;
    dragStarted = false;
  },
  onSwipe: () => {
    // 横向手势锁定后直接放行给翻页 useSwipe 处理
    if (directionLock === "h") return;
    if (!directionLock) {
      const ax = Math.abs(topLengthX.value);
      const ay = Math.abs(topLengthY.value);
      if (Math.max(ax, ay) < DIRECTION_LOCK_TOLERANCE) return;
      directionLock = ay > ax ? "v" : "h";
      if (directionLock === "h") return;
    }
    if (!dragStarted) {
      beginDrag();
      dragStarted = true;
    }
    // useSwipe 的 lengthY = startY - currentY，下滑时为负值
    const dy = -topLengthY.value;
    // 仅允许向下拖动；上滑做强阻尼
    dragValue = dy >= 0 ? dy : dy * 0.2;
    scheduleFlush(Math.max(dragValue, 0));
  },
  onSwipeEnd: () => {
    const wasDragging = dragStarted;
    directionLock = null;
    dragStarted = false;
    if (!wasDragging) return;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (dragValue > CLOSE_THRESHOLD) {
      // 触发关闭：清掉 inline transition 让父级 @leave 钩子从当前位移继续滑出
      if (parentEl) {
        parentEl.style.transition = "";
      }
      // 同步把主页面平滑回到完全可见，避免卡片滑出过程中仍然可见拖动半透明状态
      if (mainEl) {
        mainEl.style.transition =
          "opacity 0.32s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)";
        mainEl.style.opacity = "1";
        mainEl.style.transform = "scale(1)";
      }
      statusStore.showFullPlayer = false;
      window.setTimeout(() => {
        clearWillChange();
        resetInlineStyles();
      }, 400);
    } else {
      // 取消关闭：弹簧回弹（border-radius 不参与过渡，立即清掉避免末尾突变）
      if (parentEl) {
        parentEl.style.transition = SPRING_TRANSITION;
        parentEl.style.borderRadius = "";
      }
      if (mainEl) mainEl.style.transition = SPRING_TRANSITION;
      writeStyles(0);
      window.setTimeout(() => {
        clearWillChange();
        resetInlineStyles();
      }, 360);
    }
    dragValue = 0;
  },
});

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
  if (pageTransitionTimer) window.clearTimeout(pageTransitionTimer);
  resetInlineStyles();
});

const disablePageTransitionOnce = () => {
  pageTransitionDisabled.value = true;
  if (pageTransitionTimer) window.clearTimeout(pageTransitionTimer);
  pageTransitionTimer = window.setTimeout(() => {
    pageTransitionTimer = 0;
    pageTransitionDisabled.value = false;
  }, 80);
};

const artistName = computed(() => {
  const artists = musicStore.playSong.artists;
  if (Array.isArray(artists)) {
    return artists.map((artist) => artist.name).join(" / ");
  }
  return (artists as string) || "未知艺术家";
});

// 页面可用性变化时按页面语义迁移 pageIndex
watch([hasComment, hasLyric], (_n, [prevHasComment, prevHasLyric]) => {
  disablePageTransitionOnce();
  const prevCommentIdx = prevHasComment ? 0 : -1;
  const prevInfoIdx = prevHasComment ? 1 : 0;
  const prevLyricIdx = prevHasLyric ? prevInfoIdx + 1 : -1;

  let prevType: MobilePageType = "info";
  if (pageIndex.value === prevCommentIdx) prevType = "comment";
  else if (pageIndex.value === prevLyricIdx) prevType = "lyric";

  pageIndex.value = resolveSavedPageIndex(prevType);
});

// 同步缓存页面语义
watch(currentPageType, (t) => {
  savedPageType = t;
});

const isNoPageSwipeTarget = (event: TouchEvent) => {
  const target = event.target;
  return target instanceof HTMLElement && Boolean(target.closest("[data-no-page-swipe]"));
};

const { direction, isSwiping, lengthX, lengthY } = useSwipe(mobileStart, {
  threshold: 5,
  passive: true,
  onSwipeStart: (event) => {
    pageSwipeBlocked.value = isNoPageSwipeTarget(event);
  },
  onSwipeEnd: () => {
    if (pageSwipeBlocked.value) {
      pageSwipeBlocked.value = false;
      return;
    }
    if (totalPages.value <= 1) return;
    // 仅在主方向为水平时触发翻页，避免上下滑动歌词/评论误触
    if (Math.abs(lengthX.value) <= Math.abs(lengthY.value)) return;

    if (direction.value === "left" && lengthX.value > 100) {
      pageIndex.value = Math.min(pageIndex.value + 1, totalPages.value - 1);
    } else if (direction.value === "right" && lengthX.value < -100) {
      pageIndex.value = Math.max(pageIndex.value - 1, 0);
    }
  },
});

// 当前滑动是否为水平方向（用于跟手位移）
const isHorizontalSwipe = computed(
  () =>
    !pageSwipeBlocked.value && isSwiping.value && Math.abs(lengthX.value) > Math.abs(lengthY.value),
);

const contentTransform = computed(() => {
  const pageWidthPct = 100 / totalPages.value;
  const baseOffset = pageIndex.value * pageWidthPct;
  if (!isHorizontalSwipe.value || totalPages.value <= 1) {
    return `translateX(-${baseOffset}%)`;
  }

  let pixelOffset = lengthX.value;
  if (pageIndex.value === 0 && pixelOffset < 0) {
    pixelOffset *= 0.3;
  }
  if (pageIndex.value === totalPages.value - 1 && pixelOffset > 0) {
    pixelOffset *= 0.3;
  }

  return `translateX(calc(-${baseOffset}% - ${pixelOffset}px))`;
});
</script>

<style lang="scss" scoped>
.full-player-mobile {
  --mobile-safe-top: max(env(safe-area-inset-top), 0px);
  --mobile-safe-bottom: var(--safe-area-bottom);
  --mobile-title-max-width: min(70vw, 50vh);
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  // 频谱贴底浮层：absolute 锚定容器底部，避开 PlayerSpectrum 默认 fixed + z-index:-1
  :deep(.mobile-spectrum) {
    position: absolute;
    z-index: 1;
    opacity: 0.45 !important;
  }

  .drag-handle {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 0;
    z-index: 5;
    pointer-events: auto;
    background: transparent;
    touch-action: none;
  }

  .top-bar {
    position: absolute;
    inset: 0 0 auto;
    height: calc(56px + var(--mobile-safe-top));
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--mobile-safe-top) 20px 0;
    z-index: 10;

    .btn-placeholder {
      width: 40px;
      height: 40px;
    }

    // 顶栏单页歌曲信息
    .top-song-meta {
      flex: 1;
      min-width: 0;
      padding: 0 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      pointer-events: none;

      .top-song-name {
        max-width: 100%;
        font-size: var(--qq-font-body, 14px);
        font-weight: var(--qq-font-weight-strong, 600);
        color: var(--qq-text-dark, #f2f2f2);
        line-height: 1.3;
      }

      .top-song-artist {
        max-width: 100%;
        font-size: 11px;
        color: var(--qq-text-2-dark, #a7a7ad);
        line-height: 1.2;
      }
    }

    // 顶栏居中页面切换指示
    .top-tabs {
      display: flex;
      align-items: center;
      gap: 18px;
      pointer-events: auto;

      .top-tab {
        position: relative;
        font-size: var(--qq-font-body, 14px);
        font-weight: 500;
        color: var(--qq-text-2-dark, #a7a7ad);
        opacity: 0.72;
        padding: 4px 2px;
        cursor: pointer;
        transition:
          color 0.2s ease,
          opacity 0.2s ease;

        &.active {
          color: var(--qq-text-dark, #f2f2f2);
          font-weight: 600;
          opacity: 1;

          &::after {
            content: "";
            position: absolute;
            left: 50%;
            bottom: -2px;
            width: 14px;
            height: 2.5px;
            border-radius: var(--qq-radius-pill, 999px);
            background-color: var(--qq-primary, #31c27c);
            transform: translateX(-50%);
          }
        }
      }
    }

    .btn {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 0.2s;

      &:active {
        background-color: rgba(255, 255, 255, 0.1);
      }

      .n-icon {
        color: var(--qq-text-dark, #f2f2f2);
        opacity: 0.88;
      }

      &.pure-btn {
        border-radius: 8px;
        opacity: 0.6;
        transition:
          opacity 0.3s,
          background-color 0.3s,
          transform 0.3s;

        &.open {
          opacity: 1;
        }

        .n-icon {
          opacity: 1;
        }

        &:active {
          transform: scale(0.95);
        }
      }
    }
  }

  .mobile-content {
    flex: 1;
    display: flex;
    width: calc(var(--page-count, 1) * 100%);
    height: 100%;
    transition: transform 0.3s cubic-bezier(0.25, 1, 0.5, 1);
    // 横滑交给 useSwipe
    touch-action: pan-y;

    &.swiping,
    &.no-transition {
      transition: none;
    }

    .page {
      width: calc(100% / var(--page-count, 1));
      flex: 0 0 calc(100% / var(--page-count, 1));
      height: 100%;
      position: relative;
    }
  }

  .info-page {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    padding: 0 var(--qq-page-x, 16px) calc(28px + var(--mobile-safe-bottom));
    overflow-y: auto;

    .cover-section {
      width: 100%;
      flex: 1 1 auto;
      min-height: clamp(210px, 34vh, 320px);
      margin-top: calc(52px + var(--mobile-safe-top));
      margin-bottom: var(--qq-gap, 12px);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .info-group {
      width: 100%;
      max-width: 440px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      padding: 0 4px;
    }

    .song-info-bar {
      width: 100%;
      margin-bottom: 10px;

      .info-section {
        width: 100%;

        :deep(.mobile-data) {
          width: 100%;
          max-width: 100%;
          margin-top: 0;
          padding: 0;

          .name {
            margin-left: 0;

            .name-text {
              max-width: 100%;
              font-size: 18px;
              font-weight: 600;
              line-height: 1.35;
              color: var(--qq-text-dark, #f2f2f2);
            }
          }

          .alia {
            margin: 2px 0 4px 0;
            font-size: var(--qq-font-caption, 12px);
            color: var(--qq-text-2-dark, #a7a7ad);
            opacity: 0.72;
          }

          .artists {
            .n-icon {
              display: none;
            }

            .ar-list .ar {
              font-size: 13px;
              color: var(--qq-text-2-dark, #a7a7ad);
              opacity: 0.88;
            }
          }

          .album,
          .dj {
            font-size: var(--qq-font-caption, 12px);
            color: var(--qq-text-2-dark, #a7a7ad);
            opacity: 0.7;

            .n-icon {
              width: 14px;
              height: 14px;
              font-size: 14px;
              opacity: 0.75;
            }
          }

          .play-meta {
            display: none;
          }
        }
      }
    }

    // 歌词预览：当前行高亮 + 上下平滑淡出，点击展开全屏歌词
    .lyric-preview {
      width: 100%;
      height: 62px;
      margin-bottom: 10px;
      overflow: hidden;
      cursor: pointer;
      position: relative;
      border-radius: var(--qq-radius-s, 8px);

      :deep(.lyric-preview-inner) {
        pointer-events: none;
        width: 100%;
        height: 100%;
        filter: none;
        mask-image: linear-gradient(
          180deg,
          transparent 0%,
          rgba(255, 255, 255, 0.72) 20%,
          #ffffff 44%,
          #ffffff 66%,
          rgba(255, 255, 255, 0.65) 86%,
          transparent 100%
        );
        -webkit-mask-image: linear-gradient(
          180deg,
          transparent 0%,
          rgba(255, 255, 255, 0.72) 20%,
          #ffffff 44%,
          #ffffff 66%,
          rgba(255, 255, 255, 0.65) 86%,
          transparent 100%
        );

        .lyric-menu {
          display: none !important;
        }

        .am-lyric {
          padding: 0 !important;
          margin: 0 !important;
        }

        .amll-lyric-player {
          --amll-lp-font-size: 13px !important;
          --amll-lp-color: var(--qq-text-dark, #f2f2f2) !important;

          > div {
            padding-left: 0 !important;
            padding-right: 0 !important;
          }
        }

        .lyric {
          --lrc-size: 13px !important;
          --lrc-tran-size: 11px !important;
          --lrc-roma-size: 10px !important;

          .lrc-line.on {
            color: var(--qq-text-dark, #f2f2f2);
            opacity: 1;
            font-weight: 600;
          }
        }

        .lyric-scroll-container {
          padding: 0 !important;

          .placeholder:first-child {
            height: 18px !important;
          }
        }

        .lyric-loading {
          font-size: 12px;
          color: var(--qq-text-2-dark, #a7a7ad);
          opacity: 0.7;
        }
      }
    }

    .action-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      cursor: pointer;
      transition:
        background-color 0.2s ease,
        transform 0.18s ease;

      &:active {
        background-color: rgba(255, 255, 255, 0.12);
        transform: scale(0.92);
      }

      .n-icon {
        color: var(--qq-text-dark, #f2f2f2);
        opacity: 0.82;
        transition:
          opacity 0.2s ease,
          color 0.2s ease,
          transform 0.2s ease;

        &.liked {
          color: #ff4d6a;
          fill: #ff4d6a;
          opacity: 1;
        }
      }
    }

    // 细进度条 + 下方左右时间
    .progress-section {
      display: flex;
      flex-direction: column;
      margin: 0 0 14px;

      :deep(.qq-player-slider) {
        --n-rail-height: 3px;
        --n-rail-color: rgba(255, 255, 255, 0.22);
        --n-rail-color-hover: rgba(255, 255, 255, 0.28);
        --n-fill-color: var(--qq-primary, #31c27c);
        --n-fill-color-hover: var(--qq-primary-strong, #2aa66a);
        --n-handle-size: 10px;
        --n-handle-color: #ffffff;
        --n-handle-box-shadow: 0 0 6px rgba(49, 194, 124, 0.55);
        --n-handle-box-shadow-hover: 0 0 8px rgba(49, 194, 124, 0.75);
        padding: 8px 0 6px;

        .n-slider-handles .n-slider-handle {
          opacity: 1;
          transform: scale(1);
          transition: transform 0.16s ease;
        }

        &.drag .n-slider-handles .n-slider-handle {
          transform: scale(1.3);
        }
      }

      .time-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 2px;
      }

      .time {
        font-size: 11px;
        line-height: 1.2;
        color: var(--qq-text-2-dark, #a7a7ad);
        opacity: 0.82;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
      }
    }

    // 主控制区：大圆形绿底播放/暂停 + 上下首 + 模式
    .control-section {
      width: 100%;
      max-width: 380px;
      margin: 0 auto 14px;
      padding: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;

      .placeholder {
        width: 38px;
      }

      .mode-btn {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        opacity: 0.72;
        transition:
          background-color var(--qq-duration, 0.18s) var(--qq-ease, ease),
          opacity var(--qq-duration, 0.18s) var(--qq-ease, ease),
          transform var(--qq-duration, 0.18s) var(--qq-ease, ease);

        &.active {
          opacity: 1;
        }

        &:active {
          background-color: rgba(255, 255, 255, 0.12);
          transform: scale(0.92);
        }

        .n-icon {
          color: var(--qq-text-dark, #f2f2f2);
        }
      }

      // 循环模式按钮：图标下方直接显示模式名称，窄屏手机无需 hover 即可看到
      .play-mode-btn {
        width: 48px;
        height: 48px;
        border-radius: 14px;
        flex-direction: column;
        gap: 1px;

        .mode-label {
          font-size: 10px;
          line-height: 1;
          color: var(--qq-text-dark, #f2f2f2);
          white-space: nowrap;
          opacity: 0.85;
        }

        &.active .mode-label {
          opacity: 1;
          color: var(--qq-primary, #31c27c);
        }
      }

      :deep(.n-badge-sup) {
        background-color: rgba(var(--qq-primary-rgb, 49, 194, 124), 0.9);
        color: var(--qq-on-primary, #ffffff);
        font-size: 10px;
        height: 16px;
        line-height: 16px;
        padding: 0 4px;
      }

      .ctrl-btn {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition:
          background-color var(--qq-duration, 0.18s) var(--qq-ease, ease),
          transform var(--qq-duration, 0.18s) var(--qq-ease, ease);

        &:active {
          background-color: rgba(255, 255, 255, 0.12);
          transform: scale(0.92);
        }

        .n-icon {
          color: var(--qq-text-dark, #f2f2f2);
        }
      }

      .play-btn {
        width: 64px;
        height: 64px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        border: none;
        background: var(--qq-gradient-primary, linear-gradient(135deg, #31c27c 0%, #22a469 100%));
        box-shadow:
          var(--qq-shadow-player, 0 10px 40px rgba(0, 0, 0, 0.28)),
          0 8px 22px rgba(var(--qq-primary-rgb, 49, 194, 124), 0.36);
        transition:
          transform var(--qq-duration, 0.18s) var(--qq-ease, ease),
          background-color var(--qq-duration, 0.18s) var(--qq-ease, ease);

        &.n-button--primary-type {
          --n-color: var(--qq-primary, #31c27c);
          --n-color-hover: var(--qq-primary-strong, #2aa66a);
          --n-color-focus: var(--qq-primary-strong, #2aa66a);
          --n-color-pressed: var(--qq-primary-strong, #2aa66a);
          --n-text-color: var(--qq-on-primary, #ffffff);
          --n-text-color-hover: var(--qq-on-primary, #ffffff);
          --n-text-color-pressed: var(--qq-on-primary, #ffffff);
          --n-text-color-focus: var(--qq-on-primary, #ffffff);
          --n-border: none;
          --n-border-hover: none;
          --n-border-pressed: none;
          --n-border-focus: none;
        }

        :deep(.n-icon) {
          color: var(--qq-on-primary, #ffffff);
        }

        &:active {
          transform: scale(0.94);
        }
      }
    }
  }

  .lyric-page {
    padding: calc(56px + var(--mobile-safe-top)) 20px calc(24px + var(--mobile-safe-bottom));
    display: flex;
    flex-direction: column;

    .lyric-header {
      display: flex;
      align-items: center;
      gap: 16px;
      margin-bottom: 20px;
      flex-shrink: 0;
      padding-top: 8px;
      padding-left: var(--lyric-h-offset, 0px);
      padding-right: var(--lyric-h-offset, 0px);
      // 喜欢按钮位于下拉手势区上方，需要抬高层级保持可点击
      .action-btn {
        position: relative;
        z-index: 11;
      }

      .lyric-cover {
        position: relative;
        z-index: 11;
        width: 48px;
        height: 48px;
        flex-shrink: 0;
        border-radius: 50%;
        border: 1.5px solid rgba(255, 255, 255, 0.18);
        box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12));
        overflow: hidden;
        touch-action: manipulation;

        .lyric-cover-image {
          width: 100%;
          height: 100%;
        }

        :deep(img) {
          width: 100%;
          height: 100%;
          border-radius: 50%;
          object-fit: cover;
        }
      }

      .lyric-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: center;

        .name {
          font-size: 18px;
          font-weight: bold;
          margin-bottom: 2px;
        }

        .artist {
          font-size: 13px;
          opacity: 0.6;
        }
      }
    }

    .lyric-main {
      flex: 1;
      min-height: 0;
      position: relative;
    }
  }

  .comment-page {
    padding: calc(56px + var(--mobile-safe-top)) 0 calc(24px + var(--mobile-safe-bottom));
    display: flex;
    flex-direction: column;
    overflow: hidden;

    // 小屏视觉调优
    :deep(.mobile-comment) {
      .song-data {
        height: 80px;
        margin: 0 16px 12px;
        padding: 0 14px;

        .cover-img {
          width: 56px;
          height: 56px;
          border-radius: 10px;
        }

        .title {
          font-size: 17px;
        }

        .artist {
          font-size: 12px;
        }

        .actions {
          gap: 8px;

          .close {
            width: 36px;
            height: 36px;
          }
        }
      }

      .comment-scroll .n-scrollbar-content {
        padding: 0 16px;
      }

      .placeholder {
        height: 56px;
        padding-bottom: 10px;

        &:last-child {
          height: 0;
          padding-top: 24px;
        }

        .title {
          font-size: 18px;

          .n-icon {
            margin-right: 4px;
          }
        }
      }
    }
  }

  .pagination {
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(16px + var(--mobile-safe-bottom));
    display: flex;
    justify-content: center;
    gap: 8px;
    pointer-events: none;

    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background-color: rgba(255, 255, 255, 0.2);
      transition: all 0.3s;
      pointer-events: auto;

      &.active {
        width: 16px;
        border-radius: 4px;
        background-color: var(--qq-primary, #31c27c);
        opacity: 0.95;
      }
    }
  }

  @media (max-width: 512px) {
    .top-bar {
      padding: var(--mobile-safe-top) 16px 0;
    }

    .info-page {
      padding: 0 var(--qq-page-x, 16px) calc(24px + var(--mobile-safe-bottom));

      .cover-section {
        min-height: clamp(190px, 32vh, 270px);
        margin-top: calc(48px + var(--mobile-safe-top));
        margin-bottom: 8px;

        :deep(.qq-vinyl-cover) {
          width: clamp(190px, 58vw, 256px);
        }
      }

      .song-info-bar {
        margin-bottom: 6px;
      }

      .lyric-preview {
        height: 52px;
        margin-bottom: 6px;
      }

      .progress-section {
        margin-bottom: 10px;
      }

      .control-section {
        margin-bottom: 8px;

        .ctrl-btn {
          width: 44px;
          height: 44px;
        }

        .play-btn {
          width: 58px;
          height: 58px;
        }
      }
    }

    .lyric-page {
      padding: calc(52px + var(--mobile-safe-top)) 16px calc(20px + var(--mobile-safe-bottom));

      .lyric-header {
        gap: 12px;
      }
    }

    .comment-page {
      padding: calc(52px + var(--mobile-safe-top)) 0 calc(20px + var(--mobile-safe-bottom));

      :deep(.mobile-comment) {
        .song-data {
          margin: 0 12px 10px;
          padding: 0 12px;
        }

        .comment-scroll {
          .n-scrollbar-content {
            padding: 0 12px;
          }
        }
      }
    }
  }

  &.pad-portrait {
    --mobile-title-max-width: 100%;

    .top-bar {
      height: calc(72px + var(--mobile-safe-top));
      padding: var(--mobile-safe-top) 32px 0;

      .btn,
      .btn-placeholder {
        width: 52px;
        height: 52px;
      }
    }

    .info-page {
      padding: 0 clamp(32px, 6vw, 56px) calc(32px + var(--mobile-safe-bottom));

      .cover-section {
        min-height: clamp(340px, 44vh, 520px);
        margin-top: calc(72px + var(--mobile-safe-top));
        margin-bottom: 24px;

        :deep(.qq-vinyl-cover) {
          width: clamp(260px, 54vw, 360px);
        }
      }

      .info-group {
        max-width: 640px;
      }

      .song-info-bar {
        margin-bottom: 28px;

        .info-section {
          :deep(.mobile-data) {
            .name .name-text {
              font-size: 34px;
            }

            .alia {
              font-size: 22px;
            }

            .artists .ar-list .ar,
            .album,
            .dj {
              font-size: 20px;
            }

            .play-meta .meta-item {
              font-size: 14px;
              padding: 3px 8px;
            }

            .info-actions {
              gap: 20px;

              .qa-trigger--mobile {
                width: 52px;
                height: 52px;
              }
            }
          }
        }
      }

      .action-btn {
        width: 52px;
        height: 52px;
      }

      .progress-section {
        margin-bottom: 24px;

        .time {
          font-size: 13px;
        }
      }

      .control-section {
        max-width: 520px;
        margin-bottom: 24px;

        .placeholder,
        .mode-btn {
          width: 52px;
          height: 52px;
        }

        .ctrl-btn {
          width: 64px;
          height: 64px;
        }

        .play-btn {
          width: 76px;
          height: 76px;
        }
      }

      .secondary-actions {
        max-width: 520px;
      }
    }

    .lyric-page {
      padding: calc(72px + var(--mobile-safe-top)) 20px calc(32px + var(--mobile-safe-bottom));

      .lyric-header {
        gap: 20px;
        margin-bottom: 28px;

        .lyric-cover {
          width: 64px;
          height: 64px;
          border-radius: 10px;

          .lyric-cover-image {
            width: 100%;
            height: 100%;
          }

          :deep(img) {
            border-radius: 10px;
          }
        }

        .lyric-info {
          .name {
            font-size: 22px;
          }

          .artist {
            font-size: 15px;
          }
        }

        .action-btn {
          width: 52px;
          height: 52px;
        }
      }

      .lyric-main {
        flex: 1;
        --lrc-size: var(--pad-portrait-lrc-size);
        --lrc-tran-size: var(--pad-portrait-lrc-tran-size);
        --lrc-roma-size: var(--pad-portrait-lrc-roma-size);
        --lrc-left-padding: var(--lyric-h-offset, 0px);
        --amll-lyric-left-padding: var(--lyric-h-offset, 0px);
        --amll-lyric-horizontal-padding: var(--lyric-h-offset, 0px);

        :deep(.player-lyric) {
          mask: linear-gradient(
            180deg,
            hsla(0, 0%, 100%, 0) 0,
            hsla(0, 0%, 100%, 0.6) 4%,
            #fff 9%,
            #fff 78%,
            hsla(0, 0%, 100%, 0.6) 90%,
            hsla(0, 0%, 100%, 0)
          );
        }

        :deep(.lyric-scroll-container) {
          padding-left: var(--lyric-h-offset, 0px);
          padding-right: 20px;
        }

        :deep(.am-lyric) {
          padding: 0;
        }

        :deep(.am-lyric .amll-lyric-player > div) {
          padding-left: var(--lyric-h-offset, 0px);
          padding-right: var(--lyric-h-offset, 0px);
        }

        :deep(.lyric-menu) {
          display: none;
        }
      }
    }

    .pagination {
      bottom: calc(24px + var(--mobile-safe-bottom));
      gap: 10px;

      .dot {
        width: 8px;
        height: 8px;

        &.active {
          width: 22px;
        }
      }
    }
  }
}
</style>
