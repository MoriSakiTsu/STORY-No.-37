/**
 * 启动 Electron 桌面壳。
 *
 * 某些环境（或壳层）会全局设置 ELECTRON_RUN_AS_NODE=1，此时 electron 会退化成
 * 纯 Node 进程、无法创建窗口。这里在启动前把它移除，保证桌面应用正常打开。
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronBinary = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const args = process.argv.slice(2);
const child = spawn(electronBinary, args.length > 0 ? args : ['.'], {
  stdio: 'inherit',
  env,
  windowsHide: false,
});

child.on('exit', (code) => process.exit(code ?? 0));
child.on('error', (error) => {
  console.error('[electron] 启动失败：', error);
  process.exit(1);
});
