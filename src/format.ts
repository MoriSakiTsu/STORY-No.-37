import { ACTION_LABELS } from '../shared/types';

/** 行动名 → 中文标签；'failed' 是统计接口里对失败回合的占位值。 */
export function actionLabel(action: string | null): string {
  if (!action) return '未产出行动';
  if (action === 'failed') return '行动失败';
  return (ACTION_LABELS as Record<string, string>)[action] ?? action;
}

export function formatLatency(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return `${(ms / 1000).toFixed(ms < 100 ? 2 : 1)}s`;
}

export function formatTime(timestamp: number | null): string {
  if (!timestamp) return '—';
  try {
    return new Date(timestamp).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return '—';
  }
}
