import type { ProviderKind, SessionStatus } from '../shared/types';

export const STATUS_LABELS: Record<SessionStatus, string> = {
  setup: '准备中',
  running: '进行中',
  paused: '已暂停',
  ended: '已结束',
};

export const PROVIDER_KIND_LABELS: Record<ProviderKind, string> = {
  'openai-compatible': 'OpenAI 兼容',
  mock: '模拟模型',
};
