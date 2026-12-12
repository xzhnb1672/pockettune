import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { HttpOptions, HttpResponseType } from "@capacitor/core";
import type { PluginRequestOptions, PluginRequestResult } from "@/types/plugin";

const DEFAULT_TIMEOUT = 15000;
const MAX_TIMEOUT = 60000;

/**
 * 限制请求超时时间
 * @param timeout 原始超时
 * @returns 安全超时
 */
const normalizeTimeout = (timeout?: number): number => {
  if (!Number.isFinite(timeout)) return DEFAULT_TIMEOUT;
  return Math.min(Math.max(Number(timeout), 1), MAX_TIMEOUT);
};

/**
 * 规范化响应类型
 * @param responseType 插件声明的响应类型
 * @returns CapacitorHttp 支持的类型
 */
const normalizeResponseType = (
  responseType?: PluginRequestOptions["responseType"],
): HttpResponseType => {
  if (responseType === "json") return "json";
  if (responseType === "arraybuffer" || responseType === "blob") return responseType;
  return "text";
};

/**
 * 序列化插件请求体
 * @param body 插件请求体
 * @returns 可发送的请求体
 */
const normalizeBody = (
  body: PluginRequestOptions["body"],
): string | ArrayBuffer | Uint8Array | undefined => {
  if (body === undefined) return undefined;
  if (typeof body === "string") return body;
  if (body instanceof ArrayBuffer || body instanceof Uint8Array) return body;
  return JSON.stringify(body);
};

/**
 * 使用原生 CapacitorHttp 发起请求
 * @param url 请求地址
 * @param options 请求参数
 * @returns 统一响应
 */
const requestWithCapacitorHttp = async (
  url: string,
  options: PluginRequestOptions,
): Promise<PluginRequestResult> => {
  const timeout = normalizeTimeout(options.timeout);
  const nativeOptions: HttpOptions = {
    url,
    method: options.method ?? "GET",
    headers: options.headers,
    connectTimeout: timeout,
    readTimeout: timeout,
    responseType: normalizeResponseType(options.responseType),
  };
  const body = normalizeBody(options.body);
  if (body !== undefined) nativeOptions.data = body;
  if (options.redirect === "manual") nativeOptions.disableRedirects = true;

  const response = await CapacitorHttp.request(nativeOptions);
  // 原生层遇到 JSON 响应会忽略 text 声明，这里还原成文本
  const responseBody =
    (options.responseType === undefined || options.responseType === "text") &&
    response.data !== null &&
    typeof response.data === "object" &&
    !(response.data instanceof ArrayBuffer) &&
    !(response.data instanceof Uint8Array)
      ? JSON.stringify(response.data)
      : response.data;
  return {
    status: response.status,
    headers: response.headers ?? {},
    body: responseBody,
    url: response.url,
  };
};

/**
 * Web 预览下使用 fetch
 * @param url 请求地址
 * @param options 请求参数
 * @returns 统一响应
 */
const requestWithFetch = async (
  url: string,
  options: PluginRequestOptions,
): Promise<PluginRequestResult> => {
  const timeout = normalizeTimeout(options.timeout);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    // Web 开发预览：同源代理转发，绕开第三方接口的 CORS 限制
    const target =
      import.meta.env.DEV && /^https?:\/\//i.test(url) && !url.startsWith(location.origin)
        ? `/devproxy/plugin/${encodeURIComponent(url)}`
        : url;
    const response = await fetch(target, {
      method: options.method ?? "GET",
      headers: options.headers,
      body: normalizeBody(options.body) as BodyInit | undefined,
      redirect: options.redirect,
      signal: controller.signal,
    });

    let body: unknown;
    if (options.responseType === "arraybuffer") {
      body = await response.arrayBuffer();
    } else if (options.responseType === "blob") {
      body = await response.blob();
    } else {
      const text = await response.text();
      if (options.responseType === "json") {
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = text;
        }
      } else {
        body = text;
      }
    }

    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });

    // dev 代理会把上游最终地址放在自定义头里，还原给插件
    const proxiedFinalUrl = headers["x-splayer-final-url"];
    let finalUrl = response.url;
    if (proxiedFinalUrl) {
      try {
        finalUrl = decodeURIComponent(proxiedFinalUrl);
      } catch {
        /* 保持 response.url */
      }
    }

    return {
      status: response.status,
      headers,
      body,
      url: finalUrl,
    };
  } catch (error) {
    if (error && typeof error === "object" && (error as { name?: string }).name === "AbortError") {
      throw new Error(`请求超时（${timeout}ms）`);
    }
    throw error instanceof Error ? error : new Error(String(error));
  } finally {
    clearTimeout(timer);
  }
};

/**
 * 插件网络请求入口
 * @param url 请求地址
 * @param options 请求参数
 * @returns 统一响应
 */
export const pluginRequest = async (
  url: string,
  options: PluginRequestOptions = {},
): Promise<PluginRequestResult> => {
  if (!url || typeof url !== "string") throw new Error("请求地址不能为空");
  if (!/^https?:\/\//i.test(url)) throw new Error("插件只能请求 http/https 地址");

  try {
    if (Capacitor.isNativePlatform()) {
      return await requestWithCapacitorHttp(url, options);
    }
    return await requestWithFetch(url, options);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`网络请求失败：${message}`);
  }
};
