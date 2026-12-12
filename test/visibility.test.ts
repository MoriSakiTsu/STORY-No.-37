import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Character, ChatMessage, GameSession } from '../shared/types';
import { computeVisible, presenceAt, type PresenceEvent } from '../server/engine/context';

const session: GameSession = {
  id: 's1',
  title: '测试局',
  setting: '',
  phase: '开场',
  status: 'running',
  kind: 'regular',
  round: 1,
  turnIndex: 0,
  turnOrder: ['c1', 'c2'],
  nextSeq: 20,
  createdAt: 0,
  updatedAt: 0,
};

function character(id: string, name: string, present: boolean): Character {
  return {
    id,
    sessionId: 's1',
    name,
    providerId: 'p1',
    providerName: 'p1',
    model: 'm',
    temperature: 0.8,
    maxTokens: 512,
    present,
    location: '',
    color: '#fff',
    sortOrder: 0,
    cardKey: null,
    createdAt: 0,
  };
}

function message(partial: Partial<ChatMessage> & { seq: number; content: string }): ChatMessage {
  return {
    id: `m${partial.seq}`,
    sessionId: 's1',
    seq: partial.seq,
    channel: partial.channel ?? 'group',
    privateWith: partial.privateWith ?? null,
    senderType: partial.senderType ?? 'gm',
    senderId: partial.senderId ?? null,
    senderName: partial.senderName ?? 'GM',
    content: partial.content,
    meta: partial.meta ?? null,
    createdAt: partial.seq,
  };
}

test('presenceAt：事件从指定序号开始生效', () => {
  const events: PresenceEvent[] = [
    { characterId: 'c1', seq: 1, present: true, location: '' },
    { characterId: 'c1', seq: 5, present: false, location: '' },
    { characterId: 'c1', seq: 9, present: true, location: '' },
  ];
  assert.equal(presenceAt(events, 'c1', 1), true);
  assert.equal(presenceAt(events, 'c1', 4), true);
  assert.equal(presenceAt(events, 'c1', 5), false);
  assert.equal(presenceAt(events, 'c1', 8), false);
  assert.equal(presenceAt(events, 'c1', 9), true);
  assert.equal(presenceAt(events, 'c2', 9), false);
});

test('离场角色看不到离场后的群聊，但看得到离开前的', () => {
  const events: PresenceEvent[] = [
    { characterId: 'c1', seq: 1, present: true, location: '' },
    { characterId: 'c1', seq: 5, present: false, location: '' },
  ];
  const allMessages: ChatMessage[] = [
    message({ seq: 1, content: '开场白', senderType: 'system' }),
    message({ seq: 2, content: 'GM 说话' }),
    message({ seq: 5, content: 'c1 离开了现场', senderType: 'system' }),
    message({ seq: 6, content: '离场后的群聊' }),
  ];
  const visible = computeVisible({
    session,
    character: character('c1', '甲', false),
    roster: [character('c1', '甲', false), character('c2', '乙', true)],
    presentRoster: [character('c2', '乙', true)],
    allMessages,
    presenceEvents: events,
  });
  assert.deepEqual(visible.messages.map((m) => m.seq), [1, 2]);
  assert.ok(!visible.messages.some((m) => m.content.includes('离场后的群聊')));
});

test('全局系统消息对所有人生效，普通系统消息只对在场者生效', () => {
  const events: PresenceEvent[] = [{ characterId: 'c1', seq: 1, present: false, location: '' }];
  const allMessages: ChatMessage[] = [
    message({ seq: 1, content: '普通通知', senderType: 'system' }),
    message({ seq: 2, content: '【阶段】进入搜证', senderType: 'system', meta: { global: true } }),
  ];
  const visible = computeVisible({
    session,
    character: character('c1', '甲', false),
    roster: [character('c1', '甲', false)],
    presentRoster: [],
    allMessages,
    presenceEvents: events,
  });
  assert.deepEqual(visible.messages.map((m) => m.seq), [2]);
});

test('私聊只有目标和 GM 能看到，且过滤 gmOnly 审计消息', () => {
  const events: PresenceEvent[] = [{ characterId: 'c1', seq: 1, present: true, location: '' }];
  const allMessages: ChatMessage[] = [
    message({ seq: 1, channel: 'private', privateWith: 'c1', content: 'GM 私聊甲' }),
    message({ seq: 2, channel: 'private', privateWith: 'c2', content: 'GM 私聊乙' }),
    message({ seq: 3, channel: 'private', privateWith: 'c1', content: '【协议错误】', senderType: 'system', meta: { gmOnly: true } }),
  ];
  const visible = computeVisible({
    session,
    character: character('c1', '甲', true),
    roster: [character('c1', '甲', true), character('c2', '乙', true)],
    presentRoster: [character('c1', '甲', true), character('c2', '乙', true)],
    allMessages,
    presenceEvents: events,
  });
  assert.deepEqual(visible.messages.map((m) => m.content), ['GM 私聊甲']);
  assert.deepEqual(visible.privateSeq, [1]);
});

test('在场的全局消息与群聊按时间顺序合并', () => {
  const events: PresenceEvent[] = [{ characterId: 'c1', seq: 1, present: true, location: '' }];
  const allMessages: ChatMessage[] = [
    message({ seq: 1, content: 'A' }),
    message({ seq: 2, content: 'B', channel: 'private', privateWith: 'c1' }),
    message({ seq: 3, content: 'C' }),
  ];
  const visible = computeVisible({
    session,
    character: character('c1', '甲', true),
    roster: [character('c1', '甲', true)],
    presentRoster: [character('c1', '甲', true)],
    allMessages,
    presenceEvents: events,
  });
  assert.deepEqual(visible.messages.map((m) => m.content), ['A', 'B', 'C']);
});
