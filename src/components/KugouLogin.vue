<template>
  <div class="kugou-login" :class="{ embedded }">
    <div v-if="!embedded" class="title">酷狗音乐扫码登录</div>

    <div v-if="store.loggedIn" class="logged">
      <n-text class="nickname">{{ store.nickname || "已登录" }}</n-text>
      <n-text class="userid" depth="3">账号 ID：{{ store.userid }}</n-text>
    </div>

    <div v-else class="qr-box">
      <img v-if="store.qr?.qrcode" :src="store.qr.qrcode" class="qr-img" alt="酷狗登录二维码" />
      <n-qr-code v-else-if="store.qr?.url" :value="store.qr.url" :size="180" />
      <div v-else class="qr-placeholder">二维码加载中...</div>
      <div v-if="store.qrStatus === 'scanned'" class="qr-mask">已扫码</div>
    </div>

    <n-text v-if="!store.loggedIn" class="tip" depth="3">{{ tipText }}</n-text>
    <n-text v-if="!store.loggedIn" class="only-qr" depth="3">
      酷狗音乐当前仅支持扫码登录（官方限制）
    </n-text>
    <n-alert v-if="store.error" class="error" type="error" :show-icon="false">
      {{ store.error }}
    </n-alert>

    <n-flex class="actions" justify="center">
      <n-button
        v-if="!store.loggedIn || !embedded"
        size="small"
        secondary
        :loading="store.loading"
        @click="store.startLogin()"
      >
        刷新二维码
      </n-button>
      <n-button v-if="store.loggedIn && embedded" size="small" secondary @click="handleOpenLiked">
        我的酷狗喜欢
      </n-button>
      <n-button
        v-if="store.loggedIn && !embedded"
        size="small"
        quaternary
        type="error"
        @click="store.logout()"
      >
        退出登录
      </n-button>
      <n-button v-if="!embedded" size="small" quaternary @click="emit('close')">关闭</n-button>
    </n-flex>
  </div>
</template>

<script setup lang="ts">
import { useKugouStore } from "@/stores/kugou";
import { useRouter } from "vue-router";

const { embedded = false } = defineProps<{
  /** 嵌入到统一登录面板时隐藏标题、关闭与退出按钮，仅保留二维码与状态 */
  embedded?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  success: [];
}>();

const store = useKugouStore();
const router = useRouter();

const handleOpenLiked = () => {
  emit("close");
  router.push({ name: "kugou-liked" });
};

const tips = {
  idle: "正在准备二维码...",
  waiting: "请使用酷狗音乐 App 扫码登录",
  scanned: "扫码成功，请在 App 中确认登录",
  success: "登录成功，正在同步我喜欢歌单",
  expired: "二维码已过期，请点击刷新",
  failed: "二维码获取失败，请点击刷新",
} as const;

const tipText = computed(() => tips[store.qrStatus] ?? tips.idle);

// 二维码状态轮询，登录成功后停止
const { pause, resume } = useIntervalFn(
  async () => {
    if (!store.qrSession || store.loggedIn) return;
    const success = await store.pollQr();
    if (success) {
      pause();
      emit("success");
    }
  },
  1500,
  { immediate: false },
);

watch(
  () => store.qrSession,
  (value) => (value ? resume() : pause()),
);

onMounted(async () => {
  await store.restore();
  if (!store.loggedIn) await store.startLogin();
});

onBeforeUnmount(pause);
</script>

<style lang="scss" scoped>
.kugou-login {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  max-width: 320px;
  padding: 8px 0;

  .title {
    font-size: 17px;
    font-weight: 600;
    margin-bottom: 16px;
  }

  .logged {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 24px 0;

    .nickname {
      font-size: 18px;
      font-weight: 600;
    }

    .userid {
      font-size: 12px;
    }
  }

  .qr-box {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 180px;
    height: 180px;
    border-radius: 12px;
    overflow: hidden;
    background: #fff;

    .qr-img {
      width: 100%;
      height: 100%;
    }

    .qr-placeholder {
      font-size: 13px;
      color: #999;
    }

    .qr-mask {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      font-weight: 600;
      color: #fff;
      background: rgb(0 0 0 / 60%);
    }
  }

  .tip {
    margin: 14px 0 4px;
    text-align: center;
  }

  .only-qr {
    font-size: 12px;
    text-align: center;
  }

  .error {
    width: 100%;
    margin-top: 10px;
  }

  .actions {
    width: 100%;
    margin-top: 18px;
  }
}
</style>
