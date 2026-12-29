# ADR-003 · **SolidJS (Fine-Grained Signals)** + Tailwind CSS v4 + Estética "Piedra y Cobre"

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §8](../ARCHITECTURE.md#8-arquitectura-frontend-solidjs-y-sistema-de-diseño-escaque--piedra-y-cobre)

## Contexto
Un laboratorio de ajedrez con tres motores simultáneos (Stockfish 19 MultiPV, Lc0 DirectML GPU y Radar Humano Maia-3), barra de evaluación, relojes con incremento y árboles de jugadas produce decenas de mutaciones de estado por segundo. Además, el entorno de estudio de un adulto exige calma visual absoluta y cero sobrecarga cognitiva.

## Decisión
Construir `apps/web` desde cero en **SolidJS (`solid-js@^1.9.21` + `vite-plugin-solid`)**, **Tailwind CSS v4 (`@tailwindcss/vite`)** y **Biome `2.6`**, bajo el sistema de diseño **"Escaque · Piedra y Cobre"**:
- **Modo Oscuro "Piedra" (default):** fondo basalto `#101215`, paneles grafito `#171A1F`, bordes `1px` `#262B34`, texto marfil `#F4F1EA` y único acento cobre quemado `#C97A42`.
- **Modo Claro "Papel Técnico":** fondo marfil cálido `#F6F4EF`, paneles `#FFFFFF`, bordes `#DDD8CE`, texto grafito `#181A1E` y acento cobre impreso `#B5652E`.
- **Semántica sobria de motores:** Stockfish `#3B9A6E`, Maia-3 `#4A8DB7`, Lc0 `#9A6BBE` (sin neones ni brillos).
- **Reglas anti-saturación:** tablero ocupando ≥ 55% de la altura útil, máximo 1 CTA primario por panel, tipografía `tabular-nums` en toda cifra dinámica, cero gradientes "AI slop" y divulgación progresiva para Lc0 y ajustes avanzados.

## Alternativas consideradas
- **React 19:** mantiene Virtual DOM y reconciliación Fiber en memoria durante sesiones largas con streaming intensivo.
- **Svelte 5 (Runes):** rendimiento comparable, pero SolidJS mantiene JSX TypeScript estricto, composición funcional directa e integración limpia con `chessground` sin sintaxis de plantillas propietaria.

## Consecuencias y mitigaciones
- **Positivas:** cero Virtual DOM, ~7 KB de runtime, actualizaciones quirúrgicas del DOM a 60 fps estables y latencia imperceptible al navegar jugadas con teclado.
- **Riesgos:** desestructurar `props` rompe la reactividad en SolidJS; recrear `Chessground` en cada render degradaría el arrastre de piezas.
- **Mitigación:** regla de proyecto estricta de acceso `props.foo` / `splitProps`, uso obligatorio de `<For>` y `<Show>`, wrapper imperativo único `ChessboardSolid.tsx` (`onMount` + `createEffect` + `onCleanup`) y verificación continua con `biome` + `tsc`.
