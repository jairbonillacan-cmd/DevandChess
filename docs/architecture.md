# Architecture

DevandChess is a local-first desktop chess application structured as a Bun monorepo. All user data, tactical datasets, neural models, and engine processes live on the user's machine with no required cloud account or background telemetry.

## High-Level Overview

```mermaid
flowchart LR
    subgraph Desktop["Native Shell · apps/desktop (Electrobun + WebView2)"]
        UI["apps/web · SolidJS 1.9 + Tailwind v4 + Chessground\n14 offline SVG piece sets · 18 boards · pdfjs-dist"]
    end

    subgraph Server["Local Server · apps/api (Fastify 5 · 127.0.0.1:3141)"]
        REST["REST API (/api/*)"]
        WS["WebSocket (/ws/engine)\nParallel multi-engine streams"]
        Bridge["Native Core Bridge\nNDJSON stdio + TS fallback"]
        Vision["PDF / Image Diagram Scanner\nONNX Runtime"]
        Coach["Hybrid Coach\nDeterministic + optional local LLM"]
    end

    subgraph Engines["Local Processes & Models"]
        Blood["Optional Blood Core\nNative x86-64 binary"]
        SF["Stockfish 19 NNUE\nCPU UCI"]
        LC0["Leela Chess Zero\nGPU DirectML / CPU-DNNL"]
        Maia["Maia-3 Chessformer\nONNX (600-2600 Elo)"]
        CNN["ChessTal CNN\nONNX 64x64 classifier"]
        LLM["Ollama / llama.cpp\nOptional localhost"]
    end

    subgraph Data["Local Storage (data/)"]
        SQLite["SQLite WAL\nProfile, FSRS cards, games, studies"]
        DuckDB["DuckDB + Apache Parquet\n50k puzzles · 3,865 ECO openings"]
    end

    UI <--> REST
    UI <--> WS
    REST --> Bridge --> Blood
    REST --> Vision --> CNN
    REST --> Coach --> LLM
    Coach --> Bridge
    REST --> SQLite
    REST --> DuckDB
    WS --> SF
    WS --> LC0
    WS --> Maia
```

## Monorepo Layout

| Path | Responsibility |
| :--- | :--- |
| `apps/web/` | SolidJS 1.9 SPA using fine-grained signals (no Virtual DOM), Tailwind CSS v4, Chessground, `pdfjs-dist`, bilingual `EN \| ES` UI, 14 offline SVG piece sets (168 files), and 18 board themes. |
| `apps/api/` | Fastify 5 local HTTP + WebSocket server bound to `127.0.0.1:3141`. Serves the built web bundle, manages UCI/ONNX engines, DuckDB Parquet queries, SQLite WAL state, and live broadcast fetching. |
| `apps/desktop/` | Native Windows WebView2 desktop shell powered by Electrobun. Launches and supervises the local API server silently (`windowsHide: true`) and closes it cleanly on exit. |
| `apps/landing/` | Static product showcase and alpha changelog deployed to [chess.devand.net](https://chess.devand.net). |
| `packages/shared/` | Shared TypeScript types, board/piece/language schemas, SAN/FEN/PGN helpers, and FSRS v6 scheduling utilities. |
| `core/` | Optional native Blood systems core exposing an NDJSON stdio server (`serve`) for FEN inspection, Zobrist hashing, notation conversion, move accuracy metrics, and deterministic coaching hints. |
| `data/` | Tracked compact Parquet datasets (`puzzles.parquet`, `eco.parquet`) plus gitignored local user state (SQLite WAL database, cached ONNX models, local PDF books). |
| `scripts/` | Idempotent Windows engine/dataset bootstrap (`scripts/setup-engines.ps1`) and desktop launchers (`scripts/launch/`). |

## Core Subsystems

### 1. Parallel Multi-Engine Streaming (`/ws/engine`)
- **Stockfish 19 (UCI, CPU)**: Multithreaded NNUE evaluation with configurable threads, hash size, depth, MultiPV (1–4), and WDL output.
- **Leela Chess Zero (UCI, DirectML GPU / CPU-DNNL)**: Positional neural evaluation bounded by node budgets (`go nodes`) to avoid saturating integrated or discrete GPUs.
- **Maia-3 (ONNX Runtime)**: Human-calibrated move probability predictions across `600–2600` Elo (`5m`, `23m`, or `79m` variants) used both as an analysis radar and as a sparring opponent.

Each engine runs in its own isolated slot over a single WebSocket connection with request cancellation on position changes.

### 2. Dual Local Storage (SQLite WAL + DuckDB Parquet)
- **SQLite (WAL mode)** handles transactional user data: profile settings, board/piece/language preferences, personal games, studies, opening repertoires, Woodpecker sets, and FSRS v6 spaced-repetition cards.
- **DuckDB over Apache Parquet** serves read-only analytical queries directly from `data/puzzles.parquet` (50,000 Lichess puzzles) and `data/eco.parquet` (3,865 ECO openings) with parameterized SQL queries.

### 3. Native Systems Core & TypeScript Fallback
The optional native core in `core/` runs as a persistent NDJSON child process (`serve`) supporting `health`, `notation`, `inspect-fen`, `metrics`, `zobrist`, and `coach`. When the native binary is not compiled on a machine, `apps/api` transparently falls back to an identical deterministic TypeScript implementation in `packages/shared/`.

### 4. Local Diagram Vision (ONNX)
The built-in PDF reader (`pdfjs-dist`) lets users crop or paste (`Ctrl+V`) chess diagrams. The frontend normalizes the 8×8 grid into 64 grayscale `64×64` tensors and sends them to `/api/vision`, where `onnxruntime-node` runs local CNN inference to output a validated FEN string ready for analysis.

### 5. Live Broadcasts & External Sync
Network access is strictly opt-in for external features:
- Fetching public live tournament rounds (Lichess Broadcasts NDJSON with short local caching and offline fallback).
- Optional Opening Explorer queries (Masters / Lichess) with local fallback.
- Optional public game imports from Lichess and Chess.com usernames.
- Optional local LLM coaching via user-configured Ollama (`127.0.0.1:11434`) or `llama.cpp` (`127.0.0.1:8080`).
