import { QualityType } from "@/types/main";
import type { PluginQuality } from "@/types/plugin";

const PLUGIN_QUALITY_SET = new Set<string>(["lq", "sq", "hq", "lossless", "hi-res"]);

/**
 * 把应用音质档位转成插件音质
 * @param level 应用音质
 * @returns 插件音质
 */
export const toPluginQuality = (level?: string): PluginQuality => {
  if (level === "standard") return "lq";
  if (level === "higher") return "sq";
  if (level === "lossless") return "lossless";
  if (level === "hires" || level === "jymaster" || level === "sky" || level === "jyeffect") {
    return "hi-res";
  }
  if (level === "dolby") return "hi-res";
  return "hq";
};

/**
 * 根据地址推断音质
 * @param url 播放地址
 * @returns 应用音质
 */
const qualityFromUrl = (url?: string): QualityType | undefined => {
  if (!url) return undefined;
  if (/\.(flac|wav|ape|alac)(\?|$)/i.test(url)) return QualityType.SQ;
  return undefined;
};

/**
 * 把插件音质转成应用音质
 * @param quality 插件返回的音质
 * @param url 播放地址
 * @returns 应用音质
 */
export const toAppQuality = (quality?: string, url?: string): QualityType | undefined => {
  const normalized = String(quality ?? "")
    .trim()
    .toLowerCase();
  if (PLUGIN_QUALITY_SET.has(normalized)) {
    if (normalized === "lq") return QualityType.LQ;
    if (normalized === "sq") return QualityType.MQ;
    if (normalized === "hq") return QualityType.HQ;
    if (normalized === "lossless") return QualityType.SQ;
    return QualityType.HiRes;
  }
  if (/(lossless|flac|ape|wav|alac)/.test(normalized)) return QualityType.SQ;
  if (/^(\d+k|hq|320k)/.test(normalized)) return QualityType.HQ;
  if (/(hi-?res|hires|master|jymaster)/.test(normalized)) return QualityType.HiRes;
  if (/dolby/.test(normalized)) return QualityType.Dolby;
  return qualityFromUrl(url);
};
