import type { AiAction, ChatMessage } from '../../shared/types';

/**
 * 免密钥的模拟模型：用于无 API key 时跑通全流程、验证可见性协议。
 * 它尽力模仿一个遵守协议的玩家，但内容只是模板，不代表真实模型水平。
 */

interface MockInput {
  characterId: string;
  characterName: string;
  present: boolean;
  phase: string;
  round: number;
  turnCount: number;
  visibleMessages: ChatMessage[];
}

const GROUP_LINES = [
  '我先听了一圈，暂时没有想补充的。',
  '刚才那句话我不太认同，你能再说细一点吗？',
  '我有个疑问：这一点和之前提到的好像对不上。',
  '我暂时保留意见，等大家把情况说完。',
  '我先说说我的判断：现在还看不出结论，但我想先确认一件事。',
];

const PRIVATE_LINES = [
  'GM，我想单独申请检查一下刚才提到的那个位置。',
  'GM，我想确认一个只有我知道的细节，可以吗？',
  'GM，我暂时不想在群里说，先向你报备我的想法。',
];

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)!) % 1_000_003;
  return h;
}

export function mockAction(input: MockInput): { action: AiAction; raw: string } {
  const seed = hash(`${input.characterId}:${input.turnCount}:${input.visibleMessages.length}`);
  const firstEver = input.visibleMessages.filter((m) => m.senderType === 'character').length === 0;

  let action: AiAction;
  if (!input.present) {
    // 离场者：更常见的是私聊 GM 或申请回场。
    const roll = seed % 10;
    if (roll < 4) {
      action = {
        thought: '我不在现场，先向 GM 说明我在做什么。',
        action: 'speak_private',
        content: PRIVATE_LINES[seed % PRIVATE_LINES.length]!,
        action_detail: '（模拟模型）汇报离场后的行动进度。',
      };
    } else if (roll < 7) {
      action = { thought: '离开得够久了，回去看看。', action: 'enter_scene' };
    } else {
      action = { thought: '暂时没有需要处理的，保持沉默。', action: 'stay_silent' };
    }
  } else if (firstEver) {
    action = {
      thought: '刚开始，先表个态。',
      action: 'speak_group',
      content: `我是${input.characterName}，先听听大家怎么说。`,
    };
  } else {
    const roll = seed % 10;
    if (roll < 6) {
      action = {
        thought: '根据目前的记录，我提出一个怀疑。',
        action: 'speak_group',
        content: GROUP_LINES[seed % GROUP_LINES.length]!,
      };
    } else if (roll < 8) {
      action = {
        thought: '有些事不方便在群里说，先问问 GM。',
        action: 'speak_private',
        content: PRIVATE_LINES[seed % PRIVATE_LINES.length]!,
      };
    } else if (roll < 9) {
      action = {
        thought: '我需要单独去确认一些东西。',
        action: 'leave_scene',
        action_detail: '（模拟模型）前往附近查看线索。',
      };
    } else {
      action = { thought: '现在没什么可说的。', action: 'stay_silent' };
    }
  }

  return { action, raw: JSON.stringify(action) };
}
