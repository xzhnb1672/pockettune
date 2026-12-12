import { parsePluginManifest } from "./manifest";
import { createPluginRuntime, type PluginRuntime } from "./host";
import * as pluginStorage from "./storage";
import { mapPluginSearchResult, normalizePluginSearchResult } from "./search";
import type {
  PluginAction,
  PluginInfo,
  PluginInstallResult,
  PluginManifest,
  PluginOperationResult,
  PluginResolveLyricArgs,
  PluginResolveLyricResult,
  PluginResolveUrlArgs,
  PluginResolveUrlResult,
  PluginRuntimeStatus,
  PluginSearchArgs,
  PluginSearchResult,
  PluginSearchSource,
  PluginSearchTracksResult,
  PluginSettingDefinition,
  PluginSourceCapability,
} from "@/types/plugin";

/** 插件源码大小上限 */
const MAX_SOURCE_SIZE = 4 * 1024 * 1024;

interface PluginRecord {
  manifest: PluginManifest;
  source: string;
  enabled: boolean;
  settingsValues: Record<string, unknown>;
  sources: Record<string, PluginSourceCapability>;
  settings: PluginSettingDefinition[];
  runtime?: PluginRuntime;
  status: PluginRuntimeStatus;
  installedAt: number;
  updatedAt?: number;
}

/**
 * 格式化异常信息
 * @param error 异常
 * @returns 可读文本
 */
const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * 规范化插件返回的播放地址
 * @param raw 原始返回
 * @returns 地址信息
 */
const normalizeResolveResult = (
  raw: unknown,
): { url: string; quality?: string; expire?: number } | null => {
  if (typeof raw === "string") {
    return raw.trim() ? { url: raw.trim() } : null;
  }
  if (!raw || typeof raw !== "object") return null;
  const result = raw as Record<string, unknown>;
  const url = typeof result.url === "string" ? result.url.trim() : "";
  if (!url) return null;
  return {
    url,
    ...(typeof result.quality === "string" ? { quality: result.quality } : {}),
    ...(Number.isFinite(Number(result.expire)) ? { expire: Number(result.expire) } : {}),
  };
};

/**
 * 规范化插件返回的歌词
 * @param raw 原始返回
 * @returns 歌词信息
 */
export const normalizePluginLyricResult = (
  raw: unknown,
): Omit<PluginResolveLyricResult, "pluginId"> | null => {
  if (typeof raw === "string") {
    const lyric = raw.trim();
    return lyric ? { lyric } : null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const root = raw as Record<string, unknown>;
  const nested = [root.data, root.result].find(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item),
  );
  const record =
    nested && ["lyric", "lrc", "awlyric", "yrc", "qrc", "krc"].some((key) => key in nested)
      ? nested
      : root;
  const pickString = (keys: string[]): string => {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };

  const lyric = pickString(["lyric", "lrc", "content", "text", "awlyric", "yrc", "qrc", "krc"]);
  if (!lyric) return null;
  const trans = pickString(["trans", "tlyric", "translation", "tlrc"]);
  const roma = pickString(["roma", "rlyric", "romalrc", "romanization"]);
  const format = pickString(["format"]);
  return {
    lyric,
    ...(trans ? { trans } : {}),
    ...(roma ? { roma } : {}),
    ...(format ? { format } : {}),
  };
};

/**
 * 检查插件是否可用于指定动作
 * @param record 插件记录
 * @param source 音源
 * @param action 动作
 * @returns 是否可用
 */
const canHandle = (record: PluginRecord, source: string, action: PluginAction): boolean => {
  if (!record.enabled || record.status.state !== "ready" || !record.runtime) return false;
  return record.sources[source]?.actions.includes(action) ?? false;
};

/**
 * 音源插件注册表
 */
class SourcePluginManager {
  private readonly records = new Map<string, PluginRecord>();

  private order: string[] = [];

  private initialized = false;

  private initPromise: Promise<void> | null = null;

  /**
   * 初始化插件宿主
   */
  public init(): Promise<void> {
    if (this.initialized) return Promise.resolve();
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.loadAll()
      .catch((error) => {
        console.error("[plugin] 初始化失败", error);
      })
      .finally(() => {
        this.initialized = true;
        this.initPromise = null;
      });
    return this.initPromise;
  }

  /**
   * 从本地存储加载插件
   */
  private async loadAll(): Promise<void> {
    const ids = await pluginStorage.readPluginIndex();
    this.order = [...ids];
    for (const id of ids) {
      try {
        const [source, enabled, settingsValues, meta] = await Promise.all([
          pluginStorage.readPluginSource(id),
          pluginStorage.readPluginEnabled(id),
          pluginStorage.readPluginSettings(id),
          pluginStorage.readPluginMeta(id),
        ]);
        const parsed = source ? parsePluginManifest(source) : { ok: false, error: "插件源码缺失" };
        const manifest = parsed.manifest ??
          meta?.manifest ?? {
            id,
            name: id,
            version: "0.0.0",
            grant: [],
            apiLevel: 2,
          };
        const now = Date.now();
        const record: PluginRecord = {
          manifest,
          source: source ?? "",
          enabled,
          settingsValues,
          sources: meta?.sources ?? {},
          settings: meta?.settings ?? [],
          status: {
            state: "error",
            error: {
              code: parsed.ok ? "PLUGIN_NOT_LOADED" : "PLUGIN_MANIFEST_INVALID",
              message: parsed.ok
                ? "插件尚未加载"
                : `manifest 解析失败：${parsed.error ?? "未知错误"}`,
            },
          },
          installedAt: meta?.installedAt ?? now,
          ...(meta?.updatedAt ? { updatedAt: meta.updatedAt } : {}),
        };
        this.records.set(id, record);
        if (parsed.ok && source && enabled) {
          await this.loadRuntime(record);
        } else if (parsed.ok && source) {
          // 禁用插件不执行脚本，沿用缓存的注册信息
          record.status = {
            state: "ready",
            sources: record.sources,
            settings: record.settings,
          };
        } else {
          console.warn(
            `[plugin:${id}] ${record.status.state === "error" ? record.status.error.message : "加载失败"}`,
          );
        }
      } catch (error) {
        console.error(`[plugin:${id}] 读取插件失败`, error);
      }
    }
  }

  /**
   * 创建并执行插件运行时
   * @param record 插件记录
   * @returns 是否加载成功
   */
  private async loadRuntime(record: PluginRecord): Promise<boolean> {
    if (!record.source) {
      record.status = {
        state: "error",
        error: { code: "PLUGIN_SOURCE_MISSING", message: "插件源码缺失" },
      };
      return false;
    }
    record.runtime?.dispose();
    try {
      const runtime = createPluginRuntime({
        manifest: record.manifest,
        source: record.source,
        settingsValues: record.settingsValues,
        onRegister: (current) => {
          record.sources = { ...current.sources };
          record.settings = [...current.settings];
        },
      });
      record.runtime = runtime;
      record.sources = { ...runtime.sources };
      record.settings = [...runtime.settings];
      record.settingsValues = { ...record.settingsValues, ...runtime.settingsValues };
      record.status = {
        state: "ready",
        sources: record.sources,
        settings: record.settings,
        ...(runtime.warning ? { warning: runtime.warning } : {}),
      };
      await this.persistMeta(record);
      try {
        await pluginStorage.savePluginSettings(record.manifest.id, record.settingsValues);
      } catch (error) {
        console.warn(`[plugin:${record.manifest.id}] 保存默认配置失败`, error);
      }
      return true;
    } catch (error) {
      const message = errorMessage(error);
      record.runtime = undefined;
      record.status = {
        state: "error",
        error: {
          code: message.includes("API Level") ? "PLUGIN_API_UNSUPPORTED" : "PLUGIN_SCRIPT_ERROR",
          message,
        },
      };
      console.warn(`[plugin:${record.manifest.id}] 加载失败: ${message}`);
      return false;
    }
  }

  /**
   * 保存插件注册信息
   * @param record 插件记录
   */
  private async persistMeta(record: PluginRecord): Promise<void> {
    try {
      await pluginStorage.savePluginMeta(record.manifest.id, {
        manifest: record.manifest,
        sources: record.sources,
        settings: record.settings,
        installedAt: record.installedAt,
        ...(record.updatedAt ? { updatedAt: record.updatedAt } : {}),
      });
    } catch (error) {
      console.warn(`[plugin:${record.manifest.id}] 保存注册信息失败`, error);
    }
  }

  /**
   * 读取插件列表
   * @returns 插件信息
   */
  public list(): PluginInfo[] {
    return this.order
      .map((id) => this.records.get(id))
      .filter((record): record is PluginRecord => record !== undefined)
      .map((record) => this.toInfo(record));
  }

  /**
   * 读取单个插件
   * @param id 插件 id
   * @returns 插件信息
   */
  public get(id: string): PluginInfo | undefined {
    const record = this.records.get(id);
    return record ? this.toInfo(record) : undefined;
  }

  /**
   * 转换插件记录
   * @param record 插件记录
   * @returns 插件信息
   */
  private toInfo(record: PluginRecord): PluginInfo {
    return {
      manifest: { ...record.manifest },
      enabled: record.enabled,
      status: { ...record.status } as PluginRuntimeStatus,
      settingsValues: { ...record.settingsValues },
      installedAt: record.installedAt,
      ...(record.updatedAt ? { updatedAt: record.updatedAt } : {}),
    };
  }

  /**
   * 从文本安装插件
   * @param text 插件源码
   * @returns 安装结果
   */
  public async installFromText(text: string): Promise<PluginInstallResult> {
    await this.init();
    const source = String(text ?? "");
    if (!source.trim()) {
      console.warn("[plugin] 导入失败: 插件内容为空");
      return { ok: false, error: "插件内容为空" };
    }
    if (source.length > MAX_SOURCE_SIZE) {
      console.warn("[plugin] 导入失败: 插件文件过大");
      return { ok: false, error: "插件文件过大，最大支持 4MB" };
    }

    const parsed = parsePluginManifest(source);
    if (!parsed.ok || !parsed.manifest) {
      console.warn(`[plugin] manifest 解析失败: ${parsed.error ?? "未知错误"}`);
      return { ok: false, error: `manifest 解析失败：${parsed.error ?? "未知错误"}` };
    }

    const manifest = parsed.manifest;
    const previous = this.records.get(manifest.id);
    const now = Date.now();
    const record: PluginRecord = {
      manifest,
      source,
      enabled: previous?.enabled ?? false,
      settingsValues: previous?.settingsValues ?? {},
      sources: previous?.sources ?? {},
      settings: previous?.settings ?? [],
      status: {
        state: "error",
        error: { code: "PLUGIN_NOT_LOADED", message: "插件尚未加载" },
      },
      installedAt: previous?.installedAt ?? now,
      ...(previous ? { updatedAt: now } : {}),
    };

    try {
      await pluginStorage.savePluginSource(manifest.id, source);
      await pluginStorage.savePluginEnabled(manifest.id, record.enabled);
      await pluginStorage.savePluginSettings(manifest.id, record.settingsValues);
      await pluginStorage.appendPluginIndex(manifest.id);
    } catch (error) {
      return { ok: false, error: `保存插件失败：${errorMessage(error)}` };
    }

    if (!this.records.has(manifest.id)) {
      this.order.push(manifest.id);
    } else {
      previous?.runtime?.dispose();
    }
    this.records.set(manifest.id, record);

    const loaded = await this.loadRuntime(record);
    await this.persistMeta(record);

    return {
      ok: true,
      id: manifest.id,
      ...(loaded
        ? record.status.state === "ready" && record.status.warning
          ? { warning: record.status.warning }
          : {}
        : {
            warning: record.status.state === "error" ? record.status.error.message : "插件加载失败",
          }),
    };
  }

  /**
   * 卸载插件
   * @param id 插件 id
   * @returns 卸载结果
   */
  public async uninstall(id: string): Promise<PluginOperationResult> {
    await this.init();
    const record = this.records.get(id);
    if (!record) return { ok: false, error: "插件不存在" };
    try {
      await pluginStorage.removePluginData(id);
      record.runtime?.dispose();
      this.records.delete(id);
      this.order = this.order.filter((item) => item !== id);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: `删除插件失败：${errorMessage(error)}` };
    }
  }

  /**
   * 启用或禁用插件
   * @param id 插件 id
   * @param enabled 是否启用
   */
  public async setEnabled(id: string, enabled: boolean): Promise<void> {
    await this.init();
    const record = this.records.get(id);
    if (!record) throw new Error("插件不存在");
    await pluginStorage.savePluginEnabled(id, enabled);
    record.enabled = enabled;
    if (enabled && (!record.runtime || record.status.state === "error")) {
      const loaded = await this.loadRuntime(record);
      if (!loaded && record.status.state === "error") {
        throw new Error(record.status.error.message);
      }
    }
  }

  /**
   * 写入插件配置项
   * @param id 插件 id
   * @param key 配置键
   * @param value 配置值
   */
  public async setSetting(id: string, key: string, value: unknown): Promise<void> {
    await this.init();
    const record = this.records.get(id);
    if (!record) throw new Error("插件不存在");

    const definition = record.settings.find((item) => item.key === key);
    let normalizedValue = value;
    if (definition?.type === "switch") normalizedValue = Boolean(value);
    if (definition?.type === "number") {
      const numberValue = Number(value);
      if (!Number.isFinite(numberValue)) throw new Error(`${definition.label} 必须是数字`);
      normalizedValue = numberValue;
    }
    if (definition?.type === "text" || definition?.type === "select") {
      normalizedValue = String(value ?? "");
    }

    record.settingsValues = { ...record.settingsValues, [key]: normalizedValue };
    await pluginStorage.savePluginSettings(id, record.settingsValues);
    record.runtime?.updateSettings({ [key]: normalizedValue });
  }

  /**
   * 读取插件配置值
   * @param id 插件 id
   * @param key 配置键
   * @returns 配置值
   */
  public getSetting(id: string, key: string): unknown {
    const record = this.records.get(id);
    if (!record) return undefined;
    if (Object.prototype.hasOwnProperty.call(record.settingsValues, key)) {
      return record.settingsValues[key];
    }
    return record.settings.find((item) => item.key === key)?.default;
  }

  /**
   * 解析播放地址
   * @param args 解析参数
   * @returns 首个成功结果
   */
  public async resolveUrl(args: PluginResolveUrlArgs): Promise<PluginResolveUrlResult | null> {
    await this.init();
    const candidates = args.pluginId
      ? [this.records.get(args.pluginId)].filter(
          (record): record is PluginRecord => record !== undefined,
        )
      : this.order
          .map((id) => this.records.get(id))
          .filter((record): record is PluginRecord => record !== undefined);

    const available = candidates.filter((record) => canHandle(record, args.source, "musicUrl"));
    if (args.pluginId && available.length === 0) {
      console.warn(
        `[plugin:${args.pluginId}] 不可用：插件未启用、加载失败或未声明 ${args.source}.musicUrl`,
      );
      return null;
    }

    for (const record of available) {
      if (!record.runtime) continue;
      try {
        const raw = await record.runtime.invoke("musicUrl", {
          source: args.source,
          quality: args.quality,
          musicInfo: args.musicInfo,
        });
        const normalized = normalizeResolveResult(raw);
        if (!normalized) throw new Error("插件返回的播放地址为空");
        return { pluginId: record.manifest.id, ...normalized };
      } catch (error) {
        console.warn(`[plugin:${record.manifest.id}] musicUrl 解析失败: ${errorMessage(error)}`);
      }
    }
    return null;
  }

  /**
   * 解析歌词
   * @param args 解析参数
   * @returns 首个成功结果
   */
  public async resolveLyric(
    args: PluginResolveLyricArgs,
  ): Promise<PluginResolveLyricResult | null> {
    await this.init();
    const candidates = args.pluginId
      ? [this.records.get(args.pluginId)].filter(
          (record): record is PluginRecord => record !== undefined,
        )
      : this.order
          .map((id) => this.records.get(id))
          .filter((record): record is PluginRecord => record !== undefined);

    const available = candidates.filter((record) => canHandle(record, args.source, "musicLyric"));
    if (args.pluginId && available.length === 0) {
      console.warn(
        `[plugin:${args.pluginId}] 不可用：插件未启用、加载失败或未声明 ${args.source}.musicLyric`,
      );
      return null;
    }

    for (const record of available) {
      if (!record.runtime) continue;
      try {
        const raw = await record.runtime.invoke("musicLyric", {
          source: args.source,
          musicInfo: args.musicInfo,
        });
        const normalized = normalizePluginLyricResult(raw);
        if (!normalized) throw new Error("插件返回的歌词为空");
        return { pluginId: record.manifest.id, ...normalized };
      } catch (error) {
        console.warn(`[plugin:${record.manifest.id}] musicLyric 解析失败: ${errorMessage(error)}`);
      }
    }
    return null;
  }

  /**
   * 搜索插件音源
   * @param args 搜索参数
   * @returns 原始搜索结果
   */
  public async search(args: PluginSearchArgs): Promise<PluginSearchResult> {
    await this.init();
    const page = Math.max(1, Math.floor(Number(args.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(args.limit) || 50)));
    const candidates = args.pluginId
      ? [this.records.get(args.pluginId)].filter(
          (record): record is PluginRecord => record !== undefined,
        )
      : this.order
          .map((id) => this.records.get(id))
          .filter((record): record is PluginRecord => record !== undefined);
    const record = candidates.find((item) => canHandle(item, args.source, "musicSearch"));
    if (!record?.runtime) {
      throw new Error(`未找到可用的插件搜索来源：${args.source}`);
    }

    try {
      const raw = await record.runtime.invoke("musicSearch", {
        source: args.source,
        keyword: args.keyword,
        page,
        limit,
      });
      return normalizePluginSearchResult(raw, args.source, page, limit);
    } catch (error) {
      const message = errorMessage(error);
      console.warn(`[plugin:${record.manifest.id}] musicSearch 失败: ${message}`);
      throw new Error(`插件 ${record.manifest.name} 搜索失败：${message}`);
    }
  }

  /**
   * 搜索并转换成歌曲列表
   * @param args 搜索参数
   * @returns 歌曲列表
   */
  public async searchTracks(args: PluginSearchArgs): Promise<PluginSearchTracksResult> {
    const result = await this.search(args);
    const record = args.pluginId
      ? this.records.get(args.pluginId)
      : this.order
          .map((id) => this.records.get(id))
          .find(
            (item): item is PluginRecord => !!item && canHandle(item, args.source, "musicSearch"),
          );
    return mapPluginSearchResult(result, {
      pluginId: args.pluginId ?? record?.manifest.id ?? "",
      pluginName: record?.manifest.name ?? "",
      source: args.source,
      keyword: args.keyword,
      page: Math.max(1, Math.floor(Number(args.page) || 1)),
      limit: Math.min(100, Math.max(1, Math.floor(Number(args.limit) || 50))),
    });
  }

  /**
   * 读取可用的插件搜索来源
   * @returns 搜索来源选项
   */
  public searchSources(): PluginSearchSource[] {
    const sources = this.order.flatMap((id) => {
      const record = this.records.get(id);
      if (!record?.enabled || record.status.state !== "ready" || !record.runtime) return [];
      return Object.entries(record.sources)
        .filter(([, capability]) => capability.actions.includes("musicSearch"))
        .map(([source, capability]) => {
          const baseLabel =
            capability.name === record.manifest.name
              ? capability.name
              : `${record.manifest.name} · ${capability.name}`;
          return {
            pluginId: record.manifest.id,
            pluginName: record.manifest.name,
            source,
            label: baseLabel,
          };
        });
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
  }
}

export const PluginManager = new SourcePluginManager();

/**
 * 初始化插件宿主
 */
export const initializePluginHost = async (): Promise<void> => {
  await PluginManager.init();
};

export { parsePluginManifest } from "./manifest";
export { pluginRequest } from "./request";
export {
  buildPluginMusicInfoFromSong,
  getPluginSourceForTrack,
  getPluginSongMeta,
  mapPluginSearchResult,
  normalizePluginSearchResult,
} from "./search";
export { toAppQuality, toPluginQuality } from "./quality";
export type { PluginRuntime } from "./host";
