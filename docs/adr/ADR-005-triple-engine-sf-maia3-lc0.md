# ADR-005 · Arquitectura Triple Motor IA: **Stockfish 19 + Maia-3 + Lc0 DirectML**

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §7](../ARCHITECTURE.md#7-contrato-exacto-de-websocket-wsengine-streaming-triple-motor-simultáneo)

## Contexto
Ningún motor individual cubre todas las dimensiones pedagógicas de un adulto en mejora:
- **Stockfish 19 NNUE** ofrece precisión táctica y cálculo profundo, pero sus jugadas no reflejan errores humanos de 1000–1800 ELO.
- **Maia-3 Chessformer** modela la distribución de jugadas humanas reales (600–2600 ELO), pero no calcula líneas tácticas largas.
- **Leela Chess Zero (`Lc0`)** aporta una evaluación posicional neuronal y de compensación a largo plazo complementaria a la búsqueda alfa-beta.

## Decisión
Orquestar los **tres motores locales en paralelo** mediante carriles independientes en `/ws/engine` y perfiles UCI diferenciados en `apps/api/src/engines/uci-session.ts`:
1. **Stockfish 19 NNUE (CPU AVX2 · 4 hilos por defecto, Hash 512 MB):** análisis MultiPV por defecto (`go depth 20`), revisión de partidas y finales.
2. **Maia-3 ONNX (`maia3-js` + `onnxruntime-node`, variante `5m` por defecto, seleccionables `23m`/`79m`):** inferencia puntual (< 60 ms) para Radar Humano y sparring calibrado.
3. **Lc0 `v0.32.1` (`windows-onnx-dml` sobre AMD Radeon 760M RDNA 3 + red neuronal compacta local; fallback automático `windows-cpu-dnnl`):** activable bajo demanda en 1 clic desde el Laboratorio con presupuesto fijo de nodos (`go nodes 800`, MultiPV 1–3) y sin enviar opciones exclusivas de Stockfish (`Hash`, `UCI_LimitStrength`, `Skill Level`).

## Alternativas consideradas
- **Solo Stockfish + Maia-3:** excelente base, pero desaprovecha la GPU RDNA 3 integrada (Radeon 760M) y priva al alumno de contrastar planes posicionales de red neuronal pura en posiciones cerradas.
- **Un único slot UCI compartido en `/ws/engine`:** impide comparar Stockfish y Lc0 simultáneamente sobre la misma posición y obliga a reiniciar procesos al alternar.

## Consecuencias y mitigaciones
- **Positivas:** contraste visual inmediato en el tablero con tres flechas diferenciadas (esmeralda Stockfish, azul pizarra Maia-3, amatista Lc0) y evaluaciones normalizadas siempre a Blancas.
- **Riesgos:** contención térmica/CPU-GPU si Lc0 corre sin límite o fuga de procesos UCI en Windows al desconectar el WebSocket.
- **Mitigación:** Lc0 desactivado por defecto en Análisis (opt-in en 1 clic) y acotado por `nodes` (nunca `depth`), throttling de stream (`75 ms` SF / `120 ms` Lc0), cancelación monotónica por `requestId` y `quit()` obligatorio en evento `close`.
