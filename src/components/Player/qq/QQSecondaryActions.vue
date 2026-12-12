<template>
  <div class="qq-secondary-actions" data-no-page-swipe>
    <!-- 收藏 -->
    <div
      v-if="musicStore.playSong.type !== 'radio'"
      class="sec-btn"
      role="button"
      aria-label="收藏歌曲"
      @click.stop="toLikeSong(musicStore.playSong, !isLiked)"
    >
      <SvgIcon
        :name="isLiked ? 'Favorite' : 'FavoriteBorder'"
        :size="22"
        :class="{ liked: isLiked }"
      />
    </div>

    <!-- 评论 -->
    <div
      v-if="hasComment"
      class="sec-btn"
      role="button"
      aria-label="查看评论"
      @click.stop="emit('openComment')"
    >
      <SvgIcon name="Message" :size="21" />
    </div>

    <!-- 音质选择 -->
    <n-popselect
      v-if="isOnlineSong"
      v-model:show="showQualityPopover"
      trigger="manual"
      placement="top"
      :value="currentPlayingLevel"
      :options="qualityOptions"
      @update:value="handleQualitySelectAndClose"
      @clickoutside="handleQualityClickOutside"
    >
      <div
        ref="qualityBtnRef"
        class="sec-btn quality-btn"
        role="button"
        aria-label="切换音质"
        @click.stop="handleQualityClick"
      >
        <SvgIcon name="HiRes" :size="21" />
        <span class="quality-badge">{{ qualityShortLabel }}</span>
      </div>
    </n-popselect>
    <n-popover
      v-else
      v-model:show="showFixedQualityPopover"
      trigger="click"
      placement="top"
      :show-arrow="false"
    >
      <template #trigger>
        <div class="sec-btn quality-btn" role="button" aria-label="音质信息">
          <SvgIcon name="HiRes" :size="21" />
          <span class="quality-badge">{{ qualityShortLabel }}</span>
        </div>
      </template>
      <span class="quality-hint">{{ qualityHint }}</span>
    </n-popover>

    <!-- 添加到歌单 -->
    <div
      class="sec-btn"
      role="button"
      aria-label="添加到歌单"
      @click.stop="openPlaylistAdd([musicStore.playSong], !!musicStore.playSong.path)"
    >
      <SvgIcon name="AddList" :size="22" />
    </div>

    <!-- 更多快捷操作 -->
    <div class="sec-btn more-btn">
      <PlayerQuickActionsMenu />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useBackClosable } from "@/composables/useAndroidBack";
import { useQualityControl } from "@/composables/useQualityControl";
import { useDataStore, useMusicStore, useSettingStore, useStatusStore } from "@/stores";
import { toLikeSong } from "@/utils/auth";
import { openPlaylistAdd } from "@/utils/modal";

defineProps<{
  hasComment: boolean;
}>();

const emit = defineEmits<{
  openComment: [];
}>();

const dataStore = useDataStore();
const musicStore = useMusicStore();
const statusStore = useStatusStore();
const settingStore = useSettingStore();

const isLiked = computed(() => dataStore.isLikeSong(musicStore.playSong.id));

// 音质控制
const {
  currentPlayingLevel,
  qualityOptions,
  loadQualities,
  handleQualitySelect,
  isOnlineSong,
  qualityLabel,
  qualityHint,
} = useQualityControl();

const showQualityPopover = ref(false);
useBackClosable(showQualityPopover);
const showFixedQualityPopover = ref(false);
useBackClosable(showFixedQualityPopover);
const qualityBtnRef = ref<HTMLElement | null>(null);
const qualityLoading = ref(false);

// 紧凑角标文案
const qualityShortLabel = computed(() => {
  const name = qualityLabel.value || "";
  if (/母带|master/i.test(name)) return "母带";
  if (/全景|环绕|dolby|atmos/i.test(name)) return "全景";
  if (/hi-?res/i.test(name)) return "Hi-Res";
  if (/无损|sq|flac/i.test(name)) return "SQ";
  if (/极高|hq/i.test(name)) return "HQ";
  if (/标准/i.test(name)) return "标准";
  return name.slice(0, 4) || "音质";
});

const handleQualityClick = async () => {
  if (qualityLoading.value) return;
  if (showQualityPopover.value) {
    showQualityPopover.value = false;
    return;
  }
  qualityLoading.value = true;
  try {
    await loadQualities();
    if (qualityOptions.value.length > 0) {
      showQualityPopover.value = true;
    } else {
      window.$message?.warning("暂无可切换音质");
    }
  } finally {
    qualityLoading.value = false;
  }
};

const handleQualitySelectAndClose = async (value: string) => {
  try {
    await handleQualitySelect(value);
    showQualityPopover.value = false;
  } catch (error) {
    console.error("音质切换失败:", error);
    window.$message?.error("音质切换失败");
  }
};

const handleQualityClickOutside = (e: MouseEvent) => {
  if (qualityBtnRef.value && qualityBtnRef.value.contains(e.target as Node)) {
    return;
  }
  showQualityPopover.value = false;
};

watch(
  () => musicStore.playSong.id,
  () => {
    statusStore.availableQualities = [];
    showQualityPopover.value = false;
  },
);

watch(
  () => settingStore.disableAiAudio,
  () => {
    statusStore.availableQualities = [];
    showQualityPopover.value = false;
  },
);
</script>

<style lang="scss" scoped>
.qq-secondary-actions {
  width: 100%;
  max-width: 380px;
  margin: 0 auto 10px;
  display: flex;
  align-items: center;
  justify-content: space-around;

  .sec-btn {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    cursor: pointer;
    transition:
      background-color var(--qq-duration, 0.18s) var(--qq-ease, ease),
      transform var(--qq-duration, 0.18s) var(--qq-ease, ease);

    &:active {
      background-color: rgba(255, 255, 255, 0.12);
      transform: scale(0.92);
    }

    :deep(.n-icon) {
      color: var(--qq-text-dark, #f2f2f2);
      opacity: 0.84;
      transition:
        opacity var(--qq-duration, 0.18s) var(--qq-ease, ease),
        color var(--qq-duration, 0.18s) var(--qq-ease, ease),
        transform var(--qq-duration, 0.18s) var(--qq-ease, ease);

      &.liked {
        color: #ff4d6a;
        fill: #ff4d6a;
        opacity: 1;
      }
    }
  }

  .quality-btn {
    .quality-badge {
      position: absolute;
      bottom: 1px;
      right: -2px;
      padding: 0 4px;
      height: 13px;
      line-height: 13px;
      font-size: 9px;
      font-weight: 600;
      border-radius: var(--qq-radius-pill, 999px);
      background-color: rgba(var(--qq-primary-rgb, 49, 194, 124), 0.24);
      color: var(--qq-primary, #31c27c);
      border: 1px solid rgba(var(--qq-primary-rgb, 49, 194, 124), 0.42);
      white-space: nowrap;
      pointer-events: none;
    }
  }

  .quality-hint {
    font-size: 12px;
    line-height: 1.5;
  }

  .more-btn {
    :deep(.qa-trigger--mobile) {
      width: 40px;
      height: 40px;

      .n-icon {
        color: var(--qq-text-dark, #f2f2f2);
        opacity: 0.84;
      }
    }
  }
}
</style>
