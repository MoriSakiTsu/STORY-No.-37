import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORY37_ANNOUNCEMENT,
  STORY37_CARD_MAP,
  STORY37_CARDS,
  STORY37_IDENTITY_NAMES,
  STORY37_OPENING,
  STORY37_QUESTION_OFFER,
  buildCardMessage,
} from '../shared/story37';

test('STORY NO.37 共 7 张角色卡，key 与身份名唯一', () => {
  assert.equal(STORY37_CARDS.length, 7);
  assert.equal(new Set(STORY37_CARDS.map((card) => card.key)).size, 7);
  assert.equal(new Set(STORY37_CARDS.map((card) => card.identity)).size, 7);
  for (const card of STORY37_CARDS) {
    assert.ok(card.quote.length > 0, `${card.identity} 缺少引语`);
    assert.ok(card.effect.length > 0, `${card.identity} 缺少效果`);
    assert.equal(STORY37_CARD_MAP[card.key], card);
  }
});

test('角色卡私聊消息只含引语与效果，不包含身份名', () => {
  for (const card of STORY37_CARDS) {
    const message = buildCardMessage(card);
    assert.ok(message.startsWith('忽然，脑中传来一道声音'));
    assert.ok(message.includes(`“${card.quote}”`));
    assert.ok(message.includes(`「${card.effect}」`));
    assert.ok(message.endsWith('令人感到疑惑的神秘的声音，这会是什么？'));
    for (const identity of STORY37_IDENTITY_NAMES) {
      assert.ok(!message.includes(identity), `卡「${card.key}」泄露了身份名「${identity}」`);
    }
  }
});

test('开局文本完整且顺序可用', () => {
  assert.ok(STORY37_OPENING.includes('昏昏沉沉的醒来'));
  assert.ok(STORY37_ANNOUNCEMENT.includes('亲爱的神使、护卫、观测者、开拓者、蔚蓝、猩红、窃贼'));
  assert.ok(STORY37_ANNOUNCEMENT.includes('探索迷宫'));
  assert.ok(STORY37_QUESTION_OFFER.includes('进行一次提问'));
});
