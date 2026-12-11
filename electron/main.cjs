'use strict';

/**
 * Electron 主进程：桌面版入口。
 *
 * 结构：主进程负责窗口；后端以独立子进程运行（Electron 自带的 Node），
 * 监听随机端口，前端由该服务托管。关闭窗口即退出，数据存放在系统用户数据目录。
 *
 * 日志：后端子进程的输出会同时写到 <userData>/server.log，
 * 便于窗口无法打开时排查问题。
 */

const { app, BrowserWindow, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const APP_NAME = 'STORY No.37';
app.setName(APP_NAME);

let mainWindow = null;
let serverProcess = null;
let shuttingDown = false;
let logPath = null;

function serverEntry() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app', 'dist', 'server', 'index.cjs')
    : path.join(__dirname, '..', 'dist', 'server', 'index.cjs');
}

function log(line) {
  // 打包后从资源管理器启动时 stdout 可能不可用，写日志文件兜底。
  try {
    process.stdout.write(line);
  } catch {
    /* ignore */
  }
  if (logPath) {
    try {
      fs.appendFileSync(logPath, line);
    } catch {
      /* ignore */
    }
  }
}

/**
 * 子进程与主进程使用同一个 Node 运行时；node:sqlite 在部分版本仍是实验特性，
 * 这里直接探测一次，把开关转发给子进程。
 */
function nodeSqliteFlags() {
  try {
    require('node:sqlite');
    return [];
  } catch {
    return ['--experimental-sqlite'];
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForHealth(port, timeoutMs = 25_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (response.ok) return;
    } catch {
      /* 服务尚未就绪，继续重试 */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('后台服务启动超时');
}

async function startServer() {
  const port = await getFreePort();
  const entry = serverEntry();
  // 绿色版 / 便携版可以把这个变量指向剩余空间更大的磁盘，避免系统盘写满。
  const dataDir = process.env.STORY37_DATA_DIR
    ? path.resolve(process.env.STORY37_DATA_DIR)
    : path.join(app.getPath('userData'), 'data');
  const webDist = path.join(path.dirname(entry), '..', 'web');

  logPath = path.join(app.getPath('userData'), 'server.log');
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(logPath, `# STORY No.37 ${new Date().toISOString()} 启动\n`);
  } catch {
    logPath = null;
  }
  log(`[desktop] 入口: ${entry}\n[desktop] 数据目录: ${dataDir}\n[desktop] 前端目录: ${webDist}\n`);
  log(`[desktop] 入口存在: ${fs.existsSync(entry)}；前端存在: ${fs.existsSync(path.join(webDist, 'index.html'))}\n`);

  const child = spawn(process.execPath, [...nodeSqliteFlags(), entry], {
    cwd: path.dirname(entry),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_DIR: dataDir,
      WEB_DIST: webDist,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  serverProcess = child;

  let output = '';
  const collect = (chunk) => {
    const text = chunk.toString();
    output = (output + text).slice(-4000);
    log(text);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);

  child.once('exit', (code) => {
    log(`[desktop] 后端子进程退出: code=${code}\n`);
    if (shuttingDown) return;
    const message = `对话服务异常退出（退出码 ${code ?? 'unknown'}）\n\n${output}`.trim();
    // 窗口已经打开时提醒用户；启动阶段交给 waitForHealth 的超时处理，避免重复弹窗。
    if (mainWindow) {
      dialog.showErrorBox('后台服务已退出', message);
      app.quit();
    }
  });

  try {
    await waitForHealth(port);
  } catch (error) {
    child.kill();
    throw new Error(`${error.message}\n\n${output}`.trim());
  }
  return { port, child };
}

async function createWindow() {
  const { port } = await startServer();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#0d1016',
    autoHideMenuBar: true,
    title: APP_NAME,
  });
  mainWindow = win;

  win.on('closed', () => {
    mainWindow = null;
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.once('ready-to-show', () => win.show());

  await win.loadURL(`http://127.0.0.1:${port}/`);
  log(`[desktop] 窗口已加载 http://127.0.0.1:${port}/\n`);

  // 无头冒烟：截图后退出，用于自动化验证桌面壳是否正常。
  const smokeShot = process.env.STORY37_SMOKE_SHOT;
  if (smokeShot) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const image = await win.webContents.capturePage();
    fs.writeFileSync(smokeShot, image.toPNG());
    console.log(`[desktop] smoke screenshot: ${smokeShot}`);
    app.quit();
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('before-quit', () => {
    shuttingDown = true;
    if (serverProcess && !serverProcess.killed) serverProcess.kill();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.whenReady().then(createWindow).catch((error) => {
    const message = String(error instanceof Error ? error.message : error);
    log(`[desktop] 启动失败: ${message}\n`);
    dialog.showErrorBox('STORY No.37 启动失败', `${message}\n\n日志：${logPath ?? '（不可用）'}`);
    app.quit();
  });
}
