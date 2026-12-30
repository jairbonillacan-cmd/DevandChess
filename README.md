<p align="center">
  <img src="apps/web/public/brand/devandchess-logo.png" alt="DevandChess" width="112" />
</p>

<h1 align="center">DevandChess</h1>

<p align="center">
  Local-first desktop chess analysis and training studio for Windows.
</p>

<p align="center">
  <a href="https://chess.devand.net">Website</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="LICENSE">MIT License</a>
</p>

> **Early Alpha (`v0.1.0-alpha`)** — DevandChess is under active development and currently targets **Windows 10/11 (x64)**. Core workflows are functional locally, while packaging, cross-platform support, and polish continue to evolve.

---

## Screenshots

| Multi-Tab Analysis & Triple Engine | Opening Explorer & Annotations |
| :---: | :---: |
| <picture><source media="(prefers-color-scheme: light)" srcset="apps/landing/public/media/captures/analysis-triple-engine-light.png" /><source media="(prefers-color-scheme: dark)" srcset="apps/landing/public/media/captures/analysis-triple-engine.png" /><img alt="Multi-Tab Analysis and Triple Engine" src="apps/landing/public/media/captures/analysis-triple-engine.png" /></picture> | <picture><source media="(prefers-color-scheme: light)" srcset="apps/landing/public/media/captures/analysis-explorer-nag-light.png" /><source media="(prefers-color-scheme: dark)" srcset="apps/landing/public/media/captures/analysis-explorer-nag.png" /><img alt="Opening Explorer and NAG Annotations" src="apps/landing/public/media/captures/analysis-explorer-nag.png" /></picture> |
| **Board & Piece Studio (20 Sets · 28 Boards)** | **Live Tournament Broadcasts** |
| <picture><source media="(prefers-color-scheme: light)" srcset="apps/landing/public/media/captures/board-studio-light.png" /><source media="(prefers-color-scheme: dark)" srcset="apps/landing/public/media/captures/board-studio.png" /><img alt="Board and Piece Customization Studio" src="apps/landing/public/media/captures/board-studio.png" /></picture> | <picture><source media="(prefers-color-scheme: light)" srcset="apps/landing/public/media/captures/live-broadcasts-light.png" /><source media="(prefers-color-scheme: dark)" srcset="apps/landing/public/media/captures/live-broadcasts.png" /><img alt="Live Tournament Broadcasts" src="apps/landing/public/media/captures/live-broadcasts.png" /></picture> |

---

## Features

- **Multi-Tab Analysis Studio** — Open and compare multiple games or positions side by side, import/export PGN and FEN, edit positions visually, inspect Masters & Lichess opening explorer win/draw/loss bars, and annotate moves with NAG glyphs and comments.
- **Triple Engine Support** — Run **Stockfish 19** (CPU NNUE), **Leela Chess Zero** (DirectML GPU or CPU-DNNL), and **Maia-3** (ONNX human-calibrated predictions across 600–2600 Elo) in parallel over a local WebSocket, or register any custom UCI engine.
- **Offline Board & Piece Customization** — Choose from **12 one-click presets** (6 Original graphic editions + 6 Classic looks), **20 offline SVG piece sets** (240 bundled SVGs, including 1-Bit Ink, Pixel, Bauhaus, Monograph, Riohacha, and Spatial), **28 curated board themes** (including 10 textured artisan editions: 1-Bit Mac dither, Print Grain, Pocket LCD, Rose Press, Copper Engraving, Risograph, Blueprint, CRT Phosphor, Bauhaus Grid, and Kyoto Tatami), and **19 Light/Dark UI palettes**, with configurable coordinates, animation speed, highlights, and synthesized audio.
- **50,000 Offline Puzzles & Training** — Powered locally by DuckDB Parquet (`puzzles.parquet` and 3,865 ECO openings in `eco.parquet`), with adaptive puzzles, Woodpecker cycles, Puzzle Storm, blindfold tactics, FSRS v6 spaced repetition, opening repertoires, 32 endgame drills, and board vision exercises.
- **Sparring & Live Broadcasts** — Play rated-style sparring games against Maia-3, Stockfish, or Lc0 with optional anti-blunder hints, sync public games from Lichess or Chess.com, and follow live GM/FIDE tournament broadcasts directly into an analysis tab.
- **PDF Reader & Diagram Scanner** — Read chess books side by side with a synced board and convert cropped or pasted (`Ctrl+V`) diagrams straight to FEN using a local ONNX CNN classifier.
- **Bilingual `EN | ES` UI & Study Content** — Instant English and Spanish switching across the entire interface, 4 opening repertoires, 32 endgame drills, and 13 classic studies, plus synced algebraic notation (`K, Q, R, B, N` ↔ `R, D, T, A, C`).

---

## Getting Started

### Prerequisites (Windows 10/11 x64)
- [Bun](https://bun.sh/) `>= 1.2`
- Microsoft Edge WebView2 Runtime (preinstalled on Windows 11)
- Git

### 1. Clone and install dependencies

The compact offline puzzle (`50,000` puzzles) and ECO opening (`3,865` lines) Parquet datasets are bundled in `data/` so you can run immediately after installing dependencies:

```powershell
git clone https://github.com/jairbonillacan-cmd/DevandChess.git
cd DevandChess
$env:PATH = "$env:USERPROFILE\.bun\bin;$env:PATH"
bun install
```

### 2. Download local chess engines (optional, recommended)

Engine binaries and neural weights stay outside Git and can be fetched idempotently with the bootstrap script:

```powershell
.\scripts\setup-engines.ps1
```

Useful options:

```powershell
.\scripts\setup-engines.ps1 -CheckOnly
.\scripts\setup-engines.ps1 -CpuOnlyLc0
.\scripts\setup-engines.ps1 -MaiaVariant 23m
```

### 3. Build and run

```powershell
bun run build
```

Run in your browser at `http://127.0.0.1:3141`:

```powershell
bun run start
```

Or build and launch the native Windows desktop shell (Electrobun + WebView2):

```powershell
bun --cwd apps/desktop run build
bun --cwd apps/desktop run run:desktop
```

To generate a local Windows desktop shortcut (`DevandChess.lnk`) with zero console window flash:

```powershell
.\scripts\launch\DevandChess.ps1 -CreateShortcut
```

---

## Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | SolidJS 1.9, Tailwind CSS v4, Chessground, `pdfjs-dist`, `devand-ui` |
| Desktop Shell | Electrobun (Edge WebView2, Bun runtime) |
| Local API & Streaming | Fastify 5 (REST + WebSocket `/ws/engine`) |
| Engines & ML | Stockfish 19 (UCI), Leela Chess Zero (DirectML / CPU), Maia-3 & ChessTal (ONNX Runtime) |
| Local Storage | SQLite (WAL) for user state + DuckDB over Apache Parquet for puzzles & ECO |
| Optional Native Core | Blood systems core (with automatic deterministic TypeScript fallback) |

See [docs/architecture.md](docs/architecture.md) for system diagrams and subsystem details.

---

## Development

```powershell
bun run dev:api                         # Local API + WebSocket server (:3141)
bun run dev:web                         # SolidJS frontend with Vite HMR
bun run dev:desktop                     # Native Electrobun window in dev mode
bun run build                           # Build shared, api, and web bundles
bun --cwd apps/desktop run build        # Build Windows WebView2 desktop shell
bun --cwd apps/landing run build        # Build chess.devand.net static site
bun run typecheck                       # TypeScript checks (shared, api, web)
bun --cwd apps/desktop run typecheck    # TypeScript check (desktop)
bun --cwd apps/landing run typecheck    # TypeScript check (landing)
bun run test                            # Automated test suite (Vitest)
bun run lint                            # Lint & formatting check (Biome)
bun run format                          # Format source files (Biome)
```

---

## Keyboard Shortcuts

*(Automatically disabled while typing in inputs or move comments.)*

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + K` | Open command palette |
| `←` / `→` | Step backward / forward one ply |
| `Home` / `End` | Jump to start / end of line |
| `F` | Flip board orientation |
| `Space` | Toggle active engine analysis |
| `Ctrl + V` | Paste a diagram screenshot in the PDF reader to scan to FEN |
| `Esc` | Close dialogs, menus, or active crop |

---

## Acknowledgments

DevandChess builds on remarkable open-source chess software and datasets:

- [Stockfish](https://stockfishchess.org/) and [Leela Chess Zero](https://lczero.org/)
- [Maia Chess](https://maiachess.com/) for human-like chess neural networks
- [Lichess](https://lichess.org/) for open-source piece sets, ECO openings, puzzles, Chessground, and broadcast streams
- [Blood](https://github.com/anomalyco/blood) for the optional native systems core
- `devand-ui` for the bundled UI theme and interaction primitives

---

## License

Licensed under the [MIT License](LICENSE).
