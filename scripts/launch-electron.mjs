/**
 * 启动 Electron 桌面壳。
 *
 * 两个已知问题在这里规避：
 * 1. 某些环境会全局设置 ELECTRON_RUN_AS_NODE=1，此时 electron 会退化成纯 Node
 *    进程、无法创建窗口。启动前把它移除。
 * 2. 如果项目目录树被打上 Windows「Low 强制完整性标签」（DSH workspace-write
 *    模式的副作用），Chromium 会拒绝从该目录的 electron.exe 启动，表现为秒退
 *    且无任何输出。这里把 electron 运行时复制到系统临时目录（无此类标签）再启动。
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const electronVersionFile = path.join(path.dirname(electronBinary), 'version');
const electronVersion = existsSync(electronVersionFile)
  ? readFileSync(electronVersionFile, 'utf8').trim()
  : 'unknown';

// 把 electron 运行时放到临时目录（无 Low 完整性标签），按版本号隔离。
const runtimeDir = path.join(tmpdir(), `story37-electron-${electronVersion}`);
const runtimeBinary = path.join(runtimeDir, path.basename(electronBinary));

if (!existsSync(runtimeBinary)) {
  console.log(`[electron] 首次运行，准备独立运行时：${runtimeDir}`);
  mkdirSync(runtimeDir, { recursive: true });
  cpSync(path.dirname(electronBinary), runtimeDir, { recursive: true });
  writeFileSync(path.join(runtimeDir, 'version'), electronVersion);
  console.log('[electron] 运行时准备完成');
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const args = process.argv.slice(2);
const child = spawn(runtimeBinary, args.length > 0 ? args : ['.'], {
  stdio: 'inherit',
  env,
  windowsHide: false,
});

child.on('exit', (code) => process.exit(code ?? 0));
child.on('error', (error) => {
  console.error('[electron] 启动失败：', error);
  process.exit(1);
});
