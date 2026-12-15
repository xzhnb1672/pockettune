import { heartRateList } from "@/api/playlist";
import { useDataStore, useMusicStore, useStatusStore } from "@/stores";
import type { SongType } from "@/types/main";
import type { RepeatModeType, ShuffleModeType } from "@/types/shared/play-mode";
import { isLogin } from "@/utils/auth";
import { isElectron } from "@/utils/env";
import { formatSongsList } from "@/utils/format";
import { shuffleArray } from "@/utils/helper";
import { openUserLogin } from "@/utils/modal";
import axios from "axios";
import type { MessageReactive } from "naive-ui";
import * as playerIpc from "./PlayerIpc";

/**
 * 播放模式管理器
 * 负责循环模式、随机模式的切换逻辑及状态同步
 */
/** 一次随机模式切换的最终结果 */
export interface ShuffleApplyResult {
  /** applied=已生效；aborted=被更新的操作取消；rolledback=出错并已回滚 */
  status: "applied" | "aborted" | "rolledback";
}

export class PlayModeManager {
  /**
   * 用来管理 AbortController 实例
   */
  private currentAbortController: AbortController | null = null;

  /**
   * 每次发起切换操作自增的序号。
   * 仅当操作发起时的序号仍是当前序号（且 signal 未被 abort）才允许写状态，
   * 避免被新点击取消的旧任务在 await 之后回写 playList / playIndex。
   */
  private taskGeneration = 0;

  /**
   * 存储当前加载消息的实例
   */
  private loadingMessage: MessageReactive | null = null;

  /**
   * 清除当前的加载消息
   */
  private clearLoadingMessage() {
    if (this.loadingMessage) {
      this.loadingMessage.destroy();
      this.loadingMessage = null;
    }
  }

  /**
   * 切换循环模式
   * @param mode 可选，直接设置目标模式。如果不传，则按 List -> One -> Off 顺序轮转
   */
  public toggleRepeat(mode?: RepeatModeType) {
    const statusStore = useStatusStore();

    if (mode) {
      if (statusStore.repeatMode === mode) return;
      statusStore.repeatMode = mode;
    } else {
      statusStore.toggleRepeat();
    }

    this.syncMediaPlayMode();

    const modeText: Record<RepeatModeType, string> = {
      list: "列表循环",
      one: "单曲循环",
      off: "顺序播放",
    };
    window.$message.success(modeText[statusStore.repeatMode], { showIcon: false });
  }

  /**
   * 中止之前的请求并清除 Loading 消息
   * @returns 新的 AbortSignal 与本次操作序号
   */
  private resetCurrentTask(): { signal: AbortSignal; generation: number } {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
    }
    this.clearLoadingMessage();
    this.currentAbortController = new AbortController();
    this.taskGeneration += 1;
    return { signal: this.currentAbortController.signal, generation: this.taskGeneration };
  }

  /**
   * 本次操作是否已被更新的操作取消（signal 被 abort 或序号已过期）。
   * 所有 await 之后都应先判断，取消后不得再写任何播放列表 / 索引状态。
   */
  private isStale(signal: AbortSignal, generation: number): boolean {
    return signal.aborted || generation !== this.taskGeneration;
  }

  /**
   * 计算下一个随机模式
   * 注意：心跳模式只能通过菜单开启，不能通过点击随机按钮进入
   */
  public calculateNextShuffleMode(currentMode: ShuffleModeType): ShuffleModeType {
    if (currentMode === "off") return "on";
    if (currentMode === "on") return "off";
    // 如果是心跳模式，点击随机按钮时退出心跳模式
    if (currentMode === "heartbeat") return "off";
    return "off";
  }

  /**
   * 执行开启随机模式的操作
   */
  private async applyShuffleOn(signal: AbortSignal, generation: number) {
    const dataStore = useDataStore();
    const statusStore = useStatusStore();
    const musicStore = useMusicStore();

    const currentList = [...dataStore.playList];
    // 备份原始列表
    await dataStore.setOriginalPlayList(currentList);

    if (this.isStale(signal, generation)) return;

    // 打乱列表
    const shuffled = shuffleArray(currentList);
    await dataStore.setPlayList(shuffled);

    if (this.isStale(signal, generation)) return;

    // 修正当前播放索引
    const idx = shuffled.findIndex((s) => s.id === musicStore.playSong?.id);
    if (idx !== -1) statusStore.playIndex = idx;

    window.$message.success("随机播放已开启", { showIcon: false });
  }

  /**
   * 执行开启心动模式的操作
   */
  private async applyHeartbeatMode(
    signal: AbortSignal,
    generation: number,
    previousMode: ShuffleModeType,
  ) {
    const statusStore = useStatusStore();
    const musicStore = useMusicStore();
    const dataStore = useDataStore();

    // 检查登录状态
    if (isLogin() !== 1) {
      statusStore.shuffleMode = previousMode;
      if (isLogin() === 0) {
        openUserLogin(true);
      } else {
        window.$message.warning("该登录模式暂不支持该操作");
      }
      return;
    }

    // 检查是否有播放歌曲
    if (!musicStore.playSong) {
      statusStore.shuffleMode = previousMode;
      window.$message.warning("请先播放一首歌曲后再开启心动模式");
      return;
    }

    this.loadingMessage = window.$message.loading("心动模式开启中...", {
      duration: 0,
    });

    try {
      let pid = Number(musicStore.playPlaylistId);
      if (!pid) {
        const likedPlaylist = await dataStore.getUserLikePlaylist();
        if (this.isStale(signal, generation)) return;
        pid = likedPlaylist?.detail?.id ? Number(likedPlaylist.detail.id) : 0;
      }
      // 获取当前歌曲ID，强制转换为数字
      let currentSongId: number;
      const rawId = musicStore.playSong.id;
      // 字符串ID，尝试解析为数字
      if (typeof rawId === "string") {
        const parsed = parseInt(rawId, 10);
        if (Number.isNaN(parsed) || parsed <= 0) {
          // 无法解析为有效数字ID，使用喜欢列表中的随机歌曲ID
          const likePlaylist = await dataStore.getUserLikePlaylist();
          if (this.isStale(signal, generation)) return;
          if (likePlaylist?.data && likePlaylist.data.length > 0) {
            const randomIndex = Math.floor(Math.random() * likePlaylist.data.length);
            currentSongId = likePlaylist.data[randomIndex].id as number;
          } else {
            throw new Error("无法获取有效的歌曲ID，请确保喜欢列表中有歌曲");
          }
        } else {
          currentSongId = parsed;
        }
      } else if (typeof rawId === "number" && Number.isInteger(rawId) && rawId > 0) {
        currentSongId = rawId;
      } else {
        // 无效ID，使用喜欢列表中的随机歌曲ID
        const likePlaylist = await dataStore.getUserLikePlaylist();
        if (this.isStale(signal, generation)) return;
        if (likePlaylist?.data && likePlaylist.data.length > 0) {
          const randomIndex = Math.floor(Math.random() * likePlaylist.data.length);
          currentSongId = likePlaylist.data[randomIndex].id as number;
        } else {
          throw new Error("无法获取有效的歌曲ID，请确保喜欢列表中有歌曲");
        }
      }
      if (this.isStale(signal, generation)) return;
      const res = await heartRateList(currentSongId, pid, undefined, signal);
      if (this.isStale(signal, generation)) return;
      if (res.code !== 200) throw new Error("获取心动模式推荐失败，请稍后重试");
      const recList = formatSongsList(res.data);
      if (!recList || recList.length === 0) {
        throw new Error("心动模式推荐列表为空");
      }
      // 备份当前播放列表
      const currentList = [...dataStore.playList];
      await dataStore.setOriginalPlayList(currentList);
      if (this.isStale(signal, generation)) return;
      // 构建新的心动播放列表
      const currentSong = musicStore.playSong;
      // 过滤掉推荐列表中可能重复的当前歌曲
      const filteredRec = recList.filter((s) => s.id !== currentSong.id);
      const finalList = [{ ...currentSong }, ...filteredRec.map((s) => ({ ...s }))];
      // 直接替换播放列表
      await dataStore.setPlayList(finalList);
      if (this.isStale(signal, generation)) return;
      // 设置播放索引为第一首
      statusStore.playIndex = 0;
      window.$message.success("心动模式已开启");
    } catch (e) {
      statusStore.shuffleMode = previousMode;
      throw e;
    } finally {
      this.clearLoadingMessage();
    }
  }

  /**
   * 执行关闭随机模式的操作
   *
   * 会恢复原始列表 和/或 清理推荐歌曲
   */
  private async applyShuffleOff(signal: AbortSignal, generation: number) {
    const dataStore = useDataStore();
    const statusStore = useStatusStore();
    const musicStore = useMusicStore();

    // 恢复原始列表
    const original = await dataStore.getOriginalPlayList();

    if (this.isStale(signal, generation)) return;

    if (original && original.length > 0) {
      await dataStore.setPlayList(original);
      if (this.isStale(signal, generation)) return;
      const idx = original.findIndex((s) => s.id === musicStore.playSong?.id);
      statusStore.playIndex = idx !== -1 ? idx : 0;
      await dataStore.clearOriginalPlayList();
      if (this.isStale(signal, generation)) return;
    } else {
      await dataStore.setPlayList(dataStore.playList);
      if (this.isStale(signal, generation)) return;
    }

    window.$message.success("随机播放已关闭", { showIcon: false });
  }

  /**
   * 切换随机模式
   * @param mode 要切换到的随机模式
   * @returns 重排列表 / 恢复列表等耗时操作全部完成（或失败回滚）后 resolve，
   *          供上层（如 Android 原生队列）在最终状态就绪后再同步。
   *          返回值区分 applied（已生效）/ aborted（被更新操作取消）/ rolledback（出错已回滚）。
   */
  public toggleShuffle(mode: ShuffleModeType): Promise<ShuffleApplyResult> {
    const statusStore = useStatusStore();
    const dataStore = useDataStore();

    const nextMode = mode;
    const currentMode = statusStore.shuffleMode;

    // 先判断同模式：此时不能 resetCurrentTask，否则会把仍在进行的同模式任务 abort 掉，
    // 导致列表重排半途而废且没有任何新任务接手。
    if (nextMode === currentMode) return Promise.resolve({ status: "applied" });

    const { signal, generation } = this.resetCurrentTask();

    const previousMode = statusStore.shuffleMode;
    // 操作前快照：异常时连同列表 / 索引 / originalPlayList 一起完整回滚
    const snapshot = {
      playList: [...dataStore.playList],
      playIndex: statusStore.playIndex,
      originalPlayList: [...dataStore.originalPlayList],
    };
    statusStore.shuffleMode = nextMode;
    this.syncMediaPlayMode();

    // 将耗时的数据处理扔到 UI 图标更新后再进行，避免打乱庞大列表导致点击延迟
    return new Promise<ShuffleApplyResult>((resolve) => {
      setTimeout(async () => {
        if (this.isStale(signal, generation)) {
          resolve({ status: "aborted" });
          return;
        }

        try {
          switch (nextMode) {
            case "on":
              await this.applyShuffleOn(signal, generation);
              break;
            case "heartbeat":
              await this.applyHeartbeatMode(signal, generation, previousMode);
              break;
            default:
              await this.applyShuffleOff(signal, generation);
              break;
          }
          // 全部耗时操作完成后再次确认：若期间被新点击取消，则本次不得上报成功
          if (this.isStale(signal, generation)) {
            resolve({ status: "aborted" });
            return;
          }
          resolve({ status: "applied" });
        } catch (e) {
          if (this.isStale(signal, generation) || axios.isCancel(e)) {
            resolve({ status: "aborted" });
            return;
          }

          this.clearLoadingMessage();

          console.error("切换模式时发生错误:", e);

          // 失败回滚：模式、列表、索引、原始列表全部复位
          statusStore.shuffleMode = previousMode;
          try {
            await dataStore.setPlayList(snapshot.playList);
            await dataStore.setOriginalPlayList(snapshot.originalPlayList);
            statusStore.playIndex = snapshot.playIndex;
          } catch (rollbackError) {
            console.error("切换模式回滚失败:", rollbackError);
          }
          this.syncMediaPlayMode();

          const errorMsg = (e as Error).message || "模式切换出错";
          window.$message.error(errorMsg);
          resolve({ status: "rolledback" });
        }
      }, 10);
    });
  }

  /**
   * 同步当前的播放模式到媒体控件
   */
  public syncMediaPlayMode() {
    const statusStore = useStatusStore();

    if (isElectron) {
      const shuffle = statusStore.shuffleMode !== "off";
      const repeat =
        statusStore.repeatMode === "list"
          ? "List"
          : statusStore.repeatMode === "one"
            ? "Track"
            : "None";

      playerIpc.sendMediaPlayMode(shuffle, repeat);
    }
  }

  /**
   * 同步播放模式给托盘
   */
  public playModeSyncIpc() {
    const statusStore = useStatusStore();
    if (isElectron) {
      playerIpc.sendPlayMode(statusStore.repeatMode, statusStore.shuffleMode);
    }
  }
}

/**
 * 混合列表算法 (用于心动模式)
 *
 * 保持 sourceList 顺序不变，每隔 interval 首插入一个 recommendation
 * @param sourceList 原始用户列表
 * @param recommendationList 推荐歌曲列表
 * @param interval 插入间隔 (例如 2 表示：用户, 用户, 推荐, 用户, 用户, 推荐...)
 */
export const interleaveLists = (
  sourceList: SongType[],
  recommendationList: SongType[],
  interval: number = 2,
): SongType[] => {
  const result: SongType[] = [];
  let recIndex = 0;

  // 标记推荐歌曲
  const taggedRecs = recommendationList.map((song) => ({
    ...song,
  }));

  sourceList.forEach((song, index) => {
    result.push(song);
    // 每隔 interval 首，且还有推荐歌时，插入一首
    if ((index + 1) % interval === 0 && recIndex < taggedRecs.length) {
      result.push(taggedRecs[recIndex]);
      recIndex++;
    }
  });

  return result;
};
