# Product Requirements Document (PRD) · **Escaque**

**Versión:** 1.1 (Aprobado por Revisión de Arquitectura · MVP + Roadmap V1/V2)  
**Producto:** Escaque — Entorno Propio de Entrenamiento y Maestría en Ajedrez para PC  
**Audiencia Principal:** Adulto mexicano de 26 años en ruta de mejora estructurada (0 → 2100+ ELO)  
**Plataforma Objetivo:** Windows 10/11 x86-64 (AMD Ryzen 5 8600G 6c/12t AVX2 · Radeon 760M RDNA 3 · 31.6 GB RAM)  
**Idioma:** Español (México) nativo con conmutación instantánea de notación `R, D, T, A, C` ↔ `K, Q, R, B, N`  
**Documentos Relacionados:** [ARCHITECTURE.md](./ARCHITECTURE.md) · [ADRs (001–008)](./adr/ADR-001-blood-systems-core.md)

---

## 1. Visión y Problema a Resolver

### 1.1 El problema
Un jugador adulto de 26 años que busca progresar seriamente en ajedrez enfrenta cuatro fricciones estructurales:
1. **Fragmentación y suscripciones:** depende de 5–6 aplicaciones inconexas (análisis en la nube, plataformas de aperturas, sparring en otra app, visor de PDF aparte, Anki para errores propios y sitios externos para finales/cálculo).
2. **Entrenamiento diseñado para niños o para adicción al blitz:** los motores clásicos juegan con precisión inhumana en lugar de replicar rivales reales de 900–1800 ELO; además, acumular blitz sin ciclo de revisión estanca el nivel durante años.
3. **Barrera de idioma y contexto competitivo:** casi todo el software moderno opera solo en inglés y notación inglesa (`K, Q, R, B, N`), desconectado de la notación en español de planillas en México (**FENAMAC / FIDE**) y de referentes históricos locales.
4. **Subaprovechamiento del PC local:** el equipo doméstico (12 hilos AVX2, GPU RDNA 3 y 31.6 GB de RAM) tiene potencia sobrada para ejecutar **tres motores de IA complementarios en paralelo**, visión por computadora local sobre libros PDF y consultas analíticas sobre decenas de miles o millones de puzzles **100% local, privado y sin latencia de nube**.

### 1.2 Visión del producto
Construir **Escaque**, un entorno propio de entrenamiento y maestría en ajedrez de nueva generación arquitectado desde cero sobre tecnologías modernas (**Blood**, **SolidJS**, **Bun + Electrobun**, **DuckDB + Apache Parquet**, **SQLite WAL**, **Stockfish 19**, **Maia-3**, **Lc0 DirectML** y **ChessTal CNN ONNX**), cerrando por completo el ciclo de aprendizaje del adulto:

> **Diagnosticar → Entrenar patrones (Woodpecker + FSRS v6) → Practicar contra juego humano realista (Maia-3 + Coach anti-blunder) → Analizar con triple motor (Stockfish 19 + Lc0 GPU + Maia-3) → Convertir errores propios en tarjetas FSRS → Estudiar libros PDF con escaneo automático de diagramas a FEN.**

---

## 2. Perfil del Usuario y Principios Pedagógicos

| Dimensión | Perfil objetivo | Implicación directa en el producto |
| :--- | :--- | :--- |
| **Edad y ritmo** | 26 años, mente analítica, tiempo acotado entre semana | Sesiones diarias guiadas de **30 / 45 / 60 min**; prioridad a comprensión conceptual + reconocimiento rápido de patrones (Woodpecker + FSRS v6) sobre memorización ciega. |
| **Contexto** | México (ES-MX), interés progresivo en juego online y torneo presencial | Interfaz 100% español natural, notación `R, D, T, A, C` ↔ `K, Q, R, B, N` en 1 clic, tabla orientativa Chess.com / Lichess / FIDE / FENAMAC y partidas clásicas encabezadas por **Carlos Torre Repetto**. |
| **Hardware local** | Windows x86-64 (Ryzen 5 8600G + Radeon 760M + 31.6 GB RAM) | Cómputo pesado 100% local y balanceado térmicamente: Stockfish 19 en 4 hilos CPU por defecto, Lc0 DirectML en GPU con presupuesto de nodos (`800` nodos), Maia-3 ONNX en <60 ms, ChessTal CNN en <100 ms y DuckDB sobre Parquet en <20 ms. |
| **Privacidad y propiedad** | Cero cuentas obligatorias ni bloqueo en la nube | Datos 100% locales (`data/escaque.db`, `data/*.parquet`, `data/books/`); integraciones externas estrictamente opcionales (APIs públicas de Lichess, Chess.com y Syzygy). |
| **Ergonomía cognitiva** | Cero saturación visual durante sesiones de cálculo | Estética sobria **"Escaque · Piedra y Cobre"** (modo oscuro basalto `#101215` y modo claro papel técnico `#F6F4EF`), tablero como protagonista absoluto y divulgación progresiva de paneles avanzados. |

---

## 3. Requerimientos Funcionales (FR)

### FR-01 · Núcleo de Sistemas de Ajedrez en **Blood** (`core/escaque-blood`)
- **FR-01.1:** Implementación pura en **Blood (`v0.0.26`)** del núcleo determinista de dominio: parseo/validación FEN, conteo material, fase de partida, seguridad del rey, detección de piezas indefensas/subdefendidas, conversor bidireccional de notación SAN (`R, D, T, A, C` ↔ `K, Q, R, B, N`), hash Zobrist de 64 bits, cálculo de probabilidad de victoria/precisión/clasificación de jugadas y reglas del coach determinista en español.
- **FR-01.2:** Exposición mediante binario nativo Windows x86-64 (`escaque-blood.exe`) con protocolo JSON-line estricto (`health`, `notation`, `inspect-fen`, `metrics`, `zobrist`, `coach`) tanto en modo CLI directo como en modo demonio persistente `serve` sobre stdin/stdout (y verificación automatizada con `blood check` + `blood test`).
- **FR-01.3:** Integración auditable en UI (`/api/blood/status`) mostrando versión de Blood, modo activo (`blood-native` o `ts-fallback` determinista en caso de bloqueo del compilador experimental) y latencia real de puente.

### FR-02 · Triple Motor IA Local y Gestor UCI
- **FR-02.1 (Stockfish 19 NNUE · CPU):** Streaming MultiPV en tiempo real (1–5 líneas), profundidad, kN/s, puntuación centipeón/mate normalizada a Blancas, WDL y revisión automatizada de partidas completas.
- **FR-02.2 (Maia-3 Chessformer ONNX · Humano):** Inferencia local (`5m` por defecto, seleccionables `23m`/`79m`) para predecir las jugadas humanas más probables de cualquier ELO (`600–2600`), mostradas como **Radar Humano** (barras de probabilidad + flecha azul pizarra en el tablero).
- **FR-02.3 (Leela Chess Zero · Lc0 v0.32.1 DirectML · GPU):** Motor posicional neuronal ejecutado en la GPU AMD Radeon 760M vía DirectML (con fallback automático `cpu-dnnl` si falta algún driver), activable en 1 clic junto a Stockfish y Maia-3 en el Laboratorio mediante límite controlado de nodos (`800` nodos por defecto) y flecha amatista diferenciada.
- **FR-02.4 (Gestor UCI):** Registro, edición y borrado de motores UCI adicionales, ajuste de hilos/Hash/MultiPV/nodos y benchmark en vivo (`kN/s` y latencia `ms`).

### FR-03 · Coach Explicativo Pedagógico Híbrido
- **FR-03.1 (Nivel 1 · Determinista Offline, <5 ms):** Explicador en español impulsado por el núcleo Blood + evaluación de motores que identifica y redacta en lenguaje claro: pieza colgada nueva, pérdida de material, oportunidad táctica perdida, rey expuesto/sin enrocar, fase crítica y consejo accionable.
- **FR-03.2 (Nivel 2 · LLM Local Opcional):** Conector plug-and-play para cualquier servidor OpenAI-compatible local (**Ollama** en `127.0.0.1:11434` o **`llama.cpp` server** en `127.0.0.1:8080`) al que se inyecta el FEN, las líneas reales de Stockfish/Lc0, las probabilidades de Maia-3 y los hechos del núcleo Blood para evitar alucinaciones tácticas.

### FR-04 · Módulo 1 · Panel Diario, Diagnóstico Adaptativo y Ruta de 4 Etapas (`dashboard`)
- **FR-04.1:** Diagnóstico inicial adaptativo de **12 posiciones verificadas** (táctica, mate, finales, estrategia) que calibra ELO inicial (`600–2050`) y ubica al alumno en una de 4 etapas.
- **FR-04.2:** Rutina diaria guiada (`30 / 45 / 60 min`) con barras de avance en tiempo real, racha diaria y radar SVG de 6 habilidades (Táctica, Aperturas, Finales, Cálculo, Precisión, Constancia).
- **FR-04.3:** Currículo interactivo de 4 etapas (`0–900`, `900–1300`, `1300–1700`, `1700–2100+`) con lecciones marcables y guía práctica del ecosistema mexicano (**FENAMAC / FIDE / escalas comparativas**).

### FR-05 · Módulo 2 · Laboratorio Multi-Motor y Revisión de Partidas (`analysis`)
- **FR-05.1:** Tablero interactivo (`chessground`), barra de evaluación animada, flechas diferenciadas por motor (esmeralda Stockfish, azul pizarra Maia-3, amatista Lc0), lista de jugadas en notación ES/EN, atajos de teclado (`←/→`, `Home/End`, `F`, `Espacio`) e importación/exportación FEN/PGN.
- **FR-05.2:** Revisión completa de partidas con precisión % calibrada (estilo Lichess), ACPL, gráfica SVG interactiva de evaluación, clasificación de cada jugada (*Teórica, Brillante, Mejor, Excelente, Buena, Imprecisión, Error, Error grave*), panel Coach Explicativo y botón de **1 clic para enviar cualquier error propio al mazo FSRS**.

### FR-06 · Módulo 3 · Centro de Táctica DuckDB, Método Woodpecker y Mazo FSRS (`tactics`)
- **FR-06.1:** Base real de **50,000+ puzzles de Lichess** almacenada en **`data/puzzles.parquet`** y consultada vía **DuckDB** en <20 ms por rango de ELO, popularidad y 50+ motivos tácticos traducidos al español (escalable a 1M+ puzzles sin cambios de arquitectura).
- **FR-06.2:** 5 modos completos: *Adaptativo/Motivos*, *Método Woodpecker* (sets fijos + seguimiento longitudinal de velocidad y precisión por ciclo), *Storm 3 min*, *A Ciegas (Blindfold)* y *Mazo FSRS de Errores y Táctica*.

### FR-07 · Módulo 4 · Constructor y Entrenador de Repertorios + ECO + Explorer (`openings`)
- **FR-07.1:** Editor de árbol de aperturas para Blancas y Negras con **4 repertorios comentados pre-cargados** (Italiana, Sistema Londres, Defensa Caro-Kann, Gambito de Dama Declinado).
- **FR-07.2:** Sesiones de repetición espaciada **FSRS v6** (`ts-fsrs`, retención objetivo 90%) y Explorador de Aperturas con **3,865 aperturas ECO locales** en **`data/eco.parquet`** (DuckDB) + consulta opcional en vivo al Lichess Explorer por banda de ELO y Maestros.

### FR-08 · Módulo 5 · Academia de Finales + Syzygy Tablebase (`endgames`)
- **FR-08.1:** **32 finales esenciales** en 5 categorías (*Mates básicos, Peones, Torres, Piezas menores, Dama*) practicables contra Stockfish calibrado o máximo, registrando completado, intentos y mejor marca de jugadas.
- **FR-08.2:** Consulta cacheada en SQLite a **Syzygy Tablebase (≤7 piezas)** mostrando categoría teórica, DTM/DTZ y jugadas exactas.

### FR-09 · Módulo 6 · Arena de Sparring, Modo Coach y Torneos Locales (`play`)
- **FR-09.1:** Partidas con reloj e incremento contra **Maia-3** (`600–2600` ELO), **Stockfish 19** o **Lc0**, desde posición inicial o desde cualquier línea de apertura.
- **FR-09.2:** **Modo Coach anti-blunder** que evalúa cada jugada candidata del jugador antes de confirmarla y alerta si pierde ≥150 cp o cede mate, ofreciendo pista pedagógica o reconsideración.
- **FR-09.3:** Simulador de **Torneos Locales** (Round-Robin / Suizo) contra perfiles de bots de distintos estilos con tabla de posiciones, rondas y guardado automático de partidas para revisión posterior.

### FR-10 · Módulo 7 · Gimnasio de Visualización y Cálculo (`calculation`)
- 4 ejercicios medidos con historial persistido en SQLite:
  1. **Velocidad de Coordenadas** (30s con o sin etiquetas de borde).
  2. **¿Blanca o Negra?** (color mental de casillas).
  3. **Escáner de Piezas Indefensas** (impulsado directamente por `inspect-fen` del núcleo **Blood**).
  4. **Protocolo de Jugadas Candidatas (Kotov)** (selección sistemática de jaques, capturas y amenazas antes de mover).

### FR-11 · Módulo 8 · Lector PDF con Escáner ONNX de Diagramas a FEN (`books`)
- **FR-11.1:** Biblioteca local de libros PDF (`data/books/`) con visor integrado (`pdfjs-dist`) en pantalla dividida junto al tablero interactivo, progreso por página, marcadores con FEN/PGN y extractor de fragmentos PGN/FEN (ES/EN).
- **FR-11.2 (Diferenciador clave):** Herramienta de **recorte interactivo con rejilla 8×8** directamente sobre la página del PDF + soporte de **pegar captura de pantalla (`Ctrl+V`)** → envío del lote de 64 casillas (`64×64` escala de grises) a **ChessTal CNN ONNX (`modelo_cnn.onnx`, MIT, 4.6 MB, 99.66% precisión)** → reconstrucción automática de FEN con indicadores de confianza por casilla, ajuste rápido de perspectiva/turno y envío en 1 clic al Laboratorio.

### FR-12 · Módulo 9 · Base de Partidas, Analítica y Preparación de Rivales (`database`)
- Sincronización con cuentas públicas de **Lichess** y **Chess.com**, importación PGN manual/archivo, tabla filtrable de partidas, analítica agregada por color/apertura/precisión y **Preparación de Rivales** (consulta del perfil público de un oponente para identificar sus aperturas más frecuentes y líneas vulnerables).

### FR-13 · Módulo 10 · Cuadernos de Estudios y 13 Partidas Clásicas (`studies`)
- Estudios personales organizados por capítulos con tablero y notas, más **13 partidas clásicas curadas** en modo *Adivina la Jugada* con pistas paso a paso (abriendo con **Carlos Torre Repetto vs. Emanuel Lasker, Moscú 1925 — El Molino**).

### FR-14 · Utilidad · Centro de Ajustes y Telemetría (`settings`)
- Gestión del Triple Motor (Stockfish 19, Lc0 DirectML, Maia-3 variantes `5m`/`23m`/`79m` + motores UCI custom), estado en vivo del núcleo **Blood**, configuración del **LLM local** (Ollama / `llama.cpp`), estadísticas de datasets Parquet, temas visuales (**Piedra** oscuro / **Papel Técnico** claro), 4 temas de tablero (`piedra`, `nogal`, `olivo`, `pizarra`) y conmutador global de notación ES ↔ EN.

---

## 4. Requerimientos No Funcionales (NFR)

| ID | Atributo | Meta medible |
| :--- | :--- | :--- |
| **NFR-01** | Arranque en frío | < 1.5 s hasta Workspace interactivo |
| **NFR-02** | Fluidez de interfaz | 60 fps estables sin Virtual DOM (SolidJS Signals) durante streaming simultáneo de motores |
| **NFR-03** | Rendimiento motor táctico | ≥ 5,000 kN/s en Stockfish 19 (Ryzen 5 8600G, 4–6 hilos) |
| **NFR-04** | Latencia IA humana y visión | < 60 ms Maia-3 (`5m`), < 100 ms ChessTal CNN ONNX (lote de 64 casillas), < 2 ms puente Blood persistente |
| **NFR-05** | Consultas analíticas | < 50 ms sobre 50,000+ puzzles y 3,865 ECO en DuckDB Parquet |
| **NFR-06** | Integridad ajedrecística | 100% de FENs, 12 diagnósticos, 32 finales, 4 repertorios y 13 clásicas validados por tests automatizados |
| **NFR-07** | Operación offline | 100% funcional sin internet tras la instalación inicial de motores y datasets |
| **NFR-08** | Accesibilidad y limpieza UI | Contraste WCAG AA (≥ 4.5:1), modo oscuro/claro, atajos de teclado, `tabular-nums` en todas las cifras, 0 desbordamiento horizontal |
| **NFR-09** | Estabilidad térmica/RAM | Presupuesto RAM en reposo < 250 MB; Lc0 GPU acotado a 800 nodos y activable bajo demanda |

---

## 5. Alcance por Fases (MVP → V1 → V2)

| Fase | Entregables concretos | Criterio de salida (Definition of Done) |
| :--- | :--- | :--- |
| **MVP (Construcción actual)** | Monorepo limpio **Escaque**: **Blood v0.0.26 Core** (`core/escaque-blood` con los 6 comandos JSON-line + `blood test`) · **Packages Shared** (`@escaque/shared`, FSRS v6, utilidades) · **Backend API & WS** (`apps/api`, Triple Motor simultáneo Stockfish 19 + Lc0 DirectML + Maia-3, DuckDB Parquet 50k puzzles + 3,865 ECO, SQLite WAL, ChessTal ONNX Vision, Coach Híbrido) · **Frontend SolidJS + Tailwind v4** (`apps/web`, "Piedra y Cobre", los 10 módulos + Ajustes) · **Desktop Shell Electrobun 2.0.8** (`apps/desktop` + lanzador `iniciar-escaque.bat/.ps1`). | `blood test`, `bun run check` (Biome + `tsc`), suite de integración en verde sobre hardware real (Stockfish 19, Maia-3, Lc0, ChessTal ONNX, DuckDB Parquet, Blood bridge) y auditoría visual en navegador (1440×900 oscuro/claro + 390×844) con 0 errores de consola y 0 errores HTTP. |
| **V1 (Post-MVP)** | Escalado de DuckDB Parquet a 1M+ puzzles y base de 2M partidas magistrales (Lichess Elite), árbol completo de subvariantes PGN multi-rama en Análisis, Syzygy locales descargables (3–5 piezas 100% offline), descarga gestionada de modelos LLM locales. | Búsqueda por estructura de peones en <150 ms sobre 1M partidas combinando Blood + DuckDB. |
| **V2 (Expansión)** | Sincronización opcional cifrada E2E en nube + compañero PWA móvil para repasos FSRS diarios + motor UCI experimental completo escrito en Blood. | Sync bidireccional PC ↔ Móvil sin conflictos. |

---

## 6. Métricas de Éxito del Usuario (KPIs de Progreso Real)

1. **Reducción de errores graves (blunders):** bajar la media de blunders en partidas rápidas (`10+5` / `15+10`) por debajo de **1.5 por partida** en 60 días.
2. **Aceleración Woodpecker:** reducir ≥40% el tiempo total del set entre Ciclo 1 y Ciclo 3 manteniendo ≥85% de precisión.
3. **Retención FSRS v6:** sostener ≥90% de retención efectiva en las líneas principales de repertorio de Blancas y Negras.
4. **Constancia sostenible:** completar ≥5 sesiones semanales de 30–45 minutos guiados.
