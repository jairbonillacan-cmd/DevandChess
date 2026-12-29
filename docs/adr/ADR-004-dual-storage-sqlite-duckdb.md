# ADR-004 · Almacenamiento Dual Local: **SQLite WAL (OLTP)** + **DuckDB y Parquet (OLAP)**

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §5](../ARCHITECTURE.md#5-esquemas-de-almacenamiento-dual-local)

## Contexto
**Escaque** combina dos perfiles de acceso a datos opuestos:
1. **OLTP (escritura transaccional frecuente):** perfil, bitácora diaria, tarjetas FSRS v6, sets/ciclos Woodpecker, repertorios, progreso de finales, partidas personales, torneos, estudios y marcadores PDF.
2. **OLAP (lectura analítica masiva):** filtrado multicriterio por rango ELO, popularidad y 50+ motivos tácticos sobre **50,000+ puzzles reales de Lichess** (escalable a millones) y búsqueda rápida sobre **3,865 aperturas ECO**.

## Decisión
Adoptar una arquitectura de almacenamiento dual 100% local con separación estricta de responsabilidades (sin duplicación de tablas):
- **DuckDB (`@duckdb/node-api`) + Apache Parquet (solo lectura + ingesta batch):**
  - `data/puzzles.parquet`: ≥ 50,000 puzzles reales de Lichess (ZSTD, ~4 MB en disco, balanceados entre 500 y 2700 ELO con popularidad ≥ 70).
  - `data/eco.parquet`: 3,865 aperturas ECO oficiales con traducción al español (`name_es`) y clave `epd`.
- **SQLite WAL (`data/escaque.db`, lectura/escritura transaccional):**
  - Todo el estado editable del usuario. Las tablas legadas `puzzles` y `eco_openings` se eliminan de SQLite; `puzzle_attempts` y `woodpecker_sets` referencian los IDs de `data/puzzles.parquet`.

## Alternativas consideradas
- **Solo SQLite:** viable con pocos miles de puzzles, pero las búsquedas por motivos (`themes`) sobre cientos de miles o millones de filas sin almacenamiento columnar ocupan 5–8× más disco y degradan el filtrado interactivo.
- **PostgreSQL local:** servicio de fondo innecesario y sobrecarga operativa para una app de escritorio personal.

## Consecuencias y mitigaciones
- **Positivas:** consultas sobre 50,000 puzzles en < 20 ms, consumo mínimo en disco, ruta trivial a 500k–4M puzzles y respaldo simple copiando `data/escaque.db`.
- **Riesgos:** inyección SQL al construir filtros dinámicos en DuckDB o desincronización si falta un archivo Parquet.
- **Mitigación:** consultas 100% parametrizadas en `apps/api/src/db/duckdb.ts`, verificación de salud en `GET /api/health` (`duckdbReady`) y script reproducible `apps/api/scripts/ingest-parquet.ts`.
