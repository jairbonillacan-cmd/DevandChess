/* ==========================================================================
   devand-ui · scripts/build.mjs
   Compila artefactos listos para producción y CDN (sin bundler) en dist/:
     - dist/devand-ui.min.css       (CSS completo sin reset obligatorio)
     - dist/devand-ui.reset.min.css (Reset opcional para HTML/PHP puro)
     - dist/devand-ui.min.js        (ESM bundle minificado)
     - dist/devand-ui.iife.min.js   (Bundle global window.DevandUI para <script>)
   ========================================================================== */

import { mkdirSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const distDir = resolve(rootDir, "dist");

mkdirSync(distDir, { recursive: true });

const bannerCss = "/* devand-ui v1.0.0 | MIT | https://github.com/jairbonillacan-cmd/devand-ui */";
const bannerJs = "/* devand-ui v1.0.0 | MIT */";

async function run() {
  // 1. CSS principal (resuelve @import en orden de capas @layer sin reset)
  await build({
    entryPoints: [resolve(rootDir, "src/css/index.css")],
    outfile: resolve(distDir, "devand-ui.min.css"),
    bundle: true,
    minify: true,
    banner: { css: bannerCss },
    logLevel: "info",
  });

  // 2. CSS reset opcional
  await build({
    entryPoints: [resolve(rootDir, "src/css/reset.css")],
    outfile: resolve(distDir, "devand-ui.reset.min.css"),
    bundle: true,
    minify: true,
    banner: { css: bannerCss },
    logLevel: "info",
  });

  // 3. JS ESM bundle minificado
  await build({
    entryPoints: [resolve(rootDir, "src/js/index.js")],
    outfile: resolve(distDir, "devand-ui.min.js"),
    bundle: true,
    minify: true,
    format: "esm",
    target: ["es2022"],
    banner: { js: bannerJs },
    logLevel: "info",
  });

  // 4. JS IIFE bundle minificado (expone window.DevandUIKit + window.DevandUI)
  await build({
    entryPoints: [resolve(rootDir, "src/js/index.js")],
    outfile: resolve(distDir, "devand-ui.iife.min.js"),
    bundle: true,
    minify: true,
    format: "iife",
    globalName: "DevandUIKit",
    target: ["es2022"],
    banner: { js: bannerJs },
    footer: {
      js: ";if(typeof window!=='undefined'){window.DevandUI=Object.assign({},window.DevandUI||{},DevandUIKit.DevandUI||{},DevandUIKit);}",
    },
    logLevel: "info",
  });

  const files = [
    "devand-ui.min.css",
    "devand-ui.reset.min.css",
    "devand-ui.min.js",
    "devand-ui.iife.min.js",
  ];
  console.log("\nBuild complete:");
  for (const f of files) {
    const sizeKb = (statSync(resolve(distDir, f)).size / 1024).toFixed(1);
    console.log(`  dist/${f} — ${sizeKb} KB`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
