import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';

export default defineConfig({
  plugins: [solid(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3141',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://127.0.0.1:3141',
        ws: true,
      },
    },
  },
  build: {
    target: 'esnext',
    outDir: 'dist',
    sourcemap: false,
    reportCompressedSize: false,
    modulePreload: {
      polyfill: false,
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/pdfjs-dist/')) {
            return 'pdf-vendor';
          }
          if (
            normalized.includes('/node_modules/chess.js/') ||
            normalized.includes('/node_modules/chessground/')
          ) {
            return 'chess-vendor';
          }
          if (
            normalized.includes('/vendor/devand-ui/') ||
            normalized.includes('/node_modules/devand-ui/') ||
            normalized.includes('/node_modules/lucide-solid/')
          ) {
            return 'ui-vendor';
          }
          if (normalized.includes('/node_modules/solid-js/')) {
            return 'solid-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
