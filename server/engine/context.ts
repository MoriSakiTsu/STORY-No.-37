import type {
  AiAction,
  Character,
  ChatMessage,
  GameSession,
  LlmMessage,
  MessageMeta,
} from '../../shared/types';
import { buildSystemPrompt, buildTranscript, buildTurnPrompt } from '../prompts/systemPrompt';

export interface PresenceEvent {
  characterId: string;
  seq: number;
  present: boolean;
  location: string;
}

/**
 * 计算角色在某个序号时刻是否在场。
 * 事件约定：event.seq 表示「从该序号的消息开始生效」。
 * 因此取 seq <= 消息序号 的最后一条事件即可。
 */
export function presenceAt(events: PresenceEvent[], characterId: string, seq: number): boolean {
  let present = false;
  for (const event of events) {
    if (event.characterId !== characterId) continue;
    if (event.seq > seq) break;
    present = event.present;
  }
  return present;
}

export interface VisibilityInput {
  session: GameSession;
  character: Character;
  roster: Character[];
  presentRoster: Character[];
  allMessages: ChatMessage[];
  presenceEvents: PresenceEvent[];
}

export interface VisibleSet {
  messages: ChatMessage[];
  groupSeq: number[];
  privateSeq: number[];
}

/**
 * 可见性引擎：这是「离场者看不到群聊」的硬实现，绝不依赖提示词自觉。
 * - 群聊消息：发送时该角色必须在场；系统「全局」消息例外（阶段切换等世界信息）。
 * - 私聊消息：只属于该角色与 GM；标记 gmOnly 的审计消息不进入角色上下文。
 */
export function computeVisible(input: VisibilityInput): VisibleSet {
  const { character, allMessages, presenceEvents } = input;
  const groupSeq: number[] = [];
  const privateSeq: number[] = [];
  const visible: ChatMessage[] = [];

  for (const message of allMessages) {
    if (message.channel === 'group') {
      const isGlobalSystem = message.senderType === 'system' && message.meta?.global === true;
      const canSee = isGlobalSystem || presenceAt(presenceEvents, character.id, message.seq);
      if (canSee) {
        visible.push(message);
        groupSeq.push(message.seq);
      }
      continue;
    }
    if (message.privateWith !== character.id) continue;
    if (message.meta?.gmOnly === true) continue;
    visible.push(message);
    privateSeq.push(message.seq);
  }

  return { messages: visible, groupSeq, privateSeq };
}

const MAX_TRANSCRIPT_CHARS = 24_000;

function trimTranscript(messages: ChatMessage[], selfId: string): string {
  let text = buildTranscript(messages, selfId);
  if (text.length <= MAX_TRANSCRIPT_CHARS) return text;

  const kept: ChatMessage[] = [];
  let length = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]!;
    const line = buildTranscript([message], selfId);
    if (length + line.length > MAX_TRANSCRIPT_CHARS && kept.length > 20) break;
    kept.unshift(message);
    length += line.length + 1;
  }
  text = buildTranscript(kept, selfId);
  return `（更早的对话记录已省略，只保留最近 ${kept.length} 条）\n${text}`;
}

export interface BuiltContext {
  messages: LlmMessage[];
  visibleMessages: ChatMessage[];
  groupSeq: number[];
  privateSeq: number[];
}

/** 为一个角色构建本回合发给模型的完整上下文。 */
export function buildCharacterContext(input: VisibilityInput): BuiltContext {
  const { session, character, roster, presentRoster } = input;
  const visible = computeVisible(input);

  const system = buildSystemPrompt({
    session,
    character,
    roster,
    presentRoster,
  });
  const transcript = trimTranscript(visible.messages, character.id);
  const user = buildTurnPrompt({
    character,
    present: character.present,
    phase: session.phase,
    round: session.round,
    transcript,
  });

  return {
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    visibleMessages: visible.messages,
    groupSeq: visible.groupSeq,
    privateSeq: visible.privateSeq,
  };
}

/** 给 GM 的审计备注用（不进角色上下文）。 */
export function gmOnlyMeta(extra: MessageMeta = {}): MessageMeta {
  return { ...extra, gmOnly: true };
}

export type { AiAction, ChatMessage };
