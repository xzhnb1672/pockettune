<template>
  <div class="player-control">
    <Transition name="fade" mode="out-in">
      <div v-show="statusStore.playerMetaShow" class="control-content" @click.stop>
        <n-flex class="left" align="center">
          <!-- 收起：沉浸式横屏 / 平板下改为隐藏页面 UI（用 WindowHide 图标区分，再次轻触播放器主体恢复）；其他场景关闭全屏播放器 -->
          <div class="menu-icon" @click.stop="onDownClick">
            <SvgIcon :name="hideUiOnly ? 'WindowHide' : 'Down'" />
          </div>
          <!-- 喜欢歌曲 -->
          <div
            v-if="
              musicStore.playSong.type !== 'radio' && settingStore.fullscreenPlayerElements.like
            "
            class="menu-icon"
            @click="toLikeSong(musicStore.playSong, !dataStore.isLikeSong(musicStore.playSong.id))"
          >
            <SvgIcon
              :name="dataStore.isLikeSong(musicStore.playSong.id) ? 'Favorite' : 'FavoriteBorder'"
            />
          </div>
          <!-- 添加到歌单 -->
          <div
            v-if="settingStore.fullscreenPlayerElements.addToPlaylist"
            class="menu-icon"
            @click.stop="openPlaylistAdd([musicStore.playSong], !!musicStore.playSong.path)"
          >
            <SvgIcon name="AddList" />
          </div>
          <!-- 下载 -->
          <div
            class="menu-icon"
            v-if="
              !musicStore.playSong.path &&
              statusStore.isDeveloperMode &&
              settingStore.fullscreenPlayerElements.download
            "
            @click.stop="openDownloadSong(musicStore.playSong)"
          >
            <SvgIcon name="Download" />
          </div>
          <!-- 显示评论 -->
          <n-badge
            :value="formatCommentCount(statusStore.songCommentCount)"
            v-if="showCommentButton"
            :show="
              statusStore.songCommentCount > 0 && settingStore.fullscreenPlayerElements.commentCount
            "
          >
            <div
              class="menu-icon"
              @click.stop="statusStore.showPlayerComment = !statusStore.showPlayerComment"
            >
              <SvgIcon :depth="statusStore.showPlayerComment ? 1 : 3" name="Message" />
            </div>
          </n-badge>
          <!-- 快捷操作菜单：频谱 / AMLL / 动态封面 / 音量 / 桌面歌词 / 逐词 / TTML -->
          <PlayerQuickActionsMenu variant="control" />
        </n-flex>
        <div class="center">
          <div class="btn">
            <!-- 随机按钮 -->
            <template v-if="musicStore.playSong.type !== 'radio' && !statusStore.personalFmMode">
              <div
                class="btn-icon mode-icon"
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
              class="btn-icon"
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
            <div v-else class="btn-icon" v-debounce="() => player.nextOrPrev('prev')">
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
            <div class="btn-icon" v-debounce="() => player.nextOrPrev('next')">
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
                  class="btn-icon mode-icon"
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
                </div>
              </n-dropdown>
            </template>
          </div>
          <!-- 进度条 -->
          <div
            :class="['slider', { 'automix-active': showAutomixFx }]"
            @animationend="onFxAnimationEnd"
          >
            <span @click="toggleTimeFormat">{{ timeDisplay[0] }}</span>
            <PlayerSlider :show-tooltip="false" />
            <div class="time-container">
              <Transition name="fade" mode="out-in">
                <span v-if="!showAutomixLabel" key="time" @click="toggleTimeFormat">{{
                  timeDisplay[1]
                }}</span>
                <span v-else key="automix" class="automix-label">混音</span>
              </Transition>
            </div>
          </div>
        </div>
        <n-flex class="right" align="center" justify="end">
          <!-- 功能区 -->
          <PlayerRightMenu />
        </n-flex>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { usePlayerController } from "@/core/player/PlayerController";
import { useSongManager } from "@/core/player/SongManager";
import { useDataStore, useMusicStore, useStatusStore, useSettingStore } from "@/stores";
import { toLikeSong } from "@/utils/auth";
import { useTimeFormat } from "@/composables/useTimeFormat";
import { openDownloadSong, openPlaylistAdd } from "@/utils/modal";
import { getComment } from "@/api/comment";
import { formatCommentCount } from "@/utils/format";
import { renderIcon } from "@/utils/helper";
import { useDevice } from "@/composables/useDevice";
import type { DropdownMenuProps, DropdownOption } from "naive-ui";
import type { RepeatModeType } from "@/types/shared/play-mode";

const dataStore = useDataStore();
const musicStore = useMusicStore();
const statusStore = useStatusStore();
const settingStore = useSettingStore();

const { isPad } = useDevice();

// 沉浸式 / 平板下 Down 仅藏 UI（轻触屏幕恢复）；其他场景关闭全屏
const hideUiOnly = computed(() => statusStore.isImmersiveFullscreen || isPad.value);
const onDownClick = () => {
  if (hideUiOnly.value) {
    statusStore.playerMetaShow = false;
    return;
  }
  statusStore.showFullPlayer = false;
};

const songManager = useSongManager();
const player = usePlayerController();

// 播放模式菜单：顺序播放 / 列表循环 / 单曲循环 + 随机播放开关，
// 与全屏播放器 FullPlayerMobile 保持一致，当前模式打勾并高亮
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

// 菜单点击不冒泡到播放器，避免触发歌词切页 / 显示隐藏控制栏等点击行为
// naive-ui 的 DropdownMenuProps 返回类型要求 HTMLAttributes 同时满足 string|number 索引签名，
// 直接返回带 onClick 的对象无法通过类型检查，此处按实际合并到菜单根节点的 attrs 断言
const repeatMenuProps = (() => ({
  onClick: (e: MouseEvent) => e.stopPropagation(),
})) as unknown as DropdownMenuProps;

// 深色不透明底，避免继承播放页半透明主题导致文字看不清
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

const { timeDisplay, toggleTimeFormat } = useTimeFormat();

// 获取评论数量
const fetchCommentCount = async () => {
  if (!showCommentButton.value || !settingStore.fullscreenPlayerElements.commentCount) return;
  const id = musicStore.playSong.id;
  if (!id || typeof id !== "number" || musicStore.playSong.path) return;
  try {
    const type = musicStore.playSong.type === "radio" ? 4 : 0;
    const result = await getComment(id, type as 0 | 4, 1, 1);
    if (result.data?.totalCount != null) {
      statusStore.songCommentCount = result.data.totalCount;
    }
  } catch {
    // 忽略错误
  }
};

const showCommentButton = computed(
  () =>
    !musicStore.playSong.path &&
    (!statusStore.effectivePureLyricMode || statusStore.isImmersiveFullscreen) &&
    settingStore.fullscreenPlayerElements.comments,
);

// 歌曲变化时获取评论数量
watch(
  () => musicStore.playSong.id,
  () => {
    statusStore.songCommentCount = 0;
    fetchCommentCount();
  },
);

watch(
  () => settingStore.fullscreenPlayerElements.commentCount,
  (val) => {
    if (val && statusStore.songCommentCount === 0) {
      fetchCommentCount();
    }
  },
);

onMounted(() => {
  if (musicStore.playSong.id && !musicStore.playSong.path) {
    fetchCommentCount();
  }
});

const showAutomixFx = ref(false);
let automixFxTimer: number | null = null;
const showAutomixLabel = ref(false);

const triggerAutomixFx = async () => {
  if (automixFxTimer !== null) {
    window.clearTimeout(automixFxTimer);
    automixFxTimer = null;
  }
  showAutomixFx.value = false;
  await nextTick();
  showAutomixFx.value = true;
  showAutomixLabel.value = true;
  // 移除辉光自动关闭逻辑，现在跟随 showAutomixLabel
};

watch(
  () => statusStore.automixFxSeq,
  (seq, prev) => {
    if (!seq || seq === prev) return;
    void triggerAutomixFx();
  },
);

watch(
  () => statusStore.automixEndedSeq,
  (seq, prev) => {
    if (!seq || seq === prev) return;
    if (showAutomixLabel.value) {
      if (automixFxTimer !== null) {
        window.clearTimeout(automixFxTimer);
      }
      automixFxTimer = window.setTimeout(() => {
        showAutomixLabel.value = false;
        showAutomixFx.value = false;
        automixFxTimer = null;
      }, 2000); // 混音结束后保留 2 秒再淡出
    }
  },
);

// 监听歌曲变化，延迟关闭混音显示和辉光
watch(
  () => musicStore.playSong?.id,
  (_newId, _oldId) => {
    if (showAutomixLabel.value) {
      if (automixFxTimer !== null) {
        window.clearTimeout(automixFxTimer);
      }
      automixFxTimer = window.setTimeout(() => {
        showAutomixLabel.value = false;
        showAutomixFx.value = false;
        automixFxTimer = null;
      }, 2000); // 切歌后保留 2 秒再淡出
    }
  },
);

const onFxAnimationEnd = () => {
  // 移除之前的单次动画结束逻辑，因为现在是 infinite 循环，直到 showAutomixFx 为 false
};

onBeforeUnmount(() => {
  if (automixFxTimer !== null) {
    window.clearTimeout(automixFxTimer);
    automixFxTimer = null;
  }
});
</script>

<style lang="scss" scoped>
.player-control {
  position: absolute;
  bottom: 0;
  width: 100%;
  height: 80px;
  overflow: hidden;
  .control-content {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    align-items: center;
  }
  .left,
  .right {
    opacity: 1;
    height: 100%;
    padding: 0 30px;
    transition: opacity 0.3s;
    :deep(.menu-icon) {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 8px;
      border-radius: 8px;
      transition:
        background-color 0.3s,
        transform 0.3s;
      cursor: pointer;
      .n-icon {
        font-size: 24px;
        color: rgb(var(--main-cover-color));
      }
      &:hover {
        transform: scale(1.1);
        background-color: rgba(var(--main-cover-color), 0.14);
      }
      &:active {
        transform: scale(1);
      }
    }
    :deep(.n-badge-sup) {
      background-color: rgba(var(--main-cover-color), 0.14);
      .n-base-slot-machine {
        color: rgb(var(--main-cover-color));
      }
    }
    :deep(.right-menu) {
      .n-badge-sup {
        background-color: rgba(var(--main-cover-color), 0.14);
        .n-base-slot-machine {
          color: rgb(var(--main-cover-color));
        }
      }
      .quality-tag {
        color: rgb(var(--main-cover-color));
        background-color: transparent !important;
        border-color: rgba(var(--main-cover-color), 0.1) !important;
      }
    }
  }
  .center {
    height: 100%;
    max-height: 80px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    .btn {
      display: flex;
      flex-direction: row;
      align-items: center;
      .btn-icon {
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
        margin: 0 4px;
        .n-icon {
          color: rgb(var(--main-cover-color));
        }
        &:hover {
          transform: scale(1.1);
          background-color: rgba(var(--main-cover-color), 0.14);
        }
        &:active {
          transform: scale(1);
        }
      }
      .play-pause {
        --n-width: 44px;
        --n-height: 44px;
        --n-color: rgba(var(--main-cover-color), 0.14);
        --n-color-hover: rgba(var(--main-cover-color), 0.2);
        --n-color-focus: rgba(var(--main-cover-color), 0.2);
        --n-color-pressed: rgba(var(--main-cover-color), 0.12);
        margin: 0 12px;
        transition:
          background-color 0.3s,
          transform 0.3s;
        .n-icon {
          color: rgb(var(--main-cover-color));
          transition: opacity 0.1s ease-in-out;
        }
        :deep(.n-base-loading) {
          color: rgb(var(--main-cover-color));
        }
        &:hover {
          transform: scale(1.1);
        }
        &:active {
          transform: scale(1);
        }
      }
    }
    .slider {
      display: flex;
      flex-direction: row;
      align-items: center;
      width: 100%;
      max-width: 480px;
      font-size: 12px;
      position: relative;
      .n-slider {
        margin: 6px 8px;
        --n-handle-size: 12px;
        --n-rail-height: 4px;
      }
      .time-container {
        position: relative;
        min-width: 40px;
        height: 100%;
        display: flex;
        justify-content: flex-end;
        align-items: center;

        span {
          position: absolute;
          right: 0;
          white-space: nowrap;
          opacity: 0.6;
          cursor: pointer;
        }

        .automix-label {
          opacity: 1;
          font-weight: 600;
          color: rgba(var(--main-cover-color), 0.95);
          text-shadow: 0 0 10px rgba(var(--main-cover-color), 0.55);
          animation: text-pulse 2s infinite ease-in-out;
        }
      }
    }
    .slider.automix-active {
      :deep(.n-slider-rail) {
        position: relative;
        overflow: hidden;
      }
      :deep(.n-slider-rail)::after {
        content: "";
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        right: 0;
        border-radius: 999px;
        background: linear-gradient(
          90deg,
          rgba(var(--main-cover-color), 0) 0%,
          rgba(var(--main-cover-color), 0.2) 20%,
          rgba(var(--main-cover-color), 0.6) 50%,
          rgba(var(--main-cover-color), 0.2) 80%,
          rgba(var(--main-cover-color), 0) 100%
        );
        box-shadow: 0 0 15px rgba(var(--main-cover-color), 0.5);
        opacity: 0.8;
        transform: translateX(-100%);
        animation: automix-scan 2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
        pointer-events: none;
      }
    }
  }
  &:hover {
    .left,
    .right {
      opacity: 1;
    }
  }
}

@keyframes automix-rail {
  0% {
    opacity: 0;
    clip-path: inset(0 100% 0 0);
  }
  14% {
    opacity: 1;
  }
  92% {
    opacity: 1;
    clip-path: inset(0 0 0 0);
  }
  100% {
    opacity: 0;
    clip-path: inset(0 0 0 0);
  }
}

@keyframes automix-text {
  0% {
    opacity: 0;
    clip-path: inset(0 100% 0 0);
  }
  22% {
    opacity: 1;
  }
  92% {
    opacity: 1;
    clip-path: inset(0 0 0 0);
  }
  100% {
    opacity: 0;
    clip-path: inset(0 0 0 0);
  }
}
@keyframes automix-scan {
  0% {
    transform: translateX(-100%);
    opacity: 0;
  }
  20% {
    opacity: 0.8;
  }
  80% {
    opacity: 0.8;
  }
  100% {
    transform: translateX(100%);
    opacity: 0;
  }
}

@keyframes text-pulse {
  0%,
  100% {
    opacity: 0.8;
  }
  50% {
    opacity: 1;
  }
}
</style>
