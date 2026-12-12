<template>
  <div class="discover-toplists">
    <n-divider> 官方榜 </n-divider>
    <Transition name="fade" mode="out-in">
      <div v-if="topListData.official?.length > 0" class="official-list">
        <n-grid
          class="qq-rank-grid"
          :class="{ 'qq-rank-grid--phone': isPhone }"
          :cols="isPhone ? 2 : '1 600:2 1000:3'"
          x-gap="12"
          y-gap="12"
        >
          <n-gi v-for="(item, index) in topListData.official" :key="index">
            <SongListCard
              :cover="item.coverSize?.m || item.cover"
              :title="item.name"
              :height="160"
              :description="item.updateTip"
              :rank="index + 1"
              size="normal"
              :hiddenCover="settingStore.hiddenCovers.toplist"
              @click="router.push({ name: 'playlist', query: { id: item.id } })"
            >
              <template #info>
                <div
                  v-for="(song, songIndex) in item.tracks"
                  :key="songIndex"
                  class="song-item text-hidden"
                >
                  <n-text class="name">{{ songIndex + 1 }}. {{ song.first }}</n-text>
                  <n-text class="desc" depth="3">{{ song.second }}</n-text>
                </div>
              </template>
            </SongListCard>
          </n-gi>
        </n-grid>
      </div>
      <div v-else class="official-list">
        <n-grid
          class="qq-rank-grid"
          :class="{ 'qq-rank-grid--phone': isPhone }"
          :cols="isPhone ? 2 : '1 600:2 1000:3'"
          x-gap="12"
          y-gap="12"
        >
          <n-gi v-for="item in 4" :key="item">
            <n-card class="loading" :class="{ 'no-cover': settingStore.hiddenCovers.toplist }">
              <n-skeleton v-if="!settingStore.hiddenCovers.toplist" class="cover" />
              <div class="desc">
                <n-skeleton text round :repeat="3" />
              </div>
            </n-card>
          </n-gi>
        </n-grid>
      </div>
    </Transition>
    <n-divider style="margin-bottom: 0"> 精选榜 </n-divider>
    <CoverList
      :data="topListData.selected"
      :loading="true"
      type="playlist"
      :hiddenCover="settingStore.hiddenCovers.toplist"
    />
  </div>
</template>

<script setup lang="ts">
import { topPlaylist } from "@/api/playlist";
import type { CoverType } from "@/types/main";
import { formatCoverList } from "@/utils/format";
import { useSettingStore } from "@/stores";
import { useDevice } from "@/composables/useDevice";

const router = useRouter();
const settingStore = useSettingStore();
const { isPhone } = useDevice();

// 排行榜数据
const topListData = ref<{
  official: CoverType[];
  selected: CoverType[];
}>({
  official: [],
  selected: [],
});

// 获取排行榜数据
const getTopPlaylistData = async () => {
  const result = await topPlaylist();
  // 区分榜单
  const official = formatCoverList(result.list?.filter((v: any) => v.ToplistType !== undefined));
  const selected = formatCoverList(result.list?.filter((v: any) => v.ToplistType === undefined));
  topListData.value = { official, selected };
};

onMounted(getTopPlaylistData);
</script>

<style lang="scss" scoped>
.discover-toplists {
  // 手机版排行榜：封面叠加标题的两列卡片
  .qq-rank-grid--phone {
    :deep(.song-data-card) {
      border-radius: var(--qq-radius-m, 12px);
      overflow: hidden;

      .n-card__content,
      .n-card-content {
        position: relative;
        display: block;
        height: 100%;
        padding: 0;
      }

      .content {
        display: block;
        height: auto;

        .cover {
          width: 100%;
          margin-right: 0;
          border-radius: var(--qq-radius-m, 12px);

          .n-image {
            border-radius: var(--qq-radius-m, 12px);
          }
        }

        .info {
          display: none;
        }
      }

      .title {
        position: absolute;
        right: 0;
        bottom: 0;
        left: 0;
        z-index: 2;
        display: block;
        margin: 0;
        padding: 24px 10px 8px;
        background: var(
          --qq-gradient-fade,
          linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.55))
        );

        .name {
          display: -webkit-box;
          overflow: hidden;
          color: var(--qq-on-primary, #fff);
          font-size: var(--qq-font-body, 14px);
          font-weight: 600;
          line-clamp: 2;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
        }

        .desc {
          display: none;
        }
      }
    }
  }

  .song-item {
    .desc {
      &::before {
        content: "-";
        margin: 0 4px;
      }
    }
  }
  .loading {
    height: 160px;
    border-radius: 12px;
    cursor: pointer;
    :deep(.n-card-content) {
      display: flex;
      height: 100%;
      padding: 16px;
    }
    .cover {
      height: 100%;
      width: auto;
      border-radius: 8px;
      aspect-ratio: 1/1;
      margin-right: 20px;
    }
    .desc {
      display: flex;
      flex-direction: column;
      justify-content: space-evenly;
      width: 100%;
      :deep(.n-skeleton) {
        height: 20px;
      }
    }
    &.no-cover {
      :deep(.n-card-content) {
        padding: 12px;
      }
      .desc {
        justify-content: center;
        gap: 12px;
      }
    }
  }
}
</style>
