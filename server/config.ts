import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 极简 .env 读取：避免为一个小功能引入 dotenv，同时让本地配置不写进仓库。 */
function loadEnvFile(): void {
  const file = join(ROOT, '.env');
  if (!existsSync(file)) return;
  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile();

export const config = {
  root: ROOT,
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? '127.0.0.1',
  dataDir: resolve(ROOT, process.env.DATA_DIR ?? 'data'),
  /** 生产构建产物目录；开发模式下由 Vite 提供前端。 */
  webDist: resolve(ROOT, 'dist/web'),
  /** 单个 AI 回合的超时时间。 */
  turnTimeoutMs: Number(process.env.TURN_TIMEOUT_MS ?? 120_000),
};

mkdirSync(config.dataDir, { recursive: true });

export const dbPath = join(config.dataDir, 'story.db');
