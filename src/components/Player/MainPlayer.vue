<template>
  <div
    ref="playerRef"
    :class="[
      'main-player',
      {
        show: musicStore.isHasPlayer && statusStore.showPlayBar,
        player: statusStore.showFullPlayer,
        'phone-floating': isPhone,
        'qq-mini-player': isPhone,
        // 硬件层标记：用于 CSS 区分「手机竖屏」与「平板竖屏」（后者横向空间充足，保留上下首）
        'pad-device': isPadDevice,
      },
    ]"
  >
    <!-- 进度条 -->
    <PlayerSlider />
    <!-- 控制栏本体 -->
    <div
      ref="playerBodyRef"
      class="main-player-body"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
    >
      <!-- 信息 -->
      <div
        :class="['play-data', { 'hidden-cover': settingStore.hiddenCovers.player }]"
        @click="onMiniDataClick"
      >
        <!-- 封面 -->
        <Transition name="fade">
          <div
            v-if="!settingStore.hiddenCovers.player"
            :key="musicStore.playSong.cover"
            class="cover"
            @click.stop="statusStore.showFullPlayer = true"
          >
            <n-image
              :src="musicStore.songCover"
              :alt="musicStore.songCover"
              class="cover-img"
              preview-disabled
              @load="coverLoaded"
            >
              <template #placeholder>
                <div class="cover-loading">
                  <img src="/images/song.jpg?asset" class="loading-img" alt="loading-img" />
                </div>
              </template>
            </n-image>
            <!-- 打开播放器 -->
            <SvgIcon name="Expand" :size="30" />
          </div>
        </Transition>
        <!-- 信息 -->
        <Transition name="left-sm" mode="out-in">
          <div :key="musicStore.playSong.id" class="info">
            <div class="data">
              <!-- 名称 -->
              <TextContainer
                :key="musicStore.playSong.name"
                :text="
                  settingStore.hideBracketedContent
                    ? removeBrackets(musicStore.playSong.name)
                    : musicStore.playSong.name
                "
                :speed="0.35"
                :delay="isPhone ? 1200 : 0"
                :activate-on-click="!isPhone"
                class="name"
                style="cursor: pointer"
                @click.stop="
                  (isPhone || settingStore.hiddenCovers.player) &&
                  (statusStore.showFullPlayer = true)
                "
              />
              <!-- 倍速 -->
              <n-tag
                v-if="statusStore.playRate !== 1"
                type="primary"
                size="small"
                round
                @click="openChangeRate"
              >
                {{ statusStore.playRate }}x
              </n-tag>
              <!-- 喜欢 -->
              <SvgIcon
                v-if="musicStore.playSong.type !== 'radio'"
                :name="dataStore.isLikeSong(musicStore.playSong.id) ? 'Favorite' : 'FavoriteBorder'"
                :size="20"
                class="like"
                @click="
                  toLikeSong(musicStore.playSong, !dataStore.isLikeSong(musicStore.playSong.id))
                "
              />
              <!-- 更多操作 -->
              <n-dropdown :options="songMoreOptions" trigger="click" placement="top-start">
                <SvgIcon name="FormatList" :size="20" :depth="2" class="more" />
              </n-dropdown>
            </div>
            <div class="lyric-container">
              <Transition
                :name="settingStore.lyricTransition === 'fade' ? 'fade' : 'lyric-slide'"
                :mode="settingStore.lyricTransition === 'fade' ? 'out-in' : undefined"
              >
                <!-- 歌词 -->
                <TextContainer
                  v-if="isShowLyrics && instantLyrics"
                  :key="instantLyrics"
                  :text="instantLyrics"
                  :speed="0.5"
                  :delay="500"
                  class="lyric"
                />
                <!-- 歌手 -->
                <div v-else class="artists">
                  <TextContainer :speed="0.5" class="artists-container">
                    <n-text
                      v-if="musicStore.playSong.type === 'radio'"
                      class="ar-item"
                      @click="showCreatorTip"
                    >
                      {{ musicStore.playSong.dj?.creator || "未知艺术家" }}
                    </n-text>
                    <template v-else-if="Array.isArray(musicStore.playSong.artists)">
                      <n-text
                        v-for="(item, index) in musicStore.playSong.artists"
                        :key="index"
                        class="ar-item"
                        @click="openJumpArtist(musicStore.playSong.artists, item.id)"
                      >
                        {{
                          settingStore.hideBracketedContent ? removeBrackets(item.name) : item.name
                        }}
                      </n-text>
                    </template>
                    <n-text
                      v-else
                      class="ar-item"
                      @click="openJumpArtist(musicStore.playSong.artists)"
                    >
                      {{
                        settingStore.hideBracketedContent
                          ? removeBrackets(musicStore.playSong.artists)
                          : musicStore.playSong.artists || "未知艺术家"
                      }}
                    </n-text>
                  </TextContainer>
                </div>
              </Transition>
            </div>
          </div>
        </Transition>
      </div>
      <!-- 控制 -->
      <n-flex :size="8" align="center" justify="center" class="play-control">
        <!-- 随机按钮 -->
        <template v-if="musicStore.playSong.type !== 'radio' && !statusStore.personalFmMode">
          <div
            class="play-icon"
            role="button"
            :aria-label="statusStore.shuffleModeLabel"
            :title="statusStore.shuffleModeLabel"
            @click.stop="player.toggleShuffle()"
          >
            <SvgIcon
              :name="statusStore.shuffleIcon"
              :size="20"
              :depth="statusStore.shuffleMode === 'off' ? 3 : 1"
            />
          </div>
        </template>
        <!-- 不喜欢 -->
        <div
          v-if="statusStore.personalFmMode"
          class="play-icon"
          v-debounce="
            () =>
              songManager.personalFMTrash(musicStore.personalFMSong?.id, () =>
                player.nextOrPrev('next'),
              )
          "
        >
          <SvgIcon class="icon" :size="18" name="ThumbDown" />
        </div>
        <!-- 上一曲 -->
        <div v-else class="play-icon" v-debounce="() => player.nextOrPrev('prev')">
          <SvgIcon :size="26" name="SkipPrev" />
        </div>
        <!-- 播放暂停 -->
        <n-button
          :loading="statusStore.playLoading"
          :focusable="false"
          :keyboard="false"
          class="play-pause"
          type="primary"
          strong
          secondary
          circle
          @click.stop="player.playOrPause()"
        >
          <template #icon>
            <Transition name="fade" mode="out-in">
              <SvgIcon
                :key="statusStore.playStatus ? 'Pause' : 'Play'"
                :name="statusStore.playStatus ? 'Pause' : 'Play'"
                :size="28"
              />
            </Transition>
          </template>
        </n-button>
        <!-- 下一曲 -->
        <div
          class="play-icon mini-next"
          role="button"
          aria-label="下一首"
          v-debounce="() => player.nextOrPrev('next')"
        >
          <SvgIcon :size="26" name="SkipNext" />
        </div>
        <!-- 模式按钮：点击弹出菜单（顺序播放 / 列表循环 / 单曲循环 / 随机播放），图标与当前模式一致 -->
        <template v-if="musicStore.playSong.type !== 'radio' && !statusStore.personalFmMode">
          <n-dropdown
            :options="repeatOptions"
            trigger="click"
            placement="top"
            :show-arrow="false"
            :menu-props="repeatMenuProps"
            :style="repeatMenuStyle"
            @select="handleRepeatSelect"
          >
            <div
              class="play-icon repeat-mode-btn"
              role="button"
              :aria-label="`循环模式：${statusStore.repeatModeLabel}（点击选择）`"
              :title="`循环模式：${statusStore.repeatModeLabel}（点击选择）`"
              @click.stop
            >
              <SvgIcon
                :name="statusStore.repeatIcon"
                :size="20"
                :depth="statusStore.repeatMode === 'off' ? 3 : 1"
              />
              <!-- 手机端直接显示当前循环模式名称，避免只有无文字图标 -->
              <span class="mode-label">{{ statusStore.repeatModeLabel }}</span>
            </div>
          </n-dropdown>
        </template>
      </n-flex>
      <!-- 功能 -->
      <Transition name="fade" mode="out-in">
        <n-flex
          :key="statusStore.personalFmMode ? 'fm' : 'normal'"
          :size="[8, 0]"
          class="play-menu"
          justify="end"
        >
          <!-- 时间相关 -->
          <Transition name="fade" mode="out-in">
            <n-flex
              :key="statusStore.autoClose.enable ? 'autoClose' : 'time'"
              :size="4"
              justify="center"
              class="time-container"
              vertical
            >
              <div class="time" @click="toggleTimeFormat">
                <n-text depth="2">{{ timeDisplay[0] }}</n-text>
                <n-text depth="2">{{ timeDisplay[1] }}</n-text>
              </div>
              <!-- 定时关闭 -->
              <n-tag
                v-if="statusStore.autoClose.enable"
                size="small"
                type="primary"
                round
                @click="openAutoClose"
              >
                {{ convertSecondsToTimeLong(statusStore.autoClose.remainTime) }}
                <template #icon>
                  <SvgIcon name="TimeAuto" />
                </template>
              </n-tag>
            </n-flex>
          </Transition>
          <!-- 功能区 -->
          <PlayerRightMenu />
        </n-flex>
      </Transition>
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePlayerController } from "@/core/player/PlayerController";
import { useSongManager } from "@/core/player/SongManager";
import { useDataStore, useMusicStore, useSettingStore, useStatusStore } from "@/stores";
import { toLikeSong } from "@/utils/auth";
import { useTimeFormat } from "@/composables/useTimeFormat";
import { useDevice } from "@/composables/useDevice";
import { copyData, coverLoaded, renderIcon, getShareUrl } from "@/utils/helper";
import {
  openAutoClose,
  openChangeRate,
  openCopySongInfo,
  openDownloadSong,
  openJumpArtist,
  openPlaylistAdd,
} from "@/utils/modal";
import { convertSecondsToTimeLong } from "@/utils/time";
import { removeBrackets } from "@/utils/format";
import type { DropdownMenuProps, DropdownOption } from "naive-ui";
import type { RepeatModeType } from "@/types/shared/play-mode";

const router = useRouter();
const dataStore = useDataStore();
const musicStore = useMusicStore();
const statusStore = useStatusStore();
const settingStore = useSettingStore();

const player = usePlayerController();
const songManager = useSongManager();

const { isPhone, isPadDevice } = useDevice();

const { timeDisplay, toggleTimeFormat } = useTimeFormat();

// 播放模式菜单：顺序播放 / 列表循环 / 单曲循环 + 随机播放开关，
// 与全屏播放器 FullPlayerMobile 的第 4 项保持一致，当前模式打勾并高亮
const repeatOptions = computed<DropdownOption[]>(() => {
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

// 菜单点击不冒泡到播放器，避免触发拖拽切歌 / 展开全屏等点击行为
// naive-ui 的 DropdownMenuProps 返回类型要求 HTMLAttributes 同时满足 string|number 索引签名，
// 直接返回带 onClick 的对象无法通过类型检查，此处按实际合并到菜单根节点的 attrs 断言
const repeatMenuProps = (() => ({
  onClick: (e: MouseEvent) => e.stopPropagation(),
})) as unknown as DropdownMenuProps;

// 深色不透明底，避免继承页面主题导致文字看不清
const repeatMenuStyle = {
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

const handleRepeatSelect = (key: string | number) => {
  if (key === "shuffle") {
    player.toggleShuffle(statusStore.shuffleMode === "off" ? "on" : "off");
    return;
  }
  player.toggleRepeat(key as RepeatModeType);
};

const playerRef = ref<HTMLElement | null>(null);
const playerBodyRef = ref<HTMLElement | null>(null);

// 触摸滑动切换歌曲 / 上滑跟手开启全屏播放器（自实现 Pointer 事件，配合 setPointerCapture）
let dragOpenActive = false;
let dragOpenLocked: "h" | "v" | null = null;
let dragOpenParent: HTMLElement | null = null;
let dragOpenMain: HTMLElement | null = null;
let dragOpenRaf = 0;
let dragOpenPending = 0;
let dragStartX = 0;
let dragStartY = 0;
let dragStartTop = 0; // 底栏顶部到视口顶部的距离，作为卡片起始位移
let dragLastDy = 0;
let dragOpenTravel = 0;
let dragOpenResetTimer = 0;
let dragOpenCloseTimer = 0;
let dragOpenSession = 0;
let isPlayerMounted = true;
const OPEN_THRESHOLD = 100;

const setDragOpenFlag = (v: boolean) => {
  (window as unknown as { __splayerDragOpen?: boolean }).__splayerDragOpen = v;
};

// 关闭分支的最终落实回调（settimeout 延迟 240ms 后才会把 showFullPlayer 置 false）
// 取消 timer 时若未执行需要立即同步执行，否则 FullPlayer 会卡在起始位置
let pendingCloseFinalize: ((resetImmediately?: boolean) => void) | null = null;

// 取消上一轮手势遗留的异步清理 timer，避免清掉新手势的 inline 样式
// flushClose=true 时如果有挂起的关闭动作，立即落实关闭，避免 FullPlayer 卡在起始位置
const cancelDragOpenTimers = (flushClose = false) => {
  if (dragOpenResetTimer) {
    window.clearTimeout(dragOpenResetTimer);
    dragOpenResetTimer = 0;
  }
  if (dragOpenCloseTimer) {
    window.clearTimeout(dragOpenCloseTimer);
    dragOpenCloseTimer = 0;
    if (flushClose && pendingCloseFinalize) {
      const finalize = pendingCloseFinalize;
      pendingCloseFinalize = null;
      finalize(true);
      return;
    }
  }
  if (flushClose) pendingCloseFinalize = null;
};

const resetDragOpenMotion = () => {
  if (dragOpenRaf) {
    cancelAnimationFrame(dragOpenRaf);
    dragOpenRaf = 0;
  }
  if (dragOpenParent) {
    dragOpenParent.style.transition = "";
    dragOpenParent.style.transform = "";
    dragOpenParent.style.borderRadius = "";
    dragOpenParent.style.transformOrigin = "";
    dragOpenParent.style.willChange = "";
    dragOpenParent.style.pointerEvents = "";
    dragOpenParent.style.backfaceVisibility = "";
  }
  if (dragOpenMain) {
    dragOpenMain.style.transition = "";
    dragOpenMain.style.transform = "";
    dragOpenMain.style.opacity = "";
    dragOpenMain.style.willChange = "";
  }
  dragOpenParent = null;
  dragOpenMain = null;
  dragOpenPending = 0;
};

const writeDragOpen = (dy: number) => {
  const progress = Math.max(0, Math.min(1, dy / dragOpenTravel));
  const translate = (1 - progress) * dragStartTop;
  const scale = 0.92 + 0.08 * progress;
  if (dragOpenParent) {
    dragOpenParent.style.transform = `translate3d(0, ${translate}px, 0) scale(${scale})`;
  }
  if (dragOpenMain) {
    dragOpenMain.style.opacity = String(1 - progress);
    dragOpenMain.style.transform = `scale(${1 - 0.1 * progress})`;
  }
};

const scheduleDragOpenFlush = (dy: number) => {
  dragOpenPending = dy;
  if (dragOpenRaf) return;
  dragOpenRaf = requestAnimationFrame(() => {
    dragOpenRaf = 0;
    writeDragOpen(dragOpenPending);
  });
};

// .full-player 经 <Transition mode="out-in"> + Teleport 异步挂载，
// 在 Vue 微任务流较忙或上一次离开动画未完成时可能短暂不存在，
// 此时直接放弃会导致 FullPlayer 被 onMobileEnter 的 100vh 起始 transform 卡住，
// 因此使用一次重试，最多 8 帧，仍找不到则放弃并复位 showFullPlayer。
let initDragOpenRetry = 0;
let finishDragOpenRetry = 0;
const INIT_DRAG_OPEN_MAX_RETRY = 8;
const FINISH_DRAG_OPEN_MAX_RETRY = 8;

const applyDragOpenInline = (parent: HTMLElement, main: HTMLElement | null) => {
  dragOpenParent = parent;
  parent.style.transformOrigin = "50% 0";
  parent.style.willChange = "transform";
  parent.style.transition = "none";
  // 起始放置在底栏顶部位置，让卡片从控制条向上展开
  parent.style.transform = `translate3d(0, ${dragStartTop}px, 0) scale(0.92)`;
  parent.style.borderRadius = "28px";
  parent.style.backfaceVisibility = "hidden";
  // 关键：让 FullPlayer 在拖拽期间不拦截触摸，事件继续命中底栏（playerRef）
  parent.style.pointerEvents = "none";
  if (main) {
    dragOpenMain = main;
    main.style.transition = "none";
    main.style.willChange = "transform, opacity";
    main.style.opacity = "1";
    main.style.transform = "scale(1)";
  }
};

const initDragOpen = () => {
  // 取消上一轮手势遗留的清理 timer，避免清掉本次 inline 样式
  cancelDragOpenTimers();
  const session = dragOpenSession;
  initDragOpenRetry = 0;
  const tryAttach = () => {
    if (!dragOpenActive || session !== dragOpenSession) return;
    const parent = document.querySelector(".full-player") as HTMLElement | null;
    const main = document.getElementById("main");
    if (parent) {
      applyDragOpenInline(parent, main);
      // 命中后立刻把当前 dy 写入，避免 0 dy 一帧裸态
      writeDragOpen(Math.max(dragLastDy, 0));
      return;
    }
    if (initDragOpenRetry++ < INIT_DRAG_OPEN_MAX_RETRY) {
      requestAnimationFrame(tryAttach);
      return;
    }
    // 超过重试上限，撤销开启意图，防止用户被卡在不可见的 FullPlayer 上
    console.warn("[MainPlayer] 拖拽开启时未能找到 .full-player，回退关闭");
    dragOpenActive = false;
    dragOpenLocked = null;
    setDragOpenFlag(false);
    statusStore.showFullPlayer = false;
    resetDragOpenMotion();
  };
  tryAttach();
};

const resetDragOpen = () => {
  if (dragOpenRaf) {
    cancelAnimationFrame(dragOpenRaf);
    dragOpenRaf = 0;
  }
  if (dragOpenParent) {
    dragOpenParent.style.transition = "";
    dragOpenParent.style.transform = "";
    dragOpenParent.style.borderRadius = "";
    dragOpenParent.style.transformOrigin = "";
    dragOpenParent.style.willChange = "";
    dragOpenParent.style.pointerEvents = "";
    dragOpenParent.style.backfaceVisibility = "";
  }
  if (dragOpenMain) {
    dragOpenMain.style.transition = "";
    dragOpenMain.style.transform = "";
    dragOpenMain.style.opacity = "";
    dragOpenMain.style.willChange = "";
  }
  dragOpenParent = null;
  dragOpenMain = null;
  dragOpenActive = false;
  dragOpenLocked = null;
  finishDragOpenRetry = 0;
  setDragOpenFlag(false);
};

const finishDragOpen = (dy: number) => {
  if (!isPlayerMounted) return;
  const shouldOpen = dy > OPEN_THRESHOLD;
  // 终止还在排队的 initDragOpen 重试，避免下一帧重试命中 .full-player 后用 applyDragOpenInline
  // 覆盖本函数刚写好的开/关动画样式（竞态：用户极快释放时挂载阶段重试链尚未结束）
  initDragOpenRetry = INIT_DRAG_OPEN_MAX_RETRY + 1;
  if (dragOpenRaf) {
    cancelAnimationFrame(dragOpenRaf);
    dragOpenRaf = 0;
  }
  // 兜底：若挂载阶段重试未成功捕获到 .full-player，先等挂载完成再执行开/关结算
  if (!dragOpenParent) {
    const parent = document.querySelector(".full-player") as HTMLElement | null;
    if (parent) {
      dragOpenParent = parent;
    } else if (finishDragOpenRetry++ < FINISH_DRAG_OPEN_MAX_RETRY) {
      requestAnimationFrame(() => finishDragOpen(dy));
      return;
    } else {
      statusStore.showFullPlayer = false;
      resetDragOpen();
      return;
    }
    if (!dragOpenMain) {
      dragOpenMain = document.getElementById("main");
    }
  }
  finishDragOpenRetry = 0;
  if (shouldOpen) {
    if (dragOpenParent) {
      dragOpenParent.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
      dragOpenParent.style.transform = "";
      // 立即恢复全屏播放器的指针事件，避免开启动画期间 (~320ms) 触摸穿透到底层主页
      dragOpenParent.style.pointerEvents = "";
    }
    if (dragOpenMain) {
      dragOpenMain.style.transition =
        "opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
      dragOpenMain.style.opacity = "";
      dragOpenMain.style.transform = "";
    }
    dragOpenResetTimer = window.setTimeout(() => {
      dragOpenResetTimer = 0;
      resetDragOpen();
    }, 320);
  } else {
    if (dragOpenParent) {
      dragOpenParent.style.transition = "transform 0.24s cubic-bezier(0.4, 0, 1, 1)";
      dragOpenParent.style.transform = `translate3d(0, ${dragStartTop}px, 0) scale(0.92)`;
    }
    if (dragOpenMain) {
      dragOpenMain.style.transition =
        "opacity 0.24s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)";
      dragOpenMain.style.opacity = "1";
      dragOpenMain.style.transform = "scale(1)";
    }
    // 注册关闭最终落实回调，便于在新手势打断时同步执行，避免 FullPlayer 被卡在起始位置
    pendingCloseFinalize = (resetImmediately = false) => {
      statusStore.showFullPlayer = false;
      if (resetImmediately) {
        resetDragOpen();
        return;
      }
      dragOpenResetTimer = window.setTimeout(() => {
        dragOpenResetTimer = 0;
        resetDragOpen();
      }, 360);
    };
    dragOpenCloseTimer = window.setTimeout(() => {
      dragOpenCloseTimer = 0;
      const finalize = pendingCloseFinalize;
      pendingCloseFinalize = null;
      if (finalize) finalize();
    }, 240);
  }
};

let pointerId = -1;
let pointerActiveTarget: HTMLElement | null = null;
let horizontalSettled = false;
let horizontalDirection: "left" | "right" | null = null;

const onPointerDown = (e: PointerEvent) => {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  // 新手势开始前取消上一轮异步清理，防止 timer 把本次样式清掉。
  // flushClose=true：若上一次手势的关闭动作正在等待落实，立即执行掉，
  // 否则会出现 showFullPlayer=true 但 FullPlayer 卡在起始位置且无法响应触摸的状态
  cancelDragOpenTimers(true);
  // 兜底恢复：若 FullPlayer 标记为打开但 .full-player 残留内联 transform / pointer-events:none，
  // 说明上一次拖拽流程留下了脏状态（例如歌曲加载中竞态导致 finishDragOpen 未能落实），
  // 此处强制清掉内联让 FullPlayer 恢复正常可交互的全屏状态
  if (statusStore.showFullPlayer && !dragOpenActive) {
    const stalled = document.querySelector(".full-player") as HTMLElement | null;
    if (stalled && (stalled.style.transform || stalled.style.pointerEvents === "none")) {
      stalled.style.transition = "";
      stalled.style.transform = "";
      stalled.style.borderRadius = "";
      stalled.style.transformOrigin = "";
      stalled.style.willChange = "";
      stalled.style.pointerEvents = "";
      stalled.style.backfaceVisibility = "";
      const mainEl = document.getElementById("main");
      if (mainEl) {
        mainEl.style.transition = "";
        mainEl.style.transform = "";
        mainEl.style.opacity = "";
        mainEl.style.willChange = "";
      }
      dragOpenParent = null;
      dragOpenMain = null;
      setDragOpenFlag(false);
    }
  }
  pointerId = e.pointerId;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragLastDy = 0;
  dragOpenActive = false;
  dragOpenLocked = null;
  horizontalSettled = false;
  horizontalDirection = null;
  // 仅记录目标，不立即捕获指针，避免影响子元素普通点击
  pointerActiveTarget = e.currentTarget as HTMLElement;
};

const onPointerMove = (e: PointerEvent) => {
  if (e.pointerId !== pointerId) return;
  const dx = e.clientX - dragStartX;
  const dy = dragStartY - e.clientY; // 上为正
  dragLastDy = dy;
  if (!isPhone.value || (statusStore.showFullPlayer && !dragOpenActive)) return;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (!dragOpenLocked) {
    if (Math.max(ax, ay) < 8) return;
    if (ay > ax) {
      // 向上拖拽才进入开启流程
      if (dy <= 0) {
        dragOpenLocked = "h";
        return;
      }
      dragOpenLocked = "v";
      // 锁定方向后再捕获指针，确保 FullPlayer 覆盖后事件仍流向底栏
      pointerActiveTarget?.setPointerCapture?.(e.pointerId);
      // 缓存底栏顶部坐标，作为卡片起始位移
      const rect = playerBodyRef.value?.getBoundingClientRect();
      dragStartTop = rect ? rect.top : window.innerHeight - 80;
      dragOpenTravel = Math.max(window.innerHeight * 0.55, 360);
      setDragOpenFlag(true);
      dragOpenActive = true;
      statusStore.showFullPlayer = true;
      // 等到下一帧再 initDragOpen，给 <Transition mode="out-in"> 留出挂载时机
      // 实际写入由 initDragOpen 内部基于最新 dragLastDy 完成，避免使用过期 dy
      requestAnimationFrame(() => {
        if (!dragOpenActive) return;
        initDragOpen();
      });
      return;
    }
    dragOpenLocked = "h";
    horizontalDirection = dx > 0 ? "right" : "left";
    return;
  }
  if (dragOpenLocked === "h") {
    horizontalDirection = dx > 0 ? "right" : "left";
    horizontalSettled = ax > 50;
    return;
  }
  if (dragOpenActive) scheduleDragOpenFlush(Math.max(dy, 0));
};

// 卸载时清理 timer / rAF / 残留内联样式，避免组件销毁后 setTimeout 触达陈旧 DOM 引用
onBeforeUnmount(() => {
  isPlayerMounted = false;
  cancelDragOpenTimers(true);
  if (dragOpenRaf) {
    cancelAnimationFrame(dragOpenRaf);
    dragOpenRaf = 0;
  }
  initDragOpenRetry = INIT_DRAG_OPEN_MAX_RETRY + 1;
  resetDragOpen();
});

const onPointerEnd = (e: PointerEvent) => {
  if (e.pointerId !== pointerId) return;
  pointerId = -1;
  if (pointerActiveTarget) {
    pointerActiveTarget.releasePointerCapture?.(e.pointerId);
    pointerActiveTarget = null;
  }
  if (dragOpenActive) {
    finishDragOpen(Math.max(dragLastDy, 0));
    return;
  }
  if (dragOpenLocked === "h" && horizontalSettled && horizontalDirection) {
    if (horizontalDirection === "left") player.nextOrPrev("next");
    else player.nextOrPrev("prev");
  }
};

// 手机浮岛模式点击歌曲信息区展开全屏播放页（滑动手势不触发）
const onMiniDataClick = () => {
  if (!isPhone.value) return;
  if (dragOpenActive || dragOpenLocked) return;
  statusStore.showFullPlayer = true;
};

// 歌曲更多操作
const songMoreOptions = computed<DropdownOption[]>(() => {
  // 当前状态
  const song = musicStore.playSong;
  const isHasMv = !!song?.mv && song.mv !== 0;
  const isSong = song.type === "song";
  const isLocal = !!song?.path;
  return [
    {
      key: "more",
      label: "更多操作",
      icon: renderIcon("Menu", { size: 18 }),
      children: [
        {
          key: "code-name",
          label: `复制${song.type === "song" ? "歌曲" : "节目"}名称`,
          props: {
            onClick: () => copyData(song.name),
          },
          icon: renderIcon("Copy", { size: 18 }),
        },
        {
          key: "code-id",
          label: `复制${song.type === "song" ? "歌曲" : "节目"} ID`,
          show: !isLocal,
          props: {
            onClick: () => copyData(song.id),
          },
          icon: renderIcon("Copy", { size: 18 }),
        },
        {
          key: "copy-song-info",
          label: "复制更多信息",
          show: !isLocal && isSong,
          props: {
            onClick: () => openCopySongInfo(song.id),
          },
          icon: renderIcon("FormatList", { size: 18 }),
        },
        {
          key: "share",
          label: `分享${song.type === "song" ? "歌曲" : "节目"}链接`,
          show: !isLocal,
          props: {
            onClick: () => copyData(getShareUrl(song.type, song.id), "已复制分享链接到剪切板"),
          },
          icon: renderIcon("Share", { size: 18 }),
        },
      ],
    },
    {
      key: "search",
      label: "同名搜索",
      show: settingStore.useOnlineService,
      props: {
        onClick: () => router.push({ name: "search", query: { keyword: song.name } }),
      },
      icon: renderIcon("Search"),
    },
    {
      key: "line",
      type: "divider",
    },
    {
      key: "playlist-add",
      label: "添加到歌单",
      props: {
        onClick: () => openPlaylistAdd([song], isLocal),
      },
      icon: renderIcon("AddList"),
    },
    {
      key: "mv",
      label: "观看 MV",
      show: isSong && isHasMv,
      props: {
        onClick: () =>
          router.push({ name: "video", query: { id: musicStore.playSong.mv, type: "mv" } }),
      },
      icon: renderIcon("Video", { size: 18 }),
    },
    {
      key: "download",
      label: "下载歌曲",
      show: statusStore.isDeveloperMode && !isLocal && isSong,
      props: { onClick: () => openDownloadSong(musicStore.playSong) },
      icon: renderIcon("Download"),
    },
    {
      key: "wiki",
      label: "音乐百科",
      show: !isLocal && isSong,
      props: {
        onClick: () => router.push({ name: "song-wiki", query: { id: musicStore.playSong.id } }),
      },
      icon: renderIcon("Info"),
    },
    {
      key: "comment",
      label: "查看评论",
      show: !isLocal,
      props: {
        onClick: () => {
          const id = musicStore.playSong.id;
          const type = musicStore.playSong.type === "radio" ? 4 : 0;
          router.push({ name: "comment", query: { id, type } });
        },
      },
      icon: renderIcon("Message"),
    },
  ];
});

// 是否展示歌词
const isShowLyrics = computed(() => {
  const isHasLrc = musicStore.isHasLrc;
  return (
    isHasLrc &&
    !statusStore.lyricLoading &&
    settingStore.barLyricShow &&
    musicStore.playSong.type !== "radio" &&
    statusStore.playStatus &&
    statusStore.lyricIndex !== -1
  );
});

// 当前实时歌词
const instantLyrics = computed(() => {
  const isYrc = musicStore.songLyric.yrcData?.length && settingStore.showWordLyrics;
  const content = isYrc
    ? musicStore.songLyric.yrcData[statusStore.lyricIndex]
    : musicStore.songLyric.lrcData[statusStore.lyricIndex];
  const contentStr = content?.words?.map((v) => v.word).join("") || "";
  return content?.translatedLyric && settingStore.showTran
    ? `${contentStr}（ ${content?.translatedLyric} ）`
    : contentStr || "";
});

// 暂不支持查看主播主页
const showCreatorTip = () => window.$message.info("暂不支持查看主播主页");
</script>

<style lang="scss" scoped>
.main-player {
  position: fixed;
  left: 0;
  bottom: -90px;
  height: 80px;
  padding: 0 15px;
  width: 100%;
  background-color: var(--surface-container-hex);
  transition: bottom 0.3s;
  z-index: 10;
  touch-action: pan-x;
  // 桌面/平板版控制栏：把底部安全区纳入条体，避免被系统手势条遮挡
  // phone-floating 自带浮岛定位（已含 --safe-area-bottom），此处排除
  &:not(.phone-floating) {
    height: calc(80px + var(--safe-area-bottom));
    padding-bottom: var(--safe-area-bottom);
  }
  &.show {
    bottom: 0;
  }
  .player-slider {
    position: absolute;
    width: 100%;
    height: 16px;
    top: -8px;
    left: 0;
    margin: 0;
    --n-rail-height: 3px;
    --n-handle-size: 14px;
  }
  .main-player-body {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    height: 100%;
    touch-action: none;
  }
  .play-data {
    position: relative;
    display: flex;
    flex-direction: row;
    align-items: center;
    overflow: hidden;
    height: 100%;
    max-width: 640px;
    padding-left: 68px;
    .cover {
      position: absolute;
      display: flex;
      align-items: center;
      justify-content: center;
      left: 0;
      width: 56px;
      height: 56px;
      min-width: 56px;
      border-radius: 8px;
      overflow: hidden;
      margin-right: 12px;
      transition: opacity 0.2s;
      cursor: pointer;
      :deep(img) {
        width: 56px;
        height: 56px;
        opacity: 0;
        transition:
          transform 0.3s,
          opacity 0.3s,
          filter 0.3s;
      }
      .n-icon {
        position: absolute;
        color: #eee;
        opacity: 0;
        transform: scale(0.6);
        transition:
          opacity 0.3s,
          transform 0.3s;
      }
      &:hover {
        :deep(img) {
          transform: scale(1.2);
          filter: brightness(0.6) blur(2px);
        }
        .n-icon {
          opacity: 1;
          transform: scale(1);
        }
      }
      &:active {
        .n-icon {
          transform: scale(1.2);
        }
      }
    }
    .info {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      .data {
        display: flex;
        align-items: center;
        .name {
          font-weight: bold;
          font-size: 16px;
          flex: 0 1 auto;
          width: auto;
          min-width: 0;
          transition: color 0.3s;
        }
        .n-tag {
          margin-left: 8px;
          flex-shrink: 0;
        }
        .like {
          color: var(--primary-hex);
          margin-left: 8px;
          transition: transform 0.3s;
          cursor: pointer;
          flex-shrink: 0;
          &:hover {
            transform: scale(1.15);
          }
          &:active {
            transform: scale(1);
          }
        }
        .more {
          margin-left: 8px;
          cursor: pointer;
          flex-shrink: 0;
        }
      }
      .lyric-container {
        position: relative;
        height: 22px;
        margin-top: 2px;
        overflow: hidden;
        .lyric,
        .artists {
          margin-top: 0;
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
        }
      }
      .artists {
        width: 100%;
        overflow: hidden;

        .artists-container {
          .ar-item {
            display: inline-flex;
            transition: color 0.3s;
            cursor: pointer;
            white-space: nowrap;

            &::after {
              content: "/";
              margin: 0 6px;
              opacity: 0.6;
              transition: none;
            }
            &:last-child {
              &::after {
                display: none;
              }
            }
            &:hover {
              color: var(--primary-hex);
              &::after {
                color: var(--n-close-icon-color);
              }
            }
          }
        }
      }
    }
    &.hidden-cover {
      padding-left: 0;
    }
  }
  .play-control {
    margin: 0 60px;
    .play-pause {
      --n-width: 44px;
      --n-height: 44px;
      margin: 0 4px;
      transition:
        background-color 0.3s,
        transform 0.3s;
      .n-icon {
        transition: opacity 0.1s ease-in-out;
      }
      &:hover {
        transform: scale(1.1);
      }
      &:active {
        transform: scale(1);
      }
    }
    .play-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 38px;
      height: 38px;
      border-radius: 50%;
      will-change: transform;
      transition:
        background-color 0.3s,
        transform 0.3s;
      cursor: pointer;
      margin: 0 2px;
      .n-icon {
        color: var(--primary-hex);
      }
      // 桌面/平板只显示图标，悬停用 title 提示；手机端在下方媒体查询里展开文字
      .mode-label {
        display: none;
      }
      &:hover {
        transform: scale(1.1);
        background-color: rgba(var(--primary), 0.16);
      }
      &:active {
        transform: scale(1);
      }
    }
  }
  .play-menu {
    margin-left: auto;
    max-width: 640px;
    .time-container {
      margin-right: 8px;
      .n-tag {
        justify-content: center;
        font-size: 12px;
      }
    }
    .time {
      cursor: pointer;
      display: flex;
      align-items: center;
      font-size: 12px;
      .n-text {
        color: var(--primary-hex);
        opacity: 0.8;
        &:nth-of-type(1) {
          &::after {
            content: "/";
            margin: 0 4px;
          }
        }
      }
      &:hover {
        text-decoration: underline;
        text-decoration-color: var(--primary-hex);
      }
    }
  }
  @media (max-width: 1024px) {
    .play-menu {
      .time-container {
        display: none !important;
      }
    }
  }
  @media (max-width: 810px) {
    .main-player-body {
      grid-template-columns: 1fr auto auto;
    }
    .play-control {
      margin: 0 0 0 12px;
      .play-icon {
        display: none;
      }
    }
  }

  // 手机版适配（768px 以下）
  @media (max-width: 768px) {
    height: 76px;
    padding: 0 12px;

    .play-data {
      padding-left: 60px;

      .cover {
        width: 48px;
        height: 48px;
        min-width: 48px;
        border-radius: 6px;

        :deep(img) {
          width: 48px;
          height: 48px;
        }
      }

      .info {
        .data {
          .name {
            font-size: 14px;
          }

          .like,
          .more {
            margin-left: 6px;
          }
        }

        .lyric-container {
          height: 20px;

          .lyric,
          .artists {
            font-size: 12px;
          }
        }
      }
    }

    .play-control {
      .play-pause {
        --n-width: 40px;
        --n-height: 40px;
      }

      .play-icon {
        width: 34px;
        height: 34px;

        .n-icon {
          font-size: 22px;
        }
      }
    }

    .play-menu {
      .time {
        font-size: 11px;
      }
    }
  }

  // 手机胶囊浮岛模式：胶囊外形悬浮在底部 TabBar 之上并适配安全区
  &.phone-floating.qq-mini-player {
    --phone-bar-height: var(--qq-mini-player-h, 60px);
    left: var(--qq-gap, 12px);
    right: var(--qq-gap, 12px);
    width: auto;
    height: var(--phone-bar-height) !important;
    padding: 0 10px 0 8px;
    border-radius: var(--qq-radius-pill, 999px) !important;
    background-color: var(--qq-surface, var(--surface-container-hex)) !important;
    border: 1px solid var(--qq-divider, rgba(0, 0, 0, 0.06)) !important;
    box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12)) !important;
    bottom: calc(-1 * (var(--phone-bar-height) + 24px));
    transition:
      bottom 0.32s var(--n-bezier),
      box-shadow 0.3s var(--n-bezier);

    &.show {
      bottom: calc(
        var(
            --phone-nav-total-height,
            calc(var(--qq-tabbar-h, 56px) + var(--safe-area-bottom, 0px))
          ) +
          var(--phone-player-gap, 8px)
      ) !important;
    }

    .player-slider {
      width: calc(100% - 48px);
      left: 24px;
      top: -6px;
      --n-rail-height: 2px;
      --n-handle-size: 8px;
      --n-fill-color: var(--qq-primary, #31c27c);
      --n-fill-color-hover: var(--qq-primary-strong, #2aa66a);
    }

    .play-data {
      padding-left: 54px;
      cursor: pointer;

      .cover {
        width: 44px;
        height: 44px;
        min-width: 44px;
        border-radius: var(--qq-radius-m, 12px) !important;
        margin-right: 10px;
        box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));

        :deep(img) {
          width: 44px;
          height: 44px;
          object-fit: cover;
        }
      }

      .info {
        .data {
          .name {
            font-size: var(--qq-font-body, 14px);
            font-weight: var(--qq-font-weight-strong, 600);
            color: var(--qq-text, #111111);
          }

          .like,
          .more {
            display: none;
          }
        }
        .lyric-container {
          height: 18px;
          .lyric,
          .artists {
            font-size: var(--qq-font-caption, 12px);
            color: var(--qq-text-2, #666a73);
          }
        }
      }
    }

    .play-control {
      margin: 0 2px 0 6px;
      gap: 4px !important;

      .play-pause {
        --n-width: 36px;
        --n-height: 36px;
        margin: 0;
        background: var(--qq-gradient-primary, linear-gradient(135deg, #31c27c 0%, #22a469 100%));
        --n-color: var(--qq-primary, #31c27c);
        --n-color-hover: var(--qq-primary-strong, #2aa66a);
        --n-color-pressed: var(--qq-primary-strong, #2aa66a);
        --n-text-color: var(--qq-on-primary, #ffffff);
        --n-text-color-hover: var(--qq-on-primary, #ffffff);
        --n-text-color-pressed: var(--qq-on-primary, #ffffff);

        :deep(.n-icon) {
          font-size: 20px !important;
          color: var(--qq-on-primary, #ffffff);
        }
      }

      .play-icon {
        width: 34px;
        height: 34px;
        margin: 0;

        .n-icon {
          font-size: 22px;
          color: var(--qq-text, #111111);
        }
      }

      .play-icon.mini-next {
        display: flex;
      }

      // 手机迷你播放条：循环按钮改为「图标 + 模式名称」胶囊，窄屏也能看见当前模式
      .play-icon.repeat-mode-btn {
        display: flex;
        width: auto;
        min-width: 34px;
        height: 26px;
        padding: 0 8px;
        gap: 3px;
        border-radius: 999px;
        background-color: var(--qq-chip-bg, rgba(0, 0, 0, 0.05));

        .n-icon {
          font-size: 16px;
        }

        .mode-label {
          display: inline;
          font-size: 10px;
          line-height: 1;
          white-space: nowrap;
          color: var(--qq-text-2, #666a73);
        }
      }

      @media (orientation: portrait) {
        .play-icon:not(.mini-next):not(.repeat-mode-btn) {
          display: none;
        }
      }
    }

    .play-menu {
      margin-left: 2px;

      :deep(.right-menu) {
        .menu-icon {
          padding: 6px;
          .n-icon {
            font-size: 20px;
            color: var(--qq-text-2, #666a73);
          }
        }
      }
    }
  }

  // 平板竖屏（phone-floating + pad-device）：横向空间充足，恢复上下首/随机/循环
  // 注意：使用 :not(.mini-next):not(.repeat-mode-btn) 或更高特异性覆盖上方 phone-floating 隐藏规则
  &.phone-floating.qq-mini-player.pad-device {
    .play-control {
      @media (orientation: portrait) {
        .play-icon,
        .play-icon:not(.mini-next):not(.repeat-mode-btn) {
          display: flex;
        }
      }
    }
  }
}
</style>
