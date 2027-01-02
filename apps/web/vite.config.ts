import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import solid from 'vite-plugin-solid';
import { stripDeadDevandCss } from './src/lib/cssStripShowcase';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEVAND_LAZY_BRIDGE_PATH = path.resolve(__dirname, 'src/lib/devandUiLazy.ts');
const DEVAND_CSS_DIR = path.resolve(__dirname, '../../vendor/devand-ui/src/css');
const DEVAND_CSS_PARTS = [
  '01-tokens.css',
  '02-themes-19.css',
  '03-atomic.css',
  '04-presets-buttons-inputs.css',
  '05-motion.css',
  '06-nav-styles-7.css',
  '07-components-audited.css',
  '08-components-new.css',
] as const;

const DEVAND_CSS_IMPORT_RE = /^[ \t]*@import\s+["']devand-ui\/styles\.css["']\s*;\s*$/m;
const TOP_LEVEL_IMPORT_RE = /^[ \t]*@import\s+[^\n;]+;\s*$/gm;

function isSharedDistFile(cleanId: string, filename: string): boolean {
  return (
    (cleanId.includes('/packages/shared/dist/') || cleanId.includes('/@escaque/shared/dist/')) &&
    cleanId.endsWith(`/${filename}`)
  );
}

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
 * Pre-strips `devand-ui` dead showcase/demo CSS BEFORE `@tailwindcss/vite` + LightningCSS parses it,
 * preserving exact top-of-file `@layer` order and keeping all `@import` statements ahead of rules.
 * Eliminates LightningCSS unknown-selector warnings on dead `.showcase-stage:has(...:interest-source)`
 * rules while preserving 100% of 19 themes, 7 nav styles, modals, animations, and live components.
 */
function preStripDevandCssBeforeTailwindPlugin(): Plugin {
  return {
    name: 'devandchess-pre-strip-devand-css',
    enforce: 'pre',
    transform(code, id) {
      const cleanId = id.split('?')[0].replace(/\\/g, '/');
      if (!cleanId.endsWith('/src/styles/index.css') || !DEVAND_CSS_IMPORT_RE.test(code)) {
        return null;
      }

      const strippedParts: string[] = [];
      for (const file of DEVAND_CSS_PARTS) {
        const fullPath = path.join(DEVAND_CSS_DIR, file);
        this.addWatchFile(fullPath);
        const raw = fs.readFileSync(fullPath, 'utf8');
        strippedParts.push(stripDeadDevandCss(raw));
      }

      const withoutDevandImport = code.replace(DEVAND_CSS_IMPORT_RE, '');
      let lastImportEnd = -1;
      for (const match of withoutDevandImport.matchAll(TOP_LEVEL_IMPORT_RE)) {
        if (match.index !== undefined) {
          lastImportEnd = match.index + match[0].length;
        }
      }
      if (lastImportEnd === -1) return null;

      const inlined = `\n${strippedParts.join('\n')}\n`;
      const nextCode =
        withoutDevandImport.slice(0, lastImportEnd) + inlined + withoutDevandImport.slice(lastImportEnd);
      return { code: nextCode, map: null };
    },
  };
}

/**
 * Post-pass safety net: strips any remaining `@layer showcase { ... }` blocks and confirmed dead
 * showcase/demo widget rules from emitted CSS assets (including LightningCSS-hoisted `@starting-style`
 * wrappers) while leaving all 19 themes, 7 nav styles, modals, switches, sliders, tooltips,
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

/**
 * `chess.js` v1.4.0 is pure ESM with zero global side effects, but omits `"sideEffects": false`
 * in its `package.json`. Marking it side-effect-free lets Rollup drop bare `import "./chess-vendor.js"`
 * edges on boot chunks that only touch `@escaque/shared` metadata (`customization.js` / `fenToEpd`),
 * keeping `chess-vendor` (~70 kB) 100% lazy off cold `index.html` modulepreloads.
 */
function pureChessJsSideEffectsPlugin(): Plugin {
  return {
    name: 'devandchess-pure-chess-js',
    transform(code, id) {
      const cleanId = id.split('?')[0].replace(/\\/g, '/');
      if (cleanId.includes('/node_modules/chess.js/')) {
        return { code, map: null, moduleSideEffects: false };
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [
    narrowDynamicDevandUiPlugin(),
    preStripDevandCssBeforeTailwindPlugin(),
    pureChessJsSideEffectsPlugin(),
    solid(),
    tailwindcss(),
    stripUnusedShowcaseLayerPlugin(),
  ],
  esbuild: {
    drop: ['debugger'],
    legalComments: 'none',
  },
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
    cssCodeSplit: true,
    assetsInlineLimit: 4096,
    minify: 'esbuild',
    reportCompressedSize: false,
    modulePreload: {
      polyfill: false,
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const cleanId = id.split('?')[0].replace(/\\/g, '/');
          if (cleanId.includes('/node_modules/pdfjs-dist/')) {
            return 'pdf-vendor';
          }
          // Strictly lazy FSRS spaced-repetition scheduler (Tactics & Openings only — never hoisted into boot).
          if (cleanId.includes('/node_modules/ts-fsrs/') || isSharedDistFile(cleanId, 'fsrs.js')) {
            return 'fsrs-vendor';
          }
          // Strictly lazy chess engine/board libs + chess.js-dependent insights (never preloaded on Home boot).
          if (
            cleanId.includes('/node_modules/chess.js/') ||
            cleanId.includes('/node_modules/chessground/') ||
            isSharedDistFile(cleanId, 'positionInsights.js')
          ) {
            return 'chess-vendor';
          }
          // Strictly lazy notation & tactic theme dictionary (never hoisted through @escaque/shared barrel).
          if (isSharedDistFile(cleanId, 'notation.js')) {
            return 'notation-vendor';
          }
          if (cleanId.includes('/node_modules/lucide-solid/')) {
            return 'icons-vendor';
          }
          if (
            cleanId.includes('/devand-ui/src/js/motion-engine.js') ||
            cleanId.includes('/devand-ui/src/js/components-new.js') ||
            cleanId.includes('/devand-ui/src/js/icons.js') ||
            cleanId.endsWith('/src/lib/devandUiLazy.ts')
          ) {
            return 'ui-vendor';
          }
          if (cleanId.includes('/node_modules/solid-js/')) {
            return 'solid-vendor';
          }
          // Zero-dep boot board/language normalization only (never pulls chess.js or lazy shared modules).
          if (isSharedDistFile(cleanId, 'customization.js')) {
            return 'shared-vendor';
          }
          // Heavy interactive devand-ui Solid primitives stay 100% lazy off cold Home boot.
          if (cleanId.endsWith('/src/components/devand/DevandPrimitives.tsx')) {
            return 'devand-primitives';
          }
          // Featherlight boot shell primitives + theme runtime + i18n + preload helper (zero lazy barrel bleed).
          if (
            cleanId.endsWith('/src/components/devand/DuShellPrimitives.tsx') ||
            cleanId.endsWith('/src/lib/devandRuntime.ts') ||
            cleanId.endsWith('/src/lib/i18n.ts') ||
            cleanId.includes('vite/preload-helper')
          ) {
            return 'ui-primitives';
          }
          return undefined;
        },
      },
    },
  },
});
