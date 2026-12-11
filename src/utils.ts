/** 消息 / 角色的纯函数工具，与 React 状态无关，便于单独推理。 */
import type { Character, ChatMessage } from '../shared/types';

export function sortMessages(list: ChatMessage[]): ChatMessage[] {
  return [...list].sort((a, b) => a.seq - b.seq);
}

/** 按 id 去重合并，并按 seq 升序。SSE 与服务端返回的 message id 相同，不会重复。 */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const message of current) map.set(message.id, message);
  for (const message of incoming) map.set(message.id, message);
  return [...map.values()].sort((a, b) => a.seq - b.seq);
}

/** 插入或更新角色，并保持 turn/显示顺序。 */
export function upsertCharacter(list: Character[], character: Character): Character[] {
  const index = list.findIndex((item) => item.id === character.id);
  if (index === -1) return [...list, character];
  const next = [...list];
  next[index] = character;
  return next.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** 读取某局的「各房间已读到的最大 seq」。数据损坏时返回空表。 */
export function parseSeenMap(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}
