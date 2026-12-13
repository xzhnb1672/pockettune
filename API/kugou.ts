import http from "node:http";
import https from "node:https";
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createSessionStore } from "./session-store";

// 酷狗 Android 协议常量（来自公开客户端配置）
const APP_ID = 1005;
const SRC_APP_ID = 2919;
const CLIENT_VER = 20489;
const WEB_SALT = "NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt";
const ANDROID_SALT = "OIlwieks28dk2k092lksi2UIkp";
const LOGIN_ORIGIN = "https://login-user.kugou.com";
const GATEWAY_ORIGIN = "https://gateway.kugou.com";
const QR_URL = `https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=${APP_ID}&`;

// 会话有效期：二维码 5 分钟，登录态 30 天（需跨 App 重启保存登录态）
const QR_TTL = 5 * 60 * 1000;
const ACCOUNT_TTL = 30 * 24 * 60 * 60 * 1000;

interface QrSession {
  key: string;
  createdAt: number;
}

interface AccountSession {
  userid: string;
  token: string;
  nickname: string;
  createdAt: number;
}

interface RouteResult {
  status: number;
  body: Record<string, unknown>;
  cookies?: string[];
}

interface RequestOptions {
  method?: "GET" | "POST";
  params?: Record<string, string | number>;
  data?: Record<string, unknown>;
  encrypt?: "web" | "android";
  headers?: Record<string, string>;
}

interface UpstreamResult {
  status: number;
  json: any;
}

const qrSessions = new Map<string, QrSession>();
const accountSessions = new Map<string, AccountSession>();

/* ------------------------------------------------------------------ */
/* 账号会话持久化（跨 App 重启保存登录态）                             */
/* ------------------------------------------------------------------ */

const accountSessionStore = createSessionStore<AccountSession>("kugou");

/** 落盘账号会话；绝不打印 token */
const persistAccount = (id: string, session: AccountSession): void => {
  void accountSessionStore.save(id, session);
};

/** 删除落盘账号会话（退出登录时调用） */
const removePersistedAccount = (id: string): void => {
  if (!id) return;
  void accountSessionStore.delete(id);
};

let kugouSessionsLoadPromise: Promise<void> | null = null;

/** 启动时把落盘账号会话读回内存；多次调用只执行一次 */
export const initKugouSessionStore = (): Promise<void> => {
  if (!kugouSessionsLoadPromise) {
    kugouSessionsLoadPromise = (async () => {
      const entries = await accountSessionStore.loadAll(ACCOUNT_TTL);
      let restored = 0;
      for (const entry of entries) {
        const data = entry.data;
        if (!data?.token || !data.userid) continue;
        if (accountSessions.has(entry.id)) continue;
        accountSessions.set(entry.id, {
          token: data.token,
          userid: data.userid,
          nickname: data.nickname || `酷狗用户 ${data.userid}`,
          createdAt: data.createdAt || entry.savedAt,
        });
        restored += 1;
      }
      if (restored > 0) {
        console.log(`[kugou-api] 已从磁盘恢复 ${restored} 个登录会话`);
      }
    })();
  }
  return kugouSessionsLoadPromise;
};

const md5 = (value: string): string => createHash("md5").update(value).digest("hex");

const signWeb = (params: Record<string, string | number>): string => {
  const joined = Object.keys(params)
    .map((key) => `${key}=${params[key]}`)
    .sort()
    .join("");
  return md5(`${WEB_SALT}${joined}${WEB_SALT}`);
};

const signAndroid = (params: Record<string, string | number>, data: string): string => {
  const joined = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("");
  return md5(`${ANDROID_SALT}${joined}${data}${ANDROID_SALT}`);
};

const cleanupExpired = () => {
  const now = Date.now();
  for (const [id, session] of qrSessions) {
    if (now - session.createdAt > QR_TTL) qrSessions.delete(id);
  }
  for (const [id, session] of accountSessions) {
    if (now - session.createdAt > ACCOUNT_TTL) {
      accountSessions.delete(id);
      removePersistedAccount(id);
    }
  }
};

const requestUpstream = (
  url: string,
  method: "GET" | "POST",
  headers: Record<string, string>,
  body?: string,
  redirects = 0,
): Promise<UpstreamResult> => {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https://") ? https : http;
    const request = client.request(url, { method, headers, timeout: 15000 }, (response) => {
      const status = response.statusCode ?? 500;
      if (status >= 300 && status < 400 && response.headers.location && redirects < 3) {
        response.resume();
        const next = new URL(response.headers.location, url).toString();
        requestUpstream(next, method, headers, body, redirects + 1).then(resolve, reject);
        return;
      }
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer | string) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        try {
          resolve({ status, json: JSON.parse(text) });
        } catch {
          reject(new Error("上游返回非 JSON 数据"));
        }
      });
    });
    request.on("timeout", () => request.destroy(new Error("上游请求超时")));
    request.on("error", reject);
    if (body) request.write(body);
    request.end();
  });
};

const requestKugou = async (origin: string, path: string, options: RequestOptions = {}) => {
  const clienttime = Math.floor(Date.now() / 1000);
  const data = options.data ? JSON.stringify(options.data) : "";
  const params: Record<string, string | number> = {
    dfid: "-",
    mid: "0",
    uuid: "-",
    appid: APP_ID,
    clientver: CLIENT_VER,
    clienttime,
    ...(options.params ?? {}),
  };
  const signature = options.encrypt === "web" ? signWeb(params) : signAndroid(params, data);
  const url = new URL(path, origin);
  for (const [key, value] of Object.entries({ ...params, signature })) {
    url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = {
    "User-Agent": "Android15-1070-11083-46-0-DiscoveryDRADProtocol-wifi",
    dfid: "-",
    clienttime: String(clienttime),
    mid: "0",
    "kg-rc": "1",
    "kg-thash": "5d816a0",
    "kg-rec": "1",
    "kg-rf": "B9EDA08A64250DEFFBCADDEE00F8F25F",
    ...(options.headers ?? {}),
  };
  if (data) headers["Content-Type"] = "application/json;charset=utf-8";

  const result = await requestUpstream(
    url.toString(),
    options.method ?? "GET",
    headers,
    data || undefined,
  );
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`上游 HTTP ${result.status}`);
  }
  return result.json;
};

const readCookie = (header: string | undefined, name: string): string => {
  if (!header) return "";
  for (const pair of header.split(";")) {
    const [key, ...parts] = pair.trim().split("=");
    if (key === name) return decodeURIComponent(parts.join("="));
  }
  return "";
};

const getHeader = (headers: Record<string, unknown>, name: string): string => {
  const value = headers[name];
  if (Array.isArray(value)) return String(value[0] ?? "");
  return typeof value === "string" ? value : "";
};

const resolveSessionId = (
  query: Record<string, unknown>,
  headers: Record<string, unknown>,
): string => {
  const fromQuery = String(query.session ?? "").trim();
  if (fromQuery) return fromQuery;
  const fromHeader = getHeader(headers, "x-kugou-session").trim();
  if (fromHeader) return fromHeader;
  return readCookie(getHeader(headers, "cookie"), "kugou_session");
};

const getAccount = (sessionId: string): AccountSession | null => {
  if (!sessionId) return null;
  const session = accountSessions.get(sessionId);
  if (!session || Date.now() - session.createdAt > ACCOUNT_TTL) {
    accountSessions.delete(sessionId);
    return null;
  }
  return session;
};

const stableNumericId = (value: string): number => {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const result = hash >>> 0;
  return result === 0 ? 1 : result;
};

const pickText = (...values: unknown[]): string => {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text && text !== "0") return text;
  }
  return "";
};

const pickCover = (item: Record<string, any>): string => {
  const cover =
    pickText(item.cover, item.cover_url, item.pic, item.imgurl, item.album_cover) ||
    pickText(item.trans_param?.union_cover);
  return cover.replace(/^http:\/\//, "https://").replace(/\{size\}/g, "300");
};

const parseDuration = (value: unknown): number => {
  const seconds = Number(value ?? 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return seconds < 100000 ? Math.round(seconds * 1000) : Math.round(seconds);
};

interface LikedSong {
  id: number;
  hash: string;
  name: string;
  artists: string[];
  album: string;
  cover: string;
  duration: number;
  qualityHashes: Record<string, string>;
}

const toLikedSong = (item: Record<string, any>): LikedSong | null => {
  const hash = pickText(item.hash, item.audio_hash, item.FileHash);
  let name = pickText(
    item.songname,
    item.songname_original,
    item.ori_audio_name,
    item.OriSongName,
    item.audio_name,
  );
  let artist = pickText(
    item.author_name,
    item.singername,
    item.SingerName,
    item.singer_name,
    item.author,
  );
  const rawName = name || pickText(item.name, item.FileName, item.filename);
  if (!name && rawName.includes(" - ")) {
    const [left, ...rest] = rawName.split(" - ");
    artist = artist || left.trim();
    name = rest.join(" - ").trim();
  }
  name = (name || rawName).replace(/\.(mp3|flac|m4a|ape|wav|ogg|320k|128k)$/i, "").trim();
  if (!name) return null;

  const qualityHashes: Record<string, string> = {};
  if (hash) qualityHashes["128"] = hash;
  const hq = pickText(item.hash_320, item["320hash"], item.hq_hash);
  const sq = pickText(item.hash_flac, item.sqhash, item.flac_hash);
  const hires = pickText(item.hash_hires);
  if (hq) qualityHashes["320"] = hq;
  if (sq) qualityHashes.sq = sq;
  if (hires) qualityHashes.hires = hires;

  const artists = artist
    .split(/\s*(?:\/|、|&|,|;)\s*/)
    .map((value) => value.trim())
    .filter(Boolean);

  return {
    id:
      Number(item.audio_id) ||
      Number(item.mixsongid) ||
      Number(item.album_audio_id) ||
      (hash ? stableNumericId(hash) : stableNumericId(name + artist)),
    hash,
    name,
    artists,
    album: pickText(item.album_name, item.albumname, item.album, item.AlbumName),
    cover: pickCover(item),
    duration: parseDuration(item.timelen ?? item.time_length ?? item.duration ?? item.Duration),
    qualityHashes,
  };
};

const extractTracks = (json: any): Record<string, any>[] => {
  const data = json?.data ?? {};
  for (const key of ["info", "song_list", "songs", "audios", "lists"]) {
    const value = data[key];
    if (Array.isArray(value)) return value.filter((item) => item && typeof item === "object");
  }
  return [];
};

// 单页条数与最大页数：避免异常接口返回重复数据时无限分页（上限覆盖 12000 首）
const LIKED_PAGE_SIZE = 300;
const LIKED_MAX_PAGES = 40;

const fetchLikedTracks = async (account: AccountSession): Promise<LikedSong[]> => {
  const songs: LikedSong[] = [];
  const seen = new Set<string>();
  // 酷狗系统收藏单：2 = 我喜欢，1 = 默认收藏；两者都可能存有红心歌曲
  for (const listid of [2, 1]) {
    for (let page = 1; page <= LIKED_MAX_PAGES; page++) {
      const payload = {
        listid,
        userid: Number(account.userid) || 0,
        token: account.token,
        type: 0,
        page,
        pagesize: LIKED_PAGE_SIZE,
        area_code: 1,
        allplatform: 1,
        show_cover: 1,
      };
      const json = await requestKugou(GATEWAY_ORIGIN, "/v4/get_list_all_file_v3", {
        method: "POST",
        params: { plat: 1 },
        data: payload,
        encrypt: "android",
        headers: { "x-router": "cloudlist.service.kugou.com" },
      });
      const tracks = extractTracks(json);
      if (!tracks.length) break;

      let added = 0;
      for (const track of tracks) {
        const song = toLikedSong(track);
        if (!song) continue;
        const key = song.hash || `${song.name}-${song.artists.join(",")}`;
        if (seen.has(key)) continue;
        seen.add(key);
        songs.push(song);
        added++;
      }

      // 短页代表已经到底；整页都是重复项说明接口未按 page 分页，停止避免空转
      if (tracks.length < LIKED_PAGE_SIZE || added === 0) break;
    }
  }
  return songs;
};

/* ------------------------------------------------------------------ */
/* 每日推荐 / 推荐歌单                                                 */
/* ------------------------------------------------------------------ */

/** 每日推荐：有账号时带 Cookie 走个性化，无账号返回匿名通用推荐 */
const fetchEverydayRecommend = async (
  account?: AccountSession,
): Promise<{ songs: LikedSong[]; personalized: boolean }> => {
  const userid = account?.userid ?? "0";
  const headers: Record<string, string> = { "x-router": "everydayrec.service.kugou.com" };
  if (account) headers.Cookie = `token=${account.token}; userid=${account.userid}`;
  const json = await requestKugou(GATEWAY_ORIGIN, "/everyday_song_recommend", {
    method: "POST",
    // token 只放 Cookie 头，避免出现在 URL query / 上游访问日志里
    params: { platform: "android", userid },
    data: { platform: "android", userid },
    encrypt: "android",
    headers,
  });
  const tracks = extractTracks(json);
  const songs = tracks
    .map(toLikedSong)
    .filter((song): song is LikedSong => Boolean(song));
  return { songs, personalized: Boolean(account) };
};

interface RecommendPlaylist {
  id: string;
  name: string;
  cover: string;
  playCount: number;
}

/** 推荐歌单（每日推荐主题列表）；匿名也可用 */
const fetchRecommendPlaylists = async (account?: AccountSession): Promise<RecommendPlaylist[]> => {
  const userid = account?.userid ?? "0";
  const json = await requestKugou(GATEWAY_ORIGIN, "/v2/getthemelist", {
    method: "POST",
    params: { platform: "android", userid },
    data: {
      platform: "android",
      clientver: CLIENT_VER,
      clienttime: Date.now(),
      area_code: 1,
      module_id: 1,
      userid,
    },
    encrypt: "android",
    headers: { "x-router": "everydayrec.service.kugou.com" },
  });
  const themeList = json?.data?.theme_list;
  const result: RecommendPlaylist[] = [];
  if (Array.isArray(themeList)) {
    for (const item of themeList) {
      if (!item || typeof item !== "object") continue;
      const id = pickText(item.id);
      const name = pickText(item.title, item.name);
      if (!id || !name) continue;
      result.push({
        id,
        name,
        cover: pickCover(item),
        playCount: Number(item.play_count ?? item.playcount ?? item.visitnum ?? 0) || 0,
      });
    }
  }
  return result;
};

const createQr = async (): Promise<RouteResult> => {
  const json = await requestKugou(LOGIN_ORIGIN, "/v2/qrcode", {
    params: { appid: 1001, type: 1, plat: 4, qrcode_txt: QR_URL, srcappid: SRC_APP_ID },
    encrypt: "web",
  });
  const key = pickText(json?.data?.qrcode);
  if (!key) throw new Error("二维码会话获取失败");

  const sessionId = randomBytes(16).toString("hex");
  qrSessions.set(sessionId, { key, createdAt: Date.now() });
  return {
    status: 200,
    body: {
      session: sessionId,
      qrcode: pickText(json?.data?.qrcode_img) || null,
      url: `https://h5.kugou.com/apps/loginQRCode/html/index.html?qrcode=${encodeURIComponent(key)}`,
      expiresIn: QR_TTL / 1000,
    },
  };
};

const checkQr = async (sessionId: string): Promise<RouteResult> => {
  const session = qrSessions.get(sessionId);
  if (!session || Date.now() - session.createdAt > QR_TTL) {
    qrSessions.delete(sessionId);
    return { status: 200, body: { status: "expired", message: "二维码已过期，请刷新" } };
  }

  const json = await requestKugou(LOGIN_ORIGIN, "/v2/get_userinfo_qrcode", {
    params: { plat: 4, appid: APP_ID, srcappid: SRC_APP_ID, qrcode: session.key },
    encrypt: "web",
  });
  const status = Number(json?.data?.status ?? json?.status ?? 0);
  if (status === 1)
    return { status: 200, body: { status: "waiting", message: "请使用酷狗 App 扫码" } };
  if (status === 2)
    return { status: 200, body: { status: "scanned", message: "已扫码，请在 App 中确认" } };

  if (status === 4) {
    const token = pickText(json?.data?.token);
    const userid = pickText(json?.data?.userid);
    if (!token || !userid) {
      return { status: 200, body: { status: "failed", message: "登录凭证缺失，请重新扫码" } };
    }
    const accountId = randomBytes(16).toString("hex");
    const nickname =
      pickText(
        json?.data?.nickname,
        json?.data?.nick_name,
        json?.data?.user_name,
        json?.data?.username,
      ) || `酷狗用户 ${userid}`;
    const account: AccountSession = { token, userid, nickname, createdAt: Date.now() };
    accountSessions.set(accountId, account);
    // 登录成功即落盘，保证强杀 App 后重启仍可恢复
    persistAccount(accountId, account);
    qrSessions.delete(sessionId);
    return {
      status: 200,
      body: { status: "success", session: accountId, nickname, userid },
      cookies: [
        `kugou_session=${accountId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ACCOUNT_TTL / 1000}`,
      ],
    };
  }

  qrSessions.delete(sessionId);
  return { status: 200, body: { status: "expired", message: "二维码已失效，请刷新" } };
};

const getMe = (sessionId: string): RouteResult => {
  const account = getAccount(sessionId);
  if (!account) return { status: 200, body: { loggedIn: false, nickname: "", userid: null } };
  return {
    status: 200,
    body: { loggedIn: true, nickname: account.nickname, userid: account.userid },
  };
};

const logout = (sessionId: string): RouteResult => {
  // 同时清理账号会话与扫码会话，避免未登录状态下 logout 后二维码仍可轮询
  accountSessions.delete(sessionId);
  removePersistedAccount(sessionId);
  qrSessions.delete(sessionId);
  return {
    status: 200,
    body: { ok: true },
    cookies: ["kugou_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"],
  };
};

export const handleKugouRoute = async (
  pathname: string,
  method: string,
  query: Record<string, unknown> = {},
  headers: Record<string, unknown> = {},
): Promise<RouteResult> => {
  await initKugouSessionStore();
  cleanupExpired();
  try {
    if (pathname === "/api/kugou/qr" && method === "GET") return await createQr();
    if (pathname === "/api/kugou/qr/check" && method === "GET") {
      return await checkQr(String(query.session ?? "").trim());
    }
    if (pathname === "/api/kugou/me" && method === "GET") {
      return getMe(resolveSessionId(query, headers));
    }
    if (pathname === "/api/kugou/logout" && method === "POST") {
      return logout(resolveSessionId(query, headers));
    }
    if (pathname === "/api/kugou/liked" && method === "GET") {
      const account = getAccount(resolveSessionId(query, headers));
      if (!account) return { status: 401, body: { error: "未登录酷狗账号" } };
      const songs = await fetchLikedTracks(account);
      return { status: 200, body: { songs, count: songs.length } };
    }
    if (pathname === "/api/kugou/recommend/daily" && method === "GET") {
      // 无 session / 无效 session 都回退匿名推荐，不返回 401
      const account = getAccount(resolveSessionId(query, headers));
      const { songs, personalized } = await fetchEverydayRecommend(account ?? undefined);
      return { status: 200, body: { code: 0, songs, count: songs.length, personalized } };
    }
    if (pathname === "/api/kugou/recommend/playlists" && method === "GET") {
      const account = getAccount(resolveSessionId(query, headers));
      const list = await fetchRecommendPlaylists(account ?? undefined);
      return { status: 200, body: { code: 0, list } };
    }
    return { status: 404, body: { error: "API not found" } };
  } catch (error) {
    // 只记录错误类型，不输出凭证或 Cookie
    const message = error instanceof Error ? error.message : "未知错误";
    console.error("[kugou-api] 请求处理失败", pathname, message);
    return { status: 502, body: { error: "酷狗服务暂时不可用" } };
  }
};

const sendResult = (reply: FastifyReply, result: RouteResult) => {
  if (result.cookies?.length) {
    for (const cookie of result.cookies) reply.header("Set-Cookie", cookie);
  }
  return reply.status(result.status).send(result.body);
};

/** 在 Standalone Fastify 服务中注册酷狗路由 */
export const registerKugouRoutes = (server: FastifyInstance) => {
  const routes: Array<{ path: string; method: "GET" | "POST" }> = [
    { path: "/api/kugou/qr", method: "GET" },
    { path: "/api/kugou/qr/check", method: "GET" },
    { path: "/api/kugou/me", method: "GET" },
    { path: "/api/kugou/logout", method: "POST" },
    { path: "/api/kugou/liked", method: "GET" },
    { path: "/api/kugou/recommend/daily", method: "GET" },
    { path: "/api/kugou/recommend/playlists", method: "GET" },
  ];
  for (const route of routes) {
    server.route({
      method: route.method,
      url: route.path,
      handler: async (request: FastifyRequest, reply: FastifyReply) => {
        const result = await handleKugouRoute(
          route.path,
          route.method,
          (request.query as Record<string, unknown>) ?? {},
          request.headers as Record<string, unknown>,
        );
        return sendResult(reply, result);
      },
    });
  }
};
