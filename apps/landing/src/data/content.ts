import type { ResolvedScheme, ThemeId } from 'devand-ui';

export type Lang = 'en' | 'es';
export type BoardCategory = 'all' | 'artisan' | 'classic' | 'wood' | 'modern' | 'soft';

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

export interface CuratedPosition {
  id: string;
  fen: string;
  lastMove: [string, string];
  evalLabel: string;
}

export interface ExplorerMoveRow {
  san: string;
  games: string;
  whitePct: number;
  drawPct: number;
  blackPct: number;
  avgElo: number;
}

export interface ProductCapture {
  id: string;
  srcDark: string;
  srcDarkWebp: string;
  srcLight: string;
  srcLightWebp: string;
}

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

export interface LocaleData {
  heroAlt: string;
  boardLabels: Record<string, { label: string; shortLabel: string }>;
  presetLabels: Record<string, string>;
  positionMeta: Record<string, { label: string; eco: string; bestMove: string }>;
  trainingItems: readonly { title: string; meta: string; detail: string }[];
  architectureSpecs: readonly { label: string; value: string }[];
  captures: readonly { alt: string; title: string; caption: string }[];
  quickStartLabels: readonly string[];
  sfPv: string;
  lc0Pv: string;
  copy: CopyBundle;
}

export const GITHUB_REPO_URL = 'https://github.com/jairbonillacan-cmd/DevandChess';
export const GITHUB_LICENSE_URL = 'https://github.com/jairbonillacan-cmd/DevandChess/blob/main/LICENSE';
export const ALPHA_VERSION = 'v0.1.0-alpha';

export const HERO_CAPTURE = {
  srcDark: '/media/captures/analysis-triple-engine.png',
  srcDarkWebp: '/media/captures/analysis-triple-engine.webp',
  srcLight: '/media/captures/analysis-triple-engine-light.png',
  srcLightWebp: '/media/captures/analysis-triple-engine-light.webp',
} as const;

const RAW_BOARDS: readonly (readonly [string, string, string, Exclude<BoardCategory, 'all'>])[] = [
  ['onebit', '#f1ede2', '#151513', 'artisan'],
  ['grain', '#dcd8cc', '#73706a', 'artisan'],
  ['pocket', '#c4cf9c', '#1f3318', 'artisan'],
  ['rosedither', '#f4e3e0', '#7a2434', 'artisan'],
  ['engraving', '#f6f0e4', '#2c261f', 'artisan'],
  ['risograph', '#f9f2e4', '#d44a38', 'artisan'],
  ['blueprint', '#dceaf8', '#183e72', 'artisan'],
  ['phosphor', '#1e3424', '#0d1710', 'artisan'],
  ['bauhaus', '#f3ede0', '#274372', 'artisan'],
  ['tatami', '#efe9dc', '#5c6d51', 'artisan'],
  ['hielo', '#dee3e6', '#8ca2ad', 'modern'],
  ['oliva', '#eeeed2', '#769656', 'classic'],
  ['cerezo', '#f0d9b5', '#b58863', 'wood'],
  ['nogal', '#e6d5b8', '#8c6239', 'wood'],
  ['esmeralda', '#e4e8d8', '#56775a', 'classic'],
  ['lino', '#f4efe6', '#a89f91', 'soft'],
  ['indigo', '#dbe4f0', '#4c648c', 'modern'],
  ['obsidiana', '#5c6372', '#272b35', 'modern'],
  ['piedra', '#d8d3c8', '#6e747d', 'soft'],
  ['pizarra', '#cfd7de', '#536577', 'modern'],
  ['marmol', '#eceae4', '#8f8b82', 'soft'],
  ['caoba', '#ebd7c5', '#8c4a3c', 'wood'],
  ['grafito', '#d8dadf', '#5d626e', 'modern'],
  ['oceano', '#d9ebf2', '#3e748d', 'classic'],
  ['cobre', '#e8d7c5', '#9b6241', 'wood'],
  ['bosque', '#d6dfd2', '#3e5e46', 'classic'],
  ['arena', '#f0e4cc', '#b89668', 'soft'],
  ['terracota', '#f2dfd3', '#b86c52', 'soft'],
];

export const BOARD_THEMES: readonly BoardThemeSpec[] = RAW_BOARDS.map(([id, light, dark, category]) => ({
  id,
  light,
  dark,
  category,
}));

export const PIECE_SETS: readonly PieceSetSpec[] = [
  { id: 'inkbit', label: '1-Bit Ink' },
  { id: 'pixel', label: 'Pixel' },
  { id: 'bauhaus', label: 'Bauhaus' },
  { id: 'icpieces', label: 'Monograph' },
  { id: 'riohacha', label: 'Riohacha' },
  { id: 'spatial', label: 'Spatial' },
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
  { id: 'stardust-1bit', boardId: 'onebit', pieceSetId: 'inkbit', uiTheme: 'obsidian', scheme: 'dark' },
  { id: 'pocket-1989', boardId: 'pocket', pieceSetId: 'pixel', uiTheme: 'emerald', scheme: 'dark' },
  { id: 'print-grain', boardId: 'grain', pieceSetId: 'icpieces', uiTheme: 'mocha', scheme: 'light' },
  { id: 'rose-press', boardId: 'rosedither', pieceSetId: 'inkbit', uiTheme: 'crimson', scheme: 'dark' },
  { id: 'cyan-blueprint', boardId: 'blueprint', pieceSetId: 'bauhaus', uiTheme: 'cobalt', scheme: 'dark' },
  { id: 'monograph-1925', boardId: 'engraving', pieceSetId: 'icpieces', uiTheme: 'amber', scheme: 'light' },
  { id: 'nordic-ice', boardId: 'hielo', pieceSetId: 'cburnett', uiTheme: 'obsidian', scheme: 'dark' },
  { id: 'tournament-classic', boardId: 'oliva', pieceSetId: 'cardinal', uiTheme: 'emerald', scheme: 'dark' },
  { id: 'warm-walnut', boardId: 'cerezo', pieceSetId: 'merida', uiTheme: 'amber', scheme: 'light' },
  { id: 'midnight-studio', boardId: 'obsidiana', pieceSetId: 'maestro', uiTheme: 'slate', scheme: 'dark' },
  { id: 'editorial-linen', boardId: 'lino', pieceSetId: 'fresca', uiTheme: 'mocha', scheme: 'light' },
  { id: 'royal-indigo', boardId: 'indigo', pieceSetId: 'tatiana', uiTheme: 'cobalt', scheme: 'dark' },
];

export const CURATED_POSITIONS: readonly CuratedPosition[] = [
  {
    id: 'italian',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    lastMove: ['f8', 'c5'],
    evalLabel: '+0.24',
  },
  {
    id: 'najdorf',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    lastMove: ['a7', 'a6'],
    evalLabel: '+0.31',
  },
  {
    id: 'lucena',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    lastMove: ['a1', 'a2'],
    evalLabel: '+5.80',
  },
];

export const EXPLORER_PREVIEW_MOVES: readonly ExplorerMoveRow[] = [
  { san: '4. c3', games: '68,420', whitePct: 37, drawPct: 31, blackPct: 32, avgElo: 2492 },
  { san: '4. O-O', games: '29,110', whitePct: 35, drawPct: 34, blackPct: 31, avgElo: 2514 },
  { san: '4. d3', games: '42,950', whitePct: 36, drawPct: 33, blackPct: 31, avgElo: 2536 },
  { san: '4. b4', games: '11,285', whitePct: 41, drawPct: 24, blackPct: 35, avgElo: 2418 },
];

export const NAG_SYMBOLS = ['!', '?', '!!', '??', '!?', '?!'] as const;

export const PRODUCT_CAPTURES: readonly ProductCapture[] = [
  {
    id: 'analysis',
    srcDark: '/media/captures/analysis-explorer-nag.png',
    srcDarkWebp: '/media/captures/analysis-explorer-nag.webp',
    srcLight: '/media/captures/analysis-explorer-nag-light.png',
    srcLightWebp: '/media/captures/analysis-explorer-nag-light.webp',
  },
  {
    id: 'customize',
    srcDark: '/media/captures/board-studio.png',
    srcDarkWebp: '/media/captures/board-studio.webp',
    srcLight: '/media/captures/board-studio-light.png',
    srcLightWebp: '/media/captures/board-studio-light.webp',
  },
];

export const LOCALE_EN: LocaleData = {
  heroAlt:
    'DevandChess desktop analysis workspace showing multi-tab games, Stockfish 19, Lc0, and Maia-3 side by side',
  boardLabels: {
    onebit: { label: '1-Bit Mac', shortLabel: '1-Bit' },
    grain: { label: 'Print Grain', shortLabel: 'Grain' },
    pocket: { label: 'Pocket LCD', shortLabel: 'Pocket' },
    rosedither: { label: 'Rose Press', shortLabel: 'Rose' },
    engraving: { label: 'Copper Engraving', shortLabel: 'Engraved' },
    risograph: { label: 'Risograph', shortLabel: 'Riso' },
    blueprint: { label: 'Blueprint', shortLabel: 'Blueprint' },
    phosphor: { label: 'CRT Phosphor', shortLabel: 'CRT' },
    bauhaus: { label: 'Bauhaus Grid', shortLabel: 'Bauhaus' },
    tatami: { label: 'Kyoto Tatami', shortLabel: 'Tatami' },
    hielo: { label: 'Nordic Ice', shortLabel: 'Ice' },
    oliva: { label: 'Tournament Olive', shortLabel: 'Olive' },
    cerezo: { label: 'Classic Cherry', shortLabel: 'Cherry' },
    nogal: { label: 'Warm Walnut', shortLabel: 'Walnut' },
    esmeralda: { label: 'Club Emerald', shortLabel: 'Emerald' },
    lino: { label: 'Editorial Linen', shortLabel: 'Linen' },
    indigo: { label: 'Midnight Indigo', shortLabel: 'Indigo' },
    obsidiana: { label: 'Obsidian', shortLabel: 'Obsidian' },
    piedra: { label: 'Basalt Stone', shortLabel: 'Stone' },
    pizarra: { label: 'Cool Slate', shortLabel: 'Slate' },
    marmol: { label: 'Mineral Marble', shortLabel: 'Marble' },
    caoba: { label: 'Royal Rosewood', shortLabel: 'Rosewood' },
    grafito: { label: 'Minimal Graphite', shortLabel: 'Graphite' },
    oceano: { label: 'Deep Ocean', shortLabel: 'Ocean' },
    cobre: { label: 'Warm Copper', shortLabel: 'Copper' },
    bosque: { label: 'Deep Forest', shortLabel: 'Forest' },
    arena: { label: 'Warm Sand', shortLabel: 'Sand' },
    terracota: { label: 'Terracotta', shortLabel: 'Terracotta' },
  },
  presetLabels: {
    'stardust-1bit': 'Stardust 1-Bit',
    'pocket-1989': 'Pocket 1989',
    'print-grain': 'Print Grain',
    'rose-press': 'Rose Press',
    'cyan-blueprint': 'Blueprint',
    'monograph-1925': '1925 Book',
    'nordic-ice': 'Nordic Ice',
    'tournament-classic': 'Tournament Classic',
    'warm-walnut': 'Warm Walnut',
    'midnight-studio': 'Midnight Studio',
    'editorial-linen': 'Editorial Linen',
    'royal-indigo': 'Royal Indigo',
  },
  positionMeta: {
    italian: { label: 'Italian Game', eco: 'C50 · Giuoco Piano', bestMove: '4. c3 Nf6' },
    najdorf: { label: 'Sicilian Najdorf', eco: 'B90 · Najdorf Variation', bestMove: '6. Be3 e5' },
    lucena: { label: 'Lucena Endgame', eco: 'Rook Endgame', bestMove: '1. Rd1+ Ke7' },
  },
  trainingItems: [
    {
      title: '50,000 local tactical puzzles',
      meta: 'DuckDB Parquet',
      detail: 'Filter by rating band and tactical motif offline with instant query times.',
    },
    {
      title: 'Woodpecker cycles & FSRS review',
      meta: 'Spaced repetition',
      detail:
        'Turn mistakes from your own games into spaced-repetition drills scheduled by recall difficulty.',
    },
    {
      title: '32 essential endgames',
      meta: 'Guided technique',
      detail: 'Practice Lucena, Philidor, opposition, and rook endings against tablebase-aware feedback.',
    },
    {
      title: 'Human-calibrated sparring',
      meta: 'Maia-3 · 600–2600 Elo',
      detail: 'Play training games that feel like real club opponents with an optional blunder-check coach.',
    },
  ],
  architectureSpecs: [
    { label: 'Desktop shell', value: 'Native Windows (WebView2 via Electrobun)' },
    { label: 'Analysis engines', value: 'Stockfish 19, Lc0 DirectML GPU, Maia-3 ONNX' },
    { label: 'Local storage', value: 'SQLite WAL + DuckDB over Apache Parquet' },
    { label: 'PDF book scanner', value: 'Offline ONNX diagram recognition to FEN' },
    { label: 'Live broadcasts', value: 'Lichess tournament rounds opened into analysis tabs' },
    { label: 'Telemetry & account', value: 'None. Local files, open source under MIT' },
  ],
  captures: [
    {
      alt: 'DevandChess multi-tab analysis workspace with embedded opening explorer and NAG annotations',
      title: 'Multi-tab analysis & opening explorer',
      caption:
        'Compare engines, browse Masters and Lichess frequencies, and annotate variations with exportable NAG symbols.',
    },
    {
      alt: 'DevandChess board and piece customization studio with curated presets and offline SVG sets',
      title: 'Effortless board & piece studio',
      caption:
        'Switch among 12 one-click looks, 28 boards (including 1-bit dither, halftone, blueprint, and engraving), 20 offline SVG piece sets, and 19 light and dark themes.',
    },
  ],
  quickStartLabels: [
    '1. Clone the repository',
    '2. Install dependencies, local engines, and build',
    '3. Launch DevandChess on Windows',
  ],
  sfPv: '4. c3 Nf6 5. d3 d6 6. O-O',
  lc0Pv: '4. O-O Nf6 5. d3 d6 6. c3',
  copy: {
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
      desc: 'Start with a curated look or combine 28 board surfaces — including 1-bit dither, print grain, copper engraving, risograph, blueprint, and CRT phosphor — with 20 offline SVG piece sets.',
      presetsLabel: 'One-click presets',
      presetsHint: 'Original graphic editions & timeless tournament looks',
      boardsLabel: '28 board themes',
      piecesLabel: '20 offline SVG piece sets',
      positionLabel: 'Sample position',
      coordsLabel: 'Coordinates',
      flipLabel: 'Flip board',
      bestPrefix: 'Best',
      selectedSquare: (sq) => `Selected ${sq}`,
      clickSquareHint: 'Click any square to highlight',
      categories: {
        all: 'All',
        artisan: 'Original',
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
        '20 offline SVG piece sets (incl. 1-Bit Ink, Pixel, Bauhaus & Monograph), 28 boards (10 textured artisan editions + 18 calibrated), 12 presets, and 19 Light/Dark UI palettes',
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
};
