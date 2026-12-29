export interface BoardThemeSpec {
  id: string;
  label: string;
  light: string;
  dark: string;
  note: string;
}

export interface PieceSetSpec {
  id: string;
  label: string;
  note: string;
}

export interface CuratedPosition {
  id: string;
  label: string;
  eco: string;
  fen: string;
  lastMove: [string, string];
  evalLabel: string;
  bestMove: string;
}

export interface ExplorerMoveRow {
  san: string;
  games: string;
  whitePct: number;
  drawPct: number;
  blackPct: number;
  avgElo: number;
}

export interface ChangelogEntry {
  category: 'features' | 'design' | 'engineering';
  categoryLabel: string;
  title: string;
  detail: string;
}

export interface ChangelogRelease {
  version: string;
  date: string;
  headline: string;
  summary: string;
  entries: ChangelogEntry[];
  technicalNotes: string[];
}

export interface MetricStat {
  id: string;
  value: number;
  suffix: string;
  label: string;
  detail: string;
}

export interface QuickStartStep {
  id: string;
  label: string;
  command: string;
}

export interface ProductCapture {
  id: string;
  src: string;
  alt: string;
  title: string;
  caption: string;
}

export const GITHUB_REPO_URL = 'https://github.com/jairbonillacan-cmd/DevandChess';
export const GITHUB_RELEASES_URL = 'https://github.com/jairbonillacan-cmd/DevandChess/releases';
export const LIVE_SITE_URL = 'https://chess.devand.net';

export const HERO_METRICS: readonly MetricStat[] = [
  {
    id: 'engines',
    value: 3,
    suffix: '',
    label: 'Motores IA locales',
    detail: 'Stockfish 19, Lc0 GPU y Maia-3 en paralelo',
  },
  {
    id: 'pieces',
    value: 7,
    suffix: '',
    label: 'Sets de piezas SVG',
    detail: '84 archivos vectoriales 100% offline',
  },
  {
    id: 'boards',
    value: 10,
    suffix: '',
    label: 'Tableros calibrados',
    detail: 'Contraste limpio con coordenadas nítidas',
  },
  {
    id: 'themes',
    value: 19,
    suffix: '',
    label: 'Temas devand-ui',
    detail: 'Modo Claro y Oscuro con View Transitions',
  },
  {
    id: 'local',
    value: 100,
    suffix: '%',
    label: 'Local-first',
    detail: 'Cero nube obligatoria, cero suscripciones',
  },
];

export const BOARD_THEMES: readonly BoardThemeSpec[] = [
  {
    id: 'hielo',
    label: 'Hielo Azul',
    light: '#dee3e6',
    dark: '#8ca2ad',
    note: 'Predeterminado de alto enfoque',
  },
  {
    id: 'piedra',
    label: 'Piedra',
    light: '#d8d3c8',
    dark: '#6e747d',
    note: 'Basalto mate de bajo cansancio',
  },
  { id: 'nogal', label: 'Nogal', light: '#e6d5b8', dark: '#8c6239', note: 'Madera clásica de torneo' },
  {
    id: 'esmeralda',
    label: 'Esmeralda',
    light: '#e4e8d8',
    dark: '#56775a',
    note: 'Verde de club tradicional',
  },
  {
    id: 'pizarra',
    label: 'Pizarra',
    light: '#cfd7de',
    dark: '#536577',
    note: 'Gris frío para cálculo largo',
  },
  {
    id: 'obsidiana',
    label: 'Obsidiana',
    light: '#5c6372',
    dark: '#272b35',
    note: 'Nocturno de mínimo brillo',
  },
  { id: 'marmol', label: 'Mármol', light: '#eceae4', dark: '#8f8b82', note: 'Mineral neutro editorial' },
  { id: 'cobre', label: 'Cobre', light: '#e8d7c5', dark: '#9b6241', note: 'Acento metálico cálido' },
  { id: 'bosque', label: 'Bosque', light: '#d6dfd2', dark: '#3e5e46', note: 'Contraste profundo natural' },
  { id: 'arena', label: 'Arena', light: '#f0e4cc', dark: '#b89668', note: 'Papel cálido de estudio' },
];

export const PIECE_SETS: readonly PieceSetSpec[] = [
  { id: 'cburnett', label: 'Cburnett', note: 'Estándar de torneo' },
  { id: 'merida', label: 'Mérida', note: 'Clásico de libro' },
  { id: 'alpha', label: 'Alpha', note: 'Silueta contemporánea' },
  { id: 'staunty', label: 'Staunty', note: 'Volumen Staunton' },
  { id: 'california', label: 'California', note: 'Trazos equilibrados' },
  { id: 'maestro', label: 'Maestro', note: 'Contraste editorial' },
  { id: 'neo', label: 'Neo', note: 'Geometría limpia' },
];

export const CURATED_POSITIONS: readonly CuratedPosition[] = [
  {
    id: 'italiana',
    label: 'Apertura Italiana',
    eco: 'C50 · Giuoco Piano',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    lastMove: ['f8', 'c5'],
    evalLabel: '+0.24',
    bestMove: '4. c3 Cf6',
  },
  {
    id: 'najdorf',
    label: 'Siciliana Najdorf',
    eco: 'B90 · Variante Najdorf',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    lastMove: ['a7', 'a6'],
    evalLabel: '+0.31',
    bestMove: '6. Ae3 e5',
  },
  {
    id: 'lucena',
    label: 'Final de Lucena',
    eco: 'Final de Torres',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    lastMove: ['a1', 'a2'],
    evalLabel: '+5.80',
    bestMove: '1. Td1+ Re7',
  },
];

export const EXPLORER_PREVIEW_MOVES: readonly ExplorerMoveRow[] = [
  { san: '4. c3', games: '68,420', whitePct: 37, drawPct: 31, blackPct: 32, avgElo: 2492 },
  { san: '4. b4', games: '11,285', whitePct: 41, drawPct: 24, blackPct: 35, avgElo: 2418 },
  { san: '4. O-O', games: '29,110', whitePct: 35, drawPct: 34, blackPct: 31, avgElo: 2514 },
  { san: '4. d3', games: '42,950', whitePct: 36, drawPct: 33, blackPct: 31, avgElo: 2536 },
];

export const NAG_SYMBOLS = ['!', '?', '!!', '??', '!?', '?!'] as const;

export const QUICK_START_STEPS: readonly QuickStartStep[] = [
  {
    id: 'clone',
    label: '1. Clonar repositorio oficial',
    command: 'git clone https://github.com/jairbonillacan-cmd/DevandChess.git && cd DevandChess',
  },
  {
    id: 'setup',
    label: '2. Instalar dependencias, motores y compilar',
    command: 'bun install && .\\scripts\\setup-engines.ps1 && bun run build',
  },
  {
    id: 'run',
    label: '3. Abrir DevandChess nativo en Windows',
    command: '.\\DevandChess.ps1',
  },
];

export const VERIFICATION_GATES = [
  {
    gate: 'Formato y lint',
    command: 'bunx biome check packages apps',
    target: '0 errores, 0 advertencias',
  },
  {
    gate: 'Tipos estrictos',
    command: 'bun run typecheck',
    target: 'Shared, API, Web, Desktop y Landing',
  },
  {
    gate: 'Núcleo nativo Blood',
    command: 'tools\\blood\\blood.cmd test',
    target: '19/19 pruebas nativas (0.055 ms/req)',
  },
  {
    gate: 'Pruebas de integración',
    command: 'bun run test',
    target: 'Contratos API, FSRS, Explorer y Torneos',
  },
] as const;

export const CHANGELOG_RELEASES: readonly ChangelogRelease[] = [
  {
    version: 'v1.0.0',
    date: '2026-12-29',
    headline: 'DevandChess Flagship',
    summary:
      'Lanzamiento insignia con nueva identidad visual, estudio multi-pestaña de análisis, personalización completa de piezas y tableros offline, torneos en vivo, binario nativo de Windows y sitio oficial en chess.devand.net.',
    entries: [
      {
        category: 'design',
        categoryLabel: 'Diseño',
        title: 'Identidad visual DevandChess y empaquetado Windows nativo',
        detail:
          'Logotipo cristal-obsidiana en squircle transparente, arte 16:9 del tablero y triple motor, icono multi-resolución (16 a 256 px) incrustado en el ejecutable Electrobun y acceso directo DevandChess.lnk.',
      },
      {
        category: 'features',
        categoryLabel: 'Funciones',
        title: 'Estudio de Análisis Multi-Pestaña con Explorador embebido y NAGs',
        detail:
          'Barra multi-pestaña con menú contextual, botón dividido Importar PGN, copia animada de FEN y PGN, Editor de Posición en modal radial-origin, controles rápidos de líneas/flechas/barra eval, Explorador Maestros/Lichess con barras Blancas/Tablas/Negras y anotaciones NAG (! ? !! ?? !? ?!) exportables a PGN.',
      },
      {
        category: 'design',
        categoryLabel: 'Diseño',
        title: '7 sets de piezas SVG offline y 10 tableros calibrados',
        detail:
          '84 archivos SVG locales (cburnett, merida, alpha, staunty, california, maestro, neo) combinables al instante con 10 tableros (Hielo Azul predeterminado, Piedra, Nogal, Esmeralda, Pizarra, Obsidiana, Mármol, Cobre, Bosque y Arena), coordenadas configurables y animaciones ajustables.',
      },
      {
        category: 'features',
        categoryLabel: 'Funciones',
        title: 'Torneos en Vivo y desglose de preparación de rivales',
        detail:
          'Retransmisiones oficiales de Lichess en /api/broadcasts con caché de 60 s y respaldo offline curado, apertura en un clic hacia nueva pestaña de análisis y árbol de aperturas por color en Preparación de Rivales.',
      },
      {
        category: 'engineering',
        categoryLabel: 'Ingeniería',
        title: 'Sitio oficial en chess.devand.net y disciplina AGENTS.md',
        detail:
          'Landing y Changelog interactivo en apps/landing desplegados vía Cloudflare cf CLI sobre Workers Static Assets, más protocolo de verificación mecánica y migración segura de data/escaque.db.',
      },
    ],
    technicalNotes: [
      'Migración retroactiva automática de temas de tablero: slate -> pizarra, walnut -> nogal, emerald -> esmeralda.',
      'Persistencia de preferencias extendidas de tablero y piezas en SQLite sin pérdida de progreso previo.',
      'Validación estricta con biome check, tsc --noEmit, Vitest, blood test y auditoría visual en 1440x900 y 390x844.',
    ],
  },
  {
    version: 'v0.2.0',
    date: '2026-12-29',
    headline: 'Sistema de Diseño devand-ui 1:1',
    summary:
      'Integración completa de la librería personal devand-ui con orden determinista de capas CSS @layer, 19 temas Claro/Oscuro y 7 estilos de navegación adaptativos.',
    entries: [
      {
        category: 'design',
        categoryLabel: 'Diseño',
        title: '19 paletas curadas con light-dark() y View Transitions',
        detail:
          'Selector interactivo .color-ball en Claro, Oscuro y Sistema sincronizado con tokens Material 3 y transiciones nativas de vista.',
      },
      {
        category: 'design',
        categoryLabel: 'Diseño',
        title: '7 navegaciones :has() y primitivas de movimiento 1:1',
        detail:
          'Soporte completo para pretty-tabs con CSS Anchor Positioning, pretty-choice, pretty-details, du-tilt-card, du-rolling-number, filtro #liquidModalGoo y control --motion-scale respetando prefers-reduced-motion.',
      },
      {
        category: 'engineering',
        categoryLabel: 'Ingeniería',
        title: 'Cascada limpia junto a Tailwind v4 y Chessground',
        detail:
          'Encapsulamiento de CSS base de Chessground en @layer base para garantizar que los tableros y coordenadas de esquina jamás se sobrescriban.',
      },
    ],
    technicalNotes: [
      'Eliminación de devand-ui/reset.css dentro de apps/web para convivencia limpia con Tailwind Preflight.',
      'Limpieza garantizada con onCleanup() en cada helper JS de devand-ui montado en SolidJS.',
    ],
  },
  {
    version: 'v0.1.0',
    date: '2026-12-29',
    headline: 'Núcleo Blood, Triple Motor y Electrobun MVP',
    summary:
      'Primera versión funcional local-first para PC Windows con núcleo compilado en Blood, tres motores de IA en simultáneo, DuckDB sobre Parquet y escáner ONNX de libros PDF.',
    entries: [
      {
        category: 'engineering',
        categoryLabel: 'Ingeniería',
        title: 'Núcleo de dominio en Blood v0.0.26',
        detail:
          'Binario nativo Windows escaque-blood.exe en modo demonio NDJSON con latencia menor a 1 ms para FEN, notación ES/EN, Zobrist 64 bits, métricas de precisión y coach determinista.',
      },
      {
        category: 'features',
        categoryLabel: 'Funciones',
        title: 'Triple Motor IA sobre WebSocket en paralelo',
        detail:
          'Stockfish 19 NNUE en CPU AVX2, Leela Chess Zero v0.32.1 DirectML en GPU (con respaldo CPU-DNNL) y Maia-3 Chessformer ONNX (5m, 23m, 79m) para predicción humana por banda de Elo.',
      },
      {
        category: 'features',
        categoryLabel: 'Funciones',
        title: 'DuckDB Parquet, Escáner PDF ONNX y 10 módulos de estudio',
        detail:
          '50,000 problemas reales de Lichess y 3,865 aperturas ECO en Apache Parquet, lector PDF con modelo_cnn.onnx (99.66% de precisión), método Woodpecker, FSRS v6, 32 finales con Syzygy y 13 partidas clásicas.',
      },
    ],
    technicalNotes: [
      '19/19 pruebas nativas aprobadas en core/escaque-blood mediante tools/blood/blood.cmd test.',
      'Interfaz en SolidJS 1.9 sin Virtual DOM y ventana nativa Electrobun 2.0.8.',
    ],
  },
];

export const PRODUCT_CAPTURES: readonly ProductCapture[] = [
  {
    id: 'analysis-triple-engine',
    src: '/media/captures/analysis-triple-engine.png',
    alt: 'Laboratorio multi-pestaña de DevandChess con tablero Hielo Azul, Stockfish 19, Lc0 DirectML GPU y Radar humano Maia-3',
    title: 'Laboratorio multi-pestaña y Triple Motor',
    caption: 'Stockfish 19, Lc0 DirectML en GPU y Maia-3 corriendo en paralelo junto al tablero Hielo Azul.',
  },
  {
    id: 'analysis-explorer-nag',
    src: '/media/captures/analysis-explorer-nag.png',
    alt: 'Explorador de aperturas Maestros embebido en DevandChess con barras Blancas, Tablas y Negras, símbolos NAG y barra de comentarios',
    title: 'Explorador embebido, NAGs y comentarios',
    caption:
      'Barras proporcionales de resultados, Elo promedio, partidas notables y anotaciones exportables a PGN.',
  },
  {
    id: 'board-studio',
    src: '/media/captures/board-studio.png',
    alt: 'Estudio de tablero y piezas de DevandChess mostrando los 7 sets de piezas SVG offline y los 10 tableros curados',
    title: 'Estudio de 7 sets SVG y 10 tableros',
    caption:
      'Vista previa interactiva con cambio instantáneo de piezas, superficies, coordenadas y velocidad de movimiento.',
  },
  {
    id: 'live-broadcasts',
    src: '/media/captures/live-broadcasts.png',
    alt: 'Módulo de Torneos en Vivo de DevandChess con rondas FIDE y botón para analizar partidas en nueva pestaña',
    title: 'Torneos GM y FIDE en vivo',
    caption:
      'Seguimiento de rondas oficiales con vista previa del tablero y apertura directa en una pestaña de análisis.',
  },
];
