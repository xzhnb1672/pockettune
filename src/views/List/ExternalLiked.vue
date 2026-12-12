<!-- 第三方平台“我喜欢”独立页面（QQ 音乐 / 酷狗） -->
<template>
  <div class="external-liked-page">
    <div class="liked-hero">
      <!-- 封面：优先使用第一首歌曲封面，缺失时使用平台图标渐变底 -->
      <div class="hero-cover">
        <img v-if="coverUrl" :src="coverUrl" class="cover-img" alt="" loading="lazy" />
        <div v-else class="cover-fallback">
          <SvgIcon :name="providerIcon" />
        </div>
      </div>
      <!-- 标题与操作区 -->
      <div class="hero-data">
        <div class="title-wrap">
          <n-text class="title">{{ title }}</n-text>
          <n-text depth="3" class="subtitle"> {{ accountName }} · 共 {{ songs.length }} 首 </n-text>
        </div>
        <div class="hero-actions">
          <n-button
            type="primary"
            strong
            round
            :disabled="!songs.length"
            :loading="loading"
            @click="playAll"
          >
            <template #icon><SvgIcon name="Play" /></template>
            播放全部
          </n-button>
          <n-button strong secondary round :loading="loading" @click="sync">
            <template #icon><SvgIcon name="Refresh" /></template>
            同步
          </n-button>
          <!-- 模糊搜索 -->
          <n-input
            v-model:value="searchKeyword"
            class="search"
            placeholder="搜索歌名 / 歌手"
            clearable
            round
            :input-props="{ autocomplete: 'off' }"
          >
            <template #prefix>
              <SvgIcon name="Search" />
            </template>
          </n-input>
        </div>
      </div>
    </div>

    <n-alert v-if="error" type="warning" :show-icon="false" class="error">
      {{ error }}
    </n-alert>

    <!-- 列表区：作为 flex 剩余高度容器，实测高度后传给 SongList，保证虚拟列表有明确的高度参照 -->
    <div ref="listRegionRef" class="liked-list-region">
      <SongList
        v-if="loading || !searchKeyword || filteredSongs.length"
        :data="filteredSongs"
        :loading="loading"
        :height="listHeight"
        disabled-sort
        double-click-action="all"
      />
      <QQEmpty
        v-else
        class="liked-empty"
        icon="SearchOff"
        :description="`搜不到关于 ${searchKeyword} 的任何歌曲呀`"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useKugouStore, useQQMusicStore, useStatusStore } from "@/stores";
import { usePlayerController } from "@/core/player/PlayerController";
import QQEmpty from "@/components/Common/qq/QQEmpty.vue";

const props = defineProps<{ provider: "qq" | "kugou" }>();

const qqStore = useQQMusicStore();
const kugouStore = useKugouStore();
const statusStore = useStatusStore();
const player = usePlayerController();

// 列表区容器：flex 剩余高度，实测后作为 SongList / VirtualScroll 的数值高度
const listRegionRef = ref<HTMLElement | null>(null);
const { height: listRegionHeight } = useElementSize(listRegionRef);

// 高度未测量前用主内容区高度兜底，避免首帧出现 0 高度
const listHeight = computed(() => {
  if (listRegionHeight.value > 0) return Math.floor(listRegionHeight.value);
  return Math.max(Math.floor(statusStore.mainContentHeight - 260), 320);
});

const title = computed(() => (props.provider === "qq" ? "我的QQ喜欢" : "我的酷狗喜欢"));
const songs = computed(() =>
  props.provider === "qq" ? qqStore.likedSongs : kugouStore.likedSongs,
);
const loading = computed(() =>
  props.provider === "qq" ? qqStore.likedLoading : kugouStore.loading,
);
const error = computed(() => (props.provider === "qq" ? "" : kugouStore.error));
const accountName = computed(() =>
  props.provider === "qq"
    ? qqStore.displayName
    : kugouStore.nickname || String(kugouStore.userid || "酷狗音乐"),
);

// 平台图标（无封面时展示）
const providerIcon = computed(() => (props.provider === "qq" ? "QQ" : "Music"));

// 头部封面：优先小尺寸封面，其次原图
const coverUrl = computed(() => {
  const first = songs.value[0];
  return first?.coverSize?.s || first?.cover || "";
});

// 搜索关键词
const searchKeyword = ref("");

// 按歌名 / 歌手模糊过滤
const filteredSongs = computed(() => {
  const keyword = searchKeyword.value.trim().toLowerCase();
  if (!keyword) return songs.value;
  return songs.value.filter((song) => {
    const artists = Array.isArray(song.artists)
      ? song.artists.map((artist) => artist.name).join(" ")
      : song.artists || "";
    return `${song.name || ""} ${artists}`.toLowerCase().includes(keyword);
  });
});

const sync = async () => {
  try {
    if (props.provider === "qq") {
      await qqStore.loadLiked();
    } else {
      await kugouStore.loadLiked();
    }
    window.$message.success(`已同步 ${songs.value.length} 首喜欢的歌曲`);
  } catch (err) {
    window.$message.error((err as Error).message || "同步失败，请检查登录状态");
  }
};

const playAll = () => {
  if (songs.value.length) player.updatePlayList(songs.value);
};

// 确保当前平台登录态与列表数据可用
const ensureLoaded = async () => {
  if (props.provider === "qq") {
    if (!qqStore.loggedIn) {
      window.$message.warning("请先登录 QQ 音乐");
      return;
    }
    if (!qqStore.likedSongs.length) await sync();
  } else {
    await kugouStore.restore();
    if (!kugouStore.loggedIn) {
      window.$message.warning("请先登录酷狗音乐");
      return;
    }
    if (!kugouStore.likedSongs.length) await sync();
  }
};

onMounted(ensureLoaded);

// QQ / 酷狗页面共用同一组件，切换路由时重置搜索并加载对应数据
watch(
  () => props.provider,
  () => {
    searchKeyword.value = "";
    void ensureLoaded();
  },
);
</script>

<style lang="scss" scoped>
@use "@/components/Common/qq/qq-shared.scss" as *;

.external-liked-page {
  @include qq-primary-button;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
  padding: 18px 0 0;
  gap: 12px;
  box-sizing: border-box;
  // 页面本身不滚动，滚动只发生在列表内部，避免与 #main-phone-content 形成双滚动
  overflow: hidden;

  .liked-hero {
    display: flex;
    align-items: center;
    gap: 20px;
    min-width: 0;
    flex: 0 0 auto;
  }

  // 列表区：占据剩余高度，由内部虚拟列表滚动
  .liked-list-region {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;

    // 取消 SongList 手机端 360px 最小高度，避免列表高度超出列表区被页面裁切
    :deep(.song-list) {
      min-height: 0;
    }
  }

  .liked-empty {
    height: 100%;
    box-sizing: border-box;
  }

  .hero-cover {
    position: relative;
    width: 120px;
    height: 120px;
    min-width: 120px;
    border-radius: var(--qq-radius-m, 12px);
    overflow: hidden;
    background-color: var(--qq-surface-2, rgba(128, 128, 128, 0.08));
    box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12));

    .cover-img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .cover-fallback {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      background: linear-gradient(135deg, rgba(var(--primary), 0.24), rgba(var(--primary), 0.05));
      color: var(--qq-primary, var(--primary-hex));

      :deep(.n-icon) {
        font-size: 48px;
      }
    }
  }

  .hero-data {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .title-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .title {
    font-size: 28px;
    font-weight: 700;
    line-height: 1.2;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .subtitle {
    font-size: 13px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;

    :deep(.n-button) {
      height: 36px;
      border-radius: var(--qq-radius-pill, 999px);
    }

    .search {
      width: 190px;
      height: 36px;
      margin-left: auto;
      border-radius: var(--qq-radius-pill, 999px);
      transition: width 0.3s var(--qq-ease, ease);

      &:focus-within {
        width: 240px;
      }
    }
  }

  .error {
    margin: 0;
    flex: 0 0 auto;
  }
}

@media (max-width: 767px) {
  .external-liked-page {
    padding: 12px 0 0;
    gap: 10px;

    .liked-hero {
      gap: 12px;
    }

    .hero-cover {
      width: 88px;
      height: 88px;
      min-width: 88px;

      .cover-fallback :deep(.n-icon) {
        font-size: 34px;
      }
    }

    .hero-data {
      gap: 10px;
    }

    .title {
      font-size: 20px;
    }

    .subtitle {
      font-size: 12px;
    }

    .hero-actions {
      gap: 8px;

      :deep(.n-button) {
        height: 32px;
        --n-font-size: 13px;
        --n-padding: 0 14px;
        --n-icon-size: 16px;
      }

      .search {
        order: 3;
        width: 100%;
        height: 32px;
        margin-left: 0;

        &:focus-within {
          width: 100%;
        }
      }
    }
  }
}
</style>
