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
if (process.platform === 'win32') {
  app.setAppUserModelId('com.morisakitsu.storyno37');
}

let mainWindow = null;
let serverProcess = null;
let shuttingDown = false;
let logPath = null;

// 尽早初始化日志（即使启动失败也能看到死在哪一步）。
try {
  const userDataDir = path.join(process.env.APPDATA || '.', APP_NAME);
  fs.mkdirSync(userDataDir, { recursive: true });
  logPath = path.join(userDataDir, 'server.log');
} catch {
  logPath = null;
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

log(`\n# main.cjs 已加载 ${new Date().toISOString()} electron=${process.versions.electron} node=${process.versions.node}\n`);

function stage(name, extra = '') {
  log(`[stage] ${name} ${extra}\n`);
}

function serverEntry() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'app', 'dist', 'server', 'index.cjs')
    : path.join(__dirname, '..', 'dist', 'server', 'index.cjs');
}

/** 开发模式下的窗口图标；打包后由 exe 自带图标负责。 */
function iconOption() {
  if (app.isPackaged) return {};
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  return fs.existsSync(iconPath) ? { icon: iconPath } : {};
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
  stage('startServer 开始');
  const port = await getFreePort();
  const entry = serverEntry();
  // 绿色版 / 便携版可以把这个变量指向剩余空间更大的磁盘，避免系统盘写满。
  const dataDir = process.env.STORY37_DATA_DIR
    ? path.resolve(process.env.STORY37_DATA_DIR)
    : path.join(app.getPath('userData'), 'data');
  const webDist = path.join(path.dirname(entry), '..', 'web');

  // 已在文件头部初始化过日志，这里只确认目录存在。
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
  } catch {
    /* ignore */
  }
  log(`[desktop] 入口: ${entry}\n[desktop] 数据目录: ${dataDir}\n[desktop] 前端目录: ${webDist}\n`);
  log(`[desktop] 入口存在: ${fs.existsSync(entry)}；前端存在: ${fs.existsSync(path.join(webDist, 'index.html'))}\n`);

  stage('启动后端子进程', `port=${port}`);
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
    stage('后端服务就绪');
  } catch (error) {
    child.kill();
    throw new Error(`${error.message}\n\n${output}`.trim());
  }
  return { port, child };
}

async function createWindow() {
  stage('whenReady 触发');
  const { port } = await startServer();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 640,
    // 直接显示：不依赖 ready-to-show，避免页面加载慢导致窗口永远不出现。
    show: true,
    backgroundColor: '#0d1016',
    autoHideMenuBar: true,
    title: APP_NAME,
    // 开发模式使用仓库里的图标；打包后 Windows 直接使用 exe 图标。
    ...iconOption(),
  });
  mainWindow = win;

  win.on('closed', () => {
    mainWindow = null;
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-finish-load', () => stage('页面加载完成'));
  win.webContents.on('did-fail-load', (_event, code, desc, url) => {
    stage('页面加载失败', `code=${code} ${desc} ${url}`);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    stage('渲染进程异常退出', `reason=${details.reason}`);
  });

  // 兜底：无论页面状态如何，最多 8 秒后确保窗口可见。
  setTimeout(() => {
    if (mainWindow === win && !win.isDestroyed() && !win.isVisible()) {
      stage('强制显示窗口（兜底）');
      win.show();
      win.focus();
    }
  }, 8000);

  stage('开始加载页面', `http://127.0.0.1:${port}/`);
  await win.loadURL(`http://127.0.0.1:${port}/`);
  stage('loadURL 返回');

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
  log('[stage] 单实例锁被占用，退出\n');
  app.quit();
} else {
  stage('获得单实例锁');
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
