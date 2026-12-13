import { defineStore } from "pinia";
import type { SongType } from "@/types/main";
import {
  qqGetQr,
  qqCheckQr,
  qqMe,
  qqLogout,
  qqLiked,
  qqRecommendDaily,
  type QQCheckStatus,
} from "@/api/qqmusicAuth";

interface QQMusicState {
  /** 服务端会话 id（不透明标识，非登录 Cookie） */
  session: string;
  /** 是否已登录 */
  loggedIn: boolean;
  /** 昵称 */
  nickname: string;
  /** QQ 号 */
  uin: string;
  /** “我喜欢” 歌曲 */
  likedSongs: SongType[];
  /** 正在拉取喜欢歌曲 */
  likedLoading: boolean;
  /** 每日推荐歌曲 */
  dailySongs: SongType[];
  /** 每日推荐更新时间 */
  dailyUpdatedAt: number | null;
  /** 正在拉取每日推荐 */
  dailyLoading: boolean;
  /** 正在检查扫码状态 */
  checking: boolean;
  /** 二维码图片 data URL */
  qrImage: string;
  /** 扫码状态 */
  qrStatus: QQCheckStatus;
  /** 扫码状态提示（用于提示用户刷新二维码） */
  qrMessage: string;
  /** 正在恢复登录 */
  restoring: boolean;
  /** 冷启动恢复时发现服务端会话已失效（用于提示重新登录，不持久化） */
  sessionExpired: boolean;
}

export const useQQMusicStore = defineStore("qqmusic", {
  state: (): QQMusicState => ({
    session: "",
    loggedIn: false,
    nickname: "",
    uin: "",
    likedSongs: [],
    likedLoading: false,
    dailySongs: [],
    dailyUpdatedAt: null,
    dailyLoading: false,
    checking: false,
    qrImage: "",
    qrStatus: "waiting",
    qrMessage: "",
    restoring: false,
    sessionExpired: false,
  }),
  getters: {
    /** 展示用的账号名 */
    displayName: (state): string => state.nickname || state.uin || "QQ音乐",
  },
  actions: {
    /**
     * 获取新的登录二维码
     */
    async fetchQr() {
      this.qrStatus = "waiting";
      this.qrImage = "";
      this.qrMessage = "";
      const result = await qqGetQr();
      if (!result?.session) throw new Error("二维码获取失败");
      this.session = result.session;
      this.qrImage = result.image;
      return result;
    },
    /**
     * 检查扫码状态
     * @returns 状态字符串
     */
    async checkQr(): Promise<QQCheckStatus> {
      if (!this.session || this.checking) return this.qrStatus;
      this.checking = true;
      try {
        const result = await qqCheckQr(this.session);
        if (!result?.status) return this.qrStatus;
        const message = result.message ?? "";
        // 扫码已确认但缺少音乐凭证时，保留 session 与二维码，让用户点刷新重试
        if (result.status === "failed" && message.includes("凭证")) {
          this.qrStatus = "expired";
          this.qrMessage = message;
          return this.qrStatus;
        }
        this.qrStatus = result.status;
        // failed / expired 都要把服务端返回的具体原因展示出来，不能静默失败
        if (result.status === "failed" || result.status === "expired") {
          this.qrMessage = message;
          return this.qrStatus;
        }
        if (result.status === "success") {
          // 只有服务端真正拿到音乐凭证（loggedIn === true）才算登录成功，不能仅凭 code=0
          if (result.loggedIn === true) {
            this.loggedIn = true;
            this.sessionExpired = false;
            this.qrMessage = "";
            if (result.nickname) this.nickname = result.nickname;
            if (result.uin) this.uin = result.uin;
          } else {
            this.qrStatus = "failed";
            this.qrMessage = message || "扫码已确认，但未获取 QQ 音乐凭证，请刷新后重试";
          }
        }
        return this.qrStatus;
      } finally {
        this.checking = false;
      }
    },
    /**
     * 刷新后恢复登录（服务端会话仍在时）
     */
    async restore(): Promise<boolean> {
      // 不在此重置 sessionExpired：多个入口（App 初始化 / Nav / 喜欢页）可能并发调用，
      // 若提前返回会误清掉另一个入口刚判定的过期标记。
      if (!this.session || this.loggedIn) return false;
      this.restoring = true;
      try {
        const me = await qqMe(this.session);
        if (me?.loggedIn) {
          this.loggedIn = true;
          this.nickname = me.nickname || this.nickname;
          this.uin = me.uin || this.uin;
          return true;
        }
        // 服务端会话已不存在（例如 App 重启后会话未恢复）：清空失效 session，
        // 避免后续反复用无效 id 请求，并标记需要重新登录提示。
        this.clearSession();
        this.sessionExpired = true;
        return false;
      } catch (error) {
        // 网络类错误不清空本地 session，等待下次再恢复
        console.warn("恢复 QQ 音乐登录失败:", error);
        return false;
      } finally {
        this.restoring = false;
      }
    },
    /**
     * 拉取“我喜欢”歌曲
     */
    async loadLiked() {
      if (!this.session || this.likedLoading) return this.likedSongs;
      this.likedLoading = true;
      try {
        const result = await qqLiked(this.session);
        if (Array.isArray(result?.songs)) this.likedSongs = result.songs;
        return this.likedSongs;
      } finally {
        this.likedLoading = false;
      }
    },
    /**
     * 拉取每日推荐（6 小时内命中本地缓存）
     */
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
        const res = await qqRecommendDaily(this.session);
        this.dailySongs = res.songs ?? [];
        this.dailyUpdatedAt = Date.now();
      } catch (error) {
        console.warn("拉取 QQ 每日推荐失败:", error);
      } finally {
        this.dailyLoading = false;
      }
    },
    /**
     * 退出登录
     */
    async logout() {
      const session = this.session;
      if (session) {
        try {
          await qqLogout(session);
        } catch (error) {
          console.warn("QQ 退出登录请求失败:", error);
        }
      }
      this.clearSession();
      this.sessionExpired = false;
    },
    /**
     * 清空本地登录态
     */
    clearSession() {
      this.session = "";
      this.loggedIn = false;
      this.nickname = "";
      this.uin = "";
      this.likedSongs = [];
      this.dailySongs = [];
      this.dailyUpdatedAt = null;
      this.qrImage = "";
      this.qrStatus = "waiting";
      this.qrMessage = "";
    },
  },
  persist: {
    key: "qqmusic-store",
    storage: localStorage,
    pick: ["session", "nickname", "uin"],
  },
});
