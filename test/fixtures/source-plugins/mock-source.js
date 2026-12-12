/**
 * @name        Mock Source
 * @id          dev.splayer.mock-source
 * @version     1.0.0
 * @description 最小的占位音源插件，用于验证安卓端插件导入/启用/解析链路
 * @author      SPlayer
 * @type        source
 * @grant       network
 * @apiLevel    2
 */

splayer.register({
  sources: {
    wy: {
      name: "Mock 音源",
      actions: ["musicUrl", "musicSearch"],
      qualities: ["lq", "sq", "hq", "lossless", "hi-res"],
    },
    tx: {
      name: "Mock 音源",
      actions: ["musicUrl", "musicSearch"],
      qualities: ["lq", "sq", "hq", "lossless", "hi-res"],
    },
    kg: {
      name: "Mock 音源",
      actions: ["musicUrl", "musicSearch"],
      qualities: ["lq", "sq", "hq", "lossless", "hi-res"],
    },
  },
  settings: [
    {
      key: "demoSwitch",
      type: "switch",
      label: "演示开关",
      default: true,
      description: "仅用于验证配置表单与持久化",
    },
    {
      key: "demoText",
      type: "text",
      label: "演示文本",
      default: "",
      placeholder: "可留空",
      description: "仅用于验证文本配置",
    },
  ],
});

splayer.on("musicUrl", async (req) => {
  splayer.log.info(`[mock] resolve ${req.source} ${req.musicInfo?.name}`);
  // 公开可访问的测试音频，仅用于验证链路，不代表真实音源
  return {
    url: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3",
    quality: req.quality || "hq",
    expire: Date.now() + 3600_000,
  };
});

splayer.on("musicSearch", async (req) => {
  splayer.log.info(`[mock] search ${req.source} ${req.keyword}`);
  return {
    items: [
      {
        id: `mock-${Date.now()}`,
        name: `${req.keyword || "Mock"} (mock)`,
        artists: ["Mock Artist"],
        durationMs: 180000,
        source: req.source,
      },
    ],
    total: 1,
    hasMore: false,
  };
});
