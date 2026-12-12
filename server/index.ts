import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config';
import { providers } from './db';
import { errorMiddleware } from './lib/http';
import { api } from './routes';

// 模拟模型只用于自动化测试（STORY37_TEST=1），用户界面不提供。
providers.removeLegacyMockProviders();
if (process.env.STORY37_TEST === '1') providers.ensureTestMock();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

app.use('/api', api);

// 生产模式：由 Node 直接托管前端构建产物；开发模式前端跑在 Vite 上。
if (existsSync(config.webDist)) {
  app.use(express.static(config.webDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(join(config.webDist, 'index.html'));
  });
}

app.use(errorMiddleware);

const server = app.listen(config.port, config.host, () => {
  console.log(`[STORY No.37] API http://${config.host}:${config.port}`);
  if (existsSync(config.webDist)) {
    console.log(`[STORY No.37] 前端已构建：http://${config.host}:${config.port}`);
  }
  console.log('[STORY No.37] 开发模式请运行 npm run dev，然后访问 http://localhost:5173');
});

server.on('error', (error) => {
  console.error('[STORY No.37] 服务启动失败：', error);
  process.exit(1);
});

const shutdown = () => {
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
