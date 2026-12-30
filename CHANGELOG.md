# Changelog

All notable changes to **DevandChess** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

> **Status:** DevandChess is currently in **Early Alpha (`0.1.0-alpha`)**. Interfaces, storage schemas, and shortcuts may still evolve as feedback comes in.

---

## [0.1.0-alpha] - 2026-12-29

Initial public early alpha release of DevandChess for Windows.

### Added
- **Multi-Tab Analysis Studio**: Open, compare, duplicate, and rename multiple positions or games simultaneously; non-destructive variation sidelines (`Promote` / `Mainline`) so exploring alternatives never erases your game; PGN/FEN import and export; interactive Board Setup editor; embedded Masters and Lichess Opening Explorer with W/D/L bars; NAG annotations (`! ? !! ?? !? ?!`) and move comments.
- **Pro Analysis Tools (Inspired by Lichess, En Croissant, Nibbler & Lucas Chess)**:
  - **Show Threat (`X`)**: Fast null-move Stockfish 19 analysis (`POST /api/engines/threat` with LRU cache) revealing the opponent's strongest threat with a red board arrow and score readout.
  - **Live WDL Probability Bar & Hover-PV Preview**: Streams Stockfish 19 and Lc0 `UCI_ShowWDL` Win/Draw/Loss percentages live in the Engine panel, plus yellow preview arrows when hovering candidate PV lines.
  - **Tactical Heatmap (`H`) & Positional Insights**: Real-time sub-millisecond board overlay highlighting hanging pieces and contested squares alongside passed pawns, bishop pair, and open files.
  - **Learn from Your Mistakes Drill**: Interactive blunder & mistake retry loop directly inside `Analysis > Report` with side filtering, hints, answer reveal, and one-click FSRS export.
  - **Practice from Here (`P`) & Focus / Zen Mode (`Z`)**: Jump straight from any Analysis position into a live Play match against Maia-3, Stockfish 19, or Lc0, or collapse navigation chrome for distraction-free study.
- **Triple Engine Support**: Parallel local analysis and sparring with **Stockfish 19** (CPU), **Leela Chess Zero** (DirectML GPU / CPU-DNNL), and **Maia-3** (ONNX human-like move predictions from 600 to 2600 Elo), plus custom UCI engine registration.
- **Offline Board & Piece Customization**:
  - **20 offline SVG piece sets** (240 local SVGs): 6 original & distinctive editions (`inkbit`, `pixel`, `bauhaus`, `icpieces`, `riohacha`, `spatial`) plus 14 classic/tournament sets (`cburnett`, `merida`, `alpha`, `staunty`, `california`, `maestro`, `neo`, `cardinal`, `fresca`, `tatiana`, `governor`, `dubrovny`, `kosal`, and `companion`).
  - **28 curated board themes**: 10 textured artisan boards (`1-Bit Mac`, `Print Grain`, `Pocket LCD`, `Rose Press`, `Copper Engraving`, `Risograph`, `Blueprint`, `CRT Phosphor`, `Bauhaus Grid`, and `Kyoto Tatami`) rendered via crisp inline SVG pattern tiles with retro pixel coordinate halos, alongside 18 flat calibrated boards across Classic, Wood, Modern, and Soft styles.
  - **12 one-click look presets** (6 Original: *Stardust 1-Bit*, *Pocket 1989*, *Print Grain*, *Rose Press*, *Blueprint*, *1925 Book* + 6 Classic: *Nordic Ice*, *Tournament Classic*, *Warm Walnut*, *Midnight Studio*, *Editorial Linen*, *Royal Indigo*) plus 19 UI palettes in Light and Dark mode.
  - **Bespoke Board Studio & Piece Studio (General + Individual Per-Piece)**: Customize light and dark square hex colors with 8 harmonies, overlay 8 procedural surface textures (`Flat`, `1-Bit`, `Grain`, `Engraved`, `Grid`, `Linen`, `Wood`), pick frame and highlight styles, split White and Black piece sets independently, tune global piece scale, drop shadows, and side tints, and override piece set, color tint, and scale individually across all 12 piece slots (`wK..bP`) or 6 piece types (`K..P`) with full SQLite persistence.
- **Bilingual Interface (`EN | ES`)**: English default with instant switching to Spanish, plus independent piece notation toggling (`K, Q, R, B, N` ↔ `R, D, T, A, C`).
- **Offline Training & Library**:
  - **50,000 tactical puzzles** and **3,865 ECO openings** stored locally in DuckDB Parquet.
  - Woodpecker cycles, 3-minute Puzzle Storm, blindfold mode, and FSRS v6 spaced repetition.
  - Opening repertoires, 32 endgame drills with cached Syzygy lookup, board vision drills, and sparring with optional anti-blunder hints.
  - Local game database (PGN, Lichess, and Chess.com sync), opponent opening prep, live tournament broadcasts, study notebooks, and a side-by-side PDF reader with ONNX diagram-to-FEN scanning.
- **Native Windows Desktop Shell**: Electrobun + Edge WebView2 wrapper with silent local server startup, custom multi-size icon, and reproducible engine bootstrap (`scripts/setup-engines.ps1`).

### Performance & Polish
- **Zero-Boot `devand-ui` & Deep Code-Splitting**: Deferred `devand-ui` runtime helpers, theme metadata, `#liquidModalGoo` modals, secondary module tabs (`Database`, `Tactics`, `Openings`, `Studies`, `Play`), `Analysis` sub-panels, and `pdfjs-dist` into lazy on-demand chunks (`0 KB` eager `ui-vendor`, `devand-themes`, `devand-modals`, and `pdfjs-dist` on Home; `AnalysisModule` trimmed from `67.5 KB` to `37.3 KB`).
- **Warm Stockfish 19 Standby & In-Memory DuckDB**: Added a pre-warmed Stockfish 19 UCI standby pool cutting first-eval latency on fresh WebSocket connections from `243.7 ms` to `< 5 ms` (`0` orphan processes on shutdown), alongside in-memory DuckDB Parquet tables (50,000 puzzles & 3,865 ECO openings), client-side LRU caching, `AbortController` cancellation, ETag/304 responses, and `requestAnimationFrame` batching.
- **Full Bilingual EN/ES Parity & Hardware Telemetry**: Synced fresh-install defaults (`Player`, `KQRBN`) with English UI, localized all 4 opening repertoires, 32 endgame drills, 13 classic studies, and review labels across both English and Spanish via `?lang=en|es`, and wired live CPU/RAM hardware telemetry into `Local Engines Status`.
- **Unified Studio Surfaces, 2-Row Engine Panel & Light-Mode Polish**: Merged the Analysis Engine header into 2 compact rows so the Masters Explorer sits above the `900px` fold, widened `EvalBar` to `22px`, resized switches to `34×20px`, replaced stacked pill bars with borderless inline subtabs across Play/Train/Library, calibrated soft `light-dark(...)` active rings and matte palette discs for Light and Dark modes, aligned Live Broadcasts flush to a `340px` rail, and removed redundant CTAs and decorative icons.
- **4-Act Editorial Website (`chess.devand.net`) & Playable Board Atelier**: Redesigned `apps/landing` with a borderless header and dual-tone theme swatch, asymmetric hero with an interactive 3-view capture stage (`Triple Engine`, `Explorer & NAG`, `Live Broadcasts`), a genuinely playable Board Atelier with legal click-to-move, auto-reply, single-row toolbar, scoped artisan textures, and lazy piece hydration, a live 3-tab Analysis Inspector with high-contrast Light WDL bars, a deduplicated 2-column Training & Architecture ledger, and a unified single-block PowerShell install modal (`103.5 KB` cold CSS, `52.4 KB` cold JS, `CLS 0`).
- **Play Mode Reliability & Controls**: Fixed Chessground pointer/drag listener binding when toggling interactivity or flipping board orientation (White/Black), added instant move-to-start directly on the Play board, eliminated optimistic move snap-back flicker during Coach blunder checks, added live `Undo` (takeback) and `Hint` controls, and added automatic Stockfish fallback if Maia-3 or Lc0 encounters an error.

### Planned for Upcoming Alpha Builds
- Signed standalone Windows installers and automatic update channels.
- Native macOS and Linux desktop builds.
- Deeper PGN repertoire import/export and study sharing workflows.
- Expanded localization and community-driven UX refinements.
