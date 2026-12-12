/** 骰子判定：纯前端逻辑，使用加密安全随机数，不经过服务器、不发送给 AI。 */

export const DICE_KINDS = [4, 6, 8, 10, 12, 20, 100] as const;
export type DiceKind = (typeof DICE_KINDS)[number];

export const DEFAULT_COUNT = 1;
export const MAX_COUNT = 20;

export interface DiceRoll {
  kind: DiceKind;
  count: number;
  values: number[];
  total: number;
  at: number;
}

/**
 * 生成 [1, maxInclusive] 的均匀随机整数。
 * 用拒绝采样避免取模偏差；无 crypto 的环境退化为 Math.random（测试环境均有 crypto）。
 */
export function randomInt(maxInclusive: number): number {
  if (!Number.isInteger(maxInclusive) || maxInclusive < 1) {
    throw new Error('maxInclusive 必须是正整数');
  }
  const range = maxInclusive;
  const limit = Math.floor(0x1_0000_0000 / range) * range;
  const source = globalThis.crypto;
  if (source?.getRandomValues) {
    const buffer = new Uint32Array(1);
    let value = 0;
    do {
      source.getRandomValues(buffer);
      value = buffer[0]!;
    } while (value >= limit);
    return (value % range) + 1;
  }
  return Math.floor(Math.random() * range) + 1;
}

/** 掷 `count` 个 `kind` 面骰。 */
export function rollDice(kind: DiceKind, count: number): DiceRoll {
  if (!DICE_KINDS.includes(kind)) throw new Error('不支持的骰子类型');
  const safeCount = Math.trunc(count);
  if (!Number.isFinite(safeCount) || safeCount < 1 || safeCount > MAX_COUNT) {
    throw new Error(`骰子个数需要在 1~${MAX_COUNT} 之间`);
  }
  const values = Array.from({ length: safeCount }, () => randomInt(kind));
  return {
    kind,
    count: safeCount,
    values,
    total: values.reduce((sum, value) => sum + value, 0),
    at: Date.now(),
  };
}

/** 形如 `3d6 → 4, 2, 6 · 合计 12`，方便 GM 复制后编辑。 */
export function formatRoll(roll: DiceRoll): string {
  return `${roll.count}d${roll.kind} → ${roll.values.join(', ')} · 合计 ${roll.total}`;
}
