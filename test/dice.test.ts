import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DICE_KINDS, MAX_COUNT, formatRoll, randomInt, rollDice } from '../src/lib/dice';

test('randomInt 落在 1..max 之间且分布覆盖端点', () => {
  const seen = new Set<number>();
  for (let index = 0; index < 5000; index += 1) {
    const value = randomInt(6);
    assert.ok(value >= 1 && value <= 6, `越界: ${value}`);
    seen.add(value);
  }
  assert.equal(seen.size, 6);
});

test('randomInt 拒绝非法上限', () => {
  assert.throws(() => randomInt(0));
  assert.throws(() => randomInt(-3));
  assert.throws(() => randomInt(2.5));
});

test('rollDice 生成正确数量与范围，合计等于各项之和', () => {
  for (const kind of DICE_KINDS) {
    const result = rollDice(kind, 3);
    assert.equal(result.kind, kind);
    assert.equal(result.count, 3);
    assert.equal(result.values.length, 3);
    for (const value of result.values) {
      assert.ok(value >= 1 && value <= kind, `${kind} 面骰结果越界: ${value}`);
    }
    assert.equal(
      result.total,
      result.values.reduce((sum, value) => sum + value, 0),
    );
  }
});

test('rollDice 校验个数范围', () => {
  assert.throws(() => rollDice(6, 0));
  assert.throws(() => rollDice(6, MAX_COUNT + 1));
  assert.throws(() => rollDice(7 as never, 1));
});

test('formatRoll 输出便于复制的判定文本', () => {
  const text = formatRoll({ kind: 6, count: 3, values: [4, 2, 6], total: 12, at: 0 });
  assert.equal(text, '3d6 → 4, 2, 6 · 合计 12');
});
