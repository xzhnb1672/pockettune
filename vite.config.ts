import vue from "@vitejs/plugin-vue";
import { defineConfig, type Plugin } from "vite";
import { resolve } from "path";
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import type { ServerResponse } from "node:http";

/**
 * 解析应用版本号，构建时注入为 __APP_VERSION__
 *
 * Android 安装包的真实版本以 android/app/build.gradle 的 versionName 为准，
 * 优先读取它可以避免 package.json 与打包版本不同步时界面显示错误；
 * 非 Android 构建（或文件缺失）时回退到 package.json。
 */
const resolveAppVersion = (): string => {
  try {
    const gradle = readFileSync(resolve(__dirname, "android/app/build.gradle"), "utf-8");
    const matched = gradle.match(/versionName\s+["']([^"']+)["']/);
    if (matched?.[1]) return matched[1];
  } catch {
    // 没有 Android 工程时忽略，回退 package.json
  }
  try {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, "package.json"), "utf-8")) as {
      version?: string;
    };
    return pkg.version || "0.0.0";
  } catch {
    return "0.0.0";
  }
};

/**
 * 把 fetch 的响应流转发给浏览器，吞掉客户端提前断开导致的流错误
 * @param upstream 上游响应
 * @param res 本地响应
 */
const pipeUpstreamBody = (upstream: Response, res: ServerResponse): void => {
  if (!upstream.body) {
    res.end();
    return;
  }
  const stream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
  stream.on("error", () => {
    if (!res.writableEnded) res.end();
  });
  res.on("close", () => stream.destroy());
  stream.pipe(res);
};
import AutoImport from "unplugin-auto-import/vite";
import { NaiveUiResolver } from "unplugin-vue-components/resolvers";
import Components from "unplugin-vue-components/vite";
import wasm from "vite-plugin-wasm";

/**
 * 开发预览用音频代理：同源转发第三方音频，支持 Range。
 * 解决 WebAudio 分析频谱时对方 CDN 无 CORS 头导致的播放失败。
 */
const devAudioProxy = (): Plugin => ({
  name: "splayer-dev-audio-proxy",
  configureServer(server) {
    server.middlewares.use("/devproxy/audio", async (req, res) => {
      try {
        const raw = (req.url || "").replace(/^\/+/, "");
        const target = decodeURIComponent(raw);
        if (!/^https?:\/\//i.test(target)) {
          res.statusCode = 400;
          res.end("bad audio url");
          return;
        }
        const headers: Record<string, string> = {
          "user-agent": "Mozilla/5.0",
          referer: "https://www.kuwo.cn/",
        };
        if (req.headers.range) headers.range = String(req.headers.range);
        const upstream = await fetch(target, { headers, redirect: "follow" });
        res.statusCode = upstream.status;
        for (const key of [
          "content-type",
          "content-length",
          "content-range",
          "accept-ranges",
          "cache-control",
          "etag",
          "last-modified",
        ]) {
          const value = upstream.headers.get(key);
          if (value) res.setHeader(key, value);
        }
        res.setHeader("Access-Control-Allow-Origin", "*");
        pipeUpstreamBody(upstream, res);
      } catch (error) {
        res.statusCode = 502;
        res.end(`audio proxy failed: ${String(error)}`);
      }
    });
  },
});

/**
 * 开发预览用插件网络代理：把音源插件的任意 HTTP 请求转发到目标站点。
 * 浏览器里插件直接请求第三方接口会被 CORS 拦截，这里统一走同源。
 */
/**
 * 判断目标是否指向本机或私网，防止 dev 代理被当作 SSRF 跳板
 * @param url 目标地址
 * @returns 是否为内网地址
 */
const isPrivateTarget = (url: URL): boolean => {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (["localhost", "0.0.0.0", "::1"].includes(host)) return true;
  return (
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
};

const devPluginProxy = (): Plugin => ({
  name: "splayer-dev-plugin-proxy",
  configureServer(server) {
    server.middlewares.use("/devproxy/plugin", async (req, res) => {
      try {
        const raw = (req.url || "").replace(/^\/+/, "");
        const target = decodeURIComponent(raw);
        if (!/^https?:\/\//i.test(target)) {
          res.statusCode = 400;
          res.end("bad plugin url");
          return;
        }
        // 只允许同源页面的插件发起请求，避免 dev server 变成跨站可读的开放代理
        const fetchSite = String(req.headers["sec-fetch-site"] ?? "");
        if (fetchSite && !["same-origin", "same-site", "none"].includes(fetchSite)) {
          res.statusCode = 403;
          res.end("cross-site plugin request blocked");
          return;
        }
        const parsed = new URL(target);
        if (isPrivateTarget(parsed) || parsed.host === String(req.headers.host ?? "")) {
          res.statusCode = 403;
          res.end("private target blocked");
          return;
        }
        const headers: Record<string, string> = {};
        const skip = new Set([
          "host",
          "origin",
          "referer",
          "connection",
          "content-length",
          "accept-encoding",
          "cookie",
          "authorization",
        ]);
        for (const [key, value] of Object.entries(req.headers)) {
          if (typeof value === "string" && !skip.has(key.toLowerCase())) {
            headers[key] = value;
          }
        }
        // 让 Node fetch 返回未压缩内容，否则会解压 body 却沿用压缩后的 content-length
        headers["accept-encoding"] = "identity";
        const method = (req.method || "GET").toUpperCase();
        let body: Buffer | undefined;
        if (method !== "GET" && method !== "HEAD") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          if (chunks.length) body = Buffer.concat(chunks);
        }
        const upstream = await fetch(target, {
          method,
          headers,
          body: body as BodyInit | undefined,
          redirect: "follow",
        });
        res.statusCode = upstream.status;
        for (const key of [
          "content-type",
          "content-length",
          "content-range",
          "accept-ranges",
          "cache-control",
          "etag",
          "last-modified",
          "content-disposition",
          "location",
        ]) {
          const value = upstream.headers.get(key);
          if (value) res.setHeader(key, value);
        }
        // 把重定向后的最终地址回传给插件，保持与 CapacitorHttp 的 response.url 语义一致
        res.setHeader("x-splayer-final-url", encodeURIComponent(upstream.url));
        res.setHeader("Access-Control-Allow-Origin", "*");
        pipeUpstreamBody(upstream, res);
      } catch (error) {
        res.statusCode = 502;
        res.end(`plugin proxy failed: ${String(error)}`);
      }
    });
  },
});

export default defineConfig({
  base: "./",
  publicDir: resolve(__dirname, "public"),
  define: {
    // 界面版本号的唯一来源，见 resolveAppVersion 注释
    __APP_VERSION__: JSON.stringify(resolveAppVersion()),
  },
  plugins: [
    vue(),
    AutoImport({
      imports: [
        "vue",
        "vue-router",
        "@vueuse/core",
        {
          "naive-ui": ["useDialog", "useMessage", "useNotification", "useLoadingBar"],
        },
      ],
      eslintrc: {
        enabled: true,
        filepath: "./auto-eslint.mjs",
      },
    }),
    Components({
      resolvers: [NaiveUiResolver()],
    }),
    wasm(),
    devAudioProxy(),
    devPluginProxy(),
  ],
  resolve: {
    alias: {
      "@": resolve(__dirname, "src/"),
      "@emi": resolve(__dirname, "native/external-media-integration"),
      "@shared": resolve(__dirname, "src/types/shared"),
      "@opencc": resolve(__dirname, "native/ferrous-opencc-wasm/pkg"),
      "@native": resolve(__dirname, "native"),
    },
  },
  // 本地 Web 预览：把开发环境的 /api/netease 代理到内置网易云 API 服务
  server: {
    host: "127.0.0.1",
    port: 14558,
    proxy: {
      "/api/netease": {
        target: "http://127.0.0.1:1145",
        changeOrigin: true,
      },
      // QQ 音乐登录 / 我喜欢（服务端 Cookie 会话）
      "/api/qqmusic": {
        target: "http://127.0.0.1:1145",
        changeOrigin: true,
      },
      // 酷狗登录 / 我喜欢（服务端 Cookie 会话）
      "/api/kugou": {
        target: "http://127.0.0.1:1145",
        changeOrigin: true,
      },
      // 第三方平台搜索（仅 Web 开发预览使用，安卓原生走 CapacitorHttp）
      "/devproxy/qq-c": {
        target: "https://c.y.qq.com",
        changeOrigin: true,
        headers: { referer: "https://y.qq.com/" },
        rewrite: (path) => path.replace(/^\/devproxy\/qq-c/, ""),
      },
      "/devproxy/qq-u": {
        target: "https://u.y.qq.com",
        changeOrigin: true,
        headers: { referer: "https://y.qq.com/" },
        rewrite: (path) => path.replace(/^\/devproxy\/qq-u/, ""),
      },
      "/devproxy/kg-mobile": {
        target: "http://mobilecdn.kugou.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/devproxy\/kg-mobile/, ""),
      },
      "/devproxy/kg-krcs": {
        target: "https://krcs.kugou.com",
        changeOrigin: true,
        headers: { "user-agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36" },
        rewrite: (path) => path.replace(/^\/devproxy\/kg-krcs/, ""),
      },
      "/devproxy/kg-lyrics": {
        target: "https://lyrics.kugou.com",
        changeOrigin: true,
        headers: { "user-agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36" },
        rewrite: (path) => path.replace(/^\/devproxy\/kg-lyrics/, ""),
      },
      "/devproxy/kg-tracker": {
        target: "https://trackercdn.kugou.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/devproxy\/kg-tracker/, ""),
      },
      "/devproxy/kg-m": {
        target: "https://m.kugou.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/devproxy\/kg-m/, ""),
      },
      "/devproxy/kuwo-search": {
        target: "https://search.kuwo.cn",
        changeOrigin: true,
        headers: { "user-agent": "Dart/2.19 (dart:io)" },
        rewrite: (path) => path.replace(/^\/devproxy\/kuwo-search/, ""),
      },
      "/devproxy/kuwo-anti": {
        target: "https://antiserver.kuwo.cn",
        changeOrigin: true,
        headers: { "user-agent": "okhttp/3.10.0" },
        rewrite: (path) => path.replace(/^\/devproxy\/kuwo-anti/, ""),
      },
      "/devproxy/qq-img": {
        target: "https://y.gtimg.cn",
        changeOrigin: true,
        headers: { referer: "https://y.qq.com/" },
        configure: (proxy) => {
          proxy.on("proxyRes", (proxyRes) => {
            proxyRes.headers["access-control-allow-origin"] = "*";
          });
        },
        rewrite: (path) => path.replace(/^\/devproxy\/qq-img/, ""),
      },
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        silenceDeprecations: ["legacy-js-api"],
      },
    },
  },
  build: {
    outDir: "dist/capacitor",
    sourcemap: false,
    minify: "terser",
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
      },
      external: ["external-media-integration.node"],
      output: {
        manualChunks: {
          stores: ["src/stores/data.ts", "src/stores/index.ts"],
        },
      },
    },
    terserOptions: {
      compress: {
        pure_funcs: ["console.log"],
      },
    },
  },
});
