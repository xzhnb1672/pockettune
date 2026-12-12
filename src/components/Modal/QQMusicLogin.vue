<template>
  <div class="qq-login" :class="{ embedded }">
    <!-- 已登录 -->
    <div v-if="qqStore.loggedIn" class="logged">
      <n-avatar round :size="embedded ? 48 : 64">
        <SvgIcon name="QQ" :size="embedded ? 24 : 32" />
      </n-avatar>
      <n-text class="name">{{ qqStore.displayName }}</n-text>
      <n-text depth="3" class="tip">已登录 QQ 音乐</n-text>
      <n-flex justify="center" class="actions">
        <n-button strong secondary round @click="handleOpenLiked">
          <template #icon>
            <SvgIcon name="Music" />
          </template>
          我的QQ喜欢
        </n-button>
        <n-button v-if="!embedded" strong secondary round type="error" @click="handleLogout">
          <template #icon>
            <SvgIcon name="Power" />
          </template>
          退出登录
        </n-button>
      </n-flex>
    </div>

    <!-- 未登录：二维码 -->
    <div v-else class="qrcode">
      <div class="qr-img">
        <img v-if="qqStore.qrImage" :src="qqStore.qrImage" alt="QQ 登录二维码" class="qr" />
        <n-skeleton v-else class="qr" :height="180" :width="180" />
        <Transition name="fade">
          <div v-if="qqStore.qrStatus === 'scanned'" class="qr-mask scanned">
            <n-spin :size="28" />
            <n-text>扫描成功，请在手机确认</n-text>
          </div>
          <div
            v-else-if="qqStore.qrStatus === 'expired' || qqStore.qrStatus === 'failed'"
            class="qr-mask expired"
            @click="refreshQr"
          >
            <SvgIcon name="Refresh" :size="26" />
            <n-text>
              {{ qqStore.qrStatus === "failed" ? "扫码失败，点击刷新" : "二维码已过期，点击刷新" }}
            </n-text>
          </div>
        </Transition>
      </div>
      <n-text class="tip" :depth="3">{{ tipText }}</n-text>

      <!-- 失败 / 过期时展示服务端返回的具体原因，不静默 -->
      <n-alert v-if="qrNotice" class="qr-notice" type="warning" :bordered="false" :show-icon="true">
        {{ qrNotice }}
      </n-alert>

      <n-text class="only-qr" depth="3">QQ 音乐当前仅支持扫码登录（官方限制）</n-text>

      <n-flex justify="center" class="actions">
        <n-button strong secondary round :loading="loadingQr" @click="refreshQr">
          <template #icon>
            <SvgIcon name="Refresh" />
          </template>
          刷新二维码
        </n-button>
        <n-button v-if="!embedded" strong secondary round @click="emit('close')">关闭</n-button>
      </n-flex>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useQQMusicStore } from "@/stores";
import { useRouter } from "vue-router";

const { embedded = false } = defineProps<{
  /** 嵌入到统一登录面板时隐藏关闭按钮与退出登录，仅保留二维码与状态 */
  embedded?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  success: [];
}>();

const qqStore = useQQMusicStore();
const loadingQr = ref(false);

const tipText = computed(() => {
  switch (qqStore.qrStatus) {
    case "scanned":
      return "扫描成功，请在手机 QQ 上确认登录";
    case "success":
      return "登录成功";
    case "failed":
      return "扫码登录失败，请刷新二维码重试";
    case "expired":
      return "二维码约 2 分钟有效，请刷新后立即扫码";
    case "waiting":
    default:
      return "请使用 QQ 手机版扫一扫登录，二维码约 2 分钟有效";
  }
});

/** 仅在有服务端失败原因时展示，避免过期提示重复 */
const qrNotice = computed(() =>
  qqStore.qrStatus === "failed" || qqStore.qrStatus === "expired" ? qqStore.qrMessage : "",
);

const refreshQr = async () => {
  if (loadingQr.value) return;
  loadingQr.value = true;
  pauseCheck();
  try {
    await qqStore.fetchQr();
    resumeCheck();
  } catch (error) {
    console.error("获取 QQ 二维码失败:", error);
    qqStore.qrStatus = "expired";
    qqStore.qrMessage = "获取二维码失败，请检查网络后重试";
    window.$message.error("获取二维码失败，请检查网络后重试");
  } finally {
    loadingQr.value = false;
  }
};

const checkStatus = async () => {
  if (!qqStore.session || qqStore.qrStatus === "expired" || qqStore.qrStatus === "failed") {
    return;
  }
  try {
    const status = await qqStore.checkQr();
    if (status === "success" && qqStore.loggedIn) {
      pauseCheck();
      window.$message.success("QQ 音乐登录成功");
      emit("success");
    } else if (status === "expired" || status === "failed") {
      pauseCheck();
      if (qqStore.qrMessage) window.$message.warning(qqStore.qrMessage);
    }
  } catch (error) {
    console.error("检查 QQ 扫码状态失败:", error);
  }
};

const { pause: pauseCheck, resume: resumeCheck } = useIntervalFn(checkStatus, 1500, {
  immediate: false,
});

const handleLogout = async () => {
  await qqStore.logout();
  window.$message.success("已退出 QQ 音乐");
  emit("close");
};

const router = useRouter();

const handleOpenLiked = () => {
  emit("close");
  router.push({ name: "qq-liked" });
};

onMounted(async () => {
  if (qqStore.loggedIn) return;
  await refreshQr();
});

onBeforeUnmount(pauseCheck);
</script>

<style lang="scss" scoped>
.qq-login {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 12px 0;
  .logged {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    .name {
      font-size: 18px;
      font-weight: bold;
    }
    .tip {
      font-size: 13px;
    }
  }
  .qrcode {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    .qr-img {
      position: relative;
      width: 180px;
      height: 180px;
      margin: 12px 0;
      border-radius: 12px;
      overflow: hidden;
      background-color: var(--n-color-embedded, rgba(127, 127, 127, 0.08));
      .qr {
        width: 180px;
        height: 180px;
        object-fit: contain;
      }
      .qr-mask {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 0 12px;
        text-align: center;
        background-color: rgba(0, 0, 0, 0.55);
        color: #fff;
        cursor: pointer;
        .n-text {
          color: #fff;
          font-size: 13px;
        }
      }
    }
    .tip {
      margin-bottom: 16px;
      font-size: 13px;
    }
    .qr-notice {
      width: 100%;
      margin-bottom: 12px;
    }
    .only-qr {
      margin-bottom: 12px;
      font-size: 12px;
    }
  }
  .actions {
    gap: 12px;
  }
}
</style>
