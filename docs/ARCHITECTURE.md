# Arquitectura Técnica y Contratos de Integración · **Escaque**

**Versión:** 1.0 (Aprobado por Revisión de Arquitectura)  
**Estado:** Fuente Única de Verdad para Implementación (`blood-core`, `backend-api`, `frontend-web`, `desktop-shell`)  
**Plataforma:** Windows 10/11 x86-64 · AMD Ryzen 5 8600G (6c/12t AVX2) · Radeon 760M (RDNA 3) · 31.6 GB RAM

---

## 1. Vista General del Sistema y Presupuesto de Hardware

```mermaid
flowchart LR
    subgraph Desktop["Ventana Nativa PC (apps/desktop · Electrobun 2.0.8 + WebView2)"]
        UI["apps/web · SolidJS 1.9 + Tailwind v4\nSignals (0 VDOM) · chessground · pdfjs-dist"]
    end

    subgraph Backend["apps/api · HTTP + WS (127.0.0.1:3141)"]
        REST["REST API (/api/*)"]
        WS["WebSocket (/ws/engine)\nSlots independientes SF + Lc0 + Maia"]
        Bridge["blood-bridge.ts\nNDJSON stdio persistente"]
        Coach["coach-service.ts\nNivel 1 Blood + Nivel 2 LLM"]
        Vision["vision-service.ts\nChessTal CNN ONNX"]
    end

    subgraph Native["Procesos y Núcleos Locales"]
        Blood["core/escaque-blood\nescaque-blood.exe (Blood LLVM)"]
        SF["engines/stockfish\nStockfish 19 NNUE (CPU 4t)"]
        LC0["engines/lc0\nLc0 v0.32.1 DirectML (GPU 760M)"]
        Maia["data/models\nMaia-3 ONNX (5m/23m/79m)"]
        CNN["engines/vision\nmodelo_cnn.onnx (4.6 MB)"]
        LLM["Ollama / llama.cpp (Opcional)\n127.0.0.1:11434 o :8080"]
    end

    subgraph Storage["Almacenamiento Dual Local (data/)"]
        SQLite["escaque.db (SQLite WAL)\nOLTP Estado de Usuario"]
        DuckDB["DuckDB (@duckdb/node-api)\npuzzles.parquet (50k) · eco.parquet (3,865)"]
        Books["data/books/*.pdf"]
    end

    UI <-->|HTTP JSON| REST
    UI <-->|WS Multi-Motor| WS
    REST --> Bridge --> Blood
    REST --> Vision --> CNN
    REST --> Coach --> LLM
    Coach --> Bridge
    REST --> SQLite
    REST --> DuckDB
    REST --> Books
    WS --> SF
    WS --> LC0
    WS --> Maia
```

### Presupuesto de Recursos Locales (Ryzen 5 8600G + Radeon 760M + 31.6 GB RAM)

| Componente | Dispositivo | Presupuesto por defecto | Límite máximo | Notas de aislamiento |
| :--- | :--- | :--- | :--- | :--- |
| **Stockfish 19 NNUE** | CPU (AVX2) | `4` hilos, Hash `512 MB`, MultiPV `3`, Depth `20` | `8` hilos, Hash `2048 MB` | Deja 4–8 hilos libres para UI, Maia-3 y OS |
| **Lc0 v0.32.1** | GPU Radeon 760M (DirectML) / fallback CPU-DNNL | Desactivado por defecto en Análisis; al activar: `800` nodos, MultiPV `2` | `2500` nodos | Nunca usar `go depth` en Lc0; acotar por `nodes` evita saturar la iGPU |
| **Maia-3 ONNX** | CPU ONNX Runtime | Variante `5m` (~25–50 ms por consulta) | `23m` / `79m` seleccionables | Inferencia puntual por posición (sin bucle continuo) |
| **ChessTal CNN ONNX** | CPU ONNX Runtime | Lote `[64, 64, 64, 1]` (~40–80 ms por diagrama) | Bajo demanda | Sesión ONNX cargada perezosamente al abrir Lector PDF |
| **escaque-blood.exe** | CPU Nativo | 1 proceso hijo persistente (`serve`), < 8 MB RAM | 1 proceso | Auto-reinicio único en fallo; latencia < 1 ms |
| **DuckDB + Parquet** | CPU + RAM | `memory_limit = '1GB'`, `threads = 4`, solo lectura | `2GB` | Consultas vectorizadas < 20 ms sobre 50,000 puzzles |
| **SQLite WAL** | Disco SSD + RAM | `journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000` | — | Fuente única de escritura transaccional |

---

## 2. Estructura Oficial del Monorepo (`c:\Users\jairb\Desktop\Proyectos\Chess`)

Todos los agentes y scripts deben respetar esta estructura exacta (cero rutas legadas como `apps/server`, `core/blood` o `crates/`):

```text
Chess/
├── package.json                        # Bun workspace root ("workspaces": ["packages/*", "apps/*"])
├── biome.json                          # Linter & formatter único (Biome 2.6)
├── tsconfig.base.json                  # Configuración TS estricta compartida
├── .gitignore
├── README.md
├── iniciar-escaque.bat                 # Lanzador Windows 1 clic
├── iniciar-escaque.ps1                 # Orquestador inicio limpio (API + Electrobun / navegador)
├── docs/
│   ├── PRD.md                          # Requerimientos de producto aprobados
│   ├── ARCHITECTURE.md                 # Este documento (contratos y esquemas)
│   └── adr/
│       ├── ADR-001-blood-systems-core.md
│       ├── ADR-002-electrobun-bun-desktop.md
│       ├── ADR-003-solidjs-signals-ui.md
│       ├── ADR-004-dual-storage-sqlite-duckdb.md
│       ├── ADR-005-triple-engine-sf-maia3-lc0.md
│       ├── ADR-006-pdf-diagram-onnx-chesstal.md
│       ├── ADR-007-hybrid-spanish-coach.md
│       └── ADR-008-adult-pedagogy-woodpecker-fsrs.md
├── tools/
│   └── blood/                          # Compilador anomalyco/blood v0.0.26 Windows x86-64
├── engines/
│   ├── stockfish/                      # PRESERVADO · Stockfish 19 NNUE
│   ├── lc0/                            # Lc0 v0.32.1 (onnx-dml o fallback cpu-dnnl) + red .pb.gz
│   └── vision/                         # ChessTal CNN (modelo_cnn.onnx + classes_cnn.json)
├── data/
│   ├── escaque.db                      # SQLite WAL (estado usuario, FSRS, juegos, repertorios, PDFs)
│   ├── puzzles.parquet                 # 50,000+ puzzles reales Lichess (DuckDB)
│   ├── eco.parquet                     # 3,865 aperturas ECO con name_es (DuckDB)
│   ├── books/                          # PRESERVADO · PDFs locales del usuario
│   └── models/                         # PRESERVADO · Pesos Maia-3 ONNX cacheados
├── core/
│   └── escaque-blood/                  # ★ NÚCLEO DE SISTEMAS EN BLOOD
│       ├── Blood.toml                  # Manifiesto oficial de paquete Blood (o blood.toml según CLI)
│       └── src/
│           ├── main.blood              # Entry point CLI + daemon NDJSON `serve`
│           ├── notation.blood          # SAN ES (R,D,T,A,C) <-> EN (K,Q,R,B,N)
│           ├── board.blood             # Parser FEN, material, fase, ataques y piezas indefensas
│           ├── metrics.blood           # WinProb logística, precisión %, CPL y clasificación
│           ├── zobrist.blood           # Hash Zobrist 64-bit determinista (SplitMix64)
│           ├── coach.blood             # Explicador determinista de conceptos en español
│           └── tests.blood             # Pruebas unitarias nativas `blood test`
├── packages/
│   └── shared/                         # Paquete `@escaque/shared`
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── types.ts                # Tipos compartidos API/WS/UI/Blood
│           ├── blood-contract.ts       # Tipos exactos de peticiones/respuestas Blood + fallback TS
│           ├── fsrs.ts                 # Planificador FSRS v6 (`ts-fsrs`, retención 0.9)
│           ├── notation.ts             # Utilidades SAN ES/EN y diccionario de temas tácticos ES
│           └── chess-utils.ts          # Helpers `chess.js` (UCI↔SAN, PGN, EPD)
└── apps/
    ├── api/                            # Paquete `@escaque/api` · Fastify HTTP + WebSocket (127.0.0.1:3141)
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── scripts/
    │   │   ├── ingest-parquet.ts       # Generador reproducible de puzzles.parquet (50k) + eco.parquet
    │   │   └── verify-stack.ts         # Verificación integral sobre hardware real
    │   └── src/
    │       ├── index.ts                # Boot servidor Fastify + estáticos de apps/web/dist
    │       ├── paths.ts                # Resolución canónica de rutas (root, data, engines, blood)
    │       ├── bridge/
    │       │   └── blood-bridge.ts     # Cliente NDJSON persistente de escaque-blood.exe + ts-fallback
    │       ├── db/
    │       │   ├── schema.sql          # DDL SQLite WAL (solo estado OLTP)
    │       │   ├── sqlite.ts           # Adaptador SQLite (bun:sqlite o node:sqlite transparente)
    │       │   ├── duckdb.ts           # Consultas SQL parametrizadas sobre Parquet
    │       │   └── seeds/              # curriculum.ts, endgames.ts, repertoires.ts, classics.ts, diagnostic.ts
    │       ├── engines/
    │       │   ├── uci-session.ts      # Gestor UCI con perfiles diferenciados Stockfish vs Lc0 vs UCI
    │       │   ├── maia-service.ts     # Inferencia Maia-3 ONNX (5m/23m/79m)
    │       │   ├── vision-service.ts   # Inferencia batch ChessTal CNN ONNX (64 casillas -> FEN)
    │       │   ├── coach-service.ts    # Coach Híbrido (Blood Nivel 1 + Ollama/llama.cpp Nivel 2)
    │       │   └── game-reviewer.ts    # Revisión de partidas (Stockfish + Blood metrics/coach)
    │       ├── routes/                 # profile, engines, coach, puzzles, openings, endgames, sparring, calculation, books, vision, games, studies, blood
    │       └── ws/
    │           └── engine-ws.ts        # Streaming simultáneo SF19 + Lc0 DirectML + Maia-3
    ├── web/                            # Paquete `@escaque/web` · SolidJS 1.9 + Tailwind v4
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── vite.config.ts              # vite-plugin-solid + @tailwindcss/vite
    │   ├── index.html
    │   └── src/
    │       ├── index.tsx
    │       ├── App.tsx
    │       ├── lib/
    │       │   ├── api.ts              # Cliente HTTP tipado
    │       │   ├── engineWs.ts         # Cliente WebSocket triple motor con reconexión y cancelación
    │       │   └── pdfCrop.ts          # Recorte canvas 512x512 -> 64 casillas 64x64 uint8 base64
    │       ├── store/
    │       │   └── appStore.ts         # Signals/Store globales de SolidJS (perfil, tema, notación, ruta)
    │       ├── styles/
    │       │   └── index.css           # Tokens "Escaque · Piedra y Cobre" (@theme Tailwind v4)
    │       ├── components/
    │       │   ├── board/              # ChessboardSolid.tsx, EvalBar.tsx, MoveList.tsx
    │       │   ├── charts/             # EvalGraph.tsx, SkillRadar.tsx
    │       │   └── layout/             # AppShell.tsx, SidebarRail.tsx, TopBar.tsx, CommandPalette.tsx
    │       └── modules/                # dashboard, analysis, tactics, openings, endgames, play, calculation, books, database, studies, settings
    └── desktop/                        # Paquete `@escaque/desktop` · Electrobun 2.0.8 (Zig + Bun + WebView2)
        ├── package.json
        ├── electrobun.config.ts
        └── src/
            └── bun/
                └── index.ts            # Levanta @escaque/api, espera /api/health, abre BrowserWindow nativo
```

---

## 3. Plan de Retiro Limpio del Prototipo Anterior (Obsidiana → Escaque)

Ejecutado al inicio de la Ola 2 antes de instalar dependencias nuevas:

### 3.1 Activos que SE PRESERVAN intactos (NO BORRAR)
- `engines/stockfish/` (incluye `stockfish-windows-x86-64-universal.exe`, 103 MB ya verificados).
- `engines/lc0/`, `engines/vision/`, `tools/blood/` (instalados por `@toolchain`).
- `data/books/` (libros PDF del usuario) y `data/models/` (pesos Maia-3 ONNX cacheados).
- `data/puzzles.parquet` y `data/eco.parquet` (generados por `@toolchain` / `ingest-parquet.ts`).

### 3.2 Contenido pedagógico que SE RECUPERA y REFACTORIZA hacia `apps/api/src/db/seeds/`
Antes de retirar `apps/server/`, el builder de `backend-api` migra y limpia (eliminando toda referencia a `@obsidiana/*` o marca anterior) los seeds verificados de ajedrez:
- `curriculum.ts` (currículo de 4 etapas + guía competitiva FENAMAC/FIDE + 12 posiciones diagnósticas).
- `endgames.ts` (32 finales curados en 5 categorías).
- `repertoires.ts` (4 repertorios comentados: Italiana, Londres, Caro-Kann, Gambito de Dama Declinado).
- `classics.ts` (13 partidas clásicas en modo *Adivina la Jugada*, iniciando con Carlos Torre Repetto vs. Lasker 1925).

### 3.3 Archivos legados que SE ELIMINAN limpiamente
- `iniciar-obsidiana.bat`, `iniciar-obsidiana.ps1`
- `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `node_modules/` de pnpm
- `apps/server/` (reemplazado por `apps/api/`)
- `apps/web/` (prototipo React 19 + Zustand, reemplazado completamente por SolidJS)
- `packages/shared/` anterior (`@obsidiana/shared`, reemplazado por `@escaque/shared`)
- `data/obsidiana.db`, `data/obsidiana.db-wal`, `data/obsidiana.db-shm` (reemplazado por `data/escaque.db`)

---

## 4. Contrato Exacto del Núcleo Blood (`core/escaque-blood`)

Este contrato vincula de forma estricta a `blood-core` y `backend-api` (`blood-bridge.ts`).

### 4.1 Modos de Ejecución y Descubrimiento del Binario
Orden de búsqueda de `blood-bridge.ts`:
1. Variable de entorno `ESCAQUE_BLOOD_BIN`.
2. `core/escaque-blood/target/release/escaque-blood.exe`
3. `core/escaque-blood/build/escaque-blood.exe`
4. `core/escaque-blood/escaque-blood.exe`

El binario soporta **dos modos con payload JSON idéntico**:
1. **Modo Demonio NDJSON (`escaque-blood.exe serve`)** — modo principal de `blood-bridge.ts`:
   - Lee una línea JSON por solicitud en `stdin`, termina cada línea con `\n`, y escribe exactamente **una línea JSON** en `stdout` seguida de `flush`.
   - Solicitud: `{"id":"1","cmd":"inspect-fen","payload":{"fen":"..."}}`
   - Respuesta OK: `{"ok":true,"id":"1","cmd":"inspect-fen","data":{...}}`
   - Respuesta Error: `{"ok":false,"id":"1","cmd":"inspect-fen","error":{"code":"INVALID_FEN","message":"..."}}`
   - Finaliza limpiamente con código `0` al recibir EOF en `stdin` o `{"id":"x","cmd":"quit","payload":{}}`.
2. **Modo CLI Directo (una sola línea a `stdout`)** — para pruebas manuales, scripts y verificación:
   - `escaque-blood.exe <cmd> '<json-payload>'` (si se omite el argumento JSON, lee una línea JSON desde `stdin` o usa `{}` para `health`).
   - Ejemplos rápidos:
     - `escaque-blood.exe health`
     - `escaque-blood.exe zobrist "{\"fen\":\"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1\"}"`
   - En modo CLI directo el campo `id` se omite; código de salida `0` si `ok: true`, código `1` si `ok: false`.

### 4.2 Códigos de Error Estándar
`INVALID_JSON` · `UNKNOWN_CMD` · `INVALID_ARGS` · `INVALID_FEN` · `INTERNAL`

### 4.3 Especificación Exacta de los 6 Comandos

#### 1. `health`
- **Payload:** `{}`
- **`data`:**
```json
{
  "engine": "escaque-blood",
  "version": "1.0.0",
  "bloodVersion": "0.0.26",
  "target": "x86_64-windows",
  "commands": ["health", "notation", "inspect-fen", "metrics", "zobrist", "coach"]
}
```

#### 2. `notation`
Convierte notación algebraica estándar (SAN) entre Inglés (`K, Q, R, B, N`) y Español (`R, D, T, A, C`).
- **Payload:**
```json
{
  "direction": "en_to_es",
  "moves": ["Nf3", "exd5", "O-O", "Qxd5+", "e8=Q#", "Nbd2", "R1e2"]
}
```
*(Alternativamente se acepta `"san": "Nf3 exd5"` cuando no se pasa `"moves"`, separando por espacios).*
- **Reglas exactas:**
  - Mapa `en_to_es`: `K→R`, `Q→D`, `R→T`, `B→A`, `N→C`. Inverso en `es_to_en`.
  - Solo traduce la letra inicial de pieza (si está en `[KQRBN]` o `[RDTAC]` y NO es enroque `O-O`/`O-O-O`/`0-0`) y la letra inmediatamente posterior a `=` (coronación `e8=Q#` → `e8=D#`).
  - Preserva intactos enroques (`O-O`, `O-O-O`), desambiguaciones de casilla/columna/fila (`Nbd2` → `Cbd2`, `R1e2` → `T1e2`), capturas (`x`), jaques (`+`, `#`) y glifos (`!`, `?`, `!?`).
- **`data`:**
```json
{
  "direction": "en_to_es",
  "moves": ["Cf3", "exd5", "O-O", "Dxd5+", "e8=D#", "Cbd2", "T1e2"],
  "text": "Cf3 exd5 O-O Dxd5+ e8=D# Cbd2 T1e2"
}
```

#### 3. `inspect-fen`
Parsea una posición FEN completa, evalúa material, fase, seguridad del rey, ataques y piezas indefensas.
- **Payload:**
```json
{
  "fen": "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2"
}
```
- **Reglas exactas:**
  - Valida 8 filas con suma exacta de 8 columnas cada una, exactamente 1 rey blanco (`K`) y 1 rey negro (`k`), y turno en `{w, b}`. Si falla → `INVALID_FEN`.
  - Valores de material: `P=1, N=3, B=3, R=5, Q=9, K=0`. `diff = white - black`.
  - Fase de partida:
    - `"endgame"` si el material no-peón total (`whiteNonPawn + blackNonPawn`) `<= 24`, o sin damas y `<= 28`.
    - `"opening"` si `fullmoveNumber <= 10` y `pieceCount >= 28`.
    - `"middlegame"` en cualquier otro caso.
  - Seguridad del rey: `castled = true` si rey blanco está en `g1`/`c1`/`h1`/`b1` (o negro en `g8`/`c8`/`h8`/`b8`); `pawnShield` cuenta peones propios en las 3 columnas adyacentes de la fila inmediatamente delantera (`0..3`); `exposed = !castled && fullmoveNumber >= 10 && phase !== "endgame"` o `castled && pawnShield <= 1`.
  - Piezas colgantes (`hangingPieces`): toda pieza no-rey atacada por al menos una pieza rival (`attackers.length > 0`) tal que:
    - `defenders.length === 0` → `status: "undefended"` (pieza completamente indefensa; usada por el Gimnasio *Escáner de Piezas Indefensas*).
    - o `minAttackerValue < pieceValue` → `status: "underdefended"` (pieza atacada por pieza de menor valor).
- **`data`:**
```json
{
  "valid": true,
  "sideToMove": "b",
  "castling": { "wK": true, "wQ": true, "bK": true, "bQ": true },
  "enPassant": "-",
  "halfmoveClock": 1,
  "fullmoveNumber": 2,
  "phase": "opening",
  "pieceCount": 32,
  "material": { "white": 39, "black": 39, "diff": 0 },
  "inCheck": { "white": false, "black": false },
  "kingSafety": {
    "white": { "square": "e1", "castled": false, "pawnShield": 3, "exposed": false },
    "black": { "square": "e8", "castled": false, "pawnShield": 3, "exposed": false }
  },
  "hangingPieces": [
    {
      "square": "e5",
      "color": "b",
      "piece": "p",
      "value": 1,
      "status": "undefended",
      "attackers": ["f3"],
      "defenders": []
    }
  ],
  "attackedSquares": { "whiteCount": 27, "blackCount": 25 }
}
```

#### 4. `metrics`
Calcula probabilidad logística de victoria, pérdida de centipeones (CPL), precisión % (calibrada estilo Lichess) y clasificación de jugada.
- **Payload:**
```json
{
  "evalBeforeCp": 35,
  "evalAfterCp": -190,
  "mateBefore": null,
  "mateAfter": null,
  "color": "w",
  "isBestMove": false,
  "isBook": false,
  "isSacrifice": false
}
```
*(Nota: `evalBeforeCp` y `evalAfterCp` SIEMPRE están normalizados a perspectiva de Blancas: `+` ventaja blanca, `-` ventaja negra. Si `mateBefore`/`mateAfter` no es `null`, se mapea a `+10000` si `> 0` o `-10000` si `< 0`).*
- **Fórmulas deterministas:**
  - `winProbWhite(cp) = 50 + 50 * (2 / (1 + exp(-0.00368208 * clamp(cp, -2000, 2000))) - 1)` *(si Blood utiliza aproximación racional/Padé sin `libm exp`, la desviación máxima permitida es `≤ 0.3` puntos porcentuales)*.
  - `moverBefore = (color == "w") ? winProbWhite(before) : (100 - winProbWhite(before))`
  - `moverAfter = (color == "w") ? winProbWhite(after) : (100 - winProbWhite(after))`
  - `winProbLoss = max(0, moverBefore - moverAfter)`
  - `cpl = max(0, (color == "w") ? (before - after) : (after - before))`
  - `accuracy = clamp(103.1668 * exp(-0.04354 * winProbLoss) - 3.1669, 0, 100)`
  - Clasificación:
    - `isBook` → `"book"`
    - `isBestMove && isSacrifice && moverAfter >= 45` → `"brilliant"`
    - `isBestMove || (winProbLoss <= 0.5 && cpl <= 10)` → `"best"`
    - `winProbLoss <= 2.0` → `"excellent"`
    - `winProbLoss <= 5.0` → `"good"`
    - `winProbLoss <= 10.0` → `"inaccuracy"`
    - `winProbLoss <= 20.0` → `"mistake"`
    - `winProbLoss > 20.0` → `"blunder"`
- **`data`:**
```json
{
  "winProbWhiteBefore": 53.22,
  "winProbWhiteAfter": 33.2,
  "winProbLoss": 20.02,
  "cpl": 225,
  "accuracy": 40.06,
  "classification": "blunder",
  "isCritical": true
}
```

#### 5. `zobrist`
Genera un hash Zobrist de 64 bits determinista y la clave EPD normalizada para indexado y detección de transposiciones.
- **Payload:**
```json
{ "fen": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" }
```
- **Especificación exacta de PRNG (bit-idéntica entre Blood y fallback TS):**
  - Generador **SplitMix64** con semilla inicial `0xE5CA00E202600001` (`u64` wrapping):
    - `z = (state += 0x9E3779B97F4A7C15)`
    - `z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9`
    - `z = (z ^ (z >> 27)) * 0x94D049BB133111EB`
    - `return z ^ (z >> 31)`
  - Orden exacto de generación de la tabla de `781` llaves `u64`:
    1. `0..767`: 12 piezas en orden `[P, N, B, R, Q, K, p, n, b, r, q, k]` × 64 casillas (`a1=0, b1=1, ..., h8=63`, es decir `sq = rank * 8 + file`).
    2. `768`: lado al turno (`XOR` si `sideToMove == 'b'`).
    3. `769..772`: derechos de enroque `[K, Q, k, q]`.
    4. `773..780`: columna de captura al paso `[a..h]` (`XOR` solo si el campo en-passant es distinto de `"-"`).
- **`data`:**
```json
{
  "hashHex": "0123456789abcdef",
  "epd": "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -"
}
```

#### 6. `coach`
Genera una explicación pedagógica determinista en español (ES-MX) cruzando `inspect-fen` antes/después con la evaluación del motor.
- **Payload:**
```json
{
  "fenBefore": "...",
  "fenAfter": "...",
  "moveSan": "Qh5",
  "bestMoveSan": "Nf3",
  "evalBeforeCp": 30,
  "evalAfterCp": -280,
  "mateAfter": null,
  "color": "w",
  "classification": "blunder",
  "ply": 9,
  "notation": "es"
}
```
- **`data`:**
```json
{
  "severity": "critical",
  "headline": "Error grave: dejas material vulnerable",
  "explanation": "Después de Dh5 la evaluación cae 3.10 peones y dejas piezas sin protección adecuada. Con Cf3 mantenías el desarrollo y control central.",
  "motifs": ["hanging_piece", "material_loss", "opening_development"],
  "actionTip": "Antes de comprometer la jugada, revisa en orden: jaques, capturas y amenazas directas del rival.",
  "hangingAfter": ["c2"]
}
```
*(Valores válidos de `severity`: `"info" | "caution" | "warning" | "critical"`. Motivos estandarizados: `"mate_missed"`, `"mate_allowed"`, `"hanging_piece"`, `"material_loss"`, `"king_exposed"`, `"opening_development"`, `"endgame_precision"`, `"tactical_missed"`, `"solid_play"`).*

---

## 5. Esquemas de Almacenamiento Dual Local

### 5.1 DuckDB + Apache Parquet (Analítica OLAP Solo Lectura)

#### `data/puzzles.parquet` (≥ 50,000 filas reales de Lichess, compresión ZSTD)
| Columna | Tipo Parquet/DuckDB | Descripción |
| :--- | :--- | :--- |
| `id` | `VARCHAR` | ID oficial Lichess (`00sHx`) |
| `fen` | `VARCHAR` | FEN previo a la jugada de preparación del rival |
| `moves_uci` | `VARCHAR` | Secuencia UCI separada por espacios (`moves[0]` = jugada rival, `moves[1..]` = solución) |
| `rating` | `INTEGER` | ELO Glicko del puzzle (`500..2700`) |
| `rating_deviation` | `INTEGER` | Desviación de rating |
| `popularity` | `INTEGER` | Popularidad Lichess (`-100..100`, ingesta filtrada `>= 70`) |
| `nb_plays` | `INTEGER` | Número de partidas jugadas en Lichess |
| `themes` | `VARCHAR` | Etiquetas separadas por espacios (`fork middlegame short`) |
| `game_url` | `VARCHAR` | URL de origen Lichess |
| `opening_tags` | `VARCHAR` | Etiquetas de apertura separadas por espacios |

**Distribución balanceada obligatoria en ingesta (50,000 puzzles):**
- `500–900`: 8,000 puzzles · `900–1300`: 12,000 · `1300–1700`: 14,000 · `1700–2100`: 10,000 · `2100–2700`: 6,000.

#### `data/eco.parquet` (3,865 aperturas ECO oficiales `lichess-org/chess-openings`)
| Columna | Tipo Parquet/DuckDB | Descripción |
| :--- | :--- | :--- |
| `eco` | `VARCHAR` | Código ECO (`A00`..`E99`) |
| `name` | `VARCHAR` | Nombre estándar inglés |
| `name_es` | `VARCHAR` | Nombre traducido al español natural |
| `pgn` | `VARCHAR` | Línea PGN canónica |
| `uci` | `VARCHAR` | Secuencia UCI separada por espacios |
| `epd` | `VARCHAR` | EPD de 4 campos (`board turn castling ep`) para búsqueda exacta |

**Regla de seguridad SQL en `duckdb.ts`:** todas las consultas usan parámetros enlazados (`$1`, `$2` o nombrados) y vistas sobre `read_parquet(...)`; jamás se interpolan strings del usuario en SQL.

### 5.2 SQLite WAL (`data/escaque.db`, Transaccional OLTP)

SQLite **NO** contiene tablas `puzzles` ni `eco_openings` (viven exclusivamente en Parquet). Tablas exactas:

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

-- 1. Perfil y preferencias globales (fila única id=1)
CREATE TABLE IF NOT EXISTS user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT 'Jugador',
  age INTEGER NOT NULL DEFAULT 26,
  country TEXT NOT NULL DEFAULT 'México',
  estimated_elo INTEGER NOT NULL DEFAULT 1000,
  tactical_rating INTEGER NOT NULL DEFAULT 1000,
  stage INTEGER NOT NULL DEFAULT 1 CHECK (stage BETWEEN 1 AND 4),
  daily_goal_minutes INTEGER NOT NULL DEFAULT 45 CHECK (daily_goal_minutes IN (30, 45, 60)),
  notation TEXT NOT NULL DEFAULT 'es' CHECK (notation IN ('es', 'en')),
  board_theme TEXT NOT NULL DEFAULT 'piedra' CHECK (board_theme IN ('piedra', 'nogal', 'olivo', 'pizarra')),
  ui_theme TEXT NOT NULL DEFAULT 'dark' CHECK (ui_theme IN ('dark', 'light')),
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  lichess_username TEXT NOT NULL DEFAULT '',
  chesscom_username TEXT NOT NULL DEFAULT '',
  llm_provider TEXT NOT NULL DEFAULT 'none' CHECK (llm_provider IN ('none', 'ollama', 'llamacpp', 'custom')),
  llm_base_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:11434',
  llm_model TEXT NOT NULL DEFAULT '',
  diagnostic_completed INTEGER NOT NULL DEFAULT 0,
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_active_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Bitácora diaria de hábitos y racha
CREATE TABLE IF NOT EXISTS daily_logs (
  date TEXT PRIMARY KEY,
  puzzles_solved INTEGER NOT NULL DEFAULT 0,
  puzzles_correct INTEGER NOT NULL DEFAULT 0,
  fsrs_reviews INTEGER NOT NULL DEFAULT 0,
  endgames_practiced INTEGER NOT NULL DEFAULT 0,
  sparring_games INTEGER NOT NULL DEFAULT 0,
  games_reviewed INTEGER NOT NULL DEFAULT 0,
  calculation_drills INTEGER NOT NULL DEFAULT 0,
  study_minutes INTEGER NOT NULL DEFAULT 0
);

-- 3. Registro de motores IA locales (Stockfish 19, Lc0 DirectML, Maia-3, UCI externos)
CREATE TABLE IF NOT EXISTS engines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('stockfish', 'lc0', 'maia3', 'uci')),
  binary_path TEXT NOT NULL DEFAULT '',
  weights_path TEXT NOT NULL DEFAULT '',
  backend TEXT NOT NULL DEFAULT 'cpu',
  threads INTEGER NOT NULL DEFAULT 4,
  hash_mb INTEGER NOT NULL DEFAULT 512,
  multi_pv INTEGER NOT NULL DEFAULT 3,
  nodes_limit INTEGER NOT NULL DEFAULT 800,
  is_default INTEGER NOT NULL DEFAULT 0,
  version TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Historial de intentos de táctica (ref a data/puzzles.parquet.id)
CREATE TABLE IF NOT EXISTS puzzle_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  puzzle_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  solved INTEGER NOT NULL,
  time_ms INTEGER NOT NULL DEFAULT 0,
  rating_before INTEGER NOT NULL,
  rating_after INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_date ON puzzle_attempts(created_at DESC);

-- 5. Sets y ciclos del Método Woodpecker
CREATE TABLE IF NOT EXISTS woodpecker_sets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  min_rating INTEGER NOT NULL,
  max_rating INTEGER NOT NULL,
  themes TEXT NOT NULL DEFAULT '[]',
  puzzle_ids TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS woodpecker_cycles (
  id TEXT PRIMARY KEY,
  set_id TEXT NOT NULL REFERENCES woodpecker_sets(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL,
  solved_count INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_puzzles INTEGER NOT NULL,
  elapsed_seconds INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  current_index INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

-- 6. Tarjetas unificadas FSRS v6 (errores propios, aperturas, táctica, finales)
CREATE TABLE IF NOT EXISTS fsrs_cards (
  id TEXT PRIMARY KEY,
  card_type TEXT NOT NULL CHECK (card_type IN ('puzzle', 'repertoire', 'endgame', 'blunder')),
  ref_id TEXT NOT NULL,
  title TEXT NOT NULL,
  fen TEXT NOT NULL,
  solution_uci TEXT NOT NULL,
  prompt_note TEXT NOT NULL DEFAULT '',
  due TEXT NOT NULL,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 0,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL DEFAULT 0,
  last_review TEXT
);
CREATE INDEX IF NOT EXISTS idx_fsrs_due ON fsrs_cards(due);
CREATE INDEX IF NOT EXISTS idx_fsrs_type ON fsrs_cards(card_type);

-- 7. Repertorios y árboles de aperturas
CREATE TABLE IF NOT EXISTS repertoires (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('white', 'black')),
  description TEXT NOT NULL DEFAULT '',
  stage_min INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS repertoire_nodes (
  id TEXT PRIMARY KEY,
  repertoire_id TEXT NOT NULL REFERENCES repertoires(id) ON DELETE CASCADE,
  parent_id TEXT,
  fen TEXT NOT NULL,
  move_uci TEXT,
  move_san TEXT,
  ply INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL DEFAULT '',
  plan_tags TEXT NOT NULL DEFAULT '[]',
  is_mainline INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_rep_nodes_rep ON repertoire_nodes(repertoire_id);

-- 8. Progreso en 32 finales esenciales
CREATE TABLE IF NOT EXISTS endgame_progress (
  lesson_id TEXT PRIMARY KEY,
  completed INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  best_moves INTEGER,
  last_practiced TEXT
);

-- 9. Base personal de partidas (Lichess, Chess.com, PGN, Sparring, Torneos)
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  external_id TEXT UNIQUE,
  white TEXT NOT NULL,
  black TEXT NOT NULL,
  white_elo INTEGER,
  black_elo INTEGER,
  result TEXT NOT NULL DEFAULT '*',
  date TEXT NOT NULL,
  event TEXT NOT NULL DEFAULT '',
  time_control TEXT NOT NULL DEFAULT '',
  eco TEXT,
  opening_name TEXT,
  pgn TEXT NOT NULL,
  accuracy_white REAL,
  accuracy_black REAL,
  review_json TEXT,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_games_date ON games(date DESC);
CREATE INDEX IF NOT EXISTS idx_games_source ON games(source);

-- 10. Estudios personales por capítulos
CREATE TABLE IF NOT EXISTS studies (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'personal',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS study_chapters (
  id TEXT PRIMARY KEY,
  study_id TEXT NOT NULL REFERENCES studies(id) ON DELETE CASCADE,
  chapter_order INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  initial_fen TEXT NOT NULL,
  pgn TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  guess_mode INTEGER NOT NULL DEFAULT 0,
  player_color TEXT NOT NULL DEFAULT 'white'
);

-- 11. Torneos locales contra bots
CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'round_robin',
  time_control TEXT NOT NULL DEFAULT '15+10',
  status TEXT NOT NULL DEFAULT 'active',
  current_round INTEGER NOT NULL DEFAULT 1,
  total_rounds INTEGER NOT NULL DEFAULT 3,
  participants_json TEXT NOT NULL,
  matches_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 12. Biblioteca de libros PDF y marcadores de diagramas
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  filename TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  total_pages INTEGER NOT NULL DEFAULT 0,
  current_page INTEGER NOT NULL DEFAULT 1,
  diagram_scans_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS book_bookmarks (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  page INTEGER NOT NULL,
  label TEXT NOT NULL,
  fen TEXT,
  pgn TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 13. Currículo, Gimnasio de Cálculo y Caché Syzygy
CREATE TABLE IF NOT EXISTS curriculum_progress (
  lesson_id TEXT PRIMARY KEY,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS calculation_stats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  drill_type TEXT NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS syzygy_cache (
  fen TEXT PRIMARY KEY,
  response_json TEXT NOT NULL,
  cached_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

---

## 6. Contrato Exacto de REST API (`http://127.0.0.1:3141/api/*`)

- **Formato de error unificado:** HTTP `4xx`/`5xx` con `{ "error": { "code": "STRING_CODE", "message": "Mensaje claro en español" } }`.
- **Prefijo:** todos los endpoints viven bajo `/api`. La SPA SolidJS (`apps/web/dist`) se sirve en `/` con fallback a `index.html` para rutas del cliente.

### 6.1 Sistema, Núcleo Blood y Telemetría
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | — | `{ status: "ok", app: "escaque", runtime, uptimeSec, bloodMode, duckdbReady, engines: { stockfish, lc0, maia3, vision } }` |
| `GET` | `/api/blood/status` | — | `{ mode: "blood-native"|"ts-fallback", binaryPath, version, bloodVersion, pingMs, requestsServed, commands }` |
| `POST` | `/api/blood/inspect-fen` | `{ fen }` | Salida directa `inspect-fen` de Blood |
| `POST` | `/api/blood/notation` | `{ direction, moves \| san }` | Salida directa `notation` de Blood |
| `POST` | `/api/blood/zobrist` | `{ fen }` | Salida directa `zobrist` de Blood |

### 6.2 Módulo 1 · Perfil, Panel Diario, Diagnóstico y Currículo (`dashboard`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/profile` | — | `UserProfile` |
| `PATCH` | `/api/profile` | Campos parciales de `UserProfile` (incl. `llmProvider`, `llmBaseUrl`, `llmModel`, `notation`, `boardTheme`, `uiTheme`) | `UserProfile` actualizado |
| `GET` | `/api/dashboard` | — | `{ profile, todayLog, weeklyLogs, streakDays, dueFsrsCount, skillRadar, dailyRoutine, stageSummary, mexicoGuide }` |
| `GET` | `/api/curriculum` | — | `{ stages: StageCurriculum[], completedLessonIds: string[], mexicoGuide }` |
| `POST` | `/api/curriculum/:lessonId/toggle` | — | `{ lessonId, completed }` |
| `GET` | `/api/diagnostic` | — | `{ questions: DiagnosticQuestion[] }` (12 posiciones legales verificadas) |
| `POST` | `/api/diagnostic/submit` | `{ answers: Array<{ id, moveUci, timeMs }> }` | `{ score, total, estimatedElo, assignedStage, breakdown }` |

### 6.3 Módulo 2 · Triple Motor IA y Coach Explicativo (`analysis`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/engines` | — | `{ engines: EngineConfig[], maia: MaiaStatus, lc0: Lc0Status }` |
| `POST` | `/api/engines` | `{ name, kind, binaryPath, weightsPath?, backend?, threads?, hashMb?, multiPv?, nodesLimit? }` | `EngineConfig` |
| `PATCH` | `/api/engines/:id` | Campos parciales de configuración | `EngineConfig` |
| `DELETE` | `/api/engines/:id` | — | `{ deleted: true }` (protege motores built-in) |
| `POST` | `/api/engines/:id/benchmark` | `{ threads?, nodesLimit? }` | `{ engineName, backend, depth, nodes, nps, elapsedMs }` |
| `POST` | `/api/engines/evaluate` | `{ fen, engineId?, depth?, nodes?, multiPv? }` | `EngineEvaluation` |
| `POST` | `/api/engines/maia/predict` | `{ fen, elo, variant?, priorMoves?, topK?, temperature? }` | `MaiaPrediction` |
| `POST` | `/api/engines/maia/variant` | `{ variant: "5m"|"23m"|"79m" }` | `MaiaStatus` |
| `GET` | `/api/coach/llm-status` | — | `{ configured, reachable, provider, baseUrl, model, availableModels: string[] }` |
| `POST` | `/api/coach/explain` | `{ fenBefore, fenAfter?, moveSan?, bestMoveSan?, evalBeforeCp?, evalAfterCp?, mateAfter?, color?, classification?, ply?, notation?, maiaTopMoves?, lc0TopMove?, useLlm?: boolean }` | `{ deterministic: BloodCoachResult, llm?: { model, text, latencyMs } | null, llmError?: string }` |

### 6.4 Módulo 3 · Táctica DuckDB (50k), Woodpecker y FSRS (`tactics`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/puzzles/stats` | — | `{ totalInParquet, minRating, maxRating, solvedToday, accuracy7d, tacticalRating, ratingBuckets }` |
| `GET` | `/api/puzzles/themes` | — | `{ themes: Array<{ id, labelEs, count }> }` |
| `GET` | `/api/puzzles/next` | `?mode=adaptive|theme|storm|blindfold&minRating=&maxRating=&theme=&excludeIds=&limit=1` | `{ puzzles: PuzzleRecord[], queryMs }` |
| `POST` | `/api/puzzles/attempt` | `{ puzzleId, mode, solved, timeMs, puzzleRating }` | `{ ratingBefore, ratingAfter, delta, addedToFsrs }` |
| `GET` | `/api/puzzles/woodpecker` | — | `{ sets: WoodpeckerSet[] }` |
| `POST` | `/api/puzzles/woodpecker` | `{ name, description?, count, minRating, maxRating, themes? }` | `WoodpeckerSet` (muestrea IDs desde Parquet y persiste set + ciclo 1) |
| `GET` | `/api/puzzles/woodpecker/:setId/puzzles` | — | `{ set, puzzles: PuzzleRecord[] }` |
| `POST` | `/api/puzzles/woodpecker/:setId/cycles` | — | `WoodpeckerCycle` (inicia ciclo N+1 sobre los mismos IDs) |
| `POST` | `/api/puzzles/woodpecker/cycles/:cycleId/progress` | `{ solvedDelta, correctDelta, elapsedSeconds, currentIndex, completed? }` | `WoodpeckerCycle` |
| `DELETE` | `/api/puzzles/woodpecker/:setId` | — | `{ deleted: true }` |
| `GET` | `/api/fsrs/due` | `?type=all|puzzle|repertoire|endgame|blunder&limit=50` | `{ cards: FsrsCardRecord[], totalDue }` |
| `POST` | `/api/fsrs/card` | `{ cardType, refId, title, fen, solutionUci, promptNote? }` | `FsrsCardRecord` |
| `POST` | `/api/fsrs/:cardId/review` | `{ grade: 1|2|3|4 }` | `{ card: FsrsCardRecord, nextIntervalEs: string }` |

### 6.5 Módulo 4 · Aperturas ECO (DuckDB), Repertorios y Explorer (`openings`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/openings/eco/lookup` | `?epd=...` o `?fen=...` | `{ opening: EcoOpening | null, queryMs }` |
| `GET` | `/api/openings/eco/search` | `?q=...&eco=&limit=30` | `{ openings: EcoOpening[], totalCount, queryMs }` |
| `GET` | `/api/openings/explorer` | `?fen=...&source=lichess|masters&ratings=1000,1200,1400` | `{ source, white, draws, black, moves: ExplorerMove[], offlineFallback?: boolean }` |
| `GET` | `/api/repertoires` | — | `{ repertoires: RepertoireRecord[] }` |
| `POST` | `/api/repertoires` | `{ name, color, description?, stageMin? }` | `RepertoireRecord` |
| `GET` | `/api/repertoires/:id` | — | `{ repertoire, nodes: RepertoireNode[] }` |
| `POST` | `/api/repertoires/:id/nodes` | `{ parentId, fen, moveUci, moveSan, ply, comment?, planTags?, isMainline?, createFsrsCard? }` | `RepertoireNode` |
| `DELETE` | `/api/repertoires/nodes/:nodeId` | — | `{ deleted: true }` |
| `GET` | `/api/repertoires/:id/drill` | — | `{ cards: FsrsCardRecord[], nodes: RepertoireNode[] }` |
| `DELETE` | `/api/repertoires/:id` | — | `{ deleted: true }` |

### 6.6 Módulo 5 · Academia de Finales y Syzygy (`endgames`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/endgames` | — | `{ lessons: EndgameLesson[] }` (32 finales con progreso unido) |
| `POST` | `/api/endgames/:id/progress` | `{ completed, movesCount }` | `{ lessonId, completed, attempts, bestMoves }` |
| `GET` | `/api/endgames/syzygy` | `?fen=...` | `{ cached: boolean, data: SyzygyResult | null, offline?: boolean }` |

### 6.7 Módulo 6 · Arena de Sparring, Coach Anti-Blunder y Torneos (`play`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/sparring/move` | `{ fen, opponentKind: "maia3"|"stockfish"|"lc0", elo?, skillLevel?, nodesLimit?, priorMoves?, temperature? }` | `{ moveUci, moveSan, engineUsed, evalCp?, maiaPrediction? }` |
| `POST` | `/api/sparring/coach-check` | `{ fenBefore, candidateMoveUci, notation? }` | `{ isBlunder, cpLoss, evalBeforeCp, evalAfterCp, bestMoveUci, bestMoveSan, coach: BloodCoachResult }` |
| `GET` | `/api/tournaments` | — | `{ tournaments: TournamentRecord[] }` |
| `POST` | `/api/tournaments` | `{ name, format: "round_robin"|"swiss", timeControl, playerElo, opponentCount }` | `TournamentRecord` |
| `POST` | `/api/tournaments/:id/matches/:matchId/result` | `{ result: "1-0"|"0-1"|"1/2-1/2", pgn? }` | `TournamentRecord` (simula resto de la ronda y actualiza tabla) |
| `DELETE` | `/api/tournaments/:id` | — | `{ deleted: true }` |

### 6.8 Módulo 7 · Gimnasio de Visualización y Cálculo (`calculation`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/calculation/hanging-position` | `?minRating=1000&maxRating=1700` | `{ fen, inspection: BloodInspectFenData, undefendedSquares: string[] }` |
| `POST` | `/api/calculation/log` | `{ drillType: "coordinates"|"square_color"|"hanging_scanner"|"candidates", score, total, durationSec }` | `{ recorded: true }` |
| `GET` | `/api/calculation/stats` | — | `{ byDrill: Record<string, { sessions, bestScore, avgAccuracy, recent }> }` |

### 6.9 Módulo 8 · Libros PDF y Visión ONNX ChessTal (`books` + `vision`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/books` | — | `{ books: BookRecord[] }` |
| `POST` | `/api/books/upload` | `multipart/form-data` (`file`, `title?`, `author?`) | `BookRecord` |
| `GET` | `/api/books/:id/file` | Cabecera `Range` opcional | Stream binario `application/pdf` |
| `PATCH` | `/api/books/:id` | `{ title?, author?, currentPage?, totalPages? }` | `BookRecord` |
| `DELETE` | `/api/books/:id` | — | `{ deleted: true }` |
| `GET` | `/api/books/:id/bookmarks` | — | `{ bookmarks: BookBookmark[] }` |
| `POST` | `/api/books/:id/bookmarks` | `{ page, label, fen?, pgn?, note? }` | `BookBookmark` |
| `DELETE` | `/api/books/bookmarks/:bookmarkId` | — | `{ deleted: true }` |
| `GET` | `/api/vision/status` | — | `{ available, modelPath, inputLayout: "NHWC"|"NCHW", classesCount: 13, loaded }` |
| `POST` | `/api/vision/diagram-to-fen` | Ver contrato exacto en §6.9.1 | Ver contrato exacto en §6.9.1 |

#### 6.9.1 Contrato Exacto de `POST /api/vision/diagram-to-fen` (ChessTal CNN ONNX)
- **Preprocesamiento en el cliente (`apps/web/src/lib/pdfCrop.ts`):**
  1. Recorta la región rectangular seleccionada sobre el canvas del PDF (o la imagen pegada con `Ctrl+V`).
  2. Redimensiona suavemente a un canvas auxiliar de **`512×512`** (`8×8` casillas exactas de `64×64` px).
  3. Extrae las **64 casillas en orden fila superior→inferior (`row = 0..7`), columna izquierda→derecha (`col = 0..7`)**. Para cada casilla (`64×64 = 4,096` píxeles en orden row-major), convierte RGBA a luminancia gris `uint8 = Math.round(0.299*R + 0.587*G + 0.114*B)`.
  4. Empaqueta los `64 × 64 × 64 = 262,144` bytes en un `Uint8Array`, lo codifica a Base64 (~349 KB) y lo envía:
```json
{
  "tilesGrayscaleBase64": "<base64 de exactamente 262144 bytes>",
  "perspective": "white",
  "sideToMove": "w",
  "castling": "-",
  "bookId": "optional-book-id"
}
```
- **Inferencia en el servidor (`apps/api/src/engines/vision-service.ts`):**
  1. Decodifica Base64 verificando longitud exacta `262144` bytes (`INVALID_ARGS` si difiere).
  2. Normaliza a `Float32Array` dividiendo cada byte entre `255.0`.
  3. Inspecciona `session.inputMetadata` una sola vez al cargar `engines/vision/modelo_cnn.onnx` para instanciar el tensor con las dimensiones esperadas por el grafo (`[64, 64, 64, 1]` NHWC por defecto o `[64, 1, 64, 64]` NCHW si aplica).
  4. Mapea las 13 clases de `engines/vision/classes_cnn.json` (`bb, bk, bn, bp, bq, br, empty, wb, wk, wn, wp, wq, wr`), rota 180° si `perspective === "black"`, ensambla el FEN y verifica integridad (exactamente 1 rey por bando, sin peones en fila 1 ni 8).
- **Respuesta:**
```json
{
  "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w - - 0 1",
  "piecePlacement": "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R",
  "valid": true,
  "warnings": [],
  "avgConfidence": 0.994,
  "lowConfidenceSquares": [
    { "square": "c6", "predicted": "bn", "confidence": 0.81 }
  ],
  "squares": { "a8": { "piece": "br", "confidence": 0.998 } },
  "inferenceMs": 42
}
```

### 6.10 Módulo 9 · Base de Partidas, Revisión y Preparación de Rivales (`database`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/games` | `?source=&q=&eco=&limit=100` | `{ games: GameRecord[] }` |
| `GET` | `/api/games/report` | `?username=` | `{ totalGames, winRate, byColor, topOpenings, avgAccuracy, blunderTrend }` |
| `GET` | `/api/games/:id` | — | `GameRecord` |
| `POST` | `/api/games` | `{ pgn, source?, tags? }` | `GameRecord` (detecta ECO automáticamente vía DuckDB `eco.parquet`) |
| `DELETE` | `/api/games/:id` | — | `{ deleted: true }` |
| `POST` | `/api/games/:id/review` | `{ depth?: 14 }` | `GameReviewReport` (Stockfish 19 + Blood `metrics` + Blood `coach` en momentos críticos) |
| `POST` | `/api/games/review-pgn` | `{ pgn, depth?: 14 }` | `GameReviewReport` |
| `POST` | `/api/games/sync/lichess` | `{ username, max?: 30 }` | `{ imported, skipped, total }` |
| `POST` | `/api/games/sync/chesscom` | `{ username, max?: 30 }` | `{ imported, skipped, total }` |
| `GET` | `/api/games/opponent-prep` | `?username=...&platform=lichess|chesscom&max=40` | `{ username, platform, gamesAnalyzed, asWhite: OpeningStat[], asBlack: OpeningStat[], recommendations: string[] }` |

### 6.11 Módulo 10 · Estudios y 13 Partidas Clásicas (`studies`)
| Método | Ruta | Entrada / Query | Respuesta clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/studies` | — | `{ studies: StudyRecord[] }` |
| `POST` | `/api/studies` | `{ title, description?, category? }` | `StudyRecord` |
| `GET` | `/api/studies/:id` | — | `{ study, chapters: StudyChapter[] }` |
| `POST` | `/api/studies/:id/chapters` | `{ title, initialFen, pgn?, notes?, guessMode?, playerColor? }` | `StudyChapter` |
| `PATCH` | `/api/studies/chapters/:chapterId` | Campos parciales | `StudyChapter` |
| `DELETE` | `/api/studies/chapters/:chapterId` | — | `{ deleted: true }` |
| `DELETE` | `/api/studies/:id` | — | `{ deleted: true }` |
| `GET` | `/api/classics` | — | `{ classics: ClassicGameSummary[] }` (13 clásicas; #1 Carlos Torre Repetto vs. Lasker, 1925) |
| `GET` | `/api/classics/:id` | — | `ClassicGame` |

---

## 7. Contrato Exacto de WebSocket `/ws/engine` (Streaming Triple Motor Simultáneo)

Cada conexión WebSocket mantiene **tres carriles independientes** (`stockfishSession`, `lc0Session`, `maia3`) con contadores monotónicos de secuencia (`seq`) por carril para cancelar al instante evaluaciones obsoletas al navegar con flechas (`←/→`).

### 7.1 Mensajes Cliente → Servidor
```ts
type EngineWsClientMsg =
  | {
      type: 'analyze';
      requestId: string;
      fen: string;
      engines: {
        stockfish?: { enabled: boolean; engineId?: string; depth?: number; multiPv?: number };
        lc0?: { enabled: boolean; engineId?: string; nodes?: number; multiPv?: number };
        maia?: { enabled: boolean; elo: number; variant?: '5m' | '23m' | '79m'; priorMoves?: string[]; topK?: number };
      };
    }
  | { type: 'stop'; engine?: 'stockfish' | 'lc0' | 'all' }
  | { type: 'ping' };
```

### 7.2 Mensajes Servidor → Cliente
```ts
type EngineWsServerMsg =
  | { type: 'eval'; engine: 'stockfish' | 'lc0'; requestId: string; done: boolean; data: EngineEvaluation }
  | { type: 'maia'; requestId: string; data: MaiaPrediction }
  | { type: 'status'; engine: 'stockfish' | 'lc0' | 'maia3'; state: 'starting' | 'running' | 'idle' | 'unavailable'; detail?: string }
  | { type: 'error'; source: 'stockfish' | 'lc0' | 'maia3' | 'protocol'; requestId?: string; message: string }
  | { type: 'pong'; ts: number };
```

### 7.3 Reglas Críticas del Gestor UCI (`apps/api/src/engines/uci-session.ts`)
1. **Perfiles por tipo de motor:**
   - `kind === 'stockfish'`: envía `Threads`, `Hash`, `UCI_ShowWDL true`, `MultiPV`, `UCI_LimitStrength` (solo en sparring), búsqueda con `go depth <N>` o `go movetime <ms>`.
   - `kind === 'lc0'`: pasa `--weights=<weightsPath>` (o `setoption name WeightsFile value <weightsPath>`), `MultiPV`, `Threads` (1–2 para DirectML), **NUNCA** envía `Hash`, `UCI_LimitStrength` ni `Skill Level`; búsqueda SIEMPRE acotada por `go nodes <nodesLimit>` (`800` por defecto).
2. **Throttling del stream:** emite máximo cada `75 ms` para Stockfish y `120 ms` para Lc0, garantizando siempre el envío del frame final (`done: true` al recibir `bestmove`).
3. **Normalización universal:** todas las evaluaciones `scoreCp`, `scoreMate` y `wdl` se normalizan en el servidor a **perspectiva de Blancas** (`+` Blancas mejor, `-` Negras mejor).
4. **Limpieza obligatoria:** al cerrarse el socket (`close`), se ejecuta `quit()` sobre las sesiones activas de Stockfish y Lc0 para evitar procesos huérfanos en Windows.

---

## 8. Arquitectura Frontend SolidJS y Sistema de Diseño **"Escaque · Piedra y Cobre"**

### 8.1 Stack Frontend Exacto
- **Framework:** `solid-js@^1.9.21` + `vite-plugin-solid` (cero React, cero Virtual DOM).
- **Estilos:** Tailwind CSS v4 (`tailwindcss@^4` + `@tailwindcss/vite`), con `@theme` en `apps/web/src/styles/index.css`.
- **Tablero y PDF:** `chessground`, `chess.js`, `pdfjs-dist`, `lucide-solid`.
- **Calidad de código:** Biome `2.6` (`biome.json` en raíz) + `tsc --noEmit`.

### 8.2 Tokens de Diseño Exactos ("Escaque · Piedra y Cobre")

| Token CSS | Modo Oscuro **"Piedra"** (`[data-theme="dark"]`) | Modo Claro **"Papel Técnico"** (`[data-theme="light"]`) | Uso |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#101215` (Basalto carbón) | `#F6F4EF` (Papel marfil cálido) | Fondo principal de la app |
| `--bg-surface` | `#171A1F` (Grafito elevado) | `#FFFFFF` (Hoja pura) | Paneles, tarjetas, sidebar |
| `--bg-subtle` | `#1E2229` (Pizarra suave) | `#EDEAE2` (Tinta seca 4%) | Inputs, filas activas, chips |
| `--border-hairline` | `#262B34` (`1px solid`) | `#DDD8CE` (`1px solid`) | Divisores estructurales limpios |
| `--text-primary` | `#F4F1EA` (Marfil — contraste 15.8:1) | `#181A1E` (Grafito — contraste 16.2:1) | Títulos, jugadas, texto principal |
| `--text-secondary` | `#A7ADB8` (Ceniza — contraste 7.9:1) | `#545B66` (Plomo — contraste 6.4:1) | Metadatos, etiquetas, ayudas |
| `--text-muted` | `#747B87` (Contraste ≥ 4.6:1) | `#6F7680` (Contraste ≥ 4.5:1) | Pie de página, marcas secundarias |
| `--accent-copper` | `#C97A42` (Cobre quemado) | `#B5652E` (Cobre impreso, AA sobre blanco) | Único color de acento / CTA primario |
| `--accent-copper-hover` | `#D98C55` | `#9D5422` | Estado hover del CTA primario |
| `--accent-copper-soft` | `rgba(201, 122, 66, 0.14)` | `rgba(181, 101, 46, 0.11)` | Fondo activo de navegación / selección |
| `--engine-sf` | `#3B9A6E` (Salvia esmeralda) | `#287A54` | Stockfish 19 (línea y flecha tablero) |
| `--engine-maia` | `#4A8DB7` (Azul pizarra) | `#2E6E96` | Radar Humano Maia-3 (barras y flecha) |
| `--engine-lc0` | `#9A6BBE` (Amatista sobria) | `#7A4D9E` | Leela Chess Zero GPU (línea y flecha) |
| `--state-good` | `#3B9A6E` | `#287A54` | Jugada mejor/excelente, acierto |
| `--state-warn` | `#C9953B` | `#A67621` | Imprecisión, precaución |
| `--state-danger` | `#C9524C` | `#B33A34` | Blunder, rey en jaque, error |

#### Paletas de los 4 Temas de Tablero (`boardTheme`)
| Tema | Casilla Clara | Casilla Oscura | Última jugada |
| :--- | :--- | :--- | :--- |
| **`piedra`** (default) | `#D8D3C8` | `#6E747D` | `rgba(201, 122, 66, 0.36)` |
| **`nogal`** | `#E6D5B8` | `#8C6239` | `rgba(201, 122, 66, 0.36)` |
| **`olivo`** | `#E5E7D7` | `#6E7F63` | `rgba(201, 122, 66, 0.34)` |
| **`pizarra`** | `#CFD7DE` | `#536577` | `rgba(201, 122, 66, 0.36)` |

#### Tipografía
- **Interfaz:** `'Plus Jakarta Sans', system-ui, sans-serif` (legibilidad técnica limpia).
- **Editorial / Cabeceras de módulo y Clásicas:** `'Fraunces', Georgia, serif` (carácter de libro de ajedrez clásico, sin excesos).
- **Datos numéricos / FEN / Relojes / kN/s:** `'JetBrains Mono', ui-monospace, monospace` + **`font-variant-numeric: tabular-nums`** obligatorio en toda cifra dinámica para evitar saltos de ancho (cero CLS).

### 8.3 Reglas Estrictas Anti-Saturación ("Anti-Clutter")
1. **Cero "AI slop":** prohibidos gradientes neón morado/cian, sombras con resplandor (`glow`), badges parpadeantes (`animate-pulse` decorativo), tarjetas flotantes innecesarias y encabezados decorados con emojis.
2. **Protagonismo del tablero:** en toda vista con tablero (`analysis`, `tactics`, `openings`, `endgames`, `play`, `books`, `studies`), el tablero ocupa **≥ 55% de la altura útil del viewport** sin scroll vertical para verlo completo en `1440×900`.
3. **Jerarquía de 1 CTA:** máximo **un botón primario cobre** (`--accent-copper`) por panel; toda acción secundaria usa contorno fino `1px` (`--border-hairline`) o estilo fantasma.
4. **Divulgación progresiva:** en el Laboratorio, Stockfish 19 y Maia-3 se muestran de forma compacta; **Lc0 DirectML GPU** aparece como interruptor opt-in en la cabecera de motores y **Coach Explicativo** se muestra en su propia pestaña/sección limpia sin apilar 6 tarjetas simultáneas.
5. **Disciplina SolidJS:**
   - **Nunca desestructurar `props`** en componentes Solid (`function Card(props: Props)` y usar siempre `props.title` o `splitProps`).
   - Usar `<For>`, `<Show>`, `<Switch>/<Match>` en lugar de `.map()` sobre arrays reactivos.
   - El componente `ChessboardSolid.tsx` monta `Chessground(el, config)` una única vez en `onMount`, actualiza estado vía `cg.set(...)` dentro de `createEffect` (evitando recrear nodos DOM en cada tick de evaluación), y limpia en `onCleanup`.
   - Atajos globales de teclado deshabilitados automáticamente cuando el foco está en `<input>`, `<textarea>` o `<select>`.

---

## 9. Shell de Escritorio (`apps/desktop` · Electrobun `2.0.8`) y Política de Runtime

- **Shell nativo:** `apps/desktop/src/bun/index.ts` corre sobre **Bun + Electrobun `2.0.8`** (Edge WebView2 nativo de Windows, ~50 MB de RAM). Al arrancar:
  1. Comprueba si `http://127.0.0.1:3141/api/health` ya responde; si no, lanza el servidor `apps/api` como proceso hijo gestionado y espera hasta recibir `200 OK` (timeout 10 s).
  2. Abre `BrowserWindow` de `1440×900` (mínimo `1024×700`, título `Escaque — Entorno de Maestría en Ajedrez`) apuntando a `http://127.0.0.1:3141`.
  3. Al cerrar la ventana principal, detiene limpiamente el proceso hijo de `apps/api` (el cual a su vez cierra Stockfish, Lc0 y `escaque-blood.exe`).
- **Desacoplamiento N-API (Mitigación de riesgo Windows):** si `@duckdb/node-api` u `onnxruntime-node` corren nativamente bajo Bun, `apps/api` se ejecuta directamente en Bun; si alguno de esos dos addons N-API presenta incompatibilidad ABI bajo Bun en Windows, `apps/api` corre transparentemente sobre **Node.js v26 ESM** (con `node:sqlite` nativo), mientras Electrobun (`apps/desktop`), `apps/web` y las herramientas de workspace siguen operando en Bun. La frontera HTTP/WS (`127.0.0.1:3141`) hace esta elección 100% invisible para la UI y el usuario.
