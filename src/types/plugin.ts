import type { SongType } from "@/types/main";

/** 插件音源平台标识 */
export type PluginSourceKey = "wy" | "tx" | "kg";

/** 插件支持的动作 */
export type PluginAction = "musicUrl" | "musicSearch" | "musicLyric" | "musicPic";

/** 插件音质档位 */
export type PluginQuality = "lq" | "sq" | "hq" | "lossless" | "hi-res";

/** 插件头注释 manifest */
export interface PluginManifest {
  /** 插件唯一标识 */
  id: string;
  /** 插件显示名 */
  name: string;
  /** 版本号 */
  version: string;
  /** 说明 */
  description?: string;
  /** 作者 */
  author?: string;
  /** 主页 */
  homepage?: string;
  /** 权限声明 */
  grant: string[];
  /** 宿主 API 级别 */
  apiLevel: number;
  /** 插件类型 */
  type?: string;
  /** 更新地址 */
  updateUrl?: string;
  /** 更新说明 */
  changelog?: string;
}

/** 单个平台的音源能力声明 */
export interface PluginSourceCapability {
  name: string;
  actions: PluginAction[];
  qualities?: PluginQuality[];
}

/** 插件配置项类型 */
export type PluginSettingType = "text" | "switch" | "select" | "number";

/** 插件配置项下拉选项 */
export interface PluginSettingOption {
  label: string;
  value: string;
}

/** 插件注册的配置项 */
export interface PluginSettingDefinition {
  key: string;
  type: PluginSettingType;
  label: string;
  description?: string;
  default?: string | number | boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  options?: PluginSettingOption[];
}

/** 插件运行状态 */
export type PluginRuntimeStatus =
  | {
      state: "ready";
      sources: Record<string, PluginSourceCapability>;
      settings: PluginSettingDefinition[];
      warning?: string;
    }
  | {
      state: "error";
      error: {
        code: string;
        message: string;
      };
    };

/** 渲染端看到的插件信息 */
export interface PluginInfo {
  manifest: PluginManifest;
  enabled: boolean;
  status: PluginRuntimeStatus;
  settingsValues: Record<string, unknown>;
  installedAt: number;
  updatedAt?: number;
}

/** 插件解析请求中的歌曲信息 */
export interface PluginMusicInfo {
  id: string | number;
  songmid?: string | number;
  songId?: string | number;
  name: string;
  singer: string;
  source: string;
  interval?: string | null;
  img?: string | null;
  albumId?: string | number;
  albumName?: string;
  hash?: string;
  meta?: Record<string, unknown>;
  [key: string]: unknown;
}

/** 插件歌曲附带的来源信息 */
export interface PluginTrackMeta {
  pluginId: string;
  pluginSource: string;
  musicInfo: PluginMusicInfo;
}

/** 插件搜索结果转成的歌曲 */
export type PluginSong = Omit<SongType, "source"> &
  PluginTrackMeta & {
    source: "plugin";
  };

/** 插件解析播放地址参数 */
export interface PluginResolveUrlArgs {
  pluginId?: string;
  source: string;
  quality?: PluginQuality;
  musicInfo: PluginMusicInfo;
}

/** 插件解析播放地址结果 */
export interface PluginResolveUrlResult {
  pluginId: string;
  url: string;
  quality?: string;
  expire?: number;
}

/** 插件解析歌词参数 */
export interface PluginResolveLyricArgs {
  pluginId?: string;
  source: string;
  musicInfo: PluginMusicInfo;
}

/** 插件解析歌词结果 */
export interface PluginResolveLyricResult {
  pluginId: string;
  lyric: string;
  trans?: string;
  roma?: string;
  format?: string;
}

/** 插件搜索参数 */
export interface PluginSearchArgs {
  pluginId?: string;
  source: string;
  keyword: string;
  page?: number;
  limit?: number;
}

/** 插件搜索原始条目 */
export interface PluginSearchItem {
  id: string | number;
  name: string;
  songmid?: string | number;
  mid?: string | number;
  songId?: string | number;
  hash?: string;
  artists?: string[] | string;
  artist?: string;
  singer?: string;
  album?: string;
  albumId?: string | number;
  albumName?: string;
  durationMs?: number;
  duration?: number;
  cover?: string;
  picUrl?: string;
  albumCover?: string;
  img?: string;
  source?: string;
  [key: string]: unknown;
}

/** 插件搜索原始结果 */
export interface PluginSearchResult {
  items: PluginSearchItem[];
  total: number;
  hasMore: boolean;
}

/** 插件搜索转成的歌曲列表 */
export interface PluginSearchTracksResult {
  items: SongType[];
  total: number;
  hasMore: boolean;
}

/** 搜索来源选项 */
export interface PluginSearchSource {
  pluginId: string;
  pluginName: string;
  source: string;
  label: string;
}

/** 插件安装结果 */
export interface PluginInstallResult {
  ok: boolean;
  id?: string;
  error?: string;
  warning?: string;
}

/** 插件通用操作结果 */
export interface PluginOperationResult {
  ok: boolean;
  error?: string;
}

/** 插件 manifest 解析结果 */
export interface PluginManifestParseResult {
  ok: boolean;
  manifest?: PluginManifest;
  error?: string;
}

/** 插件发起的请求参数 */
export interface PluginRequestOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | ArrayBuffer | Uint8Array | Record<string, unknown>;
  responseType?: "text" | "json" | "arraybuffer" | "blob";
  timeout?: number;
  redirect?: RequestRedirect;
}

/** 插件请求返回结构 */
export interface PluginRequestResult {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  url?: string;
}

/** 插件动作处理器 */
export type PluginEventHandler = (payload: any) => unknown | Promise<unknown>;
