import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  CHARACTER_COLORS,
  type ChatMessage,
  type MessageMeta,
  type ServerEvent,
} from '../shared/types';
import {
  STORY37_ANNOUNCEMENT,
  STORY37_CARD_MAP,
  STORY37_OPENING,
  STORY37_QUESTION_OFFER,
  buildCardMessage,
} from '../shared/story37';
import {
  characters,
  db,
  messages,
  presenceEvents,
  providers,
  sessionStats,
  sessions,
  turnLogs,
} from './db';
import { buildCharacterContext } from './engine/context';
import { addSseClient, broadcast } from './engine/stream';
import { cancelRun, getTurnStatus, runAuto, runSingleTurn } from './engine/turn';
import { testProvider } from './llm/client';
import { HttpError } from './lib/http';

export const api = Router();

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

function parseBody<T>(schema: z.ZodType<T>, req: Request): T {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `请求参数不合法：${issue?.path.join('.') ?? ''} ${issue?.message ?? ''}`);
  }
  return result.data;
}

function requireSession(id: string) {
  const session = sessions.get(id);
  if (!session) throw new HttpError(404, '找不到该会话');
  return session;
}

function emit(sessionId: string, event: ServerEvent): void {
  broadcast(sessionId, event);
}

function appendMessage(input: {
  sessionId: string;
  channel: ChatMessage['channel'];
  privateWith?: string | null;
  senderType: ChatMessage['senderType'];
  senderId?: string | null;
  senderName: string;
  content: string;
  meta?: MessageMeta | null;
}): ChatMessage {
  const message = messages.append({
    sessionId: input.sessionId,
    channel: input.channel,
    privateWith: input.privateWith ?? null,
    senderType: input.senderType,
    senderId: input.senderId ?? null,
    senderName: input.senderName,
    content: input.content,
    meta: input.meta ?? null,
  });
  emit(input.sessionId, { type: 'message', message });
  return message;
}

/* ------------------------------------------------------------------ */
/* 健康检查                                                            */
/* ------------------------------------------------------------------ */

api.get('/health', (_req, res) => {
  res.json({ ok: true, name: 'story-no-37' });
});

/* ------------------------------------------------------------------ */
/* 模型渠道                                                            */
/* ------------------------------------------------------------------ */

const providerSchema = z.object({
  name: z.string().min(1).max(60),
  kind: z.enum(['openai-compatible']).optional(),
  baseUrl: z.string().max(300).optional(),
  apiKey: z.string().max(500).optional(),
  defaultModel: z.string().max(120).optional(),
});

api.get('/providers', (_req, res) => {
  res.json({ providers: providers.list() });
});

api.post('/providers', (req, res) => {
  const input = parseBody(providerSchema, req);
  const provider = providers.create(input);
  res.status(201).json({ provider });
});

api.patch('/providers/:id', (req, res) => {
  const input = parseBody(providerSchema.partial(), req);
  const patch = { ...input };
  if (patch.apiKey === '') delete patch.apiKey;
  const provider = providers.update(req.params.id!, patch);
  if (!provider) throw new HttpError(404, '找不到该渠道');
  res.json({ provider });
});

api.delete('/providers/:id', (req, res) => {
  const provider = providers.get(req.params.id!);
  if (!provider) throw new HttpError(404, '找不到该渠道');
  const row = db
    .prepare('SELECT COUNT(*) AS c FROM characters WHERE provider_id = ?')
    .get(req.params.id!) as Record<string, unknown>;
  if (Number(row.c) > 0) throw new HttpError(400, '仍有角色在使用该渠道，无法删除');
  providers.remove(req.params.id!);
  res.json({ ok: true });
});

api.post('/providers/:id/test', async (req, res) => {
  const provider = providers.getWithSecret(req.params.id!);
  if (!provider) throw new HttpError(404, '找不到该渠道');
  const body = parseBody(z.object({ model: z.string().max(120).optional() }).partial(), req);
  const model = body.model || provider.defaultModel;
  if (!model) throw new HttpError(400, '请先填写模型名');
  if (!provider.baseUrl) throw new HttpError(400, '请先填写 API 地址');
  try {
    const result = await testProvider({
      provider: {
        id: provider.id,
        kind: provider.kind,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
      },
      model,
      temperature: 0.2,
      maxTokens: 32,
      timeoutMs: 20_000,
    });
    res.json({ ok: true, sample: result.sample });
  } catch (error) {
    res.status(400).json({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
});

/* ------------------------------------------------------------------ */
/* 会话                                                                */
/* ------------------------------------------------------------------ */

const characterInputSchema = z.object({
  /** 留空时自动使用模型名。 */
  name: z.string().max(40).optional(),
  providerId: z.string().min(1),
  model: z.string().max(120).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(64).max(32000).optional(),
  color: z.string().max(20).optional(),
  present: z.boolean().optional(),
  location: z.string().max(80).optional(),
  /** STORY NO.37 模式下的角色卡 key。 */
  cardKey: z.string().max(40).optional(),
});

/**
 * 角色名解析：不主动起名字。
 * 用户没填名字时用模型名（渠道默认模型），同名时自动追加序号。
 */
function resolveCharacterName(
  desired: string | undefined,
  provider: { kind: string; defaultModel: string },
  model: string | undefined,
  takenNames: ReadonlySet<string>,
): string {
  const base =
    (desired ?? '').trim() ||
    (model ?? '').trim() ||
    provider.defaultModel.trim() ||
    '未命名模型';
  if (!takenNames.has(base)) return base;
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base} ${index}`;
    if (!takenNames.has(candidate)) return candidate;
  }
  return `${base} ${Date.now()}`;
}

const createSessionSchema = z.object({
  title: z.string().min(1).max(120),
  setting: z.string().max(20000).optional(),
  phase: z.string().max(40).optional(),
  kind: z.enum(['regular', 'story37']).optional(),
  characters: z.array(characterInputSchema).max(20).optional(),
});

api.get('/sessions', (_req, res) => {
  const list = sessions.list().map((session) => {
    const chars = characters.forSession(session.id);
    return {
      session,
      characters: chars,
      messageCount: messages.count(session.id),
      lastMessageAt: messages.lastAt(session.id),
    };
  });
  res.json({ sessions: list });
});

api.post('/sessions', (req, res) => {
  const input = parseBody(createSessionSchema, req);
  const rawCharacters = input.characters ?? [];
  const kind = input.kind ?? 'regular';

  if (kind === 'story37') {
    if (rawCharacters.length !== 7) {
      throw new HttpError(400, 'STORY NO.37 需要正好 7 名玩家');
    }
    const seenCards = new Set<string>();
    for (const [index, character] of rawCharacters.entries()) {
      const cardKey = character.cardKey;
      if (!cardKey || !STORY37_CARD_MAP[cardKey]) {
        throw new HttpError(400, `第 ${index + 1} 名玩家缺少有效的角色卡`);
      }
      if (seenCards.has(cardKey)) {
        throw new HttpError(400, '角色卡不能重复分配');
      }
      seenCards.add(cardKey);
    }
  }

  const taken = new Set<string>();
  const chars = rawCharacters.map((char, index) => {
    const provider = providers.getWithSecret(char.providerId);
    if (!provider) throw new HttpError(400, `第 ${index + 1} 个角色的模型渠道不存在`);
    const name = resolveCharacterName(char.name, provider, char.model, taken);
    taken.add(name);
    return { ...char, name };
  });
  const created = sessions.create({
    title: input.title,
    setting: input.setting ?? '',
    phase: input.phase,
    kind,
    characters: chars,
    colors: CHARACTER_COLORS,
  });
  res.status(201).json(created);
});

api.get('/sessions/:id', (req, res) => {
  const session = requireSession(req.params.id!);
  res.json({ session, characters: characters.forSession(session.id) });
});

api.patch('/sessions/:id', (req, res) => {
  const input = parseBody(
    z
      .object({
        title: z.string().min(1).max(120).optional(),
        setting: z.string().max(20000).optional(),
        phase: z.string().max(40).optional(),
        status: z.enum(['setup', 'running', 'paused', 'ended']).optional(),
      })
      .partial(),
    req,
  );
  const before = requireSession(req.params.id!);
  const updated = sessions.update(before.id, input);
  if (!updated) throw new HttpError(404, '找不到该会话');

  if (input.phase && input.phase !== before.phase) {
    appendMessage({
      sessionId: before.id,
      channel: 'group',
      senderType: 'system',
      senderName: '系统',
      content: `【阶段】现在进入「${input.phase}」。`,
      meta: { global: true },
    });
  }
  emit(before.id, { type: 'session', session: updated });
  res.json({ session: updated });
});

api.delete('/sessions/:id', (req, res) => {
  requireSession(req.params.id!);
  cancelRun(req.params.id!);
  sessions.remove(req.params.id!);
  res.json({ ok: true });
});

api.post('/sessions/:id/start', (req, res) => {
  const session = requireSession(req.params.id!);
  if (characters.forSession(session.id).length === 0) {
    throw new HttpError(400, '请先添加至少一个 AI 角色');
  }
  const updated = sessions.update(session.id, { status: 'running' });
  appendMessage({
    sessionId: session.id,
    channel: 'group',
    senderType: 'system',
    senderName: '系统',
    content: `【开始】会话「${session.title}」开始。当前阶段：${session.phase}。`,
    meta: { global: true },
  });
  if (updated) emit(session.id, { type: 'session', session: updated });
  res.json({ session: updated });
});

/**
 * STORY NO.37 开局：按剧本顺序发送
 * 群聊开场 → 每名玩家的角色卡私聊 → 群聊公告 → 每名玩家的提问机会私聊。
 * 不会自动推进 AI 回合——之后由 GM 手动发「下一回合」。
 */
api.post('/sessions/:id/story37/start', (req, res) => {
  const session = requireSession(req.params.id!);
  if (session.kind !== 'story37') throw new HttpError(400, '该会话不是 STORY NO.37 模式');
  if (session.status !== 'setup') throw new HttpError(400, '该会话已经开始过了');
  const roster = characters.forSession(session.id);
  if (roster.length !== 7) throw new HttpError(400, 'STORY NO.37 需要正好 7 名玩家');
  const seenCards = new Set<string>();
  for (const character of roster) {
    if (!character.cardKey || !STORY37_CARD_MAP[character.cardKey]) {
      throw new HttpError(400, `玩家「${character.name}」缺少有效的角色卡`);
    }
    if (seenCards.has(character.cardKey)) {
      throw new HttpError(400, '角色卡不能重复分配');
    }
    seenCards.add(character.cardKey);
  }

  const sendGroup = (content: string) =>
    appendMessage({
      sessionId: session.id,
      channel: 'group',
      senderType: 'gm',
      senderName: 'GM',
      content,
    });
  const sendPrivate = (characterId: string, content: string) =>
    appendMessage({
      sessionId: session.id,
      channel: 'private',
      privateWith: characterId,
      senderType: 'gm',
      senderName: 'GM',
      content,
    });

  sendGroup(STORY37_OPENING);
  for (const character of roster) {
    sendPrivate(character.id, buildCardMessage(STORY37_CARD_MAP[character.cardKey!]!));
  }
  sendGroup(STORY37_ANNOUNCEMENT);
  for (const character of roster) {
    sendPrivate(character.id, STORY37_QUESTION_OFFER);
  }

  const updated = sessions.update(session.id, { status: 'running' });
  if (updated) emit(session.id, { type: 'session', session: updated });
  res.json({ ok: true, session: updated });
});
/* 角色                                                                */
/* ------------------------------------------------------------------ */

api.post('/sessions/:id/characters', (req, res) => {
  const session = requireSession(req.params.id!);
  const input = parseBody(characterInputSchema, req);
  const provider = providers.getWithSecret(input.providerId);
  if (!provider) throw new HttpError(400, '模型渠道不存在');
  const existing = characters.forSession(session.id);
  const taken = new Set(existing.map((c) => c.name));
  const name = resolveCharacterName(input.name, provider, input.model, taken);
  const color = input.color || CHARACTER_COLORS[existing.length % CHARACTER_COLORS.length]!;
  const created = characters.create(session.id, { ...input, name, color });
  emit(session.id, { type: 'character', character: created });
  res.status(201).json({ character: created });
});

api.patch('/sessions/:id/characters/:cid', (req, res) => {
  const session = requireSession(req.params.id!);
  // 在场状态必须走 /presence（需要写在场时间线），这里不接受 present 字段。
  const input = parseBody(characterInputSchema.omit({ present: true }).partial(), req);
  const current = characters.get(req.params.cid!);
  if (!current || current.sessionId !== session.id) throw new HttpError(404, '找不到该角色');
  if (input.providerId && !providers.get(input.providerId)) {
    throw new HttpError(400, '模型渠道不存在');
  }
  const updated = characters.update(current.id, input);
  if (updated) emit(session.id, { type: 'character', character: updated });
  res.json({ character: updated });
});

api.delete('/sessions/:id/characters/:cid', (req, res) => {
  const session = requireSession(req.params.id!);
  const current = characters.get(req.params.cid!);
  if (!current || current.sessionId !== session.id) throw new HttpError(404, '找不到该角色');
  characters.remove(current.id);
  res.json({ ok: true });
});

api.patch('/sessions/:id/characters/:cid/presence', (req, res) => {
  const session = requireSession(req.params.id!);
  const input = parseBody(
    z.object({ present: z.boolean(), location: z.string().max(80).optional(), announce: z.boolean().optional() }),
    req,
  );
  const current = characters.get(req.params.cid!);
  if (!current || current.sessionId !== session.id) throw new HttpError(404, '找不到该角色');
  if (current.present === input.present && input.location === undefined) {
    res.json({ character: current });
    return;
  }
  const updated = characters.setPresence(current.id, input.present, input.location);
  if (!updated) throw new HttpError(404, '找不到该角色');
  emit(session.id, { type: 'character', character: updated });
  if (input.announce !== false && current.present !== input.present) {
    appendMessage({
      sessionId: session.id,
      channel: 'group',
      senderType: 'system',
      senderName: '系统',
      content: input.present ? `${updated.name} 回到了现场。` : `${updated.name} 离开了现场。`,
    });
  }
  res.json({ character: updated });
});

/* ------------------------------------------------------------------ */
/* 消息                                                                */
/* ------------------------------------------------------------------ */

api.get('/sessions/:id/messages', (req, res) => {
  const session = requireSession(req.params.id!);
  const channel = req.query.channel;
  const withId = typeof req.query.with === 'string' ? req.query.with : undefined;
  let all = messages.listAll(session.id);
  if (channel === 'group' || channel === 'private') {
    all = all.filter((m) => m.channel === channel);
  }
  if (withId) {
    all = all.filter((m) => m.channel === 'private' && m.privateWith === withId);
  }
  res.json({ messages: all, characters: characters.forSession(session.id) });
});

api.post('/sessions/:id/messages', (req, res) => {
  const session = requireSession(req.params.id!);
  const input = parseBody(
    z.object({
      channel: z.enum(['group', 'private']),
      privateWith: z.string().optional(),
      content: z.string().min(1).max(8000),
    }),
    req,
  );
  if (input.channel === 'private') {
    if (!input.privateWith) throw new HttpError(400, '私聊需要指定对象');
    const target = characters.get(input.privateWith);
    if (!target || target.sessionId !== session.id) throw new HttpError(404, '找不到私聊对象');
  }
  const message = appendMessage({
    sessionId: session.id,
    channel: input.channel,
    privateWith: input.channel === 'private' ? input.privateWith : null,
    senderType: 'gm',
    senderName: 'GM',
    content: input.content,
  });
  res.status(201).json({ message });
});

/* ------------------------------------------------------------------ */
/* 回合引擎                                                            */
/* ------------------------------------------------------------------ */

api.get('/sessions/:id/turns/status', (req, res) => {
  requireSession(req.params.id!);
  res.json({ status: getTurnStatus(req.params.id!) });
});

api.post('/sessions/:id/turns/next', async (req, res) => {
  const session = requireSession(req.params.id!);
  const input = parseBody(z.object({ characterId: z.string().optional() }).partial(), req);
  await runSingleTurn(session.id, input.characterId);
  res.json({ ok: true, status: getTurnStatus(session.id) });
});

api.post('/sessions/:id/turns/auto', async (req, res) => {
  const session = requireSession(req.params.id!);
  const input = parseBody(
    z
      .object({
        rounds: z.number().int().min(1).max(20).optional(),
        maxTurns: z.number().int().min(1).max(200).optional(),
        delayMs: z.number().int().min(0).max(10000).optional(),
      })
      .partial(),
    req,
  );
  const result = await runAuto(session.id, input);
  res.json(result);
});

api.post('/sessions/:id/turns/cancel', (req, res) => {
  const session = requireSession(req.params.id!);
  const cancelled = cancelRun(session.id);
  res.json({ ok: true, cancelled });
});

api.get('/sessions/:id/turns/logs', (req, res) => {
  const session = requireSession(req.params.id!);
  res.json({ logs: turnLogs.list(session.id, 200) });
});

api.get('/sessions/:id/stats', (req, res) => {
  const session = requireSession(req.params.id!);
  res.json(sessionStats(session.id));
});

/** 上下文预览：把某个角色这一回合真正会收到的 system/user 消息原样给 GM 看。 */
api.get('/sessions/:id/characters/:cid/context', (req, res) => {
  const session = requireSession(req.params.id!);
  const character = characters.get(req.params.cid!);
  if (!character || character.sessionId !== session.id) throw new HttpError(404, '找不到该角色');
  const roster = characters.forSession(session.id);
  const context = buildCharacterContext({
    session,
    character,
    roster,
    presentRoster: roster.filter((c) => c.present),
    allMessages: messages.listAll(session.id),
    presenceEvents: presenceEvents.all(session.id),
  });
  res.json({
    character,
    messages: context.messages,
    visibleGroupSeq: context.groupSeq,
    visiblePrivateSeq: context.privateSeq,
  });
});

/* ------------------------------------------------------------------ */
/* SSE                                                                 */
/* ------------------------------------------------------------------ */

api.get('/sessions/:id/events', (req, res) => {
  const session = requireSession(req.params.id!);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('event: ready\ndata: {"ok":true}\n\n');
  const cleanup = addSseClient(session.id, res);
  req.on('close', cleanup);
});
