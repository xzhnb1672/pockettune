<template>
  <Transition name="fadeDown" mode="out-in" @before-enter="getSearchHotData">
    <n-card v-if="isShow" class="search-default" content-style="padding: 0">
      <n-scrollbar class="scrollbar">
        <!-- 搜索历史 -->
        <div v-if="isShowSearchHistory" class="history">
          <div class="title">
            <SvgIcon name="History" />
            <n-text class="name">搜索历史 </n-text>
            <SvgIcon class="delete" name="Delete" @click.stop="deleteSearchHistory" />
          </div>
          <n-flex class="history-list">
            <n-tag
              v-for="(item, index) in dataStore.searchHistory"
              :key="index"
              :bordered="false"
              round
              @click="emit('toSearch', item)"
            >
              {{ item.length > 10 ? item.slice(0, 10) + "..." : item }}
            </n-tag>
          </n-flex>
        </div>
        <!-- 热搜榜 -->
        <div v-if="isShowHotSearch" class="hot-list">
          <div class="title">
            <SvgIcon name="Fire" />
            <n-text class="name">热搜榜 </n-text>
          </div>
          <div
            v-for="(item, index) in searchHotData"
            :key="index"
            class="hot-item"
            @click="emit('toSearch', item?.searchWord)"
          >
            <n-text
              :class="['num', { 'top-1': index === 0, 'top-2': index === 1, 'top-3': index === 2 }]"
              depth="3"
            >
              {{ index + 1 }}
            </n-text>
            <div class="data">
              <div class="name">
                <n-text class="text">{{ item?.searchWord }}</n-text>
                <n-tag
                  v-if="item.iconUrl"
                  :type="item.iconType == 1 ? 'error' : 'warning'"
                  :bordered="false"
                  size="small"
                  round
                >
                  {{ item.iconType === 1 ? "HOT" : "UP" }}
                </n-tag>
              </div>
              <n-text class="content" depth="3">{{ item.content }}</n-text>
            </div>
            <div class="hot">
              <SvgIcon name="Fire" />
              <n-text class="hot-num">{{ item.score }} </n-text>
            </div>
          </div>
        </div>
      </n-scrollbar>
    </n-card>
  </Transition>
</template>

<script setup lang="ts">
import { searchHot } from "@/api/search";
import { getCacheData } from "@/utils/cache";
import { useSettingStore, useStatusStore, useDataStore } from "@/stores";

interface SearchHotItem {
  searchWord: string;
  score: number;
  content: string;
  iconUrl?: string;
  iconType?: number;
}

const emit = defineEmits<{
  toSearch: [keyword: string];
}>();

const dataStore = useDataStore();
const statusStore = useStatusStore();
const settingStore = useSettingStore();

const searchHotData = ref<SearchHotItem[]>([]);

// 是否展示 SearchDefault
const isShow = computed(() => {
  return (
    !statusStore.searchInputValue &&
    statusStore.searchFocus &&
    (isShowHotSearch.value || isShowSearchHistory.value)
  );
});

// 是否展示搜索历史
const isShowSearchHistory = computed(() => {
  return settingStore.showSearchHistory && dataStore.searchHistory.length > 0;
});

// 是否展示热搜榜
const isShowHotSearch = computed(() => {
  return (
    settingStore.useOnlineService && settingStore.showHotSearch && searchHotData.value.length > 0
  );
});

// 获取热搜数据
const getSearchHotData = async () => {
  if (!settingStore.useOnlineService || !settingStore.showHotSearch) return;
  const result = await getCacheData(searchHot, {
    key: "searchHotData",
    time: 10,
  });
  searchHotData.value = result.data;
};

// 删除搜索历史
const deleteSearchHistory = () => {
  window.$dialog.warning({
    title: "删除搜索历史",
    content: "确认删除全部的搜索历史？这将无法恢复！",
    positiveText: "确认",
    negativeText: "取消",
    onPositiveClick: () => {
      dataStore.searchHistory = [];
    },
  });
};

onMounted(() => {
  getSearchHotData();
});
</script>

<style lang="scss" scoped>
.search-default {
  position: absolute;
  left: 0;
  top: 48px;
  width: 320px;
  border-radius: var(--qq-radius-l, 16px);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12);
  z-index: 101;
  &.fadeDown-enter-to {
    transition-delay: 0.2s;
  }
  :deep(.scrollbar) {
    max-height: calc(var(--page-zoom-100vh, 100vh) - 160px);
    .n-scrollbar-content {
      padding: 14px var(--qq-page-x, 16px);
    }
  }
  @media (max-width: 768px) {
    width: 100%;
  }
  .title {
    display: flex;
    flex-direction: row;
    align-items: center;
    margin-bottom: var(--qq-gap, 12px);
    .name {
      font-size: var(--qq-font-section, 16px);
      font-weight: 600;
    }
    .n-icon {
      font-size: 18px;
      margin-right: 6px;
      color: var(--qq-primary, #31c27c);
    }
  }
  .history {
    margin-bottom: 18px;
    .history-list {
      gap: 8px !important;
      :deep(.n-tag) {
        border-radius: var(--qq-radius-pill, 999px);
        padding: 0 12px;
        height: 28px;
        font-size: var(--qq-font-caption, 12px);
        cursor: pointer;
        transition:
          background-color 0.2s ease,
          color 0.2s ease;
        &:hover,
        &:active {
          background-color: var(--qq-primary-weak, rgba(49, 194, 124, 0.12));
          color: var(--qq-primary, #31c27c);
        }
      }
    }
    .delete {
      margin-left: auto;
      opacity: 0.6;
      color: inherit !important;
      transition: opacity 0.2s ease;
      cursor: pointer;
      &:hover {
        opacity: 1;
      }
    }
  }
  .hot-list {
    .hot-item {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
      border-radius: var(--qq-radius-s, 8px);
      padding: 8px 6px;
      transition: background-color 0.2s ease;
      cursor: pointer;
      .num {
        width: 24px;
        height: 24px;
        min-width: 24px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: var(--qq-font-body, 14px);
        margin-right: 10px;
        font-variant-numeric: tabular-nums;
        &.top-1 {
          color: #ff4d4f;
        }
        &.top-2 {
          color: #ff7a45;
        }
        &.top-3 {
          color: #faad14;
        }
      }
      .data {
        flex: 1;
        min-width: 0;
        padding-right: 8px;
        .name {
          font-size: var(--qq-font-body, 14px);
          font-weight: 500;
          display: flex;
          flex-direction: row;
          align-items: center;
          min-width: 0;
          .text {
            margin-right: 6px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
        }
        .content {
          display: block;
          font-size: var(--qq-font-caption, 12px);
          margin-top: 2px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }
      .n-tag {
        pointer-events: none;
        flex-shrink: 0;
      }
      .hot {
        display: flex;
        flex-direction: row;
        align-items: center;
        flex-shrink: 0;
        font-size: var(--qq-font-caption, 12px);
        opacity: 0.6;
        font-variant-numeric: tabular-nums;
        .n-icon {
          font-size: 13px;
          margin-right: 2px;
        }
      }
      &:last-child {
        margin-bottom: 0;
      }
      &:hover,
      &:active {
        background-color: var(--qq-primary-weak, rgba(49, 194, 124, 0.12));
      }
    }
  }
}
</style>
