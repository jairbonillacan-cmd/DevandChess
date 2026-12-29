<p align="center">
  <img src="apps/web/public/brand/devandchess-logo.png" alt="DevandChess Logo" width="132" />
</p>

<h1 align="center">DevandChess</h1>

<p align="center">
  <strong>Entorno local-first de maestría en ajedrez para PC Windows · Núcleo nativo Blood · Triple Motor IA · <code>devand-ui</code> 1:1</strong>
</p>

<p align="center">
  <a href="https://chess.devand.net"><strong>Sitio Oficial (chess.devand.net)</strong></a> ·
  <a href="CHANGELOG.md"><strong>Changelog</strong></a> ·
  <a href="AGENTS.md"><strong>AGENTS.md (Harness)</strong></a> ·
  <a href="docs/ARCHITECTURE.md"><strong>Arquitectura</strong></a> ·
  <a href="docs/PRD.md"><strong>PRD</strong></a>
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/Windows-Local--First-0f172a?style=flat-square" />
  <img alt="Core" src="https://img.shields.io/badge/Blood-v0.0.26%20Native-b45309?style=flat-square" />
  <img alt="UI" src="https://img.shields.io/badge/SolidJS-1.9%20%2B%20devand--ui%201%3A1-2563eb?style=flat-square" />
  <img alt="Desktop" src="https://img.shields.io/badge/Electrobun-2.0.8%20WebView2-059669?style=flat-square" />
  <img alt="Engines" src="https://img.shields.io/badge/Triple%20Motor-SF19%20%2B%20Lc0%20%2B%20Maia--3-7c3aed?style=flat-square" />
</p>

---

**DevandChess** es un entorno **100% local-first** diseñado en **español (México)** —con conmutación instantánea de notación **`R, D, T, A, C` ↔ `K, Q, R, B, N`**— para el entrenamiento serio y estructurado del jugador adulto (`0 → 2100+ ELO`) sin suscripciones, sin telemetría ni dependencia de la nube.

> **Diagnosticar → Entrenar patrones (Woodpecker + FSRS v6 sobre 50,000 puzzles) → Practicar sparring humano realista (Maia-3 + Coach anti-blunder) → Analizar con Triple Motor en múltiples pestañas (Stockfish 19 + Lc0 DirectML + Maia-3 + Explorador + NAGs) → Seguir torneos GM en vivo → Convertir diagramas de libros PDF a FEN con CNN ONNX.**

---

## Capturas Reales de DevandChess

| Laboratorio Multi-Pestaña + Triple Motor | Explorador Maestros (W/D/L) + NAGs |
| :---: | :---: |
| ![Laboratorio Multi-Pestaña y Triple Motor](apps/landing/public/media/captures/analysis-triple-engine.png) | ![Explorador de Aperturas y Anotaciones NAG](apps/landing/public/media/captures/analysis-explorer-nag.png) |
| **Estudio de Tablero (10) y Piezas SVG (7)** | **Torneos GM y FIDE en Vivo** |
| ![Estudio de Tablero y Piezas SVG](apps/landing/public/media/captures/board-studio.png) | ![Torneos GM en Vivo](apps/landing/public/media/captures/live-broadcasts.png) |

---

## Características Destacadas

### Laboratorio de Análisis Pro (Multi-Pestaña)
- **Múltiples pestañas simultáneas**: abre, duplica, renombra o cierra partidas y posiciones en paralelo con menú contextual (`du-context-menu`) y persistencia automática.
- **Barra de herramientas de precisión (`devand-ui` 1:1)**: `Importar PGN ▾` con `.btn-split`, copiado instantáneo de **FEN / PGN** con `.btn-icon-swap`, descarga `.pgn` con ECO/NAGs/comentarios y **Editor de Posición (`Board Setup`)** interactivo dentro de un modal líquido (`radial-origin`).
- **Triple Motor IA simultáneo (`/ws/engine`)**: ejecuta en paralelo **Stockfish 19 NNUE** (CPU AVX2), **Leela Chess Zero `v0.32.1` DirectML** (GPU) y **Radar Humano Maia-3 ONNX** (`600–2600 ELO`), con interruptores instantáneos de **Líneas**, **Flechas** y **Barra de Evaluación**.
- **Explorador de Aperturas embebido**: consulta `Maestros` y `Lichess` (con respaldo local de teoría magistral) mostrando barras horizontales **Blancas / Tablas / Negras**, ELO promedio y **Partidas notables** con apertura en 1 clic a nueva pestaña.
- **Anotaciones NAG y comentarios**: botones rápidos **`! ? !! ?? !? ?!`** y comentario por jugada exportables directamente al PGN.

### Estudio de Tablero, Piezas y `devand-ui` 1:1
- **7 sets de piezas SVG 100% offline** (`84` archivos verificados en `apps/web/public/pieces/`): `cburnett`, `merida`, `alpha`, `staunty`, `california`, `maestro` y `neo`.
- **10 temas de tablero curados**: `Hielo Azul` (predeterminado), `Piedra`, `Nogal`, `Esmeralda`, `Pizarra`, `Obsidiana`, `Mármol`, `Cobre`, `Bosque` y `Arena`.
- **Ajustes granulares del tablero**: coordenadas (`esquinas` / `exteriores` / `ocultas`), velocidad de animación (`0 / 100 / 180 / 280 ms`), radio del marco, destinos legales, última jugada y sonidos sintetizados por WebAudio.
- **Sistema de diseño `devand-ui` 1:1**: **19 paletas de color × Claro/Oscuro**, **7 estilos de navegación**, filtros SVG `#liquidModalGoo`, tarjetas `du-tilt-card`, contadores `du-rolling-number`, pestañas con CSS Anchor Positioning (`pretty-tabs`) y soporte nativo de `--motion-scale`.

### Los 10 Módulos de Entrenamiento + Torneos en Vivo + Ajustes
1. **Panel Diario y Diagnóstico**: evaluación adaptativa de 12 posiciones, rutina diaria guiada (`30 / 45 / 60 min`), racha, radar SVG de 6 habilidades y equivalencias **Chess.com / Lichess / FIDE / FENAMAC**.
2. **Laboratorio Triple Motor**: análisis multi-pestaña, precisión %, gráfica de evaluación, Explorador embebido, NAGs, **Coach Híbrido** y conversión de errores propios a tarjetas **FSRS v6**.
3. **Centro de Táctica y Woodpecker**: **50,000 puzzles reales de Lichess** en **DuckDB Parquet** (`500–2700 ELO`), 50+ motivos tácticos en español, **Método Woodpecker** por ciclos, **Storm 3 min**, **A Ciegas** y mazo **FSRS v6**.
4. **Repertorios y Explorador ECO**: árbol Blancas/Negras con 4 repertorios comentados pre-cargados (Italiana, Londres, Caro-Kann, Gambito de Dama Declinado), práctica FSRS y **3,865 aperturas ECO** en Parquet.
5. **Academia de Finales**: 32 finales esenciales practicables contra Stockfish + consulta cacheada a **Syzygy Tablebase (≤ 7 piezas)**.
6. **Arena de Sparring y Torneos Locales**: partidas con reloj contra **Maia-3**, **Stockfish 19** o **Lc0**, **Modo Coach anti-blunder** en vivo y torneos Round-Robin / Suizo.
7. **Gimnasio de Visualización y Cálculo**: velocidad de coordenadas, color mental de casillas, **Escáner de Piezas Indefensas** (núcleo Blood `inspect-fen`) y protocolo Kotov.
8. **Lector PDF y Escáner ONNX**: visor `pdfjs-dist` lado a lado con tablero sincronizado, recorte interactivo 8×8 y pegado directo (`Ctrl+V`) convertido a FEN vía **ChessTal CNN ONNX** (99.66% de precisión).
9. **Base de Partidas y Preparación de Rivales**: sincronización pública con **Lichess** y **Chess.com**, importación PGN y scouting de rivales con árbol de aperturas y barras W/D/L.
10. **Cuadernos de Estudios, Clásicas y Torneos en Vivo**: estudios por capítulos, **13 partidas clásicas** en modo *Adivina la Jugada* (iniciando con **Carlos Torre Repetto vs. Emanuel Lasker, Moscú 1925**) y **Torneos en Vivo (`Live Broadcasts`)** para seguir rondas FIDE/GM y abrir cualquier partida directo en Análisis.
11. **Ajustes, Motores y Estudio Visual**: telemetría en vivo del núcleo **Blood**, benchmarks de Stockfish/Lc0, motor UCI personalizado, configuración de LLM local (**Ollama** / **`llama.cpp`**) y selector visual de piezas, tableros y temas.

---

## Arquitectura del Sistema

```mermaid
flowchart LR
    subgraph Desktop["Escritorio Nativo · apps/desktop (Electrobun 2.0.8 + WebView2)"]
        UI["apps/web · SolidJS 1.9 + Tailwind v4 + devand-ui 1:1\nSignals (0 VDOM) · chessground · 7 Piece Sets · pdfjs-dist"]
    end

    subgraph API["Servidor Local · apps/api (Fastify 5 · 127.0.0.1:3141)"]
        REST["REST API (/api/* · /api/broadcasts · /api/explorer)"]
        WS["WebSocket (/ws/engine)\nTriple Motor en paralelo"]
        Bridge["Blood Bridge\nNDJSON stdio persistente"]
        Coach["Coach Híbrido ES-MX\nNivel 1 Blood + Nivel 2 LLM"]
        Vision["Visión PDF → FEN\nChessTal CNN ONNX"]
    end

    subgraph Engines["Núcleo Nativo y Motores Locales (engines/ · tools/)"]
        Blood["core/escaque-blood\nescaque-blood.exe (Blood v0.0.26)"]
        SF["Stockfish 19 NNUE\nCPU AVX2"]
        LC0["Lc0 v0.32.1 DirectML\nGPU (791556.pb.gz)"]
        Maia["Maia-3 Chessformer ONNX\n600–2600 ELO"]
        CNN["ChessTal CNN ONNX\nmodelo_cnn.onnx"]
        LLM["Ollama / llama.cpp (Opcional)\n127.0.0.1:11434 o :8080"]
    end

    subgraph Data["Almacenamiento Dual Local (data/)"]
        SQLite["escaque.db (SQLite WAL)\nOLTP: perfil, preferencias, FSRS, partidas"]
        DuckDB["DuckDB + Apache Parquet\npuzzles.parquet (50k) · eco.parquet (3,865)"]
        Books["data/books/*.pdf"]
    end

    UI <--> REST
    UI <--> WS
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

| Capa | Tecnología | Rol en DevandChess |
| :--- | :--- | :--- |
| **Núcleo de sistemas** | **Blood `v0.0.26`** (`core/escaque-blood`) | Binario nativo Windows x86-64 con protocolo NDJSON persistente `serve` (`~0.055 ms/req`) y CLI (`health`, `notation`, `inspect-fen`, `metrics`, `zobrist`, `coach`). |
| **Triple Motor IA** | **Stockfish 19** + **Lc0 `v0.32.1` DirectML** + **Maia-3 ONNX** | Análisis táctico NNUE (CPU AVX2), evaluación posicional neuronal (GPU DirectML) y predicción humana por nivel ELO en paralelo sobre `/ws/engine`. |
| **Interfaz gráfica** | **SolidJS `1.9`** + **Tailwind CSS v4** + **`chessground`** + **`devand-ui` 1:1** | Reactividad por *Signals* sin Virtual DOM (60 fps), 19 temas Claro/Oscuro, 7 estilos de navegación, 7 sets de piezas SVG y 10 tableros. |
| **Escritorio nativo** | **Bun `1.5`** + **Electrobun `2.0.8`** (`apps/desktop`) | Envoltorio nativo Windows **Edge WebView2** (`bundleCEF: false`, icono multi-resolución `icon.ico`, arranque silencioso sin consola negra). |
| **OLAP + OLTP Local** | **DuckDB Parquet** + **SQLite WAL** | Consultas sub-20 ms sobre `data/puzzles.parquet` (50,000 puzzles) y `data/eco.parquet` (3,865 aperturas) + estado transaccional FSRS/partidas en `data/escaque.db`. |
| **Visión y Coach** | **ChessTal CNN ONNX** + **Coach Híbrido** | Reconocimiento local de diagramas PDF/capturas a FEN + explicaciones pedagógicas en español (Nivel 1 Blood determinista + Nivel 2 Ollama/`llama.cpp` opcional). |
| **Sitio & Changelog** | **Vite** + **`devand-ui` 1:1** + **Cloudflare `cf` CLI** (`apps/landing`) | Portal público y registro de versiones en vivo en **[https://chess.devand.net](https://chess.devand.net)**. |

---

## Inicio Rápido

### Requisitos Previos (Windows 10/11 x64)
- **[Bun](https://bun.sh/)** `>= 1.2` (recomendado `1.5+`)
- **Microsoft Edge WebView2 Runtime** (incluido por defecto en Windows 11)
- **Git**

### 1. Clonar e instalar dependencias

Tanto `vendor/devand-ui` como los datasets compactos **`data/puzzles.parquet`** (`2.5 MB`, 50,000 puzzles) y **`data/eco.parquet`** (`177 KB`, 3,865 aperturas) se incluyen listos en el repositorio:

```powershell
git clone https://github.com/jairbonillacan-cmd/DevandChess.git
cd DevandChess
$env:PATH = "$env:USERPROFILE\.bun\bin;$env:PATH"
bun install
```

### 2. Descargar motores IA locales (Stockfish 19, Lc0 DirectML, Maia-3, ChessTal ONNX)

Para mantener el repositorio Git liviano y libre de binarios pesados (>20 MB), los motores locales viven fuera de Git (`engines/` y `tools/blood/`) y se instalan de forma idempotente con el script de bootstrap:

```powershell
.\scripts\setup-engines.ps1                  # Descarga Stockfish 19, Lc0 DirectML, Maia-3 y Vision
.\scripts\setup-engines.ps1 -CheckOnly       # Verifica el estado de motores UCI y datasets Parquet
.\scripts\setup-engines.ps1 -MaiaVariant 23m # Opcional: descargar variante Maia-3 23m o 79m
```

### 3. Compilar y ejecutar DevandChess

```powershell
# Compilar shared, API y frontend SolidJS
bun run build

# Opción A: Iniciar servidor local (http://127.0.0.1:3141)
bun run start

# Opción B: Compilar y abrir la aplicación nativa de escritorio Windows (Electrobun)
bun --filter @escaque/desktop build
bun --cwd apps/desktop run run:desktop
```

### Lanzamiento en 1 clic en Windows (sin ventana negra de consola)

Después de compilar la app de escritorio, genera tu acceso directo local y lanza DevandChess sin consola negra:

```powershell
.\DevandChess.ps1 -CreateShortcut            # Crea DevandChess.lnk con el icono oficial icon.ico
```

- **`DevandChess.lnk`** — Acceso directo nativo generado localmente con icono multi-resolución `apps/desktop/assets/icon.ico`.
- **`DevandChess.vbs`** — Lanzador silencioso WScript sin ventana CMD.
- **`.\DevandChess.ps1`** — Lanzador PowerShell (`-NativeOnly`, `-WebOnly`, `-Silent`, `-CreateShortcut`) con respaldo automático a Edge App Mode (`127.0.0.1:3141`).

### Compilar y probar el núcleo nativo en Blood (`core/escaque-blood`)

Si instalaste el toolchain **Blood `v0.0.26`** en `tools\blood\`:

```powershell
Push-Location core\escaque-blood
..\..\tools\blood\blood.cmd check
..\..\tools\blood\blood.cmd test
..\..\tools\blood\blood.cmd build escaque_blood.main --opt 1 -o bin\escaque-blood.exe
.\bin\escaque-blood.exe health
Pop-Location
```

*(Si el binario nativo Blood no está compilado todavía, `apps/api` usa automáticamente el motor de respaldo determinista en TypeScript sin interrumpir el arranque).*

---

## Comandos de Desarrollo y Verificación

```powershell
bun run dev:api                         # Servidor Fastify + WebSocket en :3141
bun run dev:web                         # Frontend SolidJS + Vite con HMR
bun run dev:desktop                     # Ventana nativa Electrobun en modo dev
bun run build                           # Compila shared, api y web
bun --cwd apps/landing run build        # Compila la landing chess.devand.net
bun --filter @escaque/desktop build     # Compila ejecutable nativo Windows WebView2
bun run typecheck                       # Typecheck de shared, api y web
bun --filter @escaque/desktop typecheck # Typecheck de apps/desktop
bun --cwd apps/landing run typecheck    # Typecheck de apps/landing
bun run test                            # Suite Vitest (@escaque/shared + @escaque/api)
bun run lint                            # Biome 2.6 check (0 errores, 0 advertencias)
bun run format                          # Formateo automático con Biome 2.6
```

---

## Atajos de Teclado

*(Se desactivan automáticamente al escribir en campos de texto o comentarios).*

| Atajo | Acción |
| :--- | :--- |
| `Ctrl + K` | Abrir paleta de comandos y salto rápido entre módulos |
| `←` / `→` | Retroceder / avanzar una media jugada en el tablero |
| `Home` / `End` | Ir a la posición inicial / última jugada |
| `F` | Voltear el tablero (Blancas ↔ Negras) |
| `Espacio` | Iniciar o pausar el análisis del motor activo |
| `Ctrl + V` | *(En Lector PDF)* Pegar captura de un diagrama y convertirlo a FEN con ChessTal ONNX |
| `Esc` | Cerrar modales, menús contextuales o cancelar recorte |

---

## Filosofía de Ingeniería (Lauren Tan / `@poteto`)

DevandChess se construye bajo dos principios estrictos documentados en **[`AGENTS.md`](AGENTS.md)**:

- **Cero Slop (*Anti-Slop Craft*)**: interfaces limpias en **español (México)** construidas 1:1 con **`devand-ui`**, capas CSS deterministas (`@layer`), reactividad fina en SolidJS sin fugas de memoria y cero dependencias innecesarias.
- **Contrapresión Mecánica (*Mechanical Backpressure*)**: cada bug descubierto se convierte en una compuerta permanente — Biome (`0` errores/advertencias), `tsc --noEmit` en todos los workspaces, pruebas automatizadas Vitest + **19/19 pruebas nativas en Blood**, auditoría de higiene de repositorio y QA visual real en escritorio (`1440×900`) y móvil (`390×844`).

### Documentación y Registros
- **[`CHANGELOG.md`](CHANGELOG.md)** — Historial completo de versiones (`v0.1.0` → `v1.0.0`).
- **[`AGENTS.md`](AGENTS.md)** — Harness de ingeniería, invariantes críticas y lista de verificación.
- **[`docs/PRD.md`](docs/PRD.md)** — Especificación de producto y pedagogía para jugador adulto.
- **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** — Contratos técnicos de Blood, API, WebSocket, Parquet y ONNX.
- **[`docs/adr/`](docs/adr/)** — 8 *Architecture Decision Records* (`ADR-001` a `ADR-008`).
