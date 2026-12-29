# ADR-007 · Coach Explicativo Híbrido: **Núcleo Determinista Blood + Conector LLM Local**

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §4.3.6](../ARCHITECTURE.md#6-coach) · [§6.3](../ARCHITECTURE.md#63-módulo-2--triple-motor-ia-y-coach-explicativo-analysis)

## Contexto
Una variación numérica de evaluación (`+2.40 → -1.10`) indica *cuánto* empeoró una jugada, pero no traduce *qué principio ajedrecístico se rompió* ni qué hábito debe corregir el alumno en la siguiente partida. Al mismo tiempo, depender de un LLM de 5–8 GB como requisito obligatorio penalizaría la instalación inicial, y preguntar a un LLM sin contexto de motores provoca alucinaciones tácticas frecuentes.

## Decisión
Implementar un **Coach Híbrido en dos niveles** expuesto en `POST /api/coach/explain` y reutilizado en el Laboratorio, Revisión de Partidas y Modo Coach anti-blunder:
1. **Nivel 1 — Determinista Offline (Siempre activo, < 5 ms):** impulsado por el comando `coach` de `core/escaque-blood` + `inspect-fen` antes/después + evaluación de Stockfish. Identifica y redacta en español mexicano claro: mate perdido/permitido, pieza colgada nueva, pérdida de material, rey expuesto sin enrocar, descuido de desarrollo en apertura, imprecisión en final y un consejo accionable concreto.
2. **Nivel 2 — LLM Local Plug-and-Play (Opcional, bajo demanda):** detector `GET /api/coach/llm-status` y conector compatible con `/v1/chat/completions` para **Ollama** (`http://127.0.0.1:11434`) o **`llama.cpp` server Vulkan** (`http://127.0.0.1:8080`). Cuando el alumno solicita explicación profunda, el prompt del sistema **ancla estrictamente al LLM** con el FEN, la mejor línea de Stockfish, la propuesta posicional de Lc0, las probabilidades humanas de Maia-3 y los hechos estructurados del Nivel 1 Blood, prohibiendo inventar variantes no presentes en el contexto.

## Alternativas consideradas
- **Solo LLM en la nube:** rompe la promesa local-first y de privacidad, y requiere API keys de pago.
- **Solo mensajes genéricos estáticos por rango de centipeones:** demasiado repetitivos; no detectan si el error dejó una pieza concreta indefensa o expuso al rey.

## Consecuencias y mitigaciones
- **Positivas:** feedback pedagógico inmediato y preciso desde el minuto uno sin descargas de gigabytes, y experiencia de entrenador privado conversacional cuando el usuario enciende su LLM local en los 31.6 GB de RAM del equipo.
- **Riesgos:** timeout o desconexión del servidor LLM local.
- **Mitigación:** Nivel 1 siempre se devuelve en la misma respuesta (`deterministic`); si Nivel 2 falla o excede el timeout (15 s), la UI degrada con elegancia mostrando la explicación determinista completa y un aviso discreto en `llmError`.
