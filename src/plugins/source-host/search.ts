import type { MetaData, SongType } from "@/types/main";
import type {
  PluginMusicInfo,
  PluginSearchItem,
  PluginSearchResult,
  PluginSearchTracksResult,
  PluginSong,
  PluginTrackMeta,
} from "@/types/plugin";

/** 搜索结果映射上下文 */
export interface PluginSearchContext {
  pluginId: string;
  pluginName: string;
  source: string;
  keyword: string;
  page: number;
  limit: number;
}

/**
 * 生成稳定的数值 id
 * @param value 原始标识
 * @returns 32 位无符号整数
 */
const stableHash = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const result = hash >>> 0;
  return result === 0 ? 1 : result;
};

/**
 * 格式化时长
 * @param durationMs 毫秒时长
 * @returns mm:ss
 */
const formatInterval = (durationMs: number): string | null => {
  if (!durationMs || durationMs <= 0) return null;
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60)
    .toString()
    .padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
};

/**
 * 拆分歌手文本
 * @param value 歌手文本
 * @returns 歌手名列表
 */
const splitArtists = (value: string): string[] =>
  value
    .split(/\s*[/、&,]\s*/)
    .map((name) => name.trim())
    .filter(Boolean);

/**
 * 提取歌手列表
 * @param item 搜索条目
 * @returns 歌手名列表
 */
const extractArtists = (item: PluginSearchItem): string[] => {
  if (Array.isArray(item.artists)) {
    return item.artists.map((name) => String(name).trim()).filter(Boolean);
  }
  if (typeof item.artists === "string") return splitArtists(item.artists);
  if (Array.isArray(item.singer)) {
    return item.singer.map((name) => String(name).trim()).filter(Boolean);
  }
  if (typeof item.singer === "string") return splitArtists(item.singer);
  if (typeof item.artist === "string") return splitArtists(item.artist);
  return [];
};

/**
 * 提取专辑名
 * @param item 搜索条目
 * @returns 专辑名
 */
const extractAlbumName = (item: PluginSearchItem): string => {
  if (typeof item.album === "string") return item.album;
  if (item.album && typeof item.album === "object") {
    const raw = item.album as Record<string, unknown>;
    return String(raw.name ?? raw.title ?? "");
  }
  return String(item.albumName ?? "");
};

/**
 * 提取专辑 id
 * @param item 搜索条目
 * @returns 专辑 id
 */
const extractAlbumId = (item: PluginSearchItem): string => {
  if (item.albumId !== undefined && item.albumId !== null) return String(item.albumId);
  if (item.album && typeof item.album === "object") {
    const raw = item.album as Record<string, unknown>;
    if (raw.id !== undefined && raw.id !== null) return String(raw.id);
  }
  return "";
};

/**
 * 提取封面地址
 * @param item 搜索条目
 * @returns 封面地址
 */
const extractCover = (item: PluginSearchItem): string => {
  const cover = item.cover ?? item.picUrl ?? item.albumCover ?? item.img;
  return typeof cover === "string" ? cover : "";
};

/**
 * 提取时长
 * @param item 搜索条目
 * @returns 毫秒时长
 */
const extractDurationMs = (item: PluginSearchItem): number => {
  const explicit = Number(item.durationMs);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const value = Number(item.duration);
  if (!Number.isFinite(value) || value <= 0) return 0;
  // 小于 10 小时的值按秒处理
  return value < 36000 ? value * 1000 : value;
};

/**
 * 由现有歌曲构造插件 musicInfo
 * @param song 歌曲
 * @param source 插件音源标识
 * @returns musicInfo
 */
export const buildPluginMusicInfoFromSong = (song: SongType, source: string): PluginMusicInfo => {
  const artists = Array.isArray(song.artists)
    ? song.artists.map((artist) => artist.name).join("/")
    : String(song.artists ?? "");
  const albumName = typeof song.album === "string" ? song.album : String(song.album?.name ?? "");
  const albumId = song.albumId ?? (typeof song.album === "string" ? "" : (song.album?.id ?? ""));
  const albumIdText = String(albumId ?? "");
  const durationMs = Number(song.duration) || 0;
  const songId = String(song.id);
  const songmid = song.songmid || songId;
  const hash = song.hash || "";
  return {
    id: song.id,
    songmid,
    songId: song.id,
    name: song.name,
    singer: artists,
    source,
    interval: formatInterval(durationMs),
    img: song.cover ?? null,
    albumId: albumIdText,
    albumName,
    ...(hash ? { hash } : {}),
    meta: {
      songId: song.id,
      songmid,
      albumName,
      albumId: albumIdText,
      albumMid: song.albumMid ?? "",
      mediaMid: song.mediaMid ?? "",
      picUrl: song.cover ?? null,
      ...(hash ? { hash } : {}),
    },
  };
};

/**
 * 映射歌曲来源到插件音源
 * @param song 歌曲
 * @returns 插件音源标识
 */
export const getPluginSourceForTrack = (song: SongType): string | undefined => {
  if (song.source === "qqmusic") return "tx";
  if (song.source === "kugou") return "kg";
  if (!song.source || song.source === "netease") return "wy";
  return undefined;
};

/**
 * 读取插件歌曲的来源信息
 * @param song 歌曲
 * @returns 来源信息
 */
export const getPluginSongMeta = (song: SongType): PluginTrackMeta | undefined => {
  const raw = song as unknown as Partial<PluginTrackMeta> & { source?: unknown };
  if (raw.source !== "plugin") return undefined;
  if (!raw.pluginId || !raw.pluginSource || !raw.musicInfo) return undefined;
  return {
    pluginId: raw.pluginId,
    pluginSource: raw.pluginSource,
    musicInfo: raw.musicInfo,
  };
};

/**
 * 把插件搜索结果转成歌曲
 * @param item 搜索条目
 * @param context 映射上下文
 * @returns 歌曲
 */
const toPluginSong = (item: PluginSearchItem, context: PluginSearchContext): SongType => {
  const artists = extractArtists(item);
  const name = String(item.name ?? "").trim();
  const albumName = extractAlbumName(item);
  const albumId = extractAlbumId(item);
  const cover = extractCover(item);
  const durationMs = extractDurationMs(item);
  const sourceId = String(item.id ?? item.songmid ?? item.mid ?? item.hash ?? "");
  const interval = formatInterval(durationMs);
  const hash =
    typeof item.hash === "string" && item.hash
      ? item.hash
      : context.source === "kg"
        ? sourceId
        : undefined;

  const musicInfo: PluginMusicInfo = {
    ...item,
    id: item.id,
    songmid: item.songmid ?? item.mid ?? item.id,
    songId: item.songId ?? item.id,
    name,
    singer: artists.join("/"),
    source: context.source,
    interval,
    img: cover || null,
    albumId,
    albumName,
    ...(hash ? { hash } : {}),
    meta: {
      ...item,
      songId: item.songId ?? item.id,
      albumName,
      albumId,
      picUrl: cover || null,
      ...(hash ? { hash } : {}),
    },
  };

  const artistList: MetaData[] = artists.length
    ? artists.map((artist) => ({ id: 0, name: artist }))
    : [{ id: 0, name: "未知歌手" }];

  const song: PluginSong = {
    id: stableHash(`${context.pluginId}:${context.source}:${sourceId}`),
    name: name || "未知歌曲",
    artists: artistList,
    album: {
      id: Number(albumId) || 0,
      name: albumName || "未知专辑",
      cover,
    },
    cover,
    duration: durationMs,
    free: 0,
    mv: null,
    type: "song",
    source: "plugin",
    pluginId: context.pluginId,
    pluginSource: context.source,
    musicInfo,
  };

  return song as unknown as SongType;
};

/**
 * 把插件搜索结果转成歌曲列表
 * @param result 插件搜索结果
 * @param context 映射上下文
 * @returns 歌曲列表
 */
export const mapPluginSearchResult = (
  result: PluginSearchResult,
  context: PluginSearchContext,
): PluginSearchTracksResult => {
  const items = result.items
    .filter((item) => item && item.id !== undefined && item.id !== null)
    .map((item) => toPluginSong(item, context));
  return {
    items,
    total: result.total,
    hasMore: result.hasMore,
  };
};

/**
 * 规范化插件返回的搜索结果
 * @param raw 原始结果
 * @param source 音源标识
 * @param page 页码
 * @param limit 每页数量
 * @returns 标准搜索结果
 */
export const normalizePluginSearchResult = (
  raw: unknown,
  source: string,
  page: number,
  limit: number,
): PluginSearchResult => {
  const rawRecord =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : undefined;
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(rawRecord?.items)
      ? rawRecord.items
      : Array.isArray(rawRecord?.list)
        ? rawRecord.list
        : [];

  const items = list
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const rawItem = item as Record<string, unknown>;
      const id = rawItem.id ?? rawItem.songmid ?? rawItem.mid ?? rawItem.hash;
      const name = String(rawItem.name ?? rawItem.title ?? "").trim();
      if (id === undefined || id === null || !name) return null;
      return {
        ...rawItem,
        id: id as string | number,
        name,
        source: String(rawItem.source ?? source),
      } as PluginSearchItem;
    })
    .filter((item): item is PluginSearchItem => item !== null);

  const totalValue = Number(rawRecord?.total);
  const total = Number.isFinite(totalValue) && totalValue >= 0 ? totalValue : items.length;
  const hasMore =
    typeof rawRecord?.hasMore === "boolean"
      ? rawRecord.hasMore
      : Number.isFinite(totalValue)
        ? totalValue > page * limit
        : items.length >= limit;

  return { items, total, hasMore };
};
