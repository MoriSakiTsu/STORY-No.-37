/**
 * 前端本地类型。
 *
 * 共享数据契约一律从 `shared/types.ts` 取；这里只补充后端
 * `/stats`、`/turns/logs` 等在 shared 中未定义的返回结构，
 * 以及纯前端使用的「房间」抽象。
 */
import type { ChatMessage } from '../shared/types';

export type {
  AiAction,
  AiActionName,
  AutoRunResult,
  Channel,
  Character,
  CharacterStats,
  ChatMessage,
  ContextPreview,
  CreateSessionInput,
  GameSession,
  LlmMessage,
  MessageMeta,
  Provider,
  ProviderInput,
  ProviderKind,
  SenderType,
  ServerEvent,
  SessionDetail,
  SessionStats,
  SessionStatus,
  SessionSummary,
  TurnLog,
  TurnStatus,
} from '../shared/types';

/** POST /providers/:id/test 的返回体（失败时以 4xx + {error} 返回）。 */
export interface TestProviderResult {
  ok: boolean;
  sample?: string;
  error?: string;
}

/** POST /sessions/:id/turns/next 的返回体。 */
export interface RunTurnResult {
  ok: boolean;
  status: import('../shared/types').TurnStatus;
}

/** POST /sessions/:id/turns/cancel 的返回体。 */
export interface CancelTurnResult {
  ok: boolean;
  cancelled: boolean;
}

/** 聊天主区当前打开的房间：大厅群聊，或与某个角色的私聊。 */
export type Room = { kind: 'group' } | { kind: 'private'; characterId: string };

export function roomKey(room: Room): string {
  return room.kind === 'group' ? 'group' : `private:${room.characterId}`;
}

/** 一条消息归属的房间 key；GM 私聊消息归到对应角色的私聊房间。 */
export function messageRoomKey(message: ChatMessage): string {
  if (message.channel === 'group' || !message.privateWith) return 'group';
  return `private:${message.privateWith}`;
}
