import type { ResolvedScheme, ThemeId } from 'devand-ui';

export type Lang = 'en' | 'es';
export type BoardCategory = 'all' | 'artisan' | 'classic' | 'wood' | 'modern' | 'soft';
export type HeroViewId = 'triple' | 'explorer' | 'broadcasts';
export type AnalysisTabId = 'italian' | 'torre' | 'najdorf';

export interface BoardThemeSpec {
  id: string;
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
  boardId: string;
  pieceSetId: string;
  uiTheme: ThemeId;
  scheme: ResolvedScheme;
}

export interface GuidedMove {
  readonly from: string;
  readonly to: string;
  readonly san: string;
  readonly evalLabel: string;
}

export interface ReplyMove {
  readonly from: string;
  readonly to: string;
  readonly san: string;
  readonly evalLabel: string;
}

export interface CuratedPosition {
  readonly id: string;
  readonly fen: string;
  readonly lastMove: readonly [string, string];
  readonly evalLabel: string;
  readonly mainline: readonly GuidedMove[];
  readonly replies: Readonly<Record<string, ReplyMove>>;
}

export interface HeroViewSpec {
  readonly id: HeroViewId;
  readonly srcDark: string;
  readonly srcDarkWebp: string;
  readonly srcLight: string;
  readonly srcLightWebp: string;
}

export interface ExplorerMoveRow {
  readonly san: string;
  readonly games: string;
  readonly whitePct: number;
  readonly drawPct: number;
  readonly blackPct: number;
  readonly avgElo: number;
}

export interface AnalysisEngineLine {
  readonly id: 'sf' | 'lc0' | 'maia';
  readonly name: string;
  readonly evalLabel: string;
  readonly pv: string;
}

export interface AnalysisTabSpec {
  readonly id: AnalysisTabId;
  readonly engines: readonly AnalysisEngineLine[];
  readonly explorerRows: readonly ExplorerMoveRow[];
  readonly defaultMove: string;
  readonly defaultNag: string;
}

export interface CopyBundle {
  metaTitle: string;
  metaDescription: string;
  skipToContent: string;
  nav: {
    ariaLabel: string;
    workbench: string;
    atelier: string;
    alpha: string;
    themeButtonLabel: string;
    themePopoverTitle: string;
    schemeDark: string;
    schemeLight: string;
    schemeSystem: string;
    switchToLight: string;
    switchToDark: string;
    langLabel: string;
  };
  hero: {
    title: string;
    lead: string;
    primaryCta: string;
    metaLinkPrefix: string;
    metaLinkText: string;
    splitToggleLabel: string;
    splitSetup: string;
    splitChangelog: string;
    viewSwitcherLabel: string;
  };
  customizer: {
    title: string;
    desc: string;
    tabsLabel: string;
    tabPresets: string;
    tabBoards: string;
    tabPieces: string;
    positionLabel: string;
    stepLabel: string;
    resetLabel: string;
    flipLabel: string;
    coordsLabel: string;
    playHint: string;
    selectedPieceHint: (sq: string, count: number) => string;
    lineComplete: string;
    categories: Record<BoardCategory, string>;
  };
  features: {
    sectionTitle: string;
    sectionDesc: string;
    analysisTitle: string;
    analysisBody: string;
    analysisPoints: readonly { lead: string; text: string }[];
    analysisTabsLabel: string;
    nagPrefix: string;
    trainingTitle: string;
    architectureTitle: string;
  };
  changelog: {
    title: string;
    desc: string;
    currentHeading: string;
    currentMeta: string;
    currentSummary: string;
    currentItems: readonly string[];
    roadmapHeading: string;
    roadmapMeta: string;
    roadmapSummary: string;
    roadmapItems: readonly { title: string; detail: string }[];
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
}

export interface LocaleData {
  heroViews: Record<HeroViewId, { label: string; caption: string; alt: string }>;
  boardLabels: Record<string, { label: string; shortLabel: string }>;
  presetLabels: Record<string, string>;
  positionMeta: Record<string, { label: string; eco: string }>;
  analysisTabMeta: Record<AnalysisTabId, { label: string; explorerTitle: string; gamesCount: string }>;
  trainingItems: readonly { title: string; meta: string; detail: string }[];
  architectureSpecs: readonly { label: string; value: string }[];
  quickStartComments: readonly [string, string, string];
  copy: CopyBundle;
}

export const GITHUB_REPO_URL = 'https://github.com/jairbonillacan-cmd/DevandChess';
export const GITHUB_LICENSE_URL = 'https://github.com/jairbonillacan-cmd/DevandChess/blob/main/LICENSE';
export const ALPHA_VERSION = 'v0.1.0-alpha';

export const HERO_VIEWS: readonly HeroViewSpec[] = [
  {
    id: 'triple',
    srcDark: '/media/captures/analysis-triple-engine.png',
    srcDarkWebp: '/media/captures/analysis-triple-engine.webp',
    srcLight: '/media/captures/analysis-triple-engine-light.png',
    srcLightWebp: '/media/captures/analysis-triple-engine-light.webp',
  },
  {
    id: 'explorer',
    srcDark: '/media/captures/analysis-explorer-nag.png',
    srcDarkWebp: '/media/captures/analysis-explorer-nag.webp',
    srcLight: '/media/captures/analysis-explorer-nag-light.png',
    srcLightWebp: '/media/captures/analysis-explorer-nag-light.webp',
  },
  {
    id: 'broadcasts',
    srcDark: '/media/captures/live-broadcasts.png',
    srcDarkWebp: '/media/captures/live-broadcasts.webp',
    srcLight: '/media/captures/live-broadcasts-light.png',
    srcLightWebp: '/media/captures/live-broadcasts-light.webp',
  },
];

const RAW_BOARDS: readonly (readonly [
  string,
  string,
  string,
  Exclude<BoardCategory, 'all'>,
  string,
  string,
])[] = [
  ['onebit', '#f1ede2', '#151513', 'artisan', '1-Bit Mac', '1-Bit'],
  ['grain', '#dcd8cc', '#73706a', 'artisan', 'Print Grain', 'Grain'],
  ['pocket', '#c4cf9c', '#1f3318', 'artisan', 'Pocket LCD', 'Pocket'],
  ['rosedither', '#f4e3e0', '#7a2434', 'artisan', 'Rose Press', 'Rose'],
  ['engraving', '#f6f0e4', '#2c261f', 'artisan', 'Copper Engraving', 'Engraved'],
  ['risograph', '#f9f2e4', '#d44a38', 'artisan', 'Risograph', 'Riso'],
  ['blueprint', '#dceaf8', '#183e72', 'artisan', 'Blueprint', 'Blueprint'],
  ['phosphor', '#1e3424', '#0d1710', 'artisan', 'CRT Phosphor', 'CRT'],
  ['bauhaus', '#f3ede0', '#274372', 'artisan', 'Bauhaus Grid', 'Bauhaus'],
  ['tatami', '#efe9dc', '#5c6d51', 'artisan', 'Kyoto Tatami', 'Tatami'],
  ['hielo', '#dee3e6', '#8ca2ad', 'modern', 'Nordic Ice', 'Ice'],
  ['oliva', '#eeeed2', '#769656', 'classic', 'Tournament Olive', 'Olive'],
  ['cerezo', '#f0d9b5', '#b58863', 'wood', 'Classic Cherry', 'Cherry'],
  ['nogal', '#e6d5b8', '#8c6239', 'wood', 'Warm Walnut', 'Walnut'],
  ['esmeralda', '#e4e8d8', '#56775a', 'classic', 'Club Emerald', 'Emerald'],
  ['lino', '#f4efe6', '#a89f91', 'soft', 'Editorial Linen', 'Linen'],
  ['indigo', '#dbe4f0', '#4c648c', 'modern', 'Midnight Indigo', 'Indigo'],
  ['obsidiana', '#5c6372', '#272b35', 'modern', 'Obsidian', 'Obsidian'],
  ['piedra', '#d8d3c8', '#6e747d', 'soft', 'Basalt Stone', 'Stone'],
  ['pizarra', '#cfd7de', '#536577', 'modern', 'Cool Slate', 'Slate'],
  ['marmol', '#eceae4', '#8f8b82', 'soft', 'Mineral Marble', 'Marble'],
  ['caoba', '#ebd7c5', '#8c4a3c', 'wood', 'Royal Rosewood', 'Rosewood'],
  ['grafito', '#d8dadf', '#5d626e', 'modern', 'Minimal Graphite', 'Graphite'],
  ['oceano', '#d9ebf2', '#3e748d', 'classic', 'Deep Ocean', 'Ocean'],
  ['cobre', '#e8d7c5', '#9b6241', 'wood', 'Warm Copper', 'Copper'],
  ['bosque', '#d6dfd2', '#3e5e46', 'classic', 'Deep Forest', 'Forest'],
  ['arena', '#f0e4cc', '#b89668', 'soft', 'Warm Sand', 'Sand'],
  ['terracota', '#f2dfd3', '#b86c52', 'soft', 'Terracotta', 'Terracotta'],
];

export const BOARD_THEMES: readonly BoardThemeSpec[] = RAW_BOARDS.map(([id, light, dark, category]) => ({
  id,
  light,
  dark,
  category,
}));

const RAW_PIECES: readonly (readonly [string, string])[] = [
  ['inkbit', '1-Bit Ink'],
  ['pixel', 'Pixel'],
  ['bauhaus', 'Bauhaus'],
  ['icpieces', 'Monograph'],
  ['riohacha', 'Riohacha'],
  ['spatial', 'Spatial'],
  ['cburnett', 'Cburnett'],
  ['merida', 'Mérida'],
  ['cardinal', 'Cardinal'],
  ['fresca', 'Fresca'],
  ['tatiana', 'Tatiana'],
  ['alpha', 'Alpha'],
  ['staunty', 'Staunty'],
  ['california', 'California'],
  ['maestro', 'Maestro'],
  ['neo', 'Neo'],
  ['governor', 'Governor'],
  ['dubrovny', 'Dubrovny'],
  ['kosal', 'Kosal'],
  ['companion', 'Companion'],
];

export const PIECE_SETS: readonly PieceSetSpec[] = RAW_PIECES.map(([id, label]) => ({ id, label }));

const RAW_PRESETS: readonly (readonly [string, string, string, ThemeId, ResolvedScheme, string])[] = [
  ['stardust-1bit', 'onebit', 'inkbit', 'obsidian', 'dark', 'Stardust 1-Bit'],
  ['pocket-1989', 'pocket', 'pixel', 'emerald', 'dark', 'Pocket 1989'],
  ['print-grain', 'grain', 'icpieces', 'mocha', 'light', 'Print Grain'],
  ['rose-press', 'rosedither', 'inkbit', 'crimson', 'dark', 'Rose Press'],
  ['cyan-blueprint', 'blueprint', 'bauhaus', 'cobalt', 'dark', 'Blueprint'],
  ['monograph-1925', 'engraving', 'icpieces', 'amber', 'light', '1925 Book'],
  ['nordic-ice', 'hielo', 'cburnett', 'obsidian', 'dark', 'Nordic Ice'],
  ['tournament-classic', 'oliva', 'cardinal', 'emerald', 'dark', 'Tournament Classic'],
  ['warm-walnut', 'cerezo', 'merida', 'amber', 'light', 'Warm Walnut'],
  ['midnight-studio', 'obsidiana', 'maestro', 'slate', 'dark', 'Midnight Studio'],
  ['editorial-linen', 'lino', 'fresca', 'mocha', 'light', 'Editorial Linen'],
  ['royal-indigo', 'indigo', 'tatiana', 'cobalt', 'dark', 'Royal Indigo'],
];

export const CURATED_PRESETS: readonly CuratedPresetSpec[] = RAW_PRESETS.map(
  ([id, boardId, pieceSetId, uiTheme, scheme]) => ({ id, boardId, pieceSetId, uiTheme, scheme })
);

export const CURATED_POSITIONS: readonly CuratedPosition[] = [
  {
    id: 'italian',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    lastMove: ['f8', 'c5'],
    evalLabel: '+0.24',
    mainline: [
      { from: 'c2', to: 'c3', san: '4. c3', evalLabel: '+0.24' },
      { from: 'g8', to: 'f6', san: '4... Nf6', evalLabel: '+0.22' },
      { from: 'd2', to: 'd3', san: '5. d3', evalLabel: '+0.20' },
      { from: 'd7', to: 'd6', san: '5... d6', evalLabel: '+0.18' },
    ],
    replies: {
      c2c3: { from: 'g8', to: 'f6', san: '4... Nf6', evalLabel: '+0.22' },
      e1g1: { from: 'g8', to: 'f6', san: '4... Nf6', evalLabel: '+0.19' },
      d2d3: { from: 'g8', to: 'f6', san: '4... Nf6', evalLabel: '+0.21' },
      b2b4: { from: 'c5', to: 'b4', san: '4... Bxb4', evalLabel: '+0.14' },
      b1c3: { from: 'g8', to: 'f6', san: '4... Nf6', evalLabel: '+0.16' },
      c4f7: { from: 'e8', to: 'f7', san: '4... Kxf7', evalLabel: '-1.35' },
    },
  },
  {
    id: 'najdorf',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    lastMove: ['a7', 'a6'],
    evalLabel: '+0.31',
    mainline: [
      { from: 'c1', to: 'e3', san: '6. Be3', evalLabel: '+0.31' },
      { from: 'e7', to: 'e5', san: '6... e5', evalLabel: '+0.28' },
      { from: 'd4', to: 'b3', san: '7. Nb3', evalLabel: '+0.34' },
      { from: 'c8', to: 'e6', san: '7... Be6', evalLabel: '+0.30' },
    ],
    replies: {
      c1e3: { from: 'e7', to: 'e5', san: '6... e5', evalLabel: '+0.28' },
      c1g5: { from: 'e7', to: 'e6', san: '6... e6', evalLabel: '+0.26' },
      f1e2: { from: 'e7', to: 'e5', san: '6... e5', evalLabel: '+0.22' },
      f1c4: { from: 'e7', to: 'e6', san: '6... e6', evalLabel: '+0.19' },
      f2f3: { from: 'e7', to: 'e5', san: '6... e5', evalLabel: '+0.25' },
    },
  },
  {
    id: 'lucena',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    lastMove: ['a1', 'a2'],
    evalLabel: '+5.80',
    mainline: [
      { from: 'c1', to: 'd1', san: '1. Rd1+', evalLabel: '+6.10' },
      { from: 'd8', to: 'e7', san: '1... Ke7', evalLabel: '+6.20' },
      { from: 'd1', to: 'd4', san: '2. Rd4', evalLabel: '+6.50' },
      { from: 'a2', to: 'a1', san: '2... Ra1', evalLabel: '+6.80' },
      { from: 'b8', to: 'c7', san: '3. Kc7', evalLabel: '+7.40' },
    ],
    replies: {
      c1d1: { from: 'd8', to: 'e7', san: '1... Ke7', evalLabel: '+6.20' },
      c1c4: { from: 'a2', to: 'b2', san: '1... Rb2', evalLabel: '+5.40' },
      c1e1: { from: 'a2', to: 'c2', san: '1... Rc2', evalLabel: '+4.90' },
    },
  },
];

export const ANALYSIS_TABS: readonly AnalysisTabSpec[] = [
  {
    id: 'italian',
    engines: [
      { id: 'sf', name: 'Stockfish 19', evalLabel: '+0.24', pv: '4. c3 Nf6 5. d3 d6 6. O-O' },
      { id: 'lc0', name: 'Lc0 GPU', evalLabel: '+0.19', pv: '4. O-O Nf6 5. d3 d6 6. c3' },
      { id: 'maia', name: 'Maia-3', evalLabel: '1800', pv: '4. c3 (44%) · 4. O-O (29%) · 4. d3 (18%)' },
    ],
    explorerRows: [
      { san: '4. c3', games: '68,420', whitePct: 37, drawPct: 31, blackPct: 32, avgElo: 2492 },
      { san: '4. O-O', games: '29,110', whitePct: 35, drawPct: 34, blackPct: 31, avgElo: 2514 },
      { san: '4. d3', games: '42,950', whitePct: 36, drawPct: 33, blackPct: 31, avgElo: 2536 },
      { san: '4. b4', games: '11,285', whitePct: 41, drawPct: 24, blackPct: 35, avgElo: 2418 },
    ],
    defaultMove: '4. c3',
    defaultNag: '!',
  },
  {
    id: 'torre',
    engines: [
      { id: 'sf', name: 'Stockfish 19', evalLabel: '+4.85', pv: '25. Bf6 Qxh5 26. Rxg7+ Kh8 27. Rxf7+' },
      { id: 'lc0', name: 'Lc0 GPU', evalLabel: '+4.62', pv: '25. Bf6 Qxh5 26. Rxg7+ Kh8 27. Rg5+' },
      { id: 'maia', name: 'Maia-3', evalLabel: '2200', pv: '25. Bf6 (61%) · 25. Qf3 (21%) · 25. Rg4 (9%)' },
    ],
    explorerRows: [
      { san: '25. Bf6', games: '612', whitePct: 78, drawPct: 12, blackPct: 10, avgElo: 2568 },
      { san: '25. Qf3', games: '398', whitePct: 44, drawPct: 29, blackPct: 27, avgElo: 2495 },
      { san: '25. Rg4', games: '241', whitePct: 48, drawPct: 26, blackPct: 26, avgElo: 2480 },
      { san: '25. Re3', games: '169', whitePct: 38, drawPct: 31, blackPct: 31, avgElo: 2440 },
    ],
    defaultMove: '25. Bf6',
    defaultNag: '!!',
  },
  {
    id: 'najdorf',
    engines: [
      { id: 'sf', name: 'Stockfish 19', evalLabel: '+0.31', pv: '6. Be3 e5 7. Nb3 Be6 8. f3' },
      { id: 'lc0', name: 'Lc0 GPU', evalLabel: '+0.26', pv: '6. Bg5 e6 7. f4 Be7 8. Qf3' },
      { id: 'maia', name: 'Maia-3', evalLabel: '2000', pv: '6. Be3 (41%) · 6. Bg5 (28%) · 6. Bc4 (19%)' },
    ],
    explorerRows: [
      { san: '6. Be3', games: '39,810', whitePct: 38, drawPct: 30, blackPct: 32, avgElo: 2564 },
      { san: '6. Bg5', games: '28,440', whitePct: 37, drawPct: 32, blackPct: 31, avgElo: 2581 },
      { san: '6. Be2', games: '14,190', whitePct: 34, drawPct: 36, blackPct: 30, avgElo: 2549 },
      { san: '6. Bc4', games: '11,870', whitePct: 36, drawPct: 27, blackPct: 37, avgElo: 2472 },
    ],
    defaultMove: '6. Be3',
    defaultNag: '!!',
  },
];

export const NAG_SYMBOLS = ['!', '?', '!!', '??', '!?', '?!'] as const;

export const LOCALE_EN: LocaleData = {
  heroViews: {
    triple: {
      label: 'Triple Engine',
      caption: 'Stockfish 19, Lc0 GPU, and Maia-3 side by side',
      alt: 'DevandChess Windows desktop analysis workspace running Stockfish 19, Lc0 GPU, and Maia-3 in parallel',
    },
    explorer: {
      label: 'Explorer & NAG',
      caption: 'Masters frequencies, WDL bars, and PGN annotations',
      alt: 'DevandChess multi-tab analysis workspace with embedded opening explorer and NAG annotations',
    },
    broadcasts: {
      label: 'Live Broadcasts',
      caption: 'Official tournament rounds opened straight into tabs',
      alt: 'DevandChess live tournament broadcasts view listing official rounds ready to open in analysis tabs',
    },
  },
  boardLabels: Object.fromEntries(
    RAW_BOARDS.map(([id, , , , label, shortLabel]) => [id, { label, shortLabel }])
  ),
  presetLabels: Object.fromEntries(RAW_PRESETS.map(([id, , , , , label]) => [id, label])),
  positionMeta: {
    italian: { label: 'Italian C50', eco: 'C50 · Italian' },
    najdorf: { label: 'Najdorf B90', eco: 'B90 · Najdorf' },
    lucena: { label: 'Lucena', eco: 'Lucena Endgame' },
  },
  analysisTabMeta: {
    italian: {
      label: 'Italian · C50',
      explorerTitle: 'Masters Explorer · C50 Giuoco Piano',
      gamesCount: '151,765 games',
    },
    torre: {
      label: 'Torre vs. Lasker',
      explorerTitle: 'Moscow 1925 · Windmill Motif',
      gamesCount: '1,420 games',
    },
    najdorf: {
      label: 'Najdorf · B90',
      explorerTitle: 'Masters Explorer · B90 English Attack',
      gamesCount: '94,310 games',
    },
  },
  trainingItems: [
    {
      title: '50,000 tactical puzzles',
      meta: 'DuckDB Parquet',
      detail: 'Filter by rating band and tactical motif locally in milliseconds.',
    },
    {
      title: 'Woodpecker & FSRS review',
      meta: 'Spaced repetition',
      detail: 'Turn game mistakes into timed cycles and adaptive recall drills.',
    },
    {
      title: '32 essential endgames',
      meta: 'Guided technique',
      detail: 'Drill Lucena, Philidor, opposition, and rook endings offline.',
    },
    {
      title: 'Human-calibrated sparring',
      meta: 'Maia-3 · 600–2600 Elo',
      detail: 'Play club-realistic training games with optional blunder alerts.',
    },
  ],
  architectureSpecs: [
    { label: 'Desktop shell', value: 'Windows WebView2 via Electrobun' },
    { label: 'Analysis engines', value: 'Stockfish 19 · Lc0 DirectML · Maia-3' },
    { label: 'Local storage', value: 'SQLite WAL + DuckDB Parquet' },
    { label: 'PDF scanner', value: 'Offline ONNX diagram recognition to FEN' },
    { label: 'Live broadcasts', value: 'Lichess rounds opened into analysis tabs' },
    { label: 'Telemetry & license', value: 'Zero telemetry · MIT open source' },
  ],
  quickStartComments: ['1. Clone', '2. Install & build', '3. Launch'],
  copy: {
    metaTitle: 'DevandChess · Local-first chess studio (Early Alpha)',
    metaDescription:
      'Run Stockfish 19, Lc0 GPU, and Maia-3 side by side on Windows. 28 offline boards, 20 SVG piece sets, local databases, zero cloud accounts.',
    skipToContent: 'Skip to content',
    nav: {
      ariaLabel: 'Primary',
      workbench: 'Workbench',
      atelier: 'Atelier',
      alpha: 'Alpha',
      themeButtonLabel: 'Switch among 19 color themes',
      themePopoverTitle: '19 color palettes',
      schemeDark: 'Dark',
      schemeLight: 'Light',
      schemeSystem: 'System',
      switchToLight: 'Switch to light mode',
      switchToDark: 'Switch to dark mode',
      langLabel: 'Interface language',
    },
    hero: {
      title: 'Three chess engines. One quiet desk',
      lead: 'Run Stockfish 19, Lc0 GPU, and Maia-3 side by side on Windows. Offline boards, local databases, zero cloud accounts.',
      primaryCta: 'Try on Windows',
      metaLinkPrefix: 'Windows 10/11 ·',
      metaLinkText: 'MIT source on GitHub',
      splitToggleLabel: 'More install options',
      splitSetup: 'PowerShell setup',
      splitChangelog: 'Read changelog',
      viewSwitcherLabel: 'Workspace preview view',
    },
    customizer: {
      title: '28 boards, 20 piece sets, all offline',
      desc: 'Switch between 1-bit dither, copper engraving, wood, and tournament slate. Click any piece to play the line.',
      tabsLabel: 'Board atelier panels',
      tabPresets: 'Presets (12)',
      tabBoards: 'Boards (28)',
      tabPieces: 'Pieces (20)',
      positionLabel: 'Sample position',
      stepLabel: 'Step',
      resetLabel: 'Reset',
      flipLabel: 'Flip',
      coordsLabel: 'Coords',
      playHint: 'Click a piece to play',
      selectedPieceHint: (sq, count) =>
        count === 1 ? `${sq} · 1 legal move` : `${sq} · ${count} legal moves`,
      lineComplete: 'Mainline complete',
      categories: {
        all: 'All',
        artisan: 'Original',
        classic: 'Classic',
        wood: 'Wood',
        modern: 'Modern',
        soft: 'Soft',
      },
    },
    features: {
      sectionTitle: 'Built for focused analysis and offline study',
      sectionDesc:
        'Multi-tab engine inspection, local tactical datasets, and native Windows storage in one window.',
      analysisTitle: 'Three perspectives on one board',
      analysisBody:
        'Keep lines open in persistent tabs and compare tactical calculation, GPU positional evaluation, and human move frequency without leaving your board.',
      analysisPoints: [
        {
          lead: 'Parallel engine lines.',
          text: 'Stockfish 19 for exact tactics, Lc0 DirectML for structure, and Maia-3 for human likelihood.',
        },
        {
          lead: 'Interactive Masters Explorer.',
          text: 'Inspect move counts, Win/Draw/Loss bars, and average Elo across each tab.',
        },
        {
          lead: 'Exportable PGN & NAG.',
          text: 'Select any explorer move, attach NAG symbols and notes, and copy clean PGN.',
        },
      ],
      analysisTabsLabel: 'Sample analysis tabs',
      nagPrefix: 'Annotation',
      trainingTitle: 'Offline training',
      architectureTitle: 'Local architecture',
    },
    changelog: {
      title: 'Early Alpha & roadmap',
      desc: 'Active early development on Windows. What ships today and what lands before Beta.',
      currentHeading: ALPHA_VERSION,
      currentMeta: 'Current release',
      currentSummary:
        'Core local analysis, offline training datasets, and complete board customization on Windows.',
      currentItems: [
        'Multi-tab analysis studio with Stockfish 19, Lc0 DirectML GPU, and Maia-3 side by side',
        'Embedded Masters and Lichess opening explorer, NAG glyphs, comments, and board setup dialog',
        '28 offline boards, 20 SVG piece sets, 12 presets, and 19 Light/Dark UI palettes',
        '50,000 local puzzles via DuckDB Parquet, Woodpecker cycles, FSRS review, and 32 essential endgames',
        'Offline ONNX PDF diagram scanner and live tournament broadcasts into analysis tabs',
        'Bilingual English and Spanish interface across the desktop app and website',
      ],
      roadmapHeading: 'Before Beta',
      roadmapMeta: 'Planned next',
      roadmapSummary: 'Milestones guided by daily use before opening a public Beta.',
      roadmapItems: [
        {
          title: 'Signed Windows installers',
          detail: 'Standalone desktop builds and automatic updates with no terminal setup.',
        },
        {
          title: 'macOS and Linux packaging',
          detail: 'Native builds and local engine scripts for Apple Silicon and Linux.',
        },
        {
          title: 'Multi-chapter PGN repertoires',
          detail: 'Repertoire imports, coverage gap checks, and structured study export.',
        },
        {
          title: 'Engine stability & triage',
          detail: 'Hardening multi-engine edge cases shaped by early alpha testers.',
        },
      ],
    },
    modal: {
      title: `Try DevandChess (${ALPHA_VERSION})`,
      subtitle: 'Build and run locally on Windows 10/11 while signed installers are in progress.',
      requirementsLabel: 'Requirements',
      requirementsText: 'Windows 10/11 (64-bit), Git, and Bun in standard PowerShell.',
      copy: 'Copy commands',
      copied: 'Copied',
      copyFailed: 'Failed',
      copyToast: 'PowerShell commands copied',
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
  },
};
