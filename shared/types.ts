/** 前后端共享的数据契约。改动这里时，前后端两侧都会编译报错，提醒同步。 */

export type Channel = 'group' | 'private';
export type SenderType = 'gm' | 'character' | 'system';
/** 'mock' 仅用于自动化测试（STORY37_TEST=1），用户界面不提供。 */
export type ProviderKind = 'openai-compatible' | 'mock';
export type SessionStatus = 'setup' | 'running' | 'paused' | 'ended';
/** regular：自由设定情境的常规会话；story37：固定剧本模式（7 名玩家 + 角色卡）。 */
export type SessionKind = 'regular' | 'story37';

/** AI 每回合可以采取的行动。协议提示词里必须与这里保持一致。 */
export type AiActionName =
  | 'speak_group'
  | 'speak_private'
  | 'stay_silent'
  | 'leave_scene'
  | 'enter_scene';

export interface AiAction {
  thought: string;
  action: AiActionName;
  content?: string;
  action_detail?: string;
}

export interface Provider {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  /** 永远返回掩码后的 key，例如 sk-****abcd。真实 key 不出服务端。 */
  apiKeyMasked: string;
  defaultModel: string;
  createdAt: number;
}

export interface ProviderInput {
  name: string;
  kind?: ProviderKind;
  baseUrl?: string;
  apiKey?: string;
  defaultModel?: string;
}

export interface GameSession {
  id: string;
  title: string;
  setting: string;
  phase: string;
  status: SessionStatus;
  kind: SessionKind;
  round: number;
  turnIndex: number;
  turnOrder: string[];
  nextSeq: number;
  createdAt: number;
  updatedAt: number;
}

export interface Character {
  id: string;
  sessionId: string;
  name: string;
  providerId: string;
  providerName: string;
  model: string;
  temperature: number;
  maxTokens: number;
  present: boolean;
  location: string;
  color: string;
  sortOrder: number;
  /** STORY NO.37 模式下的角色卡 key；常规会话为 null。仅 GM 界面可见，绝不进入 AI 上下文。 */
  cardKey: string | null;
  createdAt: number;
}export interface MessageMeta {
  /** 本条消息由哪次 AI 行动产生。 */
  action?: AiActionName;
  /** AI 的内心独白，仅 GM 可见（不会进入其他角色上下文）。 */
  thought?: string;
  /** 离场/私聊时向 GM 说明的行动意图。 */
  actionDetail?: string;
  /** 系统消息：是否所有角色都能看到（阶段切换等世界信息）。 */
  global?: boolean;
  /** 仅 GM 可见的审计/场外备注，不会进入任何角色上下文。 */
  gmOnly?: boolean;
  /** 协议错误等审计信息。 */
  error?: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  seq: number;
  channel: Channel;
  /** 私聊时为对方角色 id，群聊为 null。 */
  privateWith: string | null;
  senderType: SenderType;
  senderId: string | null;
  senderName: string;
  content: string;
  meta: MessageMeta | null;
  createdAt: number;
}

export interface SessionDetail {
  session: GameSession;
  characters: Character[];
}

export interface SessionSummary {
  session: GameSession;
  characters: Character[];
  messageCount: number;
  lastMessageAt: number | null;
}

export interface TurnStatus {
  sessionId: string;
  running: boolean;
  /** 正在生成的角色，空闲时为 null。 */
  currentCharacterId: string | null;
  round: number;
}

/** 发给 LLM 的原始请求（用于「上下文预览」面板，方便观察模型到底看到了什么）。 */
export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ContextPreview {
  character: Character;
  messages: LlmMessage[];
  visibleGroupSeq: number[];
  visiblePrivateSeq: number[];
}

export interface CreateSessionInput {
  title: string;
  setting: string;
  phase?: string;
  kind?: SessionKind;
  characters: Array<{
    /** 留空时由服务端使用模型名作为角色名。 */
    name?: string;
    providerId: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
    color?: string;
    present?: boolean;
    location?: string;
    /** STORY NO.37 模式必须提供且互不重复。 */
    cardKey?: string;
  }>;
}

/** 单个角色的观察统计（GET /sessions/:id/stats）。 */
export interface CharacterStats {
  characterId: string;
  name: string;
  color: string;
  present: boolean;
  groupMessages: number;
  privateMessages: number;
  turns: number;
  errors: number;
  actions: Record<string, number>;
  avgLatencyMs: number | null;
}

export interface SessionStats {
  characters: CharacterStats[];
  totalTurns: number;
  totalMessages: number;
}

/** 单回合审计记录（GET /sessions/:id/turns/logs）。 */
export interface TurnLog {
  id: string;
  sessionId: string;
  characterId: string;
  characterName: string;
  round: number;
  action: string | null;
  thought: string | null;
  rawOutput: string | null;
  error: string | null;
  latencyMs: number | null;
  createdAt: number;
}

export interface AutoRunResult {
  turnsRun: number;
  aborted: boolean;
}


export type ServerEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'character'; character: Character }
  | { type: 'session'; session: GameSession }
  | { type: 'turn-start'; characterId: string; round: number }
  | { type: 'turn-end'; characterId: string; action: AiActionName | null; error?: string }
  | { type: 'turn-status'; status: TurnStatus }
  | { type: 'error'; message: string };

export const CHARACTER_COLORS = [
  '#7aa2ff',
  '#ff8fa3',
  '#7bd88f',
  '#ffc857',
  '#c792ea',
  '#5fd0d8',
  '#f2a65a',
  '#a3b18a',
  '#e5989b',
  '#9bc1bc',
] as const;

export const PHASE_PRESETS = ['开场', '进行中', '自由', '收尾'] as const;

export const ACTION_LABELS: Record<AiActionName, string> = {
  speak_group: '群聊发言',
  speak_private: '私聊 GM',
  stay_silent: '保持沉默',
  leave_scene: '离开现场',
  enter_scene: '回到现场',
};
