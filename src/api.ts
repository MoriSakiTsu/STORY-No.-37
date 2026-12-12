/**
 * 类型化 API 封装。所有请求前缀 `/api`（vite dev 由 proxy 转发）。
 * 非 2xx 统一抛出 ApiError，message 取后端 `{ error }`。
 */
import type {
  Character,
  ChatMessage,
  ContextPreview,
  CreateSessionInput,
  GameSession,
  Provider,
  ProviderInput,
  SessionDetail,
  SessionStatus,
  SessionSummary,
  TurnStatus,
} from '../shared/types';
import type {
  AutoRunResult,
  CancelTurnResult,
  RunTurnResult,
  SessionStats,
  TestProviderResult,
  TurnLog,
} from './types';

const BASE = '/api';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (init.headers) new Headers(init.headers).forEach((value, key) => headers.set(key, value));

  const response = await fetch(`${BASE}${path}`, { ...init, headers });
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
  /** 留空时由服务端使用模型名。 */
  name?: string;
  providerId: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  color?: string;
  present?: boolean;
  location?: string;
  /** STORY NO.37 模式下的角色卡 key。 */
  cardKey?: string;
}

export async function listSessions(): Promise<SessionSummary[]> {
  const data = await request<{ sessions: SessionSummary[] }>('/sessions');
  return data.sessions;
}

/** 后端创建接口还接受 phase（shared 里的 CreateSessionInput 未同步该字段）。 */
export type CreateSessionPayload = CreateSessionInput & { phase?: string };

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

/** STORY NO.37 开局：发送开场、角色卡私聊、公告与提问机会。 */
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

export async function removeCharacter(sessionId: string, characterId: string): Promise<void> {
  await request<{ ok: boolean }>(
    `/sessions/${encodeURIComponent(sessionId)}/characters/${encodeURIComponent(characterId)}`,
    { method: 'DELETE' },
  );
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

export interface AutoTurnOptions {
  rounds?: number;
  maxTurns?: number;
  delayMs?: number;
}

export async function runAutoTurns(
  sessionId: string,
  options: AutoTurnOptions = {},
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

export function openEventStream(sessionId: string): EventSource {
  return new EventSource(`${BASE}/sessions/${encodeURIComponent(sessionId)}/events`);
}
