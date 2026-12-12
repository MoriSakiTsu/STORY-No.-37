/**
 * express 的最小浏览器端替代实现。
 *
 * 只覆盖 server/ 实际用到的那部分语义：
 * - app.use(prefix, router) / app.use(handler) / app.use(errorHandler)
 * - Router().get/post/patch/delete
 * - req.params / req.query / req.body / req.on('close')
 * - res.json / res.status().json() / res.end() / res.setHeader / res.writeHead / res.write
 * - async handler 抛错自动进入错误中间件（与 Express 5 一致）
 *
 * 目的：让 server/routes.ts 原样复用，不重写路由与业务逻辑。
 */

export type NextFunction = (error?: unknown) => void;

export interface LocalRequest {
  method: string;
  url: string;
  path: string;
  headers: Record<string, string>;
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  body: unknown;
  /** SSE 处理器用：注册连接关闭回调。 */
  on(event: 'close', listener: () => void): void;
}

export interface LocalResponse {
  readonly headersSent: boolean;
  status(code: number): LocalResponse;
  setHeader(name: string, value: string): void;
  getHeader(name: string): string | undefined;
  json(body: unknown): void;
  send(body?: unknown): void;
  end(chunk?: string): void;
  write(chunk: string): void;
  writeHead(status: number, headers?: Record<string, string>): LocalResponse;
}

export type Request = LocalRequest;
export type Response = LocalResponse;

export type Handler = (req: LocalRequest, res: LocalResponse, next: NextFunction) => unknown;
export type ErrorHandler = (
  error: unknown,
  req: LocalRequest,
  res: LocalResponse,
  next: NextFunction,
) => void;

/* ------------------------------ 路由匹配 ------------------------------ */

interface RouteLayer {
  method: string;
  regex: RegExp;
  keys: string[];
  handler: Handler;
}

function compilePath(path: string): { regex: RegExp; keys: string[] } {
  const keys: string[] = [];
  const pattern = path.replace(/:([A-Za-z0-9_]+)/g, (_match, key: string) => {
    keys.push(key);
    return '([^/]+)';
  });
  return { regex: new RegExp(`^${pattern}/?$`), keys };
}

class RouterImpl {
  private layers: RouteLayer[] = [];

  get(path: string, handler: Handler): void {
    this.add('GET', path, handler);
  }

  post(path: string, handler: Handler): void {
    this.add('POST', path, handler);
  }

  patch(path: string, handler: Handler): void {
    this.add('PATCH', path, handler);
  }

  delete(path: string, handler: Handler): void {
    this.add('DELETE', path, handler);
  }

  private add(method: string, path: string, handler: Handler): void {
    const { regex, keys } = compilePath(path);
    this.layers.push({ method, regex, keys, handler });
  }

  /** 返回是否命中路由（命中后由 handler 负责结束响应）。 */
  async dispatch(req: LocalRequest, res: LocalResponse): Promise<boolean> {
    for (const layer of this.layers) {
      if (layer.method !== req.method) continue;
      const match = layer.regex.exec(req.path);
      if (!match) continue;
      for (let index = 0; index < layer.keys.length; index += 1) {
        const key = layer.keys[index]!;
        req.params[key] = decodeURIComponent(match[index + 1] ?? '');
      }
      await runHandler(layer.handler, req, res);
      return true;
    }
    return false;
  }
}

export function Router(): RouterImpl {
  return new RouterImpl();
}

/* ------------------------------ 请求/响应 ------------------------------ */

interface RequestInternals {
  emitClose(): void;
}

interface ResponseInternals {
  readonly state: {
    status: number;
    headers: Record<string, string>;
    body: string | undefined;
    ended: boolean;
    streaming: boolean;
  };
  setChunkSink(sink: ((chunk: string) => void) | null): void;
  setEndSink(sink: (() => void) | null): void;
  readonly done: Promise<{ status: number; raw: string | undefined }>;
}

export function createRequest(
  method: string,
  url: string,
  body: unknown = undefined,
): LocalRequest & RequestInternals {
  const [pathPart, queryPart] = url.split('?');
  const query: Record<string, string | undefined> = {};
  if (queryPart) {
    for (const [key, value] of new URLSearchParams(queryPart)) {
      if (!(key in query)) query[key] = value;
    }
  }
  const closeListeners: Array<() => void> = [];
  return {
    method: method.toUpperCase(),
    url,
    path: pathPart ?? '/',
    headers: {},
    params: {},
    query,
    body,
    on(event: 'close', listener: () => void) {
      if (event === 'close') closeListeners.push(listener);
    },
    emitClose() {
      for (const listener of closeListeners.splice(0)) listener();
    },
  };
}

export function createResponse(): LocalResponse & ResponseInternals {
  const state = {
    status: 200,
    headers: {} as Record<string, string>,
    body: undefined as string | undefined,
    ended: false,
    streaming: false,
  };
  let chunkSink: ((chunk: string) => void) | null = null;
  let endSink: (() => void) | null = null;
  let resolveDone: ((value: { status: number; raw: string | undefined }) => void) | null = null;
  const done = new Promise<{ status: number; raw: string | undefined }>((resolve) => {
    resolveDone = resolve;
  });

  const finish = (): void => {
    if (state.ended) return;
    state.ended = true;
    resolveDone?.({ status: state.status, raw: state.body });
    endSink?.();
  };

  const res: LocalResponse & ResponseInternals = {
    get headersSent() {
      return state.streaming || state.ended;
    },
    status(code: number) {
      state.status = code;
      return res;
    },
    setHeader(name: string, value: string) {
      state.headers[name] = value;
    },
    getHeader(name: string) {
      return state.headers[name];
    },
    json(body: unknown) {
      state.headers['Content-Type'] ??= 'application/json; charset=utf-8';
      state.body = JSON.stringify(body);
      finish();
    },
    send(body?: unknown) {
      state.body = typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body);
      finish();
    },
    end(chunk?: string) {
      if (typeof chunk === 'string') state.body = chunk;
      finish();
    },
    write(chunk: string) {
      chunkSink?.(chunk);
    },
    writeHead(status: number, headers?: Record<string, string>) {
      state.status = status;
      state.streaming = true;
      if (headers) Object.assign(state.headers, headers);
      return res;
    },
    state,
    setChunkSink(sink: ((chunk: string) => void) | null) {
      chunkSink = sink;
    },
    setEndSink(sink: (() => void) | null) {
      endSink = sink;
    },
    done,
  };
  return res;
}

/* ------------------------------ 应用实例 ------------------------------ */

async function runHandler(
  handler: Handler | ErrorHandler,
  req: LocalRequest,
  res: LocalResponse,
): Promise<void> {
  let nextError: unknown;
  let nextCalled = false;
  const next: NextFunction = (error?: unknown) => {
    nextCalled = true;
    if (error !== undefined) nextError = error;
  };
  const result = (handler as Handler)(req, res, next);
  if (result && typeof (result as Promise<unknown>).then === 'function') {
    await (result as Promise<unknown>);
  }
  if (nextCalled && nextError !== undefined) throw nextError;
}

interface Mount {
  prefix: string;
  router: RouterImpl | null;
  handler: Handler | null;
  errorHandler: ErrorHandler | null;
}

export interface AppInstance {
  use(pathOrHandler: string | Handler | ErrorHandler, handler?: Handler | RouterImpl | ErrorHandler): void;
  disable(name: string): void;
  json(options?: Record<string, unknown>): Handler;
  /** 处理一次请求；返回的 Promise 在所有路由处理完（但 SSE 不会结束）后 resolve。 */
  handle(req: LocalRequest, res: LocalResponse): Promise<void>;
}

function prefixMatches(path: string, prefix: string): boolean {
  if (!prefix || prefix === '/') return true;
  return path === prefix || path.startsWith(`${prefix}/`);
}

export function createApp(): AppInstance {
  const mounts: Mount[] = [];

  const app: AppInstance = {
    use(pathOrHandler: string | Handler | ErrorHandler, handler?: Handler | RouterImpl | ErrorHandler) {
      const prefix = typeof pathOrHandler === 'string' ? pathOrHandler : '';
      const target = typeof pathOrHandler === 'string' ? handler : pathOrHandler;
      if (!target) return;
      if (typeof target === 'function') {
        const isErrorHandler = target.length >= 4;
        mounts.push({
          prefix,
          router: null,
          handler: isErrorHandler ? null : (target as Handler),
          errorHandler: isErrorHandler ? (target as ErrorHandler) : null,
        });
        return;
      }
      if (target instanceof RouterImpl) {
        mounts.push({ prefix, router: target, handler: null, errorHandler: null });
      }
    },
    disable(_name: string) {
      /* 无意义 */
    },
    json() {
      // 请求体在 dispatch 阶段已解析，这里保持中间件占位
      return (_req, _res, _next) => undefined;
    },
    async handle(req: LocalRequest, res: LocalResponse) {
      const runErrorHandlers = (error: unknown): void => {
        for (const mount of mounts) {
          if (!mount.errorHandler) continue;
          try {
            mount.errorHandler(error, req, res, () => undefined);
          } catch {
            /* 错误处理器自身出错时忽略，继续后面的处理器 */
          }
          if (res.headersSent) return;
        }
        // 兜底
        if (!res.headersSent) res.status(500).json({ error: '服务器内部错误' });
      };

      try {
        let responded = false;
        for (const mount of mounts) {
          if (mount.errorHandler) continue;
          if (!prefixMatches(req.path, mount.prefix)) continue;

          if (mount.router) {
            const subPath = mount.prefix ? req.path.slice(mount.prefix.length) || '/' : req.path;
            const subReq: LocalRequest = { ...req, path: subPath, params: {} };
            const hit = await mount.router.dispatch(subReq, res);
            if (hit) {
              responded = true;
              break;
            }
            continue;
          }

          if (mount.handler) {
            await runHandler(mount.handler, req, res);
            if (res.headersSent) responded = true;
          }
        }

        if (!responded) res.status(404).json({ error: `找不到接口：${req.method} ${req.path}` });
      } catch (error) {
        if (res.headersSent) {
          // 已经开始输出（例如 SSE 建立后出错）：交给结束逻辑，不再写响应
          res.end();
          return;
        }
        runErrorHandlers(error);
      }
    },
  };
  return app;
}

/** 供 `import express from 'express'; express.json()` 这种写法使用。 */
export default Object.assign(createApp, {
  json: () => (_req: LocalRequest, _res: LocalResponse, _next: NextFunction) => undefined,
});
