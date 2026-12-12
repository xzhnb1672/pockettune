<template>
  <div class="search">
    <div class="title">
      <n-text class="keyword">{{ searchKeyword }}</n-text>
      <n-text class="subtitle" depth="3">的相关搜索</n-text>
    </div>
    <!-- 平台分段控件：网易云 / QM / KG / 插件 -->
    <div class="platform-tabs">
      <n-tabs :value="platformValue" type="segment" size="medium" @update:value="platformChange">
        <n-tab v-for="opt in platformOptions" :key="opt.value" :name="opt.value">
          {{ opt.label }}
        </n-tab>
      </n-tabs>
    </div>
    <!-- 多插件搜索源选择 -->
    <div v-if="isPluginPlatform && pluginSourceOptions.length > 1" class="plugin-source-wrap">
      <n-select
        :value="pluginSourceValue"
        :options="pluginSourceOptions"
        placeholder="选择插件搜索源"
        size="small"
        @update:value="pluginSourceChange"
      />
    </div>
    <!-- 子分类下划线标签页 -->
    <div class="sub-tabs-wrap">
      <n-tabs
        v-model:value="searchType"
        class="tabs sub-tabs"
        type="line"
        size="medium"
        animated
        @update:value="tabChange"
      >
        <n-tab name="search-songs"> 单曲 </n-tab>
        <n-tab v-if="supportsCatalog" name="search-playlists"> 歌单 </n-tab>
        <n-tab v-if="supportsCatalog" name="search-artists"> 歌手 </n-tab>
        <n-tab v-if="supportsCatalog" name="search-albums"> 专辑 </n-tab>
        <n-tab v-if="isNetease" name="search-videos"> 视频 </n-tab>
        <n-tab v-if="isNetease" name="search-radios"> 播客 </n-tab>
      </n-tabs>
    </div>
    <!-- 路由 -->
    <RouterView v-slot="{ Component }">
      <Transition :name="`router-${settingStore.routeAnimation}`" mode="out-in">
        <KeepAlive v-if="settingStore.useKeepAlive">
          <component
            :is="Component"
            :key="route.fullPath"
            :keyword="searchKeyword"
            class="router-view"
          />
        </KeepAlive>
        <component
          v-else
          :is="Component"
          :key="route.fullPath"
          :keyword="searchKeyword"
          class="router-view"
        />
      </Transition>
    </RouterView>
  </div>
</template>

<script setup lang="ts">
import type { SearchPlatform } from "@/types/main";
import { useSettingStore, useStatusStore } from "@/stores";
import { usePluginStore } from "@/stores/plugin";
const route = useRoute();
const router = useRouter();
const settingStore = useSettingStore();
const statusStore = useStatusStore();
const pluginStore = usePluginStore();

// 搜索关键词
const searchKeyword = computed(() => route.query.keyword as string);

// 搜索分类
const searchType = ref<string>("search-songs");

// 平台选项
const platformOptions = computed(() => [
  { value: "netease", label: "网易云" },
  { value: "qqmusic", label: "QM" },
  { value: "kugou", label: "KG" },
  ...(pluginStore.searchSources.length ? [{ value: "plugin", label: "插件" }] : []),
]);

// 当前平台
const platformValue = computed<SearchPlatform>(() => statusStore.searchPlatform);
const isPluginPlatform = computed(() => platformValue.value === "plugin");
const isNetease = computed(() => platformValue.value === "netease");
const supportsCatalog = computed(() => !isPluginPlatform.value);

// 插件搜索源
const pluginSourceOptions = computed(() =>
  pluginStore.searchSources.map((item) => ({
    value: `${item.pluginId}:${item.source}`,
    label: item.label,
  })),
);

// 当前插件搜索源
const pluginSourceValue = computed(() => {
  const pluginId = String(route.query.plugin || "");
  const source = String(route.query.source || "");
  if (pluginId && source) return `${pluginId}:${source}`;
  const raw = String(route.query.platform || "");
  if (raw.startsWith("plugin:")) {
    const [, id, key] = raw.split(":");
    if (id && key) return `${id}:${key}`;
  }
  return pluginSourceOptions.value[0]?.value ?? "";
});

/**
 * 查找插件搜索源
 * @param value 源标识
 * @returns 源信息
 */
const findPluginSource = (value: string) =>
  pluginStore.searchSources.find((item) => `${item.pluginId}:${item.source}` === value);

// 切换平台
const platformChange = (value: string) => {
  const platform = value as SearchPlatform;
  statusStore.searchPlatform = platform;
  const currentName = String(route.name || "search-songs");
  const needSongs =
    platform === "plugin" ||
    ((platform === "qqmusic" || platform === "kugou") &&
      (currentName === "search-videos" || currentName === "search-radios"));
  const name = needSongs && !currentName.includes("songs") ? "search-songs" : currentName;
  const query: Record<string, string> = {
    keyword: searchKeyword.value,
    platform,
  };
  if (platform === "plugin") {
    const source = findPluginSource(pluginSourceValue.value) || pluginStore.searchSources[0];
    if (source) {
      query.plugin = source.pluginId;
      query.source = source.source;
    }
  }
  router.push({ name, query });
};

// 切换插件搜索源
const pluginSourceChange = (value: string) => {
  const source = findPluginSource(value);
  if (!source) return;
  statusStore.searchPlatform = "plugin";
  router.push({
    name: "search-songs",
    query: {
      keyword: searchKeyword.value,
      platform: "plugin",
      plugin: source.pluginId,
      source: source.source,
    },
  });
};

// 切换分类时保留平台
const tabChange = (value: string) => {
  const query: Record<string, string> = {
    keyword: searchKeyword.value,
    platform: platformValue.value,
  };
  if (isPluginPlatform.value) {
    const source = findPluginSource(pluginSourceValue.value);
    if (source) {
      query.plugin = source.pluginId;
      query.source = source.source;
    }
  }
  router.push({ name: value, query });
};

// 从路由同步平台
watch(
  () => [route.query.platform, route.query.plugin, route.query.source],
  () => {
    const raw = String(route.query.platform || "");
    if (raw === "netease" || raw === "qqmusic" || raw === "kugou") {
      statusStore.searchPlatform = raw;
      return;
    }
    if (
      raw === "plugin" ||
      raw.startsWith("plugin:") ||
      (route.query.plugin && route.query.source)
    ) {
      statusStore.searchPlatform = "plugin";
    }
  },
  { immediate: true },
);

// 插件源不可用时回到网易云
watch(
  () => [pluginStore.searchSources, pluginStore.loaded, pluginStore.error] as const,
  ([sources, loaded, error]) => {
    if ((loaded || error) && statusStore.searchPlatform === "plugin" && !sources.length) {
      statusStore.searchPlatform = "netease";
      if (String(route.name || "").startsWith("search-")) {
        router.replace({
          name: "search-songs",
          query: { keyword: searchKeyword.value, platform: "netease" },
        });
      }
    }
  },
  { immediate: true, deep: true },
);

// 预热插件列表
onMounted(() => {
  void pluginStore.init();
});

// 监听路由变化，同步 Tab 状态
watch(
  () => route.name,
  (name) => {
    if (name && name.toString().startsWith("search-")) {
      searchType.value = name as string;
    }
  },
  { immediate: true },
);
</script>

<style lang="scss" scoped>
.search {
  display: flex;
  flex-direction: column;
  height: 100%;
  .title {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 8px;
    margin-bottom: 10px;
    font-size: var(--qq-font-body, 14px);
    .keyword {
      font-size: var(--qq-font-title, 20px);
      font-weight: 700;
      line-height: 1.3;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .subtitle {
      font-size: var(--qq-font-caption, 12px);
      flex-shrink: 0;
    }
  }

  // 平台分段 pill 控件（供多平台 / 插件 Tab 复用，选中绿底白字）
  .platform-tabs {
    width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    margin-bottom: 8px;
    &::-webkit-scrollbar {
      display: none;
    }
    :deep(.n-tabs) {
      --n-tab-border-radius: var(--qq-radius-pill, 999px);
      --n-tab-color-segment: var(--qq-primary, #31c27c);
      --n-tab-text-color-active: #ffffff;
      --n-tab-text-color-hover: var(--qq-primary, #31c27c);
      --n-color-segment: var(--qq-surface-2, #f0f1f3);
      --n-tab-font-size-medium: 13px;
      --n-tab-padding: 6px 14px;
      .n-tabs-rail {
        display: inline-flex;
        width: auto;
        min-width: 100%;
        border-radius: var(--qq-radius-pill, 999px);
        padding: 3px;
        flex-wrap: nowrap;
      }
      .n-tabs-tab-wrapper {
        flex-shrink: 0;
      }
      .n-tabs-tab {
        white-space: nowrap;
        border-radius: var(--qq-radius-pill, 999px);
        &.n-tabs-tab--active {
          background-color: var(--qq-primary, #31c27c);
          color: #ffffff;
          font-weight: 600;
        }
      }
    }
  }

  .plugin-source-wrap {
    width: 100%;
    margin-bottom: 8px;
  }

  // 子分类下划线 Tab：窄屏横向滚动不换行溢出
  .sub-tabs-wrap {
    width: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    margin-bottom: 8px;
    &::-webkit-scrollbar {
      display: none;
    }
  }

  .sub-tabs {
    --n-bar-color: var(--qq-primary, #31c27c);
    --n-tab-text-color-active: var(--qq-primary, #31c27c);
    --n-tab-text-color-hover: var(--qq-primary, #31c27c);
    --n-tab-font-weight-active: 600;
    --n-tab-font-size-medium: var(--qq-font-body, 14px);
    --n-tab-gap-medium-line: 22px;
    --n-pane-padding-top: 0;
    :deep(.n-tabs-nav) {
      .n-tabs-nav-scroll-content {
        display: flex;
        flex-wrap: nowrap;
        border-bottom: 1px solid var(--qq-divider, rgba(0, 0, 0, 0.06));
      }
      .n-tabs-tab {
        white-space: nowrap;
        flex-shrink: 0;
        padding: 8px 2px 10px;
      }
      .n-tabs-bar {
        height: 2.5px;
        border-radius: var(--qq-radius-pill, 999px);
      }
    }
  }

  .router-view {
    flex: 1;
    overflow: hidden;
  }

  // 手机端取消溢出隐藏，交给外层滚动容器
  @media (max-width: 768px) {
    .title {
      margin-top: 4px;
      margin-bottom: 8px;
      .keyword {
        font-size: 18px;
      }
    }
    .sub-tabs {
      --n-tab-gap-medium-line: 18px;
    }
    .router-view {
      min-height: 0;
      overflow: visible;
    }
  }
}
</style>
