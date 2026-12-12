/**
 * 会话持久化存储 —— 服务端实现
 *
 * Android 内嵌 Node 进程随 App 退出而销毁，内存里的 Map 会话会一并丢失。
 * 本模块把“账号会话”以 JSON 落盘到 App 私有可写目录，Node 服务启动时再读回内存，
 * 使 QQ 音乐 / 酷狗的登录态能够跨 App 重启保存。
 *
 * 设计要点：
 * - 目录优先级：process.env.SP_DATA_DIR → process.cwd() → os.tmpdir()，均落到
 *   `<base>/splayer-sessions/` 子目录，避免污染工作目录。
 * - 每个会话一个文件，文件权限尽量 600（目录 700），仅当前 App 用户可读写。
 * - 读写失败只记录错误类型，绝不打印 Cookie / token / 文件内容。
 */
// 注意：Android 内置的是 Node 12，`require("fs/promises")` 在 Node 12 不可用，
// 必须从 `fs` 上取 `.promises`，否则内嵌 API 启动即崩、首页推荐全部为空。
import { promises as fsPromises } from "fs";
import os from "os";
import path from "path";

const { mkdir, readFile, readdir, unlink, writeFile } = fsPromises;

/** 会话文件存放目录（模块加载时确定，供报告/排查使用） */
const resolveSessionDir = (): string => {
  const candidates = [process.env["SP_DATA_DIR"], process.cwd(), os.tmpdir()];
  for (const dir of candidates) {
    const value = String(dir ?? "").trim();
    if (value) return path.join(value, "splayer-sessions");
  }
  return path.join(os.tmpdir(), "splayer-sessions");
};

export const SESSION_DIR = resolveSessionDir();

/** 落盘条目结构：savedAt 用于跨重启判断是否过期 */
export interface PersistedEntry<T> {
  id: string;
  savedAt: number;
  data: T;
}

export interface SessionStore<T> {
  /** 会话文件所在目录 */
  readonly dir: string;
  /** 写入（或覆盖）一个会话 */
  save(id: string, data: T): Promise<void>;
  /** 删除一个会话文件 */
  delete(id: string): Promise<void>;
  /** 读取所有未过期会话，顺带清理过期文件 */
  loadAll(ttlMs: number): Promise<Array<PersistedEntry<T>>>;
}

/** 会话 id 仅允许安全字符，避免路径穿越 */
const sanitizeId = (id: string): string => encodeURIComponent(String(id));

const ensureDir = async (): Promise<void> => {
  await mkdir(SESSION_DIR, { recursive: true, mode: 0o700 });
};

const fileFor = (prefix: string, id: string): string =>
  path.join(SESSION_DIR, `${prefix}-${sanitizeId(id)}.json`);

const isExpired = (savedAt: number, ttlMs: number): boolean =>
  !Number.isFinite(savedAt) || Date.now() - savedAt > ttlMs;

/**
 * 创建一个按前缀隔离的会话存储。
 * QQ / 酷狗使用不同 prefix，互不干扰。
 */
export const createSessionStore = <T>(prefix: string): SessionStore<T> => {
  const save = async (id: string, data: T): Promise<void> => {
    if (!id) return;
    try {
      await ensureDir();
      const entry: PersistedEntry<T> = { id, savedAt: Date.now(), data };
      // mode 仅对新建文件生效，已存在文件保持原权限；JSON 内容不含任何日志输出
      await writeFile(fileFor(prefix, id), JSON.stringify(entry), {
        encoding: "utf8",
        mode: 0o600,
      });
    } catch (error) {
      // 只记录错误消息（不含会话内容），持久化失败不应影响在线会话
      console.warn(`[session-store] 保存 ${prefix} 会话失败: ${(error as Error).message}`);
    }
  };

  const remove = async (id: string): Promise<void> => {
    if (!id) return;
    try {
      await unlink(fileFor(prefix, id));
    } catch (error) {
      // 文件不存在视为已删除
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn(`[session-store] 删除 ${prefix} 会话失败: ${(error as Error).message}`);
      }
    }
  };

  const loadAll = async (ttlMs: number): Promise<Array<PersistedEntry<T>>> => {
    const result: Array<PersistedEntry<T>> = [];
    let names: string[] = [];
    try {
      names = await readdir(SESSION_DIR);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn(`[session-store] 读取 ${prefix} 会话目录失败: ${(error as Error).message}`);
      }
      return result;
    }

    const filePrefix = `${prefix}-`;
    for (const name of names) {
      if (!name.startsWith(filePrefix) || !name.endsWith(".json")) continue;
      const filePath = path.join(SESSION_DIR, name);
      try {
        const raw = await readFile(filePath, "utf8");
        const entry = JSON.parse(raw) as PersistedEntry<T>;
        if (!entry || typeof entry.id !== "string" || !entry.id) {
          await unlink(filePath).catch(() => undefined);
          continue;
        }
        if (isExpired(entry.savedAt, ttlMs)) {
          await unlink(filePath).catch(() => undefined);
          continue;
        }
        result.push(entry);
      } catch (error) {
        // 损坏的文件直接清理，避免反复读失败
        console.warn(`[session-store] 解析 ${prefix} 会话文件失败: ${(error as Error).message}`);
        await unlink(filePath).catch(() => undefined);
      }
    }
    return result;
  };

  return { dir: SESSION_DIR, save, delete: remove, loadAll };
};
