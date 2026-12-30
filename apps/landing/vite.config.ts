import { defineConfig, type Plugin } from 'vite';

/**
 * Collapses redundant multi-line indentation and inter-tag whitespace inside
 * HTML template literals in landing UI modules while leaving code-command strings
 * in `src/data/*` completely untouched.
 */
function minifyLandingHtmlTemplates(): Plugin {
  return {
    name: 'minify-landing-html-templates',
    enforce: 'pre',
    apply: 'build',
    transform(code, id) {
      const normalized = id.replaceAll('\\', '/');
      if (!normalized.endsWith('/src/main.ts') && !normalized.endsWith('/src/lib/ui-primitives.ts')) {
        return null;
      }
      const next = code.replace(/`([\s\S]*?)`/g, (match, inner: string) => {
        if (!inner.includes('<') || !inner.includes('\n')) return match;
        const compacted = inner
          .replace(/\r?\n\s+/g, ' ')
          .replace(/>\s+</g, '><')
          .replace(/\s+>/g, '>')
          .replace(/\s{2,}/g, ' ')
          .trim();
        return `\`${compacted}\``;
      });
      return next === code ? null : { code: next, map: null };
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [minifyLandingHtmlTemplates()],
  server: {
    port: 4321,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: {
      polyfill: false,
    },
  },
});
