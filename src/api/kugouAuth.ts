import { isCapacitorAndroid, isCapacitorNative, isDev } from "@/utils/env";
import { EMBEDDED_API_ORIGIN, waitForEmbeddedApiReady } from "@/utils/embeddedApi";

/** 酷狗扫码结果 */
export interface KugouQrResult {
  /** 服务端登录会话标识 */
  session: string;
  /** 上游返回的二维码 data URL */
  qrcode: string | null;
  /** 二维码内容，可用于本地渲染 */
  url: string;
  /** 有效期（秒） */
  expiresIn: number;
}

/** 扫码状态 */
export type KugouQrStatus = "waiting" | "scanned" | "success" | "expired" | "failed";

export interface KugouCheckResult {
  status: KugouQrStatus;
  session?: string;
  nickname?: string;
  userid?: string;
  message?: string;
}

export interface KugouMeResult {
  loggedIn: boolean;
  nickname: string;
  userid: string | null;
}

/** 服务端统一后的酷狗歌曲字段 */
export interface KugouLikedSong {
  id: number;
  hash: string;
  name: string;
  artists: string[];
  album: string;
  cover: string;
  duration: number;
  qualityHashes: Record<string, string>;
}

export interface KugouLikedResult {
  songs: KugouLikedSong[];
  count: number;
}

export interface KugouRecommendDailyResult {
  songs: KugouLikedSong[];
  count: number;
  personalized?: boolean;
}

interface RequestOptions {
  method?: "GET" | "POST";
  params?: Record<string, string | number>;
  session?: string;
  signal?: AbortSignal;
}

const getBaseUrl = (): string => {
  if (isDev && !isCapacitorNative) return "/api/kugou";
  if (isCapacitorAndroid) return `${EMBEDDED_API_ORIGIN}/api/kugou`;

  const configured = String(import.meta.env["VITE_API_URL"] ?? "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api\/netease$/, "");
  return configured ? `${configured}/api/kugou` : "/api/kugou";
};

const request = async <T>(path: string, options: RequestOptions = {}): Promise<T> => {
  if (isCapacitorAndroid) await waitForEmbeddedApiReady();

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.params ?? {})) {
    query.set(key, String(value));
  }
  if (options.session) query.set("session", options.session);

  const search = query.toString();
  const response = await fetch(`${getBaseUrl()}${path}${search ? `?${search}` : ""}`, {
    method: options.method ?? "GET",
    credentials: "include",
    signal: options.signal,
    headers: options.session ? { "X-Kugou-Session": options.session } : {},
  });

  const data = (await response.json().catch(() => null)) as T & { error?: string };
  if (!response.ok) {
    throw Object.assign(new Error(data?.error || `请求失败（${response.status}）`), {
      status: response.status,
    });
  }
  return data as T;
};

/** 获取酷狗登录二维码 */
export const getKugouQr = (signal?: AbortSignal) => request<KugouQrResult>("/qr", { signal });

/** 轮询扫码状态 */
export const checkKugouQr = (session: string, signal?: AbortSignal) =>
  request<KugouCheckResult>("/qr/check", { params: { session }, signal });

/** 查询登录状态 */
export const getKugouMe = (session?: string) => request<KugouMeResult>("/me", { session });

/** 获取我喜欢歌单 */
export const getKugouLiked = (session: string, page = 1, pagesize = 300) =>
  request<KugouLikedResult>("/liked", {
    params: { page, pagesize },
    session,
  });

/** 获取每日推荐（无 session 时服务端返回匿名推荐） */
export const getKugouRecommendDaily = (session: string) =>
  request<KugouRecommendDailyResult>("/recommend/daily", { session });

/** 退出登录 */
export const logoutKugou = (session?: string) =>
  request<{ ok: boolean }>("/logout", { method: "POST", session });
