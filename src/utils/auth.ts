import { getCookie, removeCookie, setCookies } from "./cookie";
import type { CoverType, ArtistType, SongType } from "@/types/main";
import {
  userAccount,
  userDetail,
  userSubcount,
  userLike,
  userDj,
  userMv,
  userArtist,
  userAlbum,
  userPlaylist,
} from "@/api/user";
import { likeSong } from "@/api/song";
import { formatCoverList, formatArtistsList, formatSongsList } from "@/utils/format";
import { useDataStore, useMusicStore, useLocalStore } from "@/stores";
import { logout, refreshLogin } from "@/api/login";
import { debounce, isFunction, type DebouncedFunc } from "lodash-es";
import { isBeforeSixAM } from "./time";
import { dailyRecommend } from "@/api/rec";
import { isElectron } from "./env";
import { likePlaylist, playlistTracks } from "@/api/playlist";
import { likeArtist } from "@/api/artist";
import { likeAlbum } from "@/api/album";
import { radioSub } from "@/api/radio";
import router from "@/router";
import { usePlayerController } from "@/core/player/PlayerController";

type BackgroundSyncTask = {
  name: string;
  task: () => Promise<unknown>;
};

const _runBackgroundUserSync = (userId: number, tasks: BackgroundSyncTask[]) => {
  // 延后并串行执行非核心同步，避免登录后立刻与「我喜欢的音乐」抢占手机端内置服务
  setTimeout(() => {
    void (async () => {
      const dataStore = useDataStore();
      for (const { name, task } of tasks) {
        if (!isLogin() || dataStore.userData.userId !== userId) {
          console.warn(`Abort background user sync (${name}): account changed`);
          return;
        }
        try {
          await task();
        } catch (reason) {
          console.warn(`Non-critical user sync failed: ${name}`, reason);
        }
      }
    })();
  }, 1500);
};

// 单飞去重：避免登录回调与页面挂载并发触发重复的用户/歌单同步请求
let userDataSyncPromise: Promise<void> | null = null;
let likePlaylistSyncPromise: Promise<void> | null = null;
let likePlaylistSyncUserId = 0;

/**
 * 用户是否登录
 * @returns 0 - 未登录 / 1 - 正常登录 / 2 - UID 登录
 */
export const isLogin = (): 0 | 1 | 2 => {
  const dataStore = useDataStore();
  if (!dataStore.userLoginStatus) return 0;
  if (dataStore.loginType === "uid") return 2;
  return getCookie("MUSIC_U") ? 1 : 0;
};

/**
 * 校验并纠正假登录态（userLoginStatus 为 true 但缺少 MUSIC_U Cookie）
 * @returns 0 - 未登录 / 1 - 正常登录 / 2 - UID 登录
 */
export const syncLoginStatus = (): 0 | 1 | 2 => {
  const dataStore = useDataStore();
  const status = isLogin();
  if (!status && dataStore.userLoginStatus) {
    dataStore.userLoginStatus = false;
  }
  return status;
};

// 退出登录
export const toLogout = async (clearUserList = false): Promise<void> => {
  const dataStore = useDataStore();
  await logout();
  // 去除 cookie
  removeCookie("MUSIC_U");
  removeCookie("__csrf");
  sessionStorage.clear();
  // 清除用户数据
  // 注意：如果是切换账号，不应该清除 userList
  await dataStore.clearUserData();
  if (clearUserList) {
    dataStore.userList = [];
  }
  // 跳转首页
  router.push("/");
  window.$message.success("成功退出登录");
};

// 刷新登录
export const refreshLoginData = async () => {
  // lastLoginTime 是否超过 3 天
  const lastLoginTime = localStorage.getItem("lastLoginTime");
  // 超时时长
  const timeout = 3 * 24 * 60 * 60 * 1000;
  if (lastLoginTime && Date.now() - Number(lastLoginTime) > timeout) {
    // 刷新登录
    const result = await refreshLogin();
    if (result?.code === 200) {
      setCookies(result.cookie);
      localStorage.setItem("lastLoginTime", Date.now().toString());
    }
    return result;
  }
};

/**
 * 获取原始 Cookie 值 (不解码)
 */
const getRawCookie = (name: string) => {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(";").shift();
  return localStorage.getItem(`cookie-${name}`);
};

/**
 * 保存当前账号
 */
export const saveCurrentAccount = () => {
  const dataStore = useDataStore();
  if (!isLogin()) return;

  const { userId, name, avatarUrl } = dataStore.userData;
  const loginType = dataStore.loginType;

  // 校验：如果必须信息缺失，不保存
  if (!userId || !name || name === "未知用户名") {
    console.warn("用户信息不完整，无法保存");
    return;
  }

  // 获取关键 Cookies
  const cookies: Record<string, string> = {};
  const cookieKeys = ["MUSIC_U", "__csrf", "NMTID"];
  cookieKeys.forEach((key) => {
    // 获取原始值
    const val = getRawCookie(key);
    if (val) cookies[key] = val;
  });

  // 如果没有 MUSIC_U，无法保存
  if (!cookies["MUSIC_U"]) return;

  const newAccount = {
    userId,
    name,
    avatarUrl: avatarUrl || "",
    cookies,
    loginType,
    lastLoginTime: Date.now(),
  };

  // 查找是否存在
  const index = dataStore.userList.findIndex((u) => u.userId === userId);
  if (index !== -1) {
    // 更新
    dataStore.userList[index] = newAccount;
  } else {
    // 新增
    dataStore.userList.push(newAccount);
  }
};

/**
 * 切换账号
 * @param userId 用户ID
 */
export const switchAccount = async (userId: number) => {
  const dataStore = useDataStore();
  const account = dataStore.userList.find((u) => u.userId === userId);
  if (!account) {
    window.$message.error("找不到该账号信息");
    return;
  }
  // 保存当前（如果已登录且不是要切换的同一个）
  if (isLogin() && dataStore.userData.userId !== userId) {
    saveCurrentAccount();
  }
  // 清除当前状态 (但不清除 userList)
  removeCookie("MUSIC_U");
  removeCookie("__csrf");
  await dataStore.clearUserData();
  // 设置新 Cookies
  Object.entries(account.cookies).forEach(([key, value]) => {
    // 直接写入 document.cookie 以保持原始值 (类似 cookie.ts 的 setCookies)
    const date = new Date();
    date.setFullYear(date.getFullYear() + 50);
    const expires = `expires=${date.toUTCString()}`;
    document.cookie = `${key}=${value}; ${expires}; path=/`;
    // 同步到 localStorage
    localStorage.setItem(`cookie-${key}`, value as string);
  });
  //  更新 Store
  dataStore.loginType = account.loginType;
  dataStore.userLoginStatus = true; // 预设为 true
  // 预先填充部分用户信息，避免刷新后因数据空被重定向回首页
  dataStore.userData.userId = account.userId;
  dataStore.userData.name = account.name;
  dataStore.userData.avatarUrl = account.avatarUrl;

  // 刷新页面
  // window.location.reload();
  // 重新获取用户数据
  window.$message.loading("正在切换账号...");
  try {
    // 恢复上次登录时间
    if (account.lastLoginTime) {
      localStorage.setItem("lastLoginTime", account.lastLoginTime.toString());
    }
    await refreshLoginData();
    await updateUserData();
    window.$message.success("切换账号成功");
    // 跳转首页
    router.push("/");
  } catch (error) {
    console.error("Failed to switch account:", error);
    window.$message.error("切换账号失败");
    // 回滚或踢出
    dataStore.userLoginStatus = false;
    router.push("/");
  }
};

/**
 * 移除账号
 * @param userId 用户ID
 */
export const removeAccount = (userId: number) => {
  const dataStore = useDataStore();
  const index = dataStore.userList.findIndex((u) => u.userId === userId);
  if (index !== -1) {
    dataStore.userList.splice(index, 1);
    window.$message.success("账号已移除");
  }
};

// 更新用户信息
export const updateUserData = async () => {
  if (!isLogin()) return;
  if (userDataSyncPromise) return userDataSyncPromise;

  userDataSyncPromise = (async () => {
    try {
      const dataStore = useDataStore();
      // userId
      const accountRes = await userAccount();
      const profile = accountRes?.profile;
      const userId = Number(profile?.userId || accountRes?.account?.id || 0);
      if (!userId) {
        throw new Error("未能获取有效账号信息（Cookie 可能未生效）");
      }

      // 若之前残留其它账号的喜欢缓存（如强制登录/添加账号切换），立即清理避免串号
      const prevUserId = dataStore.userData.userId;
      const prevPlaylistOwner = Number(dataStore.userLikeData.playlists?.[0]?.userId || 0);
      if (
        (prevUserId && prevUserId !== userId) ||
        (prevPlaylistOwner && prevPlaylistOwner !== userId) ||
        (dataStore.likeSongsList.userId && dataStore.likeSongsList.userId !== userId)
      ) {
        await dataStore.clearUserLikeCache();
      }

      // 先行写入基础用户信息，确保 userId 尽早就绪，避免用户立即点进「我喜欢的音乐」拿到 userId=0
      dataStore.userData = {
        ...dataStore.userData,
        userId,
        userType: profile?.userType ?? dataStore.userData.userType ?? 0,
        vipType: profile?.vipType ?? dataStore.userData.vipType ?? 0,
        name: profile?.nickname || dataStore.userData.name || "",
        avatarUrl: profile?.avatarUrl || dataStore.userData.avatarUrl || "",
        backgroundUrl: profile?.backgroundUrl || dataStore.userData.backgroundUrl || "",
        createTime: profile?.createTime ?? dataStore.userData.createTime,
      };

      // 详情与计数容错获取：任一失败不阻塞核心歌单同步
      const [detailResult, subcountResult] = await Promise.allSettled([
        userDetail(userId),
        userSubcount(),
      ]);
      const userDetailData = detailResult.status === "fulfilled" ? detailResult.value : null;
      const subcountData = subcountResult.status === "fulfilled" ? subcountResult.value : null;
      if (detailResult.status === "rejected") {
        console.warn("userDetail failed during updateUserData:", detailResult.reason);
      }
      if (subcountResult.status === "rejected") {
        console.warn("userSubcount failed during updateUserData:", subcountResult.reason);
      }

      const userData = Object.assign({}, profile || {}, userDetailData || {});

      // 若请求期间已登出或切号，放弃写入
      if (!isLogin() || dataStore.userData.userId !== userId) return;

      // 更改用户信息
      dataStore.userData = {
        userId,
        userType: userData.userType ?? 0,
        vipType: userData.vipType ?? 0,

        name: userData.nickname || dataStore.userData.name || "",
        level: userData.level ?? dataStore.userData.level,
        avatarUrl: userData.avatarUrl || dataStore.userData.avatarUrl || "",
        backgroundUrl: userData.backgroundUrl || dataStore.userData.backgroundUrl || "",
        createTime: userData.createTime ?? dataStore.userData.createTime,
        createDays: userData.createDays ?? dataStore.userData.createDays,
        artistCount: subcountData?.artistCount ?? dataStore.userData.artistCount,
        djRadioCount: subcountData?.djRadioCount ?? dataStore.userData.djRadioCount,
        mvCount: subcountData?.mvCount ?? dataStore.userData.mvCount,
        subPlaylistCount: subcountData?.subPlaylistCount ?? dataStore.userData.subPlaylistCount,
        createdPlaylistCount:
          subcountData?.createdPlaylistCount ?? dataStore.userData.createdPlaylistCount,
      };
      // 核心数据优先：先拉「我喜欢的音乐」所需的歌单与歌曲 ID，保证登录后能立刻看到列表
      const coreResults = await Promise.allSettled([
        updateUserLikePlaylist(),
        updateUserLikeSongs(),
      ]);
      const coreTaskNames = ["user-like-playlist", "user-like-songs"];
      coreResults.forEach((result, index) => {
        if (result.status === "rejected") {
          console.warn(`Core user sync failed: ${coreTaskNames[index]}`, result.reason);
        }
      });
      // 其余喜欢数据（歌手/专辑/MV/电台/每日推荐）延后串行同步，避免和核心请求抢占手机端内置服务
      _runBackgroundUserSync(userId, [
        { name: "user-like-artists", task: updateUserLikeArtists },
        { name: "user-like-albums", task: updateUserLikeAlbums },
        { name: "user-like-mvs", task: updateUserLikeMvs },
        { name: "user-like-djs", task: updateUserLikeDjs },
        { name: "daily-songs", task: () => updateDailySongsData() },
      ]);
    } catch (error) {
      console.error("❌ Error updating user data:", error);
      throw error;
    } finally {
      userDataSyncPromise = null;
    }
  })();

  return userDataSyncPromise;
};

// 更新用户信息 - 特殊登录模式
export const updateSpecialUserData = async (userData?: any) => {
  try {
    const dataStore = useDataStore();
    if (!userData) {
      const result = await userDetail(dataStore.userData.userId);
      userData = result?.profile;
    }
    const userId = Number(userData?.userId || 0);
    if (!userId) {
      throw new Error("未能获取有效 UID 账号信息");
    }
    const prevUserId = dataStore.userData.userId;
    const prevPlaylistOwner = Number(dataStore.userLikeData.playlists?.[0]?.userId || 0);
    if (
      (prevUserId && prevUserId !== userId) ||
      (prevPlaylistOwner && prevPlaylistOwner !== userId) ||
      (dataStore.likeSongsList.userId && dataStore.likeSongsList.userId !== userId)
    ) {
      await dataStore.clearUserLikeCache();
    }
    // 更改用户信息
    dataStore.userData = {
      userId,
      userType: userData.userType,
      vipType: userData.vipType,
      name: userData.nickname,
      level: userData.level,
      avatarUrl: userData.avatarUrl,
      backgroundUrl: userData.backgroundUrl,
      createTime: userData.createTime,
      createDays: userData.createDays,
    };
    // 获取用户喜欢数据
    await updateUserLikePlaylist();
  } catch (error) {
    console.error("❌ Error updating special user data:", error);
    throw error;
  }
};

// 更新用户喜欢歌曲
export const updateUserLikeSongs = async () => {
  const dataStore = useDataStore();
  const startUserId = dataStore.userData.userId;
  if (!isLogin() || !startUserId) return;
  const result = await userLike(startUserId);
  if (!Array.isArray(result?.ids)) return;
  // 请求期间切换账号/登出时丢弃结果，避免写回旧账号数据
  if (dataStore.userData.userId !== startUserId) {
    console.warn("Skip stale user-like-songs write: account changed");
    return;
  }
  await dataStore.setUserLikeData("songs", result.ids);
};

// 更新用户喜欢歌单
export const updateUserLikePlaylist = async () => {
  const dataStore = useDataStore();
  if (!isLogin()) return;

  // 若登录刚完成，userData.userId 尚未写入：先等待正在进行的账号同步或主动补拉
  if (!dataStore.userData.userId) {
    if (userDataSyncPromise) {
      await userDataSyncPromise.catch(() => {});
    } else if (isLogin() === 1) {
      await updateUserData().catch(() => {});
    }
  }

  const userId = dataStore.userData.userId;
  if (!isLogin() || !userId) return;

  // 单飞复用：登录同步与 liked.vue 同时拉取同一账号歌单时共享同一个请求
  if (likePlaylistSyncPromise && likePlaylistSyncUserId === userId) {
    return likePlaylistSyncPromise;
  }

  likePlaylistSyncUserId = userId;
  likePlaylistSyncPromise = (async () => {
    try {
      if (dataStore.loginType === "uid") {
        const result = await userPlaylist(30, 0, userId);
        if (!Array.isArray(result?.playlist)) {
          throw new Error("Failed to fetch UID user playlists");
        }
        if (dataStore.userData.userId !== userId) {
          console.warn("Skip stale user-like-playlist write: account changed");
          return;
        }
        await dataStore.setUserLikeData("playlists", formatCoverList(result.playlist));
        return;
      }
      // 计算数量
      const { createdPlaylistCount, subPlaylistCount } = dataStore.userData;
      const number = (createdPlaylistCount || 0) + (subPlaylistCount || 0) || 50;
      const result = await userPlaylist(number, 0, userId);
      if (!Array.isArray(result?.playlist)) {
        throw new Error("Failed to fetch user playlists");
      }
      if (dataStore.userData.userId !== userId) {
        console.warn("Skip stale user-like-playlist write: account changed");
        return;
      }
      await dataStore.setUserLikeData("playlists", formatCoverList(result.playlist));
    } finally {
      if (likePlaylistSyncUserId === userId) {
        likePlaylistSyncPromise = null;
        likePlaylistSyncUserId = 0;
      }
    }
  })();

  return likePlaylistSyncPromise;
};

// 更新用户喜欢歌手
export const updateUserLikeArtists = async () => {
  await setUserLikeDataLoop(userArtist, formatArtistsList, "artists");
};

// 更新用户喜欢专辑
export const updateUserLikeAlbums = async () => {
  await setUserLikeDataLoop(userAlbum, formatCoverList, "albums");
};

// 更新用户喜欢电台
export const updateUserLikeDjs = async () => {
  await setUserLikeDataLoop(userDj, formatCoverList, "djs");
};

// 更新用户喜欢MV
export const updateUserLikeMvs = async () => {
  await setUserLikeDataLoop(userMv, formatCoverList, "mvs");
};

// 喜欢歌曲
export const toLikeSong: DebouncedFunc<(song: SongType, like: boolean) => Promise<void>> = debounce(
  async (song: SongType, like: boolean): Promise<void> => {
    try {
      if (!isLogin()) {
        window.$message.warning("请登录后使用");
        return;
      }
      if (isLogin() === 2) {
        window.$message.warning("该登录模式暂不支持该操作");
        return;
      }
      const dataStore = useDataStore();
      const { id, path, type } = song;
      if (path || type === "streaming") {
        window.$message.warning("该类型歌曲暂未实现");
        return;
      }
      const likeList = dataStore.userLikeData.songs;
      const exists = likeList.includes(id);
      await likeSong(id, like);
      if (like && !exists) {
        window.$message.success("已添加到我喜欢的音乐");
      } else if (!like && exists) {
        window.$message.success("已取消喜欢");
      } else if (like && exists) {
        window.$message.info("我喜欢的音乐中已存在该歌曲");
      }
      // 更新
      usePlayerController().applySongLikeState(id, like);
      // ipc
      if (isElectron) window.electron.ipcRenderer.send("like-status-change", like);
    } catch (error) {
      window.$message.error(`${like ? "喜欢" : "取消"}音乐时发生错误`);
      console.error("❌ 更新喜欢歌曲时失败:", error);
    }
  },
  300,
  { leading: true, trailing: false },
);

const toLikeSomething = (
  actionName: string,
  thingName: string,
  request: () => (id: number, t: 1 | 2) => Promise<{ code: number }>,
  update: () => Promise<void>,
): DebouncedFunc<(id: number, like: boolean) => Promise<void>> =>
  debounce(
    async (id: number, like: boolean): Promise<void> => {
      // 错误情况
      if (!id) return;
      if (!isLogin()) {
        window.$message.warning("请登录后使用");
        return;
      }
      if (isLogin() === 2) {
        window.$message.warning("该登录模式暂不支持该操作");
        return;
      }
      // 请求
      const { code } = await request()(id, like ? 1 : 2);
      if (code === 200) {
        window.$message.success((like ? "" : "取消") + actionName + thingName + "成功");
        // 更新
        await update();
      } else {
        window.$message.success((like ? "" : "取消") + actionName + thingName + "失败，请重试");
        return;
      }
    },
    300,
    { leading: true, trailing: false },
  );

// 收藏/取消收藏歌单
export const toLikePlaylist = toLikeSomething(
  "收藏",
  "歌单",
  () => likePlaylist,
  updateUserLikePlaylist,
);

// 收藏/取消收藏专辑
export const toLikeAlbum = toLikeSomething("收藏", "专辑", () => likeAlbum, updateUserLikeAlbums);

// 收藏/取消收藏歌手
export const toLikeArtist = toLikeSomething(
  "收藏",
  "歌手",
  () => likeArtist,
  updateUserLikeArtists,
);

// 订阅/取消订阅播客
export const toSubRadio = toLikeSomething("订阅", "播客", () => radioSub, updateUserLikeDjs);

// 循环获取用户喜欢数据
const setUserLikeDataLoop = async <T>(
  apiFunction: (limit: number, offset: number) => Promise<any>,
  formatFunction: (data: any[]) => T[],
  key: "playlists" | "artists" | "albums" | "mvs" | "djs",
) => {
  const dataStore = useDataStore();
  const userId = dataStore.userData.userId;
  if (!isLogin() || !userId) return;

  let offset = 0;
  const allData: T[] = [];
  const limit = 50; // 限制每页50条

  while (true) {
    // 账号代次校验：登出/切号后立即中止旧任务
    if (!isLogin() || dataStore.userData.userId !== userId) {
      console.warn(`Abort stale ${key} sync: account changed`);
      return allData;
    }
    try {
      const result = await apiFunction(limit, offset);
      // 根据不同 API 提取数据字段
      let data: any[] = [];
      if (key === "djs") {
        data = result.djRadios || [];
      } else if (key === "playlists") {
        data = result.playlist || [];
      } else {
        data = result.data || [];
      }

      if (!Array.isArray(data) || data.length === 0) {
        break; // 没有更多数据
      }

      // 格式化并合并数据
      const formattedData = formatFunction(data);
      allData.push(...formattedData);

      // 数据少于分页大小，说明已是最后一页
      if (data.length < limit) {
        break;
      }

      offset += limit;
    } catch (error) {
      console.error(`Error fetching ${key} data at offset ${offset}:`, error);
      break;
    }
  }
  // 写入前再次校验归属，防止请求期间切号后写回旧账号数据
  if (!isLogin() || dataStore.userData.userId !== userId) {
    console.warn(`Skip stale ${key} write: account changed`);
    return allData;
  }
  // 保存数据
  if (key === "artists") {
    await dataStore.setUserLikeData(key, allData as ArtistType[]);
  } else if (key === "playlists" || key === "albums" || key === "mvs" || key === "djs") {
    await dataStore.setUserLikeData(key, allData as CoverType[]);
  }

  console.log(`✅ Fetched ${allData.length} ${key} for user ${userId}`);
  return allData;
};

/**
 * 更新每日推荐
 * @param refresh 是否强制刷新
 */
export const updateDailySongsData = async (refresh = false) => {
  try {
    const musicStore = useMusicStore();
    const dataStore = useDataStore();
    const startUserId = dataStore.userData.userId;
    if (!isLogin()) {
      musicStore.dailySongsData = { timestamp: null, list: [] };
      return;
    }
    const { timestamp, list } = musicStore.dailySongsData;
    // 是否需要刷新
    if (!refresh && list.length > 0 && timestamp && !isBeforeSixAM(timestamp)) return;
    // 获取每日推荐
    const result = await dailyRecommend("songs");
    const songsData = formatSongsList(result.data.dailySongs);
    // 写入前校验归属，避免旧账号的每日推荐覆盖新账号
    if (!isLogin() || dataStore.userData.userId !== startUserId) {
      console.warn("Skip stale daily songs write: account changed");
      return;
    }
    // 更新数据
    musicStore.dailySongsData = { timestamp: Date.now(), list: songsData };
    if (refresh) window.$message.success("每日推荐更新成功");
  } catch (error) {
    console.error("❌ Error updating daily songs data:", error);
    throw error;
  }
};

/**
 * 删除歌曲
 * @param pid 歌单id
 * @param ids 要删除的歌曲id
 */
export const deleteSongs = async (
  pid: number,
  ids: number[],
  options: { callback?: () => void; songName?: string } = {},
) => {
  const { callback, songName } = options;
  try {
    window.$dialog.warning({
      title: "删除歌曲",
      content:
        ids?.length > 1
          ? "确定删除这些选中的歌曲吗？"
          : songName
            ? `确定删除歌曲 ${songName} 吗？`
            : "确定删除这个歌曲吗？",
      positiveText: "删除",
      negativeText: "取消",
      onPositiveClick: async () => {
        // 本地歌单
        if (pid.toString().length === 16) {
          const localStore = useLocalStore();
          const success = await localStore.removeSongsFromLocalPlaylist(
            pid,
            ids.map((id) => id.toString()),
          );
          if (success) {
            if (isFunction(callback)) callback();
            window.$message.success("删除成功");
          } else {
            window.$message.error("删除失败");
          }
          return;
        }
        // 在线歌单
        const result = await playlistTracks(pid, ids, "del");
        if (result.status === 200) {
          if (result.body?.code !== 200) {
            window.$message.error(result.body?.message || "删除歌曲失败，请重试");
            return;
          }
          if (isFunction(callback)) callback();
          window.$message.success("删除成功");
        } else {
          window.$message.error(result?.message || "删除歌曲失败，请重试");
        }
      },
    });
  } catch (error) {
    console.error("❌ Error deleting songs:", error);
    throw error;
  }
};
