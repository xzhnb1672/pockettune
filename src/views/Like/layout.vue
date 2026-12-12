<template>
  <div class="like">
    <!-- 用户信息 -->
    <div
      class="user-card"
      :class="{ 'user-card--login': !isLoggedIn }"
      @click="handleUserCardClick"
    >
      <n-avatar v-if="avatarUrl" :size="56" round :src="avatarUrl" class="user-card__avatar" />
      <div v-else class="user-card__avatar user-card__avatar--fallback">
        <SvgIcon name="Person" :size="28" />
      </div>
      <div class="user-card__data">
        <div class="user-card__name">
          <n-text class="nickname">{{ displayName }}</n-text>
          <n-tag v-if="isVip" :bordered="false" size="small" round class="vip">VIP</n-tag>
        </div>
        <n-text class="sub" depth="3">{{ subTitle }}</n-text>
        <div v-if="!isLoggedIn" class="user-card__login-entry">
          <n-button size="small" type="primary" secondary @click.stop="openNeteaseLogin">
            点击登录网易云
          </n-button>
        </div>
      </div>
    </div>
    <!-- 账号与平台 -->
    <QQSectionHeader title="账号与平台" />
    <div class="account-list">
      <div v-for="platform in accountPlatforms" :key="platform.key" class="account-item">
        <div class="account-item__icon">
          <SvgIcon :name="platform.icon" :size="20" />
        </div>
        <div class="account-item__data">
          <n-text class="account-item__name">{{ platform.title }}</n-text>
          <n-text class="account-item__status" depth="3">{{ platform.statusText }}</n-text>
        </div>
        <n-button
          v-if="platform.loggedIn"
          size="small"
          strong
          secondary
          class="account-item__action"
          @click="platform.onLogout"
        >
          退出
        </n-button>
        <n-button
          v-else
          size="small"
          type="primary"
          strong
          secondary
          class="account-item__action"
          @click="platform.onLogin"
        >
          去登录
        </n-button>
      </div>
    </div>
    <!-- 快捷宫格 -->
    <QQQuickGrid :items="quickItems" @select="handleQuickSelect" />
    <!-- 收藏区块 -->
    <QQSectionHeader title="我的收藏" />
    <!-- 标签页 -->
    <n-tabs
      v-if="dataStore.loginType !== 'uid'"
      v-model:value="likeType"
      :type="isPhone ? 'line' : 'segment'"
      class="tabs"
      justify-content="space-evenly"
      @update:value="(name: string) => router.push({ name })"
    >
      <n-tab name="like-playlists"> 歌单 </n-tab>
      <n-tab name="like-albums"> 专辑 </n-tab>
      <n-tab name="like-artists"> 歌手 </n-tab>
      <n-tab name="like-videos"> 视频 </n-tab>
      <n-tab name="like-radios"> 播客 </n-tab>
    </n-tabs>
    <!-- 路由 -->
    <RouterView v-slot="{ Component }">
      <Transition :name="`router-${settingStore.routeAnimation}`" mode="out-in">
        <KeepAlive v-if="settingStore.useKeepAlive">
          <component :is="Component" class="router-view" />
        </KeepAlive>
        <component v-else :is="Component" class="router-view" />
      </Transition>
    </RouterView>
  </div>
</template>

<script setup lang="ts">
import { useDevice } from "@/composables/useDevice";
import { useDataStore, useKugouStore, useQQMusicStore, useSettingStore } from "@/stores";
import QQQuickGrid from "@/components/Common/qq/QQQuickGrid.vue";
import QQSectionHeader from "@/components/Common/qq/QQSectionHeader.vue";
import { openMusicLogin } from "@/utils/modal";
import { isLogin, syncLoginStatus, toLogout, updateUserLikePlaylist } from "@/utils/auth";

const router = useRouter();
const dataStore = useDataStore();
const settingStore = useSettingStore();
const qqStore = useQQMusicStore();
const kgStore = useKugouStore();

const { isPhone } = useDevice();

// 统一校验登录态并纠正「假登录」（状态为已登录但缺少 MUSIC_U Cookie）
const ensureLoginConsistency = (notify: boolean = false) => {
  const wasMarkedLoggedIn = dataStore.userLoginStatus;
  const status = syncLoginStatus();
  if (!status && wasMarkedLoggedIn && notify) {
    window.$message.warning("登录状态已失效，请重新登录网易云账号");
  }
  return status !== 0;
};

ensureLoginConsistency(true);

const isLoggedIn = computed(() => isLogin() !== 0);

// 打开网易云登录面板（先纠正假登录态，避免 Login.vue 误判已登录）
const openNeteaseLogin = () => {
  ensureLoginConsistency(false);
  void openMusicLogin("netease");
};

// 未登录时点击用户卡片直接打开登录面板
const handleUserCardClick = () => {
  if (!isLoggedIn.value) openNeteaseLogin();
};

const likeType = ref<string>((router.currentRoute.value?.name as string) || "like-playlists");

// 头像（未登录时不显示上一登录态残留的头像）
const avatarUrl = computed(() => (isLoggedIn.value ? dataStore.userData.avatarUrl || "" : ""));

// 昵称
const displayName = computed(() => {
  if (!isLoggedIn.value) return "未登录";
  return dataStore.userData.name || "音乐爱好者";
});

// 会员标识
const isVip = computed(() => isLoggedIn.value && dataStore.userData.vipType > 0);

// 副标题
const subTitle = computed(() => {
  if (!isLoggedIn.value) return "登录后同步收藏与歌单";
  const { playlists, albums, artists } = dataStore.userLikeData;
  return `歌单 ${playlists?.length || 0} · 专辑 ${albums?.length || 0} · 歌手 ${
    artists?.length || 0
  }`;
});

// 三个平台的账号状态与操作，数据分别来自各自 store，互不影响
const accountPlatforms = computed(() => [
  {
    key: "netease",
    title: "网易云音乐",
    icon: "Person",
    loggedIn: isLoggedIn.value,
    statusText: isLoggedIn.value
      ? `${dataStore.userData.name || "已登录"} · 喜欢 ${dataStore.userLikeData.songs?.length || 0} 首`
      : "未登录，登录后可同步收藏与歌单",
    onLogin: openNeteaseLogin,
    onLogout: () => void toLogout(),
  },
  {
    key: "qq",
    title: "QQ音乐",
    icon: "QQ",
    loggedIn: qqStore.loggedIn,
    statusText: qqStore.loggedIn
      ? `${qqStore.displayName} · 喜欢 ${qqStore.likedSongs.length} 首`
      : "未登录，登录后可查看我的QQ喜欢",
    onLogin: () => void openMusicLogin("qq"),
    onLogout: async () => {
      await qqStore.logout();
      window.$message.success("已退出 QQ 音乐");
    },
  },
  {
    key: "kugou",
    title: "酷狗音乐",
    icon: "Music",
    loggedIn: kgStore.loggedIn,
    statusText: kgStore.loggedIn
      ? `${kgStore.nickname || kgStore.userid || "已登录"} · 喜欢 ${kgStore.likedSongs.length} 首`
      : "未登录，登录后可查看我的酷狗喜欢",
    onLogin: () => void openMusicLogin("kugou"),
    onLogout: async () => {
      await kgStore.logout();
      window.$message.success("已退出酷狗音乐");
    },
  },
]);

// 快捷入口
const quickItems = [
  { key: "like-songs", label: "我喜欢", icon: "Favorite" },
  { key: "history", label: "最近播放", icon: "History" },
  { key: "local", label: "本地音乐", icon: "FolderMusic" },
  { key: "download", label: "已下载", icon: "DownloadDone" },
];

// 快捷入口跳转
const handleQuickSelect = (key: string) => {
  router.push({ name: key });
};

const ensurePlaylistsLoaded = () => {
  if (ensureLoginConsistency(false) && !dataStore.userLikeData.playlists?.length) {
    void updateUserLikePlaylist().catch((error) => {
      console.warn("Background user playlist sync in Like/layout failed:", error);
    });
  }
};

onMounted(() => {
  ensurePlaylistsLoaded();
  // 恢复第三方平台登录态，避免刷新后账号区块显示为未登录
  void qqStore.restore();
  void kgStore.restore();
});
onActivated(() => {
  ensureLoginConsistency(true);
  ensurePlaylistsLoaded();
});

// 监听路由变化
watch(
  () => router.currentRoute.value.name,
  (val) => {
    if (val && (val as string).startsWith("like-")) {
      likeType.value = val as string;
    }
  },
);
</script>

<style lang="scss" scoped>
@use "@/components/Common/qq/qq-shared.scss" as *;

.like {
  display: flex;
  flex-direction: column;
  padding-bottom: 20px;

  // 用户信息
  .user-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 16px 4px 12px;

    // 未登录时整张卡片可点击登录
    &--login {
      cursor: pointer;
      border-radius: 12px;
      transition: background-color 0.2s;

      &:active {
        background-color: var(--qq-surface-2, rgba(128, 128, 128, 0.08));
      }
    }

    &__login-entry {
      margin-top: 4px;
    }

    &__avatar {
      flex-shrink: 0;
      background-color: var(--qq-surface-2, rgba(128, 128, 128, 0.08));
      border: 1px solid var(--qq-divider, rgba(128, 128, 128, 0.16));

      &--fallback {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 56px;
        height: 56px;
        border-radius: 50%;
        opacity: 0.55;
      }
    }

    &__data {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    &__name {
      display: flex;
      align-items: center;
      gap: 8px;

      .nickname {
        font-size: var(--qq-font-title, 20px);
        font-weight: 600;
      }

      .vip {
        --n-color: var(--qq-primary, #31c27c);
        --n-text-color: #ffffff;
      }
    }

    .sub {
      font-size: var(--qq-font-caption, 12px);
    }
  }

  // 账号与平台
  .account-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 4px 0 8px;
  }

  .account-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-radius: var(--qq-radius-m, 12px);
    background-color: var(--qq-surface, var(--surface-container-hex, #ffffff));
    box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));

    &__icon {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      color: var(--qq-primary, var(--primary-hex, #31c27c));
      background-color: var(--qq-primary-weak, rgba(49, 194, 124, 0.12));
    }

    &__data {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1;
    }

    &__name {
      font-size: 14px;
      font-weight: 600;
      line-height: 1.3;
    }

    &__status {
      font-size: var(--qq-font-caption, 12px);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    &__action {
      flex-shrink: 0;
    }
  }

  .tabs {
    margin-bottom: 8px;

    :deep(.n-tabs-tab--active) {
      color: var(--qq-primary, var(--primary-hex, #31c27c));
      font-weight: 600;
    }

    :deep(.n-tabs-bar) {
      background-color: var(--qq-primary, var(--primary-hex, #31c27c));
    }
  }

  // 手机版适配
  @media (max-width: 768px) {
    padding: 0 0 20px;

    .user-card {
      padding: 8px 2px 12px;
    }

    .tabs {
      margin-bottom: 8px;
    }
  }
}
</style>
