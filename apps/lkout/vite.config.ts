import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
      '@veza/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      '@veza/selection': path.resolve(__dirname, '../../packages/selection/src/index.ts'),
    },
  },
  server: {
    // При разработке интерфейс на 5173, сервер кабинета (npm start) — на 3000.
    proxy: {
      '/api': 'http://127.0.0.1:3000',
    },
  },
});
