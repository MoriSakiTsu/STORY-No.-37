/**
 * node:sqlite 的浏览器端替身：用 sql.js（SQLite 编译成 WASM）实现
 * server/db.ts 用到的那部分 API（exec / prepare().run/get/all）。
 *
 * 数据持久化：sql.js 是内存数据库，每次写入后把数据库导出为字节，
 * 去抖后写入 IndexedDB；启动时再读回。
 */
import type { Database, SqlValue } from 'sql.js';

type Row = Record<string, unknown>;
type SqlParam = SqlValue | boolean | undefined;

const IDB_NAME = 'story37-local';
const IDB_STORE = 'kv';
const DB_KEY = 'database';

let sqlite: Database | null = null;
let onDirty: (() => void) | null = null;

/** 由 localServer 在初始化完成后设置：任何写操作后触发（已去抖）。 */
export function setDirtyHandler(handler: () => void): void {
  onDirty = handler;
}

export function getDatabase(): Database {
  if (!sqlite) throw new Error('本地数据库尚未初始化');
  return sqlite;
}

/* --------------------------- IndexedDB 读写 --------------------------- */

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('打开本地数据库失败'));
  });
}

export async function loadDatabaseBytes(): Promise<Uint8Array | null> {
  try {
    const db = await openIdb();
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const request = tx.objectStore(IDB_STORE).get(DB_KEY);
      request.onsuccess = () => {
        const value: unknown = request.result;
        resolve(value instanceof Uint8Array ? value : null);
      };
      request.onerror = () => reject(request.error ?? new Error('读取本地数据库失败'));
    });
  } catch {
    return null;
  }
}

export async function saveDatabaseBytes(bytes: Uint8Array): Promise<void> {
  const db = await openIdb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(bytes, DB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('写入本地数据库失败'));
  });
}

/* ------------------------- 初始化 / 兼容层 ---------------------------- */

export async function initSqlite(
  initSqlJs: (config?: Record<string, unknown>) => Promise<{ Database: new (data?: Uint8Array) => Database }>,
): Promise<void> {
  const SQL = await initSqlJs({});
  const existing = await loadDatabaseBytes();
  sqlite = existing ? new SQL.Database(existing) : new SQL.Database();
}

function notifyWrite(): void {
  onDirty?.();
}

function normalizeParams(params: SqlParam[]): SqlValue[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value as SqlValue;
  });
}

function toRow(statement: { getAsObject(): Record<string, SqlValue> }): Row {
  return statement.getAsObject() as Row;
}

/** 与 node:sqlite 的 prepared statement 兼容的最小子集。 */
export class StatementSync {
  constructor(
    private readonly db: Database,
    private readonly sql: string,
  ) {}

  run(...params: SqlParam[]): { changes: number; lastInsertRowid: number } {
    const statement = this.db.prepare(this.sql);
    try {
      statement.bind(normalizeParams(params));
      statement.step();
    } finally {
      statement.free();
    }
    const changes = this.db.getRowsModified();
    let lastInsertRowid = 0;
    try {
      const result = this.db.exec('SELECT last_insert_rowid() AS id');
      const value = result[0]?.values?.[0]?.[0];
      lastInsertRowid = typeof value === 'number' ? value : Number(value ?? 0);
    } catch {
      lastInsertRowid = 0;
    }
    notifyWrite();
    return { changes, lastInsertRowid };
  }

  get(...params: SqlParam[]): Row | undefined {
    const statement = this.db.prepare(this.sql);
    try {
      statement.bind(normalizeParams(params));
      if (!statement.step()) return undefined;
      return toRow(statement);
    } finally {
      statement.free();
    }
  }

  all(...params: SqlParam[]): Row[] {
    const statement = this.db.prepare(this.sql);
    const rows: Row[] = [];
    try {
      statement.bind(normalizeParams(params));
      while (statement.step()) rows.push(toRow(statement));
      return rows;
    } finally {
      statement.free();
    }
  }
}

/** 与 node:sqlite 的 DatabaseSync 兼容：服务端 db.ts 直接 new 出来用。 */
export class DatabaseSync {
  constructor(_path: string) {
    // 数据库实例在 initSqlite 中创建（需要等待 WASM 加载），
    // 因此这里只做一次引用检查：服务端模块都在初始化之后才被 import。
    if (!sqlite) throw new Error('本地数据库尚未初始化');
  }

  exec(sql: string): void {
    this.db.run(sql);
    notifyWrite();
  }

  prepare(sql: string): StatementSync {
    return new StatementSync(this.db, sql);
  }

  close(): void {
    /* 由页面生命周期管理，无需显式关闭 */
  }

  private get db(): Database {
    if (!sqlite) throw new Error('本地数据库尚未初始化');
    return sqlite;
  }
}
