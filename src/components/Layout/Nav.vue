<template>
  <n-layout-header class="nav" :class="{ 'nav-phone': isPhone }">
    <!-- 页面导航 -->
    <n-flex class="page-control">
      <Logo v-if="isPhone" :size="28" @click="router.push('/')" />
      <template v-if="!isLandscape && !isPhone">
        <n-button :focusable="false" tertiary circle @click="router.go(-1)">
          <template #icon>
            <SvgIcon name="NavigateBefore" :size="26" />
          </template>
        </n-button>
        <n-button :focusable="false" tertiary circle @click="router.go(1)">
          <template #icon>
            <SvgIcon name="NavigateNext" :size="26" />
          </template>
        </n-button>
      </template>
      <!-- 有可用更新（手机端不占顶栏空间） -->
      <n-button
        v-if="statusStore.updateAvailable && !isPhone"
        :focusable="false"
        :title="updateBtnTitle"
        tertiary
        circle
        @click="handleUpdateClick"
      >
        <template #icon>
          <SvgIcon name="Update" />
        </template>
      </n-button>
    </n-flex>
    <!-- 主内容 -->
    <n-flex :wrap="false" justify="end" class="nav-main">
      <!-- 搜索 -->
      <SearchInp v-if="settingStore.useOnlineService" />
      <!-- 可拖拽 -->
      <div v-if="isPad" class="nav-drag" />
      <n-flex align="center">
        <!-- 用户 -->
        <User v-if="settingStore.useOnlineService && !isPhone" />
        <!-- 设置菜单 -->
        <n-dropdown :options="setOptions" trigger="click" @select="setSelect">
          <n-button :focusable="false" title="设置" tertiary circle>
            <template #icon>
              <SvgIcon name="Settings" :color="isPhone ? 'var(--qq-primary)' : undefined" />
            </template>
          </n-button>
        </n-dropdown>
        <!-- 移动端菜单 -->
        <n-button v-if="isPhone" :focusable="false" tertiary circle @click="showAside = !showAside">
          <template #icon>
            <SvgIcon name="Menu" color="var(--qq-primary)" />
          </template>
        </n-button>
        <n-drawer v-model:show="showAside" :width="240" placement="left">
          <n-drawer-content :body-content-style="{ padding: 0 }" :native-scrollbar="false">
            <template #header>
              <n-flex align="center" justify="center" class="aside-logo">
                <Logo />
                <n-text>SPlayer</n-text>
              </n-flex>
            </template>
            <Menu @menu-click="showAside = false" />
          </n-drawer-content>
        </n-drawer>
      </n-flex>
    </n-flex>
    <!-- 客户端控制 -->
    <n-flex v-if="isElectron && !isPhone && !isLandscape" align="center" class="client-control">
      <n-divider class="divider" vertical />
      <div class="min-button-wrapper" @click="min" title="最小化">
        <n-button :focusable="false" title="最小化" tertiary circle @click.stop="min">
          <template #icon>
            <SvgIcon name="WindowMinimize" />
          </template>
        </n-button>
        <div class="min-expanded-area"></div>
      </div>
      <div class="max-button-wrapper" @click="maxOrRes" :title="isMax ? '还原' : '最大化'">
        <n-button
          :focusable="false"
          :title="isMax ? '还原' : '最大化'"
          tertiary
          circle
          @click.stop="maxOrRes"
        >
          <template #icon>
            <SvgIcon :name="isMax ? 'WindowRestore' : 'WindowMaximize'" />
          </template>
        </n-button>
        <div class="max-expanded-area"></div>
      </div>
      <div class="close-button-wrapper" @click="tryClose" title="关闭">
        <n-button :focusable="false" title="关闭" tertiary circle @click.stop="tryClose">
          <template #icon>
            <SvgIcon name="WindowClose" />
          </template>
        </n-button>
        <div class="close-expanded-area"></div>
      </div>
    </n-flex>
    <!-- 关闭弹窗 -->
    <n-modal
      v-model:show="showCloseModal"
      :auto-focus="false"
      title="关闭软件"
      style="width: 600px"
      preset="card"
      transform-origin="center"
      bordered
      @after-leave="rememberNotAsk = false"
    >
      <n-text class="tip">确认关闭软件吗？</n-text>
      <n-checkbox v-model:checked="rememberNotAsk" class="checkbox"> 记住且不再询问 </n-checkbox>
      <template #footer>
        <n-flex justify="end">
          <n-button strong secondary @click="hideOrClose('exit')">
            <template #icon>
              <SvgIcon name="ExitToApp" />
            </template>
            关闭
          </n-button>
          <n-button type="primary" strong secondary @click="hideOrClose('hide')">
            <template #icon>
              <SvgIcon name="WindowHide" />
            </template>
            隐藏到托盘
          </n-button>
        </n-flex>
      </template>
    </n-modal>
  </n-layout-header>
</template>

<script setup lang="ts">
import type { DropdownOption } from "naive-ui";
import {
  useDataStore,
  useSettingStore,
  useStatusStore,
  useQQMusicStore,
  useKugouStore,
} from "@/stores";
import { useDevice } from "@/composables/useDevice";
import { renderIcon } from "@/utils/helper";
import {
  openSetting,
  openThemeConfig,
  openScalingModal,
  openUpdateApp,
  openMusicLogin,
  openAutoClose,
  openSongRecognition,
} from "@/utils/modal";
import { useBackClosable } from "@/composables/useAndroidBack";
import { isDev, isElectron } from "@/utils/env";

const router = useRouter();
const dataStore = useDataStore();
const settingStore = useSettingStore();
const statusStore = useStatusStore();
const qqStore = useQQMusicStore();
const kgStore = useKugouStore();
const { isPad, isPhone, isLandscape, isPhonePortrait } = useDevice();

// 更新按钮提示
const updateBtnTitle = computed(() => {
  if (statusStore.updateDownloaded) return "更新已就绪，点击查看";
  if (statusStore.updateDownloading) {
    return `下载中 ${Math.round(statusStore.updateDownloadProgress)}%`;
  }
  return `发现新版本 ${statusStore.updateInfo?.version || ""}`;
});

// 点击更新按钮
const handleUpdateClick = () => {
  if (statusStore.updateInfo) {
    openUpdateApp(statusStore.updateInfo);
  }
};

const showCloseModal = ref(false);
// 是否记住
const rememberNotAsk = ref(false);
// 是否启用无边框窗口
const useBorderless = ref(true);
// 当前窗口状态
const isMax = ref(false);
// 是否显示侧边栏
const showAside = ref(false);
useBackClosable(showAside);

watch(
  () => statusStore.showFullPlayer,
  (show) => {
    if (show) {
      showAside.value = false;
      showCloseModal.value = false;
    }
  },
);

// 最小化
const min = () => window.electron.ipcRenderer.send("win-min");

// 最大化或还原
const maxOrRes = () => {
  if (window.electron.ipcRenderer.sendSync("win-state")) {
    window.electron.ipcRenderer.send("win-restore");
  } else {
    window.electron.ipcRenderer.send("win-max");
  }
};

// 隐藏或关闭
const hideOrClose = (action: "hide" | "exit") => {
  if (rememberNotAsk.value) {
    settingStore.showCloseAppTip = false;
    settingStore.closeAppMethod = action;
  }
  showCloseModal.value = false;
  window.electron.ipcRenderer.send(action === "hide" ? "win-hide" : "quit-app");
};

// 尝试关闭软件
const tryClose = () => {
  if (settingStore.showCloseAppTip) {
    showCloseModal.value = true;
  } else {
    hideOrClose(settingStore.closeAppMethod);
  }
};

// QQ 音乐账号菜单项：未登录时也提供登录入口
const qqAccountOptions = computed<DropdownOption[]>(() =>
  qqStore.loggedIn
    ? [
        {
          key: "qq-liked",
          label: `我的QQ喜欢（${qqStore.likedSongs.length}）`,
          icon: renderIcon("Music"),
        },
        {
          key: "qq-sync",
          label: "同步QQ喜欢",
          icon: renderIcon("Refresh"),
        },
        {
          key: "qq-logout",
          label: `退出QQ音乐（${qqStore.displayName}）`,
          icon: renderIcon("Power"),
        },
      ]
    : [
        {
          key: "qq-login",
          label: "登录QQ音乐",
          icon: renderIcon("QQ"),
        },
      ],
);

// 酷狗账号菜单项：未登录时也提供登录入口
const kgAccountOptions = computed<DropdownOption[]>(() =>
  kgStore.loggedIn
    ? [
        {
          key: "kg-liked",
          label: `我的酷狗喜欢（${kgStore.likedSongs.length}）`,
          icon: renderIcon("Music"),
        },
        {
          key: "kg-sync",
          label: "同步酷狗喜欢",
          icon: renderIcon("Refresh"),
        },
        {
          key: "kg-logout",
          label: `退出酷狗（${kgStore.nickname}）`,
          icon: renderIcon("Power"),
        },
      ]
    : [
        {
          key: "kugou-login",
          label: "登录酷狗",
          icon: renderIcon("Music"),
        },
      ],
);

// 设置菜单
const setOptions = computed<DropdownOption[]>(() => [
  {
    label:
      settingStore.themeMode === "auto"
        ? "浅色模式"
        : settingStore.themeMode === "light"
          ? "深色模式"
          : "跟随系统",
    key: "themeMode",
    disabled: !!statusStore.backgroundImageUrl,
    icon: renderIcon(
      settingStore.themeMode === "auto"
        ? "LightTheme"
        : settingStore.themeMode === "light"
          ? "DarkTheme"
          : "AutoTheme",
    ),
  },
  {
    label: "主题配置",
    key: "themeConfig",
    icon: renderIcon("Palette"),
  },
  {
    key: "zoom",
    label: "界面缩放",
    icon: renderIcon("ZoomIn"),
    show: isElectron || isPad.value || isPhonePortrait.value,
  },
  // 账号与平台：手机端始终提供三个平台的入口（未登录显示登录，已登录显示账号操作）
  ...(isPhone.value
    ? [
        {
          key: "divider-account",
          type: "divider",
        },
        // 账号与平台：网易云 / QQ音乐 / 酷狗三个入口始终可见
        ...(!dataStore.userLoginStatus
          ? [
              {
                key: "netease-login",
                label: "登录网易云",
                icon: renderIcon("Person"),
              },
            ]
          : []),
        ...qqAccountOptions.value,
        ...kgAccountOptions.value,
      ]
    : [
        // 桌面端保留已登录平台的操作入口，登录入口仍在用户菜单中
        ...(qqStore.loggedIn ? qqAccountOptions.value : []),
        ...(kgStore.loggedIn ? kgAccountOptions.value : []),
      ]),
  {
    key: "divider-1",
    type: "divider",
  },
  {
    key: "song-recognition",
    label: "听歌识曲",
    icon: renderIcon("Music"),
  },
  {
    key: "auto-close",
    label: "定时关闭",
    icon: renderIcon("TimeAuto"),
  },
  {
    // 重启
    key: "restart",
    label: "软件热重载",
    show: isElectron,
    props: { onClick: () => window.electron.ipcRenderer.send("win-reload") },
    icon: renderIcon("Restart"),
  },
  {
    key: "dev-tools",
    label: "开启控制台",
    show: isDev,
    icon: renderIcon("Code"),
  },
  {
    key: "setting",
    label: "全局设置",
    icon: renderIcon("Settings"),
  },
]);

// 菜单选择
const setSelect = async (key: string) => {
  switch (key) {
    case "themeMode":
      settingStore.setThemeMode();
      break;
    case "themeConfig":
      openThemeConfig();
      break;
    case "zoom":
      openScalingModal();
      break;
    case "song-recognition":
      openSongRecognition();
      break;
    case "auto-close":
      openAutoClose();
      break;
    case "netease-login":
      void openMusicLogin("netease");
      break;
    case "qq-login":
      void openMusicLogin("qq");
      break;
    case "kugou-login":
      void openMusicLogin("kugou");
      break;
    case "qq-liked":
      router.push({ name: "qq-liked" });
      break;
    case "qq-sync":
      try {
        await qqStore.loadLiked();
        window.$message.success(`已同步 ${qqStore.likedSongs.length} 首喜欢的歌曲`);
      } catch (error) {
        console.error("同步 QQ 喜欢失败:", error);
        window.$message.error("同步失败，请检查 QQ 音乐登录状态");
      }
      break;
    case "qq-logout":
      await qqStore.logout();
      window.$message.success("已退出 QQ 音乐");
      break;
    case "kg-liked":
      router.push({ name: "kugou-liked" });
      break;
    case "kg-sync":
      try {
        await kgStore.loadLiked();
        window.$message.success(`已同步 ${kgStore.likedSongs.length} 首酷狗喜欢的歌曲`);
      } catch (error) {
        console.error("同步酷狗喜欢失败:", error);
        window.$message.error("同步失败，请检查酷狗登录状态");
      }
      break;
    case "kg-logout":
      await kgStore.logout();
      window.$message.success("已退出酷狗音乐");
      break;
    case "setting":
      openSetting();
      break;
    case "dev-tools":
      window.electron.ipcRenderer.send("open-dev-tools");
      break;
  }
};

onMounted(async () => {
  // 恢复 QQ 音乐登录态（服务端会话仍在时）
  void qqStore.restore();
  // 恢复酷狗登录态
  void kgStore.restore();
  // 获取窗口状态并监听主进程的状态变更
  if (isElectron) {
    // 获取无边框窗口配置
    const windowConfig = await window.api.store.get("window");
    useBorderless.value = Boolean(windowConfig?.useBorderless ?? true);
    // 获取窗口状态
    isMax.value = Boolean(window.electron.ipcRenderer.sendSync("win-state"));
    window.electron.ipcRenderer.on("win-state-change", (_event, value: boolean) => {
      isMax.value = value;
    });
  }
});
</script>

<style lang="scss" scoped>
.nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--app-header-height);
  padding: calc(10px + var(--safe-area-top)) 1rem 10px;
  background-color: transparent;
  -webkit-app-region: drag;

  .n-button {
    width: 40px;
    height: 40px;
    -webkit-app-region: no-drag;
  }

  .nav-main {
    position: relative;
    flex: 1;
    align-items: center;
    height: 100%;
    margin-left: 12px;
    .nav-drag {
      flex: 1;
      width: 100%;
      height: 100%;
    }
  }
  .client-control {
    .divider {
      margin: 0 0 0 12px;
    }
    .min-button-wrapper,
    .max-button-wrapper,
    .close-button-wrapper {
      position: relative;
      cursor: pointer;
    }
    .min-expanded-area,
    .max-expanded-area,
    .close-expanded-area {
      position: fixed;
      top: 0;
      width: 50px;
      height: 70px;
      background-color: transparent;
      cursor: pointer;
      -webkit-app-region: no-drag;
      z-index: 1000;
    }
    .close-expanded-area {
      right: 0;
    }
    .max-expanded-area {
      right: 50px;
    }
    .min-expanded-area {
      right: 100px;
    }
  }

  // 手机版 / 平板竖屏适配：简洁顶栏 + pill 搜索（不限 768px，覆盖 800px 平板竖屏）
  &.nav-phone {
    padding: calc(6px + var(--safe-area-top)) var(--qq-page-x, 16px) 6px;
    background-color: var(--qq-surface, transparent);
    border-bottom: 1px solid var(--qq-divider, transparent);

    .page-control {
      flex-shrink: 0;
    }

    .nav-main {
      flex: 1;
      min-width: 0;
      margin-left: 8px;

      :deep(.search) {
        position: relative;
        left: 0;
        flex: 1;
        width: auto;

        &.focus {
          left: 0;
          width: auto;
        }

        .search-input {
          width: 100%;
          height: 36px;
          border: none;
          border-radius: var(--qq-radius-pill, 999px) !important;
          background-color: var(--qq-surface-2, rgba(var(--primary), 0.08));
          --n-border: none;
          --n-border-focus: none;
          --n-border-hover: none;
          --n-border-radius: var(--qq-radius-pill, 999px);
        }

        &.focus .search-input {
          width: 100%;
        }
      }
    }

    .n-button {
      width: 34px;
      height: 34px;
      flex-shrink: 0;
    }

    // 手机端设置/菜单按钮：去掉黑白圆盘，改轻量透明样式
    :deep(.n-button) {
      background-color: transparent;
      border: none;
      box-shadow: none;
      --n-color: transparent;
      --n-color-hover: rgba(var(--text-color), 0.06);
      --n-color-pressed: rgba(var(--text-color), 0.1);
      --n-color-focus: transparent;
      --n-border: none;
      --n-border-hover: none;
      --n-border-pressed: none;
      --n-border-focus: none;
      --n-text-color: var(--primary-hex);
      --n-text-color-hover: var(--primary-hex);
      --n-text-color-pressed: var(--primary-hex);
      --n-text-color-focus: var(--primary-hex);
      --n-ripple-color: rgba(var(--text-color), 0.1);
    }
  }

  @media (max-width: 768px) {
    padding: calc(8px + var(--safe-area-top)) 12px 8px;

    .page-control {
      .n-button {
        width: 36px;
        height: 36px;

        .n-icon {
          font-size: 22px;
        }
      }
    }
  }
}
.tip {
  font-size: 16px;
}
.aside-logo {
  .n-text {
    width: 90px;
    font-size: 22px;
    font-family: "logo";
    margin-top: 2px;
    line-height: 40px;
  }
}
.checkbox {
  display: flex;
  flex-direction: row;
  align-items: center;
  width: max-content;
  margin-top: 12px;
  :deep(.n-checkbox__label) {
    line-height: 0;
  }
}
</style>
