# ADR-001 · **Blood (`anomalyco/blood`)** como Lenguaje de Sistemas del Núcleo de Ajedrez

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura · `v0.0.26` experimental Windows x86-64)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §4](../ARCHITECTURE.md#4-contrato-exacto-del-núcleo-blood-coreescaque-blood)

## Contexto
**Escaque** necesita un núcleo de sistemas determinista, compilado a código nativo y sin recolector de basura para la lógica de dominio crítica: parseo/validación FEN, análisis estructural de tablero (material, fase, seguridad del rey, ataques y piezas indefensas), conversión bidireccional de notación algebraica (`R, D, T, A, C` ↔ `K, Q, R, B, N`), hashing Zobrist de 64 bits (SplitMix64), métricas de precisión/clasificación de jugadas y generación determinista de explicaciones del Coach en español.

## Decisión
Adoptar **Blood (`anomalyco/blood v0.0.26`)** compilado con LLVM (`-O3`) dentro de **`core/escaque-blood/`**, produciendo el binario nativo Windows `escaque-blood.exe` con contrato JSON-line estricto sobre `stdin`/`stdout`:
- **6 comandos canónicos:** `health`, `notation`, `inspect-fen`, `metrics`, `zobrist`, `coach`.
- **Dos modos de invocación:** modo demonio persistente `serve` (NDJSON en `stdin`/`stdout`, latencia < 1 ms sin overhead de creación de procesos en Windows) y modo CLI directo de una sola línea para pruebas independientes.
- **Límite de responsabilidad limpio:** Blood concentra el dominio puro de ajedrez sin dependencias externas (cero HTTP, SQL, ONNX o libm complejo), mientras la programación **FSRS v6** (`ts-fsrs`) vive canónicamente en `@escaque/shared` para garantizar fidelidad matemática exacta con el estándar FSRS v6.

## Alternativas consideradas
- **Rust:** ecosistema más maduro, pero el proyecto apuesta deliberadamente por **Blood** (ownership léxico con `view T` sin lifetimes `'a`, efectos algebraicos `needs`/`fails`, compilación incremental sub-segundo y ruta limpia a `wasm32`).
- **C++23:** máxima velocidad, pero sin seguridad de memoria ni sistema de efectos.
- **Solo TypeScript:** insuficiente para futura indexación masiva de millones de partidas y análisis bitboard de alto rendimiento.

## Consecuencias y mitigaciones
- **Positivas:** núcleo compilado ultrarrápido y verificable con `blood check` + `blood test`, contrato JSON cerrado entre `blood-core` y `backend-api`, y telemetría visible en vivo vía `GET /api/blood/status`.
- **Riesgos:** Blood `v0.0.26` es pre-alpha experimental en Windows (posibles incidencias de enlazado o biblioteca estándar mínima).
- **Mitigación:**
  1. Configurar enlazado con el toolchain LLVM local (`C:\VoxRust\llvm-mingw\bin`) cuando `blood build` lo requiera.
  2. Especificar fórmulas en `metrics` y `zobrist` (SplitMix64 `0xE5CA00E202600001`) compatibles con matemática sin dependencias externas.
  3. Proveer en `apps/api/src/bridge/blood-bridge.ts` un modo transparente `ts-fallback` con el mismo contrato JSON exacto (expuesto honestamente en `/api/blood/status` como `mode: "blood-native" | "ts-fallback"`) para que el MVP jamás quede bloqueado si una actualización experimental falla al enlazar.
