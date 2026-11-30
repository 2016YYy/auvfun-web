import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

const resolve = (p) => fileURLToPath(new URL(p, import.meta.url));

// 前端源码在 web/，构建产物直接铺到 public/ —— 后端（也是 Vercel 的静态目录）不用改
export default defineConfig({
  root: resolve('./web'),
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': resolve('./web/src') },
  },
  server: {
    port: 5173,
    // 本地开发：node 服务跑在 8811，Vite 只做前端热更
    proxy: {
      '/api': { target: 'http://127.0.0.1:8811', changeOrigin: true },
    },
  },
  build: {
    outDir: resolve('./public'),
    emptyOutDir: true,
    target: 'es2020',
    chunkSizeWarningLimit: 900,
  },
});
