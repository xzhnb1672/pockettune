import type { PluginManifest, PluginManifestParseResult } from "@/types/plugin";

/** manifest 注释只在文件头部查找 */
const HEADER_SEARCH_LIMIT = 8192;

const fail = (error: string): PluginManifestParseResult => ({ ok: false, error });

/**
 * 移除文件开头的 BOM
 * @param text 插件源码
 * @returns 处理后的源码
 */
const stripBom = (text: string): string => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/**
 * 解析插件头注释中的 manifest
 * @param source 插件源码
 * @returns manifest 或可读错误
 */
export const parsePluginManifest = (source: string): PluginManifestParseResult => {
  const text = stripBom(String(source ?? ""));
  if (!text.trim()) return fail("插件内容为空");

  const headerStart = text.indexOf("/**");
  if (headerStart < 0 || headerStart > HEADER_SEARCH_LIMIT) {
    return fail("未找到插件 manifest，请在文件头部添加 /** @id ... */ 注释");
  }

  const headerEnd = text.indexOf("*/", headerStart + 3);
  if (headerEnd < 0) return fail("插件 manifest 注释未闭合");

  const header = text.slice(headerStart, headerEnd);
  const fields = new Map<string, string>();
  const fieldRe = /^\s*\*\s*@([A-Za-z][\w-]*)\s+(.+?)\s*$/gm;
  let match: RegExpExecArray | null = fieldRe.exec(header);
  while (match) {
    if (!fields.has(match[1])) fields.set(match[1], match[2].trim());
    match = fieldRe.exec(header);
  }

  const id = fields.get("id") ?? "";
  if (!id) return fail("manifest 缺少 @id");
  if (!/^[A-Za-z0-9._-]+$/.test(id)) {
    return fail("manifest 的 @id 只能包含字母、数字、点、下划线和短横线");
  }

  const name = fields.get("name") ?? id;
  const version = fields.get("version") ?? "0.0.0";
  const apiLevelText = fields.get("apiLevel") ?? "2";
  const apiLevel = Number(apiLevelText);
  if (!Number.isFinite(apiLevel) || apiLevel < 1) {
    return fail("manifest 的 @apiLevel 必须是正整数");
  }

  const grant = (fields.get("grant") ?? "")
    .split(/[,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const manifest: PluginManifest = {
    id,
    name,
    version,
    apiLevel,
    grant,
  };

  const description = fields.get("description");
  const author = fields.get("author");
  const homepage = fields.get("homepage");
  const type = fields.get("type");
  const updateUrl = fields.get("updateUrl");
  const changelog = fields.get("changelog");
  if (description) manifest.description = description;
  if (author) manifest.author = author;
  if (homepage) manifest.homepage = homepage;
  if (type) manifest.type = type;
  if (updateUrl) manifest.updateUrl = updateUrl;
  if (changelog) manifest.changelog = changelog;

  return { ok: true, manifest };
};
