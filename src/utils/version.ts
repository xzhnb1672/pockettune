import packageJson from "@/../package.json";

/**
 * 应用版本号（界面显示的唯一来源）。
 *
 * 正常构建时由 vite.config.ts 注入 __APP_VERSION__（Android 取 build.gradle 的 versionName，
 * 其余环境回退 package.json）；未注入时（例如修改配置后尚未重启的 dev server）回退 package.json，
 * 避免直接引用未定义全局变量导致模块报错。
 */
const APP_VERSION: string =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : packageJson.version;

/** 是否为 Nightly 构建 */
export const isNightly = APP_VERSION.includes("-nightly");

/** 获取显示用版本号 */
export const getDisplayVersion = () => {
  if (isNightly) {
    // 版本号格式: x.y.z-nightly.yyyymmdd.hash
    // 提取 hash: a3f9c2d
    const parts = APP_VERSION.split(".");
    return parts[parts.length - 1];
  }
  return `v${APP_VERSION}`;
};

/** 获取完整版本号 */
export const getFullVersion = () => APP_VERSION;