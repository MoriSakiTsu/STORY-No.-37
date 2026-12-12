import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const shim = (name: string): string =>
  fileURLToPath(new URL(`./src/lib/engine/${name}`, import.meta.url));

/**
 * 安卓端是「本机离线」应用：服务端代码（server/）直接打包进 App 运行。
 * 因此这里把 Node 内置模块与 express 指向浏览器垫片，
 * 让同一份后端代码无需改写即可跑在 WebView 里。
 */
export default defineConfig({
  plugins: [react()],
  // Capacitor 以站点根路径加载，用相对路径最稳。
  base: './',
  resolve: {
    alias: {
      express: shim('express-shim.ts'),
      'node:sqlite': shim('sqlite-shim.ts'),
      'node:fs': shim('node-shims.ts'),
      'node:path': shim('node-shims.ts'),
      'node:url': shim('node-shims.ts'),
      'node:crypto': shim('node-shims.ts'),
    },
  },
  build: {
    outDir: 'www',
    emptyOutDir: true,
    target: 'es2022',
    // sql.js 的 inline 版本约 1MB，保留为独立块即可（不内联到主包）。
    chunkSizeWarningLimit: 2000,
  },
  optimizeDeps: {
    include: ['sql.js/dist/sql-wasm-inline.js'],
  },
  server: {
    host: true,
    port: 5273,
  },
});
