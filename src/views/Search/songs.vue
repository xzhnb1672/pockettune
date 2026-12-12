<template>
  <div class="search-type">
    <Transition name="fade" mode="out-in">
      <SongList
        v-if="loading || searchResultData.length > 0"
        :data="searchResultData"
        :loading="loading"
        doubleClickAction="add"
        loadMore
        disabledSort
        @reachBottom="reachBottom"
      />
      <SearchPlatformEmpty v-else :description="emptyDescription" />
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { SongType } from "@/types/main";
import { PLATFORM_SEARCH_PAGE_SIZE, searchSongsByPlatform } from "@/api/platform";
import { useStatusStore } from "@/stores";
import { usePluginStore } from "@/stores/plugin";
import SearchPlatformEmpty from "@/components/Search/SearchPlatformEmpty.vue";

const props = defineProps<{
  keyword: string;
}>();

const route = useRoute();
const statusStore = useStatusStore();
const pluginStore = usePluginStore();

const loading = ref<boolean>(false);
const searchOffset = ref<number>(0);
const hasMore = ref<boolean>(true);
const searchResultData = ref<SongType[]>([]);
let requestToken = 0;

// 当前插件搜索源
const requestedPlugin = computed(() => {
  if (statusStore.searchPlatform !== "plugin") return null;
  const pluginId = String(route.query.plugin || "");
  const source = String(route.query.source || "");
  if (pluginId && source) {
    const matched = pluginStore.searchSources.find(
      (item) => item.pluginId === pluginId && item.source === source,
    );
    if (matched) return matched;
  }
  const raw = String(route.query.platform || "");
  if (raw.startsWith("plugin:")) {
    const [, id, key] = raw.split(":");
    const matched = pluginStore.searchSources.find(
      (item) => item.pluginId === id && item.source === key,
    );
    if (matched) return matched;
  }
  return pluginStore.searchSources[0] ?? null;
});

// 空状态文案
const emptyDescription = computed(() => {
  if (statusStore.searchPlatform === "plugin" && !requestedPlugin.value) {
    return "暂无可用的插件搜索源，请先在插件管理中导入并启用支持搜索的插件";
  }
  const platformName =
    statusStore.searchPlatform === "qqmusic"
      ? "QQ 音乐"
      : statusStore.searchPlatform === "kugou"
        ? "酷狗音乐"
        : statusStore.searchPlatform === "plugin"
          ? "插件平台"
          : "网易云";
  return `很抱歉，${platformName} 暂未找到与 ${props.keyword} 相关的歌曲`;
});

/**
 * 获取搜索结果
 * @param append 是否追加下一页
 */
const getSearchResult = async (append = false) => {
  if (append && (loading.value || !hasMore.value)) return;
  const token = ++requestToken;
  const offset = append ? searchOffset.value + PLATFORM_SEARCH_PAGE_SIZE : 0;
  loading.value = true;
  try {
    if (statusStore.searchPlatform === "plugin") {
      const selection = requestedPlugin.value;
      if (!selection) {
        searchResultData.value = [];
        hasMore.value = false;
        return;
      }
      const page = Math.floor(offset / PLATFORM_SEARCH_PAGE_SIZE) + 1;
      const result = await pluginStore.searchTracks({
        pluginId: selection.pluginId,
        source: selection.source,
        keyword: props.keyword,
        page,
        limit: PLATFORM_SEARCH_PAGE_SIZE,
      });
      if (token !== requestToken) return;
      hasMore.value = result.hasMore;
      searchResultData.value = append ? [...searchResultData.value, ...result.items] : result.items;
    } else {
      const result = await searchSongsByPlatform(
        statusStore.searchPlatform,
        props.keyword,
        offset,
        PLATFORM_SEARCH_PAGE_SIZE,
      );
      if (token !== requestToken) return;
      hasMore.value = result.hasMore;
      searchResultData.value = append ? [...searchResultData.value, ...result.items] : result.items;
    }
    searchOffset.value = offset;
  } catch (error) {
    if (token !== requestToken) return;
    console.warn("[search] 歌曲搜索失败", error);
    if (!append) searchResultData.value = [];
    hasMore.value = false;
    window.$message?.warning("当前平台搜索暂时不可用，请稍后重试");
  } finally {
    if (token === requestToken) loading.value = false;
  }
};

// 分类触底
const reachBottom = () => {
  if (hasMore.value && !loading.value) {
    void getSearchResult(true);
  }
};

// 关键词、平台或插件源变化后重新搜索
watch(
  () => [
    props.keyword,
    statusStore.searchPlatform,
    requestedPlugin.value?.pluginId,
    requestedPlugin.value?.source,
  ],
  () => {
    searchOffset.value = 0;
    searchResultData.value = [];
    hasMore.value = true;
    void getSearchResult(false);
  },
  { immediate: true },
);
</script>
