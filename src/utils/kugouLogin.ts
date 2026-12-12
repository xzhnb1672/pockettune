import { h } from "vue";

/** 打开酷狗登录弹窗 */
export const openKugouLogin = async (onSuccess?: () => void) => {
  const { default: KugouLogin } = await import("@/components/KugouLogin.vue");
  const modal = window.$modal.create({
    preset: "card",
    transformOrigin: "center",
    autoFocus: false,
    style: { width: "360px", maxWidth: "90vw" },
    content: () => {
      return h(KugouLogin, {
        onClose: () => modal.destroy(),
        onSuccess: () => {
          modal.destroy();
          onSuccess?.();
        },
      });
    },
  });
};

/** 打开酷狗我喜欢歌单弹窗，供主协调者挂载入口 */
export const openKugouLiked = async () => {
  const { default: KugouLikedList } = await import("@/components/KugouLikedList.vue");
  window.$modal.create({
    preset: "card",
    transformOrigin: "center",
    autoFocus: false,
    title: "酷狗 · 我喜欢",
    style: { width: "560px", maxWidth: "92vw" },
    content: () => {
      return h(KugouLikedList);
    },
  });
};
