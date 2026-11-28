import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3003,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3004,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
