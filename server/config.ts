import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 兼容两种运行形态：
 * - tsx / Node ESM（开发、npm start）：用 import.meta.url 定位仓库根目录；
 * - esbuild 打包出的单文件 CJS（桌面版）：import.meta.url 不可用，退回 __dirname。
 */
function resolveRoot(): string {
  if (process.env.APP_ROOT) return resolve(process.env.APP_ROOT);
  try {
    return resolve(dirname(fileURLToPath(import.meta.url)), '..');
  } catch {
    /* 打包为 CJS 时走下面的分支 */
  }
  try {
    return resolve(__dirname, '..');
  } catch {
    /* 非 CJS 环境 */
  }
  return process.cwd();
}

const ROOT = resolveRoot();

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
  /** 生产构建产物目录；桌面版与独立部署时可通过 WEB_DIST 指定。 */
  webDist: process.env.WEB_DIST ? resolve(process.env.WEB_DIST) : resolve(ROOT, 'dist/web'),
  /** 单个 AI 回合的超时时间。 */
  turnTimeoutMs: Number(process.env.TURN_TIMEOUT_MS ?? 120_000),
};

mkdirSync(config.dataDir, { recursive: true });

export const dbPath = join(config.dataDir, 'story.db');
