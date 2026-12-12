import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { dbPath } from './config';
import type {
  Character,
  CharacterStats,
  ChatMessage,
  GameSession,
  MessageMeta,
  Provider,
  ProviderInput,
  SessionKind,
  SessionStats,
  SessionStatus,
  TurnLog,
} from '../shared/types';

type Row = Record<string, unknown>;

const now = () => Date.now();

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'openai-compatible',
    base_url TEXT NOT NULL DEFAULT '',
    api_key TEXT NOT NULL DEFAULT '',
    default_model TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    setting TEXT NOT NULL DEFAULT '',
    phase TEXT NOT NULL DEFAULT '开场',
    status TEXT NOT NULL DEFAULT 'setup',
    round INTEGER NOT NULL DEFAULT 1,
    turn_index INTEGER NOT NULL DEFAULT 0,
    turn_order TEXT NOT NULL DEFAULT '[]',
    next_seq INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    provider_id TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    temperature REAL NOT NULL DEFAULT 0.8,
    max_tokens INTEGER NOT NULL DEFAULT 1024,
    present INTEGER NOT NULL DEFAULT 1,
    location TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    channel TEXT NOT NULL,
    private_with TEXT,
    sender_type TEXT NOT NULL,
    sender_id TEXT,
    sender_name TEXT NOT NULL,
    content TEXT NOT NULL,
    meta TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_session_seq ON messages(session_id, seq);
  CREATE INDEX IF NOT EXISTS idx_messages_private ON messages(session_id, private_with, seq);

  CREATE TABLE IF NOT EXISTS presence_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    present INTEGER NOT NULL,
    location TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_presence_session_char ON presence_events(session_id, character_id, seq);

  CREATE TABLE IF NOT EXISTS turn_logs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    character_id TEXT NOT NULL,
    character_name TEXT NOT NULL,
    round INTEGER NOT NULL,
    action TEXT,
    thought TEXT,
    raw_output TEXT,
    error TEXT,
    latency_ms INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_turn_logs_session ON turn_logs(session_id, created_at);
`);

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || value.length === 0) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** 旧数据库补列（轻量迁移）。 */
function ensureColumn(table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Row[];
  if (columns.some((row) => String(row.name) === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
}

ensureColumn('sessions', 'kind', "kind TEXT NOT NULL DEFAULT 'regular'");
ensureColumn('characters', 'card_key', 'card_key TEXT');

function uuid(): string {
  return randomUUID();
}

/* ------------------------------------------------------------------ */
/* providers                                                           */
/* ------------------------------------------------------------------ */

const maskKey = (key: string): string => {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 3)}****${key.slice(-4)}`;
};

function mapProvider(row: Row): Provider & { apiKey: string } {
  return {
    id: String(row.id),
    name: String(row.name),
    kind: row.kind === 'mock' ? 'mock' : 'openai-compatible',
    baseUrl: String(row.base_url ?? ''),
    apiKey: String(row.api_key ?? ''),
    apiKeyMasked: maskKey(String(row.api_key ?? '')),
    defaultModel: String(row.default_model ?? ''),
    createdAt: Number(row.created_at),
  };
}

export const providers = {
  list(): Provider[] {
    const rows = db.prepare('SELECT * FROM providers ORDER BY created_at ASC').all() as Row[];
    return rows.map((r) => {
      const { apiKey: _secret, ...pub } = mapProvider(r);
      return pub;
    });
  },

  /** 服务端内部使用：返回真实 key。 */
  getWithSecret(id: string): (Provider & { apiKey: string }) | null {
    const row = db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as Row | undefined;
    return row ? mapProvider(row) : null;
  },

  get(id: string): Provider | null {
    const p = providers.getWithSecret(id);
    if (!p) return null;
    const { apiKey: _secret, ...pub } = p;
    return pub;
  },

  create(input: ProviderInput): Provider {
    const id = uuid();
    db.prepare(
      `INSERT INTO providers (id, name, kind, base_url, api_key, default_model, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.name,
      input.kind ?? 'openai-compatible',
      input.baseUrl ?? '',
      input.apiKey ?? '',
      input.defaultModel ?? '',
      now(),
    );
    return providers.get(id)!;
  },

  update(id: string, input: Partial<ProviderInput>): Provider | null {
    const current = providers.getWithSecret(id);
    if (!current) return null;
    db.prepare(
      `UPDATE providers SET name = ?, kind = ?, base_url = ?, api_key = ?, default_model = ? WHERE id = ?`,
    ).run(
      input.name ?? current.name,
      input.kind ?? current.kind,
      input.baseUrl ?? current.baseUrl,
      input.apiKey ?? current.apiKey,
      input.defaultModel ?? current.defaultModel,
      id,
    );
    return providers.get(id);
  },

  remove(id: string): void {
    db.prepare('DELETE FROM providers WHERE id = ?').run(id);
  },

  /**
   * 仅供自动化测试使用（STORY37_TEST=1）：创建一个免密钥的模拟渠道。
   * 用户界面中不提供该渠道，也不会在普通启动时创建。
   */
  ensureTestMock(): void {
    const existing = db.prepare(`SELECT id FROM providers WHERE kind = 'mock' LIMIT 1`).get();
    if (existing) return;
    providers.create({
      name: '测试用模拟模型',
      kind: 'mock',
      baseUrl: '',
      apiKey: '',
      defaultModel: 'mock-roleplay-1',
    });
  },

  /** 清理旧版本自动创建在用户数据库里的模拟模型渠道。 */
  removeLegacyMockProviders(): void {
    db.prepare(`DELETE FROM providers WHERE kind = 'mock'`).run();
  },
};

/* ------------------------------------------------------------------ */
/* sessions / characters                                               */
/* ------------------------------------------------------------------ */

function mapSession(row: Row): GameSession {
  return {
    id: String(row.id),
    title: String(row.title),
    setting: String(row.setting ?? ''),
    phase: String(row.phase ?? '开场'),
    status: row.status as SessionStatus,
    kind: row.kind === 'story37' ? 'story37' : 'regular',
    round: Number(row.round),
    turnIndex: Number(row.turn_index),
    turnOrder: parseJson<string[]>(row.turn_order, []),
    nextSeq: Number(row.next_seq),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function mapCharacter(row: Row): Character {
  const providerId = String(row.provider_id ?? '');
  const provider = providerId ? providers.get(providerId) : null;
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    name: String(row.name),
    providerId,
    providerName: provider?.name ?? '（已删除的渠道）',
    model: String(row.model ?? ''),
    temperature: Number(row.temperature),
    maxTokens: Number(row.max_tokens),
    present: Number(row.present) === 1,
    location: String(row.location ?? ''),
    color: String(row.color ?? ''),
    sortOrder: Number(row.sort_order),
    cardKey: row.card_key ? String(row.card_key) : null,
    createdAt: Number(row.created_at),
  };
}

export const sessions = {
  list(): GameSession[] {
    const rows = db
      .prepare('SELECT * FROM sessions ORDER BY updated_at DESC')
      .all() as Row[];
    return rows.map(mapSession);
  },

  get(id: string): GameSession | null {
    const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as Row | undefined;
    return row ? mapSession(row) : null;
  },

  create(input: {
    title: string;
    setting: string;
    phase?: string;
    kind?: SessionKind;
    characters: Array<{
      name: string;
      providerId: string;
      model?: string;
      temperature?: number;
      maxTokens?: number;
      color?: string;
      present?: boolean;
      location?: string;
      cardKey?: string | null;
    }>;
    colors: readonly string[];
  }): { session: GameSession; characters: Character[] } {
    const id = uuid();
    const timestamp = now();
    const order: string[] = [];
    const charIds: string[] = [];
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO sessions (id, title, setting, phase, status, kind, round, turn_index, turn_order, next_seq, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'setup', ?, 1, 0, '[]', 1, ?, ?)`,
      ).run(
        id,
        input.title,
        input.setting,
        input.phase ?? '开场',
        input.kind ?? 'regular',
        timestamp,
        timestamp,
      );

      input.characters.forEach((c, index) => {
        const cid = uuid();
        const color = c.color || input.colors[index % input.colors.length] || '#7aa2ff';
        const present = c.present !== false;
        db.prepare(
          `INSERT INTO characters (id, session_id, name, provider_id, model, temperature, max_tokens, present, location, color, card_key, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          cid,
          id,
          c.name,
          c.providerId,
          c.model ?? '',
          c.temperature ?? 0.8,
          c.maxTokens ?? 1024,
          present ? 1 : 0,
          c.location ?? '',
          color,
          c.cardKey ?? null,
          index,
          timestamp,
        );
        order.push(cid);
        charIds.push(cid);
        presenceEvents.add(id, cid, 1, present, c.location ?? '', timestamp);
      });

      db.prepare('UPDATE sessions SET turn_order = ? WHERE id = ?').run(
        JSON.stringify(order),
        id,
      );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { session: sessions.get(id)!, characters: characters.forSession(id) };
  },

  update(
    id: string,
    patch: Partial<Pick<GameSession, 'title' | 'setting' | 'phase' | 'status'>>,
  ): GameSession | null {
    const current = sessions.get(id);
    if (!current) return null;
    db.prepare(
      `UPDATE sessions SET title = ?, setting = ?, phase = ?, status = ?, updated_at = ? WHERE id = ?`,
    ).run(
      patch.title ?? current.title,
      patch.setting ?? current.setting,
      patch.phase ?? current.phase,
      patch.status ?? current.status,
      now(),
      id,
    );
    return sessions.get(id);
  },

  advanceTurn(id: string, characterId: string): GameSession | null {
    const current = sessions.get(id);
    if (!current) return null;
    const order = current.turnOrder;
    const index = order.indexOf(characterId);
    const nextIndex = index === -1 ? 0 : (index + 1) % Math.max(order.length, 1);
    const wrapped = index !== -1 && nextIndex === 0;
    db.prepare(
      `UPDATE sessions SET turn_index = ?, round = ?, updated_at = ? WHERE id = ?`,
    ).run(nextIndex, wrapped ? current.round + 1 : current.round, now(), id);
    return sessions.get(id);
  },

  setTurn(id: string, turnIndex: number): GameSession | null {
    db.prepare('UPDATE sessions SET turn_index = ?, updated_at = ? WHERE id = ?').run(
      turnIndex,
      now(),
      id,
    );
    return sessions.get(id);
  },

  remove(id: string): void {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  },

  /** 分配下一个消息序号，并同步更新 session。调用方需自行保证事务/串行。 */
  takeSeq(id: string): number {
    const session = sessions.get(id);
    if (!session) throw new Error(`session ${id} not found`);
    db.prepare('UPDATE sessions SET next_seq = next_seq + 1, updated_at = ? WHERE id = ?').run(
      now(),
      id,
    );
    return session.nextSeq;
  },

  peekSeq(id: string): number {
    const session = sessions.get(id);
    if (!session) throw new Error(`session ${id} not found`);
    return session.nextSeq;
  },
};

export const characters = {
  forSession(sessionId: string): Character[] {
    const rows = db
      .prepare('SELECT * FROM characters WHERE session_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(sessionId) as Row[];
    return rows.map(mapCharacter);
  },

  get(id: string): Character | null {
    const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(id) as Row | undefined;
    return row ? mapCharacter(row) : null;
  },

  create(
    sessionId: string,
    input: {
      name: string;
      providerId: string;
      model?: string;
      temperature?: number;
      maxTokens?: number;
      color?: string;
      present?: boolean;
      location?: string;
      cardKey?: string | null;
    },
  ): Character {
    const max = db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM characters WHERE session_id = ?')
      .get(sessionId) as Row;
    const id = uuid();
    const present = input.present !== false;
    db.prepare(
      `INSERT INTO characters (id, session_id, name, provider_id, model, temperature, max_tokens, present, location, color, card_key, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      sessionId,
      input.name,
      input.providerId,
      input.model ?? '',
      input.temperature ?? 0.8,
      input.maxTokens ?? 1024,
      present ? 1 : 0,
      input.location ?? '',
      input.color ?? '',
      input.cardKey ?? null,
      Number(max.m) + 1,
      now(),
    );
    const session = sessions.get(sessionId);
    if (session) {
      const order = [...session.turnOrder, id];
      db.prepare('UPDATE sessions SET turn_order = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(order),
        now(),
        sessionId,
      );
    }
    presenceEvents.add(sessionId, id, sessions.peekSeq(sessionId), present, input.location ?? '', now());
    return characters.get(id)!;
  },

  update(id: string, patch: Partial<Pick<Character, 'name' | 'providerId' | 'model' | 'temperature' | 'maxTokens' | 'color' | 'location'>>): Character | null {
    const current = characters.get(id);
    if (!current) return null;
    db.prepare(
      `UPDATE characters SET name = ?, provider_id = ?, model = ?, temperature = ?, max_tokens = ?, color = ?, location = ? WHERE id = ?`,
    ).run(
      patch.name ?? current.name,
      patch.providerId ?? current.providerId,
      patch.model ?? current.model,
      patch.temperature ?? current.temperature,
      patch.maxTokens ?? current.maxTokens,
      patch.color ?? current.color,
      patch.location ?? current.location,
      id,
    );
    db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(now(), current.sessionId);
    return characters.get(id);
  },

  /** 修改在场状态（同时写入在场时间线，供可见性引擎使用）。 */
  setPresence(id: string, present: boolean, location?: string): Character | null {
    const current = characters.get(id);
    if (!current) return null;
    const loc = location ?? current.location;
    db.prepare('UPDATE characters SET present = ?, location = ? WHERE id = ?').run(
      present ? 1 : 0,
      loc,
      id,
    );
    presenceEvents.add(current.sessionId, id, sessions.peekSeq(current.sessionId), present, loc);
    db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(now(), current.sessionId);
    return characters.get(id);
  },

  remove(id: string): void {
    const current = characters.get(id);
    if (!current) return;
    db.prepare('DELETE FROM characters WHERE id = ?').run(id);
    const session = sessions.get(current.sessionId);
    if (session) {
      const order = session.turnOrder.filter((cid) => cid !== id);
      db.prepare('UPDATE sessions SET turn_order = ?, updated_at = ? WHERE id = ?').run(
        JSON.stringify(order),
        now(),
        current.sessionId,
      );
    }
  },
};

export const presenceEvents = {
  add(sessionId: string, characterId: string, seq: number, present: boolean, location: string, createdAt = now()): void {
    db.prepare(
      `INSERT INTO presence_events (session_id, character_id, seq, present, location, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(sessionId, characterId, seq, present ? 1 : 0, location, createdAt);
  },

  all(sessionId: string): Array<{ characterId: string; seq: number; present: boolean; location: string }> {
    const rows = db
      .prepare('SELECT * FROM presence_events WHERE session_id = ? ORDER BY seq ASC, id ASC')
      .all(sessionId) as Row[];
    return rows.map((r) => ({
      characterId: String(r.character_id),
      seq: Number(r.seq),
      present: Number(r.present) === 1,
      location: String(r.location ?? ''),
    }));
  },
};

/* ------------------------------------------------------------------ */
/* messages                                                            */
/* ------------------------------------------------------------------ */

function mapMessage(row: Row): ChatMessage {
  return {
    id: String(row.id),
    sessionId: String(row.session_id),
    seq: Number(row.seq),
    channel: row.channel === 'private' ? 'private' : 'group',
    privateWith: row.private_with ? String(row.private_with) : null,
    senderType: row.sender_type as ChatMessage['senderType'],
    senderId: row.sender_id ? String(row.sender_id) : null,
    senderName: String(row.sender_name),
    content: String(row.content),
    meta: parseJson<MessageMeta | null>(row.meta, null),
    createdAt: Number(row.created_at),
  };
}

export const messages = {
  append(input: {
    sessionId: string;
    channel: ChatMessage['channel'];
    privateWith?: string | null;
    senderType: ChatMessage['senderType'];
    senderId?: string | null;
    senderName: string;
    content: string;
    meta?: MessageMeta | null;
    createdAt?: number;
  }): ChatMessage {
    const id = uuid();
    const seq = sessions.takeSeq(input.sessionId);
    const createdAt = input.createdAt ?? now();
    db.prepare(
      `INSERT INTO messages (id, session_id, seq, channel, private_with, sender_type, sender_id, sender_name, content, meta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.sessionId,
      seq,
      input.channel,
      input.privateWith ?? null,
      input.senderType,
      input.senderId ?? null,
      input.senderName,
      input.content,
      input.meta ? JSON.stringify(input.meta) : null,
      createdAt,
    );
    return mapMessage(
      db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as Row,
    );
  },

  list(sessionId: string, limit = 2000): ChatMessage[] {
    const rows = db
      .prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY seq ASC LIMIT ?')
      .all(sessionId, limit) as Row[];
    return rows.map(mapMessage);
  },

  listAll(sessionId: string): ChatMessage[] {
    const rows = db
      .prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY seq ASC')
      .all(sessionId) as Row[];
    return rows.map(mapMessage);
  },

  count(sessionId: string): number {
    const row = db
      .prepare('SELECT COUNT(*) AS c FROM messages WHERE session_id = ?')
      .get(sessionId) as Row;
    return Number(row.c);
  },

  lastAt(sessionId: string): number | null {
    const row = db
      .prepare('SELECT MAX(created_at) AS t FROM messages WHERE session_id = ?')
      .get(sessionId) as Row;
    return row.t === null ? null : Number(row.t);
  },
};

/* ------------------------------------------------------------------ */
/* turn audit logs                                                     */
/* ------------------------------------------------------------------ */

export const turnLogs = {
  add(input: Omit<TurnLog, 'id' | 'createdAt'> & { createdAt?: number }): void {
    db.prepare(
      `INSERT INTO turn_logs (id, session_id, character_id, character_name, round, action, thought, raw_output, error, latency_ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      uuid(),
      input.sessionId,
      input.characterId,
      input.characterName,
      input.round,
      input.action,
      input.thought,
      input.rawOutput,
      input.error,
      input.latencyMs,
      input.createdAt ?? now(),
    );
  },

  list(sessionId: string, limit = 200): TurnLog[] {
    const rows = db
      .prepare('SELECT * FROM turn_logs WHERE session_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(sessionId, limit) as Row[];
    return rows.map((r) => ({
      id: String(r.id),
      sessionId: String(r.session_id),
      characterId: String(r.character_id),
      characterName: String(r.character_name),
      round: Number(r.round),
      action: r.action === null ? null : String(r.action),
      thought: r.thought === null ? null : String(r.thought),
      rawOutput: r.raw_output === null ? null : String(r.raw_output),
      error: r.error === null ? null : String(r.error),
      latencyMs: r.latency_ms === null ? null : Number(r.latency_ms),
      createdAt: Number(r.created_at),
    }));
  },
};

/* ------------------------------------------------------------------ */
/* 观察统计（给「观察台」用）                                          */
/* ------------------------------------------------------------------ */

export function sessionStats(sessionId: string): SessionStats {
  const chars = characters.forSession(sessionId);
  const msgRows = db
    .prepare(
      `SELECT sender_id AS id, channel, COUNT(*) AS c FROM messages
       WHERE session_id = ? AND sender_type = 'character'
       GROUP BY sender_id, channel`,
    )
    .all(sessionId) as Row[];
  const logRows = db
    .prepare(
      `SELECT character_id AS id, action, error, latency_ms FROM turn_logs WHERE session_id = ?`,
    )
    .all(sessionId) as Row[];

  const byId = new Map<string, CharacterStats>();
  for (const c of chars) {
    byId.set(c.id, {
      characterId: c.id,
      name: c.name,
      color: c.color,
      present: c.present,
      groupMessages: 0,
      privateMessages: 0,
      turns: 0,
      errors: 0,
      actions: {},
      avgLatencyMs: null,
    });
  }
  for (const row of msgRows) {
    const stat = byId.get(String(row.id));
    if (!stat) continue;
    if (String(row.channel) === 'group') stat.groupMessages += Number(row.c);
    else stat.privateMessages += Number(row.c);
  }
  const latency = new Map<string, number[]>();
  for (const row of logRows) {
    const stat = byId.get(String(row.id));
    if (!stat) continue;
    stat.turns += 1;
    if (row.error) stat.errors += 1;
    const action = row.action ? String(row.action) : 'failed';
    stat.actions[action] = (stat.actions[action] ?? 0) + 1;
    if (row.latency_ms !== null) {
      const list = latency.get(String(row.id)) ?? [];
      list.push(Number(row.latency_ms));
      latency.set(String(row.id), list);
    }
  }
  for (const [id, values] of latency) {
    const stat = byId.get(id);
    if (!stat || values.length === 0) continue;
    stat.avgLatencyMs = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  }

  return {
    characters: [...byId.values()],
    totalTurns: logRows.length,
    totalMessages: messages.count(sessionId),
  };
}
