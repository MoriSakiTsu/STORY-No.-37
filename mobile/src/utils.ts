/** 消息 / 角色的纯函数工具，与桌面端保持一致语义。 */
import type { Character, ChatMessage } from './types';

export function sortMessages(list: ChatMessage[]): ChatMessage[] {
  return [...list].sort((a, b) => a.seq - b.seq);
}

/** 按 id 去重合并，并按 seq 升序。 */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  for (const message of current) map.set(message.id, message);
  for (const message of incoming) map.set(message.id, message);
  return [...map.values()].sort((a, b) => a.seq - b.seq);
}

/** 插入或更新角色，并保持显示顺序。 */
export function upsertCharacter(list: Character[], character: Character): Character[] {
  const index = list.findIndex((item) => item.id === character.id);
  if (index === -1) return [...list, character];
  const next = [...list];
  next[index] = character;
  return next.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** 读取某局的「各房间已读到的最大 seq」。 */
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

export function formatTime(at: number): string {
  const date = new Date(at);
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function initials(name: string): string {
  return name.trim().slice(0, 1) || '?';
}

/** 简单节流：用于滚动定位等高频回调。 */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
