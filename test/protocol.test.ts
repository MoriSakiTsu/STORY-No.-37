import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonObject, parseAction, validateSemantics } from '../server/engine/protocol';

test('解析标准 JSON 行动', () => {
  const result = parseAction('{"thought":"怀疑他","action":"speak_group","content":"你昨晚在哪？"}');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.action.action, 'speak_group');
  assert.equal(result.action.content, '你昨晚在哪？');
  assert.equal(result.action.thought, '怀疑他');
});

test('从 Markdown 代码块与前后闲聊中提取 JSON', () => {
  const raw = '好的，我来分析一下。\n```json\n{"thought":"先观察","action":"stay_silent"}\n```\n以上。';
  const result = parseAction(raw);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.action.action, 'stay_silent');
});

test('容忍尾逗号与近义字段名', () => {
  const raw = '{"thinking":"试探","action":"speak_private","message":"GM，我想单独查证。",}';
  const result = parseAction(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.action.action, 'speak_private');
  assert.equal(result.action.content, 'GM，我想单独查证。');
});

test('拒绝非法 action', () => {
  const result = parseAction('{"action":"shout","content":"啊"}');
  assert.equal(result.ok, false);
});

test('发言类行动缺少 content 时拒绝', () => {
  const result = parseAction('{"action":"speak_group"}');
  assert.equal(result.ok, false);
});

test('非 JSON 输出被拒绝而不是崩溃', () => {
  const result = parseAction('我觉得应该先听听大家怎么说。');
  assert.equal(result.ok, false);
  assert.equal(extractJsonObject('no json here').ok, false);
});

test('语义校验：离场者不能群聊发言', () => {
  const parsed = parseAction('{"action":"speak_group","content":"我在现场！"}');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const error = validateSemantics(parsed.action, false);
  assert.ok(error && error.includes('speak_private'));
  assert.equal(validateSemantics(parsed.action, true), null);
});

test('语义校验：重复离场/入场被拒绝', () => {
  assert.ok(validateSemantics({ thought: '', action: 'leave_scene' }, false));
  assert.ok(validateSemantics({ thought: '', action: 'enter_scene' }, true));
  assert.equal(validateSemantics({ thought: '', action: 'leave_scene' }, true), null);
  assert.equal(validateSemantics({ thought: '', action: 'enter_scene' }, false), null);
});
