import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import solid from 'vite-plugin-solid';
import { stripShowcaseLayerBlocks } from './src/lib/cssStripShowcase';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVAND_LAZY_BRIDGE_PATH = path.resolve(__dirname, 'src/lib/devandUiLazy.ts');

/**
 * Mechanical backpressure: redirects dynamic `import('devand-ui')` calls inside `apps/web/src`
 * to the narrow `devandUiLazy.ts` re-export surface so Rollup tree-shakes unused `themes-data.js`
 * (84 KB) and `modals.js` (76 KB) out of the production bundle completely.
 */
function narrowDynamicDevandUiPlugin(): Plugin {
  return {
    name: 'devandchess-narrow-dynamic-devand-ui',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source !== 'devand-ui' || !importer) return null;
      const normalizedImporter = importer.replace(/\\/g, '/');
      if (
        normalizedImporter.endsWith('/src/lib/devandUiLazy.ts') ||
        normalizedImporter.includes('/vendor/devand-ui/') ||
        normalizedImporter.includes('/node_modules/')
      ) {
        return null;
      }
      return DEVAND_LAZY_BRIDGE_PATH;
    },
  };
}

function stripUnusedShowcaseLayerPlugin(): Plugin {
  return {
    name: 'devandchess-strip-unused-showcase-layer',
    enforce: 'post',
    transform(code, id) {
      if (!id.endsWith('.css') || !code.includes('@layer')) return null;
      const stripped = stripShowcaseLayerBlocks(code);
      return stripped === code ? null : { code: stripped, map: null };
    },
    generateBundle(_options, bundle) {
      for (const asset of Object.values(bundle)) {
        if (asset.type === 'asset' && asset.fileName.endsWith('.css') && typeof asset.source === 'string') {
          asset.source = stripShowcaseLayerBlocks(asset.source);
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [narrowDynamicDevandUiPlugin(), solid(), tailwindcss(), stripUnusedShowcaseLayerPlugin()],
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
          if (normalized.includes('/devand-ui/src/js/themes-data.js')) {
            return 'devand-themes';
          }
          if (normalized.includes('/devand-ui/src/js/modals.js')) {
            return 'devand-modals';
          }
          if (normalized.includes('/node_modules/lucide-solid/')) {
            return 'icons-vendor';
          }
          if (
            normalized.includes('/devand-ui/src/js/motion-engine.js') ||
            normalized.includes('/devand-ui/src/js/components-new.js') ||
            normalized.includes('/devand-ui/src/js/icons.js') ||
            normalized.includes('/devand-ui/src/js/theme.js')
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
