/**
 * 本机模式引擎：把整个服务端（server/）搬进 App 内运行。
 *
 * 做法：
 * - SQLite 用 sql.js（WASM）跑在 WebView 里，数据落 IndexedDB；
 * - express / node:sqlite 等 Node 依赖由本地垫片提供；
 * - server/routes.ts、engine/、prompts/ 原样复用，行为与桌面端一致；
 * - SSE 改成进程内事件流，前端代码无感知。
 */
import {
  DatabaseSync,
  getDatabase,
  initSqlite,
  saveDatabaseBytes,
  setDirtyHandler,
} from './sqlite-shim';
import { createRequest, createResponse, type AppInstance } from './express-shim';
import { installProcessShim } from './node-shims';

export { DatabaseSync, installProcessShim };

let app: AppInstance | null = null;
let initPromise: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let initialized = false;

/** 启动本机引擎（幂等）。App 启动时调用一次，完成前不要渲染业务界面。 */
export function initLocalEngine(): Promise<void> {
  initPromise ??= bootstrap();
  return initPromise;
}

export function isLocalEngineReady(): boolean {
  return initialized;
}

async function bootstrap(): Promise<void> {
  installProcessShim();

  // sql.js 的 inline 版本把 wasm 以 base64 内联在 JS 里，
  // 不需要额外资源文件，也不会被 CapacitorHttp 拦截。
  const sqlJsModule = (await import('sql.js/dist/sql-wasm-inline.js')) as {
    default: (config?: Record<string, unknown>) => Promise<{
      Database: new (data?: Uint8Array) => import('sql.js').Database;
    }>;
  };
  await initSqlite(sqlJsModule.default);
  setDirtyHandler(scheduleSave);

  // 这些模块在 import 时会访问 process.env / 创建数据库，必须在垫片就绪后动态加载。
  const expressModule = (await import('express')) as unknown as {
    default: () => AppInstance;
  };
  const { errorMiddleware } = await import('../../../../server/lib/http');
  const { api } = await import('../../../../server/routes');
  const { providers } = await import('../../../../server/db');

  const created = expressModule.default();
  created.use(created.json({ limit: '4mb' }));
  created.use('/api', api);
  created.use(errorMiddleware);
  app = created;

  // 自动化测试用模拟渠道：仅显式带 ?mock=1 时创建，普通启动保持干净。
  const mock = new URLSearchParams(location.search).get('mock') === '1';
  if (mock) providers.ensureTestMock();
  else providers.removeLegacyMockProviders();

  // 页面隐藏/切后台时立即落盘，避免丢数据。
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushSave();
  });
  window.addEventListener('pagehide', () => void flushSave());

  await flushSave();
  initialized = true;
}

/* ------------------------------ 持久化 ------------------------------ */

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void flushSave();
  }, 350);
}

/** 立即把内存数据库写入 IndexedDB。 */
export async function flushSave(): Promise<void> {
  try {
    const bytes = getDatabase().export();
    await saveDatabaseBytes(bytes);
  } catch (error) {
    console.error('[local engine] 保存数据库失败', error);
  }
}

/* ------------------------------ 请求分发 ----------------------------- */

const init = () => {
  if (!app) throw new Error('本地引擎尚未初始化');
  return app;
};

/** 本地模式下的 API 调用：直接走进程内路由，不经过 HTTP。 */
export async function localDispatch(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<{ status: number; raw: string | undefined }> {
  const instance = init();
  const url = path.startsWith('/api') ? path : `/api${path}`;
  const req = createRequest(method, url, body);
  const res = createResponse();
  void instance.handle(req, res);
  return res.done;
}

/* ------------------------------ 本地 SSE ----------------------------- */

interface StreamListener {
  (event: { data: string }): void;
}

/** 与浏览器 EventSource 接口兼容的最小实现。 */
export class LocalEventSource {
  onopen: (() => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onmessage: StreamListener | null = null;

  private listeners = new Map<string, Set<StreamListener>>();
  private buffer = '';
  private closed = false;
  private opened = false;
  private closeHandler: (() => void) | null = null;

  onClientClose(handler: () => void): void {
    this.closeHandler = handler;
  }

  addEventListener(type: string, listener: StreamListener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: StreamListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.closeHandler?.();
  }

  feed(chunk: string): void {
    if (this.closed) return;
    this.buffer += chunk;
    let index = this.buffer.indexOf('\n\n');
    while (index !== -1) {
      const frame = this.buffer.slice(0, index);
      this.buffer = this.buffer.slice(index + 2);
      this.handleFrame(frame);
      index = this.buffer.indexOf('\n\n');
    }
  }

  fail(): void {
    if (this.closed) return;
    this.onerror?.(new Error('本地事件流已关闭'));
  }

  private handleFrame(frame: string): void {
    let eventName = 'message';
    let data = '';
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) {
        const value = line.slice(5).trimStart();
        data = data ? `${data}\n${value}` : value;
      }
    }
    if (eventName === 'ready') {
      if (!this.opened) {
        this.opened = true;
        this.onopen?.();
      }
      return;
    }
    if (eventName === 'ping') return;
    if (eventName === 'message') {
      for (const listener of this.listeners.get('message') ?? []) listener({ data });
      this.onmessage?.({ data });
    }
  }
}

/** 本地模式下的 SSE 订阅：走进程内广播，不经过网络。 */
export function openLocalEventStream(sessionId: string): LocalEventSource {
  const source = new LocalEventSource();
  if (!app) {
    queueMicrotask(() => source.fail());
    return source;
  }
  const req = createRequest('GET', `/api/sessions/${encodeURIComponent(sessionId)}/events`);
  const res = createResponse();
  res.setChunkSink((chunk) => source.feed(chunk));
  res.setEndSink(() => source.fail());
  source.onClientClose(() => req.emitClose());
  void app.handle(req, res);
  return source;
}
