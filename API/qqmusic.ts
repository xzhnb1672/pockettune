/**
 * QQ 音乐登录 / “我喜欢”同步 —— 服务端实现
 *
 * 设计要点：
 * - 仅使用 Node 内置 http/https/crypto，保证在 Fastify（开发/桌面）与
 *   nodejs-mobile（安卓内嵌）两种运行时都能工作，不依赖 fetch。
 * - QQ 登录 Cookie 全程只保存在服务端内存会话，客户端只会拿到一个不透明的
 *   session id，绝不接触 qm_keyst 等敏感 Cookie。
 * - 会话带超时清理，避免内存泄漏。
 */
import http, { type IncomingHttpHeaders } from "http";
import https from "https";
import { randomBytes } from "crypto";
import { createSessionStore } from "./session-store";

/** QQ 登录二维码 appid（QQ 互联 网页扫码） */
const APPID = "716027609";
const PT_3RD_AID = "100497308";
const DAID = "383";
const OAUTH_REDIRECT_URI =
  "https://y.qq.com/portal/wx_redirect.html?login_type=1&surl=https://y.qq.com/";
const OAUTH_SCOPE = "get_user_info,get_app_friends";
const OAUTH_SHOW_REFERER =
  "https://graph.qq.com/oauth2.0/show?which=Login&display=pc&response_type=code" +
  `&client_id=${PT_3RD_AID}&redirect_uri=${encodeURIComponent(OAUTH_REDIRECT_URI)}` +
  `&scope=${encodeURIComponent(OAUTH_SCOPE)}&state=state`;
const QQ_LOGIN_ENDPOINTS = [
  "https://u.y.qq.com/cgi-bin/musicu.fcg",
  "https://szu.y.qq.com/cgi-bin/musicu.fcg",
] as const;

/** PC 网页版扫码/OAuth/musicu 均走桌面端协议，避免移动端 UA 触发 H5 分流 */
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/120.0.0.0 Safari/537.36";

const REQUEST_TIMEOUT = 15000;
/** 会话空闲超时：30 天（需跨 App 重启保存登录态，远长于单次进程生命周期） */
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000;
/** 清理间隔：5 分钟 */
const CLEAN_INTERVAL = 5 * 60 * 1000;

type CookieJar = Record<string, string>;

export interface QQLikedSong {
  id: number;
  qqId: number;
  name: string;
  artists: Array<{ id: number; name: string; cover?: string }>;
  album: { id: number; name: string; cover: string };
  cover: string;
  coverSize: { s: string; m: string; l: string; xl: string };
  duration: number;
  free: 0 | 1;
  mv: null;
  type: "song";
  source: "qqmusic";
  songmid: string;
  mediaMid: string;
  albumMid: string;
  albumId: number | string;
}

interface QQSession {
  id: string;
  qrsig: string;
  cookies: CookieJar;
  /** graph.qq.com 域专属 p_skey，避免被其他子域同名 Cookie 覆盖或遮蔽 */
  graphPskey: string;
  createdAt: number;
  lastActive: number;
  loggedIn: boolean;
  uin: string;
  nickname: string;
  /** “我喜欢” 歌单 dissid 缓存 */
  likedDissId: string;
  /** 我喜欢歌曲缓存（同一会话内短时复用） */
  likedCache: { songs: QQLikedSong[]; updatedAt: number } | null;
  /** 每日推荐缓存（同一会话内短时复用） */
  recommendCache?: { songs: QQLikedSong[]; personalized: boolean; updatedAt: number } | null;
}

export type QQCheckStatus =
  | "waiting"
  | "scanned"
  | "success"
  | "failed"
  | "expired"
  | "unknown";

export interface QQCheckResult {
  code: number;
  status: QQCheckStatus;
  message?: string;
  loggedIn?: boolean;
  nickname?: string;
  uin?: string;
}

export interface QQMeResult {
  loggedIn: boolean;
  nickname?: string;
  uin?: string;
}

export interface QQCookieLoginInput {
  uin?: string;
  musicid?: string;
  qm_keyst?: string;
  qmKeyst?: string;
  qqmusic_key?: string;
  qqmusicKey?: string;
  music_key?: string;
  key?: string;
}

export interface QQCookieLoginResult {
  code: number;
  session: string;
  loggedIn: boolean;
  uin: string;
  nickname?: string;
}

/** 二维码状态码映射：65 过期 / 66 未扫描 / 67 已扫描待确认 / 0 成功 */
const STATUS_BY_CODE: Record<number, QQCheckStatus> = {
  65: "expired",
  66: "waiting",
  67: "scanned",
  0: "success",
};

const sessions = new Map<string, QQSession>();

/* ------------------------------------------------------------------ */
/* 会话持久化（跨 App 重启保存登录态）                                 */
/* ------------------------------------------------------------------ */

/** 落盘的 QQ 会话字段：不含短时缓存，只保留恢复登录态所必需的数据 */
interface PersistedQQSession {
  id: string;
  qrsig: string;
  cookies: CookieJar;
  graphPskey: string;
  createdAt: number;
  lastActive: number;
  loggedIn: boolean;
  uin: string;
  nickname: string;
  likedDissId: string;
}

const qqSessionStore = createSessionStore<PersistedQQSession>("qq");

/** 把内存会话转成可落盘结构（丢弃 likedCache 等短时数据） */
const toPersistedQQSession = (session: QQSession): PersistedQQSession => ({
  id: session.id,
  qrsig: session.qrsig,
  cookies: session.cookies,
  graphPskey: session.graphPskey,
  createdAt: session.createdAt,
  lastActive: session.lastActive,
  loggedIn: session.loggedIn,
  uin: session.uin,
  nickname: session.nickname,
  likedDissId: session.likedDissId,
});

/** 持久化一个已登录会话（未登录/二维码中间态不落盘）；绝不打印 Cookie 值 */
const persistSession = (session: QQSession): void => {
  if (!session.loggedIn) return;
  void qqSessionStore.save(session.id, toPersistedQQSession(session));
};

/** 删除落盘会话（退出登录时调用） */
const removePersistedSession = (id: string): void => {
  if (!id) return;
  void qqSessionStore.delete(id);
};

let qqSessionsLoadPromise: Promise<void> | null = null;

/** 启动时把落盘会话读回内存；多次调用只执行一次 */
export const initQQSessionStore = (): Promise<void> => {
  if (!qqSessionsLoadPromise) {
    qqSessionsLoadPromise = (async () => {
      const entries = await qqSessionStore.loadAll(SESSION_TTL);
      let restored = 0;
      for (const entry of entries) {
        const data = entry.data;
        if (!data?.loggedIn || !data.id || !data.cookies) continue;
        if (sessions.has(data.id)) continue;
        sessions.set(data.id, {
          id: data.id,
          qrsig: data.qrsig || "",
          cookies: data.cookies,
          graphPskey: data.graphPskey || "",
          createdAt: data.createdAt || entry.savedAt,
          lastActive: data.lastActive || entry.savedAt,
          loggedIn: Boolean(data.loggedIn),
          uin: data.uin || "",
          nickname: data.nickname || "",
          likedDissId: data.likedDissId || "",
          likedCache: null,
        });
        restored += 1;
      }
      if (restored > 0) {
        console.log(`[qqmusic] 已从磁盘恢复 ${restored} 个登录会话`);
      }
    })();
  }
  return qqSessionsLoadPromise;
};

/* ------------------------------------------------------------------ */
/* 通用 HTTP / Cookie 工具                                             */
/* ------------------------------------------------------------------ */

interface HttpRequestOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeout?: number;
}

interface HttpResult {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** 发起一次基础 HTTP(S) 请求，返回完整响应 */
const httpRequest = (url: string, options: HttpRequestOptions = {}): Promise<HttpResult> => {
  return new Promise((resolve, reject) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }

    const client = parsed.protocol === "https:" ? https : http;
    const request = client.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        method: options.method || "GET",
        headers: {
          "User-Agent": UA,
          "Accept-Encoding": "identity",
          ...options.headers,
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            status: response.statusCode || 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );

    request.on("error", reject);
    request.setTimeout(options.timeout || REQUEST_TIMEOUT, () => {
      request.destroy(new Error("请求超时"));
    });

    if (options.body) request.write(options.body);
    request.end();
  });
};

/** 读取 Set-Cookie 头为字符串数组 */
const readSetCookies = (headers: IncomingHttpHeaders): string[] => {
  const raw = headers["set-cookie"];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
};

/** 登录关键 Cookie：空值不得覆盖已有非空值 */
const PROTECTED_COOKIES = new Set([
  "p_skey",
  "skey",
  "p_lskey",
  "lskey",
  "qm_keyst",
  "qqmusic_key",
  "music_key",
  "musickey",
  "p_uin",
  "uin",
  "qqmusic_uin",
  "pt4_token",
  "pt_oauth_token",
  "superkey",
  "supertoken",
  "airkey",
]);

/**
 * 一次性凭证类 Cookie：跨域同名冲突时保留首个非空值。
 * 这类值一旦被另一域的后续 hop 覆盖，往往就换不到票了。
 */
const KEEP_FIRST_COOKIES = new Set([
  "p_skey",
  "skey",
  "p_lskey",
  "lskey",
  "qm_keyst",
  "qqmusic_key",
  "music_key",
  "musickey",
  "pt4_token",
  "pt_oauth_token",
  "superkey",
  "supertoken",
  "airkey",
]);

export interface ParsedSetCookie {
  name: string;
  value: string;
  domain: string;
}

export interface AbsorbCookiesOptions {
  /** 本次响应的请求域名，用于识别 graph.qq.com 域 p_skey */
  sourceHost?: string;
  /** 是否允许新非空值覆盖已有音乐凭证（例如 QQLogin 换票返回） */
  allowOverwriteMusicKey?: boolean;
  /** 识别到 graph.qq.com 域的 p_skey 时回调 */
  onGraphPskey?: (value: string) => void;
}

/** 解析单条 Set-Cookie 头的 name / value / domain */
export const parseSetCookieEntry = (line: string): ParsedSetCookie | null => {
  const parts = line.split(";");
  const firstPart = parts[0];
  if (!firstPart) return null;
  const eq = firstPart.indexOf("=");
  if (eq < 0) return null;
  const name = firstPart.slice(0, eq).trim();
  const value = firstPart.slice(eq + 1).trim();
  if (!name) return null;

  let domain = "";
  for (let i = 1; i < parts.length; i++) {
    const attr = parts[i].trim();
    const attrEq = attr.indexOf("=");
    if (attrEq < 0) continue;
    if (attr.slice(0, attrEq).trim().toLowerCase() === "domain") {
      domain = attr.slice(attrEq + 1).trim().toLowerCase().replace(/^\.+/, "");
      break;
    }
  }
  return { name, value, domain };
};

const isMusicKeyName = (name: string): boolean =>
  (MUSIC_KEY_COOKIES as readonly string[]).includes(name);

/**
 * 把 Set-Cookie 写入 Cookie 罐。
 * 登录跳转链里同一个 Cookie 名会跨域重复下发：
 * - 关键 Cookie 空值不覆盖已有非空值；
 * - graph.qq.com 域下发的 p_skey 始终保留并同步给 onGraphPskey，避免被 ptlogin2/y.qq.com 遮蔽；
 * - QQLogin 换票返回的新音乐凭证允许覆盖旧值。
 */
export const absorbCookies = (
  jar: CookieJar,
  setCookies: string[],
  options: AbsorbCookiesOptions = {},
) => {
  const sourceHost = (options.sourceHost || "").toLowerCase();
  for (const line of setCookies) {
    const parsed = parseSetCookieEntry(line);
    if (!parsed) continue;
    const { name, value, domain } = parsed;

    const existing = jar[name];
    if (!PROTECTED_COOKIES.has(name)) {
      jar[name] = value;
      continue;
    }
    if (!value) {
      if (existing) {
        console.log(`[qqmusic] Cookie 空值忽略 name=${name} keepLen=${existing.length}`);
        continue;
      }
      jar[name] = "";
      continue;
    }

    const isGraphPskey =
      name === "p_skey" &&
      (domain === "graph.qq.com" || (!domain && /(^|\.)graph\.qq\.com$/.test(sourceHost)));
    if (isGraphPskey) {
      options.onGraphPskey?.(value);
      jar[name] = value;
      continue;
    }

    if (options.allowOverwriteMusicKey && isMusicKeyName(name)) {
      jar[name] = value;
      continue;
    }

    if (KEEP_FIRST_COOKIES.has(name) && existing && existing !== value) {
      console.log(
        `[qqmusic] Cookie 同名冲突保留首个 name=${name} ` +
          `keepLen=${existing.length} dropLen=${value.length}`,
      );
      continue;
    }
    jar[name] = value;
  }
};

/** 日志里重点关注的 Cookie（只打印长度，不打印值） */
const KEY_LOG_COOKIES = [
  "p_skey",
  "skey",
  "qm_keyst",
  "qqmusic_key",
  "pt4_token",
  "pt_oauth_token",
] as const;

/** 关键 Cookie 的存在性与长度摘要，例如 p_skey:32,skey:none */
const getKeyCookieSummary = (jar: CookieJar): string =>
  KEY_LOG_COOKIES.map((name) => {
    const value = jar[name];
    return `${name}:${value === undefined ? "none" : value.length}`;
  }).join(",");

/** Cookie 罐 → 请求头 */
const buildCookieHeader = (jar: CookieJar): string =>
  Object.keys(jar)
    .map((key) => `${key}=${jar[key]}`)
    .join("; ");

/** QQ hash33，用于 ptqrtoken */
const hash33 = (input: string): number => {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash += (hash << 5) + input.charCodeAt(i);
  }
  return hash & 0x7fffffff;
};

/** 由 skey 计算 g_tk（QQ 网页接口通用签名） */
const computeGtk = (skey: string): number => {
  let hash = 5381;
  for (let i = 0; i < skey.length; i++) {
    hash += (hash << 5) + skey.charCodeAt(i);
  }
  return hash & 0x7fffffff;
};

/** 从当前会话 Cookie 计算 g_tk（QQ 网页接口使用 skey，qm_keyst 不是 g_tk 的输入） */
const getSessionGtk = (session: QQSession): number => {
  const jar = session.cookies;
  const skey = jar.skey || jar.p_skey || jar.qqmusic_key || jar.qm_keyst || "";
  return skey ? computeGtk(skey) : 5381;
};

/** 规范 uin：去掉前缀 o，仅保留数字 */
const normalizeUin = (raw: string): string => {
  const digits = String(raw || "").replace(/\D/g, "");
  return digits.replace(/^0+(\d)/, "$1");
};

/** QQ 音乐音乐凭证 Cookie 名（qm_keyst / qqmusic_key 为同一凭证的不同写法） */
const MUSIC_KEY_COOKIES = ["qm_keyst", "qqmusic_key", "music_key", "musickey"] as const;

/** 是否已拿到 QQ 音乐音乐凭证 */
const hasMusicKey = (jar: CookieJar): boolean =>
  MUSIC_KEY_COOKIES.some((name) => Boolean(jar[name]));

/** 取 QQ 音乐音乐凭证值 */
const getMusicKey = (jar: CookieJar): string => {
  for (const name of MUSIC_KEY_COOKIES) {
    if (jar[name]) return jar[name];
  }
  return "";
};

/** musicu.fcg 的 g_tk 优先使用音乐凭证计算 */
const getMusicuGtk = (session: QQSession): number => {
  const musicKey = getMusicKey(session.cookies);
  return musicKey ? computeGtk(musicKey) : getSessionGtk(session);
};

/** musicu.fcg 需要的账号鉴权参数（与 Cookie 一起使用） */
const getMusicAuthParams = (session: QQSession): Record<string, string> => {
  const musicKey = getMusicKey(session.cookies);
  return {
    ...(session.uin ? { qq: session.uin } : {}),
    ...(musicKey ? { authst: musicKey } : {}),
  };
};

/** 取 Set-Cookie 的 Cookie 名（不读取值） */
const getSetCookieName = (line: string): string => line.split("=")[0]?.trim() || "?";

/** 取 Cookie 名集合，用于诊断日志（不输出值） */
const getCookieNames = (jar: CookieJar): string => Object.keys(jar).sort().join(",") || "-";

/** 安全提取 URL 域名，用于诊断日志（不输出完整 URL，避免泄露 ptsigx 等参数） */
const safeHost = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return "-";
  }
};

/** 登录关键字段是否存在的诊断信息（只输出 yes/no） */
const getLoginStateFlags = (session: QQSession): string => {
  const jar = session.cookies;
  return [
    `uin=${session.uin ? "yes" : "no"}`,
    `skey=${jar.skey ? "yes" : "no"}(len=${jar.skey?.length ?? 0})`,
    `p_skey=${jar.p_skey ? "yes" : "no"}(len=${jar.p_skey?.length ?? 0})`,
    `qm_keyst=${jar.qm_keyst ? "yes" : "no"}(len=${jar.qm_keyst?.length ?? 0})`,
    `qqmusic_key=${jar.qqmusic_key ? "yes" : "no"}(len=${jar.qqmusic_key?.length ?? 0})`,
  ].join(" ");
};

/** 登录诊断日志：只打印域名、Cookie 名和字段是否存在，绝不打印 Cookie 值 */
const logLoginDiagnostics = (stage: string, session: QQSession, urls: string[] = []) => {
  const hosts = [...new Set(urls.map((url) => safeHost(url)))].join(",") || "-";
  console.log(
    `[qqmusic][diag] ${stage} redirectHosts=${hosts} cookieNames=[${getCookieNames(
      session.cookies,
    )}] ${getLoginStateFlags(session)}`,
  );
};

/* ------------------------------------------------------------------ */
/* 会话管理                                                           */
/* ------------------------------------------------------------------ */

/** 拿到会话，刷新活跃时间；不存在返回 null */
const touchSession = (id: string): QQSession | null => {
  const session = sessions.get(id);
  if (!session) return null;
  session.lastActive = Date.now();
  return session;
};

/** 定期清理超时会话并刷新落盘时间（unref，避免阻止进程退出） */
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.lastActive > SESSION_TTL) {
      sessions.delete(id);
      removePersistedSession(id);
      continue;
    }
    // 仍在活跃的登录会话定期刷新 savedAt，让 30 天 TTL 从“最近使用”起算
    if (session.loggedIn) persistSession(session);
  }
}, CLEAN_INTERVAL);
if (typeof cleanupTimer.unref === "function") cleanupTimer.unref();

/* ------------------------------------------------------------------ */
/* 二维码登录                                                         */
/* ------------------------------------------------------------------ */

/** 请求 QQ 登录二维码，创建独立会话，返回 session id 与图片 data URL */
export const createQrSession = async (): Promise<{ session: string; image: string }> => {
  const id = randomBytes(16).toString("hex");
  const ts = Date.now();
  const jar: CookieJar = {};
  // 先访问 xlogin 获取 pt_login_sig，提高 ptqrlogin 的成功率（失败不影响出码）
  try {
    const xloginUrl =
      "https://xui.ptlogin2.qq.com/cgi-bin/xlogin?" +
      new URLSearchParams({
        appid: APPID,
        daid: DAID,
        style: "33",
        login_text: "登录",
        hide_title_bar: "1",
        hide_border: "1",
        target: "self",
        s_url: "https://graph.qq.com/oauth2.0/login_jump",
        pt_3rd_aid: PT_3RD_AID,
        theme: "2",
      }).toString();
    const entry = await httpRequest(xloginUrl, {
      headers: { Referer: "https://xui.ptlogin2.qq.com/" },
    });
    absorbCookies(jar, readSetCookies(entry.headers));
  } catch {
    // xlogin 仅用于补充 pt_login_sig，失败时继续请求二维码
  }

  const url =
    `https://ssl.ptlogin2.qq.com/ptqrshow?appid=${APPID}&e=2&l=M&s=3&d=72&v=4` +
    `&t=${ts}&daid=${DAID}&pt_3rd_aid=${PT_3RD_AID}`;

  const response = await httpRequest(url, {
    headers: {
      Cookie: buildCookieHeader(jar),
      Referer: "https://xui.ptlogin2.qq.com/",
    },
  });

  if (response.status !== 200 || response.body.length === 0) {
    throw new Error(`获取二维码失败（HTTP ${response.status}）`);
  }

  absorbCookies(jar, readSetCookies(response.headers));
  const qrsig = jar.qrsig || "";
  if (!qrsig) {
    throw new Error("获取二维码失败：响应缺少 qrsig");
  }

  sessions.set(id, {
    id,
    qrsig,
    cookies: jar,
    graphPskey: "",
    createdAt: Date.now(),
    lastActive: Date.now(),
    loggedIn: false,
    uin: "",
    nickname: "",
    likedDissId: "",
    likedCache: null,
  });

  return {
    session: id,
    image: `data:image/png;base64,${response.body.toString("base64")}`,
  };
};

interface FollowRedirectOptions {
  /** 请求 Referer */
  referer?: string;
  /** 最大跳转次数 */
  maxHops?: number;
  /** 单次请求超时 */
  timeout?: number;
  /** 日志标签 */
  label?: string;
  /** 收集从跳转 URL / 2xx HTML 中提取到的 OAuth code */
  codeSink?: string[];
}

/** 2xx HTML 最多扫描的字节数，避免把大页面整段读进内存 */
const HTML_BODY_LIMIT = 200 * 1024;

/** 只解码 HTML 中常见的实体，避免把普通文本改坏 */
const decodeHtmlEntities = (text: string): string =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&#0*38;/g, "&")
    .replace(/&#x26;/gi, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#x27;/gi, "'");

/** 扫描 HTML/JS 前做归一化：实体、转义斜杠、\x26 / & */
const normalizeScanText = (text: string): string =>
  decodeHtmlEntities(text)
    .replace(/\\\//g, "/")
    .replace(/\\x26/gi, "&")
    .replace(/\\u0026/gi, "&");

/** 判断是否像 QQ OAuth code：过滤 code=0/1000 等状态码，允许 >=16 位纯数字/十六进制或含字母的 >=8 位串 */
const isLikelyOAuthCode = (value: string): boolean => {
  if (!/^[A-Za-z0-9_\-.~]+$/.test(value)) return false;
  if (value.length >= 16) return true;
  return value.length >= 8 && /[A-Za-z]/.test(value);
};

/** decodeURIComponent 的容错版本 */
const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** 去重后把 code 写入收集器（未传收集器时只做校验） */
const pushOAuthCode = (sink: string[] | undefined, rawCode: string) => {
  const code = safeDecode(String(rawCode || "").trim());
  if (!sink || !code || sink.includes(code)) return;
  sink.push(code);
};

/**
 * 从 2xx HTML/JS/JSON 文本中提取 OAuth code。
 * 服务端不执行 JS，只能解析文本里的跳转地址、回调 JSON 与内联变量。
 * 覆盖：wx_redirect.html?code=...、JSON callback、`"code":"..."`、`code="..."`、`window.location` 中的 `code=...`。
 */
export const extractOAuthCodesFromHtml = (html: string, sink?: string[]): string[] => {
  const codes: string[] = [];
  const text = normalizeScanText(html);
  const add = (raw: string, requireLikely = true) => {
    const code = safeDecode(raw).trim();
    if (!code || codes.includes(code)) return;
    if (requireLikely && !isLikelyOAuthCode(code)) return;
    codes.push(code);
    pushOAuthCode(sink, code);
  };

  // 0) 若整段是 JSON（例如 qlogin_v2 表单返回的 {"ret":0,"callback":"...code=..."}）
  const trimmed = text.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      for (const field of ["callback", "url", "redirect_uri", "redirectUrl"]) {
        if (typeof parsed[field] === "string") {
          const fromUrl = extractOAuthCode(parsed[field] as string);
          if (fromUrl) add(fromUrl, false);
        }
      }
      if (typeof parsed.code === "string") add(parsed.code, true);
    } catch {
      // 非合法 JSON 时继续按文本正则扫描
    }
  }

  // 1) 官方回调页：wx_redirect.html?...code=...（含 URL 编码形式）
  for (const match of text.matchAll(
    /wx_redirect\.html[^"'<>\s]*?(?:[?&#](?:amp;)?|%3[fF]|%26)code(?:=|%3[dD])([^&"'<>\s%\\]+)/gi,
  )) {
    add(match[1], false);
  }
  // 2) JSON / JS 内联："code":"..." / 'code':'...' / code: "..." / code = "..."
  for (const match of text.matchAll(/(?:["']code["']|\bcode)\s*[:=]\s*["']([^"']+)["']/gi)) {
    add(match[1], true);
  }
  // 3) 跳转 URL / JS location：...&code=... / #code=...
  for (const match of text.matchAll(/[?&#](?:amp;)?code=([^&"'<>\s\\#]+)/gi)) {
    add(match[1], true);
  }
  return codes;
};

/**
 * 从 HTML/JS 中找出下一步可跟随的授权地址。
 * 覆盖 graph.qq.com/oauth2.0/authorize、show、wx_redirect.html 与 JS location.href。
 */
const extractFollowupAuthUrl = (html: string): string => {
  const text = normalizeScanText(html);
  const patterns = [
    /https?:\/\/y\.qq\.com\/portal\/wx_redirect\.html\?[^"'<>\s\\]+/i,
    /https?:\/\/graph\.qq\.com\/oauth2\.0\/authorize\?[^"'<>\s\\]+/i,
    /["'](\/oauth2\.0\/authorize\?[^"'<>\s\\]+)["']/i,
    /https?:\/\/graph\.qq\.com\/oauth2\.0\/show\?[^"'<>\s\\]+/i,
    /(?:window|top|self)?\.?location(?:\.href)?\s*=\s*["'](https?:\/\/[^"']+)["']/i,
    /(?:window|top|self)?\.?location\.replace\(\s*["'](https?:\/\/[^"']+)["']\s*\)/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (!match) continue;
    const raw = match[1] || match[0];
    try {
      const resolved = new URL(raw, "https://graph.qq.com");
      // 只跟随 QQ 互联与 QQ 音乐相关域名，避免跳到无关外链
      if (!/(^|\.)(qq\.com|gtimg\.cn)$/i.test(resolved.hostname)) continue;
      return resolved.toString();
    } catch {
      continue;
    }
  }
  return "";
};

/** 从 meta refresh 中提取下一步地址 */
const extractMetaRefreshUrl = (html: string): string => {
  const text = normalizeScanText(html);
  const match = /http-equiv=["']?refresh["']?[^>]*content=["'][^"']*url=([^"']+)["']/i.exec(text);
  if (!match) return "";
  try {
    return new URL(match[1].trim(), "https://graph.qq.com").toString();
  } catch {
    return "";
  }
};

/** 响应是否像可扫描的文本（HTML / JS / JSON / 纯文本） */
const isScannableTextResponse = (headers: IncomingHttpHeaders, bodyText: string): boolean => {
  const contentType = String(headers["content-type"] || "");
  const trimmed = bodyText.trimStart();
  return (
    /html|javascript|json|text\/plain/i.test(contentType) ||
    trimmed.startsWith("<") ||
    trimmed.startsWith("{")
  );
};

export interface ExtractedResponseOAuth {
  codes: string[];
  locationUrl: string;
  followupUrl: string;
}

/**
 * 纯函数：从单次 HTTP 响应（Location 头 + 文本 Body）中提取 OAuth code 与下一跳地址。
 * 便于本地离线单元测试。
 */
export const extractOAuthCodesFromResponse = (
  headers: IncomingHttpHeaders,
  bodyText: string,
  baseUrl = "https://graph.qq.com",
): ExtractedResponseOAuth => {
  const codes: string[] = [];
  const location = headers.location;
  const locationText = Array.isArray(location) ? location[0] : location;
  let locationUrl = "";
  if (locationText) {
    try {
      locationUrl = new URL(locationText, baseUrl).toString();
    } catch {
      locationUrl = locationText;
    }
    pushOAuthCode(codes, extractOAuthCode(locationUrl));
  }

  let followupUrl = "";
  if (bodyText && isScannableTextResponse(headers, bodyText)) {
    extractOAuthCodesFromHtml(bodyText, codes);
    if (!codes.length && !locationUrl) {
      followupUrl = extractFollowupAuthUrl(bodyText) || extractMetaRefreshUrl(bodyText);
    }
  }
  return { codes, locationUrl, followupUrl };
};

/**
 * 跟随跳转链并收集每一跳的 Set-Cookie。
 * 重点覆盖 ptuiCB 返回的 https://ptlogin2.qq.com/check_sig?... 跳转；
 * 2xx HTML 响应会扫描 body（最多 200KB），提取 code 或下一跳 authorize 地址。
 * 返回实际访问过的 URL 列表，供 uin 兜底提取和诊断日志使用。
 */
const followLoginRedirect = async (
  session: QQSession,
  startUrl: string,
  options: FollowRedirectOptions = {},
): Promise<string[]> => {
  const maxHops = options.maxHops ?? 10;
  const label = options.label || "登录跳转";
  const codeSink = options.codeSink;
  const visitedUrls: string[] = [];
  const visited = new Set<string>();
  let url = String(startUrl || "")
    .replace(/&amp;/g, "&")
    .trim();
  let referer = options.referer || "https://xui.ptlogin2.qq.com/";

  for (let hop = 0; hop < maxHops && url; hop++) {
    const currentUrl = url;
    if (visited.has(currentUrl)) break;
    visited.add(currentUrl);
    visitedUrls.push(currentUrl);
    // 起点或跳转地址自身可能就带 code
    pushOAuthCode(codeSink, extractOAuthCode(currentUrl));

    let response: HttpResult;
    try {
      response = await httpRequest(currentUrl, {
        headers: {
          Cookie: buildCookieHeader(session.cookies),
          Referer: referer,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        timeout: options.timeout,
      });
    } catch (error) {
      console.warn(
        `[qqmusic] ${label}请求失败 host=${safeHost(currentUrl)} error=${(error as Error).message}`,
      );
      break;
    }

    const setCookies = readSetCookies(response.headers);
    const currentHost = safeHost(currentUrl);
    absorbCookies(session.cookies, setCookies, {
      sourceHost: currentHost,
      onGraphPskey: (val) => {
        session.graphPskey = val;
      },
    });
    console.log(
      `[qqmusic] ${label} hop=${hop + 1} host=${currentHost} status=${response.status} ` +
        `setCookies=[${[...new Set(setCookies.map(getSetCookieName))].sort().join(",") || "-"}] ` +
        `keyCookies={${getKeyCookieSummary(session.cookies)}} graphPskeyLen=${session.graphPskey.length}`,
    );

    const bodyText = response.body.subarray(0, HTML_BODY_LIMIT).toString("utf8");
    const extracted = extractOAuthCodesFromResponse(response.headers, bodyText, currentUrl);
    for (const code of extracted.codes) pushOAuthCode(codeSink, code);

    if (response.status >= 300 && response.status < 400 && extracted.locationUrl) {
      // 如果 Location 里已经拿到 code（例如 wx_redirect.html?...&code=...），不必再多跳一趟
      if (extracted.codes.length) {
        visitedUrls.push(extracted.locationUrl);
        console.log(
          `[qqmusic] ${label} hop=${hop + 1} location 命中 code count=${extracted.codes.length} ` +
            `lens=[${extracted.codes.map((c) => c.length).join(",")}]`,
        );
        break;
      }
      url = extracted.locationUrl;
      referer = currentUrl;
      continue;
    }

    // 2xx：服务端不执行 JS，保留并扫描 HTML/JS/JSON 文本里的 code 与下一跳
    if (
      response.status >= 200 &&
      response.status < 300 &&
      bodyText &&
      isScannableTextResponse(response.headers, bodyText)
    ) {
      console.log(
        `[qqmusic] ${label} hop=${hop + 1} bodyScan bodyLen=${bodyText.length} ` +
          `codeCount=${extracted.codes.length} codeLens=[${extracted.codes
            .map((code) => code.length)
            .join(",")}] followup=${
            extracted.followupUrl ? `yes(${safeHost(extracted.followupUrl)})` : "no"
          }`,
      );
      if (!extracted.codes.length && extracted.followupUrl && !visited.has(extracted.followupUrl)) {
        url = extracted.followupUrl;
        referer = currentUrl;
        continue;
      }
    }
    break;
  }

  return visitedUrls;
};

/** 尝试拉取昵称（best-effort，失败不影响登录） */
const fetchNickname = async (session: QQSession): Promise<string> => {
  if (!session.uin) return "";
  const gtk = getSessionGtk(session);
  const url =
    `https://c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg?cid=205360838` +
    `&ct=20&format=json&loginUin=${encodeURIComponent(session.uin)}&hostUin=0` +
    `&userid=${encodeURIComponent(session.uin)}` +
    `&reqfrom=1&g_tk=${gtk}`;
  try {
    const response = await httpRequest(url, {
      headers: {
        Cookie: buildCookieHeader(session.cookies),
        Referer: "https://y.qq.com/",
      },
    });
    const data = JSON.parse(response.body.toString("utf8"));
    const nick =
      data?.data?.creator?.nick || data?.data?.creator?.encrypt_uin || data?.nick || "";
    return String(nick || "").trim();
  } catch {
    return "";
  }
};

/** 从跳转 URL 的查询参数中提取 uin（ptuiCB 的 check_sig URL 会在 uin 参数里带账号） */
const extractUinFromUrl = (url: string): string => {
  if (!url) return "";
  try {
    const parsed = new URL(url.replace(/&amp;/g, "&"));
    return parsed.searchParams.get("uin") || parsed.searchParams.get("pt_uin") || "";
  } catch {
    return "";
  }
};

/** 在登录接口返回对象中递归查找 uin（兼容不同接口的嵌套结构） */
const findUinValue = (input: unknown, depth = 0): string => {
  if (!input || depth > 5) return "";
  if (typeof input !== "object") return "";
  const record = input as Record<string, unknown>;
  for (const key of ["uin", "musicid", "musicId", "str_musicid", "strMusicid", "qqmusic_uin"]) {
    const uin = normalizeUin(String(record[key] ?? ""));
    if (uin && uin !== "0") return uin;
  }
  for (const value of Object.values(record)) {
    const uin = findUinValue(value, depth + 1);
    if (uin) return uin;
  }
  return "";
};

/** 提取接口返回的昵称 */
const findNicknameValue = (input: unknown): string => {
  if (!input || typeof input !== "object") return "";
  const record = input as Record<string, unknown>;
  return String(record.nick || record.nickname || record.nickName || "").trim();
};

/** 从 URL 查询参数或 hash 中提取 OAuth code（日志只打印长度，不打印值） */
export const extractOAuthCode = (url: string): string => {
  const text = String(url || "")
    .replace(/&amp;/g, "&")
    .trim();
  if (!text) return "";
  let candidate = "";
  try {
    const parsed = new URL(text, "https://y.qq.com/");
    candidate = (parsed.searchParams.get("code") || "").trim();
    if (!candidate && parsed.hash) {
      const hashMatch = /(?:^|[#&])code=([^&]+)/.exec(parsed.hash);
      if (hashMatch) candidate = safeDecode(hashMatch[1]).trim();
    }
  } catch {
    const match = /[?&#]code=([^&#]+)/.exec(text);
    if (!match) return "";
    candidate = safeDecode(match[1]).trim();
  }
  // 过滤掉 code=0 之类的状态字段，避免把错误码当 OAuth code 去换票
  return isLikelyOAuthCode(candidate) ? candidate : "";
};

/** 汇总多个候选 URL 中的 OAuth code，去重并保持出现顺序 */
const collectOAuthCodes = (urls: string[]): string[] => {
  const codes: string[] = [];
  for (const url of urls) {
    const code = extractOAuthCode(url);
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
};

/** 生成与 qlogin_v2.js 一致的大写 UUID v4，用于 graph.qq.com/oauth2.0/authorize 的 ui Cookie 与表单参数 */
export const generateAuthorizeUiUuid = (): string => {
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex").toUpperCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** 构造 graph.qq.com/oauth2.0/authorize 表单参数（对齐 qlogin_v2.js Q.agree） */
export const buildAuthorizeFormParams = (options: {
  pSkey: string;
  ui: string;
  authTime?: number;
}): string => {
  const gtk = options.pSkey ? computeGtk(options.pSkey) : 5381;
  const form = new URLSearchParams({
    response_type: "code",
    client_id: PT_3RD_AID,
    redirect_uri: OAUTH_REDIRECT_URI,
    scope: OAUTH_SCOPE,
    state: "state",
    switch: "",
    from_ptlogin: "1",
    src: "1",
    update_auth: "1",
    openapi: "1010_1030",
    g_tk: String(gtk),
    auth_time: String(options.authTime ?? Date.now()),
    ui: options.ui,
  });
  return form.toString();
};

interface QqLoginDataPayload {
  musickey?: string;
  musicKey?: string;
  music_key?: string;
  qm_keyst?: string;
  qqmusic_key?: string;
  qqmusicKey?: string;
  str_musickey?: string;
  strMusicKey?: string;
  str_musicid?: string | number;
  musicid?: string | number;
  musicId?: string | number;
  uin?: string | number;
  qqmusic_uin?: string | number;
  nick?: string;
  nickname?: string;
  nickName?: string;
  errMsg?: string;
  errtip?: string;
  msg?: string;
  data?: QqLoginDataPayload;
}

interface QqLoginItem {
  code?: number;
  data?: QqLoginDataPayload;
}

interface QqLoginResponse {
  code?: number;
  req?: QqLoginItem;
  req_0?: QqLoginItem;
  req1?: QqLoginItem;
}

export interface ParsedQqLoginResponse {
  ok: boolean;
  httpCode: number;
  reqCode: number;
  musicKey: string;
  musicId: string;
  nickname: string;
  errMsg: string;
}

/** 构造 QQConnectLogin.LoginServer/QQLogin 请求体（严格对齐官方 wx_redirect.html） */
export const buildQqLoginRequestBody = (code: string, gtk: number, uin?: string): string =>
  JSON.stringify({
    comm: {
      ct: 24,
      cv: 0,
      platform: "yqq",
      g_tk: gtk,
      ...(uin ? { uin } : {}),
    },
    req: {
      module: "QQConnectLogin.LoginServer",
      method: "QQLogin",
      param: { code },
    },
  });

/** 纯函数：解析 musicu.fcg QQLogin 响应，兼容 req / req_0 / req1 及多种 musickey 字段名 */
export const parseQqLoginResponse = (text: string): ParsedQqLoginResponse => {
  let data: QqLoginResponse | null = null;
  try {
    data = JSON.parse(text) as QqLoginResponse | null;
  } catch {
    return {
      ok: false,
      httpCode: -1,
      reqCode: -1,
      musicKey: "",
      musicId: "",
      nickname: "",
      errMsg: "non-json",
    };
  }
  const item = data?.req ?? data?.req_0 ?? data?.req1;
  const payload = item?.data ?? {};
  const nested = payload.data ?? {};
  const httpCode = Number(data?.code ?? -1);
  const reqCode = Number(item?.code ?? data?.code ?? -1);
  const musicKey = String(
    payload.musickey ||
      payload.musicKey ||
      payload.music_key ||
      payload.qm_keyst ||
      payload.qqmusic_key ||
      payload.qqmusicKey ||
      payload.str_musickey ||
      payload.strMusicKey ||
      nested.musickey ||
      nested.musicKey ||
      nested.qm_keyst ||
      nested.qqmusic_key ||
      "",
  ).trim();
  const musicId = normalizeUin(
    String(
      payload.str_musicid ||
        payload.musicid ||
        payload.musicId ||
        payload.qqmusic_uin ||
        payload.uin ||
        nested.str_musicid ||
        nested.musicid ||
        "",
    ),
  );
  const nickname = String(
    payload.nick || payload.nickname || payload.nickName || nested.nick || "",
  ).trim();
  const errMsg = String(payload.errMsg || payload.errtip || payload.msg || "").trim();
  return {
    ok: true,
    httpCode,
    reqCode,
    musicKey,
    musicId: musicId && musicId !== "0" ? musicId : "",
    nickname,
    errMsg,
  };
};

interface QqLoginAttemptDiag {
  success: boolean;
  httpStatus: number;
  reqCode: number;
  hasMusicKey: boolean;
  errMsg: string;
}

/**
 * 用 OAuth code 调 musicu.fcg 的 QQConnectLogin.LoginServer/QQLogin 换 musickey。
 * 请求结构对齐 y.qq.com/portal/wx_redirect.html 官方页面：
 * JSON 字符串 body + application/x-www-form-urlencoded，字段为 { comm, req }。
 */
const requestQqMusicKeyByCode = async (
  session: QQSession,
  code: string,
  source: string,
): Promise<QqLoginAttemptDiag> => {
  const jar = session.cookies;
  // 官方页面按 qqmusic_key -> p_skey -> skey -> p_lskey -> lskey 的顺序取 g_tk
  const gtkKey = jar.qqmusic_key || jar.p_skey || jar.skey || jar.p_lskey || jar.lskey || "";
  const gtk = gtkKey ? computeGtk(gtkKey) : 5381;
  // 官方页面换票前会写入 login_type=1，部分环境下 musicu 依赖它下发 Cookie
  if (!jar.login_type) jar.login_type = "1";

  const body = buildQqLoginRequestBody(code, gtk, session.uin);

  console.log(
    `[qqmusic] QQLogin 请求 source=${source} codeLen=${code.length} g_tk=${gtk} uin=${
      session.uin ? "yes" : "no"
    } keyCookies={${getKeyCookieSummary(jar)}}`,
  );

  let lastDiag: QqLoginAttemptDiag = {
    success: false,
    httpStatus: 0,
    reqCode: -1,
    hasMusicKey: false,
    errMsg: "",
  };

  for (const endpoint of QQ_LOGIN_ENDPOINTS) {
    try {
      const response = await httpRequest(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": String(Buffer.byteLength(body)),
          Accept: "*/*",
          Cookie: buildCookieHeader(session.cookies),
          Referer: OAUTH_REDIRECT_URI,
          Origin: "https://y.qq.com",
        },
        body,
        timeout: 10000,
      });

      // 换票成功时 musicu 也会通过 Set-Cookie 下发 qm_keyst/qqmusic_key，先收进 Cookie 罐
      const setCookies = readSetCookies(response.headers);
      absorbCookies(jar, setCookies, {
        sourceHost: safeHost(endpoint),
        allowOverwriteMusicKey: true,
      });

      const text = response.body.toString("utf8");
      const parsed = parseQqLoginResponse(text);
      const setCookieNames = [...new Set(setCookies.map(getSetCookieName))].sort();
      const gotMusicKey = Boolean(parsed.musicKey || hasMusicKey(jar));
      console.log(
        `[qqmusic] QQLogin 返回 host=${safeHost(endpoint)} status=${response.status} httpCode=${
          parsed.httpCode
        } reqCode=${parsed.reqCode} musicKey=${gotMusicKey ? "yes" : "no"}(len=${
          (parsed.musicKey || getMusicKey(jar)).length
        }) musicId=${parsed.musicId ? "yes" : "no"} setCookies=[${
          setCookieNames.join(",") || "-"
        }] keyCookies={${getKeyCookieSummary(jar)}}`,
      );

      lastDiag = {
        success: false,
        httpStatus: response.status,
        reqCode: parsed.reqCode,
        hasMusicKey: gotMusicKey,
        errMsg: parsed.errMsg,
      };

      if (!parsed.ok) {
        if (response.status >= 500 || response.status === 0) continue;
        return lastDiag;
      }

      if (parsed.reqCode === 0 && gotMusicKey) {
        if (parsed.musicKey) {
          jar.qm_keyst = parsed.musicKey;
          jar.qqmusic_key = parsed.musicKey;
        }
        jar.login_type = "1";
        if (parsed.musicId) {
          session.uin = parsed.musicId;
          jar.uin = `o${session.uin}`;
          jar.qqmusic_uin = session.uin;
        }
        if (parsed.nickname) session.nickname = parsed.nickname;
        console.log(`[qqmusic] QQLogin 换票成功 source=${source} musicKey=yes`);
        return { ...lastDiag, success: true };
      }

      // 业务返回非 0（如 code 已被消费或无效）时不再重试备用域名，避免重复消费
      if (response.status === 200) {
        return lastDiag;
      }
    } catch (error) {
      lastDiag.errMsg = (error as Error).message;
      console.warn(
        `[qqmusic] QQLogin 请求失败 host=${safeHost(endpoint)} source=${source}: ${lastDiag.errMsg}`,
      );
    }
  }

  return lastDiag;
};

/** 依次尝试多个候选 code，任一换票成功即返回 */
const tryQqLoginCodes = async (
  session: QQSession,
  codes: string[],
  source: string,
): Promise<{ success: boolean; lastAttempt: QqLoginAttemptDiag | null }> => {
  if (!codes.length) {
    console.log(`[qqmusic] 换票跳过 source=${source} reason=no-code`);
    return { success: hasMusicKey(session.cookies), lastAttempt: null };
  }
  console.log(
    `[qqmusic] 换票开始 source=${source} codeCount=${codes.length} lens=[${codes
      .map((code) => code.length)
      .join(",")}]`,
  );
  let lastAttempt: QqLoginAttemptDiag | null = null;
  for (const code of codes) {
    lastAttempt = await requestQqMusicKeyByCode(session, code, source);
    if (lastAttempt.success) return { success: true, lastAttempt };
  }
  console.log(
    `[qqmusic] 换票失败 source=${source} musicKey=${hasMusicKey(session.cookies) ? "yes" : "no"}`,
  );
  return { success: hasMusicKey(session.cookies), lastAttempt };
};

interface AuthorizeFetchDiag {
  codes: string[];
  postStatus: number;
  getStatus: number;
  authKeySource: string;
  authKeyLen: number;
}

/**
 * 用 graph.qq.com 的 p_skey 走 graph.qq.com/oauth2.0/authorize 拿 OAuth code。
 * 严格对齐官方 qlogin_v2.js：
 * - g_tk 由 graph.qq.com 域 p_skey 计算；
 * - ui 为大写 UUID v4，同时写入 Cookie 与 POST 表单；
 * - Referer 为 graph.qq.com/oauth2.0/show?...，Origin 为 https://graph.qq.com。
 */
const fetchOAuthCodesViaAuthorize = async (session: QQSession): Promise<AuthorizeFetchDiag> => {
  const jar = session.cookies;
  const authKey =
    session.graphPskey || jar.p_skey || jar.skey || jar.p_lskey || jar.lskey || "";
  const authKeySource = session.graphPskey
    ? "graph_p_skey"
    : jar.p_skey
      ? "p_skey"
      : jar.skey
        ? "skey"
        : jar.p_lskey
          ? "p_lskey"
          : jar.lskey
            ? "lskey"
            : "none";
  const gtk = authKey ? computeGtk(authKey) : 5381;
  // qlogin_v2.js 会把 ui 写入 graph.qq.com Cookie 并与表单中的 ui 保持一致
  const ui = jar.ui && /^[0-9A-F-]{36}$/i.test(jar.ui) ? jar.ui : generateAuthorizeUiUuid();
  jar.ui = ui;

  // 发送给 graph.qq.com 的 Cookie 确保携带 graph.qq.com 域的 p_skey
  const graphJar: CookieJar = {
    ...jar,
    ...(session.graphPskey ? { p_skey: session.graphPskey } : {}),
    ui,
  };

  console.log(
    `[qqmusic] OAuth 授权开始 authKeySource=${authKeySource} authKeyLen=${authKey.length} ` +
      `g_tk=${authKey ? gtk : "none"} keyCookies={${getKeyCookieSummary(graphJar)}}`,
  );

  const params = buildAuthorizeFormParams({ pSkey: authKey, ui });
  const codes: string[] = [];
  let postStatus = 0;
  let getStatus = 0;

  /** 记录一次 authorize 响应：吸收 Cookie、收集 Location/HTML/JSON 里的 code、找出下一跳 */
  const scanAuthorizeResponse = (response: HttpResult, stage: string) => {
    const setCookies = readSetCookies(response.headers);
    absorbCookies(jar, setCookies, {
      sourceHost: "graph.qq.com",
      onGraphPskey: (val) => {
        session.graphPskey = val;
      },
    });
    const bodyText = response.body.subarray(0, HTML_BODY_LIMIT).toString("utf8");
    const extracted = extractOAuthCodesFromResponse(
      response.headers,
      bodyText,
      "https://graph.qq.com/oauth2.0/authorize",
    );
    for (const code of extracted.codes) pushOAuthCode(codes, code);

    console.log(
      `[qqmusic] OAuth 授权 ${stage} status=${response.status} ` +
        `locationHost=${extracted.locationUrl ? safeHost(extracted.locationUrl) : "-"} bodyLen=${
          bodyText.length
        } codeFound=${extracted.codes.length ? "yes" : "no"} codeCount=${
          extracted.codes.length
        } followup=${extracted.followupUrl ? `yes(${safeHost(extracted.followupUrl)})` : "no"} ` +
        `setCookies=[${[...new Set(setCookies.map(getSetCookieName))].sort().join(",") || "-"}] ` +
        `keyCookies={${getKeyCookieSummary(jar)}}`,
    );
    return extracted;
  };

  const follow = async (target: string, label: string) => {
    if (!target) return;
    const visited = await followLoginRedirect(session, target, {
      referer: OAUTH_SHOW_REFERER,
      maxHops: 8,
      timeout: 10000,
      label,
      codeSink: codes,
    });
    for (const code of collectOAuthCodes([target, ...visited])) pushOAuthCode(codes, code);
  };

  try {
    const authorize = await httpRequest("https://graph.qq.com/oauth2.0/authorize", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": String(Buffer.byteLength(params)),
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        Cookie: buildCookieHeader(graphJar),
        Referer: OAUTH_SHOW_REFERER,
        Origin: "https://graph.qq.com",
      },
      body: params,
      timeout: 10000,
    });
    postStatus = authorize.status;
    const { locationUrl, followupUrl } = scanAuthorizeResponse(authorize, "POST");
    // 只有 POST 响应未直接产出 code 时才继续跟随跳转，避免无意义请求静态页
    if (!codes.length) {
      await follow(locationUrl || followupUrl, "OAuth 授权跳转");
    }

    // POST 没拿到 code 时，用 GET 形式兜底再试一次
    if (!codes.length) {
      console.log("[qqmusic] OAuth 授权 POST 未取到 code，改用 GET 兜底");
      const getResp = await httpRequest(`https://graph.qq.com/oauth2.0/authorize?${params}`, {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          Cookie: buildCookieHeader(graphJar),
          Referer: OAUTH_SHOW_REFERER,
        },
        timeout: 10000,
      });
      getStatus = getResp.status;
      const getExtracted = scanAuthorizeResponse(getResp, "GET");
      if (!codes.length) {
        await follow(getExtracted.locationUrl || getExtracted.followupUrl, "OAuth 授权GET跳转");
      }
    }

    console.log(
      `[qqmusic] OAuth 授权 code 提取 count=${codes.length} lens=[${codes
        .map((code) => code.length)
        .join(",")}]`,
    );
    return {
      codes,
      postStatus,
      getStatus,
      authKeySource,
      authKeyLen: authKey.length,
    };
  } catch (error) {
    console.warn(`[qqmusic] OAuth 授权失败: ${(error as Error).message}`);
    return {
      codes,
      postStatus,
      getStatus,
      authKeySource,
      authKeyLen: authKey.length,
    };
  }
};

interface ExchangeCredentialResult {
  success: boolean;
  failureReason: string;
}

/**
 * 换取 QQ 音乐凭证：优先用重定向链里提取到的 code；
 * 全部失败或没有 code 时，再用 graph.qq.com p_skey 走 OAuth authorize 换 code 再调 QQLogin。
 */
const exchangeQqMusicCredential = async (
  session: QQSession,
  candidateCodes: string[] = [],
): Promise<ExchangeCredentialResult> => {
  console.log(`[qqmusic] 换票入口 source=redirect-code codeCount=${candidateCodes.length}`);
  let lastAttempt: QqLoginAttemptDiag | null = null;

  if (candidateCodes.length) {
    const direct = await tryQqLoginCodes(session, candidateCodes, "redirect-code");
    lastAttempt = direct.lastAttempt;
    if (direct.success) return { success: true, failureReason: "" };
  }

  const authDiag = await fetchOAuthCodesViaAuthorize(session);
  if (authDiag.codes.length) {
    const exchanged = await tryQqLoginCodes(session, authDiag.codes, "oauth-authorize");
    lastAttempt = exchanged.lastAttempt;
    if (exchanged.success) return { success: true, failureReason: "" };
  }

  const musicKey = hasMusicKey(session.cookies);
  console.log(
    `[qqmusic] 换票结束 musicKey=${musicKey ? "yes" : "no"} keyCookies={${getKeyCookieSummary(
      session.cookies,
    )}}`,
  );
  if (musicKey) return { success: true, failureReason: "" };

  let failureReason = "";
  if (lastAttempt && !lastAttempt.success) {
    failureReason = `QQLogin 换票失败（HTTP ${lastAttempt.httpStatus}，reqCode=${lastAttempt.reqCode}，无 musickey）`;
  } else if (authDiag.authKeyLen === 0) {
    failureReason = "check_sig 未下发 p_skey/skey，无法发起 OAuth 换票";
  } else if (!authDiag.codes.length) {
    failureReason = `OAuth 授权未返回 code（POST=${authDiag.postStatus}，GET=${authDiag.getStatus}，${authDiag.authKeySource}Len=${authDiag.authKeyLen}）`;
  }
  return { success: false, failureReason };
};

interface QQLoginProbeResult {
  loggedIn: boolean;
  uin: string;
  nickname: string;
  /** 接口明确返回未登录/凭证失效 */
  rejected: boolean;
}

/** 带 Cookie 探测 QQ 音乐登录态，只要接口返回 uin 即视为登录 */
const probeQQMusicLogin = async (session: QQSession): Promise<QQLoginProbeResult> => {
  const jar = session.cookies;
  const gtk = getMusicuGtk(session);
  let rejected = false;

  for (const moduleName of ["music.UserInfo.userInfo", "music.UserInfo.userInfoServer"]) {
    try {
      const body = JSON.stringify({
        comm: {
          ct: 24,
          cv: 0,
          format: "json",
          inCharset: "utf-8",
          outCharset: "utf-8",
          notice: 0,
          platform: "yqq.json",
          needNewCode: 0,
          ...(session.uin ? { uin: session.uin } : {}),
          ...getMusicAuthParams(session),
          g_tk: gtk,
          g_tk_new_20200303: gtk,
        },
        req_0: {
          module: moduleName,
          method: "GetLoginUserInfo",
          param: {},
        },
      });
      const response = await httpRequest("https://u.y.qq.com/cgi-bin/musicu.fcg", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(Buffer.byteLength(body)),
          Cookie: buildCookieHeader(jar),
          Referer: "https://y.qq.com/",
          Origin: "https://y.qq.com",
        },
        body,
        timeout: 8000,
      });
      const data = JSON.parse(response.body.toString("utf8"));
      const req = data?.req_0;
      const uin = findUinValue(req?.data ?? data?.data);
      if (uin) {
        return {
          loggedIn: true,
          uin,
          nickname: findNicknameValue(req?.data),
          rejected: false,
        };
      }
      const code = Number(req?.code ?? data?.code ?? -1);
      if ([1000, 104401, 104400, 500003].includes(code)) rejected = true;
    } catch (error) {
      console.warn(`[qqmusic] 登录态探测失败 module=${moduleName}: ${(error as Error).message}`);
    }
  }

  // 网页 profile 接口兜底
  if (session.uin) {
    try {
      const url =
        `https://c6.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg?cid=205360838` +
        `&ct=20&format=json&loginUin=${encodeURIComponent(session.uin)}&hostUin=0` +
        `&userid=${encodeURIComponent(session.uin)}&reqfrom=1&g_tk=${gtk}`;
      const response = await httpRequest(url, {
        headers: {
          Cookie: buildCookieHeader(jar),
          Referer: "https://y.qq.com/",
        },
        timeout: 8000,
      });
      const data = JSON.parse(response.body.toString("utf8"));
      const uin = findUinValue(data?.data);
      if (uin) {
        return {
          loggedIn: true,
          uin,
          nickname: findNicknameValue(data?.data?.creator),
          rejected: false,
        };
      }
      if (Number(data?.code) === 1000) rejected = true;
    } catch (error) {
      console.warn(`[qqmusic] profile 登录态探测失败: ${(error as Error).message}`);
    }
  }

  return { loggedIn: false, uin: "", nickname: "", rejected };
};

interface FinalizeLoginResult {
  visitedUrls: string[];
  failureReason: string;
}

/** 根据 ptuiCB 返回的跳转地址完成登录，提取关键 Cookie 并换取 QQ 音乐凭证 */
const finalizeLogin = async (
  session: QQSession,
  redirectUrl: string,
): Promise<FinalizeLoginResult> => {
  const visitedUrls: string[] = [];
  // 跳转链（含 2xx HTML）里提取到的 OAuth code 都收进这里
  const redirectCodes: string[] = [];
  if (redirectUrl) {
    visitedUrls.push(
      ...(await followLoginRedirect(session, redirectUrl, { codeSink: redirectCodes })),
    );
  }

  const jar = session.cookies;
  // 优先从跳转 URL 的 uin 参数兜底提取，其次尝试 Cookie 中的多种账号字段
  const uinCandidates = [
    ...visitedUrls.map(extractUinFromUrl),
    extractUinFromUrl(redirectUrl),
    jar.ptui_loginuin || "",
    jar.uin || "",
    jar.p_uin || "",
    jar.qqmusic_uin || "",
    jar.music_uin || "",
  ];
  session.uin = uinCandidates.map(normalizeUin).find((uin) => uin && uin !== "0") || "";

  // 补齐 QQ 音乐常用 uin Cookie，便于 y.qq.com 识别登录态
  if (session.uin) {
    if (!jar.uin) jar.uin = `o${session.uin}`;
    if (!jar.qqmusic_uin) jar.qqmusic_uin = session.uin;
  }

  // 收集重定向链 URL 中的 OAuth code
  for (const code of collectOAuthCodes([redirectUrl, ...visitedUrls])) {
    pushOAuthCode(redirectCodes, code);
  }
  if (redirectCodes.length) {
    console.log(
      `[qqmusic] 重定向链发现 OAuth code count=${redirectCodes.length} lens=[${redirectCodes
        .map((code) => code.length)
        .join(",")}]`,
    );
  } else {
    console.log("[qqmusic] 重定向链未发现 OAuth code（login_jump 为标准 postMessage 页，进入 OAuth authorize 换票）");
  }

  // 主链路：优先用重定向链 code 或 graph.qq.com p_skey 走 OAuth authorize + QQLogin 换 musickey，
  // 避免先访问 y.qq.com 浪费时间或污染 Cookie 罐。
  let exchangeFailureReason = "";
  if (!hasMusicKey(jar)) {
    const exchanged = await exchangeQqMusicCredential(session, redirectCodes);
    exchangeFailureReason = exchanged.failureReason;
  }

  // 兜底：若 OAuth 换票仍未拿到音乐凭证，再尝试轻量访问 y.qq.com 入口看服务端是否下发 Cookie
  if (!hasMusicKey(jar) && session.uin) {
    const profileUrls = ["https://y.qq.com/portal/profile.html", "https://y.qq.com/"];
    for (const profileUrl of profileUrls) {
      if (hasMusicKey(jar)) break;
      try {
        const profileVisited = await followLoginRedirect(session, profileUrl, {
          referer: "https://y.qq.com/",
          maxHops: 4,
          timeout: 10000,
          label: "音乐凭证",
        });
        visitedUrls.push(...profileVisited);
        console.log(
          `[qqmusic] 音乐凭证检查 host=${safeHost(profileUrl)} musicKey=${
            hasMusicKey(jar) ? "yes" : "no"
          }`,
        );
      } catch (error) {
        console.warn(
          `[qqmusic] 音乐凭证请求失败 host=${safeHost(profileUrl)} error=${(error as Error).message}`,
        );
      }
    }
  }

  // qm_keyst 与 qqmusic_key 是同一凭证的两种 Cookie 名，先补齐再做 probe，保证探测带齐凭证
  if (jar.qm_keyst && !jar.qqmusic_key) jar.qqmusic_key = jar.qm_keyst;
  if (jar.qqmusic_key && !jar.qm_keyst) jar.qm_keyst = jar.qqmusic_key;

  // QQ 音乐登录态探测：验证当前凭证是否被 musicu/profile 认可
  const probe = await probeQQMusicLogin(session);
  if (probe.loggedIn) {
    session.uin = probe.uin || session.uin;
    if (probe.nickname) session.nickname = probe.nickname;
  }

  const musicKey = hasMusicKey(jar);
  // 失败时绝不误判成功：仅在具备 uin 且拿到 musickey 或 probe 通过时才视为登录成功
  session.loggedIn = Boolean(session.uin && (musicKey || probe.loggedIn));
  console.log(
    `[qqmusic] 登录收尾 loggedIn=${session.loggedIn ? "yes" : "no"} musicKey=${
      musicKey ? "yes" : "no"
    } probe=${probe.loggedIn ? "yes" : "no"} skeyLen=${jar.skey?.length ?? 0} pSkeyLen=${
      jar.p_skey?.length ?? 0
    } graphPskeyLen=${session.graphPskey.length} keyCookies={${getKeyCookieSummary(jar)}}`,
  );

  let failureReason = "";
  if (!session.loggedIn) {
    if (!session.uin) {
      failureReason = "扫码已确认但未获取到 QQ 号（uin 缺失）";
    } else if (exchangeFailureReason) {
      failureReason = exchangeFailureReason;
    } else {
      failureReason = `缺少 qm_keyst/qqmusic_key（p_skey=${jar.p_skey?.length ?? 0}，skey=${
        jar.skey?.length ?? 0
      }）`;
    }
  }

  if (session.loggedIn && !musicKey) {
    console.log("[qqmusic] 已通过 probe 确认登录态，但缺少 qm_keyst/qqmusic_key，liked 将提示重新登录");
  }
  if (session.loggedIn && !session.nickname) {
    session.nickname = await fetchNickname(session);
  }

  return {
    visitedUrls: [...new Set(visitedUrls)],
    failureReason,
  };
};

/**
 * 检查扫码状态
 * @param id 会话 id
 */
export const checkQrSession = async (id: string): Promise<QQCheckResult> => {
  await initQQSessionStore();
  const session = touchSession(id);
  if (!session) {
    return { code: 65, status: "expired", message: "二维码会话已失效，请刷新" };
  }

  if (session.loggedIn) {
    return {
      code: 0,
      status: "success",
      loggedIn: true,
      nickname: session.nickname,
      uin: session.uin,
    };
  }

  const ptqrtoken = hash33(session.qrsig);
  const ts = Date.now();
  // u1 只能使用 QQ 互联的登录跳转，y.qq.com 会被 ptqrlogin 拒绝（403）；
  // 登录成功后再访问 y.qq.com 换取 qm_keyst 等音乐 Cookie
  const loginSig = session.cookies.pt_login_sig || session.cookies.login_sig || "";
  const url =
    `https://ssl.ptlogin2.qq.com/ptqrlogin?u1=${encodeURIComponent(
      "https://graph.qq.com/oauth2.0/login_jump",
    )}&ptqrtoken=${ptqrtoken}&ptredirect=0&h=1&t=1&g=1&from_ui=1&ptlang=2052` +
    `&action=0-0-${ts}&js_ver=20102616&js_type=1` +
    `&login_sig=${encodeURIComponent(loginSig)}&pt_uistyle=40` +
    `&aid=${APPID}&daid=${DAID}&pt_3rd_aid=${PT_3RD_AID}&has_onekey=1&`;

  const response = await httpRequest(url, {
    headers: {
      Cookie: buildCookieHeader(session.cookies),
      Referer: "https://xui.ptlogin2.qq.com/",
    },
  });
  absorbCookies(session.cookies, readSetCookies(response.headers), {
    sourceHost: "ssl.ptlogin2.qq.com",
    onGraphPskey: (val) => {
      session.graphPskey = val;
    },
  });

  const text = response.body.toString("utf8");
  const match = text.match(/ptuiCB\('(\d+)','(\d+)','([^']*)','(\d+)','([^']*)'(?:\s*,\s*'([^']*)')?/);
  if (!match) {
    return { code: -1, status: "unknown", message: "无法解析登录状态" };
  }

  const code = Number(match[1]);
  const redirectUrl = match[3] || "";
  const message = match[5] || "";
  const callbackNick = (match[6] || "").trim();
  const status = STATUS_BY_CODE[code] || "unknown";

  if (code === 0) {
    if (callbackNick && !session.nickname) session.nickname = callbackNick;
    let visitedUrls: string[] = [];
    let failureReason = "";
    try {
      const finalized = await finalizeLogin(session, redirectUrl);
      visitedUrls = finalized.visitedUrls;
      failureReason = finalized.failureReason;
    } catch (error) {
      failureReason = `登录收尾异常：${(error as Error).message}`;
      console.warn(`[qqmusic] 登录收尾失败: ${(error as Error).message}`);
    }
    logLoginDiagnostics("扫码确认 code=0", session, [redirectUrl, ...visitedUrls]);
    if (!session.loggedIn) {
      // 扫码已确认但未换到音乐 Cookie，让客户端停止轮询、保留二维码并给出可读原因
      const reasonSuffix = failureReason ? `（${failureReason}）` : "";
      return {
        code: 0,
        status: "failed",
        message: `登录成功但未获取 QQ 音乐凭证${reasonSuffix}，请点击刷新二维码重试，或使用 Cookie 登录粘贴 qm_keyst`,
      };
    }
    console.log(
      `[qqmusic] 登录成功 uin=${session.uin ? "yes" : "no"} nickname=${
        session.nickname ? "yes" : "no"
      } keys=${Object.keys(session.cookies)
        .filter((key) => /key|skey|uin/.test(key))
        .sort()
        .join(",")}`,
    );
    // 登录成功后立即落盘，保证强杀 App 后重启仍可恢复
    persistSession(session);
    return {
      code: 0,
      status: "success",
      loggedIn: true,
      nickname: session.nickname,
      uin: session.uin,
    };
  }
  if (code !== 65 && code !== 66 && code !== 67) {
    console.log(`[qqmusic] 扫码状态异常 code=${code} message=${message}`);
  }

  return { code, status, message };
};

/**
 * Cookie 登录兜底：用户直接提供 uin + qm_keyst/qqmusic_key。
 * Cookie 只保存在服务端内存会话，客户端仅拿到不透明 session id。
 */
export const createCookieSession = async (
  input: QQCookieLoginInput,
): Promise<QQCookieLoginResult> => {
  const uin = normalizeUin(String(input.uin ?? input.musicid ?? ""));
  const musicKey = String(
    input.qm_keyst ??
      input.qmKeyst ??
      input.qqmusic_key ??
      input.qqmusicKey ??
      input.music_key ??
      input.key ??
      "",
  ).trim();

  if (!uin || uin === "0") {
    const error = new Error("缺少有效的 uin");
    (error as Error & { status?: number }).status = 400;
    throw error;
  }
  if (!musicKey) {
    const error = new Error("缺少 qm_keyst 或 qqmusic_key");
    (error as Error & { status?: number }).status = 400;
    throw error;
  }

  const id = randomBytes(16).toString("hex");
  const jar: CookieJar = {
    uin: `o${uin}`,
    qqmusic_uin: uin,
    qm_keyst: musicKey,
    qqmusic_key: musicKey,
  };
  const session: QQSession = {
    id,
    qrsig: "",
    cookies: jar,
    graphPskey: "",
    createdAt: Date.now(),
    lastActive: Date.now(),
    loggedIn: false,
    uin,
    nickname: "",
    likedDissId: "",
    likedCache: null,
  };
  sessions.set(id, session);

  session.loggedIn = true;
  // Cookie 登录直接落盘，跨重启保存
  persistSession(session);
  console.log(
    `[qqmusic] Cookie 登录会话已创建 uin=yes cookieNames=[${getCookieNames(jar)}]`,
  );

  return {
    code: 0,
    session: id,
    loggedIn: true,
    uin: session.uin,
    nickname: session.nickname,
  };
};

/* ------------------------------------------------------------------ */
/* 账号信息 / 退出                                                    */
/* ------------------------------------------------------------------ */

/** 获取当前会话登录信息 */
export const getSessionMe = async (id: string): Promise<QQMeResult> => {
  await initQQSessionStore();
  const session = touchSession(id);
  if (!session || !session.loggedIn) {
    return { loggedIn: false };
  }
  if (!session.nickname) {
    session.nickname = await fetchNickname(session);
  }
  return {
    loggedIn: true,
    nickname: session.nickname,
    uin: session.uin,
  };
};

/** 退出登录：销毁服务端会话并删除落盘文件 */
export const logoutSession = (id: string): { code: number } => {
  sessions.delete(id);
  removePersistedSession(id);
  return { code: 0 };
};

/* ------------------------------------------------------------------ */
/* “我喜欢”同步                                                       */
/* ------------------------------------------------------------------ */

interface QQPlaylistItem {
  dissid?: number | string;
  dissname?: string;
  dirId?: number | string;
  dirName?: string;
  tid?: number;
  dirinfo?: { id?: number; folder?: number; type?: number } | null;
  nick?: string;
  creator?: { nick?: string; name?: string };
}

/** 拉取用户歌单列表，定位“我喜欢”歌单 */
const resolveLikedDissId = async (session: QQSession): Promise<string> => {
  if (session.likedDissId) return session.likedDissId;

  // musicu.fcg 在不同实现里可能用 skey 或 qm_keyst 计算 g_tk，两个都试一次
  const rawKeys = [
    session.cookies.skey || session.cookies.p_skey || "",
    session.cookies.qm_keyst || session.cookies.qqmusic_key || "",
  ].filter(Boolean);
  const gtks = [
    ...new Set([getMusicuGtk(session), getSessionGtk(session), ...rawKeys.map((key) => computeGtk(key))]),
  ];

  let list: QQPlaylistItem[] = [];
  let authError = "";
  for (const gtk of gtks) {
    const body = JSON.stringify({
      comm: {
        ct: 24,
        cv: 0,
        format: "json",
        inCharset: "utf-8",
        outCharset: "utf-8",
        notice: 0,
        platform: "yqq.json",
        needNewCode: 0,
        uin: session.uin,
        ...getMusicAuthParams(session),
        g_tk: gtk,
        g_tk_new_20200303: gtk,
      },
      req_0: {
        module: "music.musicasset.PlaylistBaseRead",
        method: "GetPlaylistByUin",
        param: { uin: session.uin },
      },
    });

    const response = await httpRequest("https://u.y.qq.com/cgi-bin/musicu.fcg", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: buildCookieHeader(session.cookies),
        Referer: "https://y.qq.com/",
      },
      body,
    });

    try {
      const data = JSON.parse(response.body.toString("utf8"));
      const code = Number(data?.req_0?.code ?? data?.code ?? 0);
      if ([1000, 104400, 104401].includes(code)) {
        authError =
          String(data?.req_0?.data?.msg || data?.req_0?.msg || data?.msg || "").trim() ||
          "QQ 音乐登录凭证已失效";
        list = [];
        break;
      }
      if (code === 500003) {
        authError =
          String(data?.req_0?.data?.msg || data?.req_0?.msg || data?.msg || "").trim() ||
          "QQ 音乐登录凭证无效";
        list = [];
        continue;
      }
      list = data?.req_0?.data?.v_playlist || [];
    } catch {
      list = [];
    }
    if (list.length) {
      authError = "";
      break;
    }
  }

  // 顺带补昵称
  if (!session.nickname) {
    const nick = list[0]?.nick || list[0]?.creator?.nick || list[0]?.creator?.name || "";
    if (nick) session.nickname = String(nick).trim();
  }

  const hasDissId = (item: QQPlaylistItem) =>
    [item.dissid, item.dirId, item.tid].some(
      (id) => id !== undefined && id !== null && id !== "",
    );

  // 优先按名称匹配“我喜欢”，其次回退到 folder=1 的默认收藏夹
  const liked =
    list.find(
      (item) =>
        typeof (item.dissname || item.dirName) === "string" &&
        /我喜欢/.test(item.dissname || item.dirName || "") &&
        hasDissId(item),
    ) ||
    list.find((item) => item.dirinfo?.folder === 1 && hasDissId(item)) ||
    list.find((item) => String(item.dirId ?? "") === "201" && hasDissId(item));

  if (!liked) {
    if (authError) {
      const error = new Error(`拉取“我喜欢”失败：${authError}，请重新登录 QQ 音乐`);
      (error as Error & { status?: number }).status = 401;
      session.loggedIn = false;
      throw error;
    }
    throw new Error("未找到“我喜欢”歌单，请确认账号已登录且网络正常");
  }

  session.likedDissId = String(liked.dissid ?? liked.tid ?? liked.dirId);
  return session.likedDissId;
};

interface QQSongItem {
  songid?: number;
  songmid?: string;
  songname?: string;
  singer?: Array<{ id?: number; mid?: string; name?: string }>;
  albumid?: number | string;
  albummid?: string;
  albumname?: string;
  interval?: number;
  strMediaMid?: string;
  pay?: { payplay?: number; pay_play?: number };
}

const QQ_COVER = (mid: string, size: number): string =>
  mid ? `https://y.gtimg.cn/music/photo_new/T002R${size}x${size}M000${mid}.jpg` : "";

/** QQ 单曲 → 可复用的 SongType 结构 */
const mapQQSong = (item: QQSongItem): QQLikedSong => {
  const songmid = item.songmid || "";
  const albumMid = item.albummid || "";
  const cover = QQ_COVER(albumMid, 300);
  const songId = Number(item.songid || 0);
  const artists = Array.isArray(item.singer)
    ? item.singer
        .map((singer) => ({
          id: Number(singer.id || 0),
          name: String(singer.name || "").trim(),
          cover: singer.mid ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${singer.mid}.jpg` : "",
        }))
        .filter((singer) => singer.name)
    : [];

  return {
    id: songId || hash33(songmid),
    qqId: songId,
    name: String(item.songname || "").trim(),
    artists,
    album: {
      id: Number(item.albumid || 0),
      name: String(item.albumname || "").trim(),
      cover,
    },
    cover,
    coverSize: {
      // QQ 音乐 CDN 已不再提供 100x100，最小可用尺寸为 150
      s: QQ_COVER(albumMid, 150),
      m: QQ_COVER(albumMid, 300),
      l: QQ_COVER(albumMid, 500),
      xl: QQ_COVER(albumMid, 800),
    },
    duration: Number(item.interval || 0) * 1000,
    // “我喜欢”接口用 payplay，CgiGetTrackInfo 用 pay_play，两者都要兼容
    free: item.pay?.payplay === 1 || item.pay?.pay_play === 1 ? 1 : 0,
    mv: null,
    type: "song",
    source: "qqmusic",
    songmid,
    mediaMid: item.strMediaMid || "",
    albumMid,
    albumId: item.albumid ?? 0,
  };
};

/** 通过 dissid 拉取歌单歌曲 */
const fetchCdInfo = async (session: QQSession, dissid: string): Promise<QQSongItem[]> => {
  const gtk = getSessionGtk(session);
  const url =
    `https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1` +
    `&onlysong=0&disstid=${encodeURIComponent(dissid)}&format=json&g_tk=${gtk}` +
    `&loginUin=${encodeURIComponent(session.uin)}&hostUin=0&inCharset=utf8` +
    `&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0`;

  const response = await httpRequest(url, {
    headers: {
      Cookie: buildCookieHeader(session.cookies),
      Referer: "https://y.qq.com/",
    },
  });

  const data = JSON.parse(response.body.toString("utf8"));
  const code = Number(data?.code ?? 0);
  if (code !== 0) {
    const message = String(data?.msg || data?.message || "").trim();
    throw new Error(`拉取“我喜欢”歌单失败（code=${code}${message ? `：${message}` : ""}）`);
  }
  const cdlist = data?.cdlist;
  if (!Array.isArray(cdlist) || !cdlist.length) {
    throw new Error("拉取“我喜欢”歌单失败：接口未返回歌单数据");
  }
  const songlist = cdlist[0]?.songlist;
  if (!Array.isArray(songlist)) {
    throw new Error("拉取“我喜欢”歌单失败：未返回歌曲列表");
  }
  return songlist as QQSongItem[];
};

/** 获取“我喜欢”歌曲（未登录由调用方区分 401） */
export const getLikedSongs = async (
  id: string,
): Promise<{ songs: QQLikedSong[]; total: number; cached: boolean }> => {
  await initQQSessionStore();
  const session = touchSession(id);
  if (!session || !session.loggedIn) {
    const error = new Error("未登录 QQ 音乐");
    (error as Error & { status?: number }).status = 401;
    throw error;
  }
  if (!hasMusicKey(session.cookies)) {
    const error = new Error(
      "QQ 音乐凭证不完整：当前仅有 QQ 登录态（skey/p_skey），缺少 qm_keyst/qqmusic_key。" +
        "请刷新二维码重试，或使用 Cookie 登录粘贴 qm_keyst",
    );
    (error as Error & { status?: number }).status = 400;
    throw error;
  }

  const now = Date.now();
  if (session.likedCache && now - session.likedCache.updatedAt < 60 * 1000) {
    return {
      songs: session.likedCache.songs,
      total: session.likedCache.songs.length,
      cached: true,
    };
  }

  const dissid = await resolveLikedDissId(session);
  const rawList = await fetchCdInfo(session, dissid);
  const songs = rawList.filter((item) => item.songmid).map(mapQQSong);

  session.likedCache = { songs, updatedAt: now };
  return { songs, total: songs.length, cached: false };
};

/* ------------------------------------------------------------------ */
/* 每日推荐 / 推荐歌单                                                 */
/* ------------------------------------------------------------------ */

const QQ_CGI_BASE_PARAMS =
  "loginUin=0&hostUin=0&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=wk_v15.json&needNewCode=0";
const QQ_BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** 以 GET + data 参数调用 musicu.fcg（与 QQ 网页推荐流一致，兼容度最高） */
const requestQqMusicuGet = async (
  payload: Record<string, unknown>,
  cookie?: string,
): Promise<any> => {
  const url = `https://u.y.qq.com/cgi-bin/musicu.fcg?${QQ_CGI_BASE_PARAMS}&data=${encodeURIComponent(
    JSON.stringify(payload),
  )}`;
  const headers: Record<string, string> = {
    "User-Agent": QQ_BROWSER_UA,
    Referer: "https://y.qq.com/",
  };
  if (cookie) headers.Cookie = cookie;
  const response = await httpRequest(url, { headers });
  return JSON.parse(response.body.toString("utf8"));
};

const QQ_AUTH_ERROR_CODES = new Set([1000, 104400, 104401, 500003]);

interface QQFeedCard {
  type?: number | string;
  id?: string | number;
  title?: string;
  cover?: string;
  cnt?: number;
  miscellany?: { dirid?: string | number };
}

/** 递归扫描 v_shelf，取出歌曲卡（200）与歌单卡（500/700） */
const extractQqFeedCards = (data: any): QQFeedCard[] => {
  const cards: QQFeedCard[] = [];
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const type = Number(node.type);
    if ((type === 200 || type === 500 || type === 700) && node.id !== undefined) {
      cards.push(node as QQFeedCard);
    }
    for (const key of Object.keys(node)) walk(node[key]);
  };
  walk(data?.v_shelf);
  return cards;
};

const buildQqFeedPayload = () => ({
  comm: { cv: 1602, ct: 20 },
  req_0: {
    module: "music.recommend.RecommendFeed",
    method: "get_recommend_feed",
    param: { direction: 0, page: 1, s_num: 0, v_cache: [] },
  },
});

/** 拉推荐流；带 Cookie 时尝试个性化，失败自动回退匿名通用推荐 */
const fetchQqRecommendFeed = async (
  cookie?: string,
): Promise<{ cards: QQFeedCard[]; personalized: boolean }> => {
  if (cookie) {
    try {
      const json = await requestQqMusicuGet(buildQqFeedPayload(), cookie);
      const code = Number(json?.req_0?.code ?? json?.code ?? 0);
      if (!QQ_AUTH_ERROR_CODES.has(code) && json?.req_0?.data) {
        const cards = extractQqFeedCards(json.req_0.data);
        // 个性化流偶尔只返回歌单/播客卡，没有歌曲卡时也回退匿名推荐
        if (cards.some((card) => Number(card.type) === 200)) {
          return { cards, personalized: true };
        }
      }
    } catch {
      // 忽略，回退匿名推荐
    }
  }
  const json = await requestQqMusicuGet(buildQqFeedPayload());
  const code = Number(json?.req_0?.code ?? json?.code ?? 0);
  if (code !== 0) {
    throw new Error(`获取 QQ 推荐失败（code=${code}）`);
  }
  return { cards: extractQqFeedCards(json?.req_0?.data), personalized: false };
};

/** 歌曲卡 id 既可能是数字 songid，也可能是字母 songmid */
const normalizeQqTrackId = (value: string | number): string | number => {
  const text = String(value);
  return /^\d+$/.test(text) ? Number(text) : text;
};

/**
 * 拉歌曲详情。CgiGetTrackInfo 的数字 songid 走 ids，字母 songmid 走 mids；
 * 两者混传会返回 103901，所以必须拆成两次请求。
 */
const fetchQqTrackDetails = async (ids: Array<string | number>): Promise<QQTrackLike[]> => {
  const numericIds: number[] = [];
  const mids: string[] = [];
  for (const id of ids) {
    const text = String(id).trim();
    if (!text) continue;
    if (/^\d+$/.test(text)) numericIds.push(Number(text));
    else mids.push(text);
  }

  const tracks: QQTrackLike[] = [];
  const requestChunk = async (param: Record<string, unknown>) => {
    const payload = {
      comm: { cv: 1602, ct: 20 },
      req_0: {
        module: "music.trackInfo.UniformRuleCtrl",
        method: "CgiGetTrackInfo",
        param,
      },
    };
    const json = await requestQqMusicuGet(payload);
    const code = Number(json?.req_0?.code ?? 0);
    if (code !== 0) return;
    const list = json?.req_0?.data?.tracks;
    if (Array.isArray(list)) tracks.push(...list);
  };

  for (let i = 0; i < numericIds.length; i += 30) {
    const chunk = numericIds.slice(i, i + 30);
    await requestChunk({
      ctx: 0,
      client: 1,
      types: chunk.map(() => 0),
      modify_stamp: chunk.map(() => 0),
      ids: chunk,
    });
  }
  for (let i = 0; i < mids.length; i += 30) {
    const chunk = mids.slice(i, i + 30);
    await requestChunk({
      ctx: 0,
      client: 1,
      types: chunk.map(() => 0),
      modify_stamp: chunk.map(() => 0),
      mids: chunk,
    });
  }

  if (!tracks.length && (numericIds.length || mids.length)) {
    throw new Error("获取 QQ 歌曲详情失败");
  }
  return tracks;
};

/** CgiGetTrackInfo 返回的 track 结构与我喜欢接口略有差异，这里统一映射 */
interface QQTrackLike extends QQSongItem {
  id?: number;
  mid?: string;
  name?: string;
  title?: string;
  album?: { id?: number; mid?: string; name?: string };
  file?: { media_mid?: string };
}

const mapQQTrack = (track: QQTrackLike): QQLikedSong | null => {
  const songmid = String(track.songmid || track.mid || "").trim();
  if (!songmid) return null;
  return mapQQSong({
    songid: track.songid || track.id,
    songmid,
    songname: track.songname || track.name || track.title || "",
    singer: track.singer,
    albumid: track.album?.id,
    albummid: track.album?.mid,
    albumname: track.album?.name,
    interval: track.interval,
    strMediaMid: track.strMediaMid || track.file?.media_mid,
    pay: track.pay,
  });
};

export interface QQRecommendSongsResult {
  songs: QQLikedSong[];
  total: number;
  personalized: boolean;
  cached: boolean;
}

/** 获取 QQ 每日推荐歌曲（带 Cookie 时个性化，否则为通用推荐） */
export const getRecommendSongs = async (id?: string): Promise<QQRecommendSongsResult> => {
  await initQQSessionStore();
  const session = id ? touchSession(id) : null;
  const cookie =
    session && hasMusicKey(session.cookies) ? buildCookieHeader(session.cookies) : undefined;

  if (
    session?.recommendCache &&
    Date.now() - session.recommendCache.updatedAt < 10 * 60 * 1000 &&
    session.recommendCache.songs.length > 0
  ) {
    return {
      songs: session.recommendCache.songs,
      total: session.recommendCache.songs.length,
      personalized: session.recommendCache.personalized,
      cached: true,
    };
  }

  const { cards, personalized } = await fetchQqRecommendFeed(cookie);
  const ids = cards
    .filter((card) => Number(card.type) === 200)
    .map((card) => normalizeQqTrackId(card.id as string | number))
    .filter((value) => value !== "" && value !== 0);
  const uniqueIds = [...new Set(ids)];
  const tracks = await fetchQqTrackDetails(uniqueIds.slice(0, 60));
  const songs = tracks
    .map(mapQQTrack)
    .filter((song): song is QQLikedSong => Boolean(song));

  if (session) {
    session.recommendCache = { songs, personalized, updatedAt: Date.now() };
  }
  return { songs, total: songs.length, personalized, cached: false };
};

export interface QQRecommendPlaylist {
  id: string;
  name: string;
  cover: string;
  playCount: number;
}

/** 获取 QQ 推荐歌单 */
export const getRecommendPlaylists = async (
  id?: string,
  limit = 12,
): Promise<{ list: QQRecommendPlaylist[] }> => {
  await initQQSessionStore();
  const session = id ? touchSession(id) : null;
  const cookie =
    session && hasMusicKey(session.cookies) ? buildCookieHeader(session.cookies) : undefined;
  const payload = {
    comm: { cv: 1602, ct: 20 },
    req_0: {
      module: "music.playlist.PlaylistSquare",
      method: "GetRecommendFeed",
      param: { From: 0, Size: Math.max(1, Math.min(30, limit)) },
    },
  };
  const json = await requestQqMusicuGet(payload, cookie);
  const list = json?.req_0?.data?.List;
  const result: QQRecommendPlaylist[] = [];
  if (Array.isArray(list)) {
    for (const entry of list) {
      const basic = entry?.Playlist?.basic;
      if (!basic) continue;
      const playlistId = String(basic.dirid ?? basic.tid ?? "").trim();
      const name = String(basic.title ?? "").trim();
      if (!playlistId || !name) continue;
      result.push({
        id: playlistId,
        name,
        cover: String(basic.cover?.small_url ?? basic.cover?.default_url ?? ""),
        playCount: Number(basic.play_cnt ?? basic.visitnum ?? basic.playcnt ?? 0) || 0,
      });
    }
  }
  return { list: result.slice(0, limit) };
};

// 模块加载即尝试恢复落盘会话，让 Android 内嵌 Node 启动后尽快可识别旧 session
void initQQSessionStore().catch((error) => {
  console.warn(`[qqmusic] 初始化会话存储失败: ${(error as Error).message}`);
});
