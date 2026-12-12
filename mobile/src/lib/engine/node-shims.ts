/**
 * 浏览器 / WebView 环境下的 Node 内置模块最小垫片。
 *
 * 服务端代码（server/）原本依赖 node:fs / node:path / node:url / node:crypto；
 * 「本机模式」下这些 Node 能力不存在，这里给出刚好够用的实现，
 * 让同一份后端代码（可见性引擎、提示词、回合引擎）原样跑在 App 内。
 */

/* ------------------------------ node:fs ------------------------------ */

export function existsSync(_path: string): boolean {
  return false;
}

export function mkdirSync(_path: string, _options?: unknown): void {
  /* 本机模式下数据存在 IndexedDB，不需要目录 */
}

export function readFileSync(_path: string, _options?: unknown): string {
  throw new Error('本机模式下不支持读取文件系统');
}

export function writeFileSync(_path: string, _data: unknown, _options?: unknown): void {
  throw new Error('本机模式下不支持写入文件系统');
}

/* ----------------------------- node:path ----------------------------- */

function normalizeParts(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length > 0 && out[out.length - 1] !== '..') out.pop();
      else out.push('..');
      continue;
    }
    out.push(part);
  }
  return out;
}

export function join(...parts: string[]): string {
  const joined = parts.filter(Boolean).join('/').replace(/\/+/g, '/');
  return normalizeParts(joined.split('/')).join('/') || '/';
}

export function resolve(...parts: string[]): string {
  const merged = parts.filter(Boolean).join('/');
  const trimmed = merged.replace(/^\/+/, '');
  return '/' + normalizeParts(trimmed.split('/')).join('/');
}

export function dirname(path: string): string {
  const normalized = path.replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  if (index <= 0) return '/';
  return normalized.slice(0, index);
}

export function basename(path: string): string {
  const normalized = path.replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  return index === -1 ? normalized : normalized.slice(index + 1);
}

/* ------------------------------ node:url ----------------------------- */

export function fileURLToPath(url: string | URL): string {
  const value = typeof url === 'string' ? url : url.href;
  try {
    return decodeURIComponent(new URL(value).pathname) || '/';
  } catch {
    return '/';
  }
}

/* ----------------------------- node:crypto --------------------------- */

/** 生成 UUID v4；旧 WebView 没有 crypto.randomUUID 时手写。 */
export function randomUUID(): string {
  const source = globalThis.crypto;
  if (source && typeof source.randomUUID === 'function') return source.randomUUID();
  const bytes = new Uint8Array(16);
  if (source?.getRandomValues) source.getRandomValues(bytes);
  else for (let index = 0; index < 16; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/* -------------------------- 全局 process 垫片 ------------------------- */

let processInstalled = false;

/**
 * server/config.ts 在模块求值时就读取 process.env，因此必须在
 * 动态 import 服务端模块之前调用本函数。
 */
export function installProcessShim(): void {
  if (processInstalled) return;
  processInstalled = true;
  const target = globalThis as unknown as { process?: Record<string, unknown> };
  if (target.process && typeof target.process.env === 'object') return;
  target.process = {
    env: {},
    argv: ['node', 'local'],
    platform: 'android',
    versions: {},
    cwd: () => '/',
    nextTick: (callback: (...args: unknown[]) => void, ...args: unknown[]) => {
      queueMicrotask(() => callback(...args));
    },
  };
}
