import md5 from "md5";
import { QualityType } from "@/types/main";
import type { ArtistType, CoverSize, CoverType, SongType } from "@/types/main";
import { platformRequest } from "./http";
import {
  cleanText,
  createSearchResult,
  dateToTimestamp,
  secureUrl,
  splitArtistNames,
  stableNumericId,
  toArtistMetaList,
  type PlatformSearchResult,
  type PlatformSongUrl,
} from "./types";

const KG_MOBILE_URL = "http://mobilecdn.kugou.com/api/v3/search";

interface KGMobileSong {
  hash?: string;
  audio_id?: number;
  album_audio_id?: number;
  songname?: string;
  songname_original?: string;
  singername?: string;
  album_id?: string | number;
  album_name?: string;
  duration?: number;
  filesize?: number;
  "320hash"?: string;
  "320filesize"?: number;
  sqhash?: string;
  sqfilesize?: number;
  hires_hash?: string;
  hires_filesize?: number;
  pay_type?: number;
  privilege?: number;
  trans_param?: {
    union_cover?: string;
  };
}

interface KGMobileAlbum {
  albumid?: number | string;
  albumname?: string;
  singername?: string;
  imgurl?: string;
  songcount?: number;
  publishtime?: string;
  intro?: string;
}

interface KGMobileArtist {
  singerid?: number;
  singername?: string;
}

interface KGMobilePlaylist {
  specialid?: number;
  gid?: string;
  specialname?: string;
  imgurl?: string;
  nickname?: string;
  songcount?: number;
  playcount?: number;
  publishtime?: string;
  intro?: string;
}

interface KGMobileBlock<T> {
  total?: number;
  info?: T[];
}

interface KGMobileResponse<T, B = KGMobileBlock<T>> {
  status?: number;
  errcode?: number;
  error?: string;
  data?: B;
}

interface KGTrackerResponse {
  status?: number;
  url?: string | string[];
  backup_url?: string | string[];
  error?: string;
}

interface KGSongInfoResponse {
  status?: number;
  url?: string;
  error?: string;
}

/**
 * 填充酷狗封面模板
 * @param template 封面模板
 * @param size 尺寸
 * @returns 封面地址
 */
const fillKugouCover = (template: string | undefined, size: number): string => {
  if (!template) return "";
  return secureUrl(template.replace(/\{size\}/g, String(size)));
};

/**
 * 生成酷狗封面尺寸
 * @param template 封面模板
 * @returns 封面尺寸
 */
const createKugouCoverSize = (template: string | undefined): CoverSize => ({
  s: fillKugouCover(template, 100),
  m: fillKugouCover(template, 300),
  l: fillKugouCover(template, 500),
  xl: fillKugouCover(template, 800),
});

/**
 * 请求酷狗移动搜索接口
 * @param type 搜索类型
 * @param keyword 关键词
 * @param page 页码
 * @param pageSize 每页数量
 * @returns 搜索结果
 */
const requestKugouSearch = async <T, B = KGMobileBlock<T>>(
  type: "song" | "album" | "singer" | "special",
  keyword: string,
  page: number,
  pageSize: number,
): Promise<KGMobileResponse<T, B>> => {
  const response = await platformRequest<KGMobileResponse<T, B>>(`${KG_MOBILE_URL}/${type}`, {
    query: {
      keyword,
      page,
      pagesize: pageSize,
      format: "json",
      showtype: 1,
    },
    headers: {
      "User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36",
    },
    timeout: 20000,
  });
  const code = Number(response.errcode ?? 0);
  if (code !== 0 || response.status === 0) {
    throw new Error(response.error || "酷狗搜索失败");
  }
  return response;
};

/**
 * 转换酷狗搜索歌曲
 * @param item 上游歌曲
 * @returns 歌曲
 */
const toKugouSong = (item: KGMobileSong): SongType => {
  const hash = String(item.hash ?? "");
  const coverTemplate = item.trans_param?.union_cover;
  const cover = fillKugouCover(coverTemplate, 300);
  const artistNames = splitArtistNames(cleanText(item.singername));
  const albumId = item.album_id;
  const duration = Number(item.duration ?? 0) * 1000;
  const qualityHashes: Record<string, string> = {};
  if (hash) qualityHashes["128"] = hash;
  if (item["320hash"]) qualityHashes["320"] = item["320hash"];
  if (item.sqhash) qualityHashes.sq = item.sqhash;
  if (item.hires_hash) qualityHashes.hires = item.hires_hash;
  return {
    id: item.audio_id || stableNumericId(hash),
    name: cleanText(item.songname_original || item.songname),
    artists: artistNames.length ? toArtistMetaList(artistNames) : cleanText(item.singername),
    album: {
      id: Number(albumId ?? 0),
      name: cleanText(item.album_name),
      cover,
    },
    cover,
    coverSize: createKugouCoverSize(coverTemplate),
    duration,
    free: Number(item.pay_type ?? 0) === 0 ? 0 : 1,
    mv: null,
    type: "song",
    source: "kugou",
    hash,
    albumId,
    albumAudioId: item.album_audio_id,
    qualityHashes,
  };
};

/**
 * 转换酷狗搜索专辑
 * @param item 上游专辑
 * @returns 专辑封面项
 */
const toKugouAlbum = (item: KGMobileAlbum): CoverType => {
  const cover = fillKugouCover(item.imgurl, 300);
  const artistNames = splitArtistNames(cleanText(item.singername));
  return {
    id: String(item.albumid ?? ""),
    name: cleanText(item.albumname),
    cover,
    coverSize: createKugouCoverSize(item.imgurl),
    description: cleanText(item.intro),
    artists: toArtistMetaList(artistNames),
    count: Number(item.songcount ?? 0),
    createTime: dateToTimestamp(item.publishtime),
  };
};

/**
 * 转换酷狗搜索歌手
 * @param item 上游歌手
 * @returns 歌手
 */
const toKugouArtist = (item: KGMobileArtist): ArtistType => ({
  id: item.singerid || stableNumericId(item.singername ?? ""),
  name: cleanText(item.singername),
  cover: "",
  coverSize: { s: "", m: "", l: "", xl: "" },
});

/**
 * 转换酷狗搜索歌单
 * @param item 上游歌单
 * @returns 歌单封面项
 */
const toKugouPlaylist = (item: KGMobilePlaylist): CoverType => {
  const cover = fillKugouCover(item.imgurl, 300);
  return {
    id: String(item.gid || item.specialid || ""),
    name: cleanText(item.specialname),
    cover,
    coverSize: createKugouCoverSize(item.imgurl),
    description: cleanText(item.intro),
    creator: { id: 0, name: cleanText(item.nickname), avatarUrl: "" },
    count: Number(item.songcount ?? 0),
    playCount: Number(item.playcount ?? 0),
    createTime: dateToTimestamp(item.publishtime),
  };
};

/**
 * 搜索酷狗单曲
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌曲列表
 */
export const searchKugouSongs = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<SongType>> => {
  const pageSize = Math.min(30, Math.max(1, limit));
  const page = Math.floor(offset / pageSize) + 1;
  const response = await requestKugouSearch<KGMobileSong>("song", keyword, page, pageSize);
  const items = (response.data?.info ?? []).filter((item) => item.hash).map(toKugouSong);
  return createSearchResult(items, Number(response.data?.total ?? items.length), offset);
};

/**
 * 搜索酷狗专辑
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 专辑列表
 */
export const searchKugouAlbums = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<CoverType>> => {
  const pageSize = Math.min(30, Math.max(1, limit));
  const page = Math.floor(offset / pageSize) + 1;
  const response = await requestKugouSearch<KGMobileAlbum>("album", keyword, page, pageSize);
  const items = (response.data?.info ?? []).map(toKugouAlbum);
  return createSearchResult(items, Number(response.data?.total ?? items.length), offset);
};

/**
 * 搜索酷狗歌手
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌手列表
 */
export const searchKugouArtists = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<ArtistType>> => {
  const pageSize = Math.min(30, Math.max(1, limit));
  const page = Math.floor(offset / pageSize) + 1;
  const response = await requestKugouSearch<KGMobileArtist, KGMobileArtist[]>(
    "singer",
    keyword,
    page,
    pageSize,
  );
  const rawItems = Array.isArray(response.data) ? response.data : [];
  const items = rawItems.map(toKugouArtist);
  return createSearchResult(items, items.length, offset);
};

/**
 * 搜索酷狗歌单
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌单列表
 */
export const searchKugouPlaylists = async (
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<CoverType>> => {
  const pageSize = Math.min(30, Math.max(1, limit));
  const page = Math.floor(offset / pageSize) + 1;
  const response = await requestKugouSearch<KGMobilePlaylist>("special", keyword, page, pageSize);
  const items = (response.data?.info ?? []).map(toKugouPlaylist);
  return createSearchResult(items, Number(response.data?.total ?? items.length), offset);
};

/**
 * 获取酷狗播放链接
 * @param hash 原始 hash
 * @param qualityHashes 音质 hash
 * @param preferredLevel 偏好音质
 * @returns 播放地址
 */
export const getKugouSongUrl = async (
  hash: string | undefined,
  qualityHashes?: Record<string, string>,
  preferredLevel?: string,
): Promise<PlatformSongUrl> => {
  const originalHash = String(hash ?? "").trim();
  if (!originalHash) return {};
  const preferred = String(preferredLevel ?? "exhigh");
  const candidates =
    preferred.includes("lossless") || preferred.includes("hires")
      ? [
          {
            hash: qualityHashes?.sq || qualityHashes?.hires || originalHash,
            br: "flac",
          },
          { hash: qualityHashes?.["320"] || originalHash, br: "hq" },
          { hash: originalHash, br: "128" },
        ]
      : preferred === "standard" || preferred === "higher"
        ? [
            { hash: originalHash, br: "128" },
            {
              hash: qualityHashes?.["320"] || originalHash,
              br: "hq",
            },
          ]
        : [
            {
              hash: qualityHashes?.["320"] || originalHash,
              br: "hq",
            },
            { hash: originalHash, br: "128" },
          ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const candidateHash = candidate.hash.trim();
    if (!candidateHash || seen.has(`${candidateHash}:${candidate.br}`)) continue;
    seen.add(`${candidateHash}:${candidate.br}`);
    try {
      const key = md5(`${candidateHash}kgcloudv2`);
      const response = await platformRequest<KGTrackerResponse>(
        "https://trackercdn.kugou.com/i/v2/",
        {
          query: {
            key,
            hash: candidateHash,
            br: candidate.br,
            appid: 1005,
            pid: 2,
            cmd: 25,
            behavior: "play",
          },
          headers: {
            "User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36",
          },
          timeout: 12000,
        },
      );
      if (Number(response.status) !== 1) continue;
      const rawUrl = Array.isArray(response.url) ? response.url[0] : response.url;
      if (!rawUrl) continue;
      const url = rawUrl.replace(/^http:/, "https:");
      return {
        url,
        quality: url.includes(".flac")
          ? QualityType.SQ
          : candidate.br === "128"
            ? QualityType.MQ
            : QualityType.HQ,
      };
    } catch (error) {
      console.warn(`[kugou] 官方取流失败（${candidate.br}）`, error);
    }
  }

  try {
    const response = await platformRequest<KGSongInfoResponse>(
      "https://m.kugou.com/app/i/getSongInfo.php",
      {
        query: { cmd: "playInfo", hash: originalHash },
        headers: {
          "User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36",
        },
        timeout: 12000,
      },
    );
    if (response.url) {
      return {
        url: response.url.replace(/^http:/, "https:"),
        quality: response.url.includes(".flac") ? QualityType.SQ : QualityType.HQ,
      };
    }
  } catch (error) {
    console.warn("[kugou] 备用官方取流失败", error);
  }
  return {};
};
