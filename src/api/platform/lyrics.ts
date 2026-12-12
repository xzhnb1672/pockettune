import { platformRequest } from "./http";

const QQ_SEARCH_URL = "https://c.y.qq.com/soso/fcgi-bin/client_search_cp";
const QQ_LYRIC_URL = "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg";
const KG_MOBILE_SEARCH_URL = "http://mobilecdn.kugou.com/api/v3/search/song";
const KG_LYRIC_SEARCH_URL = "https://krcs.kugou.com/search";
const KG_LYRIC_DOWNLOAD_URL = "https://lyrics.kugou.com/download";
const DURATION_TOLERANCE_MS = 5000;

const COMMON_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36",
};

/** 平台歌词查询歌曲 */
export interface PlatformLyricTrack {
  name: string;
  artists: string;
  /** 时长毫秒 */
  duration?: number;
  songmid?: string;
  hash?: string;
}

/** 平台歌词结果 */
export interface PlatformLyricResult {
  lrc: string;
  trans?: string;
  roma?: string;
  qrc?: string;
  matchedMid?: string;
  matchedHash?: string;
  durationMs?: number;
}

interface QQSearchSong {
  songmid?: string;
  songname?: string;
  singer?: Array<{ name?: string }>;
  interval?: number;
}

interface QQSearchResponse {
  code?: number;
  data?: {
    song?: {
      list?: QQSearchSong[];
    };
  };
}

interface QQMusicLyricResponse {
  retcode?: number;
  code?: number;
  lyric?: string;
  trans?: string;
  roma?: string;
  qrc?: string;
}

interface KGMobileSong {
  hash?: string;
  songname?: string;
  songname_original?: string;
  singername?: string;
  duration?: number;
}

interface KGMobileResponse {
  status?: number;
  errcode?: number;
  data?: {
    info?: KGMobileSong[];
  };
}

interface KGLyricSearchCandidate {
  id?: string | number;
  accesskey?: string;
  song?: string;
  singer?: string;
  duration?: number;
  score?: number;
}

interface KGLyricSearchResponse {
  status?: number;
  candidates?: KGLyricSearchCandidate[];
}

interface KGLyricDownloadResponse {
  status?: number;
  content?: string;
}

interface LyricCandidate {
  id: string;
  name: string;
  artists: string;
  durationMs: number;
  score?: number;
}

interface ScoredCandidate {
  candidate: LyricCandidate;
  titleScore: number;
  artistScore: number;
  durationDiff: number;
}

/**
 * 清理接口文本
 * @param value 原始文本
 * @returns 清理后的文本
 */
const cleanText = (value: unknown): string =>
  String(value ?? "")
    .replace(/<\/?em>/g, "")
    .trim();

/**
 * 解码 HTML 实体
 * @param value 原始文本
 * @returns 解码后的文本
 */
const decodeHtmlEntities = (value: string): string =>
  value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

/**
 * 解码 base64 文本
 * @param value 原始文本
 * @returns 解码后的文本
 */
const decodeBase64Text = (value: string): string => {
  const normalized = value.replace(/\s+/g, "");
  if (!normalized || normalized.length % 4 === 1) return value;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) return value;
  try {
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder().decode(bytes) || value;
  } catch {
    return value;
  }
};

/**
 * 规范化歌词文本
 * @param value 原始歌词
 * @returns 规范化歌词
 */
const normalizeLyricText = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim()) return "";
  return decodeHtmlEntities(decodeBase64Text(value.trim()));
};

/**
 * 规范化元数据
 * @param value 原始文本
 * @returns 规范化文本
 */
const normalizeMetadata = (value: unknown): string =>
  cleanText(value)
    .toLowerCase()
    .replace(/[（(].*?[）)]/g, "")
    .replace(/\s+/g, "")
    .trim();

/**
 * 拆分歌手名
 * @param value 歌手文本
 * @returns 歌手列表
 */
const splitArtists = (value: unknown): string[] =>
  cleanText(value)
    .split(/[/、&,;，；\s]+/)
    .map((name) => normalizeMetadata(name))
    .filter(Boolean);

/**
 * 规范化时长
 * @param value 原始时长
 * @returns 毫秒时长
 */
const normalizeDuration = (value?: number): number => {
  const duration = Number(value ?? 0);
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return duration < 10000 ? duration * 1000 : duration;
};

/**
 * 生成搜索关键词
 * @param track 歌曲信息
 * @returns 搜索关键词
 */
const buildKeyword = (track: PlatformLyricTrack): string =>
  [track.name, track.artists]
    .map((item) => cleanText(item))
    .filter(Boolean)
    .join(" ");

/**
 * 给候选歌曲打分
 * @param candidate 候选歌曲
 * @param track 目标歌曲
 * @returns 打分结果
 */
const scoreCandidate = (candidate: LyricCandidate, track: PlatformLyricTrack): ScoredCandidate => {
  const targetName = normalizeMetadata(track.name);
  const candidateName = normalizeMetadata(candidate.name);
  let titleScore = 0;
  if (targetName && candidateName) {
    if (candidateName === targetName) titleScore = 6;
    else if (candidateName.includes(targetName) || targetName.includes(candidateName)) {
      titleScore = 3;
    }
  }

  const targetArtists = splitArtists(track.artists);
  const candidateArtists = splitArtists(candidate.artists);
  let artistScore = 0;
  if (targetArtists.length && candidateArtists.length) {
    const overlap = targetArtists.filter((name) => candidateArtists.includes(name));
    if (overlap.length === targetArtists.length && overlap.length === candidateArtists.length) {
      artistScore = 4;
    } else if (overlap.length) {
      artistScore = 2;
    }
  }

  const targetDuration = normalizeDuration(track.duration);
  const durationDiff =
    targetDuration > 0 && candidate.durationMs > 0
      ? Math.abs(targetDuration - candidate.durationMs)
      : Number.POSITIVE_INFINITY;

  return { candidate, titleScore, artistScore, durationDiff };
};

/**
 * 选择最佳候选歌曲
 * @param candidates 候选歌曲
 * @param track 目标歌曲
 * @returns 最佳候选
 */
const pickBestCandidate = (
  candidates: LyricCandidate[],
  track: PlatformLyricTrack,
): LyricCandidate | null => {
  const targetArtists = splitArtists(track.artists);
  const targetDuration = normalizeDuration(track.duration);
  const scored = candidates
    .map((candidate) => scoreCandidate(candidate, track))
    .filter((item) => {
      if (!item.titleScore) return false;
      if (targetArtists.length && !item.artistScore) return false;
      if (targetDuration > 0 && Number.isFinite(item.durationDiff)) {
        return item.durationDiff <= DURATION_TOLERANCE_MS;
      }
      return true;
    })
    .sort((left, right) => {
      const leftScore = left.titleScore + left.artistScore;
      const rightScore = right.titleScore + right.artistScore;
      if (rightScore !== leftScore) return rightScore - leftScore;
      if (Number.isFinite(left.durationDiff) && Number.isFinite(right.durationDiff)) {
        return left.durationDiff - right.durationDiff;
      }
      return 0;
    });
  return scored[0]?.candidate ?? null;
};

/**
 * 搜索 QQ 音乐歌曲
 * @param track 歌曲信息
 * @returns 匹配歌曲
 */
const searchQQMusicCandidate = async (
  track: PlatformLyricTrack,
): Promise<LyricCandidate | null> => {
  const response = await platformRequest<QQSearchResponse>(QQ_SEARCH_URL, {
    query: {
      p: 1,
      n: 10,
      w: buildKeyword(track),
      format: "json",
      t: 0,
    },
    headers: {
      ...COMMON_HEADERS,
      Referer: "https://y.qq.com/",
    },
    timeout: 20000,
  });
  const list = response.data?.song?.list ?? [];
  const candidates = list
    .map((item) => ({
      id: String(item.songmid ?? "").trim(),
      name: cleanText(item.songname),
      artists: (item.singer ?? [])
        .map((singer) => cleanText(singer.name))
        .filter(Boolean)
        .join("/"),
      durationMs: Number(item.interval ?? 0) * 1000,
    }))
    .filter((item) => item.id && item.name);
  return pickBestCandidate(candidates, track);
};

/**
 * 请求 QQ 音乐歌词
 * @param songmid 歌曲 mid
 * @returns 歌词内容
 */
const requestQQMusicLyric = async (songmid: string): Promise<PlatformLyricResult | null> => {
  const response = await platformRequest<QQMusicLyricResponse>(QQ_LYRIC_URL, {
    query: {
      songmid,
      format: "json",
      nobase64: 1,
    },
    headers: {
      ...COMMON_HEADERS,
      Referer: "https://y.qq.com/",
    },
    timeout: 15000,
  });
  const code = Number(response.retcode ?? response.code ?? 0);
  if (code !== 0) return null;
  const lrc = normalizeLyricText(response.lyric);
  const qrc = normalizeLyricText(response.qrc);
  const trans = normalizeLyricText(response.trans);
  const roma = normalizeLyricText(response.roma);
  if (!lrc && !qrc) return null;
  return {
    lrc,
    ...(trans ? { trans } : {}),
    ...(roma ? { roma } : {}),
    ...(qrc ? { qrc } : {}),
  };
};

/**
 * 获取 QQ 音乐歌词
 * @param track 歌曲信息
 * @returns 统一歌词结果
 */
export const fetchQQMusicPlatformLyric = async (
  track: PlatformLyricTrack,
): Promise<PlatformLyricResult | null> => {
  const durationMs = normalizeDuration(track.duration);
  let matchedMid = String(track.songmid ?? "").trim();
  if (matchedMid) {
    try {
      const direct = await requestQQMusicLyric(matchedMid);
      if (direct?.lrc || direct?.qrc) {
        return {
          ...direct,
          matchedMid,
          ...(durationMs ? { durationMs } : {}),
        };
      }
    } catch {
      // songmid 失效时继续按歌名搜索
    }
  }

  const candidate = await searchQQMusicCandidate(track);
  if (!candidate) return null;
  matchedMid = candidate.id;
  const lyric = await requestQQMusicLyric(matchedMid);
  if (!lyric?.lrc && !lyric?.qrc) return null;
  return {
    ...lyric,
    matchedMid,
    durationMs: candidate.durationMs || durationMs || undefined,
  };
};

/**
 * 搜索酷狗歌曲
 * @param track 歌曲信息
 * @returns 匹配歌曲
 */
const searchKugouCandidate = async (track: PlatformLyricTrack): Promise<LyricCandidate | null> => {
  const response = await platformRequest<KGMobileResponse>(KG_MOBILE_SEARCH_URL, {
    query: {
      keyword: buildKeyword(track),
      page: 1,
      pagesize: 10,
      format: "json",
      showtype: 1,
    },
    headers: COMMON_HEADERS,
    timeout: 20000,
  });
  const code = Number(response.errcode ?? 0);
  if (code !== 0 || Number(response.status ?? 1) === 0) return null;
  const list = response.data?.info ?? [];
  const candidates = list
    .map((item) => ({
      id: String(item.hash ?? "").trim(),
      name: cleanText(item.songname_original || item.songname),
      artists: cleanText(item.singername),
      durationMs: Number(item.duration ?? 0) * 1000,
    }))
    .filter((item) => item.id && item.name);
  return pickBestCandidate(candidates, track);
};

/**
 * 选择酷狗歌词候选
 * @param candidates 歌词候选
 * @param track 歌曲信息
 * @returns 最佳候选
 */
const pickKugouLyricCandidate = (
  candidates: KGLyricSearchCandidate[],
  track: PlatformLyricTrack,
): KGLyricSearchCandidate | null => {
  const mapped = candidates
    .map((item) => ({
      raw: item,
      candidate: {
        id: String(item.id ?? ""),
        name: cleanText(item.song),
        artists: cleanText(item.singer),
        durationMs: normalizeDuration(Number(item.duration ?? 0)),
        score: Number(item.score ?? 0),
      },
    }))
    .filter((item) => item.candidate.id && item.raw.accesskey);
  const best = pickBestCandidate(
    mapped.map((item) => item.candidate),
    track,
  );
  if (best) {
    return mapped.find((item) => item.candidate.id === best.id)?.raw ?? null;
  }
  return null;
};

/**
 * 请求酷狗歌词
 * @param track 歌曲信息
 * @param hash 歌曲 hash
 * @param durationMs 时长毫秒
 * @returns 歌词结果
 */
const requestKugouLyric = async (
  track: PlatformLyricTrack,
  hash: string,
  durationMs: number,
): Promise<PlatformLyricResult | null> => {
  const targetDuration = normalizeDuration(track.duration) || durationMs;
  const searchLyric = async (withDuration: boolean) =>
    platformRequest<KGLyricSearchResponse>(KG_LYRIC_SEARCH_URL, {
      query: {
        ver: 1,
        man: "yes",
        client: "mobi",
        keyword: buildKeyword(track),
        duration:
          withDuration && targetDuration > 0 ? Math.round(targetDuration / 1000) : undefined,
        hash: hash || undefined,
      },
      headers: COMMON_HEADERS,
      timeout: 15000,
    });
  let search = await searchLyric(true);
  if (Number(search.status ?? 200) !== 200) return null;
  let candidate = pickKugouLyricCandidate(search.candidates ?? [], track);
  // krcs 对 duration 参数很敏感，带时长无候选时去掉时长再试一次
  if (!candidate && targetDuration > 0) {
    search = await searchLyric(false);
    if (Number(search.status ?? 200) === 200) {
      candidate = pickKugouLyricCandidate(search.candidates ?? [], track);
    }
  }
  if (!candidate?.id || !candidate.accesskey) return null;
  const download = await platformRequest<KGLyricDownloadResponse>(KG_LYRIC_DOWNLOAD_URL, {
    query: {
      ver: 1,
      client: "pc",
      id: candidate.id,
      accesskey: candidate.accesskey,
      fmt: "lrc",
      charset: "utf8",
    },
    headers: COMMON_HEADERS,
    timeout: 15000,
  });
  if (Number(download.status ?? 200) !== 200) return null;
  const lrc = normalizeLyricText(download.content);
  if (!lrc) return null;
  return {
    lrc,
    durationMs: normalizeDuration(Number(candidate.duration ?? 0)) || targetDuration || undefined,
  };
};

/**
 * 获取酷狗歌词
 * @param track 歌曲信息
 * @returns 统一歌词结果
 */
export const fetchKugouPlatformLyric = async (
  track: PlatformLyricTrack,
): Promise<PlatformLyricResult | null> => {
  let hash = String(track.hash ?? "").trim();
  if (hash) {
    try {
      const direct = await requestKugouLyric(track, hash, normalizeDuration(track.duration));
      if (direct) return { ...direct, matchedHash: hash };
    } catch {
      // hash 失效时继续按歌名搜索
    }
  }

  const candidate = await searchKugouCandidate(track);
  if (!candidate) return null;
  hash = candidate.id;
  const lyric = await requestKugouLyric(track, hash, candidate.durationMs);
  if (!lyric) return null;
  return {
    ...lyric,
    matchedHash: hash,
    durationMs: candidate.durationMs || lyric.durationMs,
  };
};
