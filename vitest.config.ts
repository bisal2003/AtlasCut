import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@travel-studio/project': path.resolve(__dirname, 'packages/project/src/index.ts'),
      '@travel-studio/geo': path.resolve(__dirname, 'packages/geo/src/index.ts'),
      '@travel-studio/timeline': path.resolve(__dirname, 'packages/timeline/src/index.ts'),
      '@travel-studio/render': path.resolve(__dirname, 'packages/render/src/index.ts'),
      '@travel-studio/export': path.resolve(__dirname, 'packages/export/src/index.ts'),
      fflate: path.resolve(__dirname, 'packages/geo/node_modules/fflate/esm/index.mjs'),
    },
    server: {
      allowedHosts: true,
  },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
