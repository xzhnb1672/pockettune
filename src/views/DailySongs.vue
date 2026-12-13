<!-- 每日推荐 -->
<template>
  <div class="daily-songs">
    <!-- 任一平台已登录：按 网易云 > QQ > 酷狗 的优先级展示日推 -->
    <template v-if="activePlatform">
      <div class="title">
        <n-text class="name">每日推荐</n-text>
        <div class="tip">
          <Transition name="fade" mode="out-in">
            <n-text :key="updatedTime" depth="3">
              根据你的音乐口味 ·
              {{ updatedTime ? "更新于 " + updatedTime : "每日 6:00 更新" }}
            </n-text>
          </Transition>
        </div>
        <n-flex class="menu">
          <n-button
            :focusable="false"
            type="primary"
            size="large"
            strong
            secondary
            round
            v-debounce="playAll"
          >
            <template #icon>
              <SvgIcon name="Play" />
            </template>
            播放全部
          </n-button>
          <!-- 更多 -->
          <n-dropdown :options="moreOptions" trigger="click" placement="bottom-start">
            <n-button :focusable="false" size="large" class="more" circle strong secondary>
              <template #icon>
                <SvgIcon name="List" />
              </template>
            </n-button>
          </n-dropdown>
        </n-flex>
      </div>
      <!-- 列表 -->
      <SongList
        :data="dailyList"
        :loading="dailyLoading"
        height="auto"
        isDailyRecommend
        disabledSort
      />
    </template>

    <!-- 全部平台均未登录：才提示登录 -->
    <div v-else class="daily-fallback">
      <div class="daily-fallback__hero">
        <div class="daily-fallback__icon"><SvgIcon name="Music" :size="30" /></div>
        <n-text class="daily-fallback__title">每日推荐</n-text>
        <n-text depth="3" class="daily-fallback__desc">登录网易云音乐后即可查看每日推荐</n-text>
      </div>
      <div class="daily-fallback__actions">
        <n-button type="primary" strong round @click="loginNetease">
          <template #icon><SvgIcon name="Music" /></template>
          去登录
        </n-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DropdownOption } from "naive-ui";
import { useMusicStore, useQQMusicStore, useKugouStore } from "@/stores";
import { isLogin, updateDailySongsData } from "@/utils/auth";
import { openBatchList, openMusicLogin } from "@/utils/modal";
import { formatTimestamp } from "@/utils/time";
import { renderIcon } from "@/utils/helper";
import { usePlayerController } from "@/core/player/PlayerController";

const player = usePlayerController();
const musicStore = useMusicStore();
const qqStore = useQQMusicStore();
const kugouStore = useKugouStore();

// 各平台登录态
const neteaseLoggedIn = computed(() => isLogin() > 0);
const qqLoggedIn = computed(() => qqStore.loggedIn);
const kugouLoggedIn = computed(() => kugouStore.loggedIn);

// 当前日推来源平台：网易云 > QQ > 酷狗
type DailyPlatform = "netease" | "qq" | "kugou";
const activePlatform = computed<DailyPlatform | null>(() => {
  if (neteaseLoggedIn.value) return "netease";
  if (qqLoggedIn.value) return "qq";
  if (kugouLoggedIn.value) return "kugou";
  return null;
});

// 网易云本身没有 loading 标记，本地维护一个用于骨架屏
const neteaseLoading = ref(false);

// 当前平台的日推列表
const dailyList = computed(() => {
  switch (activePlatform.value) {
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

// 当前平台的加载态
const dailyLoading = computed(() => {
  switch (activePlatform.value) {
    case "netease":
      return neteaseLoading.value;
    case "qq":
      return qqStore.dailyLoading;
    case "kugou":
      return kugouStore.dailyLoading;
    default:
      return false;
  }
});

// 更新日期
const updatedTime = computed(() => {
  const timestamp =
    activePlatform.value === "netease"
      ? musicStore.dailySongsData.timestamp
      : activePlatform.value === "qq"
        ? qqStore.dailyUpdatedAt
        : activePlatform.value === "kugou"
          ? kugouStore.dailyUpdatedAt
          : null;
  return formatTimestamp(timestamp ?? 0, "MM-DD HH:mm");
});

// 播放全部
const playAll = () => player.updatePlayList(dailyList.value);

// 拉取当前平台的日推
const refresh = async (force = false) => {
  switch (activePlatform.value) {
    case "netease":
      neteaseLoading.value = true;
      try {
        await updateDailySongsData(force);
      } catch (error) {
        console.warn("[DailySongs] 拉取网易云日推失败", error);
      } finally {
        neteaseLoading.value = false;
      }
      break;
    case "qq":
      await qqStore.loadDaily(force);
      break;
    case "kugou":
      await kugouStore.loadDaily(force);
      break;
  }
};

// 更多操作
const moreOptions = computed<DropdownOption[]>(() => [
  {
    label: "更新日推",
    key: "refresh",
    props: {
      onClick: async () => {
        await refresh(true);
      },
    },
    icon: renderIcon("Refresh"),
  },
  {
    label: "批量操作",
    key: "batch",
    props: {
      onClick: () => openBatchList(dailyList.value, false),
    },
    icon: renderIcon("Batch"),
  },
]);

// 登录网易云（用户主动点击才触发，不做自动弹窗）
const loginNetease = () => {
  openMusicLogin("netease", () => {
    void refresh(true);
  });
};

onActivated(() => {
  void refresh(false);
});

onMounted(async () => {
  // 刷新后 QQ / 酷狗登录态需要重新校验，才能正确分支
  if (!neteaseLoggedIn.value) {
    await Promise.allSettled([qqStore.restore(), kugouStore.restore()]);
  }
  void refresh(false);
});
</script>

<style lang="scss" scoped>
.daily-songs {
  .title {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
    height: 300px;
    margin-bottom: 20px;
    .name {
      font-size: 55px;
      font-weight: bold;
      animation: fade-spacing 1s cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }
    .tip {
      font-size: 16px;
      margin-top: 6px;
      opacity: 0;
      animation: fade-down 0.5s cubic-bezier(0.4, 0, 0.2, 1) forwards;
      animation-delay: 0.5s;
    }
    .menu {
      margin-top: 30px;
    }
  }
  .song-list {
    height: auto;
  }

  // 非网易云 / 未登录时的友好提示页
  .daily-fallback {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 24px;
    min-height: 60vh;
    padding: 40px 20px;
    text-align: center;

    &__hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    &__icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 76px;
      height: 76px;
      margin-bottom: 4px;
      border-radius: 50%;
      color: var(--qq-primary, var(--primary-hex, #31c27c));
      background-color: var(--qq-primary-weak, rgba(49, 194, 124, 0.12));
    }

    &__title {
      font-size: 26px;
      font-weight: 700;
      color: var(--qq-text, inherit);
    }

    &__desc {
      font-size: 15px;
    }

    &__sub {
      max-width: 420px;
      font-size: 13px;
      line-height: 1.6;
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 12px;
    }
  }
}
</style>
