import { platformProbe, platformRequest } from "./http";

/** 酷我“仅手机端可播放”等提示音的固定地址特征 */
const KUWO_PLACEHOLDER_MARKERS = [
  "/resource/n1/69/32/588957081.mp3",
  "/trackmedia/M5000004Gmy54cGDqK.mp3",
];

/**
 * 判断是否为酷我返回的提示音而非歌曲
 * @param url 音频地址
 * @returns 是否为提示音
 */
const isKuwoPlaceholder = (url: string): boolean =>
  KUWO_PLACEHOLDER_MARKERS.some((marker) => url.includes(marker));

interface KuwoAbsSong {
  MUSICRID?: string;
  SONGNAME?: string;
  ARTIST?: string;
  DURATION?: string;
}

interface KuwoSearchResponse {
  content?: Array<{ musicpage?: { abslist?: KuwoAbsSong[] } }>;
}

const clean = (value: string | undefined): string =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[\s\-—–_()（）[\]【】,.，。!！?？'"“”]/g, "");

/**
 * 用歌名 + 歌手在酷我搜索，取最匹配的一首
 * @param name 歌曲名
 * @param artist 歌手
 * @returns 酷我 MUSICID（纯数字）
 */
export const searchKuwoSong = async (
  name: string,
  artist: string,
): Promise<string | undefined> => {
  const keyword = `${name} ${artist}`.trim();
  if (!keyword) return undefined;
  try {
    const data = await platformRequest<KuwoSearchResponse>("https://search.kuwo.cn/r.s", {
      query: {
        correct: 1,
        vipver: 1,
        stype: "comprehensive",
        encoding: "utf8",
        rformat: "json",
        mobi: 1,
        show_copyright_off: 1,
        searchapi: 6,
        all: keyword,
      },
      headers: { "user-agent": "Dart/2.19 (dart:io)" },
    });
    const list = data?.content?.[1]?.musicpage?.abslist ?? [];
    if (!list.length) return undefined;
    const targetName = clean(name);
    const targetArtist = clean(artist);
    const pick =
      list.find(
        (item) =>
          clean(item.SONGNAME) === targetName &&
          (!targetArtist || clean(item.ARTIST).includes(targetArtist)),
      ) ||
      list.find((item) => clean(item.SONGNAME) === targetName) ||
      list[0];
    const rid = String(pick?.MUSICRID ?? "").split("_").pop();
    return rid || undefined;
  } catch (error) {
    console.warn("[kuwo] 搜索失败", error);
    return undefined;
  }
};

/**
 * 通过酷我 anti 接口获取播放地址，并校验不是提示音
 * @param rid 酷我 MUSICID
 * @param durationMs 歌曲时长（毫秒），用于识别提示音
 * @returns 播放地址
 */
export const getKuwoPlayUrl = async (
  rid: string,
  durationMs?: number,
): Promise<string | undefined> => {
  if (!rid) return undefined;
  try {
    const text = await platformRequest<string>("https://antiserver.kuwo.cn/anti.s", {
      query: {
        type: "convert_url",
        format: "mp3",
        response: "url",
        rid: `MUSIC_${rid}`,
      },
      headers: { "user-agent": "okhttp/3.10.0" },
      parse: "text",
    });
    const matched = String(text ?? "").match(/https?:\/\/[^\s$"]+/);
    const url = matched?.[0];
    if (!url || isKuwoPlaceholder(url)) return undefined;
    // Web 开发预览：经同源代理转发，解决 WebAudio(CORS) 与混合内容问题
    const playable = import.meta.env.DEV ? `/devproxy/audio/${encodeURIComponent(url)}` : url;
    const probe = await platformProbe(playable).catch(() => null);
    if (probe) {
      // HEAD 可能被 CDN 拒绝（405/403），只有明确的 404 才判定地址无效
      if (probe.status === 404) return undefined;
      if (
        probe.status < 400 &&
        probe.contentType &&
        !/audio|octet-stream|mpegurl/i.test(probe.contentType)
      ) {
        return undefined;
      }
      // 提示音通常只有一两百 KB，远小于正常歌曲；低于 128kbps 估算的 20% 就判定无效
      const expected = Number(durationMs ?? 0) / 1000;
      if (expected > 0 && probe.totalBytes && probe.totalBytes < expected * 16000 * 0.2) {
        console.warn(
          `[kuwo] 拒绝提示音: ${Math.round(probe.totalBytes / 1024)}KB / ${Math.round(expected)}s`,
        );
        return undefined;
      }
      // 与时长无关的绝对阈值：20 秒以上的歌曲若不足 300KB，基本都是提示音
      if (expected > 20 && probe.totalBytes && probe.totalBytes < 300_000) {
        console.warn(`[kuwo] 拒绝可疑短文件: ${Math.round(probe.totalBytes / 1024)}KB`);
        return undefined;
      }
    }
    return playable;
  } catch (error) {
    console.warn("[kuwo] 取流失败", error);
    return undefined;
  }
};

/**
 * 官方取流失败时的酷我兜底：按歌名/歌手匹配并返回播放地址
 * @param name 歌曲名
 * @param artist 歌手
 * @param durationMs 歌曲时长（毫秒）
 * @returns 播放地址
 */
export const resolveKuwoFallback = async (
  name: string,
  artist: string,
  durationMs?: number,
): Promise<string | undefined> => {
  const rid = await searchKuwoSong(name, artist);
  if (!rid) return undefined;
  return getKuwoPlayUrl(rid, durationMs);
};
