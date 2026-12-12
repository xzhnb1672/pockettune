<template>
  <div class="login">
    <img src="/icons/favicon.png?asset" alt="logo" class="logo" />
    <!-- 平台切换：网易云 / QQ音乐 / 酷狗 -->
    <n-tabs v-model:value="activePlatform" class="platform-tabs" type="segment" animated>
      <n-tab-pane name="netease" tab="网易云">
        <n-tabs class="login-tabs" default-value="login-qr" type="segment" animated>
          <n-tab-pane name="login-qr" tab="扫码登录">
            <LoginQRCode :pause="qrPause" @saveLogin="saveLogin" />
          </n-tab-pane>
          <n-tab-pane name="login-phone" tab="验证码登录">
            <LoginPhone @saveLogin="saveLogin" />
          </n-tab-pane>
        </n-tabs>
        <n-flex v-if="!disableUid" align="center" class="other">
          <n-button :focusable="false" size="small" quaternary round @click="specialLogin">
            UID 登录
          </n-button>
        </n-flex>
      </n-tab-pane>
      <n-tab-pane name="qq" tab="QQ音乐">
        <QQMusicLogin
          v-if="activePlatform === 'qq'"
          embedded
          @success="handlePlatformSuccess('qq')"
          @close="emit('close')"
        />
      </n-tab-pane>
      <n-tab-pane name="kugou" tab="酷狗">
        <KugouLogin
          v-if="activePlatform === 'kugou'"
          embedded
          @success="handlePlatformSuccess('kugou')"
          @close="emit('close')"
        />
      </n-tab-pane>
    </n-tabs>
    <n-button :focusable="false" class="close" strong secondary round @click="emit('close')">
      <template #icon>
        <SvgIcon name="WindowClose" />
      </template>
      取消
    </n-button>
  </div>
</template>

<script setup lang="ts">
import { removeCookie, setCookies } from "@/utils/cookie";
import { updateSpecialUserData, updateUserData } from "@/utils/auth";
import { useDataStore, useKugouStore } from "@/stores";
import { LoginType } from "@/types/main";
import LoginUID from "./LoginUID.vue";
import QQMusicLogin from "../QQMusicLogin.vue";
import KugouLogin from "@/components/KugouLogin.vue";

type LoginPlatform = "netease" | "qq" | "kugou";

const props = withDefaults(
  defineProps<{
    force?: boolean;
    disableUid?: boolean;
    /** 打开时默认选中的登录平台 */
    platform?: LoginPlatform;
  }>(),
  { force: false, disableUid: false, platform: "netease" },
);

const emit = defineEmits<{
  close: [];
  success: [];
}>();

const dataStore = useDataStore();
const kgStore = useKugouStore();
const qrPause = ref(false);
const activePlatform = ref<LoginPlatform>(props.platform);

// QQ / 酷狗登录成功：只更新状态并提示，不关闭面板，方便连续登录多个平台
const handlePlatformSuccess = (platform: "qq" | "kugou") => {
  if (platform === "qq") {
    // QQMusicLogin 内部已提示成功并同步喜欢，这里不再重复拉取
    return;
  }
  // 酷狗登录成功后同步喜欢歌单；失败不影响登录态
  void kgStore.loadLiked().catch((error) => {
    console.error("酷狗喜欢同步失败:", error);
  });
  window.$message.success("酷狗音乐登录成功，可继续登录其他平台或点击取消关闭面板");
};

const saveLogin = async (loginData: any, type: LoginType = "qr") => {
  if (!loginData || loginData.code !== 200) {
    window.$message.error(loginData?.msg ?? loginData?.message ?? "账号或密码错误，请重试");
    return;
  }

  emit("close");
  dataStore.userLoginStatus = true;
  dataStore.loginType = type;

  if (type !== "uid") {
    setCookies(loginData.cookie);
  }

  localStorage.setItem("lastLoginTime", Date.now().toString());

  try {
    if (type !== "uid") {
      // 直接等待核心用户数据（用户信息 + 喜欢歌曲 + 歌单），其余喜欢数据在内部后台加载
      await updateUserData();
    } else {
      await updateSpecialUserData(loginData?.profile);
    }
    // 核心用户信息仍未就绪（userId 为 0）说明登录态没有真正建立，回滚避免半登录状态
    if (!dataStore.userData.userId) {
      console.error("Post-login check failed: userData.userId is still 0");
      dataStore.userLoginStatus = false;
      dataStore.loginType = "qr";
      if (type !== "uid") {
        removeCookie("MUSIC_U");
        removeCookie("__csrf");
      }
      window.$message.error("登录失败，未能获取账号信息，请重试");
      return;
    }
    window.$message.success("登录成功");
  } catch (error) {
    // 网络/接口异常时保留登录态，交由后续刷新恢复，避免误伤正常登录
    console.error("Post-login sync failed:", error);
    window.$message.warning("登录成功，但账号数据同步较慢，稍后会继续刷新");
  }

  emit("success");
};

const specialLogin = () => {
  qrPause.value = true;
  const loginModal = window.$modal.create({
    title: "UID 登录",
    preset: "card",
    transformOrigin: "center",
    style: { width: "400px" },
    content: () => {
      return h(LoginUID, {
        onClose: () => loginModal.destroy(),
        onSaveLogin: saveLogin,
      });
    },
    onClose: () => {
      qrPause.value = false;
      loginModal.destroy();
    },
  });
};

onBeforeMount(() => {
  if (dataStore.userLoginStatus && !props.force) {
    window.$message.warning("已登录，请勿重复操作");
    emit("close");
  }
});
</script>

<style lang="scss" scoped>
.login {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  .logo {
    width: 60px;
    height: 60px;
    margin: 20px auto 30px auto;
  }
  .platform-tabs {
    width: 100%;
    :deep(.n-tabs-nav) {
      margin-bottom: 8px;
    }
  }
  .login-tabs {
    width: 100%;
  }
  .other {
    margin: 20px 0;
    .n-button {
      width: 140px;
    }
  }
  .close {
    margin-bottom: 8px;
  }
}
</style>
