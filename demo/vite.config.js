import { defineConfig } from 'vite';

// Top-level await (Jolt WASM init) needs an ES2022+ target.
export default defineConfig({
  build: { target: 'esnext' },
  optimizeDeps: { rolldownOptions: { transform: { target: 'esnext' } } },
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
});
