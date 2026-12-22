import { defineConfig } from 'vitest/config';
export default defineConfig({
  server: { proxy: { '/api': 'http://localhost:8081', '/ws': { target: 'ws://localhost:8081', ws: true } } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: { testTimeout: 20_000 },
});
