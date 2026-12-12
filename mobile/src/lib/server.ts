/**
 * 传输模式与服务器连接管理。
 *
 * - local（默认）：本机离线模式——SQLite 与引擎都在 App 内，不需要电脑。
 * - server：可选进阶用法——连接局域网内的桌面实例或自建服务端。
 */

export type TransportMode = 'local' | 'server';

const MODE_KEY = 'story37.mobile.mode';
const SERVER_KEY = 'story37.mobile.server';

export function loadMode(): TransportMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'server' ? 'server' : 'local';
  } catch {
    return 'local';
  }
}

export function saveMode(mode: TransportMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* 存储不可用时忽略 */
  }
}

export function loadServer(): string | null {
  try {
    return localStorage.getItem(SERVER_KEY);
  } catch {
    return null;
  }
}

export function saveServer(url: string): void {
  try {
    localStorage.setItem(SERVER_KEY, url);
  } catch {
    /* ignore */
  }
}

export function clearServer(): void {
  try {
    localStorage.removeItem(SERVER_KEY);
  } catch {
    /* ignore */
  }
}

/** 规范化用户输入：补协议、去尾斜杠、去误粘贴的 /api 后缀。 */
export function normalizeServer(input: string): string {
  let value = input.trim();
  if (!value) throw new Error('请输入服务器地址');
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  value = value.replace(/\/+$/, '').replace(/\/api$/i, '');
  return value;
}

function timeoutSignal(ms: number): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, cancel: () => clearTimeout(timer) };
}

/** 测试服务器连通性；成功返回服务名，失败抛出可读错误。 */
export async function testServer(base: string): Promise<string> {
  const { signal, cancel } = timeoutSignal(8000);
  try {
    const res = await fetch(`${base}/api/health`, { signal });
    if (!res.ok) throw new Error(`服务器返回 ${res.status}`);
    const data = (await res.json()) as { ok?: boolean; name?: string };
    if (!data.ok) throw new Error('这个地址不是 STORY No.37 服务端');
    return data.name ?? 'story-no-37';
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('连接超时，请检查地址与网络');
    }
    throw new Error(error instanceof Error ? error.message : '无法连接服务器');
  } finally {
    cancel();
  }
}
