import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
  server: {
    port: 4321,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});
