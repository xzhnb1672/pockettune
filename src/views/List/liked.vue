<!-- 我喜欢的音乐 -->
<template>
  <div class="liked-list">
    <QQEmpty v-if="!isLoggedIn" icon="Person" description="请先登录网易云账号后查看我喜欢的音乐">
      <n-button type="primary" @click="handleOpenLogin">点击登录网易云</n-button>
    </QQEmpty>
    <template v-else>
      <ListDetail
        :detail-data="detailData"
        :list-data="listData"
        :loading="showLoading"
        :list-scrolling="listScrolling"
        :search-value="searchValue"
        :config="listConfig"
        :play-button-text="playButtonText"
        :more-options="moreOptions"
        title-text="我喜欢的音乐"
        hide-comment-tab
        @update:search-value="handleSearchUpdate"
        @play-all="playAllSongs"
      />
      <Transition name="fade" mode="out-in">
        <QQEmpty
          v-if="loadError && !loading && listData.length === 0"
          icon="MusicList"
          description="获取我喜欢的音乐歌单失败，请检查网络或重试"
        >
          <n-button type="primary" @click="ensureAndLoadLikedPlaylist(true)">重新加载</n-button>
        </QQEmpty>
        <SongList
          v-else-if="!searchValue || searchData?.length"
          :data="displayData"
          :loading="loading"
          :height="songListHeight"
          :playListId="playlistId"
          :draggable="canDragSort"
          :doubleClickAction="searchData?.length ? 'add' : 'all'"
          @scroll="handleListScroll"
          @removeSong="removeSong"
          @reorder="handleReorder"
        />
        <QQEmpty v-else icon="SearchOff" :description="`搜不到关于 ${searchValue} 的任何歌曲呀`" />
      </Transition>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { DropdownOption } from "naive-ui";
import { SongType } from "@/types/main";
import { songDetail } from "@/api/song";
import { playlistDetail, playlistAllSongs, songOrderUpdate } from "@/api/playlist";
import { formatCoverList, formatSongsList } from "@/utils/format";
import { renderIcon, copyData, getShareUrl } from "@/utils/helper";
import { isObject } from "lodash-es";
import { useDataStore, useStatusStore } from "@/stores";
import { openBatchList, openUpdatePlaylist, openUserLogin } from "@/utils/modal";
import { isLogin, syncLoginStatus, updateUserLikePlaylist } from "@/utils/auth";
import { useListDetail } from "@/composables/List/useListDetail";
import { useListSearch } from "@/composables/List/useListSearch";
import { useListScroll } from "@/composables/List/useListScroll";
import { useListActions } from "@/composables/List/useListActions";
import QQEmpty from "@/components/Common/qq/QQEmpty.vue";

const dataStore = useDataStore();
const statusStore = useStatusStore();

// 是否激活
const isActivated = ref<boolean>(false);
// 加载失败状态（无缓存且请求异常时显示重试入口）
const loadError = ref<boolean>(false);
// 当前是否处于有效登录态
const isLoggedIn = computed<boolean>(() => isLogin() !== 0);

const {
  detailData,
  listData,
  loading,
  getSongListHeight,
  setDetailData,
  setListData,
  appendListData,
  setLoading,
} = useListDetail();
const { searchValue, searchData, displayData, clearSearch, performSearch } =
  useListSearch(listData);
const { listScrolling, handleListScroll, resetScroll } = useListScroll();
const { playAllSongs: playAllSongsAction } = useListActions();

// 获取归属当前账号的「我喜欢的音乐」歌单 ID，避免切号窗口误读上一账号歌单
const getOwnedLikedPlaylistId = (): number => {
  const currentUserId = dataStore.userData.userId;
  if (!currentUserId) return 0;
  const playlists = dataStore.userLikeData.playlists || [];
  const owned = playlists.find((pl) => Number(pl?.userId) === currentUserId);
  const candidate = owned ?? (playlists[0] && !playlists[0].userId ? playlists[0] : undefined);
  const id = Number(candidate?.id);
  return Number.isFinite(id) && id > 0 ? id : 0;
};

// 歌单 ID
const playlistId = computed<number>(() => getOwnedLikedPlaylistId());

// 本地「我喜欢的音乐」缓存是否归属当前登录用户
const isLikedCacheOwned = (): boolean => {
  const { userId } = dataStore.userData;
  return !!userId && dataStore.likeSongsList.userId === userId;
};

// 重置页面展示数据（未登录/切换账号时防止残留上一账号歌曲）
const resetViewState = () => {
  currentRequestId.value = 0;
  loadError.value = false;
  clearSearch();
  setDetailData(null);
  setListData([]);
  resetScroll();
};

// 打开登录弹窗（登录成功后自动触发加载）
const handleOpenLogin = () => {
  syncLoginStatus();
  openUserLogin(false, false, () => {
    void ensureAndLoadLikedPlaylist(true);
  });
};

// 是否可拖拽排序（默认排序 + 非搜索模式）
const canDragSort = computed(() => {
  return !searchValue.value && statusStore.listSortField === "default";
});

// 当前正在请求的歌单 ID，用于防止竞态条件
const currentRequestId = ref<number>(0);

// 列表高度
const songListHeight = computed(() => getSongListHeight(listScrolling.value));

// 列表配置
const listConfig = {
  titleType: "normal" as const,
  showCoverMask: true,
  showPlayCount: true,
  showArtist: false,
  showCreator: true,
  showCount: false,
  searchAlign: "center" as const,
};

// 是否显示加载状态
const showLoading = computed(() => listData.value.length === 0 && loading.value);

// 播放按钮文本
const playButtonText = computed(() => {
  if (showLoading.value) {
    const loaded =
      listData.value.length === (detailData.value?.count || 0) ? 0 : listData.value.length;
    return `正在更新... (${loaded}/${detailData.value?.count || 0})`;
  }
  return "播放";
});

// 更多操作
const moreOptions = computed<DropdownOption[]>(() => [
  {
    label: "刷新缓存",
    key: "refresh",
    props: {
      onClick: () => ensureAndLoadLikedPlaylist(true),
    },
    icon: renderIcon("Refresh"),
  },
  {
    label: "编辑歌单",
    key: "edit",
    props: {
      onClick: () => {
        if (!detailData.value || !playlistId.value) return;
        openUpdatePlaylist(playlistId.value, detailData.value, () =>
          loadPlaylistData(playlistId.value, false),
        );
      },
    },
    icon: renderIcon("EditNote"),
  },
  {
    label: "批量操作",
    key: "batch",
    props: {
      onClick: () => openBatchList(displayData.value, false, playlistId.value),
    },
    icon: renderIcon("Batch"),
  },
  {
    label: "复制分享链接",
    key: "copy",
    props: {
      onClick: () => copyData(getShareUrl("playlist", playlistId.value), "已复制分享链接到剪贴板"),
    },
    icon: renderIcon("Share"),
  },
  {
    label: "打开源页面",
    key: "open",
    props: {
      onClick: () => {
        window.open(`https://music.163.com/#/playlist?id=${playlistId.value}`);
      },
    },
    icon: renderIcon("Link"),
  },
]);

/**
 * 加载歌单数据
 * @param id 歌单 ID
 * @param forceRefresh 是否强制刷新（忽略缓存）
 */
const loadPlaylistData = async (id: number, forceRefresh: boolean = false) => {
  if (!isLogin() || !Number.isFinite(id) || id <= 0) return;
  // 记录发起请求时的用户，切号后丢弃旧请求的写入
  const requestUserId = dataStore.userData.userId;
  // 设置当前请求 ID，防止竞态条件
  currentRequestId.value = id;
  loadError.value = false;
  setLoading(true);
  clearSearch();
  if (!forceRefresh && isLikedCacheOwned()) {
    loadLikedCache();
  } else {
    setDetailData(null);
    setListData([]);
    resetScroll();
  }
  try {
    const detail = await playlistDetail(id, false);
    if (currentRequestId.value !== id || dataStore.userData.userId !== requestUserId) return;
    if (!detail || !detail.playlist) {
      console.error("[liked] Invalid playlist detail response:", detail);
      if (listData.value.length === 0) {
        loadError.value = true;
      }
      return;
    }
    // 更新歌单详情
    setDetailData(formatCoverList(detail.playlist)[0]);

    const play = detail.playlist ?? {};
    // detail 已返回最多 1000 首完整 Song 对象，直接用它们渲染首屏
    const tracks: any[] = Array.isArray(play.tracks) ? play.tracks : [];
    // 全量顺序优先用 trackIds（完整），为空再回退 privileges
    const trackIds: number[] = (play.trackIds ?? [])
      .map((t: any) => Number(t?.id))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    const privilegeIds: number[] = (detail.privileges ?? [])
      .map((p: any) => Number(p.id))
      .filter((n: number) => Number.isFinite(n) && n > 0);
    const trackCount = Number(play.trackCount) || trackIds.length || privilegeIds.length;
    console.log("[liked] playlist detail", {
      id,
      trackCount,
      tracksCount: tracks.length,
      trackIdsCount: trackIds.length,
      privilegesCount: privilegeIds.length,
      cachedCount: listData.value.length,
    });

    if (tracks.length || trackIds.length) {
      // 推荐路径：tracks + trackIds 渐进渲染，缺失部分再补 songDetail
      await loadFromTracksAndIds(id, tracks, trackIds.length ? trackIds : privilegeIds);
    } else if (privilegeIds.length) {
      // 兜底：tracks 和 trackIds 都为空时才走原逻辑
      if (privilegeIds.length < trackCount && trackCount > 0) {
        console.log(
          `🔄 Liked songs incomplete (${privilegeIds.length}/${trackCount}), fetching all...`,
        );
        await fetchAllSongs(id, trackCount);
      } else {
        await syncSongList(privilegeIds, id);
      }
    } else {
      setLoading(false);
      return;
    }

    // 更新缓存（仅在请求所属用户仍是当前用户时写入）
    if (
      currentRequestId.value === id &&
      detailData.value &&
      dataStore.userData.userId === requestUserId
    ) {
      dataStore.setLikeSongsList(detailData.value, listData.value);
    }
  } catch (error) {
    console.error("Failed to load playlist data:", error);
    if (currentRequestId.value === id && listData.value.length === 0) {
      loadError.value = true;
    }
  } finally {
    if (currentRequestId.value === id) {
      setLoading(false);
    }
  }
};

/**
 * 按 trackIds 顺序重建列表，缺失的歌曲会被过滤掉
 */
const buildOrderedList = (orderIds: number[], songMap: Map<number, SongType>): SongType[] => {
  return orderIds.map((id) => songMap.get(id)).filter((s): s is SongType => !!s);
};

/**
 * 用 playlist/detail 已返回的 tracks + trackIds 渐进渲染
 * tracks 是 trackIds 的前缀（上限 1000），缺失部分按块补 songDetail，每完成一块就刷新列表
 */
const loadFromTracksAndIds = async (id: number, tracks: any[], orderIds: number[]) => {
  // 缓存中已有的歌曲（仅当前账号缓存才会被 loadLikedCache 载入）可作为缺失歌曲的补充
  const songMap = new Map<number, SongType>();
  for (const song of listData.value) songMap.set(song.id, song);

  const formattedTracks = formatSongsList(tracks);
  for (const song of formattedTracks) songMap.set(song.id, song);
  // trackIds 和 privileges 都为空时，只能以已经拿到的 tracks 顺序为准
  const ids = orderIds.length ? orderIds : formattedTracks.map((s) => s.id);

  // 首屏：detail 返回后立即渲染已经带完整 Song 对象的前 N 首，不等 songDetail
  if (formattedTracks.length) {
    setListData(buildOrderedList(ids, songMap));
  }

  // 按 trackIds 顺序找出还没有详情的歌曲（O(n)，不 cloneDeep 大数组）
  const missingIds = ids.filter((tid) => !songMap.has(tid));
  if (missingIds.length > 0) {
    console.log(`🔄 Liked songs: ${ids.length} total, ${missingIds.length} missing details`);
    // vendor 的 songDetail 单次上限较大，按 1000 分块减少请求次数
    const limit = 1000;
    for (let offset = 0; offset < missingIds.length; offset += limit) {
      if (currentRequestId.value !== id) return;
      const chunk = missingIds.slice(offset, offset + limit);
      try {
        const result = await songDetail(chunk);
        if (currentRequestId.value !== id) return;
        for (const song of formatSongsList(result.songs)) songMap.set(song.id, song);
        // 每完成一块立即按 trackIds 顺序重建并刷新列表
        setListData(buildOrderedList(ids, songMap));
      } catch (error) {
        console.error("Failed to fetch song details:", error);
      }
    }
  }

  if (currentRequestId.value !== id) return;
  const finalList = buildOrderedList(ids, songMap);
  setListData(finalList);
  console.log(`✅ Liked songs ready: ${finalList.length}/${ids.length}`);
};

/**
 * 全量获取歌曲列表
 * 当 privileges 数据不完整时调用
 */
const fetchAllSongs = async (id: number, total: number) => {
  // vendor playlist_track_all 的默认上限是 1000，用满以减少分页次数
  const limit = 1000;
  let offset = 0;
  const allSongs: SongType[] = [];

  while (offset < total) {
    if (currentRequestId.value !== id) return;
    try {
      const result = await playlistAllSongs(id, limit, offset);
      if (currentRequestId.value !== id) return;
      const songs = formatSongsList(result.songs);
      allSongs.push(...songs);
      // 实时更新列表展示
      if (offset === 0) {
        setListData(songs);
      } else {
        appendListData(songs);
      }
      offset += limit;
    } catch (error) {
      console.error("Failed to fetch all songs:", error);
      break;
    }
  }

  if (currentRequestId.value !== id) return;
  // 确保最终列表完整性
  setListData(allSongs);
  console.log(`✅ Fetched all ${allSongs.length} liked songs`);
};

/**
 * 加载缓存
 */
const loadLikedCache = () => {
  // 仅使用归属当前用户的缓存，避免切号后秒开上一账号的歌曲
  if (!isLikedCacheOwned()) return;
  if (isObject(dataStore.likeSongsList.detail)) {
    setDetailData(dataStore.likeSongsList.detail);
  }
  if (dataStore.likeSongsList.data.length) {
    setListData(dataStore.likeSongsList.data);
  }
};

/**
 * 确定当前账号的「我喜欢的音乐」歌单 ID 并加载
 * 自动等待登录后的账号/歌单同步完成，避免登录后立刻进入时因 userId=0 误报失败
 * @param forceRefresh 是否强制忽略缓存
 */
const ensureAndLoadLikedPlaylist = async (forceRefresh = false) => {
  if (!syncLoginStatus()) {
    resetViewState();
    setLoading(false);
    return;
  }

  loadError.value = false;

  // 若当前视图/缓存不归属当前账号，立即清空避免闪现上一账号歌曲
  if (!isLikedCacheOwned()) {
    setDetailData(null);
    setListData([]);
  } else if (!forceRefresh) {
    loadLikedCache();
  }

  setLoading(true);

  // 若当前账号的歌单列表尚未就绪（包括刚登录 userId 仍在同步中的窗口），等待/触发同步
  if (!playlistId.value) {
    try {
      await updateUserLikePlaylist();
    } catch (error) {
      console.error("Failed to update user playlist data:", error);
    }
  }

  // 等待期间若已登出，直接停止
  if (!syncLoginStatus()) {
    resetViewState();
    setLoading(false);
    return;
  }

  const cacheOwned = isLikedCacheOwned();
  const cachedId = cacheOwned ? detailData.value?.id : undefined;
  const rawId = playlistId.value || cachedId;
  const targetId = Number(rawId);
  if (Number.isFinite(targetId) && targetId > 0) {
    await loadPlaylistData(targetId, forceRefresh);
    return;
  }

  // 歌单列表为空时再查一次持久化缓存（getUserLikePlaylist 内部会校验归属）
  const data: any = await dataStore.getUserLikePlaylist();
  const fallbackId = Number(data?.detail?.id);
  if (Number.isFinite(fallbackId) && fallbackId > 0) {
    await loadPlaylistData(fallbackId, forceRefresh);
    return;
  }

  setLoading(false);
  if (listData.value.length === 0) {
    loadError.value = true;
    window.$message.warning("暂未获取到我喜欢的音乐歌单，请稍后重试");
  }
};

/**
 * 同步歌曲列表
 * 根据服务器返回的 ID 顺序，增量获取缺失的歌曲详情
 * @param serverIds 服务器返回的 ID 列表（官方顺序）
 * @param requestId 当前请求 ID
 */
const syncSongList = async (serverIds: number[], requestId: number) => {
  // 当前缓存的歌曲 Map
  const cachedMap = new Map(listData.value.map((s) => [s.id, s]));
  // 找出缺失的 ID
  const missingIds = serverIds.filter((id) => !cachedMap.has(id));
  // 获取缺失的歌曲详情
  if (missingIds.length > 0) {
    console.log(`🔄 Syncing liked songs: found ${missingIds.length} missing songs`);
    const limit = 500;
    let offset = 0;
    while (offset < missingIds.length) {
      if (currentRequestId.value !== requestId) return;
      const chunk = missingIds.slice(offset, offset + limit);
      try {
        const result = await songDetail(chunk);
        const songs = formatSongsList(result.songs);
        songs.forEach((song) => cachedMap.set(song.id, song));
      } catch (error) {
        console.error("Failed to fetch song details:", error);
      }
      offset += limit;
    }
  }
  // 重建列表
  const newList = serverIds.map((id) => cachedMap.get(id)).filter((s): s is SongType => !!s);
  if (currentRequestId.value !== requestId) return;
  setListData(newList);
  console.log("✅ 我喜欢的音乐已同步到服务器顺序");
};

/**
 * 检查缓存是否需要更新
 * 通过比较 userLikeData.songs 的数量与缓存数量来判断
 */
const checkNeedsUpdate = (): boolean => {
  // 缓存归属不一致（切换过账号）时必须刷新
  if (!isLikedCacheOwned()) {
    console.log("🔄 我喜欢的音乐缓存归属不一致，需要强制刷新");
    return true;
  }
  const likedCount = dataStore.userLikeData.songs.length;
  const cachedCount = dataStore.likeSongsList.data.length;
  if (likedCount !== cachedCount) {
    console.log(`🔄 我喜欢的音乐缓存需要更新: count changed (${cachedCount} -> ${likedCount})`);
    return true;
  }
  console.log("✅ 我喜欢的音乐缓存已更新");
  return false;
};

// 处理搜索更新
const handleSearchUpdate = (val: string) => {
  searchValue.value = val;
  performSearch(val);
};

// 播放全部歌曲
const playAllSongs = useDebounceFn(() => {
  if (!detailData.value || !displayData.value?.length) return;
  playAllSongsAction(displayData.value, playlistId.value);
}, 300);

// 删除指定索引歌曲
const removeSong = (ids: number[]) => {
  if (!listData.value) return;
  setListData(listData.value.filter((song) => !ids.includes(song.id)));
};

// 拖拽重排序
const handleReorder = async (fromIndex: number, toIndex: number) => {
  if (fromIndex === toIndex || !playlistId.value) return;

  // 乐观更新视图
  const newList = [...listData.value];
  const [moved] = newList.splice(fromIndex, 1);
  newList.splice(toIndex, 0, moved);
  setListData(newList);

  // 持久化到服务端
  try {
    const ids = newList.map((s) => s.id);
    const result = await songOrderUpdate(playlistId.value, ids);
    if (result.code !== 200) {
      window.$message.error("保存排序失败");
      loadPlaylistData(playlistId.value, true);
    } else {
      // 更新缓存
      if (detailData.value) {
        dataStore.setLikeSongsList(detailData.value, newList);
      }
    }
  } catch (error) {
    console.error("Failed to update song order:", error);
    window.$message.error("保存排序失败，请重试");
    loadPlaylistData(playlistId.value, true);
  }
};

// 监听登录态退出：KeepAlive 期间登出时立即清空页面数据
watch(isLoggedIn, (loggedIn) => {
  if (!loggedIn) {
    resetViewState();
    setLoading(false);
  }
});

// 监听账号切换或歌单 ID 异步就绪（如登录弹窗关闭后 updateUserData 稍后写回）
watch(
  [() => dataStore.userData.userId, playlistId],
  ([newUserId, newPlaylistId], [oldUserId, oldPlaylistId]) => {
    if (!isLoggedIn.value) return;
    if (newUserId && newUserId !== oldUserId) {
      void ensureAndLoadLikedPlaylist(true);
      return;
    }
    if (
      newPlaylistId > 0 &&
      newPlaylistId !== oldPlaylistId &&
      currentRequestId.value !== newPlaylistId &&
      listData.value.length === 0
    ) {
      void loadPlaylistData(newPlaylistId, false);
    }
  },
);

onActivated(async () => {
  if (!isActivated.value) {
    isActivated.value = true;
    return;
  }
  // 未登录/假登录时不再请求歌单，清空残留状态
  if (!syncLoginStatus()) {
    resetViewState();
    setLoading(false);
    return;
  }
  // 缓存归属不一致（切换了账号）或尚无歌单 ID 时强制刷新
  if (!isLikedCacheOwned() || !playlistId.value) {
    await ensureAndLoadLikedPlaylist(true);
    return;
  }
  // 检查是否需要更新缓存
  if (checkNeedsUpdate()) {
    await ensureAndLoadLikedPlaylist(false);
  }
});

onMounted(async () => {
  // 未登录（含 Cookie 失效的假登录状态）时只提示登录，不请求歌单数据
  if (!syncLoginStatus()) {
    resetViewState();
    setLoading(false);
    window.$message.warning("请先登录网易云账号");
    return;
  }
  await ensureAndLoadLikedPlaylist(false);
});
</script>
