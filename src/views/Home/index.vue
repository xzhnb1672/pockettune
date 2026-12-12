<template>
  <div class="home">
    <div v-if="settingStore.showHomeGreeting && !isPhone" class="welcome">
      <n-h1>{{ greetings }}</n-h1>
      <n-text depth="3">由此开启好心情 ~</n-text>
    </div>
    <HomeOnline v-if="settingStore.useOnlineService" />
    <HomeLocal v-else />
  </div>
</template>

<script setup lang="ts">
import { useSettingStore, useDataStore } from "@/stores";
import { useDevice } from "@/composables/useDevice";
import { getGreeting } from "@/utils/time";
import { isLogin } from "@/utils/auth";
import HomeOnline from "./HomeOnline.vue";
import HomeLocal from "./HomeLocal.vue";

const settingStore = useSettingStore();
const dataStore = useDataStore();
const { isPhone } = useDevice();

const greetings = computed(() => {
  const greeting = getGreeting();
  const name = isLogin() ? dataStore.userData.name : "";
  return name ? `${greeting}，${name}` : greeting;
});
</script>

<style lang="scss" scoped>
.home {
  width: 100%;
  max-width: 1500px;
  margin: 0 auto;
  padding-bottom: 20px;

  .welcome {
    margin-top: 8px;
    margin-bottom: 20px;

    .n-h1 {
      margin: 0;
      font-weight: bold;
    }
  }

  @media (max-width: 768px) {
    max-width: 100%;

    .welcome {
      margin-top: 0;
      margin-bottom: 16px;

      .n-h1 {
        font-size: 26px;
      }
    }
  }
}
</style>
