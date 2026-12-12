<template>
  <div class="search-type">
    <Transition name="fade" mode="out-in">
      <CoverList
        v-if="isNetease && searchCount > 0"
        :data="searchResultData"
        :loading="loading"
        :loadMore="hasMore"
        type="radio"
        :hiddenCover="settingStore.hiddenCovers.radio"
        @loadMore="loadMore"
      />
      <SearchPlatformEmpty
        v-else
        :description="
          isNetease ? `很抱歉，未能找到与 ${keyword} 相关的任何播客` : '播客搜索仅支持网易云'
        "
      />
    </Transition>
  </div>
</template>

<script setup lang="ts">
import type { CoverType } from "@/types/main";
import { searchResult } from "@/api/search";
import { formatCoverList } from "@/utils/format";
import { useSettingStore, useStatusStore } from "@/stores";
import SearchPlatformEmpty from "@/components/Search/SearchPlatformEmpty.vue";

const props = defineProps<{
  keyword: string;
}>();

const settingStore = useSettingStore();
const statusStore = useStatusStore();
const isNetease = computed(() => statusStore.searchPlatform === "netease");

// 搜索数据
const hasMore = ref<boolean>(true);
const loading = ref<boolean>(true);
const searchOffset = ref<number>(0);
const searchCount = ref<number>(1);
const searchResultData = ref<CoverType[]>([]);

// 获取搜索结果
const getSearchResult = async () => {
  if (!isNetease.value) {
    searchCount.value = 0;
    searchResultData.value = [];
    loading.value = false;
    return;
  }
  // 获取数据
  loading.value = true;
  const result = await searchResult(props.keyword, 50, searchOffset.value, 1009);
  // 是否还有
  hasMore.value = result.result?.hasMore || result.result?.playlistCount > searchOffset.value + 50;
  // 搜索总数
  searchCount.value = result.result?.djRadiosCount;
  // 处理数据
  const radioData = formatCoverList(result.result.djRadios);
  searchResultData.value = searchResultData.value?.concat(radioData);
  loading.value = false;
};

// 加载更多
const loadMore = () => {
  searchOffset.value += 50;
  getSearchResult();
};

onMounted(() => {
  getSearchResult();
});
</script>
