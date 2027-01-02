import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import solid from 'vite-plugin-solid';
import { stripDeadDevandCss } from './src/lib/cssStripShowcase';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVAND_LAZY_BRIDGE_PATH = path.resolve(__dirname, 'src/lib/devandUiLazy.ts');

/**
 * Mechanical backpressure: redirects dynamic `import('devand-ui')` calls inside `apps/web/src`
 * to the narrow `devandUiLazy.ts` re-export surface so Rollup tree-shakes unused `themes-data.js`
 * (84 KB), `modals.js` (76 KB), and `theme.js` (7.7 KB) out of the production bundle completely
 * without emitting empty chunks.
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

/**
 * Strips `@layer showcase { ... }` blocks and confirmed dead showcase/demo widget rules from
 * `devand-ui` CSS while leaving all 19 themes, 7 nav styles, modals, switches, sliders, tooltips,
 * and animations 100% intact.
 */
function stripUnusedShowcaseLayerPlugin(): Plugin {
  return {
    name: 'devandchess-strip-unused-showcase-layer',
    enforce: 'post',
    transform(code, id) {
      const cleanId = id.split('?')[0];
      if (!cleanId.endsWith('.css') || !code.includes('@layer')) return null;
      const stripped = stripDeadDevandCss(code);
      return stripped === code ? null : { code: stripped, map: null };
    },
    generateBundle(_options, bundle) {
      for (const asset of Object.values(bundle)) {
        if (asset.type === 'asset' && asset.fileName.endsWith('.css') && typeof asset.source === 'string') {
          asset.source = stripDeadDevandCss(asset.source);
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
          if (normalized.includes('/node_modules/lucide-solid/')) {
            return 'icons-vendor';
          }
          if (
            normalized.includes('/devand-ui/src/js/motion-engine.js') ||
            normalized.includes('/devand-ui/src/js/components-new.js') ||
            normalized.includes('/devand-ui/src/js/icons.js')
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
