import localforage from "localforage";
import type {
  PluginManifest,
  PluginSettingDefinition,
  PluginSourceCapability,
} from "@/types/plugin";

/** 存储命名空间 */
const STORAGE_NAME = "splayer.plugins";
const KEY_PREFIX = "splayer.plugins";
const INDEX_KEY = `${KEY_PREFIX}.index`;

/** 插件注册信息缓存 */
export interface StoredPluginMeta {
  manifest: PluginManifest;
  sources: Record<string, PluginSourceCapability>;
  settings: PluginSettingDefinition[];
  installedAt: number;
  updatedAt?: number;
}

let database: ReturnType<typeof localforage.createInstance> | null = null;

/**
 * 延迟创建 localforage 实例
 * @returns 插件数据库
 */
const getDatabase = (): ReturnType<typeof localforage.createInstance> => {
  if (!database) {
    database = localforage.createInstance({
      name: STORAGE_NAME,
      storeName: "plugins",
      description: "SPlayer 音源插件数据",
    });
  }
  return database;
};

const sourceKey = (id: string): string => `${KEY_PREFIX}.source.${id}`;
const enabledKey = (id: string): string => `${KEY_PREFIX}.enabled.${id}`;
const settingsKey = (id: string): string => `${KEY_PREFIX}.settings.${id}`;
const metaKey = (id: string): string => `${KEY_PREFIX}.meta.${id}`;

/**
 * 读取插件顺序索引
 * @returns 插件 id 列表
 */
export const readPluginIndex = async (): Promise<string[]> => {
  const value = await getDatabase().getItem<string[]>(INDEX_KEY);
  if (!Array.isArray(value)) return [];
  return value.filter((id) => typeof id === "string" && id.length > 0);
};

/**
 * 写入插件顺序索引
 * @param ids 插件 id 列表
 */
export const writePluginIndex = async (ids: string[]): Promise<void> => {
  await getDatabase().setItem(INDEX_KEY, ids);
};

/**
 * 把插件追加到索引末尾
 * @param id 插件 id
 */
export const appendPluginIndex = async (id: string): Promise<void> => {
  const ids = await readPluginIndex();
  if (ids.includes(id)) return;
  ids.push(id);
  await writePluginIndex(ids);
};

/**
 * 从索引移除插件
 * @param id 插件 id
 */
export const removePluginFromIndex = async (id: string): Promise<void> => {
  const ids = await readPluginIndex();
  await writePluginIndex(ids.filter((item) => item !== id));
};

/**
 * 读取插件源码
 * @param id 插件 id
 * @returns 插件源码
 */
export const readPluginSource = async (id: string): Promise<string | null> => {
  const value = await getDatabase().getItem<string>(sourceKey(id));
  return typeof value === "string" ? value : null;
};

/**
 * 保存插件源码
 * @param id 插件 id
 * @param source 插件源码
 */
export const savePluginSource = async (id: string, source: string): Promise<void> => {
  await getDatabase().setItem(sourceKey(id), source);
};

/**
 * 读取插件启用状态
 * @param id 插件 id
 * @returns 是否启用
 */
export const readPluginEnabled = async (id: string): Promise<boolean> => {
  const value = await getDatabase().getItem<boolean>(enabledKey(id));
  return value === true;
};

/**
 * 保存插件启用状态
 * @param id 插件 id
 * @param enabled 是否启用
 */
export const savePluginEnabled = async (id: string, enabled: boolean): Promise<void> => {
  await getDatabase().setItem(enabledKey(id), enabled);
};

/**
 * 读取插件配置值
 * @param id 插件 id
 * @returns 配置值
 */
export const readPluginSettings = async (id: string): Promise<Record<string, unknown>> => {
  const value = await getDatabase().getItem<Record<string, unknown>>(settingsKey(id));
  return value && typeof value === "object" ? value : {};
};

/**
 * 保存插件配置值
 * @param id 插件 id
 * @param values 配置值
 */
export const savePluginSettings = async (
  id: string,
  values: Record<string, unknown>,
): Promise<void> => {
  await getDatabase().setItem(settingsKey(id), values);
};

/**
 * 读取插件注册信息
 * @param id 插件 id
 * @returns 注册信息
 */
export const readPluginMeta = async (id: string): Promise<StoredPluginMeta | null> => {
  const value = await getDatabase().getItem<StoredPluginMeta>(metaKey(id));
  if (!value || typeof value !== "object" || !value.manifest) return null;
  return value;
};

/**
 * 保存插件注册信息
 * @param id 插件 id
 * @param meta 注册信息
 */
export const savePluginMeta = async (id: string, meta: StoredPluginMeta): Promise<void> => {
  await getDatabase().setItem(metaKey(id), meta);
};

/**
 * 删除插件全部持久化数据
 * @param id 插件 id
 */
export const removePluginData = async (id: string): Promise<void> => {
  const db = getDatabase();
  await Promise.all([
    db.removeItem(sourceKey(id)),
    db.removeItem(enabledKey(id)),
    db.removeItem(settingsKey(id)),
    db.removeItem(metaKey(id)),
  ]);
  await removePluginFromIndex(id);
};
