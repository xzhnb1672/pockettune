<template>
  <Transition name="fade" mode="out-in">
    <div v-if="data.length > 0" class="artist-list">
      <div class="artist-grid">
        <div
          v-for="(item, index) in data"
          :key="index"
          :class="['artist-item', { 'no-cover': hiddenCover }]"
          @click="
            router.push({
              name: 'artist',
              query: { id: item.id },
            })
          "
        >
          <!-- 封面 -->
          <div v-if="!hiddenCover" class="cover">
            <s-image
              :src="item.coverSize?.m || item.cover"
              default-src="/images/artist.jpg?asset"
              cache-type="list-covers"
              :native-lazy="false"
              class="cover-img"
            />
            <!-- 封面背板：与主封面同 source，走 list-covers同步命中 -->
            <s-image
              :src="item.coverSize?.m || item.cover"
              default-src="/images/artist.jpg?asset"
              cache-type="list-covers"
              :native-lazy="false"
              class="cover-shadow"
            />
            <!-- 图标 -->
            <SvgIcon name="Artist" />
          </div>
          <!-- 信息 -->
          <div class="cover-data">
            <n-text class="name text-hidden">{{
              settingStore.hideBracketedContent ? removeBrackets(item.name) : item.name
            }}</n-text>
            <!-- 数量 -->
            <div v-if="item.musicSize" class="num">
              <SvgIcon name="Music" :depth="3" />
              <n-text class="num" :depth="3">{{ item.musicSize }}</n-text>
            </div>
          </div>
        </div>
      </div>
      <!-- 加载更多 -->
      <n-flex v-if="loadMore" class="load-more" justify="center">
        <n-button :loading="loading" size="large" strong secondary round @click="emit('loadMore')">
          加载更多
        </n-button>
      </n-flex>
    </div>
    <div v-else-if="loading" class="artist-list">
      <div class="artist-grid">
        <div v-for="item in 50" :key="item" :class="['artist-item', { 'no-cover': hiddenCover }]">
          <div v-if="!hiddenCover" class="cover">
            <n-skeleton class="cover-img" />
          </div>
          <div class="cover-data">
            <n-skeleton text round :repeat="2" />
          </div>
        </div>
      </div>
    </div>
    <!-- 空列表 -->
    <QQEmpty v-else icon="Artist" description="空空如也，怎么什么都没有啊" />
  </Transition>
</template>

<script setup lang="ts">
import type { ArtistType } from "@/types/main";
import { removeBrackets } from "@/utils/format";
import { useSettingStore } from "@/stores";
import QQEmpty from "@/components/Common/qq/QQEmpty.vue";

defineProps<{
  data: ArtistType[];
  type?: "playlist" | "album" | "video";
  loadMore?: boolean;
  loading?: boolean;
  loadingText?: string;
  hiddenCover?: boolean;
}>();

const emit = defineEmits<{
  // 加载更多
  loadMore: [];
}>();

const router = useRouter();
const settingStore = useSettingStore();
</script>

<style lang="scss" scoped>
.artist-list {
  width: 100%;
  padding: 20px 4px;

  // 手机版适配
  @media (max-width: 768px) {
    padding: 12px 4px;
  }

  .artist-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 20px;

    // 手机版适配（768px 以下）：QQ 三列卡片
    @media (max-width: 768px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px 10px;
    }

    // 小屏手机（512px 以下）
    @media (max-width: 512px) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px 8px;
    }
  }
  .artist-item {
    position: relative;
    height: auto;
    border-radius: var(--qq-radius-m, 12px);
    z-index: 0;
    transition:
      background-color 0.3s,
      transform 0.3s;
    cursor: pointer;
    .cover {
      position: relative;
      display: flex;
      justify-content: center;
      align-items: center;
      width: 100%;
      padding: 8px;
      aspect-ratio: 1 / 1;
      border-radius: 50%;
      transition: border-radius 0.3s;
      .cover-img {
        border-radius: 50%;
        overflow: hidden;
        box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
        z-index: 1;
        transition:
          box-shadow 0.3s,
          filter 0.3s,
          transform 0.3s;
      }
      .cover-shadow {
        opacity: 0;
        position: absolute;
        border-radius: 50%;
        overflow: hidden;
        top: 20%;
        width: 80%;
        height: auto;
        aspect-ratio: 1/1;
        filter: blur(10px) opacity(0.5);
        transform: scale(0.92, 0.96);
        z-index: 0;
        transition: opacity 0.3s;
        :deep(img) {
          opacity: 1;
        }
      }
      .n-icon {
        position: absolute;
        font-size: 40px;
        color: #fff;
        transform: scale(0.6);
        opacity: 0;
        z-index: 2;
        transition:
          opacity 0.3s,
          transform 0.3s;
      }
      .n-skeleton {
        height: 100%;
      }
    }
    .cover-data {
      display: flex;
      align-items: center;
      flex-direction: column;
      padding: 6px 4px 2px;
      min-width: 0;
      .name {
        max-width: 100%;
        font-size: 14px;
        font-weight: 500;
        line-height: 1.3;
        margin-bottom: 2px;
        text-align: center;
        -webkit-line-clamp: 2;
        line-clamp: 2;
      }
      .num {
        font-size: 12px;
        opacity: 0.6;
      }
      :deep(.n-skeleton) {
        &:first-child {
          margin-bottom: 12px;
        }
      }
    }
    &:hover {
      .cover {
        .cover-img {
          box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12));
          :deep(img) {
            transform: scale(1.1);
            filter: brightness(0.8);
          }
        }
        .cover-shadow {
          opacity: 1;
        }
        .n-icon {
          transform: scale(1);
          opacity: 1;
        }
      }
    }
    &:active {
      transform: scale(0.98);
    }
    &.no-cover {
      background-color: var(--qq-surface-2, rgba(128, 128, 128, 0.08));
      border: 1px solid var(--qq-divider, rgba(128, 128, 128, 0.16));
      padding: 12px 0;
      &:hover {
        border-color: var(--qq-primary, var(--primary-hex, #31c27c));
      }
      .cover-data {
        height: 100%;
        justify-content: center;
        .name {
          font-weight: bold;
        }
      }
    }
  }
  .load-more {
    margin: 20px 0;
  }
}
</style>
