import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { HttpOptions } from "@capacitor/core";

type QueryValue = string | number | boolean | null | undefined;

export interface PlatformRequestOptions {
  method?: "GET" | "POST";
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
  body?: unknown;
  cookie?: string;
  timeout?: number;
  /** 响应解析方式，默认 json */
  parse?: "json" | "text";
}

const DEFAULT_TIMEOUT = 15000;

/**
 * Web 开发预览下，把第三方平台域名改写到 Vite 代理，绕开浏览器 CORS。
 * 安卓原生端走 CapacitorHttp，不需要该重写。
 */
const DEV_PROXY_ORIGINS: Array<[string, string]> = [
  ["https://c.y.qq.com", "/devproxy/qq-c"],
  ["https://u.y.qq.com", "/devproxy/qq-u"],
  ["http://mobilecdn.kugou.com", "/devproxy/kg-mobile"],
  ["https://mobilecdn.kugou.com", "/devproxy/kg-mobile"],
  ["https://krcs.kugou.com", "/devproxy/kg-krcs"],
  ["https://lyrics.kugou.com", "/devproxy/kg-lyrics"],
  ["https://trackercdn.kugou.com", "/devproxy/kg-tracker"],
  ["https://m.kugou.com", "/devproxy/kg-m"],
  ["https://search.kuwo.cn", "/devproxy/kuwo-search"],
  ["http://search.kuwo.cn", "/devproxy/kuwo-search"],
  ["https://antiserver.kuwo.cn", "/devproxy/kuwo-anti"],
  ["http://antiserver.kuwo.cn", "/devproxy/kuwo-anti"],
];

const rewriteDevProxyUrl = (url: string): string => {
  if (!import.meta.env?.DEV) return url;
  for (const [origin, prefix] of DEV_PROXY_ORIGINS) {
    if (url.startsWith(origin)) {
      return prefix + url.slice(origin.length);
    }
  }
  return url;
};

/**
 * 拼接查询参数
 * @param url 请求地址
 * @param query 查询参数
 * @returns 完整地址
 */
const buildUrl = (url: string, query?: Record<string, QueryValue>): string => {
  if (!query) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    search.append(key, String(value));
  }
  const queryString = search.toString();
  if (!queryString) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${queryString}`;
};

/**
 * 过滤浏览器不允许设置的请求头
 * @param headers 原始请求头
 * @returns 安全请求头
 */
const toBrowserHeaders = (headers: Record<string, string>): Record<string, string> => {
  if (typeof window === "undefined") return { ...headers };
  const blocked = new Set(["cookie", "referer", "origin", "user-agent", "host", "content-length"]);
  return Object.fromEntries(
    Object.entries(headers).filter(([key]) => !blocked.has(key.toLowerCase())),
  );
};

/**
 * 解析 JSON 文本
 * @param value 响应内容
 * @returns JSON 对象
 */
const parseJson = <T>(value: unknown): T => {
  if (typeof value !== "string") return value as T;
  const text = value.replace(/^\uFEFF/, "").trim();
  if (!text) throw new Error("接口返回为空");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("接口返回格式异常");
  }
};

/**
 * 使用原生 HTTP 请求
 * @param url 请求地址
 * @param options 请求参数
 * @returns 响应数据
 */
const requestNative = async <T>(url: string, options: PlatformRequestOptions): Promise<T> => {
  const timeout = options.timeout ?? DEFAULT_TIMEOUT;
  const headers: Record<string, string> = {
    Accept: "application/json, text/plain, */*",
    ...options.headers,
  };
  if (options.cookie) headers.Cookie = options.cookie;

  const method = options.method ?? "GET";
  const nativeOptions: HttpOptions = {
    url,
    method,
    headers,
    connectTimeout: timeout,
    readTimeout: timeout,
    responseType: "text",
  };
  if (options.body !== undefined) {
    nativeOptions.data =
      typeof options.body === "string" ? options.body : JSON.stringify(options.body);
  }

  const response = await CapacitorHttp.request(nativeOptions);
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`网络请求失败（HTTP ${response.status}）`);
  }
  if (options.parse === "text") {
    return (typeof response.data === "string" ? response.data : JSON.stringify(response.data)) as T;
  }
  return parseJson<T>(response.data);
};

/**
 * 使用浏览器 fetch 请求
 * @param url 请求地址
 * @param options 请求参数
 * @returns 响应数据
 */
const requestWeb = async <T>(url: string, options: PlatformRequestOptions): Promise<T> => {
  const timeout = options.timeout ?? DEFAULT_TIMEOUT;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const method = options.method ?? "GET";
  const headers = toBrowserHeaders({
    Accept: "application/json, text/plain, */*",
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  });

  try {
    const response = await fetch(url, {
      method,
      headers,
      body:
        options.body === undefined
          ? undefined
          : typeof options.body === "string"
            ? options.body
            : JSON.stringify(options.body),
      credentials: "include",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`网络请求失败（HTTP ${response.status}）`);
    }
    const textBody = await response.text();
    return options.parse === "text" ? (textBody as T) : parseJson<T>(textBody);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("网络请求超时");
    }
    throw error instanceof Error ? error : new Error(String(error));
  } finally {
    clearTimeout(timer);
  }
};

/**
 * 平台统一 HTTP 请求
 * @param url 请求地址
 * @param options 请求参数
 * @returns 响应数据
 */
export const platformRequest = async <T>(
  url: string,
  options: PlatformRequestOptions = {},
): Promise<T> => {
  const finalUrl = buildUrl(url, options.query);
  if (!/^https?:\/\//i.test(finalUrl)) {
    throw new Error("仅支持 http/https 请求");
  }
  return Capacitor.isNativePlatform()
    ? requestNative<T>(finalUrl, options)
    : requestWeb<T>(rewriteDevProxyUrl(finalUrl), options);
};

export interface PlatformProbeResult {
  status: number;
  contentType?: string;
  totalBytes?: number;
}

/**
 * 解析文件总大小：仅 200 响应可直接使用 content-length，206 必须依赖 content-range
 * @param status HTTP 状态
 * @param contentRange Content-Range
 * @param contentLength Content-Length
 * @returns 总字节数，未知时为 undefined
 */
const parseTotalBytes = (
  status: number,
  contentRange: string,
  contentLength: number,
): number | undefined => {
  if (status === 200) return contentLength || undefined;
  const total = Number(contentRange.split("/").pop());
  return Number.isFinite(total) && total > 0 ? total : undefined;
};

/**
 * 探测远端音频地址的状态与总大小（Range: bytes=0-0）
 * @param url 音频地址
 * @returns 探测结果
 */
export const platformProbe = async (url: string): Promise<PlatformProbeResult> => {
  const target = rewriteDevProxyUrl(url);
  if (Capacitor.isNativePlatform()) {
    // 原生端用 HEAD，避免部分 CDN 忽略 Range 时把整首歌曲下载进内存
    const response = await CapacitorHttp.request({
      url,
      method: "HEAD",
      connectTimeout: 8000,
      readTimeout: 8000,
      responseType: "text",
    });
    const headers = response.headers ?? {};
    const contentLength = Number(headers["content-length"] ?? headers["Content-Length"] ?? 0);
    return {
      status: response.status,
      contentType: headers["content-type"] ?? headers["Content-Type"],
      totalBytes: parseTotalBytes(response.status, "", contentLength),
    };
  }
  const response = await fetch(target, { headers: { Range: "bytes=0-0" } });
  const contentRange = response.headers.get("content-range") ?? "";
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  return {
    status: response.status,
    contentType: response.headers.get("content-type") ?? undefined,
    totalBytes: parseTotalBytes(response.status, contentRange, contentLength),
  };
};
