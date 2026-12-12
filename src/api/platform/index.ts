import { SearchTypes, searchResult } from "@/api/search";
import type { ArtistType, CoverType, SearchPlatform, SongType } from "@/types/main";
import { formatArtistsList, formatCoverList, formatSongsList } from "@/utils/format";
import {
  searchQQMusicAlbums,
  searchQQMusicArtists,
  searchQQMusicPlaylists,
  searchQQMusicSongs,
} from "./qqmusic";
import {
  searchKugouAlbums,
  searchKugouArtists,
  searchKugouPlaylists,
  searchKugouSongs,
} from "./kugou";
import type { PlatformSearchResult } from "./types";

export { getQQMusicSongUrl, qqAlbumCover, qqArtistCover } from "./qqmusic";
export { getKugouSongUrl } from "./kugou";
export {
  fetchKugouPlatformLyric,
  fetchQQMusicPlatformLyric,
  type PlatformLyricResult,
  type PlatformLyricTrack,
} from "./lyrics";
export {
  PLATFORM_SEARCH_PAGE_SIZE,
  type PlatformSearchResult,
  type PlatformSongUrl,
} from "./types";

/**
 * 创建 Netease 分页结果
 * @param items 当前页数据
 * @param total 总数
 * @param offset 偏移量
 * @param rawHasMore 上游是否还有下一页
 * @returns 分页结果
 */
const createNeteaseResult = <T>(
  items: T[],
  total: number,
  offset: number,
  rawHasMore?: boolean,
): PlatformSearchResult<T> => ({
  items,
  total,
  hasMore: Boolean(rawHasMore) || offset + items.length < total,
});

/**
 * 搜索 Netease 单曲
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌曲列表
 */
const searchNeteaseSongs = async (
  keyword: string,
  offset: number,
  limit: number,
): Promise<PlatformSearchResult<SongType>> => {
  const response = await searchResult(keyword, limit, offset, SearchTypes.Single);
  const raw = response?.result;
  const items = formatSongsList(raw?.songs ?? []);
  const total = Number(raw?.songCount ?? items.length);
  return createNeteaseResult(items, total, offset, raw?.hasMore);
};

/**
 * 搜索 Netease 专辑
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 专辑列表
 */
const searchNeteaseAlbums = async (
  keyword: string,
  offset: number,
  limit: number,
): Promise<PlatformSearchResult<CoverType>> => {
  const response = await searchResult(keyword, limit, offset, SearchTypes.Album);
  const raw = response?.result;
  const items = formatCoverList(raw?.albums ?? []);
  const total = Number(raw?.albumCount ?? items.length);
  return createNeteaseResult(items, total, offset, raw?.hasMore);
};

/**
 * 搜索 Netease 歌手
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌手列表
 */
const searchNeteaseArtists = async (
  keyword: string,
  offset: number,
  limit: number,
): Promise<PlatformSearchResult<ArtistType>> => {
  const response = await searchResult(keyword, limit, offset, SearchTypes.Artist);
  const raw = response?.result;
  const items = formatArtistsList(raw?.artists ?? []);
  const total = Number(raw?.artistCount ?? items.length);
  return createNeteaseResult(items, total, offset, raw?.hasMore);
};

/**
 * 搜索 Netease 歌单
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌单列表
 */
const searchNeteasePlaylists = async (
  keyword: string,
  offset: number,
  limit: number,
): Promise<PlatformSearchResult<CoverType>> => {
  const response = await searchResult(keyword, limit, offset, SearchTypes.Playlist);
  const raw = response?.result;
  const items = formatCoverList(raw?.playlists ?? []);
  const total = Number(raw?.playlistCount ?? items.length);
  return createNeteaseResult(items, total, offset, raw?.hasMore);
};

/**
 * 平台搜索单曲
 * @param platform 平台
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌曲列表
 */
export const searchSongsByPlatform = async (
  platform: SearchPlatform,
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<SongType>> => {
  if (platform === "qqmusic") return searchQQMusicSongs(keyword, offset, limit);
  if (platform === "kugou") return searchKugouSongs(keyword, offset, limit);
  if (platform === "netease") return searchNeteaseSongs(keyword, offset, limit);
  throw new Error("插件平台请使用插件搜索");
};

/**
 * 平台搜索专辑
 * @param platform 平台
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 专辑列表
 */
export const searchAlbumsByPlatform = async (
  platform: SearchPlatform,
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<CoverType>> => {
  if (platform === "qqmusic") return searchQQMusicAlbums(keyword, offset, limit);
  if (platform === "kugou") return searchKugouAlbums(keyword, offset, limit);
  if (platform === "netease") return searchNeteaseAlbums(keyword, offset, limit);
  throw new Error("插件平台暂不支持专辑搜索");
};

/**
 * 平台搜索歌手
 * @param platform 平台
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌手列表
 */
export const searchArtistsByPlatform = async (
  platform: SearchPlatform,
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<ArtistType>> => {
  if (platform === "qqmusic") return searchQQMusicArtists(keyword, offset, limit);
  if (platform === "kugou") return searchKugouArtists(keyword, offset, limit);
  if (platform === "netease") return searchNeteaseArtists(keyword, offset, limit);
  throw new Error("插件平台暂不支持歌手搜索");
};

/**
 * 平台搜索歌单
 * @param platform 平台
 * @param keyword 关键词
 * @param offset 偏移量
 * @param limit 每页数量
 * @returns 歌单列表
 */
export const searchPlaylistsByPlatform = async (
  platform: SearchPlatform,
  keyword: string,
  offset = 0,
  limit = 30,
): Promise<PlatformSearchResult<CoverType>> => {
  if (platform === "qqmusic") return searchQQMusicPlaylists(keyword, offset, limit);
  if (platform === "kugou") return searchKugouPlaylists(keyword, offset, limit);
  if (platform === "netease") return searchNeteasePlaylists(keyword, offset, limit);
  throw new Error("插件平台暂不支持歌单搜索");
};

// 酷我兜底（官方取流不可用时按歌名/歌手取播放地址）
export { resolveKuwoFallback, searchKuwoSong, getKuwoPlayUrl } from "./kuwo";
