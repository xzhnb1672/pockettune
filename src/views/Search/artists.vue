<template>
  <div class="search-type">
    <Transition name="fade" mode="out-in">
      <ArtistList
        v-if="!unsupported && (loading || searchResultData.length > 0)"
        :data="searchResultData"
        :loading="loading"
        :loadMore="hasMore"
        :hiddenCover="settingStore.hiddenCovers.artist"
        @loadMore="loadMore"
      />
      <SearchPlatformEmpty v-else :description="emptyDescription" />
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { ArtistType, SearchPlatform } from "@/types/main";
import { PLATFORM_SEARCH_PAGE_SIZE, searchArtistsByPlatform } from "@/api/platform";
import { useSettingStore, useStatusStore } from "@/stores";
import SearchPlatformEmpty from "@/components/Search/SearchPlatformEmpty.vue";

const props = defineProps<{
  keyword: string;
}>();

const statusStore = useStatusStore();
const settingStore = useSettingStore();

const loading = ref<boolean>(false);
const hasMore = ref<boolean>(true);
const searchOffset = ref<number>(0);
const searchResultData = ref<ArtistType[]>([]);
const unsupported = computed(() => statusStore.searchPlatform === "plugin");
let requestToken = 0;

// 空状态文案
const emptyDescription = computed(() => {
  if (unsupported.value) return "插件平台仅支持单曲搜索";
  const platformName = statusStore.searchPlatform === "qqmusic" ? "QQ 音乐" : "酷狗音乐";
  return `很抱歉，${platformName} 暂未找到与 ${props.keyword} 相关的歌手`;
});

/**
 * 获取搜索结果
 * @param append 是否追加下一页
 */
const getSearchResult = async (append = false) => {
  if (unsupported.value) {
    searchResultData.value = [];
    hasMore.value = false;
    loading.value = false;
    return;
  }
  if (append && (loading.value || !hasMore.value)) return;
  const token = ++requestToken;
  const offset = append ? searchOffset.value + PLATFORM_SEARCH_PAGE_SIZE : 0;
  loading.value = true;
  try {
    const result = await searchArtistsByPlatform(
      statusStore.searchPlatform as SearchPlatform,
      props.keyword,
      offset,
      PLATFORM_SEARCH_PAGE_SIZE,
    );
    if (token !== requestToken) return;
    hasMore.value = result.hasMore;
    searchResultData.value = append ? [...searchResultData.value, ...result.items] : result.items;
    searchOffset.value = offset;
  } catch (error) {
    if (token !== requestToken) return;
    console.warn("[search] 歌手搜索失败", error);
    if (!append) searchResultData.value = [];
    hasMore.value = false;
    window.$message?.warning("当前平台歌手搜索暂时不可用");
  } finally {
    if (token === requestToken) loading.value = false;
  }
};

// 加载更多
const loadMore = () => {
  if (hasMore.value && !loading.value) {
    void getSearchResult(true);
  }
};

// 关键词或平台变化后重新搜索
watch(
  () => [props.keyword, statusStore.searchPlatform],
  () => {
    searchOffset.value = 0;
    searchResultData.value = [];
    hasMore.value = true;
    void getSearchResult(false);
  },
  { immediate: true },
);
</script>
