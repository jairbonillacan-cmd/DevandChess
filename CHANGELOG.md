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
  - **14 offline SVG piece sets** (168 local SVGs): `cburnett`, `merida`, `alpha`, `staunty`, `california`, `maestro`, `neo`, `cardinal`, `fresca`, `tatiana`, `governor`, `dubrovny`, `kosal`, and `companion`.
  - **18 curated board themes** across Classic, Wood, Modern, and Soft styles.
  - **6 one-click look presets** (*Nordic Ice*, *Tournament Classic*, *Warm Walnut*, *Midnight Studio*, *Editorial Linen*, *Royal Indigo*) plus 19 UI palettes in Light and Dark mode.
- **Bilingual Interface (`EN | ES`)**: English default with instant switching to Spanish, plus independent piece notation toggling (`K, Q, R, B, N` ↔ `R, D, T, A, C`).
- **Offline Training & Library**:
  - **50,000 tactical puzzles** and **3,865 ECO openings** stored locally in DuckDB Parquet.
  - Woodpecker cycles, 3-minute Puzzle Storm, blindfold mode, and FSRS v6 spaced repetition.
  - Opening repertoires, 32 endgame drills with cached Syzygy lookup, board vision drills, and sparring with optional anti-blunder hints.
  - Local game database (PGN, Lichess, and Chess.com sync), opponent opening prep, live tournament broadcasts, study notebooks, and a side-by-side PDF reader with ONNX diagram-to-FEN scanning.
- **Native Windows Desktop Shell**: Electrobun + Edge WebView2 wrapper with silent local server startup, custom multi-size icon, and reproducible engine bootstrap (`scripts/setup-engines.ps1`).

### Performance & Polish
- **Route & Feature Code-Splitting**: Split primary views, training modules, library tabs, customization panels, and `pdfjs-dist` into lazy on-demand chunks with pointer and focus prefetching, reducing the initial web entry bundle from `1,032 KB` to `53.68 KB`.
- **In-Memory DuckDB & Zero-Stutter Analysis**: Materialized the bundled 50,000-puzzle and 3,865-opening Parquet datasets into in-memory DuckDB tables at startup with background pre-warming, paired with client-side LRU caching (512-FEN legal moves, Opening Explorer, ECO lookups, and Maia-3), `AbortController` request cancellation, server-side evaluation coalescing, ETag/304 responses, and `requestAnimationFrame` batching.
- **Tonal Elevation & Locked Studio Workspace**: Refined Light and Dark themes across the desktop app and website with calm tonal surfaces, quiet hairlines, ultra-thin scrollbars, a borderless top bar, a full-viewport Home view with live analysis continuation, a locked-viewport desktop Analysis workspace with an `18px` evaluation bar and compact 2-column algebraic moves, and clean segmented controls across Play, Train, Library, and Settings.
- **Faster Desktop & Website Startup**: Switched Electrobun to launch the compiled API bundle directly (`bun apps/api/dist/index.js`) in parallel with WebView2 window initialization (`40ms` to `100ms` health-probe backoff), and added dual-format WebP/PNG (`<picture>`) imagery, `image/webp` hero preloading, Cloudflare edge caching (`_headers`), non-render-blocking web fonts, and metric-matched font fallbacks on `chess.devand.net`.

### Planned for Upcoming Alpha Builds
- Signed standalone Windows installers and automatic update channels.
- Native macOS and Linux desktop builds.
- Deeper PGN repertoire import/export and study sharing workflows.
- Expanded localization and community-driven UX refinements.
