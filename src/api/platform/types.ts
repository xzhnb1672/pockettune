import type { MetaData, QualityType } from "@/types/main";

/** 平台搜索分页结果 */
export interface PlatformSearchResult<T> {
  items: T[];
  total: number;
  hasMore: boolean;
}

/** 平台取流结果 */
export interface PlatformSongUrl {
  url?: string;
  quality?: QualityType;
  isTrial?: boolean;
}

/** 平台搜索分页大小 */
export const PLATFORM_SEARCH_PAGE_SIZE = 30;

/**
 * 生成搜索结果
 * @param items 当前页数据
 * @param total 总数
 * @param offset 偏移量
 * @returns 分页结果
 */
export const createSearchResult = <T>(
  items: T[],
  total: number,
  offset: number,
): PlatformSearchResult<T> => ({
  items,
  total,
  hasMore: offset + items.length < total,
});

/**
 * 生成稳定数值 ID
 * @param value 原始标识
 * @returns 32 位无符号整数
 */
export const stableNumericId = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const result = hash >>> 0;
  return result === 0 ? 1 : result;
};

/**
 * 升级为 https 地址
 * @param url 原始地址
 * @returns 安全地址
 */
export const secureUrl = (url: string | undefined | null): string =>
  String(url ?? "").replace(/^http:\/\//, "https://");

/**
 * 清理平台返回的文本
 * @param value 原始文本
 * @returns 清理后的文本
 */
export const cleanText = (value: unknown): string =>
  String(value ?? "")
    .replace(/<\/?em>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();

/**
 * 拆分歌手名称
 * @param value 歌手文本
 * @returns 歌手名称列表
 */
export const splitArtistNames = (value: string): string[] =>
  value
    .split(/\s*(?:\/|、|&|,|;)\s*/)
    .map((name) => cleanText(name))
    .filter(Boolean);

/**
 * 转换为歌手元信息
 * @param names 歌手名称列表
 * @returns 歌手元信息
 */
export const toArtistMetaList = (names: string[]): MetaData[] =>
  names.map((name) => ({ id: 0, name }));

/**
 * 转换日期为时间戳
 * @param value 日期文本
 * @returns 时间戳
 */
export const dateToTimestamp = (value: unknown): number | undefined => {
  const text = String(value ?? "").trim();
  if (!text) return undefined;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00` : text;
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? timestamp : undefined;
};
