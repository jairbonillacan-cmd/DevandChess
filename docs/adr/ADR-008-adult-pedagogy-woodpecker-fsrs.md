# ADR-008 · Pedagogía de Ciclo Cerrado para Adulto: **FSRS v6 + Método Woodpecker + Diagnóstico**

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [PRD.md §2 y §6](../PRD.md)

## Contexto
Para un adulto de 26 años con tiempo limitado entre semana (30–60 min/día), acumular partidas blitz o resolver puzzles aleatorios sin revisión produce estancamiento prolongado. La evidencia práctica en mejora de adultos señala que el máximo retorno por minuto proviene de: calibrar el punto de partida, automatizar patrones tácticos básicos mediante repetición en ciclos, estudiar un repertorio compacto con repetición espaciada, jugar contra oponentes de estilo humano y transformar los propios errores en ejercicios recurrentes.

## Decisión
Estructurar los 10 módulos de **Escaque** alrededor de un **ciclo pedagógico cerrado de 5 eslabones**:
1. **Diagnóstico Adaptativo Inicial (12 posiciones verificadas):** estima ELO inicial (`600–2050`) y asigna una de 4 etapas de currículo con contexto competitivo de México (**FENAMAC / FIDE**).
2. **Método Woodpecker Longitudinal:** creación de sets fijos desde los 50,000 puzzles de DuckDB Parquet, midiendo tiempo total y precisión a lo largo de ciclos sucesivos (Ciclo 1 → 2 → 3+) para consolidar reconocimiento automático de patrones.
3. **Repetición Espaciada FSRS v6 Unificada (`ts-fsrs`, retención 90%):** un solo mazo inteligente en `fsrs_cards` que integra líneas de repertorio, puzzles fallados, finales clave y **blunders capturados en 1 clic desde tus propias partidas**.
4. **Sparring Realista + Modo Coach Anti-Blunder:** partidas con reloj contra **Maia-3** (errores y estilos humanos reales), Stockfish o Lc0, con red de seguridad anti-blunder opcional y torneos locales para entrenar temple de competición.
5. **Estudio Profundo y Referentes:** 32 finales con Syzygy, Gimnasio de Cálculo (con Escáner de piezas indefensas vía Blood), Lector PDF con escáner ONNX de diagramas y 13 partidas clásicas en modo *Adivina la Jugada* (iniciando con **Carlos Torre Repetto vs. Lasker, Moscú 1925**).

## Alternativas consideradas
- **Algoritmo SM-2 clásico (Anki antiguo):** menos preciso que FSRS v6 y tiende a sobrecargar de repasos diarios a usuarios con poco tiempo.
- **Entrenamiento desarticulado por módulos sueltos sin rutina:** genera fatiga de decisión al abrir la app cada día.

## Consecuencias y mitigaciones
- **Positivas:** cada sesión diaria tiene propósito claro, métricas reales de progreso (radar de 6 habilidades, racha, tendencia de blunders y curva Woodpecker) y transferencia directa entre entrenamiento y partidas reales.
- **Riesgos:** saturación de repasos FSRS si el usuario agrega demasiadas tarjetas en una sola semana.
- **Mitigación:** límite configurable en la vista diaria (`limit=50` por defecto), filtro por tipo de tarjeta (`blunder`, `repertoire`, `puzzle`, `endgame`) y objetivo diario adaptable (`30 / 45 / 60 min`).
