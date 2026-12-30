# Changelog

All notable changes to **DevandChess** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

> **Status:** DevandChess is currently in **Early Alpha (`0.1.0-alpha`)**. Interfaces, storage schemas, and shortcuts may still evolve as feedback comes in.

---

## [0.1.0-alpha] - 2026-12-29

Initial public early alpha release of DevandChess for Windows.

### Added
- **Multi-Tab Analysis Studio**: Open, compare, duplicate, and rename multiple positions or games simultaneously; PGN/FEN import and export; interactive Board Setup editor; embedded Masters and Lichess Opening Explorer with W/D/L bars; NAG annotations (`! ? !! ?? !? ?!`) and move comments.
- **Triple Engine Support**: Parallel local analysis and sparring with **Stockfish 19** (CPU), **Leela Chess Zero** (DirectML GPU / CPU-DNNL), and **Maia-3** (ONNX human-like move predictions from 600 to 2600 Elo), plus custom UCI engine registration.
- **Offline Board & Piece Customization**:
  - **20 offline SVG piece sets** (240 local SVGs): 6 original & distinctive editions (`inkbit`, `pixel`, `bauhaus`, `icpieces`, `riohacha`, `spatial`) plus 14 classic/tournament sets (`cburnett`, `merida`, `alpha`, `staunty`, `california`, `maestro`, `neo`, `cardinal`, `fresca`, `tatiana`, `governor`, `dubrovny`, `kosal`, and `companion`).
  - **28 curated board themes**: 10 textured artisan boards (`1-Bit Mac`, `Print Grain`, `Pocket LCD`, `Rose Press`, `Copper Engraving`, `Risograph`, `Blueprint`, `CRT Phosphor`, `Bauhaus Grid`, and `Kyoto Tatami`) rendered via crisp inline SVG pattern tiles with retro pixel coordinate halos, alongside 18 flat calibrated boards across Classic, Wood, Modern, and Soft styles.
  - **12 one-click look presets** (6 Original: *Stardust 1-Bit*, *Pocket 1989*, *Print Grain*, *Rose Press*, *Blueprint*, *1925 Book* + 6 Classic: *Nordic Ice*, *Tournament Classic*, *Warm Walnut*, *Midnight Studio*, *Editorial Linen*, *Royal Indigo*) plus 19 UI palettes in Light and Dark mode.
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
- **Monumental Single-Bar Analysis & Calm Studio Polish**: Slimmed the desktop top bar to `44px`, unified Analysis tabs and actions into one `40px` bar for an oversized `656×656px` board with unified hairline-divided triple engine lines and a calibrated `18px` evaluation bar, removed nested double-tab stacks across Play/Train/Library, added a Quick Opening Starter to Play, and harmonized all 14 piece-set swatches over alternating slate checkerboards in Board Studio and Board Setup.
- **Faster Desktop & Website Startup (`chess.devand.net`)**: Switched Electrobun to launch the compiled API bundle in parallel with WebView2 initialization, trimmed `apps/landing` cold JS from `173.5 KB` to `49.7 KB` (`16.5 kB` gzip, `-71.4%`) and cold CSS from `233.0 KB` to `134.6 KB` (`22.4 kB` gzip, `-42.2%`) via modular CSS layers, compact 19-theme metadata, and lazy ES locale + `#liquidModalGoo` modal chunks, paired with dual-format WebP/PNG captures and Cloudflare edge caching.

### Planned for Upcoming Alpha Builds
- Signed standalone Windows installers and automatic update channels.
- Native macOS and Linux desktop builds.
- Deeper PGN repertoire import/export and study sharing workflows.
- Expanded localization and community-driven UX refinements.
