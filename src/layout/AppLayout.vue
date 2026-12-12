<template>
  <div id="app-layout">
    <Transition name="fade">
      <div
        v-if="
          (statusStore.themeBackgroundMode === 'image' ||
            statusStore.themeBackgroundMode === 'video') &&
          statusStore.backgroundImageUrl
        "
        :key="statusStore.backgroundImageUrl"
        class="background-container"
      >
        <div
          v-if="statusStore.themeBackgroundMode === 'image'"
          class="background-image"
          :style="{
            backgroundImage: `url(${statusStore.backgroundImageUrl})`,
            transform: `scale(${statusStore.backgroundConfig.scale})`,
            filter: `blur(${statusStore.backgroundConfig.blur}px)`,
          }"
        />
        <video
          v-else-if="statusStore.themeBackgroundMode === 'video'"
          class="background-image"
          :src="statusStore.backgroundImageUrl"
          autoplay
          loop
          muted
          :style="{
            objectFit: 'cover',
            transform: `scale(${statusStore.backgroundConfig.scale})`,
            filter: `blur(${statusStore.backgroundConfig.blur}px)`,
          }"
        />
        <div
          class="background-mask"
          :style="{
            backgroundColor: `rgba(0, 0, 0, ${backgroundMaskOpacity})`,
          }"
        />
      </div>
    </Transition>

    <div
      id="main"
      :class="{
        'pad-layout': isPad,
        'phone-layout': isPhone,
        'show-player': musicStore.isHasPlayer && statusStore.showPlayBar,
        'show-full-player': statusStore.showFullPlayer,
      }"
    >
      <n-layout v-if="isPad" id="pad-main" has-sider>
        <n-layout-sider
          id="main-sider"
          :style="{
            height:
              musicStore.isHasPlayer && statusStore.showPlayBar
                ? 'calc(var(--page-zoom-100dvh, 100dvh) - 80px - var(--safe-area-bottom, 0px))'
                : 'var(--page-zoom-100dvh, 100dvh)',
            ...padSiderBg,
          }"
          :content-style="{
            overflow: 'hidden',
            height: '100%',
            padding: '0',
          }"
          :native-scrollbar="false"
          :collapsed="statusStore.menuCollapsed"
          :collapsed-width="64"
          :width="240"
          collapse-mode="width"
          show-trigger="bar"
          bordered
          @collapse="statusStore.menuCollapsed = true"
          @expand="statusStore.menuCollapsed = false"
        >
          <Sider />
        </n-layout-sider>

        <n-layout id="main-layout" :style="padLayoutBg">
          <Nav id="main-header" />
          <n-layout
            ref="contentRef"
            id="main-content"
            :native-scrollbar="false"
            :style="{ '--layout-height': contentHeight }"
            :content-style="{
              display: 'grid',
              gridTemplateRows: '1fr',
              minHeight: '100%',
              boxSizing: 'border-box',
              padding: '0 24px',
            }"
            position="absolute"
            embedded
          >
            <RouterView v-slot="{ Component }">
              <Transition :name="`router-${settingStore.routeAnimation}`" mode="out-in">
                <KeepAlive v-if="settingStore.useKeepAlive" :max="20" :exclude="['layout']">
                  <component :is="Component" class="router-view" />
                </KeepAlive>
                <component v-else :is="Component" class="router-view" />
              </Transition>
            </RouterView>
            <n-back-top v-if="!statusStore.showFullPlayer" :right="40" :bottom="120">
              <SvgIcon :size="22" name="Up" />
            </n-back-top>
          </n-layout>
        </n-layout>
      </n-layout>

      <div v-else id="main-phone-layout" :style="phoneLayoutBg">
        <Nav id="main-header" />
        <main ref="contentRef" id="main-phone-content">
          <RouterView v-slot="{ Component }">
            <Transition :name="`router-${settingStore.routeAnimation}`" mode="out-in">
              <KeepAlive v-if="settingStore.useKeepAlive" :max="20" :exclude="['layout']">
                <component :is="Component" class="router-view" />
              </KeepAlive>
              <component v-else :is="Component" class="router-view" />
            </Transition>
          </RouterView>
          <n-back-top v-if="!statusStore.showFullPlayer" :right="16" :bottom="phoneBackTopBottom">
            <SvgIcon :size="22" name="Up" />
          </n-back-top>
        </main>
      </div>
    </div>

    <Transition name="fade">
      <nav
        v-if="isPhone && !statusStore.showFullPlayer"
        class="mobile-bottom-nav"
        :style="mobileNavBg"
      >
        <button
          v-for="item in phoneNavItems"
          :key="item.key"
          :class="['mobile-bottom-nav__item', { active: activePhoneNav === item.key }]"
          type="button"
          @click="navigatePhoneNav(item.routeName)"
        >
          <SvgIcon :name="item.icon" :size="22" />
          <span>{{ item.label }}</span>
        </button>
      </nav>
    </Transition>

    <!-- 真懒加载：用户首次打开播放队列时才挂载，挂载后保持常驻避免 Drawer 动画重置 -->
    <SongPlayList v-if="hasMountedPlayList" />
    <MainPlayer />
    <PlayerProvider>
      <FullPlayer />
    </PlayerProvider>
  </div>
</template>

<script setup lang="ts">
import { defineAsyncComponent } from "vue";
import { useMusicStore, useStatusStore, useSettingStore, useDataStore } from "@/stores";
import { useBlobURLManager } from "@/core/resource/BlobURLManager";
import { isElectron } from "@/utils/env";
import { useDevice } from "@/composables/useDevice";
import { useInit } from "@/composables/useInit";
import MainPlayer from "@/components/Player/MainPlayer.vue";
import FullPlayer from "@/components/Player/FullPlayer.vue";
import PlayerProvider from "@/components/Global/PlayerProvider.vue";

// 播放队列（n-drawer）首次打开才挂载，配合 defineAsyncComponent 异步拉取 chunk；
// 挂载后保持常驻，避免每次开关重置 n-drawer 入场动画。
const SongPlayList = defineAsyncComponent(() => import("@/components/List/SongPlayList.vue"));
const hasMountedPlayList = ref(false);

const musicStore = useMusicStore();
const statusStore = useStatusStore();
// 监听首次打开播放队列，触发懒加载
watch(
  () => statusStore.playListShow,
  (show) => {
    if (show) hasMountedPlayList.value = true;
  },
  { immediate: true },
);
const settingStore = useSettingStore();
const dataStore = useDataStore();
const route = useRoute();
const router = useRouter();

const blobURLManager = useBlobURLManager();
const { isPad, isPhone } = useDevice();

const phoneNavItems = [
  { key: "home", label: "首页", icon: "Home", routeName: "home" },
  { key: "discover", label: "发现", icon: "Discover", routeName: "discover" },
  { key: "mine", label: "我的", icon: "Person", routeName: "like" },
] as const;

// 从「发现」进入的详情页没有独立的底部 Tab，统一归属「发现」，
// 避免这些页面错误高亮「首页」。
const DISCOVER_DETAIL_PREFIXES = ["discover", "artist", "album", "playlist", "video", "song-wiki"];

const activePhoneNav = computed(() => {
  const routeName = String(route.name || "");

  if (routeName.startsWith("like") || routeName.startsWith("history")) return "mine";
  if (
    routeName === "home" ||
    DISCOVER_DETAIL_PREFIXES.some((prefix) => routeName.startsWith(prefix))
  ) {
    return routeName === "home" ? "home" : "discover";
  }

  return "home";
});

const contentRef = ref<HTMLElement | null>(null);
const { height: contentHeight } = useElementSize(contentRef);

const backgroundMaskOpacity = computed(
  () => Math.min(Math.max(statusStore.backgroundConfig.maskOpacity, 0), 80) / 100,
);

// 布局层透明度
const imageLayoutVars = computed(() => {
  const f = Math.min(Math.max(statusStore.backgroundConfig.maskOpacity, 0), 80) / 80;
  return {
    bgTop: 0.02 + f * 0.2,
    bgBottom: 0.01 + f * 0.14,
    surface: 0.02 + f * 0.22,
    nav: 0.04 + f * 0.24,
  };
});

// 页面磨砂效果
const frostedBlur = computed(() => {
  const blur = Math.min(Math.max(statusStore.backgroundConfig.frostedBlur, 0), 20);
  return blur > 0 ? `blur(${blur}px)` : "none";
});

const frostedBlurVar = "--custom-background-frosted-blur";
const applyFrostedBlurVar = () => {
  if (statusStore.isCustomBackground) {
    document.documentElement.style.setProperty(frostedBlurVar, frostedBlur.value);
  } else {
    document.documentElement.style.removeProperty(frostedBlurVar);
  }
};
watch(() => [statusStore.isCustomBackground, frostedBlur.value], applyFrostedBlurVar, {
  immediate: true,
});
onUnmounted(() => document.documentElement.style.removeProperty(frostedBlurVar));

// 手机布局背景
const phoneLayoutBg = computed(() => {
  if (!statusStore.isCustomBackground) return {};
  const { bgTop, bgBottom } = imageLayoutVars.value;
  return {
    background: `linear-gradient(180deg, rgba(var(--background), ${bgTop}), rgba(var(--background), ${bgBottom}))`,
  };
});

// 底部导航背景
const mobileNavBg = computed(() => {
  if (!statusStore.isCustomBackground) return {};
  const { nav } = imageLayoutVars.value;
  return {
    backgroundColor: `rgba(var(--surface-container), ${nav})`,
    backdropFilter: frostedBlur.value,
    WebkitBackdropFilter: frostedBlur.value,
  };
});

// Pad 主布局背景
const padLayoutBg = computed(() => {
  if (!statusStore.isCustomBackground) return {};
  const { bgTop, bgBottom } = imageLayoutVars.value;
  return {
    background: `linear-gradient(180deg, rgba(var(--background), ${bgTop}), rgba(var(--background), ${bgBottom}))`,
  };
});

// Pad 侧栏背景
const padSiderBg = computed(() => {
  if (!statusStore.isCustomBackground) return {};
  const { surface } = imageLayoutVars.value;
  return {
    backgroundColor: `rgba(var(--surface-container), ${surface})`,
    backdropFilter: frostedBlur.value,
    WebkitBackdropFilter: frostedBlur.value,
  };
});

// 回到顶部偏移
// 与 SongList 浮动按钮同一策略：底栏 + 安全区 + 间距；存在迷你播放条时再叠加其高度与间隙。
// 用 calc 字符串让 safe-area 变量参与计算，避免与浮层按钮出现安全区高度差。
const phoneBackTopBottom = computed(() => {
  const playerPart =
    musicStore.isHasPlayer && statusStore.showPlayBar
      ? " + 8px + var(--qq-mini-player-h, 60px)"
      : "";
  return `calc(var(--qq-tabbar-h, 56px) + var(--safe-area-bottom, 0px) + 16px${playerPart})`;
});

const loadBackgroundImage = async () => {
  if (statusStore.backgroundImageUrl) return;
  if (statusStore.themeBackgroundMode === "image" || statusStore.themeBackgroundMode === "video") {
    const blob = await dataStore.getBackgroundImage();
    if (blob) {
      const arrayBuffer = await blob.arrayBuffer();
      statusStore.backgroundImageUrl = blobURLManager.createBlobURL(
        arrayBuffer,
        blob.type,
        "background-image",
      );
    }
  }
};

watchEffect(() => {
  statusStore.mainContentHeight = contentHeight.value;
});

const navigatePhoneNav = (routeName: (typeof phoneNavItems)[number]["routeName"]) => {
  if (route.name === routeName) return;
  router.push({ name: routeName });
};

useInit();

// 横竖屏切换后强制刷新布局：触发 resize 事件帮助依赖视口尺寸的组件重新计算
const handleOrientationChange = () => {
  // 触发多次 resize 事件以覆盖不同时机：立即、动画中、完成后
  const fire = () => window.dispatchEvent(new Event("resize"));
  fire();
  requestAnimationFrame(fire);
  setTimeout(fire, 150);
  setTimeout(fire, 400);
};

// matchMedia 在部分设备上比 orientationchange 事件更可靠
const orientationMql = window.matchMedia("(orientation: portrait)");

onMounted(() => {
  loadBackgroundImage();
  window.addEventListener("orientationchange", handleOrientationChange);
  orientationMql.addEventListener?.("change", handleOrientationChange);
  if (!isElectron) {
    // 仅做 blob URL 清理，不阻止页面卸载。
    // 之前这里调用了 preventDefault + returnValue，会让 WebView 在每次关闭/离开时弹出
    // 系统级「确认离开 / 系统可能不会保存您所做的更改」对话框，即使没有任何未保存修改。
    window.addEventListener("beforeunload", () => {
      blobURLManager.revokeAllBlobURLs();
    });
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("orientationchange", handleOrientationChange);
  orientationMql.removeEventListener?.("change", handleOrientationChange);
});
</script>

<style lang="scss" scoped>
#app-layout {
  --safe-area-top: max(env(safe-area-inset-top), var(--android-fullscreen-safe-top, 0px));
  --safe-area-bottom: max(env(safe-area-inset-bottom), var(--android-fullscreen-safe-bottom, 0px));
  --app-header-height: calc(64px + var(--safe-area-top));
  --phone-nav-height: var(--qq-tabbar-h, 56px);
  --phone-nav-total-height: calc(var(--phone-nav-height) + var(--safe-area-bottom));
  --phone-player-height: var(--qq-mini-player-h, 60px);
  --phone-player-gap: 8px;
  --phone-content-gap: var(--qq-gap, 12px);
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  position: relative;
}

.background-container {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;

  .background-image {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    transform-origin: center center;
  }

  .background-mask {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
  }
}

#main {
  flex: 1;
  height: 100%;
  transition:
    transform 0.3s var(--n-bezier),
    opacity 0.3s var(--n-bezier);

  .router-view {
    position: relative;
    min-height: 100%;

    &.n-result {
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
  }

  &.show-full-player {
    opacity: 0;
    pointer-events: none;
    transform: scale(0.9);

    #main-header {
      -webkit-app-region: no-drag;
    }
  }
}

#pad-main {
  height: 100%;

  #main-layout {
    background: linear-gradient(
      180deg,
      rgba(var(--background), 0.86),
      rgba(var(--background), 0.78)
    );
  }

  #main-content {
    top: var(--app-header-height);
    background-color: transparent;
    transition: bottom 0.3s;
  }
}

#main.show-player {
  #pad-main {
    #main-content {
      // 同步纳入底部安全区，避免内容被加高后的播放栏挡住
      bottom: calc(80px + var(--safe-area-bottom));
    }
  }
}

#main-phone-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 100%;
  background: var(--qq-bg, rgb(var(--background)));
}

:global(html.image) {
  #main-header {
    position: relative;
    z-index: 2;
    background-color: rgba(var(--surface-container), 0.08);
    backdrop-filter: var(--custom-background-frosted-blur, none);
    -webkit-backdrop-filter: var(--custom-background-frosted-blur, none);
  }
}

#main-phone-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 var(--qq-page-x, 16px) calc(var(--phone-nav-total-height) + 8px);
  box-sizing: border-box;
}

#main.show-player {
  #main-phone-content {
    /* 播放栏现在浮于底栏之上：底栏 + 间距 + 播放栏 + 一点冗余 */
    padding-bottom: calc(
      var(--phone-nav-total-height) + var(--phone-player-gap) + var(--phone-player-height) + 12px
    );
  }
}

.mobile-bottom-nav {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 9;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  height: calc(var(--phone-nav-height) + var(--safe-area-bottom));
  padding: 0 8px var(--safe-area-bottom);
  border-top: 1px solid var(--qq-divider, rgba(0, 0, 0, 0.06));
  background-color: var(--qq-surface, var(--surface-container-hex));
  box-sizing: border-box;
  transition: opacity var(--qq-duration, 0.18s) var(--qq-ease, ease);

  &__item {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--qq-text-3, var(--n-text-color-3));
    transition:
      color var(--qq-duration, 0.18s) var(--qq-ease, ease),
      transform 0.15s var(--qq-ease, ease);

    .n-icon {
      font-size: 22px;
    }

    span {
      font-size: 11px;
      line-height: 1;
      text-align: center;
      word-break: keep-all;
    }

    // 选中态小圆点，替代原桌面味滑动高亮块
    &::after {
      content: "";
      position: absolute;
      bottom: 4px;
      left: 50%;
      width: 0;
      height: 3px;
      border-radius: var(--qq-radius-pill, 999px);
      background-color: var(--qq-primary, var(--primary-hex));
      transform: translateX(-50%) scaleX(0);
      opacity: 0;
      transition:
        width var(--qq-duration, 0.18s) var(--qq-ease, ease),
        opacity var(--qq-duration, 0.18s) var(--qq-ease, ease),
        transform var(--qq-duration, 0.18s) var(--qq-ease, ease);
    }

    &.active {
      color: var(--qq-primary, var(--primary-hex));

      &::after {
        width: 14px;
        opacity: 1;
        transform: translateX(-50%) scaleX(1);
      }
    }

    &:active {
      transform: scale(0.94);
    }
  }

  @media (max-width: 360px) {
    &__item {
      .n-icon {
        font-size: 20px;
      }
      span {
        font-size: 10px;
      }
    }
  }
}
</style>

<style lang="scss">
// 迷你播放条复用 MainPlayer，仅在布局层统一 QQ 风格外观
.main-player.phone-floating {
  height: var(--qq-mini-player-h, 60px) !important;
  border: 1px solid var(--qq-divider, rgba(0, 0, 0, 0.06));
  border-radius: var(--qq-radius-m, 12px) !important;
  background-color: var(--qq-surface, var(--surface-container-hex)) !important;
  box-shadow: var(--qq-shadow-float, 0 6px 24px rgba(0, 0, 0, 0.12)) !important;

  &.show {
    bottom: calc(var(--phone-nav-total-height) + var(--phone-player-gap)) !important;
  }

  .cover {
    border-radius: var(--qq-radius-s, 8px) !important;
  }
}
</style>
