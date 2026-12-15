<template>
  <div class="home-online">
    <template v-if="!isPhone">
      <div v-if="anyLoggedIn" class="main-rec">
        <div class="main-rec-grid">
          <n-flex :size="20" class="rec-list" justify="space-between" vertical>
            <SongListCard
              :data="dailyList"
              :title="dailySongsTitle"
              :height="90"
              description="根据你的音乐口味 · 每日更新"
              size="small"
              :hiddenCover="settingStore.hiddenCovers.home"
              @click="router.push({ name: 'daily-songs' })"
            />
            <SongListCard
              v-if="isLogin()"
              :data="likeSongsCache"
              :height="90"
              title="我喜欢的音乐"
              description="发现你独特的音乐品味"
              size="small"
              :hiddenCover="settingStore.hiddenCovers.home"
              @click="router.push({ name: 'like-songs' })"
            />
          </n-flex>
          <PersonalFM v-if="isLogin()" />
        </div>
      </div>

      <div v-for="(item, index) in sortedRecData" :key="index" class="rec-public">
        <n-flex
          class="title"
          align="center"
          justify="space-between"
          @click="router.push({ path: item.path ?? undefined })"
        >
          <n-h3 prefix="bar">
            <n-text>{{ item.name }}</n-text>
            <SvgIcon v-if="item.path" :size="26" name="Right" />
          </n-h3>
        </n-flex>

        <ArtistList
          v-if="item.type === 'artist'"
          :data="item.list"
          :loading="true"
          :hiddenCover="settingStore.hiddenCovers.home"
        />
        <CoverList
          v-else
          :data="item.list"
          :type="item.type"
          :loading="true"
          :hiddenCover="settingStore.hiddenCovers.home"
        />
      </div>
    </template>

    <!-- 手机版：QQ 音乐风格首页 -->
    <div v-else class="qq-home">
      <!-- 顶部大标题 -->
      <header class="qq-home__head">
        <div class="qq-home__heading">
          <h1>推荐</h1>
          <p>好音乐，正在发生</p>
        </div>
        <span class="qq-home__head-mark"><SvgIcon name="Music" :size="16" /></span>
      </header>

      <!-- Banner 轮播 -->
      <div
        v-if="bannerSlides.length"
        ref="bannerRef"
        class="qq-banner"
        :class="{ 'is-dragging': isDragging }"
        @click="openBanner"
        @pointerdown="onBannerPointerDown"
        @pointermove="onBannerPointerMove"
        @pointerup="onBannerPointerUp"
        @pointercancel="onBannerPointerCancel"
      >
        <div class="qq-banner__track" :style="bannerTrackStyle">
          <div v-for="item in bannerSlides" :key="item.id" class="qq-banner__slide">
            <s-image :src="item.cover" cache-type="list-covers" class="qq-banner__img" />
            <div class="qq-banner__mask" />
            <div class="qq-banner__title text-hidden">{{ item.name }}</div>
          </div>
        </div>
        <div class="qq-banner__dots" @pointerdown.stop @click.stop>
          <i
            v-for="(item, index) in bannerSlides"
            :key="item.id"
            :class="{ active: index === bannerIndex }"
            @click.stop="goToBanner(index)"
          />
        </div>
      </div>

      <!-- 快捷入口 -->
      <div class="qq-quick">
        <div
          v-for="entry in quickEntries"
          :key="entry.key"
          class="qq-quick__item"
          @click="onQuickEntryClick(entry)"
        >
          <div class="qq-quick__icon" :class="entry.tone">
            <SvgIcon v-if="entry.icon" :name="entry.icon" :size="24" />
            <span v-else class="qq-quick__date">{{ new Date().getDate() }}</span>
          </div>
          <span class="qq-quick__label">{{ entry.label }}</span>
        </div>
      </div>

      <!-- 推荐 Rail -->
      <section v-for="rail in qqRails" :key="rail.key" class="qq-section">
        <header class="qq-section__header">
          <h3 class="qq-section__title">{{ rail.title }}</h3>
          <span class="qq-section__more" @click="router.push({ path: rail.path })">
            更多 <SvgIcon name="Right" :size="14" />
          </span>
        </header>
        <div class="qq-rail">
          <div
            v-for="item in rail.list"
            :key="item.id"
            class="qq-rail__card"
            @click="router.push({ path: `/${rail.type}`, query: { id: item.id } })"
          >
            <div class="qq-rail__cover">
              <s-image :src="item.cover" cache-type="list-covers" class="qq-rail__img" />
            </div>
            <div class="qq-rail__name">{{ item.name }}</div>
            <div class="qq-rail__sub text-hidden">{{ item.subtitle }}</div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { ArtistType, CoverType } from "@/types/main";
import { NText } from "naive-ui";
import {
  useDataStore,
  useMusicStore,
  useSettingStore,
  useQQMusicStore,
  useKugouStore,
} from "@/stores";
import { useDevice } from "@/composables/useDevice";
import { newAlbumsAll, personalized, radarPlaylist, topArtists } from "@/api/rec";
import { allMv } from "@/api/video";
import { radioRecommend } from "@/api/radio";
import { getCacheData } from "@/utils/cache";
import { formatArtistsList, formatCoverList } from "@/utils/format";
import { sleep } from "@/utils/helper";
import { openAutoClose, openSongRecognition } from "@/utils/modal";
import { isLogin } from "@/utils/auth";
import SvgIcon from "@/components/Global/SvgIcon.vue";

interface RecItemTypeBase {
  name: string;
  path?: string;
}

interface RecItemArtist extends RecItemTypeBase {
  type: "artist";
  list: ArtistType[];
}

interface RecItemCover extends RecItemTypeBase {
  type: "playlist" | "video" | "radio" | "album";
  list: CoverType[];
}

interface RecDataType {
  playlist: RecItemCover;
  radar: RecItemCover;
  artist: RecItemArtist;
  video: RecItemCover;
  radio: RecItemCover;
  album: RecItemCover;
}

const router = useRouter();
const dataStore = useDataStore();
const musicStore = useMusicStore();
const settingStore = useSettingStore();
const qqStore = useQQMusicStore();
const kugouStore = useKugouStore();
const { isPhone } = useDevice();

// 任一平台登录即可展示顶部推荐区（网易云 > QQ > 酷狗）
const anyLoggedIn = computed(
  () => isLogin() > 0 || qqStore.loggedIn || kugouStore.loggedIn,
);
const dailyPlatform = computed<"netease" | "qq" | "kugou" | null>(() => {
  if (isLogin() > 0) return "netease";
  if (qqStore.loggedIn) return "qq";
  if (kugouStore.loggedIn) return "kugou";
  return null;
});
// 与 DailySongs 相同的日推取数口径
const dailyList = computed(() => {
  switch (dailyPlatform.value) {
    case "netease":
      return musicStore.dailySongsData.list;
    case "qq":
      return qqStore.dailySongs;
    case "kugou":
      return kugouStore.dailySongs;
    default:
      return [];
  }
});

// 首页「我喜欢的音乐」卡片：仅展示归属当前用户的缓存，避免切号后串号
const likeSongsCache = computed(() => {
  const { userId } = dataStore.userData;
  return userId && dataStore.likeSongsList.userId === userId ? dataStore.likeSongsList.data : [];
});

const dailySongsTitle = computed(() => {
  if (settingStore.hiddenCovers.home) return "每日推荐";
  const day = new Date().getDate();
  return h("div", { class: "date" }, [
    h("div", { class: "date-icon" }, [
      h(SvgIcon, { name: "Calendar-Empty", size: 30, depth: 2 }),
      h(NText, null, () => day),
    ]),
    h(NText, { class: "name text-hidden" }, () => ["每日推荐"]),
  ]);
});

const recData = ref<RecDataType>({
  playlist: {
    name: isLogin() ? "专属歌单" : "推荐歌单",
    list: [] as CoverType[],
    type: "playlist",
    path: "/discover/playlists",
  },
  radar: {
    name: "雷达歌单",
    list: [] as CoverType[],
    type: "playlist",
  },
  artist: {
    name: "歌手推荐",
    list: [] as ArtistType[],
    type: "artist",
    path: "/discover/artists",
  },
  video: {
    name: "推荐 MV",
    list: [] as CoverType[],
    type: "video",
  },
  radio: {
    name: "推荐播客",
    list: [] as CoverType[],
    type: "radio",
  },
  album: {
    name: "新碟上架",
    list: [] as CoverType[],
    type: "album",
    path: "/discover/new",
  },
});

const sortedRecData = computed(() => {
  return settingStore.homePageSections
    .filter((section) => section.visible)
    .sort((a, b) => a.order - b.order)
    .map((section) => recData.value[section.key as keyof RecDataType])
    .filter(Boolean);
});

// 手机版 Banner：复用推荐歌单数据
const bannerIndex = ref(0);
const bannerSlides = computed<CoverType[]>(() => recData.value.playlist.list.slice(0, 5));

// —— 手动手势滑动相关 ——
const bannerRef = ref<HTMLElement | null>(null);
// 拖拽位移（px），叠加在 translateX 百分比上做跟手反馈
const dragDelta = ref(0);
// 是否处于水平拖拽中（用于禁用过渡，保证跟手流畅）
const isDragging = ref(false);
// 位移超过该比例 / 最小像素即视为切换上一张 / 下一张
const BANNER_SWIPE_RATIO = 0.15;
const BANNER_SWIPE_MIN = 40;
// 判定水平 / 纵向意图的最小位移
const BANNER_AXIS_LOCK = 6;
// 滑动结束 / 点击圆点后延迟恢复自动轮播
const BANNER_RESUME_DELAY = 4000;

let bannerTimer: number | undefined;
let resumeTimer: number | undefined;
// 指针手势状态（非响应式，避免频繁触发渲染）
let pointerActive = false;
let activePointerId: number | null = null;
let pointerStartX = 0;
let pointerStartY = 0;
let axisLock: "x" | "y" | null = null;
// 拖拽结束的 click 需要被吞掉，避免误触发跳转
let suppressClick = false;
let suppressClickTimer: number | undefined;

const bannerTrackStyle = computed(() => ({
  transform: `translateX(calc(-${bannerIndex.value * 100}% + ${dragDelta.value}px))`,
}));

const openBanner = () => {
  // 刚刚发生过滑动，吞掉这次点击
  if (suppressClick) {
    suppressClick = false;
    return;
  }
  const item = bannerSlides.value[bannerIndex.value];
  if (item) router.push({ path: "/playlist", query: { id: item.id } });
};

/** 切换到指定圆点（循环归一化） */
const goToBanner = (index: number) => {
  const len = bannerSlides.value.length;
  if (!len) return;
  bannerIndex.value = ((index % len) + len) % len;
  startBanner();
};

/** 相对当前索引前后翻一张（循环） */
const stepBanner = (dir: 1 | -1) => {
  const len = bannerSlides.value.length;
  if (len <= 1) return;
  bannerIndex.value = (bannerIndex.value + dir + len) % len;
};

// 数据刷新导致幻灯片数量变化时，纠正越界索引，避免露出空白
watch(
  () => bannerSlides.value.length,
  (len) => {
    if (len > 0 && bannerIndex.value >= len) bannerIndex.value = 0;
  },
);

const startBanner = () => {
  stopBanner();
  if (bannerSlides.value.length <= 1) return;
  bannerTimer = window.setInterval(() => {
    if (bannerSlides.value.length > 1) {
      bannerIndex.value = (bannerIndex.value + 1) % bannerSlides.value.length;
    }
  }, 4000);
};

const stopBanner = () => {
  if (bannerTimer !== undefined) window.clearInterval(bannerTimer);
  bannerTimer = undefined;
  if (resumeTimer !== undefined) window.clearTimeout(resumeTimer);
  resumeTimer = undefined;
};

/** 手势结束 / 点击圆点后延迟恢复自动轮播 */
const scheduleResumeBanner = () => {
  if (resumeTimer !== undefined) window.clearTimeout(resumeTimer);
  resumeTimer = window.setTimeout(() => {
    resumeTimer = undefined;
    startBanner();
  }, BANNER_RESUME_DELAY);
};

const clearSuppressClick = () => {
  if (suppressClickTimer !== undefined) window.clearTimeout(suppressClickTimer);
  suppressClickTimer = window.setTimeout(() => {
    suppressClick = false;
    suppressClickTimer = undefined;
  }, 400);
};

const onBannerPointerDown = (e: PointerEvent) => {
  if (bannerSlides.value.length <= 1) return;
  // 桌面鼠标仅响应左键
  if (e.pointerType === "mouse" && e.button !== 0) return;
  pointerActive = true;
  activePointerId = e.pointerId;
  pointerStartX = e.clientX;
  pointerStartY = e.clientY;
  axisLock = null;
  dragDelta.value = 0;
  suppressClick = false;
  isDragging.value = true;
  // 按下即暂停自动轮播，避免手动操作与定时器打架
  stopBanner();
  try {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  } catch {
    // 部分环境不支持指针捕获，忽略
  }
};

const onBannerPointerMove = (e: PointerEvent) => {
  if (!pointerActive || e.pointerId !== activePointerId) return;
  const dx = e.clientX - pointerStartX;
  const dy = e.clientY - pointerStartY;

  if (!axisLock) {
    if (Math.abs(dx) < BANNER_AXIS_LOCK && Math.abs(dy) < BANNER_AXIS_LOCK) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      axisLock = "x";
    } else {
      // 判定为纵向滑动：交给页面滚动，本次不切图，并吞掉可能的尾随 click
      axisLock = "y";
      isDragging.value = false;
      dragDelta.value = 0;
      suppressClick = true;
      clearSuppressClick();
      return;
    }
  }

  if (axisLock === "x") {
    dragDelta.value = dx;
    if (Math.abs(dx) > 8) {
      suppressClick = true;
      clearSuppressClick();
    }
  }
};

const finishBannerPointer = (e: PointerEvent) => {
  if (!pointerActive || e.pointerId !== activePointerId) return;
  const wasHorizontal = axisLock === "x";
  if (wasHorizontal) {
    const width = bannerRef.value?.clientWidth || 320;
    const threshold = Math.max(BANNER_SWIPE_MIN, width * BANNER_SWIPE_RATIO);
    if (Math.abs(dragDelta.value) >= threshold) {
      // 左滑（位移为负）看下一张，右滑看上一张
      stepBanner(dragDelta.value < 0 ? 1 : -1);
      suppressClick = true;
      clearSuppressClick();
    }
  }
  // 收尾：清除位移、恢复过渡、重开自动轮播
  dragDelta.value = 0;
  isDragging.value = false;
  pointerActive = false;
  activePointerId = null;
  axisLock = null;
  try {
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  } catch {
    // 忽略
  }
  scheduleResumeBanner();
};

const onBannerPointerUp = (e: PointerEvent) => finishBannerPointer(e);
const onBannerPointerCancel = (e: PointerEvent) => finishBannerPointer(e);

const quickEntries = [
  { key: "daily", label: "每日推荐", icon: "", tone: "daily", routeName: "daily-songs" },
  { key: "rank", label: "排行榜", icon: "Fire", tone: "rank", routeName: "discover-toplists" },
  {
    key: "playlist",
    label: "歌单广场",
    icon: "PlayList",
    tone: "playlist",
    routeName: "discover-playlists",
  },
  { key: "radio", label: "播客电台", icon: "Radio", tone: "radio", routeName: "radio-hot" },
  { key: "recognize", label: "听歌识曲", icon: "Music", tone: "rank", action: openSongRecognition },
  { key: "autoClose", label: "定时关闭", icon: "TimeAuto", tone: "autoClose", action: openAutoClose },
] as const;

const onQuickEntryClick = (entry: (typeof quickEntries)[number]) => {
  if ("action" in entry) {
    entry.action();
    return;
  }
  router.push({ name: (entry as { routeName: string }).routeName });
};

const qqRails = computed(() => {
  const subtitle = (item: CoverType) =>
    Array.isArray(item.artists)
      ? item.artists.map((ar) => ar.name).join(" / ")
      : typeof item.artists === "string"
        ? item.artists
        : item.description || "精彩内容";
  const toCard = (item: CoverType) => ({
    id: item.id,
    name: item.name,
    cover: item.coverSize?.s || item.cover,
    subtitle: subtitle(item),
  });
  return [
    {
      key: "playlist",
      title: "推荐歌单",
      path: "/discover/playlists",
      type: "playlist",
      list: recData.value.playlist.list.slice(0, 10).map(toCard),
    },
    {
      key: "album",
      title: "新歌速递",
      path: "/discover/new",
      type: "album",
      list: recData.value.album.list.slice(0, 10).map(toCard),
    },
  ];
});

const getAllRecData = async () => {
  try {
    await sleep(300);

    try {
      const playlistRes = await getCacheData(
        personalized,
        { key: "playlistRec", time: 10 },
        "playlist",
        isLogin() ? 21 : 20,
      );
      recData.value.playlist.list = formatCoverList(
        playlistRes.result?.filter((pl: any) => !pl.name.includes("私人雷达")),
      );
    } catch (error) {
      console.error("Error getting playlist:", error);
    }

    try {
      const radarRes = await getCacheData(radarPlaylist, { key: "radarRec", time: 30 });
      recData.value.radar.list = formatCoverList(radarRes);
    } catch (error) {
      console.error("Error getting radar:", error);
    }

    try {
      const artistRes = await getCacheData(topArtists, { key: "artistRec", time: 10 }, 6);
      recData.value.artist.list = formatArtistsList(artistRes.artists);
    } catch (error) {
      console.error("Error getting artist:", error);
    }

    try {
      const videoRes = await getCacheData(allMv, { key: "videoRec", time: 10 });
      recData.value.video.list = formatCoverList(videoRes.data);
    } catch (error) {
      console.error("Error getting video:", error);
    }

    try {
      const radioRes = await getCacheData(radioRecommend, { key: "radioRec", time: 10 });
      recData.value.radio.list = formatCoverList(radioRes.djRadios);
    } catch (error) {
      console.error("Error getting radio:", error);
    }

    try {
      const albumRes = await getCacheData(newAlbumsAll, { key: "albumRec", time: 10 });
      recData.value.album.list = formatCoverList(albumRes.albums);
    } catch (error) {
      console.error("Error getting album:", error);
    }
  } catch (error) {
    window.$message.error("个性化推荐获取出错");
    console.error("Error getting personalized data:", error);
  }
};

// 第三方平台日推：仅 QQ / 酷狗需要主动拉取（网易云由登录同步流程负责）
const loadDailyCard = () => {
  if (dailyPlatform.value === "qq") void qqStore.loadDaily();
  else if (dailyPlatform.value === "kugou") void kugouStore.loadDaily();
};

onActivated(() => {
  getAllRecData();
  startBanner();
  loadDailyCard();
});

onDeactivated(stopBanner);

onMounted(async () => {
  getAllRecData();
  startBanner();
  // 刷新后第三方平台登录态需重新校验，顶部卡片才能正确显示
  if (!(isLogin() > 0)) {
    await Promise.allSettled([qqStore.restore(), kugouStore.restore()]);
  }
  loadDailyCard();
});

onUnmounted(() => {
  stopBanner();
  if (suppressClickTimer !== undefined) window.clearTimeout(suppressClickTimer);
  suppressClickTimer = undefined;
});
</script>

<style lang="scss" scoped>
.main-rec {
  .main-rec-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 20px;
  }

  .date {
    display: flex;
    align-items: center;
    margin-bottom: 4px;

    .date-icon {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-right: 4px;

      .n-text {
        position: absolute;
        font-size: 12px;
        color: var(--primary-hex);
        line-height: normal;
        margin-top: 4px;
        transform: scale(0.8);
      }
    }

    .name {
      font-size: 18px;
      font-weight: bold;
    }
  }

  @media (max-width: 768px) {
    .main-rec-grid {
      grid-template-columns: repeat(1, 1fr);
      gap: 12px;
    }

    .rec-list {
      display: grid !important;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }
  }
}

.title {
  margin-top: 28px;
  padding: 0 4px;
  width: max-content;

  .n-h {
    margin: 0;
    display: flex;
    align-items: center;
    cursor: pointer;

    .n-icon {
      opacity: 0;
      transform: translateX(4px);
      transition:
        opacity 0.3s,
        transform 0.3s;
    }

    &:hover {
      .n-icon {
        opacity: 1;
        transform: translateX(0);
      }
    }
  }

  @media (max-width: 768px) {
    margin-top: 20px;
    padding: 0;
  }
}

// 手机版 QQ 风格首页
.qq-home {
  padding-bottom: var(--qq-gap, 12px);

  // 顶部大标题：QQ 音乐式强层级
  .qq-home__head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    margin-bottom: 16px;

    .qq-home__heading {
      h1 {
        margin: 0;
        color: var(--qq-text, #111);
        font-size: 24px;
        font-weight: var(--qq-font-weight-title, 700);
        letter-spacing: -0.5px;
        line-height: 1.2;
      }

      p {
        margin: 4px 0 0;
        color: var(--qq-text-3, #9aa0a8);
        font-size: var(--qq-font-caption, 12px);
      }
    }

    .qq-home__head-mark {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: var(--qq-radius-pill, 999px);
      background: var(--qq-gradient-primary, var(--qq-primary));
      box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));

      :deep(.svg-container) {
        color: var(--qq-on-primary, #fff);
      }
    }
  }

  .qq-banner {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 7;
    margin-bottom: 20px;
    border-radius: var(--qq-radius-l, 16px);
    overflow: hidden;
    background-color: var(--qq-surface-2, #f0f1f3);
    box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
    cursor: pointer;
    // 横向滑动由手势接管，纵向仍交给页面滚动
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;

    &__track {
      display: flex;
      height: 100%;
      transition: transform 0.35s var(--qq-ease, ease);
      will-change: transform;
    }

    // 拖拽过程中禁用过渡，保证跟手流畅
    &.is-dragging .qq-banner__track {
      transition: none;
    }

    &__slide {
      position: relative;
      flex: 0 0 100%;
      height: 100%;
    }

    &__img {
      width: 100%;
      height: 100%;

      :deep(img) {
        object-fit: cover;
      }
    }

    &__mask {
      position: absolute;
      inset: 0;
      background: var(
        --qq-gradient-fade,
        linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.55))
      );
    }

    &__title {
      position: absolute;
      right: var(--qq-page-x, 16px);
      bottom: 18px;
      left: var(--qq-page-x, 16px);
      color: var(--qq-on-primary, #fff);
      font-size: var(--qq-font-title, 20px);
      font-weight: 600;
    }

    &__dots {
      position: absolute;
      right: 0;
      bottom: 8px;
      left: 0;
      display: flex;
      justify-content: center;
      gap: 4px;

      i {
        position: relative;
        width: 6px;
        height: 6px;
        border-radius: var(--qq-radius-pill, 999px);
        background-color: color-mix(in srgb, var(--qq-on-primary, #fff) 50%, transparent);
        transition: width var(--qq-duration, 0.18s) var(--qq-ease, ease);
        cursor: pointer;

        // 扩大可点击热区，小圆点也能点中（不改变视觉尺寸）
        &::before {
          content: "";
          position: absolute;
          inset: -7px -4px;
        }

        &.active {
          width: 16px;
          background-color: var(--qq-primary, #31c27c);
        }
      }
    }
  }

  .qq-quick {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 24px;

    &__item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      transition: transform var(--qq-duration, 0.18s) var(--qq-ease, ease);

      &:active {
        transform: scale(0.94);
      }
    }

    &__icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: var(--qq-gradient-primary, var(--qq-primary));
      box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
      color: var(--qq-on-primary, #fff);

      :deep(.n-icon) {
        color: var(--qq-on-primary, #fff);
      }
    }

    &__date {
      font-size: 20px;
      font-weight: 700;
    }

    &__label {
      color: var(--qq-text, #111);
      font-size: var(--qq-font-caption, 12px);
    }
  }

  .qq-section {
    margin-bottom: 22px;

    &__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }

    &__title {
      margin: 0;
      color: var(--qq-text, #111);
      font-size: var(--qq-font-section, 16px);
      font-weight: 600;
    }

    &__more {
      display: flex;
      align-items: center;
      gap: 2px;
      color: var(--qq-text-3, #9aa0a8);
      font-size: var(--qq-font-caption, 12px);
      cursor: pointer;
    }
  }

  .qq-rail {
    display: flex;
    gap: var(--qq-gap, 12px);
    margin: 0 calc(-1 * var(--qq-page-x, 16px));
    padding: 2px var(--qq-page-x, 16px) 8px;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    -ms-overflow-style: none;

    &::-webkit-scrollbar {
      display: none;
    }

    &__card {
      flex: 0 0 128px;
      width: 128px;
      scroll-snap-align: start;
      cursor: pointer;
    }

    &__cover {
      width: 128px;
      height: 128px;
      margin-bottom: 6px;
      border-radius: var(--qq-radius-m, 12px);
      overflow: hidden;
      background-color: var(--qq-surface-2, #f0f1f3);
      box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
    }

    &__img {
      width: 100%;
      height: 100%;
    }

    &__name {
      display: -webkit-box;
      overflow: hidden;
      color: var(--qq-text, #111);
      font-size: var(--qq-font-body, 14px);
      line-height: 1.35;
      line-clamp: 2;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }

    &__sub {
      margin-top: 2px;
      color: var(--qq-text-3, #9aa0a8);
      font-size: var(--qq-font-caption, 12px);
    }
  }

  .qq-state {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 40px 0;
  }
}
</style>
