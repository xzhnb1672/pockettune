import { defineStore } from "pinia";
import {
  checkKugouQr,
  getKugouLiked,
  getKugouMe,
  getKugouQr,
  getKugouRecommendDaily,
  logoutKugou,
  type KugouLikedSong,
  type KugouQrResult,
  type KugouQrStatus,
} from "@/api/kugouAuth";
import { secureUrl, toArtistMetaList } from "@/api/platform/types";
import type { SongType } from "@/types/main";

const SESSION_KEY = "kugou_session";
const QR_SESSION_KEY = "kugou_qr_session";
const QR_IMAGE_KEY = "kugou_qr_image";
const QR_URL_KEY = "kugou_qr_url";

const readStorage = (key: string): string => {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
};

const writeStorage = (key: string, value: string) => {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // 存储不可用时仅影响刷新恢复
  }
};

/** 将服务端统一字段映射为项目歌曲类型 */
const toSong = (item: KugouLikedSong): SongType => ({
  id: item.id,
  name: item.name,
  artists: toArtistMetaList(item.artists ?? []),
  album: { id: 0, name: item.album || "未知专辑" },
  cover: secureUrl(item.cover),
  duration: item.duration,
  free: 0,
  mv: null,
  type: "song",
  source: "kugou",
  hash: item.hash,
  qualityHashes: item.qualityHashes ?? {},
});

interface KugouState {
  /** 登录态会话标识（仅本地保存，不写入日志） */
  session: string;
  qrSession: string;
  qr: KugouQrResult | null;
  qrStatus: KugouQrStatus | "idle";
  loggedIn: boolean;
  nickname: string;
  userid: string | null;
  likedSongs: SongType[];
  loading: boolean;
  /** 每日推荐歌曲 */
  dailySongs: SongType[];
  /** 每日推荐更新时间 */
  dailyUpdatedAt: number | null;
  /** 正在拉取每日推荐 */
  dailyLoading: boolean;
  error: string;
  /** 冷启动恢复时发现服务端会话已失效（用于提示重新登录，不持久化） */
  sessionExpired: boolean;
}

export const useKugouStore = defineStore("kugou", {
  state: (): KugouState => ({
    session: "",
    qrSession: "",
    qr: null,
    qrStatus: "idle",
    loggedIn: false,
    nickname: "",
    userid: null,
    likedSongs: [],
    loading: false,
    dailySongs: [],
    dailyUpdatedAt: null,
    dailyLoading: false,
    error: "",
    sessionExpired: false,
  }),

  actions: {
    /** 刷新后恢复登录态 */
    async restore(): Promise<boolean> {
      // 与其他恢复入口并发时不要重置过期标记（否则会吞掉需要重新登录的提示）
      this.session = readStorage(SESSION_KEY);
      this.qrSession = readStorage(QR_SESSION_KEY);
      const image = readStorage(QR_IMAGE_KEY);
      const url = readStorage(QR_URL_KEY);
      if (this.qrSession && (image || url)) {
        this.qr = { session: this.qrSession, qrcode: image || null, url, expiresIn: 300 };
      }
      if (!this.session) return false;
      const ok = await this.refreshMe();
      // refreshMe 在服务端明确未登录时会清空 session；据此标记需要重新登录。
      // 网络错误时 session 会被保留，不误报过期。
      if (!ok && !this.session) this.sessionExpired = true;
      return ok;
    },

    /** 向服务端校验登录态 */
    async refreshMe() {
      try {
        const result = await getKugouMe(this.session);
        this.loggedIn = result.loggedIn;
        this.nickname = result.nickname || "";
        this.userid = result.userid;
        if (!result.loggedIn) this.clearSession();
        return result.loggedIn;
      } catch (error) {
        this.error = error instanceof Error ? error.message : "登录状态校验失败";
        return false;
      }
    },

    /** 生成新二维码 */
    async startLogin() {
      this.loading = true;
      this.error = "";
      try {
        const result = await getKugouQr();
        this.qr = result;
        this.qrSession = result.session;
        this.qrStatus = "waiting";
        writeStorage(QR_SESSION_KEY, result.session);
        writeStorage(QR_IMAGE_KEY, result.qrcode ?? "");
        writeStorage(QR_URL_KEY, result.url);
      } catch (error) {
        this.error = error instanceof Error ? error.message : "二维码获取失败";
        this.qrStatus = "failed";
      } finally {
        this.loading = false;
      }
    },

    /** 轮询扫码状态，返回是否登录成功 */
    async pollQr() {
      if (!this.qrSession) return false;
      try {
        const result = await checkKugouQr(this.qrSession);
        this.qrStatus = result.status;
        if (result.status === "success" && result.session) {
          this.session = result.session;
          this.nickname = result.nickname || "";
          this.userid = result.userid || null;
          this.loggedIn = true;
          this.sessionExpired = false;
          writeStorage(SESSION_KEY, this.session);
          this.clearQr();
          void this.loadLiked();
          return true;
        }
        return false;
      } catch (error) {
        this.error = error instanceof Error ? error.message : "扫码状态查询失败";
        return false;
      }
    },

    /** 拉取我喜欢歌单 */
    async loadLiked() {
      if (!this.session) return;
      this.loading = true;
      this.error = "";
      try {
        const result = await getKugouLiked(this.session);
        this.likedSongs = (result.songs ?? []).map(toSong);
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 401) {
          this.clearSession();
          this.error = "酷狗登录已失效，请重新扫码";
        } else {
          this.error = error instanceof Error ? error.message : "喜欢歌曲同步失败";
        }
      } finally {
        this.loading = false;
      }
    },

    /** 拉取每日推荐（6 小时内命中本地缓存） */
    async loadDaily(force = false) {
      if (!this.loggedIn || !this.session) return;
      if (
        !force &&
        this.dailySongs.length > 0 &&
        this.dailyUpdatedAt &&
        Date.now() - this.dailyUpdatedAt < 6 * 3600 * 1000
      ) {
        return;
      }
      if (this.dailyLoading) return;
      this.dailyLoading = true;
      try {
        const result = await getKugouRecommendDaily(this.session);
        this.dailySongs = (result.songs ?? []).map(toSong);
        this.dailyUpdatedAt = Date.now();
      } catch (error) {
        console.warn("拉取酷狗每日推荐失败:", error);
      } finally {
        this.dailyLoading = false;
      }
    },

    /** 退出登录 */
    async logout() {
      const session = this.session;
      this.clearSession();
      this.sessionExpired = false;
      this.likedSongs = [];
      this.clearQr();
      if (!session) return;
      try {
        await logoutKugou(session);
      } catch {
        // 本地状态已清理，服务端清理失败不影响退出
      }
    },

    /** 清理二维码会话 */
    clearQr() {
      this.qrSession = "";
      this.qr = null;
      this.qrStatus = "idle";
      writeStorage(QR_SESSION_KEY, "");
      writeStorage(QR_IMAGE_KEY, "");
      writeStorage(QR_URL_KEY, "");
    },

    /** 清理登录会话 */
    clearSession() {
      this.session = "";
      this.loggedIn = false;
      this.nickname = "";
      this.userid = null;
      this.dailySongs = [];
      this.dailyUpdatedAt = null;
      writeStorage(SESSION_KEY, "");
    },
  },
});
