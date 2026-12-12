import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { PluginManager } from "@/plugins/source-host";
import type {
  PluginInfo,
  PluginInstallResult,
  PluginOperationResult,
  PluginResolveUrlArgs,
  PluginResolveUrlResult,
  PluginSearchArgs,
  PluginSearchSource,
  PluginSearchTracksResult,
} from "@/types/plugin";

/**
 * 生成搜索来源选项
 * @param list 插件列表
 * @returns 来源选项
 */
const buildSearchSources = (list: PluginInfo[]): PluginSearchSource[] => {
  const sources = list.flatMap((info) => {
    if (!info.enabled || info.status.state !== "ready") return [];
    return Object.entries(info.status.sources)
      .filter(([, capability]) => capability.actions.includes("musicSearch"))
      .map(([source, capability]) => ({
        pluginId: info.manifest.id,
        pluginName: info.manifest.name,
        source,
        label:
          capability.name === info.manifest.name
            ? capability.name
            : `${info.manifest.name} · ${capability.name}`,
      }));
  });

  const labelCounts = new Map<string, number>();
  for (const item of sources) {
    labelCounts.set(item.label, (labelCounts.get(item.label) ?? 0) + 1);
  }
  return sources.map((item) => ({
    ...item,
    label:
      (labelCounts.get(item.label) ?? 0) > 1
        ? `${item.label} (${item.pluginId}/${item.source})`
        : item.label,
  }));
};

/** 音源插件 store */
export const usePluginStore = defineStore("plugin", () => {
  const list = ref<PluginInfo[]>([]);
  const loaded = ref(false);
  const loading = ref(false);
  const error = ref("");

  const searchSources = computed(() => buildSearchSources(list.value));

  /**
   * 从插件注册表刷新列表
   */
  const refresh = (): void => {
    list.value = PluginManager.list();
  };

  /**
   * 初始化插件宿主
   * @param force 是否强制刷新
   */
  const init = async (force = false): Promise<void> => {
    if (loading.value) return;
    if (loaded.value && !force) {
      refresh();
      return;
    }
    loading.value = true;
    error.value = "";
    try {
      await PluginManager.init();
      refresh();
      loaded.value = true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err);
    } finally {
      loading.value = false;
    }
  };

  /**
   * 从文本导入插件
   * @param text 插件源码
   * @returns 安装结果
   */
  const installFromText = async (text: string): Promise<PluginInstallResult> => {
    error.value = "";
    const result = await PluginManager.installFromText(text);
    refresh();
    if (!result.ok) error.value = result.error ?? "导入失败";
    return result;
  };

  /**
   * 卸载插件
   * @param id 插件 id
   * @returns 操作结果
   */
  const uninstall = async (id: string): Promise<PluginOperationResult> => {
    const result = await PluginManager.uninstall(id);
    refresh();
    if (!result.ok) error.value = result.error ?? "删除失败";
    return result;
  };

  /**
   * 启用或禁用插件
   * @param id 插件 id
   * @param enabled 是否启用
   */
  const setEnabled = async (id: string, enabled: boolean): Promise<void> => {
    try {
      await PluginManager.setEnabled(id, enabled);
    } finally {
      refresh();
    }
  };

  /**
   * 写入插件配置
   * @param id 插件 id
   * @param key 配置键
   * @param value 配置值
   */
  const setSetting = async (id: string, key: string, value: unknown): Promise<void> => {
    try {
      await PluginManager.setSetting(id, key, value);
    } finally {
      refresh();
    }
  };

  /**
   * 搜索插件音源
   * @param args 搜索参数
   * @returns 歌曲列表
   */
  const searchTracks = (args: PluginSearchArgs): Promise<PluginSearchTracksResult> =>
    PluginManager.searchTracks(args);

  /**
   * 解析插件播放地址
   * @param args 解析参数
   * @returns 播放地址
   */
  const resolveUrl = (args: PluginResolveUrlArgs): Promise<PluginResolveUrlResult | null> =>
    PluginManager.resolveUrl(args);

  // 首次使用时自动加载插件列表
  void init();

  return {
    list,
    loaded,
    loading,
    error,
    searchSources,
    init,
    load: init,
    refresh,
    installFromText,
    uninstall,
    setEnabled,
    setSetting,
    searchTracks,
    resolveUrl,
  };
});
