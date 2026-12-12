import { markRaw } from "vue";
import type { SettingConfig } from "@/types/settings";
import PluginManagerPanel from "../components/PluginManager.vue";

/**
 * 插件管理设置
 * @returns 设置分组
 */
export const usePluginSettings = (): SettingConfig => ({
  groups: [
    {
      title: "插件管理",
      tags: [{ text: "Beta", type: "warning" }],
      items: [
        {
          key: "pluginManager",
          label: "音源插件",
          type: "custom",
          noWrapper: true,
          description: "导入 .js 音源插件，启用后可参与播放地址兜底与插件搜索。",
          keywords: ["插件", "音源", "plugin", "导入", "启用", "删除"],
          component: markRaw(PluginManagerPanel),
        },
      ],
    },
  ],
});
