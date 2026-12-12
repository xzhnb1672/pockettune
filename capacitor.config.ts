/// <reference types="@capacitor/status-bar" />

import type { CapacitorConfig } from "@capacitor/cli";

type AndroidCapacitorConfig = CapacitorConfig & {
  /**
   * Project-level marker for Android WebView blur requirements.
   * Capacitor does not consume this key directly. Keep AndroidManifest.xml
   * synchronized with android:hardwareAccelerated="true" after `npx cap add android`.
   */
  androidHardwareAcceleration?: boolean;
};

const config: AndroidCapacitorConfig = {
  appId: "io.github.xzhnb1672.pockettune",
  appName: "随身听",
  webDir: "dist/capacitor",
  backgroundColor: "#00000000",
  loggingBehavior: "debug",
  initialFocus: true,
  android: {
    backgroundColor: "#00000000",
    allowMixedContent: true,
    webContentsDebuggingEnabled: false,
    initialFocus: true,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    StatusBar: {
      overlaysWebView: true,
      style: "LIGHT",
      backgroundColor: "#00000000",
    },
  },
  androidHardwareAcceleration: true,
};

export default config;
