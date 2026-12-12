<template>
  <div class="download">
    <div class="title">
      <n-text class="keyword">下载管理</n-text>
      <n-flex class="status">
        <n-text class="item">
          <SvgIcon name="Music" :depth="3" />
          <n-number-animation :from="0" :to="currentCount" /> 首歌曲
        </n-text>
        <n-text v-if="currentTab === 'download-downloaded'" class="item" depth="3">
          <SvgIcon name="Download" :depth="3" />
          <n-number-animation :from="0" :to="dataStore.downloadingSongs.length" />
          下载中
        </n-text>
        <n-text v-else class="item" depth="3">
          <SvgIcon name="DownloadDone" :depth="3" />
          <n-number-animation :from="0" :to="listData.length" /> 已完成
        </n-text>
      </n-flex>
    </div>
    <n-flex class="menu" justify="space-between">
      <n-flex class="left" align="flex-end">
        <n-button
          :focusable="false"
          :disabled="currentTab !== 'download-downloaded'"
          type="primary"
          strong
          round
          @click="handlePlayAll"
        >
          <template #icon>
            <SvgIcon name="Play" />
          </template>
          播放全部
        </n-button>
        <n-button
          :focusable="false"
          :disabled="
            currentTab === 'download-downloaded' ? false : dataStore.downloadingSongs.length === 0
          "
          :loading="loading"
          class="more"
          strong
          secondary
          circle
          @click="
            currentTab === 'download-downloaded'
              ? getDownloadMusic(true)
              : downloadManager.retryAllDownloads()
          "
        >
          <template #icon>
            <SvgIcon name="Refresh" />
          </template>
        </n-button>
      </n-flex>
      <n-flex class="right" justify="end">
        <n-tabs
          v-model:value="currentTab"
          class="tabs"
          type="segment"
          @update:value="handleTabChange"
        >
          <n-tab name="download-downloaded"> 下载完成 </n-tab>
          <n-tab name="download-downloading"> 下载中 </n-tab>
        </n-tabs>
      </n-flex>
    </n-flex>
    <!-- Router View -->
    <RouterView v-slot="{ Component }">
      <Transition :name="`router-${settingStore.routeAnimation}`" mode="out-in">
        <component :is="Component" :data="listData" :loading="loading" class="router-view" />
      </Transition>
    </RouterView>
  </div>
</template>

<script setup lang="ts">
import { useSettingStore, useDataStore } from "@/stores";
import type { SongType } from "@/types/main";
import { formatSongsList } from "@/utils/format";
import { usePlayerController } from "@/core/player/PlayerController";
import type { MessageReactive } from "naive-ui";
import { useDownloadManager } from "@/core/resource/DownloadManager";

const route = useRoute();
const router = useRouter();
const dataStore = useDataStore();
const settingStore = useSettingStore();

const player = usePlayerController();
const downloadManager = useDownloadManager();

const loading = ref<boolean>(false);
const loadingMsg = ref<MessageReactive | null>(null);
const listData = ref<SongType[]>([]);

const currentTab = ref<string>((route.name as string) || "download-downloaded");

const handlePlayAll = () => {
  if (currentTab.value === "download-downloaded") {
    player.updatePlayList(listData.value);
  }
};

// 当前标签页的歌曲数量
const currentCount = computed(() => {
  if (currentTab.value === "download-downloading") {
    return dataStore.downloadingSongs.length;
  }
  return listData.value.length;
});

const handleTabChange = (name: string) => {
  router.push({ name });
};

watch(
  () => route.name,
  (newName) => {
    if (newName && (newName as string).startsWith("download-")) {
      currentTab.value = newName as string;
      if (newName === "download-downloaded") {
        getDownloadMusic();
      }
    }
  },
);

/**
 * 获取下载音乐
 * @param showTip 是否展示加载提示
 */
const getDownloadMusic = async (showTip: boolean = false) => {
  try {
    const path = settingStore.downloadPath;
    if (!path) {
      if (showTip) window.$message.warning("未设置下载路径");
      return;
    }

    if (showTip) {
      loadingMsg.value = window.$message.loading("正在获取下载歌曲", {
        duration: 0,
      });
    }

    loading.value = true;
    const result = await downloadManager.getDownloadedSongs();

    if (result) {
      listData.value = formatSongsList(result);
      if (showTip) window.$message.success(`已发现 ${listData.value.length} 首`);
    } else {
      listData.value = [];
    }
  } catch (error) {
    console.error("获取下载音乐失败:", error);
    window.$message.error("获取下载音乐失败");
  } finally {
    loading.value = false;
    loadingMsg.value?.destroy();
    loadingMsg.value = null;
  }
};

// 刷新列表
provide("getDownloadMusic", () => getDownloadMusic(false));

onMounted(() => {
  getDownloadMusic();
});

onActivated(() => {
  if (currentTab.value === "download-downloaded") {
    getDownloadMusic();
  }
});
</script>

<style lang="scss" scoped>
@use "@/components/Common/qq/qq-shared.scss" as *;

.download {
  display: flex;
  flex-direction: column;
  height: 100%;
  .title {
    display: flex;
    align-items: flex-end;
    line-height: normal;
    margin-top: 12px;
    margin-bottom: 20px;
    height: 40px;
    .keyword {
      font-size: 30px;
      font-weight: bold;
      margin-right: 12px;
      line-height: normal;
    }
    .status {
      font-size: 15px;
      font-weight: normal;
      line-height: 30px;
      .item {
        display: flex;
        align-items: center;
        opacity: 0.9;
        .n-icon {
          margin-right: 4px;
        }
      }
    }
  }
  .menu {
    width: 100%;
    margin-bottom: 20px;
    min-height: 40px;
    row-gap: 10px;
    .n-button {
      height: 40px;
      transition: all 0.3s var(--n-bezier);
    }
    .more {
      width: 40px;
    }
    .n-tabs {
      width: 200px;
      --n-tab-border-radius: 25px !important;
      :deep(.n-tabs-rail) {
        outline: 1px solid var(--n-tab-color-segment);
      }
    }
  }
  .router-view {
    flex: 1;
    overflow: hidden;
    max-height: calc((var(--layout-height) - 132) * 1px);
  }

  @media (max-width: 768px) {
    .title {
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      height: auto;
      margin-top: 8px;
      margin-bottom: 14px;
      .keyword {
        font-size: 24px;
        margin-right: 0;
      }
      .status {
        font-size: 13px;
        line-height: 22px;
      }
    }
    .menu {
      height: auto;
      margin-bottom: 12px;
      row-gap: 10px;
      .n-tabs {
        width: 100%;
      }
    }
    .router-view {
      max-height: none;
      min-height: 0;
    }
  }

  // QQ 音乐风格（手机端）
  @media (max-width: 768px) {
    @include qq-page-header;
    @include qq-primary-button;

    // qq-page-header 混入会把 .title 的 align-items 重新设为 flex-end，
    // 在纵向排列下会把标题与状态计数推到右侧甚至裁切，这里显式改回左对齐。
    .title {
      flex-direction: column;
      align-items: flex-start;
      justify-content: flex-start;
      height: auto;
      margin: 4px 0 12px;

      .status {
        flex-wrap: wrap;
        row-gap: 2px;
      }
    }

    .menu {
      flex-wrap: wrap;
      gap: 8px;

      // 手机上操作按钮与 tabs 分两行，tabs 占满整行，避免右侧被屏幕裁切
      .right {
        width: 100%;
        min-width: 0;
      }

      .tabs {
        :deep(.n-tabs-rail) {
          border-radius: var(--qq-radius-pill, 999px);
        }

        :deep(.n-tabs-tab--active) {
          color: var(--qq-primary, var(--primary-hex, #31c27c));
        }
      }
    }
  }
}
</style>
