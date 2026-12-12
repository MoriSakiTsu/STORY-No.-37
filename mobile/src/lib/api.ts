/**
 * API 封装：与桌面端接口完全一致。
 * - 本机模式：直接调用进程内引擎（localDispatch），不走网络；
 * - 服务器模式：请求用户配置的桌面实例地址。
 */
import type {
  AutoRunResult,
  CancelTurnResult,
  Character,
  ChatMessage,
  ContextPreview,
  CreateSessionInput,
  GameSession,
  Provider,
  ProviderInput,
  RunTurnResult,
  SessionDetail,
  SessionStats,
  SessionStatus,
  SessionSummary,
  TestProviderResult,
  TurnLog,
  TurnStatus,
} from '../types';
import { loadMode, loadServer } from './server';
import { localDispatch, openLocalEventStream } from './engine/localServer';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** 把任意异常转成可 toast 的中文文案。 */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

export function apiBase(): string {
  const server = loadServer();
  if (!server) throw new ApiError(0, '尚未连接服务器');
  return server;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseBody(init: RequestInit): unknown {
  if (typeof init.body !== 'string' || !init.body) return undefined;
  try {
    return JSON.parse(init.body) as unknown;
  } catch {
    return init.body;
  }
}

async function requestLocal<T>(path: string, init: RequestInit): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const result = await localDispatch(path, method, parseBody(init));
  let data: unknown = null;
  if (result.raw) {
    try {
      data = JSON.parse(result.raw) as unknown;
    } catch {
      data = null;
    }
  }
  if (result.status < 200 || result.status >= 300) {
    const message =
      isRecord(data) && typeof data.error === 'string' && data.error
        ? data.error
        : `请求失败（HTTP ${result.status}）`;
    throw new ApiError(result.status, message);
  }
  return data as T;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (loadMode() === 'local') {
    try {
      return await requestLocal<T>(path, init);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, error instanceof Error ? error.message : '本地引擎出错');
    }
  }

  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (init.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));

  let response: Response;
  try {
    response = await fetch(`${apiBase()}/api${path}`, { ...init, headers });
  } catch (error) {
    throw new ApiError(0, error instanceof Error ? error.message : '网络错误');
  }

  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try {
      data = JSON.parse(raw) as unknown;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      isRecord(data) && typeof data.error === 'string' && data.error
        ? data.error
        : `请求失败（HTTP ${response.status}）`;
    throw new ApiError(response.status, message);
  }

  return data as T;
}

/* ------------------------------------------------------------------ */
/* 模型渠道                                                            */
/* ------------------------------------------------------------------ */

export async function getProviders(): Promise<Provider[]> {
  const data = await request<{ providers: Provider[] }>('/providers');
  return data.providers;
}

export async function createProvider(input: ProviderInput): Promise<Provider> {
  const data = await request<{ provider: Provider }>('/providers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.provider;
}

export async function updateProvider(
  id: string,
  input: Partial<ProviderInput>,
): Promise<Provider> {
  const data = await request<{ provider: Provider }>(`/providers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
  return data.provider;
}

export async function deleteProvider(id: string): Promise<void> {
  await request<{ ok: boolean }>(`/providers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function testProvider(id: string): Promise<TestProviderResult> {
  return request<TestProviderResult>(`/providers/${encodeURIComponent(id)}/test`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/* ------------------------------------------------------------------ */
/* 会话                                                                */
/* ------------------------------------------------------------------ */

export interface CharacterInput {
  name?: string;
  providerId: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  color?: string;
  present?: boolean;
  location?: string;
  cardKey?: string;
}

export type CreateSessionPayload = CreateSessionInput & { phase?: string };

export async function listSessions(): Promise<SessionSummary[]> {
  const data = await request<{ sessions: SessionSummary[] }>('/sessions');
  return data.sessions;
}

export async function createSession(input: CreateSessionPayload): Promise<SessionDetail> {
  return request<SessionDetail>('/sessions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function getSession(id: string): Promise<SessionDetail> {
  return request<SessionDetail>(`/sessions/${encodeURIComponent(id)}`);
}

export interface SessionPatch {
  title?: string;
  setting?: string;
  phase?: string;
  status?: SessionStatus;
}

export async function updateSession(id: string, patch: SessionPatch): Promise<GameSession> {
  const data = await request<{ session: GameSession }>(`/sessions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.session;
}

export async function deleteSession(id: string): Promise<void> {
  await request<{ ok: boolean }>(`/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function startSession(id: string): Promise<GameSession> {
  const data = await request<{ session: GameSession }>(`/sessions/${encodeURIComponent(id)}/start`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  return data.session;
}

export async function startStory37Session(id: string): Promise<void> {
  await request<{ ok: boolean }>(`/sessions/${encodeURIComponent(id)}/story37/start`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

/* ------------------------------------------------------------------ */
/* 角色                                                                */
/* ------------------------------------------------------------------ */

export async function addCharacter(
  sessionId: string,
  input: CharacterInput,
): Promise<Character> {
  const data = await request<{ character: Character }>(
    `/sessions/${encodeURIComponent(sessionId)}/characters`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return data.character;
}

export async function updateCharacter(
  sessionId: string,
  characterId: string,
  input: Partial<CharacterInput>,
): Promise<Character> {
  const data = await request<{ character: Character }>(
    `/sessions/${encodeURIComponent(sessionId)}/characters/${encodeURIComponent(characterId)}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  );
  return data.character;
}

export async function setPresence(
  sessionId: string,
  characterId: string,
  present: boolean,
  announce = true,
): Promise<Character> {
  const data = await request<{ character: Character }>(
    `/sessions/${encodeURIComponent(sessionId)}/characters/${encodeURIComponent(characterId)}/presence`,
    { method: 'PATCH', body: JSON.stringify({ present, announce }) },
  );
  return data.character;
}

/* ------------------------------------------------------------------ */
/* 消息                                                                */
/* ------------------------------------------------------------------ */

export async function listMessages(
  sessionId: string,
): Promise<{ messages: ChatMessage[]; characters: Character[] }> {
  return request<{ messages: ChatMessage[]; characters: Character[] }>(
    `/sessions/${encodeURIComponent(sessionId)}/messages`,
  );
}

export interface SendMessageInput {
  channel: 'group' | 'private';
  privateWith?: string;
  content: string;
}

export async function sendMessage(
  sessionId: string,
  input: SendMessageInput,
): Promise<ChatMessage> {
  const data = await request<{ message: ChatMessage }>(
    `/sessions/${encodeURIComponent(sessionId)}/messages`,
    { method: 'POST', body: JSON.stringify(input) },
  );
  return data.message;
}

/* ------------------------------------------------------------------ */
/* 回合引擎                                                            */
/* ------------------------------------------------------------------ */

export async function getTurnStatus(sessionId: string): Promise<TurnStatus> {
  const data = await request<{ status: TurnStatus }>(
    `/sessions/${encodeURIComponent(sessionId)}/turns/status`,
  );
  return data.status;
}

export async function runNextTurn(
  sessionId: string,
  characterId?: string,
): Promise<RunTurnResult> {
  return request<RunTurnResult>(`/sessions/${encodeURIComponent(sessionId)}/turns/next`, {
    method: 'POST',
    body: JSON.stringify(characterId ? { characterId } : {}),
  });
}

export async function runAutoTurns(
  sessionId: string,
  options: { rounds?: number; maxTurns?: number; delayMs?: number } = {},
): Promise<AutoRunResult> {
  return request<AutoRunResult>(`/sessions/${encodeURIComponent(sessionId)}/turns/auto`, {
    method: 'POST',
    body: JSON.stringify(options),
  });
}

export async function cancelTurns(sessionId: string): Promise<CancelTurnResult> {
  return request<CancelTurnResult>(`/sessions/${encodeURIComponent(sessionId)}/turns/cancel`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function listTurnLogs(sessionId: string): Promise<TurnLog[]> {
  const data = await request<{ logs: TurnLog[] }>(
    `/sessions/${encodeURIComponent(sessionId)}/turns/logs`,
  );
  return data.logs;
}

export async function getStats(sessionId: string): Promise<SessionStats> {
  return request<SessionStats>(`/sessions/${encodeURIComponent(sessionId)}/stats`);
}

export async function getContextPreview(
  sessionId: string,
  characterId: string,
): Promise<ContextPreview> {
  return request<ContextPreview>(
    `/sessions/${encodeURIComponent(sessionId)}/characters/${encodeURIComponent(characterId)}/context`,
  );
}

/* ------------------------------------------------------------------ */
/* SSE                                                                 */
/* ------------------------------------------------------------------ */

/** 本地模式与服务器模式共用的事件流接口（浏览器 EventSource 的子集）。 */
export interface ChatEventStream {
  onopen: ((event?: unknown) => void) | null;
  onerror: ((event?: unknown) => void) | null;
  addEventListener(type: string, listener: (event: { data: string }) => void): void;
  removeEventListener(type: string, listener: (event: { data: string }) => void): void;
  close(): void;
}

export function openEventStream(sessionId: string): ChatEventStream {
  if (loadMode() === 'local') {
    return openLocalEventStream(sessionId);
  }
  return new EventSource(
    `${apiBase()}/api/sessions/${encodeURIComponent(sessionId)}/events`,
  ) as unknown as ChatEventStream;
}
