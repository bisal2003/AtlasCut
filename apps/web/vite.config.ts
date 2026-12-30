import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  envDir: '../../',
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
  },
  worker: {
    format: 'es',
  },
  build: {
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/three/')) return 'three';
          if (norm.includes('/maplibre-gl/')) return 'maplibre';
          if (norm.includes('/mediabunny/')) return 'mediabunny';
          if (norm.includes('/world-atlas/') || norm.includes('/topojson-client/')) return 'worldatlas';
          return undefined;
        },
      },
    },
  },
});
