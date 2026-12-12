<!-- 歌曲列表卡片 -->
<template>
  <n-card :style="{ height: `${height}px` || 'auto' }" :class="['song-data-card', size]">
    <n-flex v-if="size === 'normal'" align="center" justify="space-between" class="title">
      <n-text class="name">{{ title }}</n-text>
      <n-text v-if="description" depth="3" class="desc">{{ description }}</n-text>
    </n-flex>
    <div class="content">
      <!-- 封面 -->
      <div v-if="!hiddenCover" class="cover">
        <n-image v-if="cover" :src="cover" preview-disabled lazy @load="coverLoaded">
          <template #placeholder>
            <div class="cover-loading">
              <img src="/images/song.jpg?asset" class="loading-img" alt="loading-img" />
            </div>
          </template>
        </n-image>
        <TransitionGroup v-else tag="div" name="fade" class="cover-list">
          <n-image
            v-for="item in songList"
            :key="item.id"
            :src="item.coverSize?.m || item.cover"
            preview-disabled
            lazy
            @load="coverLoaded"
          >
            <template #placeholder>
              <div class="cover-loading">
                <img src="/images/song.jpg?asset" class="loading-img" alt="loading-img" />
              </div>
            </template>
          </n-image>
        </TransitionGroup>
        <!-- 排名角标（排行榜卡片专用） -->
        <span v-if="rank" class="rank-badge">TOP {{ rank }}</span>
        <!-- 播放 -->
        <SvgIcon :size="36" name="Play" class="play" />
      </div>
      <!-- 信息 -->
      <div v-if="size === 'small'" class="info" :class="{ center: hiddenCover }">
        <n-text v-if="typeof title === 'string'" class="name text-hidden">
          {{ title }}
        </n-text>
        <component v-else :is="title" />
        <n-text v-if="description" depth="3" class="desc text-hidden">
          {{ description }}
        </n-text>
      </div>
      <div v-else class="info">
        <slot name="info" />
      </div>
    </div>
  </n-card>
</template>

<script lang="ts" setup>
import type { SongType } from "@/types/main";
import { coverLoaded } from "@/utils/helper";
import { sampleSize } from "lodash-es";
import { VNodeChild } from "vue";

const props = defineProps<{
  size: "normal" | "small";
  title: string | VNodeChild;
  data?: SongType[];
  description?: string;
  loading?: boolean;
  height?: number;
  cover?: string;
  hiddenCover?: boolean;
  rank?: number;
}>();

// 列表前三首
const songList = computed(() => sampleSize(props.data, 3));
</script>

<style lang="scss" scoped>
.song-data-card {
  border-radius: var(--qq-radius-m, 12px);
  box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
  cursor: pointer;
  :deep(.n-card__content),
  :deep(.n-card-content) {
    display: flex;
    height: 100%;
    padding: var(--qq-gap, 12px);
  }
  .content {
    display: flex;
    width: 100%;
    .cover {
      position: relative;
      display: flex;
      justify-content: center;
      align-items: center;
      aspect-ratio: 1/1;
      margin-right: 20px;
      .cover-list {
        width: 100%;
        height: 100%;
      }
      .n-image {
        width: 100%;
        height: 100%;
        position: absolute;
        border-radius: var(--qq-radius-s, 8px);
        overflow: hidden;
        top: 0;
        transform-origin: right bottom;
        z-index: 3;
        &:nth-of-type(2) {
          transform: scale(0.9) rotate(6deg);
          opacity: 0.9;
          z-index: 2;
        }
        &:nth-of-type(3) {
          transform: scale(0.8) rotate(12deg);
          opacity: 0.8;
          z-index: 1;
        }
      }
      .rank-badge {
        position: absolute;
        top: 8px;
        left: 8px;
        z-index: 6;
        padding: 2px 8px;
        border-radius: var(--qq-radius-pill, 999px);
        background: var(--qq-gradient-primary, var(--qq-primary));
        box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12));
        color: var(--qq-on-primary, #fff);
        font-size: var(--qq-font-caption, 12px);
        font-weight: var(--qq-font-weight-strong, 600);
      }
      .play {
        position: absolute;
        z-index: 5;
        opacity: 0;
        transition: opacity var(--qq-duration, 0.18s) var(--qq-ease, ease);
      }
    }
    .info {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-evenly;
      &.center {
        align-items: center;
        text-align: center;
      }
      .name {
        color: var(--qq-text, inherit);
        font-size: var(--qq-font-body, 14px);
        font-weight: 600;
      }
    }
  }
  &:hover {
    border-color: var(--qq-primary, rgb(var(--primary)));
    .cover {
      :deep(img) {
        filter: brightness(0.4);
      }
      .play {
        opacity: 1;
      }
    }
  }
  &.normal {
    :deep(.n-card__content),
    :deep(.n-card-content) {
      flex-direction: column;
    }
    .title {
      margin-bottom: 12px;
      line-height: normal;
      .name {
        display: -webkit-box;
        overflow: hidden;
        color: var(--qq-text, inherit);
        font-size: var(--qq-font-body, 14px);
        font-weight: 600;
        line-clamp: 2;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .desc {
        color: var(--qq-text-2, inherit);
        font-size: var(--qq-font-caption, 12px);
      }
    }
    .content {
      height: 100%;
    }
  }
}
</style>
