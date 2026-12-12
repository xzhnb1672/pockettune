import { QualityType } from "@/types/main";
import type { ArtistType, CoverSize, CoverType, MetaData, SongType } from "@/types/main";
import { platformRequest } from "./http";
import {
  cleanText,
  createSearchResult,
  dateToTimestamp,
  secureUrl,
  stableNumericId,
  toArtistMetaList,
  type PlatformSearchResult,
  type PlatformSongUrl,
} from "./types";

const QQ_SEARCH_URL = "https://c.y.qq.com/soso/fcgi-bin/client_search_cp";
const QQ_API_URL = "https://u.y.qq.com/cgi-bin/musicu.fcg";
const QQ_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "User-Agent": "QQMusic 14090008(android 15)",
  Referer: "https://y.qq.com",
  Origin: "https://y.qq.com",
};

const QQ_COMMON = {
  ct: 11,
  cv: 14090008,
  v: 14090008,
  chid: "10003505",
  os_ver: "15",
  phonetype: "24122RKC7C",
  tmeAppID: "qqmusic",
  nettype: "NETWORK_WIFI",
  udid: "0",
  OpenUDID: "0",
  QIMEI36: "0",
  uin: "0",
};

interface QQSearchSong {
  songid?: number;
  songmid?: string;
  songname?: string;
  singer?: Array<{ id?: number; mid?: string; name?: string }>;
  albumid?: number;
  albummid?: string;
  albumname?: string;
  interval?: number;
  strMediaMid?: string;
  media_mid?: string;
  pay?: { payplay?: number; payalbum?: number; pay_play?: number };
}

interface QQSearchAlbum {
  albumID?: number;
  albumMID?: string;
  albumName?: string;
  albumPic?: string;
  singerName?: string;
  singer_list?: Array<{ id?: number; mid?: string; name?: string }>;
  song_count?: number;
  publicTime?: string;
}

interface QQSearchArtist {
  singerID?: number;
  singerMID?: string;
  singerName?: string;
  singerPic?: string;
  albumNum?: number;
  songNum?: number;
  mvNum?: number;
}

interface QQSearchPlaylist {
  dissid?: string;
  dissname?: string;
  logo?: string;
  layer_url?: string;
  songnum?: number;
  listennum?: number;
  nickname?: string;
  createtime?: string;
}

interface QQSearchBlock<T> {
  list?: T[];
  totalnum?: number;
  curnum?: number;
  curpage?: number;
}

interface QQSearchResponse {
  code?: number;
  data?: {
    song?: QQSearchBlock<QQSearchSong>;
    album?: QQSearchBlock<QQSearchAlbum>;
    singer?: QQSearchBlock<QQSearchArtist>;
  };
}

interface QQSignedSearchResponse {
  code?: number;
  request?: {
    code?: number;
    data?: {
      body?: {
        item_songlist?: QQSearchPlaylist[];
      };
      meta?: { sum?: number };
    };
  };
}

interface QQVkeyResponse {
  code?: number;
  req_0?: {
    code?: number;
    data?: {
      sip?: string[];
      midurlinfo?: Array<{
        filename?: string;
        purl?: string;
        result?: number;
      }>;
    };
  };
}

interface QQStreamCandidate {
  prefix: string;
  extension: string;
  quality: QualityType;
  level: string;
}

const QQ_STREAM_CANDIDATES: QQStreamCandidate[] = [
  { prefix: "AI00", extension: ".flac", quality: QualityType.HiRes, level: "hires" },
  { prefix: "F000", extension: ".flac", quality: QualityType.SQ, level: "lossless" },
  { prefix: "M800", extension: ".mp3", quality: QualityType.HQ, level: "exhigh" },
  { prefix: "M500", extension: ".mp3", quality: QualityType.MQ, level: "higher" },
  { prefix: "C400", extension: ".m4a", quality: QualityType.LQ, level: "standard" },
];

/**
 * 生成 QQ 音乐专辑封面
 * @param mid 专辑 mid
 * @param size 尺寸
 * @returns 封面地址
 */
export const qqAlbumCover = (mid: string, size = 300): string => {
  if (!mid) return "";
  const url = `https://y.gtimg.cn/music/photo_new/T002R${size}x${size}M000${mid}.jpg`;
  // Web 开发预览：图片同样经同源代理，避免因 canvas 取色需要的 CORS 导致黑封面
  return import.meta.env.DEV ? `/devproxy/qq-img/music/photo_new/T002R${size}x${size}M000${mid}.jpg` : url;
};

/**
 * 生成 QQ 音乐歌手封面
 * @param mid 歌手 mid
 * @param size 尺寸
 * @returns 封面地址
 */
export const qqArtistCover = (mid: string, size = 300): string => {
  if (!mid) return "";
  return import.meta.env.DEV
    ? `/devproxy/qq-img/music/photo_new/T001R${size}x${size}M000${mid}.jpg`
    : `https://y.gtimg.cn/music/photo_new/T001R${size}x${size}M000${mid}.jpg`;
};

/**
 * 生成 QQ 音乐封面尺寸
 * @param mid 专辑 mid
 * @param cover 备用封面
 * @returns 封面尺寸
 */
const createQQCoverSize = (mid: string | undefined, cover: string): CoverSize => ({
  // QQ 音乐 CDN 已不再提供 100x100，最小可用尺寸为 150
  s: mid ? qqAlbumCover(mid, 150) : cover,
  m: mid ? qqAlbumCover(mid, 300) : cover,
  l: mid ? qqAlbumCover(mid, 500) : cover,
  xl: mid ? qqAlbumCover(mid, 800) : cover,
});

/**
 * 格式化 QQ 音乐歌手
 * @param singers 上游歌手
 * @param fallback 备用歌手名
 * @returns 歌手元信息
 */
const formatQQArtists = (
  singers: Array<{ id?: number; mid?: string; name?: string }> | undefined,
  fallback?: string,
): MetaData[] | string => {
  if (singers?.length) {
    return singers
      .map((singer) => ({
        id: singer.id ?? stableNumericId(singer.mid ?? singer.name ?? ""),
        name: cleanText(singer.name),
        cover: singer.mid ? qqArtistCover(singer.mid, 300) : undefined,
      }))
      .filter((singer) => singer.name);
  }
  return cleanText(fallback);
};

/**
 * 转换 QQ 音乐搜索歌曲
 * @param item 上游歌曲
 * @returns 歌曲
 */
const toQQMusicSong = (item: QQSearchSong): SongType => {
  const songmid = item.songmid ?? "";
  const albumMid = item.albummid ?? "";
  const cover = qqAlbumCover(albumMid, 300);
  const duration = Number(item.interval ?? 0) * 1000;
  return {
    id: item.songid || stableNumericId(songmid),
    name: cleanText(item.songname),
    artists: formatQQArtists(item.singer),
    album: {
      id: Number(item.albumid ?? 0),
      name: cleanText(item.albumname),
      cover,
    },
    cover,
    coverSize: createQQCoverSize(albumMid, cover),
    duration,
    free: item.pay?.payplay === 1 || item.pay?.pay_play === 1 ? 1 : 0,
    mv: null,
    type: "song",
    source: "qqmusic",
    songmid,
    mediaMid: item.strMediaMid || item.media_mid || "",
    albumMid,
    albumId: item.albumid,
  };
};

/**
 * 转换 QQ 音乐搜索专辑
 * @param item 上游专辑
 * @returns 专辑封面项
 */
const toQQMusicAlbum = (item: QQSearchAlbum): CoverType => {
  const mid = item.albumMID ?? "";
  const cover = mid ? qqAlbumCover(mid, 300) : secureUrl(item.albumPic);
  const artists = item.singer_list?.length
    ? toArtistMetaList(item.singer_list.map((singer) => cleanText(singer.name)).filter(Boolean))
    : cleanText(item.singerName);
  return {
    id: mid || item.albumID || stableNumericId(item.albumName ?? ""),
    name: cleanText(item.albumName),
    cover,
    coverSize: createQQCoverSize(mid, cover),
    artists,
    count: Number(item.song_count ?? 0),
    createTime: dateToTimestamp(item.publicTime),
  };
};

/**
 * 转换 QQ 音乐搜索歌手
 * @param item 上游歌手
 * @returns 歌手
 */
const toQQMusicArtist = (item: QQSearchArtist): ArtistType => {
  const mid = item.singerMID ?? "";
  const cover = mid ? qqArtistCover(mid, 300) : secureUrl(item.singerPic);
  return {
    id: item.singerID || stableNumericId(mid || item.singerName || ""),
    name: cleanText(item.singerName),
    cover,
    coverSize: {
      s: mid ? qqArtistCover(mid, 150) : cover,
      m: mid ? qqArtistCover(mid, 300) : cover,
      l: mid ? qqArtistCover(mid, 500) : cover,
      xl: mid ? qqArtistCover(mid, 800) : cover,
    },
    albumSize: Number(item.albumNum ?? 0),
    musicSize: Number(item.songNum ?? 0),
    mvSize: Number(item.mvNum ?? 0),
  };
};

/**
 * 转换 QQ 音乐搜索歌单
 * @param item 上游歌单
 * @returns 歌单封面项
 */
const toQQMusicPlaylist = (item: QQSearchPlaylist): CoverType => {
  const cover = secureUrl(item.logo || item.layer_url);
  const creator = cleanText(item.nickname);
  return {
    id: String(item.dissid ?? ""),
    name: cleanText(item.dissname),
    cover,
    coverSize: { s: cover, m: cover, l: cover, xl: cover },
    creator: { id: 0, name: creator, avatarUrl: "" },
    count: Number(item.songnum ?? 0),
    playCount: Number(item.listennum ?? 0),
    createTime: dateToTimestamp(item.createtime),
  };
};

/**
 * 请求 QQ 音乐旧版搜索接口
 * @param keywords 关键词
 * @param type 搜索类型
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 旧版搜索结果
 */
const requestQQSearch = async (
  keywords: string,
  type: number,
  offset: number,
  limit: number,
): Promise<QQSearchResponse> => {
  const pageSize = Math.min(30, Math.max(1, limit));
  const page = Math.floor(offset / pageSize) + 1;
  return platformRequest<QQSearchResponse>(QQ_SEARCH_URL, {
    query: {
      p: page,
      n: pageSize,
      w: keywords,
      format: "json",
      t: type,
    },
    headers: {
      Referer: "https://y.qq.com/",
      "User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36",
    },
    timeout: 20000,
  });
};

/**
 * SHA1 十六进制
 * @param value 文本
 * @returns 哈希
 */
const sha1Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

/**
 * 生成 QQ 音乐签名
 * @param payload 请求体
 * @returns zzc 签名
 */
const signQQPayload = async (payload: string): Promise<string> => {
  const hash = await sha1Hex(payload);
  const prefix = [23, 14, 6, 36, 16, 7, 19].map((index) => hash[index]).join("");
  const suffix = [16, 1, 32, 12, 19, 27, 8, 5].map((index) => hash[index]).join("");
  const mask = [
    89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179,
  ];
  const middle = btoa(
    Array.from(mask, (value, index) =>
      String.fromCharCode(value ^ Number.parseInt(hash.slice(index * 2, index * 2 + 2), 16)),
    ).join(""),
  ).replace(/[/+=]/g, "");
  return `zzc${prefix}${middle}${suffix}`.toLowerCase();
};

/**
 * 生成 QQ 音乐移动端搜索会话 ID
 * @returns 会话 ID
 */
const createSearchId = (): string => {
  const group = BigInt(Math.floor(Math.random() * 20) + 1);
  const random = BigInt(Math.floor(Math.random() * 4194305));
  const todayMs = BigInt(Date.now() % 86400000);
  return String(group * 18014398509481984n + random * 4294967296n + todayMs);
};

/**
 * 请求 QQ 音乐移动端签名搜索
 * @param keywords 关键词
 * @param page 页码
 * @param limit 每页数量
 * @returns 歌单搜索结果
 */
const requestQQPlaylistSearch = async (
  keywords: string,
  page: number,
  limit: number,
): Promise<QQSignedSearchResponse> => {
  const body = {
    comm: {
      ...QQ_COMMON,
      tmeAppID: "qqmusiclight",
      cv: "1003006",
      v: "1003006",
    },
    request: {
      module: "music.search.SearchCgiService",
      method: "DoSearchForQQMusicLite",
      param: {
        search_id: createSearchId(),
        remoteplace: "search.android.keyboard",
        query: keywords,
        page_num: page,
        num_per_page: Math.min(30, Math.max(1, limit)),
        search_type: 3,
        highlight: 0,
        nqc_flag: 0,
        page_id: 1,
        grp: 1,
      },
    },
  };
  const payload = JSON.stringify(body);
  const sign = await signQQPayload(payload);
  const response = await platformRequest<QQSignedSearchResponse>(QQ_API_URL, {
    method: "POST",
    query: { sign },
    headers: QQ_HEADERS,
    cookie: "tmeLoginType=-1;",
    body: payload,
    timeout: 20000,
  });
  if (response.code !== 0 || response.request?.code !== 0) {
    throw new Error("QQ 音乐歌单搜索失败");
  }
  return response;
};

/**
 * 搜索 QQ 音乐单曲
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌曲列表
 */
export const searchQQMusicSongs = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<SongType>> => {
  const response = await requestQQSearch(keyword, 0, offset, limit);
  const items = (response.data?.song?.list ?? []).filter((item) => item.songmid).map(toQQMusicSong);
  return createSearchResult(items, Number(response.data?.song?.totalnum ?? items.length), offset);
};

/**
 * 搜索 QQ 音乐专辑
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 专辑列表
 */
export const searchQQMusicAlbums = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<CoverType>> => {
  const response = await requestQQSearch(keyword, 8, offset, limit);
  const items = (response.data?.album?.list ?? []).map(toQQMusicAlbum);
  return createSearchResult(items, Number(response.data?.album?.totalnum ?? items.length), offset);
};

/**
 * 搜索 QQ 音乐歌手
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌手列表
 */
export const searchQQMusicArtists = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<ArtistType>> => {
  const response = await requestQQSearch(keyword, 9, offset, limit);
  const items = (response.data?.singer?.list ?? []).map(toQQMusicArtist);
  return createSearchResult(items, Number(response.data?.singer?.totalnum ?? items.length), offset);
};

/**
 * 搜索 QQ 音乐歌单
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌单列表
 */
export const searchQQMusicPlaylists = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<CoverType>> => {
  const pageSize = Math.min(30, Math.max(1, limit));
  const page = Math.floor(offset / pageSize) + 1;
  const response = await requestQQPlaylistSearch(keyword, page, pageSize);
  const items = (response.request?.data?.body?.item_songlist ?? [])
    .filter((item) => item.dissid)
    .map(toQQMusicPlaylist);
  return createSearchResult(
    items,
    Number(response.request?.data?.meta?.sum ?? items.length),
    offset,
  );
};

/**
 * 获取 QQ 音乐播放链接
 * @param mid 歌曲 mid
 * @param mediaMid 媒体 mid
 * @param preferredLevel 偏好音质
 * @returns 播放地址
 */
export const getQQMusicSongUrl = async (
  mid: string | undefined,
  mediaMid?: string,
  preferredLevel?: string,
): Promise<PlatformSongUrl> => {
  const songmid = String(mid ?? "").trim();
  if (!songmid) return {};

  const fileBase = String(mediaMid ?? "").trim() || `${songmid}${songmid}`;
  const preferred = String(preferredLevel ?? "exhigh");
  const preferredIndex = QQ_STREAM_CANDIDATES.findIndex((item) => item.level === preferred);
  const candidates =
    preferredIndex >= 0 ? QQ_STREAM_CANDIDATES.slice(preferredIndex) : QQ_STREAM_CANDIDATES;
  const filenames = candidates.map(
    (candidate) => `${candidate.prefix}${fileBase}${candidate.extension}`,
  );
  const guid =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(16).slice(2).padEnd(32, "0");
  const body = {
    comm: {
      uin: "",
      format: "json",
      ct: 24,
      cv: 4747474,
      platform: "yqq.json",
      chid: "0",
      g_tk: 5381,
      g_tk_new_20200303: 5381,
      inCharset: "utf-8",
      outCharset: "utf-8",
      notice: 0,
      needNewCode: 1,
    },
    req_0: {
      module: "music.vkey.GetVkey",
      method: "UrlGetVkey",
      param: {
        guid,
        songmid: filenames.map(() => songmid),
        filename: filenames,
        songtype: filenames.map(() => 0),
        uin: "",
        ctx: 0,
      },
    },
  };

  try {
    const response = await platformRequest<QQVkeyResponse>(QQ_API_URL, {
      method: "POST",
      headers: QQ_HEADERS,
      cookie: "tmeLoginType=-1;",
      body,
      timeout: 12000,
    });
    const data = response.req_0?.data;
    if (response.code !== 0 || response.req_0?.code !== 0 || !data) return {};
    const sip =
      data.sip?.find((item) => /^https?:\/\//i.test(item)) ??
      "https://isure.stream.qqmusic.qq.com/";
    for (const candidate of candidates) {
      const filename = `${candidate.prefix}${fileBase}${candidate.extension}`;
      const info = data.midurlinfo?.find((item) => item.filename === filename && item.purl);
      if (!info?.purl) continue;
      const purl = info.purl.startsWith("//")
        ? `https:${info.purl}`
        : info.purl.replace(/^http:/, "https:");
      const base = secureUrl(sip).replace(/\/?$/, "/");
      const url = /^https?:\/\//i.test(purl) ? purl : `${base}${purl.replace(/^\/+/, "")}`;
      return { url, quality: candidate.quality };
    }
  } catch (error) {
    console.warn("[qqmusic] 官方取流失败", error);
  }
  return {};
};
