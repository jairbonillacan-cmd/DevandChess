# AGENTS.md — DevandChess Engineering Harness

> **Craft ethos inspired by Lauren Tan (`@poteto`):** *Anti-slop by default, mechanical backpressure over human memory, verifiable invariants over wishful thinking.*

Every agent and contributor working in **DevandChess** operates inside a strict engineering harness. Do not leave unfinished stubs, decorative bloat, unverified builds, or fragile workarounds.

---

## 1. Core Engineering Philosophy

1. **Anti-Slop Craft**
   - Every component, CSS rule, API field, and line of Spanish (MX) copy must have a concrete job.
   - Reject generic AI UI clichés (unmotivated purple glows, fake placeholder numbers, dead controls, conflicting CSS resets).
   - Design and implement 1:1 with our bundled **`vendor/devand-ui`** design system (19 themes × Claro/Oscuro, 7 navigation styles, `#liquidModalGoo` modals, `.btn-split`, `.btn-icon-swap`, `pretty-tabs`, `du-tilt-card`, `du-rolling-number`, `--motion-scale`).

2. **Mechanical Backpressure**
   - Whenever a bug, visual defect, or cascade collision happens once, convert the lesson into a **permanent mechanical check**: a Biome rule, a strict TypeScript contract, a Vitest/Blood test, a CSS `@layer` guard, or an automated Playwright check.
   - Never rely on "remembering next time" when a compiler, linter, or test can fail fast automatically.

3. **Evidence Over Claims**
   - Never claim a task is complete until every applicable static, automated, and visual gate has been executed on the latest code and observed passing with **0 errors and 0 warnings**.
   - Visual UI work is not done until rendered in a real browser at both **Desktop (`1440×900`)** and **Mobile (`390×844`)** and every screenshot is inspected.

---

## 2. Repository Map & Compatibility Boundaries

| Path | Workspace / Role | Notes |
| :--- | :--- | :--- |
| `core/escaque-blood/` | Blood `v0.0.26` native core | NDJSON stdio server (`serve`) + CLI (`health`, `notation`, `inspect-fen`, `metrics`, `zobrist`, `coach`). |
| `packages/shared/` | `@escaque/shared` | Shared TypeScript types, PGN/SAN/FEN helpers, FSRS & profile schemas. |
| `apps/api/` | `@escaque/api` | Fastify 5 REST + WebSocket `/ws/engine` (Stockfish 19 + Lc0 DirectML + Maia-3), DuckDB Parquet, SQLite WAL, ChessTal ONNX, Broadcasts. |
| `apps/web/` | `@escaque/web` | SolidJS `1.9` + Tailwind CSS v4 + `chessground` + `pdfjs-dist` + `devand-ui` 1:1. |
| `apps/desktop/` | `@escaque/desktop` | Native Windows Edge WebView2 shell powered by Electrobun `2.0.8` + multi-size `assets/icon.ico`. |
| `apps/landing/` | `@escaque/landing` | Static Vite + `devand-ui` 1:1 flagship showcase & Changelog deployed to `https://chess.devand.net` via Cloudflare `cf` CLI. |
| `vendor/devand-ui/` | Vendored UI kit | Local `file:../../vendor/devand-ui` package. Zero nested `.git`, zero secrets; `dist/` stays tracked for zero-build `git clone && bun install`. |
| `data/` | Local datasets | `puzzles.parquet` (~2.5 MB, 50,000 puzzles) & `eco.parquet` (~0.17 MB, 3,865 openings) are tracked; `escaque.db*`, `books/`, and `models/` are gitignored. |
| `scripts/` | Setup & tooling | `setup-engines.ps1` bootstraps Stockfish 19, Lc0 DirectML, ChessTal ONNX, and optional datasets cleanly outside git. |

> **Compatibility Invariant:** Keep the internal workspace package names (`@escaque/shared`, `@escaque/api`, `@escaque/web`, `@escaque/desktop`), root `"name": "escaque"`, and SQLite filename (`data/escaque.db`) intact so existing user data and Bun `--filter` commands never break.

---

## 3. Hard-Won Invariants (NEVER VIOLATE)

### A. CSS `@layer` Cascade Order (`apps/web/src/styles/index.css`)
- The top of `apps/web/src/styles/index.css` **MUST** declare layers in this exact deterministic order:
  ```css
  @layer theme, base, reset, tokens, themes, atomic, presets, motion, nav, components, showcase, utilities;
  ```
- **ALL** Chessground base styles and piece-set styles **MUST** live inside `@layer base` (e.g. `@import "chessground/assets/chessground.base.css" layer(base);` and `.piece-set-*` inside `@layer base`) so that `@layer components` board themes (`repeating-conic-gradient` + `background-size: 25% 25%`) and corner coordinates (`z-index: 3`) are **never** overridden by unlayered CSS.
- **NEVER import `devand-ui/reset.css` alongside Tailwind CSS v4.** Tailwind Preflight already populates `@layer base` before `devand-ui`'s layers; double-resetting breaks layout and button metrics.
- **NEVER apply `.style-7` directly onto `<label>` elements** — always render a genuine `<button type="button">` that programmatically triggers a hidden `<input type="file">`.

### B. SolidJS Fine-Grained Reactivity
- **NEVER destructure `props`** in SolidJS components (`const { fen } = props` breaks reactivity). Always read `props.fen`, or use `splitProps` / `mergeProps`.
- Every imperative `devand-ui` initializer (`initRipple`, `initTiltCards`, `initRollingNumbers`, `initAnchorTabs`, `initSlotText`, `initLiquidModal`, `initTooltip`, `initContextMenu`), Chessground instance, `WebSocket`, timer, or `window`/`document` listener **MUST** be created in `onMount` and torn down cleanly in `onCleanup()`.

### C. Server Restart After Vite Build (`@fastify/static`)
- `@fastify/static` caches static asset manifests and hashed filenames in memory when `apps/api` starts.
- **ALWAYS stop and restart the local API server (`127.0.0.1:3141`) AFTER running `bun run build:web`** before running browser QA or screenshots. Testing against a server started before the latest Vite build produces false 404s or stale UI.

### D. Cloudflare CLI (`cf` over `wrangler`)
- **ALWAYS use Cloudflare's official `cf` CLI** (`cf cli search`, `cf deploy`) for `apps/landing` (`https://chess.devand.net`).
- **NEVER install or invoke `wrangler`** in this repository, and never modify unrelated DNS records on `devand.net`.

### E. Windows & Local-First Discipline
- Default terminal on Windows is **Windows PowerShell 5.1**: chain commands with `;` and check `$LASTEXITCODE` (do not assume Bash `&&`/`||` or POSIX flags).
- Desktop child processes spawned by Electrobun (`apps/desktop/src/bun/index.ts`) **MUST** pass `windowsHide: true` so launching DevandChess never flashes a black console window.
- Schema changes in `data/escaque.db` **MUST** use idempotent migrations (`ALTER TABLE` / JSON `board_prefs_json`) with backwards-compatible mappings (e.g., legacy board themes `'slate' -> 'pizarra'`, `'walnut' -> 'nogal'`, `'emerald' -> 'esmeralda'`).

### F. Repository Hygiene & Security
- **NEVER commit:** local SQLite databases (`data/*.db*`), binaries/weights (`engines/**`, `tools/blood/**`, `*.exe`, `*.dll`, `*.onnx`, `*.pb.gz`, `*.nnue`), Electrobun build trees (`apps/desktop/build/**`, `apps/desktop/.cottontail-tmp/**`, `apps/desktop/.hutch/**`), Windows machine-specific shortcuts (`*.lnk`), `.env*`, `.dev.vars*`, or any single file larger than **5 MB**.
- Keep `vendor/devand-ui` free of nested `.git` directories and credentials, and preserve `vendor/devand-ui/dist/**` so `git clone && bun install` works cleanly on any machine.

---

## 4. Exact Verification Checklist (Zero Tolerance: 0 Errors, 0 Warnings)

Run these commands from the repository root (`$env:PATH = "$env:USERPROFILE\.bun\bin;$env:PATH"` on Windows PowerShell):

```powershell
# 1. Lint & formatting (Biome 2.6 — 0 errors, 0 warnings)
bunx biome check packages apps

# 2. Typecheck across ALL workspaces
bun run typecheck
bun --filter @escaque/desktop typecheck
bun --cwd apps/landing run typecheck

# 3. Automated test suites (Vitest: @escaque/shared + @escaque/api)
bun run test

# 4. Blood native core check & tests (19/19 pass, 0 lint)
Push-Location core\escaque-blood
..\..\tools\blood\blood.cmd check
..\..\tools\blood\blood.cmd test
Pop-Location

# 5. Production builds (shared, api, web, landing, desktop)
bun run build
bun --cwd apps/landing run build
bun --filter @escaque/desktop build
```

### Live Visual & Functional QA Gate
Before tagging a release or merging UI work:
1. Ensure port `3141` is free, build `apps/web`, and start `apps/api` cleanly.
2. Verify in Chromium at **`1440×900`** and **`390×844`**:
   - `0` console errors, `0` page errors, `0` failed network requests (`HTTP >= 400`), `0` horizontal overflow.
   - Multi-Tab Analysis (`+`, tab switch, `Importar PGN ▾`, Copy FEN/PGN `.btn-icon-swap`, Board Setup modal, Engine quick pills, Embedded Opening Explorer bars, NAG pills + comment bar).
   - Board & Piece Customization (`7 × 12 = 84` offline SVGs under `apps/web/public/pieces/`, crisp 8×8 checkerboard + corner coordinates across themes).
   - Live Broadcasts (`Torneos en Vivo`) loading & opening games into an Analysis Tab.
   - `devand-ui` 1:1 fidelity (`#liquidModalGoo`, 19 themes × Claro/Oscuro, 7 nav styles).
3. Stop the local server cleanly when QA finishes.
4. For `https://chess.devand.net`, verify `HTTP 200`, `0` console errors, `0` broken images, interactive theme switcher, liquid modal, and Changelog rendering at both `1440×900` and `390×844`.
