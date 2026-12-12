<!-- 每日推荐 -->
<template>
  <div class="daily-songs">
    <!-- 网易云已登录：保留原有日推逻辑（播放全部 / 批量操作等） -->
    <template v-if="neteaseLoggedIn">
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
            v-debounce="() => player.updatePlayList(musicStore.dailySongsData.list)"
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
        :data="musicStore.dailySongsData.list"
        :loading="true"
        height="auto"
        isDailyRecommend
        disabledSort
      />
    </template>

    <!-- 仅登录了 QQ / 酷狗（未登录网易云）：友好提示，绝不自动弹登录 -->
    <div v-else-if="externalLoggedIn" class="daily-fallback">
      <div class="daily-fallback__hero">
        <div class="daily-fallback__icon"><SvgIcon name="Music" :size="30" /></div>
        <n-text class="daily-fallback__title">每日推荐</n-text>
        <n-text depth="3" class="daily-fallback__desc">每日推荐目前仅支持网易云账号</n-text>
        <n-text depth="3" class="daily-fallback__sub">
          当前已登录：{{ externalPlatformText }}。可先登录网易云获取每日推荐，或查看对应平台的「我喜欢」。
        </n-text>
      </div>
      <div class="daily-fallback__actions">
        <n-button type="primary" strong round @click="loginNetease">
          <template #icon><SvgIcon name="Music" /></template>
          登录网易云
        </n-button>
        <n-button v-if="qqLoggedIn" strong secondary round @click="goExternal('qq')">
          <template #icon><SvgIcon name="QQ" /></template>
          查看QQ喜欢
        </n-button>
        <n-button v-if="kugouLoggedIn" strong secondary round @click="goExternal('kugou')">
          <template #icon><SvgIcon name="Music" /></template>
          查看酷狗喜欢
        </n-button>
      </div>
    </div>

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

const router = useRouter();
const player = usePlayerController();
const musicStore = useMusicStore();
const qqStore = useQQMusicStore();
const kugouStore = useKugouStore();

// 各平台登录态
const neteaseLoggedIn = computed(() => isLogin() > 0);
const qqLoggedIn = computed(() => qqStore.loggedIn);
const kugouLoggedIn = computed(() => kugouStore.loggedIn);
// 是否仅登录了第三方平台（QQ / 酷狗）
const externalLoggedIn = computed(() => qqLoggedIn.value || kugouLoggedIn.value);
const externalPlatformText = computed(() => {
  const names: string[] = [];
  if (qqLoggedIn.value) names.push("QQ 音乐");
  if (kugouLoggedIn.value) names.push("酷狗音乐");
  return names.join(" / ");
});

// 更新日期
const updatedTime = computed(() =>
  formatTimestamp(musicStore.dailySongsData.timestamp || 0, "MM-DD HH:mm"),
);

// 更多操作
const moreOptions = computed<DropdownOption[]>(() => [
  {
    label: "更新日推",
    key: "refresh",
    props: {
      onClick: async () => {
        await updateDailySongsData(true);
      },
    },
    icon: renderIcon("Refresh"),
  },
  {
    label: "批量操作",
    key: "batch",
    props: {
      onClick: () => openBatchList(musicStore.dailySongsData.list, false),
    },
    icon: renderIcon("Batch"),
  },
]);

// 登录网易云（用户主动点击才触发，不做自动弹窗）
const loginNetease = () => {
  openMusicLogin("netease", () => {
    void updateDailySongsData(true).catch((error) => {
      console.warn("[DailySongs] 登录后拉取日推失败", error);
    });
  });
};

// 跳转第三方平台「我喜欢」
const goExternal = (provider: "qq" | "kugou") => {
  router.push({ name: provider === "qq" ? "qq-liked" : "kugou-liked" });
};

// 仅在网易云已登录时拉取日推，避免无谓请求与报错
const refreshDailyIfNeeded = () => {
  if (!neteaseLoggedIn.value) return;
  void updateDailySongsData().catch((error) => {
    console.warn("[DailySongs] 拉取日推失败", error);
  });
};

onActivated(refreshDailyIfNeeded);
onMounted(async () => {
  // 刷新后 QQ / 酷狗登录态需要重新校验，才能正确分支
  if (!neteaseLoggedIn.value) {
    await Promise.allSettled([qqStore.restore(), kugouStore.restore()]);
  }
  refreshDailyIfNeeded();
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
