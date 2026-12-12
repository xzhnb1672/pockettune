import { Buffer } from "buffer";
import md5 from "md5";
import { pluginRequest } from "./request";
import type {
  PluginAction,
  PluginEventHandler,
  PluginManifest,
  PluginQuality,
  PluginSettingDefinition,
  PluginSettingOption,
  PluginSettingType,
  PluginSourceCapability,
} from "@/types/plugin";

/** 宿主支持的 API 级别 */
export const HOST_API_LEVEL = 2;

const ACTION_NAMES: PluginAction[] = ["musicUrl", "musicSearch", "musicLyric", "musicPic"];
const ACTION_SET = new Set<string>(ACTION_NAMES);
const QUALITY_SET = new Set<string>(["lq", "sq", "hq", "lossless", "hi-res"]);

/** 已加载插件运行时 */
export interface PluginRuntime {
  manifest: PluginManifest;
  sources: Record<string, PluginSourceCapability>;
  settings: PluginSettingDefinition[];
  settingsValues: Record<string, unknown>;
  warning?: string;
  hasAction: (source: string, action: PluginAction) => boolean;
  invoke: (action: PluginAction, payload: unknown) => Promise<unknown>;
  updateSettings: (values: Record<string, unknown>) => void;
  dispose: () => void;
}

/** 插件运行时创建参数 */
export interface CreatePluginRuntimeOptions {
  manifest: PluginManifest;
  source: string;
  settingsValues: Record<string, unknown>;
  onRegister?: (runtime: PluginRuntime) => void;
}

/**
 * 规范化插件声明的音源能力
 * @param sourceKey 音源标识
 * @param value 原始声明
 * @returns 可用的能力声明
 */
const normalizeSourceCapability = (
  sourceKey: string,
  value: unknown,
): PluginSourceCapability | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const actions = Array.isArray(raw.actions)
    ? raw.actions.filter((action): action is PluginAction => ACTION_SET.has(String(action)))
    : [];
  const qualities = Array.isArray(raw.qualities)
    ? raw.qualities.filter((quality): quality is PluginQuality => QUALITY_SET.has(String(quality)))
    : undefined;
  return {
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : sourceKey,
    actions,
    ...(qualities?.length ? { qualities } : {}),
  };
};

/**
 * 规范化配置项类型
 * @param value 原始类型
 * @returns 宿主支持的配置项类型
 */
const normalizeSettingType = (value: unknown): PluginSettingType => {
  const type = String(value ?? "").trim();
  if (type === "switch" || type === "boolean") return "switch";
  if (type === "number" || type === "input-number" || type === "integer") return "number";
  if (type === "select") return "select";
  return "text";
};

/**
 * 规范化下拉选项
 * @param value 原始选项
 * @returns 下拉选项列表
 */
const normalizeOptions = (value: unknown): PluginSettingOption[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const options = value
    .map((item) => {
      if (typeof item === "string") return { label: item, value: item };
      if (!item || typeof item !== "object") return null;
      const raw = item as Record<string, unknown>;
      const optionValue = String(raw.value ?? raw.label ?? "");
      if (!optionValue) return null;
      return {
        label: String(raw.label ?? optionValue),
        value: optionValue,
      };
    })
    .filter((item): item is PluginSettingOption => item !== null);
  return options.length ? options : undefined;
};

/**
 * 规范化单个配置项
 * @param value 原始配置项
 * @param index 配置项序号
 * @returns 配置项定义
 */
const normalizeSetting = (value: unknown): PluginSettingDefinition | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const key = String(raw.key ?? "").trim();
  if (!key) return null;

  const type = normalizeSettingType(raw.type);
  const label = String(raw.label ?? raw.name ?? key);
  const setting: PluginSettingDefinition = { key, type, label };

  if (typeof raw.description === "string") setting.description = raw.description;
  if (typeof raw.placeholder === "string") setting.placeholder = raw.placeholder;
  if (Number.isFinite(Number(raw.min))) setting.min = Number(raw.min);
  if (Number.isFinite(Number(raw.max))) setting.max = Number(raw.max);

  const options = normalizeOptions(raw.options);
  if (options && type === "select") setting.options = options;

  if (type === "switch") {
    setting.default = raw.default === true;
  } else if (type === "number") {
    const defaultValue = Number(raw.default ?? 0);
    setting.default = Number.isFinite(defaultValue) ? defaultValue : 0;
  } else {
    const defaultValue = raw.default === undefined || raw.default === null ? "" : raw.default;
    setting.default = String(defaultValue);
  }

  return setting;
};

/**
 * 格式化脚本异常
 * @param error 原始异常
 * @returns 可读错误
 */
const formatScriptError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof SyntaxError) return `脚本语法错误：${message}`;
  return `脚本执行异常：${message}`;
};

/**
 * 执行插件脚本并创建运行时
 * @param options 运行时参数
 * @returns 插件运行时
 */
export const createPluginRuntime = (options: CreatePluginRuntimeOptions): PluginRuntime => {
  const { manifest, source, settingsValues } = options;
  const pluginId = manifest.id;
  const sources: Record<string, PluginSourceCapability> = {};
  const handlers = new Map<PluginAction, PluginEventHandler>();
  const settingChangeHandlers = new Map<string, ((value: unknown) => void)[]>();
  const values: Record<string, unknown> = { ...settingsValues };
  let settings: PluginSettingDefinition[] = [];
  let registered = false;
  let disposed = false;
  let warning: string | undefined;

  const prefix = `[plugin:${pluginId}]`;

  const log = (level: "debug" | "info" | "warn" | "error", ...args: unknown[]) => {
    if (level === "debug") {
      console.debug(prefix, ...args);
      return;
    }
    console[level](prefix, ...args);
  };

  const runtime: PluginRuntime = {
    manifest,
    sources,
    get settings() {
      return settings;
    },
    get settingsValues() {
      return values;
    },
    get warning() {
      return warning;
    },
    hasAction(sourceKey: string, action: PluginAction) {
      return sources[sourceKey]?.actions.includes(action) ?? false;
    },
    async invoke(action: PluginAction, payload: unknown) {
      if (disposed) throw new Error("插件已卸载");
      const handler = handlers.get(action);
      if (!handler) throw new Error(`插件未注册 ${action} 处理器`);
      if (!registered) throw new Error("插件尚未完成注册");
      return handler(payload);
    },
    updateSettings(nextValues: Record<string, unknown>) {
      for (const [key, value] of Object.entries(nextValues)) {
        values[key] = value;
        const callbacks = settingChangeHandlers.get(key);
        if (!callbacks) continue;
        for (const callback of callbacks) {
          try {
            callback(value);
          } catch (error) {
            log("warn", `配置回调执行失败 (${key})`, error);
          }
        }
      }
    },
    dispose() {
      disposed = true;
      handlers.clear();
      settingChangeHandlers.clear();
    },
  };

  const splayer = {
    pluginId,
    apiLevel: HOST_API_LEVEL,
    locale: "zh-CN",
    appVersion: "android",
    register(args: {
      sources?: Record<string, unknown>;
      settings?: unknown[];
      events?: unknown;
      controls?: unknown;
      menus?: unknown;
    }) {
      if (args?.sources && typeof args.sources === "object") {
        for (const [sourceKey, value] of Object.entries(args.sources)) {
          const capability = normalizeSourceCapability(sourceKey, value);
          if (capability) sources[sourceKey] = capability;
        }
      }
      if (Array.isArray(args?.settings)) {
        settings = args.settings
          .map((item) => normalizeSetting(item))
          .filter((item): item is PluginSettingDefinition => item !== null);
        for (const item of settings) {
          if (!Object.prototype.hasOwnProperty.call(values, item.key)) {
            values[item.key] = item.default;
          }
        }
      }
      if (Object.keys(sources).length > 0) registered = true;
      options.onRegister?.(runtime);
    },
    on(action: PluginAction, handler: PluginEventHandler) {
      if (!ACTION_SET.has(action)) throw new Error(`不支持的动作：${String(action)}`);
      if (typeof handler !== "function") throw new Error(`动作 ${action} 的处理器不是函数`);
      handlers.set(action, handler);
    },
    request: pluginRequest,
    getSetting<T = unknown>(key: string): T | undefined {
      if (Object.prototype.hasOwnProperty.call(values, key) && values[key] !== undefined) {
        return values[key] as T;
      }
      const definition = settings.find((item) => item.key === key);
      return definition?.default as T | undefined;
    },
    onSettingChange(key: string, handler: (value: unknown) => void) {
      if (typeof key !== "string" || typeof handler !== "function") return;
      const callbacks = settingChangeHandlers.get(key) ?? [];
      callbacks.push(handler);
      settingChangeHandlers.set(key, callbacks);
    },
    log: {
      debug: (...args: unknown[]) => log("debug", ...args),
      info: (...args: unknown[]) => log("info", ...args),
      warn: (...args: unknown[]) => log("warn", ...args),
      error: (...args: unknown[]) => log("error", ...args),
    },
    utils: {
      crypto: {
        md5: (data: string | Uint8Array | ArrayBuffer | number[]): string => {
          if (data instanceof ArrayBuffer) return md5(new Uint8Array(data));
          return md5(data);
        },
      },
    },
  };

  if (manifest.apiLevel > HOST_API_LEVEL) {
    throw new Error(`插件要求 API Level ${manifest.apiLevel}，当前宿主仅支持 ${HOST_API_LEVEL}`);
  }
  if (manifest.type && manifest.type !== "source") {
    throw new Error(`仅支持 type=source 的音源插件，当前为 ${manifest.type}`);
  }

  try {
    // 桌面端音源常用 Buffer 处理加密/二进制数据，浏览器环境需要显式注入
    const run = new Function("splayer", "Buffer", source);
    run(splayer, Buffer);
  } catch (error) {
    const message = formatScriptError(error);
    if (!registered) {
      throw new Error(message);
    }
    warning = message;
    log("warn", `${message}（已保留已注册的音源）`);
  }

  if (!registered) {
    throw new Error("插件未调用 splayer.register 注册任何音源");
  }
  if (Object.keys(sources).length === 0) {
    throw new Error("插件注册的 sources 为空");
  }

  return runtime;
};
