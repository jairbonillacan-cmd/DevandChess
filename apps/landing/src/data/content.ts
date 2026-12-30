import type { ResolvedScheme, ThemeId } from 'devand-ui';

export type Lang = 'en' | 'es';
export type BoardCategory = 'all' | 'classic' | 'wood' | 'modern' | 'soft';

export interface LocalizedText {
  en: string;
  es: string;
}

export interface BoardThemeSpec {
  id: string;
  label: LocalizedText;
  shortLabel: LocalizedText;
  light: string;
  dark: string;
  category: Exclude<BoardCategory, 'all'>;
}

export interface PieceSetSpec {
  id: string;
  label: string;
}

export interface CuratedPresetSpec {
  id: string;
  label: LocalizedText;
  boardId: string;
  pieceSetId: string;
  uiTheme: ThemeId;
  scheme: ResolvedScheme;
}

export interface CuratedPosition {
  id: string;
  label: LocalizedText;
  eco: LocalizedText;
  fen: string;
  lastMove: [string, string];
  evalLabel: string;
  bestMove: LocalizedText;
}

export interface ExplorerMoveRow {
  san: LocalizedText;
  games: string;
  whitePct: number;
  drawPct: number;
  blackPct: number;
  avgElo: number;
}

export interface QuickStartStep {
  id: string;
  label: LocalizedText;
  command: string;
}

export interface ProductCapture {
  id: string;
  srcDark: string;
  srcDarkWebp: string;
  srcLight: string;
  srcLightWebp: string;
  alt: LocalizedText;
  title: LocalizedText;
  caption: LocalizedText;
}

export interface SpecRow {
  label: LocalizedText;
  value: LocalizedText;
}

export interface TrainingItem {
  title: LocalizedText;
  meta: LocalizedText;
  detail: LocalizedText;
}

export const GITHUB_REPO_URL = 'https://github.com/jairbonillacan-cmd/DevandChess';
export const GITHUB_LICENSE_URL = 'https://github.com/jairbonillacan-cmd/DevandChess/blob/main/LICENSE';
export const LIVE_SITE_URL = 'https://chess.devand.net';
export const ALPHA_VERSION = 'v0.1.0-alpha';

export const HERO_CAPTURE = {
  srcDark: '/media/captures/analysis-triple-engine.png',
  srcDarkWebp: '/media/captures/analysis-triple-engine.webp',
  srcLight: '/media/captures/analysis-triple-engine-light.png',
  srcLightWebp: '/media/captures/analysis-triple-engine-light.webp',
  alt: {
    en: 'DevandChess desktop analysis workspace showing multi-tab games, Stockfish 19, Lc0, and Maia-3 side by side',
    es: 'Estudio de análisis de DevandChess mostrando partidas en pestañas, Stockfish 19, Lc0 y Maia-3 en paralelo',
  },
} as const;

export const BOARD_THEMES: readonly BoardThemeSpec[] = [
  {
    id: 'hielo',
    label: { en: 'Nordic Ice', es: 'Hielo Azul' },
    shortLabel: { en: 'Ice', es: 'Hielo' },
    light: '#dee3e6',
    dark: '#8ca2ad',
    category: 'modern',
  },
  {
    id: 'oliva',
    label: { en: 'Tournament Olive', es: 'Oliva Torneo' },
    shortLabel: { en: 'Olive', es: 'Oliva' },
    light: '#eeeed2',
    dark: '#769656',
    category: 'classic',
  },
  {
    id: 'cerezo',
    label: { en: 'Classic Cherry', es: 'Cerezo Clásico' },
    shortLabel: { en: 'Cherry', es: 'Cerezo' },
    light: '#f0d9b5',
    dark: '#b58863',
    category: 'wood',
  },
  {
    id: 'nogal',
    label: { en: 'Warm Walnut', es: 'Nogal' },
    shortLabel: { en: 'Walnut', es: 'Nogal' },
    light: '#e6d5b8',
    dark: '#8c6239',
    category: 'wood',
  },
  {
    id: 'esmeralda',
    label: { en: 'Club Emerald', es: 'Esmeralda' },
    shortLabel: { en: 'Emerald', es: 'Esmeralda' },
    light: '#e4e8d8',
    dark: '#56775a',
    category: 'classic',
  },
  {
    id: 'lino',
    label: { en: 'Editorial Linen', es: 'Lino Editorial' },
    shortLabel: { en: 'Linen', es: 'Lino' },
    light: '#f4efe6',
    dark: '#a89f91',
    category: 'soft',
  },
  {
    id: 'indigo',
    label: { en: 'Midnight Indigo', es: 'Índigo' },
    shortLabel: { en: 'Indigo', es: 'Índigo' },
    light: '#dbe4f0',
    dark: '#4c648c',
    category: 'modern',
  },
  {
    id: 'obsidiana',
    label: { en: 'Obsidian', es: 'Obsidiana' },
    shortLabel: { en: 'Obsidian', es: 'Obsidiana' },
    light: '#5c6372',
    dark: '#272b35',
    category: 'modern',
  },
  {
    id: 'piedra',
    label: { en: 'Basalt Stone', es: 'Piedra' },
    shortLabel: { en: 'Stone', es: 'Piedra' },
    light: '#d8d3c8',
    dark: '#6e747d',
    category: 'soft',
  },
  {
    id: 'pizarra',
    label: { en: 'Cool Slate', es: 'Pizarra' },
    shortLabel: { en: 'Slate', es: 'Pizarra' },
    light: '#cfd7de',
    dark: '#536577',
    category: 'modern',
  },
  {
    id: 'marmol',
    label: { en: 'Mineral Marble', es: 'Mármol' },
    shortLabel: { en: 'Marble', es: 'Mármol' },
    light: '#eceae4',
    dark: '#8f8b82',
    category: 'soft',
  },
  {
    id: 'caoba',
    label: { en: 'Royal Rosewood', es: 'Caoba' },
    shortLabel: { en: 'Rosewood', es: 'Caoba' },
    light: '#ebd7c5',
    dark: '#8c4a3c',
    category: 'wood',
  },
  {
    id: 'grafito',
    label: { en: 'Minimal Graphite', es: 'Grafito' },
    shortLabel: { en: 'Graphite', es: 'Grafito' },
    light: '#d8dadf',
    dark: '#5d626e',
    category: 'modern',
  },
  {
    id: 'oceano',
    label: { en: 'Deep Ocean', es: 'Océano' },
    shortLabel: { en: 'Ocean', es: 'Océano' },
    light: '#d9ebf2',
    dark: '#3e748d',
    category: 'classic',
  },
  {
    id: 'cobre',
    label: { en: 'Warm Copper', es: 'Cobre' },
    shortLabel: { en: 'Copper', es: 'Cobre' },
    light: '#e8d7c5',
    dark: '#9b6241',
    category: 'wood',
  },
  {
    id: 'bosque',
    label: { en: 'Deep Forest', es: 'Bosque' },
    shortLabel: { en: 'Forest', es: 'Bosque' },
    light: '#d6dfd2',
    dark: '#3e5e46',
    category: 'classic',
  },
  {
    id: 'arena',
    label: { en: 'Warm Sand', es: 'Arena' },
    shortLabel: { en: 'Sand', es: 'Arena' },
    light: '#f0e4cc',
    dark: '#b89668',
    category: 'soft',
  },
  {
    id: 'terracota',
    label: { en: 'Terracotta', es: 'Terracota' },
    shortLabel: { en: 'Terracotta', es: 'Terracota' },
    light: '#f2dfd3',
    dark: '#b86c52',
    category: 'soft',
  },
];

export const PIECE_SETS: readonly PieceSetSpec[] = [
  { id: 'cburnett', label: 'Cburnett' },
  { id: 'merida', label: 'Mérida' },
  { id: 'cardinal', label: 'Cardinal' },
  { id: 'fresca', label: 'Fresca' },
  { id: 'tatiana', label: 'Tatiana' },
  { id: 'alpha', label: 'Alpha' },
  { id: 'staunty', label: 'Staunty' },
  { id: 'california', label: 'California' },
  { id: 'maestro', label: 'Maestro' },
  { id: 'neo', label: 'Neo' },
  { id: 'governor', label: 'Governor' },
  { id: 'dubrovny', label: 'Dubrovny' },
  { id: 'kosal', label: 'Kosal' },
  { id: 'companion', label: 'Companion' },
];

export const CURATED_PRESETS: readonly CuratedPresetSpec[] = [
  {
    id: 'nordic-ice',
    label: { en: 'Nordic Ice', es: 'Hielo Nórdico' },
    boardId: 'hielo',
    pieceSetId: 'cburnett',
    uiTheme: 'obsidian',
    scheme: 'dark',
  },
  {
    id: 'tournament-classic',
    label: { en: 'Tournament Classic', es: 'Clásico de Torneo' },
    boardId: 'oliva',
    pieceSetId: 'cardinal',
    uiTheme: 'emerald',
    scheme: 'dark',
  },
  {
    id: 'warm-walnut',
    label: { en: 'Warm Walnut', es: 'Nogal Cálido' },
    boardId: 'cerezo',
    pieceSetId: 'merida',
    uiTheme: 'amber',
    scheme: 'light',
  },
  {
    id: 'midnight-studio',
    label: { en: 'Midnight Studio', es: 'Estudio Nocturno' },
    boardId: 'obsidiana',
    pieceSetId: 'maestro',
    uiTheme: 'slate',
    scheme: 'dark',
  },
  {
    id: 'editorial-linen',
    label: { en: 'Editorial Linen', es: 'Lino Editorial' },
    boardId: 'lino',
    pieceSetId: 'fresca',
    uiTheme: 'mocha',
    scheme: 'light',
  },
  {
    id: 'royal-indigo',
    label: { en: 'Royal Indigo', es: 'Índigo Real' },
    boardId: 'indigo',
    pieceSetId: 'tatiana',
    uiTheme: 'cobalt',
    scheme: 'dark',
  },
];

export const CURATED_POSITIONS: readonly CuratedPosition[] = [
  {
    id: 'italian',
    label: { en: 'Italian Game', es: 'Apertura Italiana' },
    eco: { en: 'C50 · Giuoco Piano', es: 'C50 · Giuoco Piano' },
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    lastMove: ['f8', 'c5'],
    evalLabel: '+0.24',
    bestMove: { en: '4. c3 Nf6', es: '4. c3 Cf6' },
  },
  {
    id: 'najdorf',
    label: { en: 'Sicilian Najdorf', es: 'Siciliana Najdorf' },
    eco: { en: 'B90 · Najdorf Variation', es: 'B90 · Variante Najdorf' },
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    lastMove: ['a7', 'a6'],
    evalLabel: '+0.31',
    bestMove: { en: '6. Be3 e5', es: '6. Ae3 e5' },
  },
  {
    id: 'lucena',
    label: { en: 'Lucena Endgame', es: 'Final de Lucena' },
    eco: { en: 'Rook Endgame', es: 'Final de Torres' },
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    lastMove: ['a1', 'a2'],
    evalLabel: '+5.80',
    bestMove: { en: '1. Rd1+ Ke7', es: '1. Td1+ Re7' },
  },
];

export const EXPLORER_PREVIEW_MOVES: readonly ExplorerMoveRow[] = [
  {
    san: { en: '4. c3', es: '4. c3' },
    games: '68,420',
    whitePct: 37,
    drawPct: 31,
    blackPct: 32,
    avgElo: 2492,
  },
  {
    san: { en: '4. O-O', es: '4. O-O' },
    games: '29,110',
    whitePct: 35,
    drawPct: 34,
    blackPct: 31,
    avgElo: 2514,
  },
  {
    san: { en: '4. d3', es: '4. d3' },
    games: '42,950',
    whitePct: 36,
    drawPct: 33,
    blackPct: 31,
    avgElo: 2536,
  },
  {
    san: { en: '4. b4', es: '4. b4' },
    games: '11,285',
    whitePct: 41,
    drawPct: 24,
    blackPct: 35,
    avgElo: 2418,
  },
];

export const NAG_SYMBOLS = ['!', '?', '!!', '??', '!?', '?!'] as const;

export const TRAINING_RHYTHM: readonly TrainingItem[] = [
  {
    title: { en: '50,000 local tactical puzzles', es: '50,000 problemas tácticos locales' },
    meta: { en: 'DuckDB Parquet', es: 'DuckDB Parquet' },
    detail: {
      en: 'Filter by rating band and tactical motif offline with instant query times.',
      es: 'Filtra por banda de Elo y motivo táctico sin conexión con consultas inmediatas.',
    },
  },
  {
    title: { en: 'Woodpecker cycles & FSRS review', es: 'Ciclos Woodpecker y repaso FSRS' },
    meta: { en: 'Spaced repetition', es: 'Repetición espaciada' },
    detail: {
      en: 'Turn mistakes from your own games into spaced-repetition drills scheduled by recall difficulty.',
      es: 'Convierte errores de tus propias partidas en ejercicios programados por dificultad de recuerdo.',
    },
  },
  {
    title: { en: '32 essential endgames', es: '32 finales esenciales' },
    meta: { en: 'Guided technique', es: 'Técnica guiada' },
    detail: {
      en: 'Practice Lucena, Philidor, opposition, and rook endings against tablebase-aware feedback.',
      es: 'Practica Lucena, Philidor, oposición y finales de torres con retroalimentación precisa.',
    },
  },
  {
    title: { en: 'Human-calibrated sparring', es: 'Sparring calibrado por nivel' },
    meta: { en: 'Maia-3 · 600–2600 Elo', es: 'Maia-3 · 600–2600 Elo' },
    detail: {
      en: 'Play training games that feel like real club opponents with an optional blunder-check coach.',
      es: 'Juega partidas que se sienten como rivales reales de club con entrenador anti-blunder opcional.',
    },
  },
];

export const ARCHITECTURE_SPECS: readonly SpecRow[] = [
  {
    label: { en: 'Desktop shell', es: 'Aplicación de escritorio' },
    value: {
      en: 'Native Windows (WebView2 via Electrobun)',
      es: 'Nativa en Windows (WebView2 con Electrobun)',
    },
  },
  {
    label: { en: 'Analysis engines', es: 'Motores de análisis' },
    value: {
      en: 'Stockfish 19, Lc0 DirectML GPU, Maia-3 ONNX',
      es: 'Stockfish 19, Lc0 DirectML GPU y Maia-3 ONNX',
    },
  },
  {
    label: { en: 'Local storage', es: 'Almacenamiento local' },
    value: { en: 'SQLite WAL + DuckDB over Apache Parquet', es: 'SQLite WAL + DuckDB sobre Apache Parquet' },
  },
  {
    label: { en: 'PDF book scanner', es: 'Escáner de libros PDF' },
    value: {
      en: 'Offline ONNX diagram recognition to FEN',
      es: 'Reconocimiento offline ONNX de diagramas a FEN',
    },
  },
  {
    label: { en: 'Live broadcasts', es: 'Torneos en vivo' },
    value: {
      en: 'Lichess tournament rounds opened into analysis tabs',
      es: 'Rondas oficiales abiertas directo en pestañas de análisis',
    },
  },
  {
    label: { en: 'Telemetry & account', es: 'Telemetría y cuenta' },
    value: {
      en: 'None. Local files, open source under MIT',
      es: 'Ninguna. Archivos locales, código abierto bajo licencia MIT',
    },
  },
];

export const PRODUCT_CAPTURES: readonly ProductCapture[] = [
  {
    id: 'analysis',
    srcDark: '/media/captures/analysis-explorer-nag.png',
    srcDarkWebp: '/media/captures/analysis-explorer-nag.webp',
    srcLight: '/media/captures/analysis-explorer-nag-light.png',
    srcLightWebp: '/media/captures/analysis-explorer-nag-light.webp',
    alt: {
      en: 'DevandChess multi-tab analysis workspace with embedded opening explorer and NAG annotations',
      es: 'Estudio multi-pestaña de DevandChess con explorador de aperturas embebido y anotaciones NAG',
    },
    title: { en: 'Multi-tab analysis & opening explorer', es: 'Análisis multi-pestaña y explorador' },
    caption: {
      en: 'Compare engines, browse Masters and Lichess frequencies, and annotate variations with exportable NAG symbols.',
      es: 'Compara motores, consulta frecuencias de Maestros y Lichess y anota variantes con símbolos NAG exportables.',
    },
  },
  {
    id: 'customize',
    srcDark: '/media/captures/board-studio.png',
    srcDarkWebp: '/media/captures/board-studio.webp',
    srcLight: '/media/captures/board-studio-light.png',
    srcLightWebp: '/media/captures/board-studio-light.webp',
    alt: {
      en: 'DevandChess board and piece customization studio with curated presets and offline SVG sets',
      es: 'Estudio de personalización de tableros y piezas de DevandChess con conjuntos curados y SVG locales',
    },
    title: { en: 'Effortless board & piece studio', es: 'Estudio de tableros y piezas' },
    caption: {
      en: 'Switch among 6 one-click looks, 18 calibrated boards, 14 offline SVG piece sets, and 19 light and dark themes.',
      es: 'Alterna entre 6 conjuntos de un clic, 18 tableros calibrados, 14 sets SVG locales y 19 temas claro y oscuro.',
    },
  },
];

export const QUICK_START_STEPS: readonly QuickStartStep[] = [
  {
    id: 'clone',
    label: { en: '1. Clone the repository', es: '1. Clonar el repositorio' },
    command: 'git clone https://github.com/jairbonillacan-cmd/DevandChess.git\nSet-Location DevandChess',
  },
  {
    id: 'setup',
    label: {
      en: '2. Install dependencies, local engines, and build',
      es: '2. Instalar dependencias, motores locales y compilar',
    },
    command: 'bun install\n.\\scripts\\setup-engines.ps1\nbun run build',
  },
  {
    id: 'run',
    label: { en: '3. Launch DevandChess on Windows', es: '3. Abrir DevandChess en Windows' },
    command: '.\\scripts\\launch\\DevandChess.ps1',
  },
];

export interface CopyBundle {
  metaTitle: string;
  metaDescription: string;
  skipToContent: string;
  nav: {
    ariaLabel: string;
    features: string;
    customize: string;
    changelog: string;
    alphaBadge: string;
    themeButtonLabel: string;
    themePopoverTitle: string;
    schemeDark: string;
    schemeLight: string;
    schemeSystem: string;
    switchToLight: string;
    switchToDark: string;
    githubLabel: string;
    langLabel: string;
  };
  hero: {
    releaseMeta: string;
    title: string;
    lead: string;
    primaryCta: string;
    secondaryCta: string;
    splitToggleLabel: string;
    splitSetup: string;
    splitSource: string;
    splitChangelog: string;
    windowCaption: string;
  };
  customizer: {
    title: string;
    desc: string;
    presetsLabel: string;
    presetsHint: string;
    boardsLabel: string;
    piecesLabel: string;
    positionLabel: string;
    coordsLabel: string;
    flipLabel: string;
    bestPrefix: string;
    selectedSquare: (sq: string) => string;
    clickSquareHint: string;
    categories: Record<BoardCategory, string>;
  };
  chapters: {
    sectionTitle: string;
    sectionDesc: string;
    c1Title: string;
    c1Body: string;
    c1Points: Array<{ lead: string; text: string }>;
    c1Tabs: [string, string, string];
    c1ExplorerTitle: string;
    c1GamesCount: string;
    c1NagPrefix: string;
    c2Title: string;
    c2Body: string;
    c2Points: Array<{ lead: string; text: string }>;
    c3Title: string;
    c3Body: string;
    c3Points: Array<{ lead: string; text: string }>;
  };
  preview: {
    title: string;
    desc: string;
  };
  changelog: {
    title: string;
    desc: string;
    currentHeading: string;
    currentMeta: string;
    currentSummary: string;
    currentItems: string[];
    roadmapHeading: string;
    roadmapMeta: string;
    roadmapSummary: string;
    roadmapItems: Array<{ title: string; detail: string }>;
  };
  modal: {
    title: string;
    subtitle: string;
    requirementsLabel: string;
    requirementsText: string;
    copy: string;
    copied: string;
    copyFailed: string;
    copyToast: string;
    viewSource: string;
    close: string;
    closeAria: string;
  };
  footer: {
    status: string;
    license: string;
    github: string;
    changelog: string;
    install: string;
  };
  toasts: {
    themeApplied: (label: string) => string;
    presetApplied: (label: string) => string;
  };
}

export const COPY: Record<Lang, CopyBundle> = {
  en: {
    metaTitle: 'DevandChess · Local-first chess studio (Early Alpha)',
    metaDescription:
      'A calm, local-first chess analysis and training studio for Windows. Analyze with Stockfish 19, Lc0, and Maia-3 side by side, customize your board offline, and keep every game on your machine.',
    skipToContent: 'Skip to content',
    nav: {
      ariaLabel: 'Primary navigation',
      features: 'Features',
      customize: 'Customize',
      changelog: 'Changelog',
      alphaBadge: 'alpha',
      themeButtonLabel: 'Switch among 19 color themes',
      themePopoverTitle: '19 color palettes',
      schemeDark: 'Dark',
      schemeLight: 'Light',
      schemeSystem: 'System',
      switchToLight: 'Switch to light mode',
      switchToDark: 'Switch to dark mode',
      githubLabel: 'GitHub',
      langLabel: 'Interface language',
    },
    hero: {
      releaseMeta: `Early Alpha · ${ALPHA_VERSION} · Windows`,
      title: 'A calm, local-first chess studio.',
      lead: 'Analyze with Stockfish 19, Lc0, and Maia-3 side by side, customize your board offline, and keep every game on your own machine.',
      primaryCta: 'Try the Alpha',
      secondaryCta: 'View on GitHub',
      splitToggleLabel: 'More install options',
      splitSetup: 'Setup guide (Windows PowerShell)',
      splitSource: 'Source code on GitHub',
      splitChangelog: 'Read Alpha Changelog',
      windowCaption: `DevandChess · ${ALPHA_VERSION}`,
    },
    customizer: {
      title: 'Your board, your rules.',
      desc: 'Start with a curated look or combine 18 calibrated board surfaces with 14 offline SVG piece sets. Every palette adapts cleanly to Light and Dark mode.',
      presetsLabel: 'One-click presets',
      presetsHint: 'Sets board, pieces, and page palette together',
      boardsLabel: '18 board themes',
      piecesLabel: '14 offline SVG piece sets',
      positionLabel: 'Sample position',
      coordsLabel: 'Coordinates',
      flipLabel: 'Flip board',
      bestPrefix: 'Best',
      selectedSquare: (sq) => `Selected ${sq}`,
      clickSquareHint: 'Click any square to highlight',
      categories: {
        all: 'All',
        classic: 'Classic',
        wood: 'Wood',
        modern: 'Modern',
        soft: 'Soft',
      },
    },
    chapters: {
      sectionTitle: 'Built for quiet, focused chess work.',
      sectionDesc:
        'Everything lives in one local desktop workspace without browser tabs, cloud accounts, or noisy overlays.',
      c1Title: 'Deep analysis without the clutter',
      c1Body:
        'Open multiple lines or games in persistent tabs and inspect tactical calculation, GPU positional evaluation, and human move likelihood on the same board.',
      c1Points: [
        {
          lead: 'Three engines side by side.',
          text: 'Stockfish 19 for exact tactics, Lc0 DirectML for positional ideas, and Maia-3 for realistic human responses.',
        },
        {
          lead: 'Embedded Masters & Lichess explorer.',
          text: 'Read move frequencies, Win/Draw/Loss bars, and average ratings without leaving your analysis board.',
        },
        {
          lead: 'Clean PGN & NAG annotations.',
          text: 'Import PGN or FEN, set up custom positions, attach NAG glyphs and comments, and copy clean PGN back out.',
        },
      ],
      c1Tabs: ['Italian · C50', 'Torre vs. Lasker', 'Quick review'],
      c1ExplorerTitle: 'Masters Explorer · C50 Giuoco Piano',
      c1GamesCount: '151,765 games',
      c1NagPrefix: 'Annotation',
      c2Title: 'Deliberate offline training',
      c2Body:
        'Practice tactics, spaced repetition, endgames, and human-like sparring straight from local datasets on your own disk.',
      c2Points: [
        {
          lead: 'Instant local puzzle filtering.',
          text: '50,000 puzzles stored in Apache Parquet and queried locally through DuckDB in milliseconds.',
        },
        {
          lead: 'Woodpecker & FSRS workflows.',
          text: 'Run timed pattern cycles and review mistakes from your own games with spaced-repetition scheduling.',
        },
        {
          lead: 'Endgames & calibrated sparring.',
          text: 'Drill 32 essential endings or play full games against Maia-3 across club to master bands.',
        },
      ],
      c3Title: 'Private, native, and open source',
      c3Body:
        'Designed as a native Windows desktop shell around local files, offline neural models, and transparent open-source tooling.',
      c3Points: [
        {
          lead: 'Native Windows shell.',
          text: 'Runs in an Edge WebView2 desktop window via Electrobun with fast startup and low memory overhead.',
        },
        {
          lead: 'Offline PDF diagram scanner.',
          text: 'Crop diagrams from chess books or paste screenshots to convert them into FEN locally using ONNX.',
        },
        {
          lead: 'Live tournament broadcasts.',
          text: 'Follow official tournament rounds and send any game straight into a new analysis tab in one click.',
        },
      ],
    },
    preview: {
      title: 'Inside the Early Alpha.',
      desc: 'Unedited captures from the Windows desktop app running locally.',
    },
    changelog: {
      title: 'Early Alpha & what comes next.',
      desc: 'DevandChess is under active early development. Here is what works today and what we are building next.',
      currentHeading: ALPHA_VERSION,
      currentMeta: 'Current Early Alpha',
      currentSummary:
        'The first public alpha focuses on core local analysis, offline training, and effortless board customization on Windows.',
      currentItems: [
        'Multi-tab analysis studio with Stockfish 19, Lc0 DirectML GPU, and Maia-3 side by side',
        'Embedded Masters and Lichess opening explorer, NAG glyphs, comments, and board setup dialog',
        '14 offline SVG piece sets, 18 calibrated board themes, 6 one-click presets, and 19 Light/Dark UI palettes',
        '50,000 local puzzles via DuckDB Parquet, Woodpecker cycles, FSRS review, and 32 essential endgames',
        'Offline ONNX PDF diagram scanner and live tournament broadcasts into analysis tabs',
        'Bilingual English and Spanish interface across the desktop app and website',
      ],
      roadmapHeading: 'On the Alpha Roadmap',
      roadmapMeta: 'Planned next',
      roadmapSummary: 'Priorities shaped by day-to-day testing before moving toward a beta release.',
      roadmapItems: [
        {
          title: 'Pre-built Windows installers',
          detail: 'Signed standalone installer builds and smooth in-app updates so no CLI setup is required.',
        },
        {
          title: 'macOS and Linux support',
          detail:
            'Native desktop packaging and local engine setup scripts for Apple Silicon and Linux desktops.',
        },
        {
          title: 'Deeper PGN repertoire workflows',
          detail: 'Multi-chapter repertoire import, repertoire gap checks, and richer study export options.',
        },
        {
          title: 'Community feedback & stability',
          detail:
            'Issue triage, engine edge-case hardening, and workflow refinements guided by early testers.',
        },
      ],
    },
    modal: {
      title: `Try DevandChess (${ALPHA_VERSION})`,
      subtitle:
        'DevandChess is currently in Early Alpha. Pre-built installers are coming soon; for now, build and launch locally from source.',
      requirementsLabel: 'Requirements',
      requirementsText:
        'Windows 10 or 11 (64-bit), Git, and Bun. Commands below work in standard Windows PowerShell.',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Failed',
      copyToast: 'PowerShell command copied',
      viewSource: 'View source on GitHub',
      close: 'Close',
      closeAria: 'Close install dialog',
    },
    footer: {
      status: `Early Alpha (${ALPHA_VERSION})`,
      license: 'MIT License',
      github: 'GitHub',
      changelog: 'Changelog',
      install: 'Install',
    },
    toasts: {
      themeApplied: (label) => `${label} palette applied`,
      presetApplied: (label) => `${label} preset applied`,
    },
  },
  es: {
    metaTitle: 'DevandChess · Estudio de ajedrez local (Alpha temprana)',
    metaDescription:
      'Un estudio de ajedrez local y sereno para Windows. Analiza en paralelo con Stockfish 19, Lc0 y Maia-3, personaliza tu tablero sin conexión y conserva cada partida en tu equipo.',
    skipToContent: 'Saltar al contenido',
    nav: {
      ariaLabel: 'Navegación principal',
      features: 'Funciones',
      customize: 'Personalizar',
      changelog: 'Cambios',
      alphaBadge: 'alpha',
      themeButtonLabel: 'Cambiar entre 19 paletas de color',
      themePopoverTitle: '19 paletas de color',
      schemeDark: 'Oscuro',
      schemeLight: 'Claro',
      schemeSystem: 'Sistema',
      switchToLight: 'Cambiar a modo claro',
      switchToDark: 'Cambiar a modo oscuro',
      githubLabel: 'GitHub',
      langLabel: 'Idioma de la interfaz',
    },
    hero: {
      releaseMeta: `Alpha temprana · ${ALPHA_VERSION} · Windows`,
      title: 'Un estudio de ajedrez local y sereno.',
      lead: 'Analiza en paralelo con Stockfish 19, Lc0 y Maia-3, personaliza tu tablero sin conexión y conserva cada partida en tu equipo.',
      primaryCta: 'Probar la Alpha',
      secondaryCta: 'Ver en GitHub',
      splitToggleLabel: 'Más opciones de instalación',
      splitSetup: 'Guía de instalación (PowerShell)',
      splitSource: 'Código fuente en GitHub',
      splitChangelog: 'Ver cambios de la Alpha',
      windowCaption: `DevandChess · ${ALPHA_VERSION}`,
    },
    customizer: {
      title: 'Tu tablero, tus reglas.',
      desc: 'Elige un conjunto curado o combina 18 superficies de tablero con 14 sets de piezas SVG locales. Cada paleta se adapta con limpieza al modo Claro y Oscuro.',
      presetsLabel: 'Conjuntos de un clic',
      presetsHint: 'Ajusta tablero, piezas y paleta del sitio al mismo tiempo',
      boardsLabel: '18 temas de tablero',
      piecesLabel: '14 sets de piezas SVG locales',
      positionLabel: 'Posición de ejemplo',
      coordsLabel: 'Coordenadas',
      flipLabel: 'Voltear tablero',
      bestPrefix: 'Mejor',
      selectedSquare: (sq) => `Casilla ${sq}`,
      clickSquareHint: 'Haz clic en una casilla para marcarla',
      categories: {
        all: 'Todos',
        classic: 'Clásico',
        wood: 'Madera',
        modern: 'Moderno',
        soft: 'Suave',
      },
    },
    chapters: {
      sectionTitle: 'Pensado para estudiar sin distracciones.',
      sectionDesc:
        'Todo vive en un solo espacio de escritorio local, sin pestañas de navegador, cuentas en la nube ni paneles saturados.',
      c1Title: 'Análisis profundo sin ruido',
      c1Body:
        'Abre varias líneas o partidas en pestañas persistentes y compara cálculo táctico, evaluación posicional en GPU y probabilidad humana sobre el mismo tablero.',
      c1Points: [
        {
          lead: 'Tres motores en paralelo.',
          text: 'Stockfish 19 para táctica exacta, Lc0 DirectML para comprensión posicional y Maia-3 para respuestas humanas reales.',
        },
        {
          lead: 'Explorador de Maestros y Lichess embebido.',
          text: 'Consulta frecuencias, barras de Blancas/Tablas/Negras y Elo promedio sin salir del tablero de análisis.',
        },
        {
          lead: 'Anotaciones PGN y símbolos NAG.',
          text: 'Importa PGN o FEN, edita posiciones, agrega glifos NAG y comentarios y copia el PGN limpio en un clic.',
        },
      ],
      c1Tabs: ['Italiana · C50', 'Torre vs. Lasker', 'Revisión rápida'],
      c1ExplorerTitle: 'Explorador Maestros · C50 Giuoco Piano',
      c1GamesCount: '151,765 partidas',
      c1NagPrefix: 'Anotación',
      c2Title: 'Entrenamiento deliberado sin conexión',
      c2Body:
        'Entrena táctica, repetición espaciada, finales y sparring de estilo humano directamente desde bases locales en tu disco.',
      c2Points: [
        {
          lead: 'Filtrado táctico instantáneo.',
          text: '50,000 problemas guardados en Apache Parquet y consultados localmente con DuckDB en milisegundos.',
        },
        {
          lead: 'Ciclos Woodpecker y repaso FSRS.',
          text: 'Repite bloques de patrones y repasa errores de tus propias partidas con intervalos adaptativos.',
        },
        {
          lead: 'Finales y sparring calibrado.',
          text: 'Practica 32 finales esenciales o juega partidas completas contra Maia-3 desde nivel de club hasta maestro.',
        },
      ],
      c3Title: 'Privado, nativo y de código abierto',
      c3Body:
        'Construido como aplicación nativa de escritorio para Windows sobre archivos locales, modelos neuronales offline y código transparente.',
      c3Points: [
        {
          lead: 'Ventana nativa en Windows.',
          text: 'Corre sobre Edge WebView2 mediante Electrobun con arranque rápido y bajo consumo de memoria.',
        },
        {
          lead: 'Escáner de diagramas PDF offline.',
          text: 'Recorta diagramas de libros de ajedrez o pega capturas para convertirlos a FEN localmente con ONNX.',
        },
        {
          lead: 'Torneos en vivo directo al análisis.',
          text: 'Sigue rondas oficiales y envía cualquier partida a una nueva pestaña de análisis con un clic.',
        },
      ],
    },
    preview: {
      title: 'Dentro de la Alpha temprana.',
      desc: 'Capturas sin editar de la aplicación de escritorio en Windows ejecutándose en local.',
    },
    changelog: {
      title: 'Alpha temprana y próximos pasos.',
      desc: 'DevandChess está en desarrollo temprano activo. Esto es lo que funciona hoy y lo que estamos construyendo.',
      currentHeading: ALPHA_VERSION,
      currentMeta: 'Alpha temprana actual',
      currentSummary:
        'La primera alpha pública se centra en el análisis local, el entrenamiento offline y una personalización de tablero sin fricción en Windows.',
      currentItems: [
        'Estudio de análisis multi-pestaña con Stockfish 19, Lc0 DirectML GPU y Maia-3 en paralelo',
        'Explorador embebido de Maestros y Lichess, símbolos NAG, comentarios y editor de posiciones',
        '14 sets de piezas SVG locales, 18 tableros calibrados, 6 conjuntos de un clic y 19 paletas Claro/Oscuro',
        '50,000 problemas locales con DuckDB Parquet, ciclos Woodpecker, repaso FSRS y 32 finales esenciales',
        'Escáner offline ONNX de diagramas PDF y torneos en vivo con apertura directa en pestañas de análisis',
        'Interfaz bilingüe en inglés y español en la aplicación de escritorio y el sitio web',
      ],
      roadmapHeading: 'En la hoja de ruta Alpha',
      roadmapMeta: 'Próximamente',
      roadmapSummary: 'Prioridades guiadas por pruebas reales antes de dar el paso hacia una versión beta.',
      roadmapItems: [
        {
          title: 'Instaladores precompilados para Windows',
          detail: 'Instaladores firmados y actualizaciones integradas sin necesidad de usar la terminal.',
        },
        {
          title: 'Soporte para macOS y Linux',
          detail: 'Empaquetado nativo de escritorio y scripts de motores locales para Apple Silicon y Linux.',
        },
        {
          title: 'Flujos avanzados de repertorios PGN',
          detail: 'Importación multi-capítulo, detección de huecos en el repertorio y exportación más rica.',
        },
        {
          title: 'Comentarios de la comunidad y estabilidad',
          detail: 'Corrección de casos borde con motores y pulido continuo junto a los primeros usuarios.',
        },
      ],
    },
    modal: {
      title: `Probar DevandChess (${ALPHA_VERSION})`,
      subtitle:
        'DevandChess está en Alpha temprana. Los instaladores llegarán pronto; por ahora puedes compilarlo y abrirlo localmente desde el código fuente.',
      requirementsLabel: 'Requisitos',
      requirementsText:
        'Windows 10 u 11 (64 bits), Git y Bun. Los comandos funcionan en Windows PowerShell estándar.',
      copy: 'Copiar',
      copied: 'Copiado',
      copyFailed: 'Error',
      copyToast: 'Comando de PowerShell copiado',
      viewSource: 'Ver código fuente en GitHub',
      close: 'Cerrar',
      closeAria: 'Cerrar diálogo de instalación',
    },
    footer: {
      status: `Alpha temprana (${ALPHA_VERSION})`,
      license: 'Licencia MIT',
      github: 'GitHub',
      changelog: 'Cambios',
      install: 'Instalar',
    },
    toasts: {
      themeApplied: (label) => `Paleta ${label} aplicada`,
      presetApplied: (label) => `Conjunto ${label} aplicado`,
    },
  },
};
