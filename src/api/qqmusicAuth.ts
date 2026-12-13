import axios from "axios";
import { isCapacitorAndroid } from "@/utils/env";
import { EMBEDDED_QQ_API_BASE_URL, waitForEmbeddedApiReady } from "@/utils/embeddedApi";
import type { SongType } from "@/types/main";

/**
 * QQ 音乐登录 / “我喜欢” 客户端接口。
 *
 * 注意：客户端只保存服务端返回的不透明 session id，QQ 登录 Cookie（qm_keyst 等）
 * 始终留在服务端，不会出现在浏览器存储或请求头中。
 */

/** 开发预览走 Vite 代理，安卓走内嵌 API 绝对地址 */
const DEV_QQ_BASE_URL = "/api/qqmusic";
const resolveQQBaseUrl = (): string =>
  isCapacitorAndroid ? EMBEDDED_QQ_API_BASE_URL : DEV_QQ_BASE_URL;

const client = axios.create({ timeout: 20000 });

/** 安卓端等待内嵌 API 就绪后再请求 */
const ensureReady = async () => {
  if (!isCapacitorAndroid) return;
  try {
    await waitForEmbeddedApiReady();
  } catch {
    // 交由具体请求报错
  }
};

const get = async <T>(path: string, params?: Record<string, unknown>): Promise<T> => {
  await ensureReady();
  const { data } = await client.get<T>(`${resolveQQBaseUrl()}${path}`, { params });
  return data;
};

const post = async <T>(path: string, body?: Record<string, unknown>): Promise<T> => {
  await ensureReady();
  const { data } = await client.post<T>(`${resolveQQBaseUrl()}${path}`, body);
  return data;
};

/** 二维码状态 */
export type QQCheckStatus =
  | "waiting"
  | "scanned"
  | "success"
  | "failed"
  | "expired"
  | "unknown";

export interface QQGetQrResponse {
  code: number;
  session: string;
  image: string;
}

export interface QQCheckResponse {
  code: number;
  status: QQCheckStatus;
  message?: string;
  loggedIn?: boolean;
  nickname?: string;
  uin?: string;
}

export interface QQMeResponse {
  loggedIn: boolean;
  nickname?: string;
  uin?: string;
}

/** Cookie 登录参数（qm_keyst 与 qqmusic_key 为同一凭证的不同写法） */
export interface QQCookieLoginParams {
  uin: string;
  qm_keyst?: string;
  qmKeyst?: string;
  qqmusic_key?: string;
  qqmusicKey?: string;
  music_key?: string;
  key?: string;
}

export interface QQCookieLoginResponse {
  code: number;
  session: string;
  loggedIn: boolean;
  nickname?: string;
  uin?: string;
  message?: string;
  error?: string;
}

export interface QQLikedResponse {
  code: number;
  songs: SongType[];
  total: number;
  cached?: boolean;
}

export interface QQRecommendDailyResponse {
  code: number;
  songs: SongType[];
  total: number;
  personalized: boolean;
  cached?: boolean;
}

/** 获取登录二维码（返回会话 id 与二维码图片 data URL） */
export const qqGetQr = (): Promise<QQGetQrResponse> => get<QQGetQrResponse>("/qr");

/** 检查扫码状态 */
export const qqCheckQr = (session: string): Promise<QQCheckResponse> =>
  get<QQCheckResponse>("/qr/check", { session });

/** Cookie 登录兜底：提交 uin + qm_keyst/qqmusic_key 建立服务端账号会话 */
export function qqCookieLogin(params: QQCookieLoginParams): Promise<QQCookieLoginResponse>;
export function qqCookieLogin(uin: string, key: string): Promise<QQCookieLoginResponse>;
export function qqCookieLogin(
  input: QQCookieLoginParams | string,
  key?: string,
): Promise<QQCookieLoginResponse> {
  const payload: QQCookieLoginParams =
    typeof input === "string" ? { uin: input, qm_keyst: key } : input;
  return post<QQCookieLoginResponse>("/cookie", { ...payload });
}

/** qqCookieLogin 的别名，方便不同调用方使用 */
export const qqLoginWithCookie = qqCookieLogin;

/** 获取当前登录信息 */
export const qqMe = (session: string): Promise<QQMeResponse> => get<QQMeResponse>("/me", { session });

/** 退出登录，销毁服务端会话 */
export const qqLogout = (session: string): Promise<{ code: number }> =>
  post<{ code: number }>("/logout", { session });

/** 拉取“我喜欢”歌曲 */
export const qqLiked = (session: string): Promise<QQLikedResponse> =>
  get<QQLikedResponse>("/liked", { session });

/** 拉取每日推荐（无 session 时服务端返回匿名推荐） */
export const qqRecommendDaily = (session: string): Promise<QQRecommendDailyResponse> =>
  get<QQRecommendDailyResponse>("/recommend/daily", { session });
