<template>
  <div class="discover">
    <header class="title">
      <h1 class="keyword">发现音乐</h1>
      <p class="subtitle">发现更多好音乐</p>
    </header>
    <n-tabs
      v-model:value="discoverType"
      :class="['tabs', { 'tabs--phone': isPhone }]"
      :type="isPhone ? 'line' : 'segment'"
      @update:value="(name: string) => router.push({ name })"
    >
      <n-tab name="discover-playlists">歌单广场</n-tab>
      <n-tab name="discover-toplists">排行榜</n-tab>
      <n-tab name="discover-artists">歌手</n-tab>
      <n-tab name="discover-new">最新音乐</n-tab>
    </n-tabs>
    <!-- 手机版分类入口 -->
    <div v-if="isPhone" class="qq-category">
      <button
        v-for="cat in discoverCategories"
        :key="cat.name"
        class="qq-category__item"
        type="button"
        @click="router.push({ name: cat.name })"
      >
        <span class="qq-category__icon"><SvgIcon :name="cat.icon" :size="22" /></span>
        <span>{{ cat.label }}</span>
      </button>
    </div>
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
import { useSettingStore } from "@/stores";

const router = useRouter();
const settingStore = useSettingStore();
const { isPhone } = useDevice();

const discoverType = ref<string>(
  (router.currentRoute.value?.name as string) || "discover-playlists",
);

const discoverCategories = [
  { name: "discover-toplists", label: "排行榜", icon: "FormatList" },
  { name: "discover-playlists", label: "分类歌单", icon: "PlayList" },
  { name: "discover-artists", label: "歌手", icon: "Artist" },
  { name: "discover-new", label: "最新音乐", icon: "Music" },
] as const;
</script>

<style lang="scss" scoped>
.discover {
  display: flex;
  flex-direction: column;
  padding-bottom: 20px;

  .title {
    margin-top: 12px;
    margin-bottom: 20px;

    .keyword {
      margin: 0;
      color: var(--qq-text, #111);
      font-size: 24px;
      font-weight: var(--qq-font-weight-title, 700);
      letter-spacing: -0.5px;
      line-height: 1.2;
    }

    .subtitle {
      margin: 4px 0 0;
      color: var(--qq-text-3, #9aa0a8);
      font-size: var(--qq-font-caption, 12px);
    }
  }

  // 手机端用宫格入口代替重复的分段 Tab
  .tabs--phone {
    display: none;
  }

  .qq-category {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--qq-gap, 12px);
    margin: 16px 0 4px;

    &__item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      min-width: 0;
      padding: 12px 4px;
      border: 0;
      border-radius: var(--qq-radius-m, 12px);
      background-color: var(--qq-surface, #fff);
      box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
      color: var(--qq-text, #111);
      font-size: var(--qq-font-caption, 12px);
      text-align: center;
      cursor: pointer;
      transition: transform var(--qq-duration, 0.18s) var(--qq-ease, ease);

      &:active {
        transform: scale(0.96);
      }
    }

    &__icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      flex-shrink: 0;
      border-radius: var(--qq-radius-pill, 999px);
      background: var(--qq-gradient-primary, var(--qq-primary));
      box-shadow: var(--qq-shadow-card, 0 2px 8px rgba(0, 0, 0, 0.04));
      color: var(--qq-on-primary, #fff);

      :deep(.svg-container) {
        color: var(--qq-on-primary, #fff);
      }
    }
  }

  @media (max-width: 768px) {
    .title {
      margin-top: 8px;
      margin-bottom: 12px;

      .keyword {
        font-size: 22px;
      }
    }
  }
}
</style>
