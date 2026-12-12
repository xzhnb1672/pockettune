<template>
  <div class="plugin-manager">
    <n-alert type="warning" title="安全提示">
      插件与页面运行在同一上下文，可访问页面数据。请仅安装可信来源的插件。
    </n-alert>
    <n-alert type="warning" title="合规提示">
      本应用不附带任何音源/解锁插件。请仅导入你有权使用、且符合所在地区法律与平台服务条款的插件，相关责任由导入者自行承担。
    </n-alert>

    <div class="toolbar">
      <div class="toolbar-text">
        <n-text strong>已安装插件</n-text>
        <n-text depth="3">支持播放地址兜底与插件搜索</n-text>
      </div>
      <n-button type="primary" secondary strong :loading="importing" @click="triggerImport">
        <template #icon>
          <SvgIcon name="Add" :size="18" />
        </template>
        导入插件
      </n-button>
      <input
        ref="fileInput"
        class="file-input"
        type="file"
        accept=".js,text/javascript"
        @change="handleFileChange"
      />
    </div>

    <n-alert v-if="importError" type="error" closable @close="importError = ''">
      {{ importError }}
    </n-alert>
    <n-alert v-if="importWarning" type="warning" closable @close="importWarning = ''">
      {{ importWarning }}
    </n-alert>

    <n-spin :show="store.loading">
      <div v-if="list.length > 0" class="plugin-grid">
        <n-card v-for="info in list" :key="info.manifest.id" class="plugin-card" size="small">
          <div class="plugin-head">
            <div class="plugin-title">
              <n-text strong>{{ info.manifest.name }}</n-text>
              <n-tag size="small" :bordered="false">v{{ info.manifest.version }}</n-tag>
              <n-tag size="small" :bordered="false" :type="statusType(info)">
                {{ statusText(info) }}
              </n-tag>
            </div>
            <n-switch
              :value="info.enabled"
              :disabled="togglingId === info.manifest.id"
              @update:value="(value) => togglePlugin(info, value)"
            />
          </div>

          <n-text class="description" depth="3">
            {{ info.manifest.description || "暂无说明" }}
          </n-text>

          <div class="meta">
            <n-text depth="3">作者：{{ info.manifest.author || "未知" }}</n-text>
            <n-text depth="3">ID：{{ info.manifest.id }}</n-text>
          </div>

          <n-text v-if="info.status.state === 'error'" class="error-text" type="error">
            {{ info.status.error.message }}
          </n-text>
          <n-text v-else-if="info.status.warning" class="warning-text" type="warning">
            {{ info.status.warning }}
          </n-text>

          <div v-if="sourceEntries(info).length > 0" class="source-list">
            <n-tag
              v-for="[source, capability] in sourceEntries(info)"
              :key="source"
              size="small"
              :bordered="false"
              type="info"
            >
              {{ source }} · {{ capability.name }} · {{ actionText(capability.actions) }}
            </n-tag>
          </div>

          <div class="actions">
            <n-button
              v-if="pluginSettings(info).length > 0"
              size="small"
              secondary
              type="primary"
              @click="openSettings(info)"
            >
              <template #icon>
                <SvgIcon name="Settings" :size="16" />
              </template>
              配置
            </n-button>
            <n-popconfirm @positive-click="removePlugin(info.manifest.id)">
              <template #trigger>
                <n-button
                  size="small"
                  quaternary
                  type="error"
                  :loading="removingId === info.manifest.id"
                >
                  <template #icon>
                    <SvgIcon name="Delete" :size="16" />
                  </template>
                  删除
                </n-button>
              </template>
              确定删除插件「{{ info.manifest.name }}」吗？
            </n-popconfirm>
          </div>
        </n-card>
      </div>

      <n-empty v-else-if="!store.loading" description="还没有安装音源插件" class="empty">
        <template #extra>
          <n-text depth="3">点击右上角「导入插件」选择 .js 文件</n-text>
        </template>
      </n-empty>
    </n-spin>

    <n-alert v-if="store.error" type="error" closable @close="store.error = ''">
      {{ store.error }}
    </n-alert>

    <n-modal
      v-model:show="settingsVisible"
      preset="card"
      :title="`${editingInfo?.manifest.name ?? '插件'} 配置`"
      style="width: min(560px, calc(100vw - 32px))"
    >
      <n-form label-placement="top">
        <n-form-item
          v-for="item in editingSettings"
          :key="item.key"
          :label="item.label"
          :feedback="item.description"
        >
          <n-switch
            v-if="item.type === 'switch'"
            :value="Boolean(settingValue(item))"
            @update:value="(value) => updateSetting(item.key, value)"
          />
          <n-input-number
            v-else-if="item.type === 'number'"
            class="form-control"
            :value="numberValue(item)"
            :min="item.min"
            :max="item.max"
            @update:value="(value) => updateSetting(item.key, value)"
          />
          <n-select
            v-else-if="item.type === 'select'"
            class="form-control"
            :value="String(settingValue(item) ?? '')"
            :options="selectOptions(item)"
            @update:value="(value) => updateSetting(item.key, value)"
          />
          <n-input
            v-else
            class="form-control"
            :value="String(settingValue(item) ?? '')"
            :placeholder="item.placeholder"
            @update:value="(value) => updateSetting(item.key, value)"
          />
        </n-form-item>
      </n-form>

      <n-empty v-if="editingSettings.length === 0" description="该插件未声明配置项" />

      <template #footer>
        <n-button @click="settingsVisible = false">关闭</n-button>
      </template>
    </n-modal>
  </div>
</template>

<script setup lang="ts">
import type { SelectOption } from "naive-ui";
import type { PluginAction, PluginInfo, PluginSettingDefinition } from "@/types/plugin";
import { usePluginStore } from "@/stores";
import { storeToRefs } from "pinia";

defineOptions({ name: "PluginManager" });

const store = usePluginStore();
const { list } = storeToRefs(store);

const fileInput = ref<HTMLInputElement | null>(null);
const importing = ref(false);
const importError = ref("");
const importWarning = ref("");
const togglingId = ref("");
const removingId = ref("");

const settingsVisible = ref(false);
const settingsId = ref("");

const editingInfo = computed<PluginInfo | undefined>(() =>
  list.value.find((info) => info.manifest.id === settingsId.value),
);

const editingSettings = computed<PluginSettingDefinition[]>(() => {
  const info = editingInfo.value;
  return info && info.status.state === "ready" ? info.status.settings : [];
});

/**
 * 打开文件选择框
 */
const triggerImport = () => {
  fileInput.value?.click();
};

/**
 * 读取文件文本
 * @param file 文件
 * @returns 文本内容
 */
const readFileText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("读取文件失败"));
    reader.readAsText(file, "utf-8");
  });

/**
 * 处理文件导入
 * @param event 文件选择事件
 */
const handleFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  importError.value = "";
  importWarning.value = "";

  if (!file.name.toLowerCase().endsWith(".js")) {
    importError.value = "请选择 .js 格式的插件文件";
    input.value = "";
    return;
  }

  importing.value = true;
  try {
    const text = await readFileText(file);
    const result = await store.installFromText(text);
    if (!result.ok) {
      importError.value = result.error ?? "插件导入失败";
      window.$message.error(importError.value);
      return;
    }
    const name =
      list.value.find((info) => info.manifest.id === result.id)?.manifest.name ?? result.id;
    if (result.warning) {
      importWarning.value = `插件「${name}」已保存，但加载异常：${result.warning}`;
      window.$message.warning("插件已导入，但加载失败");
    } else {
      window.$message.success(`插件「${name}」导入成功`);
    }
  } catch (error) {
    importError.value = error instanceof Error ? error.message : String(error);
    window.$message.error(importError.value);
  } finally {
    importing.value = false;
    input.value = "";
  }
};

/**
 * 插件状态文本
 * @param info 插件信息
 * @returns 状态
 */
const statusText = (info: PluginInfo): string => {
  if (info.status.state === "error") return "错误";
  return info.enabled ? "已启用" : "未启用";
};

/**
 * 插件状态标签类型
 * @param info 插件信息
 * @returns 标签类型
 */
const statusType = (info: PluginInfo): "default" | "success" | "error" => {
  if (info.status.state === "error") return "error";
  return info.enabled ? "success" : "default";
};

/**
 * 读取音源能力
 * @param info 插件信息
 * @returns 音源能力列表
 */
const sourceEntries = (info: PluginInfo): [string, { name: string; actions: PluginAction[] }][] => {
  return info.status.state === "ready" ? Object.entries(info.status.sources) : [];
};

/**
 * 动作展示文本
 * @param actions 动作列表
 * @returns 展示文本
 */
const actionText = (actions: PluginAction[]): string => {
  const names: Record<PluginAction, string> = {
    musicUrl: "播放",
    musicSearch: "搜索",
    musicLyric: "歌词",
    musicPic: "封面",
  };
  return actions.map((action) => names[action]).join("/");
};

/**
 * 读取插件配置项
 * @param info 插件信息
 * @returns 配置项
 */
const pluginSettings = (info: PluginInfo): PluginSettingDefinition[] =>
  info.status.state === "ready" ? info.status.settings : [];

/**
 * 读取下拉选项
 * @param item 配置项
 * @returns Naive UI 选项
 */
const selectOptions = (item: PluginSettingDefinition): SelectOption[] =>
  (item.options ?? []).map((option) => ({ label: option.label, value: option.value }));

/**
 * 切换插件启用状态
 * @param info 插件信息
 * @param enabled 是否启用
 */
const togglePlugin = async (info: PluginInfo, enabled: boolean) => {
  togglingId.value = info.manifest.id;
  try {
    await store.setEnabled(info.manifest.id, enabled);
    window.$message.success(enabled ? "插件已启用" : "插件已禁用");
  } catch (error) {
    window.$message.error(error instanceof Error ? error.message : String(error));
  } finally {
    togglingId.value = "";
  }
};

/**
 * 删除插件
 * @param id 插件 id
 */
const removePlugin = async (id: string) => {
  removingId.value = id;
  try {
    const result = await store.uninstall(id);
    if (result.ok) window.$message.success("插件已删除");
    else window.$message.error(result.error ?? "删除失败");
  } finally {
    removingId.value = "";
  }
};

/**
 * 打开配置面板
 * @param info 插件信息
 */
const openSettings = (info: PluginInfo) => {
  settingsId.value = info.manifest.id;
  settingsVisible.value = true;
};

/**
 * 读取配置当前值
 * @param item 配置项
 * @returns 当前值
 */
const settingValue = (item: PluginSettingDefinition): unknown => {
  const info = editingInfo.value;
  const value = info?.settingsValues[item.key];
  return value === undefined ? item.default : value;
};

/**
 * 读取数字配置值
 * @param item 配置项
 * @returns 数字或 null
 */
const numberValue = (item: PluginSettingDefinition): number | null => {
  const value = Number(settingValue(item));
  return Number.isFinite(value) ? value : null;
};

/**
 * 保存单个配置项
 * @param key 配置键
 * @param value 配置值
 */
const updateSetting = async (key: string, value: unknown) => {
  if (!settingsId.value) return;
  try {
    await store.setSetting(settingsId.value, key, value);
  } catch (error) {
    window.$message.error(error instanceof Error ? error.message : String(error));
  }
};

onMounted(() => {
  void store.init();
});
</script>

<style scoped lang="scss">
.plugin-manager {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid rgba(128, 128, 128, 0.18);
  border-radius: 12px;
  background-color: var(--surface-container-hex);
}

.toolbar-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.file-input {
  display: none;
}

.builtin {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--qq-surface, rgba(49, 194, 124, 0.06));
  border: 1px solid var(--qq-border, rgba(49, 194, 124, 0.16));
}

.builtin-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.plugin-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

.plugin-card {
  background-color: var(--surface-container-hex) !important;
}

.plugin-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.plugin-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.description {
  display: block;
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.5;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: 8px;
  font-size: 12px;
}

.error-text,
.warning-text {
  display: block;
  margin-top: 10px;
  font-size: 12px;
  word-break: break-word;
}

.source-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}

.actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}

.empty {
  padding: 36px 0;
}

.form-control {
  width: 100%;
}

@media (max-width: 560px) {
  .toolbar {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
