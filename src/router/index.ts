import { createRouter, createWebHashHistory, Router } from "vue-router";
import { openUserLogin } from "@/utils/modal";
import { isElectron, isCapacitorAndroid } from "@/utils/env";
import { isLogin, syncLoginStatus } from "@/utils/auth";
import routes from "./routes";

// 基础配置
const router: Router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes,
  // 保留滚动
  // scrollBehavior(to, _, savedPosition) {
  //   if (savedPosition) {
  //     return new Promise((resolve) => {
  //       setTimeout(() => {
  //         resolve(savedPosition);
  //       }, 300);
  //     });
  //   } else if (to.hash) {
  //     return {
  //       el: to.hash,
  //       behavior: "smooth",
  //     };
  //   } else {
  //     return { top: 0, left: 0, behavior: "smooth" };
  //   }
  // },
});

// 前置守卫
router.beforeEach((to, from, next) => {
  // console.log("前置守卫", to, from);
  // 进度条
  if (!isElectron && to.path !== from.path) {
    window.$loadingBar?.start();
  }
  // 需要登录（先用 syncLoginStatus 纠正假登录态，避免 Login.vue 误判“已登录，请勿重复操作”）
  if (to.meta.needLogin && !syncLoginStatus()) {
    if (!isElectron) window.$loadingBar?.error();
    window.$message?.warning("请登录后使用");
    openUserLogin(false, false, () => {
      if (isLogin()) {
        void router.push(to.fullPath);
      }
    });
    next(false);
    return;
  }
  // 需要客户端
  // Electron 与 Capacitor Android 均视为客户端
  if (to.meta.needApp && !isElectron && !isCapacitorAndroid) {
    window.$message?.warning("该功能为客户端独占功能");
    next("/403");
    return;
  }
  next();
});

// 后置守卫
router.afterEach((to, from) => {
  // 进度条
  window.$loadingBar?.finish();
  // 路由变化时重置滚动位置（排除仅 hash 变化的情况）
  if (to.fullPath.split("#")[0] !== from.fullPath.split("#")[0]) {
    requestAnimationFrame(() => {
      const mainContent = document.getElementById("main-content");
      if (mainContent) {
        const scrollContainer = mainContent.querySelector(".n-scrollbar-container");
        if (scrollContainer) scrollContainer.scrollTop = 0;
      }
    });
  }
});

export default router;
