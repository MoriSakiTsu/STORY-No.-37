import { z } from 'zod';
import type { AiAction, AiActionName } from '../../shared/types';

export const AI_ACTIONS: readonly AiActionName[] = [
  'speak_group',
  'speak_private',
  'stay_silent',
  'leave_scene',
  'enter_scene',
] as const;

const actionSchema = z.object({
  thought: z.string().max(4000).optional(),
  action: z.string(),
  content: z.string().max(8000).optional(),
  action_detail: z.string().max(2000).optional(),
});

export type ParseResult =
  | { ok: true; action: AiAction }
  | { ok: false; error: string; raw: string };

/** 从模型输出里抠出 JSON：兼容 Markdown 代码块、前后闲聊、轻微格式错误。 */
export function extractJsonObject(raw: string): { ok: true; value: unknown } | { ok: false; error: string } {
  let text = raw.trim();
  if (!text) return { ok: false, error: '模型输出为空' };

  // 优先取 ```json ... ``` 或 ``` ... ``` 代码块
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) text = fence[1].trim();

  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    return { ok: false, error: '输出里找不到 JSON 对象' };
  }
  const candidate = text.slice(start, end + 1);

  const attempts = [
    candidate,
    candidate
      // 常见小毛病：尾逗号、智能引号
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'"),
  ];

  for (const attempt of attempts) {
    try {
      return { ok: true, value: JSON.parse(attempt) as unknown };
    } catch {
      /* 尝试下一种清洗 */
    }
  }
  return { ok: false, error: '输出不是合法 JSON' };
}

function pickString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/** 解析并做第一层校验（字段层面）。语义校验由 validateSemantics 负责。 */
export function parseAction(raw: string): ParseResult {
  const extracted = extractJsonObject(raw);
  if (!extracted.ok) return { ok: false, error: extracted.error, raw };

  const value = extracted.value;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: '输出不是一个 JSON 对象', raw };
  }
  const record = value as Record<string, unknown>;

  // 容忍模型使用近义字段名
  const normalized = {
    thought: pickString(record, ['thought', 'thinking', 'reasoning', 'inner_thought']),
    action: pickString(record, ['action', 'action_type', 'act']),
    content: pickString(record, ['content', 'message', 'text', 'say', 'speech']),
    action_detail: pickString(record, ['action_detail', 'actionDetail', 'detail', 'intent', 'note']),
  };

  const actionName = (normalized.action ?? '').toLowerCase().replace(/[\s-]/g, '_');
  if (!AI_ACTIONS.includes(actionName as AiActionName)) {
    return {
      ok: false,
      error: `action 不合法：${normalized.action ?? '（缺失）'}`,
      raw,
    };
  }

  const parsed = actionSchema.safeParse({
    thought: normalized.thought,
    action: actionName,
    content: normalized.content,
    action_detail: normalized.action_detail,
  });
  if (!parsed.success) {
    return { ok: false, error: `字段校验失败：${parsed.error.issues[0]?.message ?? '未知'}`, raw };
  }

  const action: AiAction = {
    thought: parsed.data.thought ?? '',
    action: parsed.data.action as AiActionName,
    content: parsed.data.content,
    action_detail: parsed.data.action_detail,
  };

  if ((action.action === 'speak_group' || action.action === 'speak_private') && !action.content) {
    return { ok: false, error: '发言类行动缺少 content 内容', raw };
  }
  if (action.action === 'speak_group' && !action.content?.trim()) {
    return { ok: false, error: '群聊发言内容为空', raw };
  }
  return { ok: true, action };
}

/**
 * 语义校验：协议本身规定了「不在现场不能在群聊发言」这类硬约束。
 * 返回 null 表示合法；否则返回给模型看的纠正说明。
 */
export function validateSemantics(action: AiAction, present: boolean): string | null {
  if (action.action === 'speak_group' && !present) {
    return '你当前不在现场，不能在群聊发言。请改为 speak_private（私聊 GM）或 enter_scene（回到现场）。';
  }
  if (action.action === 'leave_scene' && !present) {
    return '你已经不在现场了，无需再次离开。请选择其他行动。';
  }
  if (action.action === 'enter_scene' && present) {
    return '你已经在现场了，无需再次入场。请选择其他行动。';
  }
  if (action.action === 'speak_private' && !action.content?.trim()) {
    return '私聊内容不能为空。';
  }
  return null;
}
