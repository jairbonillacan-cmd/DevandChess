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
- **Route & Feature Code-Splitting**: Split primary views, training modules, library tabs, customization panels, and `pdfjs-dist` into lazy on-demand chunks with pointer and focus prefetching, reducing the initial web entry bundle from `1,032 KB` to `58 KB` (`~19 KB` gzipped).
- **Engine Streaming & Local Caching**: Added server-side evaluation coalescing and client `requestAnimationFrame` batching for smooth multi-engine updates, alongside SQLite WAL tuning, hot-route caching, Brotli/Gzip compression, and immutable cache headers for static assets and piece SVGs.
- **Streamlined Desktop Workspace**: Refined the Home dashboard, top header bar, unified multi-tab Analysis toolbar, single-row Board Studio presets, board-first Play layout, Live Broadcasts view, and single-row mobile header for sharper hierarchy across Light and Dark modes.
- **Faster Desktop & Website Startup**: Tuned Electrobun health-probe backoff (`40ms` to `100ms`) for quicker cold starts, and added Cloudflare edge caching (`_headers`), scheme-matched hero preloading, lazy offscreen imagery, and metric-matched font fallbacks on `chess.devand.net`.

### Planned for Upcoming Alpha Builds
- Signed standalone Windows installers and automatic update channels.
- Native macOS and Linux desktop builds.
- Deeper PGN repertoire import/export and study sharing workflows.
- Expanded localization and community-driven UX refinements.
