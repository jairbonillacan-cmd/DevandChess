# ADR-002 · **Bun + Electrobun** como Runtime de Workspace y Shell de Escritorio Nativo PC

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §9](../ARCHITECTURE.md#9-shell-de-escritorio-appsdesktop--electrobun-208-y-política-de-runtime)

## Contexto
**Escaque** está diseñado principalmente para PC Windows (Ryzen 5 8600G, 31.6 GB RAM). Queremos la sensación de una aplicación de escritorio nativa, ligera (~50 MB RAM en reposo, arranque sub-segundo) y moderna en 2026, sin arrastrar 400 MB de RAM de Electron ni mantener un segundo backend compilado en Rust (Tauri) en paralelo a Blood.

## Decisión
Adoptar **Bun** (gestor de workspace, bundler, test runner y runtime de escritorio) junto con **Electrobun `2.0.8`** (`apps/desktop/`, Zig + Bun + Edge WebView2 nativo de Windows), desacoplando limpiamente el proceso de ventana del servidor local de API/WS (`apps/api`, `http://127.0.0.1:3141`):
- Electrobun inicia y supervisa `apps/api` como subproceso local, espera `GET /api/health` y abre la ventana nativa WebView2 apuntando a `http://127.0.0.1:3141`.
- El mismo servidor HTTP/WS permite además ejecución en navegador estándar (`iniciar-escaque.ps1`), depuración rápida y QA automatizado.
- **Aislamiento N-API:** `apps/api` se ejecuta sobre Bun si `@duckdb/node-api` y `onnxruntime-node` operan nativamente sin fallos ABI en Windows; si algún addon N-API presenta fricción bajo Bun, `apps/api` corre transparentemente sobre **Node.js v26 ESM** (con `node:sqlite` integrado), manteniendo a Electrobun y todo el workspace en Bun.

## Alternativas consideradas
- **Electron:** ~150 MB de binario base y ~400 MB de RAM en reposo, redundante existiendo WebView2 nativo en Windows 10/11.
- **Tauri 2:** excelente rendimiento, pero introduce una pila Rust completa duplicada frente a nuestra apuesta de sistemas en **Blood**.
- **Solo web sin shell:** funcional, pero inferior en ergonomía de estudio dedicado (sin barra de pestañas del navegador, atajos propios y cierre coordinado de motores).

## Consecuencias y mitigaciones
- **Positivas:** arranque < 1.5 s, mínimo consumo de memoria, gestión determinista del ciclo de vida de procesos hijos (Stockfish, Lc0, `escaque-blood.exe`) al cerrar la ventana.
- **Riesgos:** madurez reciente de Electrobun 2.x en Windows y diferencias ocasionales de addons N-API en Bun.
- **Mitigación:** frontera estricta HTTP/WS en `127.0.0.1:3141` + lanzador `iniciar-escaque.bat` con respaldo automático a modo app del navegador si WebView2 fallara.
