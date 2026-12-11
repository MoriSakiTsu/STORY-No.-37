import type {
  AiAction,
  AiActionName,
  Character,
  ChatMessage,
  GameSession,
  LlmMessage,
  MessageMeta,
  ServerEvent,
  TurnStatus,
} from '../../shared/types';
import { config } from '../config';
import { characters, messages, presenceEvents, providers, sessions, turnLogs } from '../db';
import { HttpError } from '../lib/http';
import { chatComplete, LlmError } from '../llm/client';
import { mockAction } from '../llm/mock';
import { buildRepairPrompt } from '../prompts/systemPrompt';
import { buildCharacterContext, gmOnlyMeta } from './context';
import { parseAction, validateSemantics } from './protocol';
import { broadcast } from './stream';

export class ProtocolError extends Error {
  constructor(
    readonly raw: string,
    message: string,
  ) {
    super(message);
    this.name = 'ProtocolError';
  }
}

interface ActiveRun {
  controller: AbortController;
  mode: 'single' | 'auto';
}

const active = new Map<string, ActiveRun>();

export function getTurnStatus(sessionId: string): TurnStatus {
  const session = sessions.get(sessionId);
  return {
    sessionId,
    running: active.has(sessionId),
    currentCharacterId: null,
    round: session?.round ?? 1,
  };
}

export function isSessionBusy(sessionId: string): boolean {
  return active.has(sessionId);
}

function emitStatus(sessionId: string, running: boolean, currentCharacterId: string | null): void {
  const session = sessions.get(sessionId);
  const status: TurnStatus = {
    sessionId,
    running,
    currentCharacterId,
    round: session?.round ?? 1,
  };
  broadcast(sessionId, { type: 'turn-status', status });
}

function requireSession(sessionId: string): GameSession {
  const session = sessions.get(sessionId);
  if (!session) throw new HttpError(404, '找不到该会话');
  return session;
}

function emit(sessionId: string, event: ServerEvent): void {
  broadcast(sessionId, event);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function appendGroupSystem(sessionId: string, content: string, meta: MessageMeta = {}): ChatMessage {
  const message = messages.append({
    sessionId,
    channel: 'group',
    senderType: 'system',
    senderName: '系统',
    content,
    meta,
  });
  emit(sessionId, { type: 'message', message });
  return message;
}

function appendPrivateGmNote(
  sessionId: string,
  characterId: string,
  content: string,
  meta: MessageMeta = {},
): ChatMessage {
  const message = messages.append({
    sessionId,
    channel: 'private',
    privateWith: characterId,
    senderType: 'system',
    senderName: '系统',
    content,
    meta: gmOnlyMeta(meta),
  });
  emit(sessionId, { type: 'message', message });
  return message;
}

/* ------------------------------------------------------------------ */
/* 模型调用                                                            */
/* ------------------------------------------------------------------ */

interface RequestActionInput {
  session: GameSession;
  character: Character;
  provider: NonNullable<ReturnType<typeof providers.getWithSecret>>;
  model: string;
  baseMessages: LlmMessage[];
  visibleMessages: Parameters<typeof mockAction>[0]['visibleMessages'];
  signal: AbortSignal;
}

async function requestAction(input: RequestActionInput): Promise<{ action: AiAction; raw: string }> {
  const { session, character, provider, model, baseMessages, signal, visibleMessages } = input;
  const working = [...baseMessages];
  let lastRaw = '';
  let lastError = '';

  for (let attempt = 0; attempt < 2; attempt += 1) {
    let raw: string;
    if (provider.kind === 'mock') {
      raw = mockAction({
        characterId: character.id,
        characterName: character.name,
        present: character.present,
        phase: session.phase,
        round: session.round,
        turnCount: messages.count(session.id),
        visibleMessages,
      }).raw;
    } else {
      try {
        raw = await chatComplete({
          provider: { id: provider.id, kind: provider.kind, baseUrl: provider.baseUrl, apiKey: provider.apiKey },
          model,
          temperature: character.temperature,
          maxTokens: character.maxTokens,
          messages: working,
          signal,
          timeoutMs: config.turnTimeoutMs,
        });
      } catch (error) {
        if (signal.aborted) throw error;
        if (!(error instanceof LlmError) || attempt > 0) throw error;
        // 网络/服务端抖动：退避后重试一次
        await sleep(1200, signal);
        raw = await chatComplete({
          provider: { id: provider.id, kind: provider.kind, baseUrl: provider.baseUrl, apiKey: provider.apiKey },
          model,
          temperature: character.temperature,
          maxTokens: character.maxTokens,
          messages: working,
          signal,
          timeoutMs: config.turnTimeoutMs,
        });
      }
    }

    lastRaw = raw;
    const parsed = parseAction(raw);
    if (parsed.ok) {
      const semantic = validateSemantics(parsed.action, character.present);
      if (!semantic) return { action: parsed.action, raw };
      lastError = semantic;
    } else {
      lastError = parsed.error;
    }

    if (attempt === 0) {
      working.push({ role: 'assistant', content: raw });
      working.push({
        role: 'user',
        content: `${buildRepairPrompt(raw)}\n\n另外：${lastError}`,
      });
    }
  }

  throw new ProtocolError(lastRaw, `两次输出都不符合协议：${lastError}`);
}

/* ------------------------------------------------------------------ */
/* 应用行动                                                            */
/* ------------------------------------------------------------------ */

function applyAction(
  sessionId: string,
  character: Character,
  action: AiAction,
  presentBefore: boolean,
): { announcedPresence: boolean } {
  const meta = {
    action: action.action as AiActionName,
    ...(action.thought ? { thought: action.thought } : {}),
    ...(action.action_detail ? { actionDetail: action.action_detail } : {}),
  };

  switch (action.action) {
    case 'speak_group': {
      const message = messages.append({
        sessionId,
        channel: 'group',
        senderType: 'character',
        senderId: character.id,
        senderName: character.name,
        content: action.content!.trim(),
        meta,
      });
      emit(sessionId, { type: 'message', message });
      return { announcedPresence: false };
    }
    case 'speak_private': {
      const message = messages.append({
        sessionId,
        channel: 'private',
        privateWith: character.id,
        senderType: 'character',
        senderId: character.id,
        senderName: character.name,
        content: action.content!.trim(),
        meta,
      });
      emit(sessionId, { type: 'message', message });
      return { announcedPresence: false };
    }
    case 'stay_silent':
      return { announcedPresence: false };
    case 'leave_scene': {
      if (!presentBefore) return { announcedPresence: false };
      const updated = characters.setPresence(character.id, false, character.location);
      if (!updated) return { announcedPresence: false };
      emit(sessionId, { type: 'character', character: updated });
      appendGroupSystem(sessionId, `${character.name} 离开了现场。`);
      if (action.action_detail) {
        appendPrivateGmNote(sessionId, character.id, `【场外行动】${character.name}：${action.action_detail}`);
      }
      return { announcedPresence: true };
    }
    case 'enter_scene': {
      if (presentBefore) return { announcedPresence: false };
      const updated = characters.setPresence(character.id, true, character.location);
      if (!updated) return { announcedPresence: false };
      emit(sessionId, { type: 'character', character: updated });
      appendGroupSystem(sessionId, `${character.name} 回到了现场。`);
      return { announcedPresence: true };
    }
    default:
      return { announcedPresence: false };
  }
}

/* ------------------------------------------------------------------ */
/* 执行单回合                                                          */
/* ------------------------------------------------------------------ */

function finishTurn(
  sessionId: string,
  characterId: string,
  action: AiActionName | null,
  error: string | undefined,
  advance = true,
): void {
  if (advance) {
    sessions.advanceTurn(sessionId, characterId);
    const session = sessions.get(sessionId);
    if (session) emit(sessionId, { type: 'session', session });
  }
  emit(sessionId, { type: 'turn-end', characterId, action, ...(error ? { error } : {}) });
}

async function executeTurn(sessionId: string, characterId: string, signal: AbortSignal): Promise<void> {
  const session = requireSession(sessionId);
  const character = characters.get(characterId);
  if (!character || character.sessionId !== sessionId) {
    throw new HttpError(404, '该会话中找不到这个角色');
  }

  const provider = providers.getWithSecret(character.providerId);
  const model = character.model || provider?.defaultModel || '';
  emit(sessionId, { type: 'turn-start', characterId, round: session.round });

  const startedAt = Date.now();
  let appliedAction: AiActionName | null = null;
  let errorMessage: string | undefined;
  let aborted = false;

  try {
    if (!provider) throw new Error('该角色配置的模型渠道不存在，请到「设置」中检查');
    if (!model) throw new Error('该角色没有指定模型名');

    const roster = characters.forSession(sessionId);
    const presentRoster = roster.filter((c) => c.present);
    const context = buildCharacterContext({
      session,
      character,
      roster,
      presentRoster,
      allMessages: messages.listAll(sessionId),
      presenceEvents: presenceEvents.all(sessionId),
    });

    const { action, raw } = await requestAction({
      session,
      character,
      provider,
      model,
      baseMessages: context.messages,
      visibleMessages: context.visibleMessages,
      signal,
    });

    applyAction(sessionId, character, action, character.present);
    appliedAction = action.action;

    turnLogs.add({
      sessionId,
      characterId: character.id,
      characterName: character.name,
      round: session.round,
      action: action.action,
      thought: action.thought || null,
      rawOutput: raw,
      error: null,
      latencyMs: Date.now() - startedAt,
    });

    const refreshed = characters.get(characterId);
    if (refreshed) emit(sessionId, { type: 'character', character: refreshed });
  } catch (error) {
    if (signal.aborted) {
      aborted = true;
      errorMessage = '本轮生成已取消';
    } else {
      errorMessage = error instanceof Error ? error.message : String(error);
      const raw = error instanceof ProtocolError ? error.raw : null;
      turnLogs.add({
        sessionId,
        characterId: character.id,
        characterName: character.name,
        round: session.round,
        action: null,
        thought: null,
        rawOutput: raw,
        error: errorMessage,
        latencyMs: Date.now() - startedAt,
      });
      appendPrivateGmNote(
        sessionId,
        character.id,
        `【行动失败】${character.name} 本回合没有完成行动：${errorMessage}`,
        { error: errorMessage },
      );
    }
  } finally {
    finishTurn(sessionId, character.id, appliedAction, errorMessage, !aborted);
  }
}

/* ------------------------------------------------------------------ */
/* 对外接口                                                            */
/* ------------------------------------------------------------------ */

export async function runSingleTurn(sessionId: string, characterId?: string): Promise<void> {
  if (active.has(sessionId)) throw new HttpError(409, '该会话正在生成中，请先等待或取消');
  const session = requireSession(sessionId);
  const roster = characters.forSession(sessionId);
  const order = session.turnOrder.filter((id) => roster.some((c) => c.id === id));
  const target = characterId ?? order[session.turnIndex % Math.max(order.length, 1)];
  if (!target) throw new HttpError(400, '本局还没有可行动的角色');

  const controller = new AbortController();
  active.set(sessionId, { controller, mode: 'single' });
  emitStatus(sessionId, true, target);
  try {
    await executeTurn(sessionId, target, controller.signal);
  } finally {
    active.delete(sessionId);
    emitStatus(sessionId, false, null);
  }
}

export interface AutoRunOptions {
  rounds?: number;
  maxTurns?: number;
  delayMs?: number;
}

export interface AutoRunResult {
  turnsRun: number;
  aborted: boolean;
}

/**
 * 自动推进：按回合顺序依次让每个角色行动。
 * 这是一次「导演式」连播：默认 1 轮（每人一次），也可指定多轮。
 */
export async function runAuto(sessionId: string, options: AutoRunOptions = {}): Promise<AutoRunResult> {
  if (active.has(sessionId)) throw new HttpError(409, '该会话正在生成中，请先等待或取消');
  const session0 = requireSession(sessionId);
  const roster = characters.forSession(sessionId);
  const order = session0.turnOrder.filter((id) => roster.some((c) => c.id === id));
  if (order.length === 0) throw new HttpError(400, '本局还没有可行动的角色');

  const rounds = Math.max(1, Math.min(options.rounds ?? 1, 20));
  const maxTurns = Math.max(1, Math.min(options.maxTurns ?? rounds * order.length, 400));
  const delayMs = Math.max(0, Math.min(options.delayMs ?? 400, 10_000));

  const controller = new AbortController();
  active.set(sessionId, { controller, mode: 'auto' });
  emitStatus(sessionId, true, null);

  let turnsRun = 0;
  let aborted = false;
  try {
    for (let i = 0; i < maxTurns; i += 1) {
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
      const session = sessions.get(sessionId);
      if (!session) break;
      const currentRoster = characters.forSession(sessionId);
      const currentOrder = session.turnOrder.filter((id) => currentRoster.some((c) => c.id === id));
      if (currentOrder.length === 0) break;
      const target = currentOrder[session.turnIndex % currentOrder.length]!;
      await executeTurn(sessionId, target, controller.signal);
      turnsRun += 1;
      if (controller.signal.aborted) {
        aborted = true;
        break;
      }
      if (i < maxTurns - 1 && delayMs > 0) {
        try {
          await sleep(delayMs, controller.signal);
        } catch {
          aborted = true;
          break;
        }
      }
    }
  } finally {
    active.delete(sessionId);
    emitStatus(sessionId, false, null);
  }

  return { turnsRun, aborted };
}

export function cancelRun(sessionId: string): boolean {
  const run = active.get(sessionId);
  if (!run) return false;
  run.controller.abort();
  return true;
}
