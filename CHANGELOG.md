# Changelog

Todos los cambios notables de **DevandChess** se documentan en este archivo.

El formato está basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/), y el proyecto sigue [Versionado Semántico](https://semver.org/lang/es/).

---

## [1.0.0] - 2026-12-29 — DevandChess Flagship

Lanzamiento insignia de **DevandChess**: identidad visual propia, estudio de análisis multi-pestaña, personalización profunda de tableros y piezas offline, torneos en vivo, aplicación nativa de Windows y sitio oficial en [chess.devand.net](https://chess.devand.net).

### Agregado
- **Identidad visual DevandChess (Nano Banana)**: nuevo logotipo cristal-obsidiana en squircle transparente, arte editorial 16:9 del tablero y arte de triple motor, icono nativo multi-resolución (`16/32/48/64/128/256 px` en `apps/desktop/assets/icon.ico`) y favicon unificado.
- **Aplicación nativa de Windows (`.exe`)**: empaquetado de escritorio con Electrobun (`DevandChess-Setup.exe` y `launcher.exe`), icono multi-tamaño incrustado, lanzadores sin consola (`DevandChess.vbs`, `DevandChess.ps1`, `DevandChess.lnk`) y script idempotente `scripts/setup-engines.ps1` para Stockfish 19, Lc0 DirectML, Maia-3 y ChessTal ONNX.
- **Estudio de Análisis Multi-Pestaña (`AnalysisModule`)**:
  - Barra multi-pestaña para abrir y comparar varias partidas o posiciones simultáneamente (`+`, cierre rápido y menú contextual `du-context-menu` para duplicar, renombrar o copiar PGN, persistido en `localStorage`).
  - Botón dividido `Importar PGN` (`.btn-split` de `devand-ui`) para pegar PGN/FEN, cargar archivos `.pgn`, reiniciar a posición inicial o limpiar tablero.
  - Botones de copia rápida de FEN y PGN con microinteracción `.btn-icon-swap` (transición animada a paloma de confirmación) y descarga directa a archivo `.pgn` con ECO, símbolos NAG y comentarios.
  - **Editor de Posición (`Board Setup`)** en modal `radial-origin` con paleta de las 12 piezas, borrador, turno, derechos de enroque (`K Q k q`) y FEN sincronizado en vivo.
  - Controles rápidos de motor: selector de `Stockfish 19` / `Lc0` / `Maia-3` / `Triple`, control de MultiPV (`1–4`) y píldoras `Mostrar: Líneas / Flechas / Barra Eval`.
  - **Explorador de Aperturas embebido** (`Maestros` y `Lichess`) directamente en Análisis, con conteo de partidas, barras horizontales proporcionales Blancas/Tablas/Negras, Elo medio, reproducción al clic y acordeón `pretty-details` de partidas notables con apertura en nueva pestaña.
  - **Anotaciones NAG y comentarios por jugada**: píldoras interactivas (`!`, `?`, `!!`, `??`, `!?`, `?!`) más campo de comentario por jugada exportado al PGN.
- **Personalización profunda de tablero y piezas (100% offline)**:
  - **7 sets de piezas SVG offline** (`84` archivos en `apps/web/public/pieces/`): `cburnett`, `merida`, `alpha`, `staunty`, `california`, `maestro` y `neo`.
  - **10 temas de tablero** con patrón 8×8 de alto contraste: `Hielo Azul` (predeterminado), `Piedra`, `Nogal`, `Esmeralda`, `Pizarra`, `Obsidiana`, `Mármol`, `Cobre`, `Bosque` y `Arena`.
  - Ajustes granulares persistidos en SQLite: coordenadas (`esquinas`, `exterior`, `ocultas`), duración de animación (`0 / 100 / 180 / 280 ms`), radio del marco (`recto`, `suave`, `redondeado`), indicadores de casillas legales, último movimiento y sonido sintetizado.
- **Torneos en Vivo (`GET /api/broadcasts` y `/api/broadcasts/:roundId`)**: consumo de retransmisiones oficiales de Lichess (NDJSON con caché de 60 s y respaldo offline curado), vista previa de partidas en vivo y botón de un clic para abrir cualquier partida en una nueva pestaña de análisis.
- **Preparación de Rivales enriquecida**: desglose de árbol de aperturas por color (Blancas/Negras) con conteos de victorias, tablas y derrotas, porcentajes y Elo medio.
- **Sitio oficial y Changelog interactivo en `https://chess.devand.net`**: aplicación estática en `apps/landing` construida 1:1 con `devand-ui`, selector en vivo de los 19 temas Claro/Oscuro, banco interactivo de los 10 tableros × 7 sets de piezas, modal de inicio rápido con `#liquidModalGoo` y despliegue automatizado en Cloudflare Workers Static Assets vía `cf` CLI.
- **Disciplina de ingeniería y verificación mecánica (`AGENTS.md`)**: codificación de la filosofía de contrapresión mecánica (Biome, TypeScript estricto, Vitest, `blood test` y auditoría visual en escritorio y móvil).

### Cambiado
- Migración de marca de **Escaque** a **DevandChess** en cabecera, metadatos de API, shell de escritorio y documentación, preservando la base de datos `data/escaque.db` con migración segura sin pérdida de datos.
- Compatibilidad retroactiva de temas de tablero legados (`slate` → `pizarra`, `walnut` → `nogal`, `emerald` → `esmeralda`, `olivo` → `esmeralda`).

---

## [0.2.0] - 2026-12-29 — Sistema de Diseño `devand-ui` 1:1

Integración fiel de la librería personal **`devand-ui`** sobre la interfaz SolidJS sin romper el cascado de Tailwind v4 ni los tableros de Chessground.

### Agregado
- **Orden determinista de capas CSS `@layer`**: `@layer theme, base, reset, tokens, themes, atomic, presets, motion, nav, components, showcase, utilities;` con estilos base de Chessground y piezas encapsulados en `@layer base`.
- **19 temas curados × 2 esquemas (Claro y Oscuro)** basados en CSS `light-dark()` con `View Transitions` suaves y estudio interactivo `DuThemeStudio` con swatches `.color-ball`.
- **7 estilos de navegación adaptativos** (`style-1` a `style-7`) con selectores CSS `:has()` y barra inferior nativa para vista móvil (`390×844`).
- **Primitivas y motor de movimiento 1:1**: `DuPrettyTabs` (CSS Anchor Positioning), `DuPrettyChoice`, `DuPrettyDetails`, `DuTiltCard` con reflejo especular, `DuRollingNumber`, `DuSlotText`, `DuSwitch`, `ToastHost` en top-layer, filtro SVG `#liquidModalGoo` y control de velocidad `--motion-scale` respetando `prefers-reduced-motion`.

### Corregido
- Eliminación de importaciones conflictivas de `devand-ui/reset.css` junto a Tailwind Preflight y corrección de coordenadas de esquina en tableros Chessground (`z-index: 3`).

---

## [0.1.0] - 2026-12-29 — Núcleo Blood + Triple Motor + Electrobun MVP

Primera versión funcional de arquitectura local-first diseñada para hardware PC Windows (CPU AVX2 + GPU DirectML).

### Agregado
- **Núcleo de sistemas en Blood (`core/escaque-blood`, `v0.0.26`)**: binario nativo Windows x86-64 (`escaque-blood.exe`) con protocolo NDJSON persistente (`serve`, latencia `< 1 ms`) y 6 comandos (`health`, `notation`, `inspect-fen`, `metrics`, `zobrist`, `coach`), cubierto por 19/19 pruebas nativas (`blood test`).
- **Triple Motor IA simultáneo sobre WebSocket (`/ws/engine`)**:
  - **Stockfish 19 NNUE** en CPU multihilo con MultiPV, WDL y revisión completa de partidas.
  - **Leela Chess Zero (`Lc0 v0.32.1`)** con aceleración GPU DirectML (fallback automático CPU-DNNL) acotado por presupuesto de nodos.
  - **Maia-3 Chessformer ONNX** (`5m`, `23m`, `79m`) para predicción de jugadas humanas por banda de Elo (`600–2600`) y sparring realista con Coach anti-blunder.
- **Almacenamiento dual local**: **DuckDB** sobre Apache Parquet (`50,000` problemas de Lichess en `data/puzzles.parquet` + `3,865` aperturas ECO en `data/eco.parquet` con consultas `< 20 ms`) junto a **SQLite WAL** para historial, progresión y mazo FSRS v6.
- **Lector PDF con escáner de diagramas a FEN (ChessTal CNN ONNX)**: visor integrado `pdfjs-dist` con rejilla interactiva 8×8, pegado desde portapapeles (`Ctrl+V`) e inferencia local `modelo_cnn.onnx` (`4.6 MB`, `99.66%` de precisión).
- **10 módulos pedagógicos completos en SolidJS 1.9 (0 VDOM)**: Panel diario + Diagnóstico adaptativo, Laboratorio de análisis, Centro de táctica (Woodpecker, Storm 3 min, A ciegas, FSRS v6), Repertorios de aperturas, Academia de 32 finales + Syzygy, Arena de sparring y torneos locales, Gimnasio de cálculo (coordenadas, color, piezas indefensas, Kotov), Lector PDF, Base de partidas (Lichess/Chess.com) y Cuadernos con 13 partidas clásicas encabezadas por Carlos Torre Repetto.
- **Shell de escritorio nativo**: integración inicial con Electrobun 2.0.8 y lanzadores `iniciar-escaque.bat` / `iniciar-escaque.ps1`.
