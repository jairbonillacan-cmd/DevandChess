import type { NavStyleId } from 'devand-ui';
import {
  BookOpen,
  Check,
  Compass,
  Cpu,
  Crown,
  Database,
  Eye,
  Home,
  Keyboard,
  Languages,
  Layout,
  Library,
  Maximize2,
  Microscope,
  Minimize2,
  Moon,
  Palette,
  Radio,
  Search,
  SlidersHorizontal,
  Sun,
  Swords,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { BOARD_THEME_CATALOG } from '../../lib/boardPrefs';
import {
  closeModalLazy,
  ensureLiquidGooFilterDom,
  getThemeSwatch,
  initShellProgressivesLazy,
  loadDevandUiLazy,
  NAV_STYLE_IDS,
  openModalLazy,
  THEME_META_LIST,
  wireAccessibleDialogLazy,
} from '../../lib/devandRuntime';
import { lang, t, tr } from '../../lib/i18n';
import {
  activeDestination,
  boardPrefs,
  commandOpen,
  devandNavStyle,
  devandScheme,
  devandTheme,
  focusMode,
  type NavDestination,
  type NavModule,
  openCustomizeTab,
  prefetchDestination,
  profile,
  resolvedScheme,
  setCommandOpen,
  setDevandNavStyle,
  setDevandScheme,
  setDevandTheme,
  setFocusMode,
  setModule,
  setNotationPreference,
  showToast,
  switchLanguage,
  toggleFocusMode,
  toggleNotation,
  toggleUiTheme,
  updateBoardPrefs,
  updateProfile,
} from '../../store/appStore';
import { DuPrettyTabs, DuSkeletonReveal, DuTag, DuTooltip } from '../devand/DuShellPrimitives';

const loadBoardStudio = () => import('../board/BoardStudio').then((m) => ({ default: m.BoardStudio }));
const loadThemeStudio = () => import('../devand/DuThemeStudio').then((m) => ({ default: m.DuThemeStudio }));

const LazyBoardStudio = lazy(loadBoardStudio);
const LazyDuThemeStudio = lazy(loadThemeStudio);

let quickCustomizePreloaded = false;
let themeStudioPreloaded = false;
function preloadQuickCustomize(): void {
  if (quickCustomizePreloaded) return;
  quickCustomizePreloaded = true;
  void loadDevandUiLazy().catch(() => {});
  void loadBoardStudio().catch(() => {
    quickCustomizePreloaded = false;
  });
}

function preloadThemeStudio(): void {
  if (themeStudioPreloaded) return;
  themeStudioPreloaded = true;
  void loadThemeStudio().catch(() => {
    themeStudioPreloaded = false;
  });
}

interface PrimaryNavItem {
  id: NavDestination;
  icon: typeof Home;
  labelKey: 'nav.home' | 'nav.analyze' | 'nav.play' | 'nav.train' | 'nav.library' | 'nav.customize';
}

export const PRIMARY_NAV_ITEMS: readonly PrimaryNavItem[] = [
  { id: 'home', icon: Home, labelKey: 'nav.home' },
  { id: 'analyze', icon: Microscope, labelKey: 'nav.analyze' },
  { id: 'play', icon: Swords, labelKey: 'nav.play' },
  { id: 'train', icon: Target, labelKey: 'nav.train' },
  { id: 'library', icon: Library, labelKey: 'nav.library' },
  { id: 'customize', icon: SlidersHorizontal, labelKey: 'nav.customize' },
];

const NAV_STYLE_META: Record<NavStyleId, { en: string; es: string; keywords: string }> = {
  'style-1': {
    en: 'Classic Sidebar',
    es: 'Barra Clásica',
    keywords: 'classic clasica sidebar left hairline',
  },
  'style-2': { en: 'Floating Pills', es: 'Píldoras Flotantes', keywords: 'pills pildoras floating minimal' },
  'style-3': { en: 'Bottom Dock', es: 'Dock Inferior', keywords: 'dock bottom inferior translucent' },
  'style-4': { en: 'Framed Canvas', es: 'Lienzo Enmarcado', keywords: 'framed enmarcada guapa sidebar card' },
  'style-5': { en: 'Icon Rail', es: 'Carril de Iconos', keywords: 'rail carril compact icons tasks' },
  'style-6': { en: 'Soft Tint Sidebar', es: 'Barra Tinte Suave', keywords: 'tint tinte melon soft sidebar' },
  'style-7': {
    en: 'Editorial Tunnel',
    es: 'Editorial Tipográfico',
    keywords: 'editorial tunnel typographic hover',
  },
};

interface CommandEntry {
  id: string;
  labelEn: string;
  labelEs: string;
  descEn: string;
  descEs: string;
  groupEn: string;
  groupEs: string;
  keywords: string;
  icon: typeof Home;
  prefetch?: NavDestination;
  defaultVisible?: boolean;
  swatch?: string;
  boardSwatch?: readonly [string, string];
  shortcut?: string;
  isActive?: () => boolean;
  run: () => void;
}

interface IndexedCommandEntry extends CommandEntry {
  normEn: string;
  normEs: string;
  normDescEn: string;
  normDescEs: string;
  normGroupEn: string;
  normGroupEs: string;
  normKeywords: string;
}

function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Ordered subsequence fuzzy score for a single token against a normalized string. */
function fuzzySubsequenceScore(haystack: string, needle: string): number {
  const nLen = needle.length;
  const hLen = haystack.length;
  if (nLen === 0 || nLen > hLen) return 0;

  let hi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let wordHits = 0;
  let firstHit = -1;
  let lastHit = -1;

  for (let ni = 0; ni < nLen; ni++) {
    const ch = needle[ni];
    let found = -1;
    while (hi < hLen) {
      if (haystack[hi] === ch) {
        found = hi;
        hi++;
        break;
      }
      hi++;
    }
    if (found === -1) return 0;
    if (firstHit === -1) firstHit = found;
    if (lastHit !== -1 && found === lastHit + 1) {
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 1;
    }
    if (found === 0 || /[\s·/.-]/.test(haystack[found - 1])) {
      wordHits++;
    }
    lastHit = found;
  }

  const span = lastHit - firstHit + 1;
  if (nLen >= 3 && span > nLen * 3 + 4) return 0;
  const densityBonus = Math.round((nLen / Math.max(1, span)) * 18);
  return 16 + densityBonus + maxConsecutive * 4 + wordHits * 5;
}

function scoreField(
  haystack: string,
  token: string,
  weights: readonly [number, number, number, number]
): number {
  if (!haystack) return 0;
  if (haystack === token) return weights[0];
  if (haystack.startsWith(token)) return weights[1];
  const idx = haystack.indexOf(token);
  if (idx !== -1) {
    const atBoundary = idx === 0 || /[\s·/.-]/.test(haystack[idx - 1]);
    return atBoundary ? weights[2] : weights[3];
  }
  return 0;
}

function scoreCommandEntry(entry: IndexedCommandEntry, tokens: readonly string[], isEs: boolean): number {
  const primaryLabel = isEs ? entry.normEs : entry.normEn;
  const altLabel = isEs ? entry.normEn : entry.normEs;
  const primaryDesc = isEs ? entry.normDescEs : entry.normDescEn;
  const altDesc = isEs ? entry.normDescEn : entry.normDescEs;
  const primaryGroup = isEs ? entry.normGroupEs : entry.normGroupEn;
  const altGroup = isEs ? entry.normGroupEn : entry.normGroupEs;

  let total = 0;
  for (const token of tokens) {
    let best = 0;

    const pLabelScore = scoreField(primaryLabel, token, [140, 108, 88, 70]);
    if (pLabelScore > best) best = pLabelScore;

    const aLabelScore = scoreField(altLabel, token, [115, 92, 74, 58]);
    if (aLabelScore > best) best = aLabelScore;

    const groupScore = Math.max(
      scoreField(primaryGroup, token, [66, 58, 52, 42]),
      scoreField(altGroup, token, [58, 50, 44, 36])
    );
    if (groupScore > best) best = groupScore;

    const kwScore = scoreField(entry.normKeywords, token, [62, 54, 48, 36]);
    if (kwScore > best) best = kwScore;

    const descScore = Math.max(
      scoreField(primaryDesc, token, [40, 36, 32, 26]),
      scoreField(altDesc, token, [32, 28, 24, 20])
    );
    if (descScore > best) best = descScore;

    if (best === 0 && token.length >= 2) {
      const fuzzyPrimary = fuzzySubsequenceScore(primaryLabel, token);
      const fuzzyAlt = fuzzySubsequenceScore(altLabel, token) * 0.85;
      best = Math.max(fuzzyPrimary, fuzzyAlt);
    }

    if (best <= 0) return 0;
    total += best;
  }

  return total + (entry.defaultVisible ? 8 : 0);
}

interface ShortcutRow {
  readonly en: string;
  readonly es: string;
  readonly keysEn: string;
  readonly keysEs?: string;
}

interface ShortcutSection {
  readonly id: 'global' | 'analyze' | 'play-train';
  readonly titleEn: string;
  readonly titleEs: string;
  readonly rows: readonly ShortcutRow[];
}

const IS_APPLE_PLATFORM = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent);
const MOD_KEY_LABEL = IS_APPLE_PLATFORM ? '⌘' : 'Ctrl';

const SHORTCUT_SECTIONS: readonly ShortcutSection[] = [
  {
    id: 'global',
    titleEn: 'Global',
    titleEs: 'Global',
    rows: [
      { en: 'Command palette', es: 'Paleta de comandos', keysEn: `${MOD_KEY_LABEL} + K` },
      { en: 'Keyboard shortcuts', es: 'Atajos de teclado', keysEn: '?' },
      { en: 'Focus / Zen mode', es: 'Modo Enfoque / Zen', keysEn: 'Z' },
      { en: 'Close modal / exit Zen', es: 'Cerrar modal / salir de Zen', keysEn: 'Esc' },
      { en: 'Paste diagram (PDF)', es: 'Pegar diagrama (PDF)', keysEn: `${MOD_KEY_LABEL} + V` },
    ],
  },
  {
    id: 'analyze',
    titleEn: 'Analyze',
    titleEs: 'Analizar',
    rows: [
      { en: 'Step moves', es: 'Navegar jugadas', keysEn: '← / →' },
      { en: 'First / last move', es: 'Inicio / final', keysEn: 'Home / End', keysEs: 'Inicio / Fin' },
      { en: 'Flip board', es: 'Voltear tablero', keysEn: 'F' },
      { en: 'Pause / resume engine', es: 'Pausar / reanudar motor', keysEn: 'Space', keysEs: 'Espacio' },
      { en: 'Threat arrow', es: 'Flecha de amenaza', keysEn: 'X' },
      { en: 'Tactical heatmap', es: 'Mapa táctico', keysEn: 'H' },
      { en: 'Practice vs engine', es: 'Practicar vs motor', keysEn: 'P' },
      {
        en: 'Draw arrow / circle',
        es: 'Dibujar flecha / círculo',
        keysEn: 'Right-drag',
        keysEs: 'Clic der.',
      },
    ],
  },
  {
    id: 'play-train',
    titleEn: 'Play & Train',
    titleEs: 'Jugar y Entrenar',
    rows: [
      { en: 'Flip board', es: 'Voltear tablero', keysEn: 'F' },
      { en: 'Focus / Zen mode', es: 'Modo Enfoque / Zen', keysEn: 'Z' },
      { en: 'Review finished game', es: 'Revisar partida', keysEn: '← / →' },
      { en: 'Next puzzle', es: 'Siguiente puzzle', keysEn: 'Space / Enter', keysEs: 'Espacio / Intro' },
      { en: 'Puzzle hint', es: 'Pista de puzzle', keysEn: 'H' },
      { en: 'Open in Analyze', es: 'Abrir en Analizar', keysEn: 'A' },
      { en: 'Promote pawn', es: 'Coronar peón', keysEn: '1 – 4' },
      { en: 'Cancel premove', es: 'Cancelar premove', keysEn: 'Right-click', keysEs: 'Clic der.' },
    ],
  },
] as const;

const TOTAL_SHORTCUT_COUNT = SHORTCUT_SECTIONS.reduce((sum, sec) => sum + sec.rows.length, 0);

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target.isContentEditable ||
    Boolean(target.closest('[contenteditable="true"], [contenteditable=""]'))
  );
}

export interface AppShellProps {
  children: JSX.Element;
}

export function AppShell(props: AppShellProps) {
  const [query, setQuery] = createSignal('');
  const [cmdActiveIdx, setCmdActiveIdx] = createSignal(0);
  const [cmdkActivated, setCmdkActivated] = createSignal(false);
  const [studioOpen, setStudioOpen] = createSignal(false);
  const [studioTab, setStudioTab] = createSignal<'board' | 'appearance' | 'shortcuts'>('board');
  const [shortcutsOpen, setShortcutsOpen] = createSignal(false);
  const [isMobile, setIsMobile] = createSignal(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 680px)').matches
  );

  let shellRootEl: HTMLDivElement | undefined;
  let appContainerEl: HTMLDivElement | undefined;
  let appViewEl: HTMLDivElement | undefined;
  let appViewContentEl: HTMLElement | undefined;
  let commandDialogEl: HTMLDialogElement | undefined;
  let cmdListEl: HTMLDivElement | undefined;
  let searchInputEl: HTMLInputElement | undefined;
  let studioDialogEl: HTMLDialogElement | undefined;
  let shortcutsDialogEl: HTMLDialogElement | undefined;
  let shortcutsCloseBtnEl: HTMLButtonElement | undefined;
  let lastCmdTriggerEl: HTMLElement | null = null;
  let lastStudioTriggerEl: HTMLElement | null = null;
  let lastShortcutsTriggerEl: HTMLElement | null = null;
  let shortcutsPressedBackdrop = false;
  let scrollResetRafId = 0;

  const resetScrollTopNow = () => {
    if (appContainerEl) appContainerEl.scrollTop = 0;
    if (appViewEl) appViewEl.scrollTop = 0;
    if (appViewContentEl) appViewContentEl.scrollTop = 0;
    if (typeof document !== 'undefined') {
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
      document.documentElement.scrollTop = 0;
    }
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  };

  const resetShellScroll = () => {
    resetScrollTopNow();
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      if (scrollResetRafId) window.cancelAnimationFrame(scrollResetRafId);
      scrollResetRafId = window.requestAnimationFrame(() => {
        scrollResetRafId = 0;
        resetScrollTopNow();
      });
    }
  };

  const activeNav = createMemo(
    () => PRIMARY_NAV_ITEMS.find((n) => n.id === activeDestination()) ?? PRIMARY_NAV_ITEMS[0]
  );

  const activeThemeSwatch = createMemo(() => getThemeSwatch(devandTheme()));
  const activeNotation = (): 'en' | 'es' => ((profile()?.notation ?? lang()) === 'es' ? 'es' : 'en');
  const navStyle = () => devandNavStyle();
  const isCompactNavBrand = () => navStyle() === 'style-5' || navStyle() === 'style-7';
  const showHeaderBrand = () =>
    isMobile() || navStyle() === 'style-2' || navStyle() === 'style-3' || focusMode();

  const closeCommandPalette = (restoreFocus = false) => {
    const dlg = commandDialogEl;
    setCommandOpen(false);
    setQuery('');
    if (dlg?.open) {
      dlg.close();
    }
    if (restoreFocus && lastCmdTriggerEl?.isConnected) {
      lastCmdTriggerEl.focus();
    }
    lastCmdTriggerEl = null;
  };

  const selectDestination = (target: NavModule) => {
    setModule(target);
    closeCommandPalette(false);
    resetShellScroll();
  };

  const closeShortcutsModal = () => {
    setShortcutsOpen(false);
    if (shortcutsDialogEl?.open) {
      shortcutsDialogEl.close();
    }
  };

  const openQuickCustomize = (
    originEl?: HTMLElement | null,
    initialTab: 'board' | 'appearance' | 'shortcuts' = 'board'
  ) => {
    const dlg = studioDialogEl;
    if (!dlg) return;
    if (initialTab === 'appearance') preloadThemeStudio();
    lastStudioTriggerEl =
      originEl ?? (typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);
    setStudioTab(initialTab);
    setStudioOpen(true);
    const mobile = isMobile();
    void openModalLazy(dlg, {
      variant: mobile ? 'sheet-slide' : 'radial-origin',
      originEl: mobile ? null : (originEl ?? null),
    });
  };

  const handleNotationPick = (next: 'en' | 'es') => {
    if (activeNotation() === next) return;
    void setNotationPreference(next);
    showToast(
      next === 'es'
        ? tr('Notation: Spanish (R, D, T, A, C)', 'Notación en español (R, D, T, A, C)')
        : tr('Notation: International (K, Q, R, B, N)', 'Notación internacional (K, Q, R, B, N)'),
      'info',
      { duration: 2000 }
    );
  };

  const indexedCommands = createMemo<readonly IndexedCommandEntry[]>(() => {
    if (!cmdkActivated()) return [];
    const raw: CommandEntry[] = [
      // Core destinations
      {
        id: 'home',
        labelEn: 'Home',
        labelEs: 'Inicio',
        descEn: 'Quick launch, practice, and recent board',
        descEs: 'Accesos rápidos, práctica y último tablero',
        groupEn: 'Core',
        groupEs: 'Principal',
        keywords: 'home inicio dashboard panel rutina daily',
        icon: Home,
        prefetch: 'home',
        defaultVisible: true,
        isActive: () => activeDestination() === 'home',
        run: () => selectDestination('home'),
      },
      {
        id: 'analyze',
        labelEn: 'Analyze',
        labelEs: 'Analizar',
        descEn: 'Multi-tab board, engines, explorer and notes',
        descEs: 'Análisis multi-pestaña, motores, explorador y notas',
        groupEn: 'Core',
        groupEs: 'Principal',
        keywords: 'analyze analizar analysis laboratorio stockfish lc0 maia pgn fen explorer',
        icon: Microscope,
        prefetch: 'analyze',
        defaultVisible: true,
        isActive: () => activeDestination() === 'analyze',
        run: () => selectDestination('analyze'),
      },
      {
        id: 'play',
        labelEn: 'Play a Game',
        labelEs: 'Jugar una partida',
        descEn: 'Play Maia-3, Stockfish or Lc0, or local tournaments',
        descEs: 'Juega contra Maia-3, Stockfish o Lc0 y torneos locales',
        groupEn: 'Core',
        groupEs: 'Principal',
        keywords: 'play jugar sparring bot maia stockfish tournament torneo',
        icon: Swords,
        prefetch: 'play',
        defaultVisible: true,
        isActive: () => activeDestination() === 'play',
        run: () => selectDestination('play'),
      },
      {
        id: 'train-puzzles',
        labelEn: 'Train · Puzzles',
        labelEs: 'Entrenar · Puzzles',
        descEn: '50,000 offline puzzles, Woodpecker cycles, Storm & FSRS',
        descEs: '50,000 puzzles offline, ciclos Woodpecker, Storm y FSRS',
        groupEn: 'Train',
        groupEs: 'Entrenar',
        keywords: 'train entrenar puzzles tactics tactica woodpecker storm fsrs',
        icon: Target,
        prefetch: 'train',
        defaultVisible: true,
        run: () => selectDestination('tactics'),
      },
      {
        id: 'train-openings',
        labelEn: 'Train · Openings',
        labelEs: 'Entrenar · Aperturas',
        descEn: 'Repertoire trees, FSRS drills and ECO explorer',
        descEs: 'Repertorios, práctica FSRS y explorador ECO',
        groupEn: 'Train',
        groupEs: 'Entrenar',
        keywords: 'openings aperturas repertoire repertorio eco drill',
        icon: Compass,
        prefetch: 'train',
        defaultVisible: true,
        run: () => selectDestination('openings'),
      },
      {
        id: 'train-endgames',
        labelEn: 'Train · Endgames',
        labelEs: 'Entrenar · Finales',
        descEn: '32 essential endgames and Syzygy tablebase',
        descEs: '32 finales esenciales y tablebase Syzygy',
        groupEn: 'Train',
        groupEs: 'Entrenar',
        keywords: 'endgames finales syzygy tablebase',
        icon: Crown,
        prefetch: 'train',
        defaultVisible: true,
        run: () => selectDestination('endgames'),
      },
      {
        id: 'train-vision',
        labelEn: 'Train · Board Vision',
        labelEs: 'Entrenar · Visión del tablero',
        descEn: 'Coordinates, square colors, piece scanner and calculation',
        descEs: 'Coordenadas, color de casilla, escáner y cálculo',
        groupEn: 'Train',
        groupEs: 'Entrenar',
        keywords: 'vision calculation calculo coordinates coordenadas kotov hanging',
        icon: Eye,
        prefetch: 'train',
        defaultVisible: true,
        run: () => selectDestination('calculation'),
      },
      {
        id: 'lib-games',
        labelEn: 'Library · My Games',
        labelEs: 'Biblioteca · Mis Partidas',
        descEn: 'Local games, Lichess/Chess.com sync and opponent prep',
        descEs: 'Partidas locales, Lichess/Chess.com y preparación rival',
        groupEn: 'Library',
        groupEs: 'Biblioteca',
        keywords: 'library biblioteca games partidas database lichess chess.com opponent prep',
        icon: Database,
        prefetch: 'library',
        defaultVisible: true,
        run: () => selectDestination('database'),
      },
      {
        id: 'lib-broadcasts',
        labelEn: 'Library · Live Tournaments',
        labelEs: 'Biblioteca · Torneos en Vivo',
        descEn: 'Live GM and FIDE tournament broadcasts',
        descEs: 'Retransmisiones de torneos GM y FIDE en vivo',
        groupEn: 'Library',
        groupEs: 'Biblioteca',
        keywords: 'live broadcasts torneos en vivo fide gm',
        icon: Radio,
        prefetch: 'library',
        defaultVisible: true,
        run: () => selectDestination('broadcasts'),
      },
      {
        id: 'lib-studies',
        labelEn: 'Library · Studies & Classics',
        labelEs: 'Biblioteca · Estudios y Clásicas',
        descEn: 'Guess-the-move classics and personal chapter notebooks',
        descEs: 'Clásicas adivina la jugada y cuadernos de estudio',
        groupEn: 'Library',
        groupEs: 'Biblioteca',
        keywords: 'studies estudios classics clasicas guess move notebooks',
        icon: Library,
        prefetch: 'library',
        defaultVisible: true,
        run: () => selectDestination('studies'),
      },
      {
        id: 'lib-books',
        labelEn: 'Library · PDF Scanner',
        labelEs: 'Biblioteca · Escáner PDF',
        descEn: 'Read PDF chess books and scan diagrams offline with ONNX',
        descEs: 'Lee libros PDF y escanea diagramas offline con ONNX',
        groupEn: 'Library',
        groupEs: 'Biblioteca',
        keywords: 'pdf books libros scanner escaner onnx diagram vision',
        icon: BookOpen,
        prefetch: 'library',
        defaultVisible: true,
        run: () => selectDestination('books'),
      },
      {
        id: 'cust-board',
        labelEn: 'Customize · Board & Pieces',
        labelEs: 'Personalizar · Tablero y Piezas',
        descEn: '12 one-click presets, 20 piece sets and 28 board themes',
        descEs: '12 estilos en un clic, 20 sets de piezas y 28 tableros',
        groupEn: 'Customize',
        groupEs: 'Personalizar',
        keywords: 'customize personalizar board tablero pieces piezas presets themes temas',
        icon: Palette,
        prefetch: 'customize',
        defaultVisible: true,
        run: () => {
          openCustomizeTab('board');
          closeCommandPalette(false);
        },
      },
      {
        id: 'cust-theme',
        labelEn: 'Customize · App Theme & Language',
        labelEs: 'Personalizar · Tema e Idioma',
        descEn: '19 palettes, light/dark, nav styles and English/Spanish',
        descEs: '19 paletas, claro/oscuro, navegación e Inglés/Español',
        groupEn: 'Customize',
        groupEs: 'Personalizar',
        keywords: 'theme tema language idioma english spanish nav layout dark light',
        icon: SlidersHorizontal,
        prefetch: 'customize',
        defaultVisible: true,
        run: () => {
          openCustomizeTab('appearance');
          closeCommandPalette(false);
        },
      },
      {
        id: 'cust-engines',
        labelEn: 'Customize · Engines & Advanced',
        labelEs: 'Personalizar · Motores y Avanzado',
        descEn: 'Stockfish, Lc0, Maia-3, custom UCI, local LLM and Blood Core',
        descEs: 'Stockfish, Lc0, Maia-3, UCI, LLM local y Blood Core',
        groupEn: 'Customize',
        groupEs: 'Personalizar',
        keywords: 'engines motores stockfish lc0 maia uci llm ollama blood core profile settings ajustes',
        icon: Cpu,
        prefetch: 'customize',
        defaultVisible: true,
        run: () => {
          openCustomizeTab('engines');
          closeCommandPalette(false);
        },
      },

      // Quick actions (always visible below destinations)
      {
        id: 'action-toggle-scheme',
        labelEn: 'Toggle Light / Dark Mode',
        labelEs: 'Alternar modo Claro / Oscuro',
        descEn: 'Instantly switch between light and dark color scheme',
        descEs: 'Cambia al instante entre esquema claro y oscuro',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'dark light mode scheme oscuro claro apariencia theme',
        icon: Sun,
        defaultVisible: true,
        run: () => {
          closeCommandPalette(false);
          void toggleUiTheme();
        },
      },
      {
        id: 'action-toggle-lang',
        labelEn: 'Switch Language (EN ↔ ES)',
        labelEs: 'Cambiar idioma (EN ↔ ES)',
        descEn: 'Switch interface between English and Spanish',
        descEs: 'Cambia la interfaz entre Inglés y Español',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'language idioma english spanish espanol en es translate',
        icon: Languages,
        defaultVisible: true,
        run: () => {
          closeCommandPalette(false);
          void switchLanguage(lang() === 'es' ? 'en' : 'es');
        },
      },
      {
        id: 'action-toggle-notation',
        labelEn: 'Switch Piece Notation (KQRBN ↔ RDTAC)',
        labelEs: 'Cambiar notación de piezas (KQRBN ↔ RDTAC)',
        descEn: 'Toggle between International and Spanish algebraic notation',
        descEs: 'Alterna entre notación internacional y en español',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'notation notacion kqrbn rdtac algebraic san pieces piezas',
        icon: SlidersHorizontal,
        defaultVisible: true,
        run: () => {
          closeCommandPalette(false);
          void toggleNotation();
        },
      },
      {
        id: 'action-toggle-sound',
        labelEn: 'Toggle Board Sound',
        labelEs: 'Alternar sonido del tablero',
        descEn: 'Mute or enable piece move and capture sounds',
        descEs: 'Silencia o activa los sonidos de jugadas y capturas',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'sound audio mute volume sonido silencio tablero',
        icon: Volume2,
        defaultVisible: true,
        isActive: () => boardPrefs().soundEnabled,
        run: () => {
          closeCommandPalette(false);
          const next = !boardPrefs().soundEnabled;
          void updateBoardPrefs({ soundEnabled: next });
          showToast(
            next
              ? tr('Board sound enabled', 'Sonido del tablero activado')
              : tr('Board sound muted', 'Sonido del tablero silenciado'),
            'info',
            { duration: 1800 }
          );
        },
      },
      {
        id: 'action-focus-mode',
        labelEn: 'Toggle Focus / Zen Mode',
        labelEs: 'Alternar modo Enfoque / Zen',
        descEn: 'Hide navigation chrome for distraction-free study',
        descEs: 'Oculta la barra de navegación para concentrarte en el tablero',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'focus zen mode fullscreen hide sidebar distraction enfoque',
        icon: Maximize2,
        defaultVisible: true,
        shortcut: 'Z',
        isActive: () => focusMode(),
        run: () => {
          closeCommandPalette(false);
          toggleFocusMode();
        },
      },
      {
        id: 'action-quick-customize',
        labelEn: 'Open Quick Customize Drawer',
        labelEs: 'Abrir Personalizar rápido',
        descEn: 'Live board presets, piece sets, themes and shortcuts',
        descEs: 'Estilos de tablero, piezas, temas y atajos en vivo',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'quick customize studio drawer modal presets shortcuts atajos',
        icon: Palette,
        defaultVisible: true,
        run: () => {
          closeCommandPalette(false);
          openQuickCustomize(null, 'board');
        },
      },
      {
        id: 'action-shortcuts',
        labelEn: 'Keyboard shortcuts (?)',
        labelEs: 'Atajos de teclado (?)',
        descEn: 'All keyboard bindings for Global, Analyze, Play & Train',
        descEs: 'Todos los atajos para Global, Analizar, Jugar y Entrenar',
        groupEn: 'Action',
        groupEs: 'Acción',
        keywords: 'keyboard shortcuts hotkeys keys atajos teclado ayuda help question ?',
        icon: Keyboard,
        shortcut: '?',
        defaultVisible: true,
        run: () => {
          closeCommandPalette(false);
          setShortcutsOpen(true);
        },
      },

      // Direct scheme picks (searchable)
      {
        id: 'scheme-dark',
        labelEn: 'Scheme · Dark Mode',
        labelEs: 'Esquema · Modo Oscuro',
        descEn: 'Switch app appearance to dark scheme',
        descEs: 'Activa el esquema de color oscuro',
        groupEn: 'Scheme',
        groupEs: 'Esquema',
        keywords: 'scheme dark night oscuro noche apariencia theme',
        icon: Moon,
        isActive: () => devandScheme() === 'dark',
        run: () => {
          closeCommandPalette(false);
          setDevandScheme('dark', true);
          void updateProfile({ uiTheme: 'dark' });
        },
      },
      {
        id: 'scheme-light',
        labelEn: 'Scheme · Light Mode',
        labelEs: 'Esquema · Modo Claro',
        descEn: 'Switch app appearance to light scheme',
        descEs: 'Activa el esquema de color claro',
        groupEn: 'Scheme',
        groupEs: 'Esquema',
        keywords: 'scheme light day claro dia apariencia theme',
        icon: Sun,
        isActive: () => devandScheme() === 'light',
        run: () => {
          closeCommandPalette(false);
          setDevandScheme('light', true);
          void updateProfile({ uiTheme: 'light' });
        },
      },
      {
        id: 'scheme-system',
        labelEn: 'Scheme · System Auto',
        labelEs: 'Esquema · Automático del sistema',
        descEn: 'Follow operating system light/dark preference',
        descEs: 'Sigue la preferencia claro/oscuro del sistema operativo',
        groupEn: 'Scheme',
        groupEs: 'Esquema',
        keywords: 'scheme system auto os sistema automatico',
        icon: SlidersHorizontal,
        isActive: () => devandScheme() === 'system',
        run: () => {
          closeCommandPalette(false);
          setDevandScheme('system', true);
          showToast(tr('Appearance: System', 'Apariencia: Sistema'), 'info', { duration: 1800 });
        },
      },

      // Direct language picks (searchable)
      {
        id: 'lang-en',
        labelEn: 'Language · English',
        labelEs: 'Idioma · English (Inglés)',
        descEn: 'Use English across the entire studio',
        descEs: 'Usar Inglés en toda la aplicación',
        groupEn: 'Language',
        groupEs: 'Idioma',
        keywords: 'language idioma english ingles en',
        icon: Languages,
        isActive: () => lang() === 'en',
        run: () => {
          closeCommandPalette(false);
          void switchLanguage('en');
        },
      },
      {
        id: 'lang-es',
        labelEn: 'Language · Español',
        labelEs: 'Idioma · Español',
        descEn: 'Use Spanish (MX) across the entire studio',
        descEs: 'Usar Español en toda la aplicación',
        groupEn: 'Language',
        groupEs: 'Idioma',
        keywords: 'language idioma spanish espanol es mx',
        icon: Languages,
        isActive: () => lang() === 'es',
        run: () => {
          closeCommandPalette(false);
          void switchLanguage('es');
        },
      },

      // All 7 devand-ui navigation layouts (searchable)
      ...NAV_STYLE_IDS.map((styleId): CommandEntry => {
        const meta = NAV_STYLE_META[styleId];
        return {
          id: `nav-${styleId}`,
          labelEn: `Nav · ${meta.en}`,
          labelEs: `Nav · ${meta.es}`,
          descEn: `Switch shell layout to ${styleId}`,
          descEs: `Cambiar diseño de navegación a ${styleId}`,
          groupEn: 'Navigation',
          groupEs: 'Navegación',
          keywords: `nav navigation layout sidebar dock rail ${styleId} ${meta.keywords}`,
          icon: Layout,
          isActive: () => devandNavStyle() === styleId,
          run: () => {
            closeCommandPalette(false);
            setDevandNavStyle(styleId);
            showToast(tr(`Navigation: ${meta.en}`, `Navegación: ${meta.es}`), 'info', { duration: 1800 });
          },
        };
      }),

      // All 19 devand-ui color palettes (searchable)
      ...THEME_META_LIST.map(
        (themeMeta): CommandEntry => ({
          id: `theme-${themeMeta.id}`,
          labelEn: `Theme · ${themeMeta.label}`,
          labelEs: `Tema · ${themeMeta.label}`,
          descEn: `Apply ${themeMeta.label} color palette`,
          descEs: `Aplicar paleta de color ${themeMeta.label}`,
          groupEn: 'Theme',
          groupEs: 'Tema',
          keywords: `theme tema palette paleta color ${themeMeta.id} ${themeMeta.label}`,
          icon: Palette,
          swatch: themeMeta.swatch,
          isActive: () => devandTheme() === themeMeta.id,
          run: () => {
            closeCommandPalette(false);
            setDevandTheme(themeMeta.id, true);
            showToast(tr(`Palette: ${themeMeta.label}`, `Paleta: ${themeMeta.label}`), 'info', {
              duration: 1800,
            });
          },
        })
      ),

      // All 28 board themes (searchable)
      ...BOARD_THEME_CATALOG.map(
        (boardMeta): CommandEntry => ({
          id: `board-${boardMeta.id}`,
          labelEn: `Board · ${boardMeta.labelEn}`,
          labelEs: `Tablero · ${boardMeta.labelEs}`,
          descEn: `Switch chessboard squares to ${boardMeta.labelEn}`,
          descEs: `Cambiar casillas del tablero a ${boardMeta.labelEs}`,
          groupEn: 'Board',
          groupEs: 'Tablero',
          keywords: `board tablero squares casillas theme ${boardMeta.id} ${boardMeta.category} ${boardMeta.labelEn} ${boardMeta.labelEs}`,
          icon: Palette,
          boardSwatch: [boardMeta.light, boardMeta.dark],
          isActive: () => boardPrefs().boardTheme === boardMeta.id,
          run: () => {
            closeCommandPalette(false);
            void updateBoardPrefs({
              boardTheme: boardMeta.id,
              customLightSquare: null,
              customDarkSquare: null,
            });
            showToast(tr(`Board: ${boardMeta.labelEn}`, `Tablero: ${boardMeta.labelEs}`), 'info', {
              duration: 1800,
            });
          },
        })
      ),
    ];

    return raw.map((item) => ({
      ...item,
      normEn: normalizeSearch(item.labelEn),
      normEs: normalizeSearch(item.labelEs),
      normDescEn: normalizeSearch(item.descEn),
      normDescEs: normalizeSearch(item.descEs),
      normGroupEn: normalizeSearch(item.groupEn),
      normGroupEs: normalizeSearch(item.groupEs),
      normKeywords: normalizeSearch(item.keywords),
    }));
  });

  const filteredCommands = createMemo<readonly IndexedCommandEntry[]>(() => {
    const all = indexedCommands();
    const normQuery = normalizeSearch(query().trim());
    if (!normQuery) {
      return all.filter((entry) => entry.defaultVisible);
    }

    const tokens = normQuery.split(/\s+/).filter(Boolean);
    if (!tokens.length) return all.filter((entry) => entry.defaultVisible);

    const isEs = lang() === 'es';
    const scored: Array<{ entry: IndexedCommandEntry; score: number; order: number }> = [];
    for (let i = 0; i < all.length; i++) {
      const entry = all[i];
      const score = scoreCommandEntry(entry, tokens, isEs);
      if (score > 0) {
        scored.push({ entry, score, order: i });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    return scored.slice(0, 28).map((s) => s.entry);
  });

  const activeCommandOptionId = () => {
    const item = filteredCommands()[cmdActiveIdx()];
    return item ? `cmdk-opt-${item.id}` : undefined;
  };

  // Clamp active highlight cleanly whenever filtered results shrink
  createEffect(() => {
    const len = filteredCommands().length;
    if (len === 0) {
      setCmdActiveIdx(0);
    } else if (cmdActiveIdx() >= len) {
      setCmdActiveIdx(len - 1);
    }
  });

  // Reset shell scroll containers whenever active route changes (prevents mobile/dock scroll leak)
  createEffect(() => {
    const _dest = activeDestination();
    if (_dest) {
      resetShellScroll();
    }
  });

  // Update <title> reactively on navigation or language change
  createEffect(() => {
    const pageName = t(activeNav().labelKey);
    if (typeof document !== 'undefined') {
      document.title = `${pageName} · DevandChess (${t('app.alpha')})`;
    }
  });

  // Command Palette: instant-kbd (0ms open & 0ms close per Emil Kowalski high-frequency rule)
  createEffect(() => {
    const open = commandOpen();
    const dlg = commandDialogEl;
    if (!dlg) return;
    if (open && !dlg.open) {
      if (!cmdkActivated()) setCmdkActivated(true);
      lastCmdTriggerEl =
        typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      setCmdActiveIdx(0);
      dlg.dataset.trigger = 'keyboard';
      dlg.showModal();
      searchInputEl?.focus();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  });

  // Global ? Keyboard Shortcuts modal: native instant-kbd <dialog> (0ms open & 0ms close, zero DevandPrimitives import)
  createEffect(() => {
    const open = shortcutsOpen();
    const dlg = shortcutsDialogEl;
    if (!dlg) return;
    if (open && !dlg.open) {
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      lastShortcutsTriggerEl = active instanceof HTMLElement && !dlg.contains(active) ? active : null;
      dlg.removeAttribute('data-closing');
      dlg.dataset.trigger = 'keyboard';
      dlg.dataset.modalAnim = 'instant-kbd';
      dlg.showModal();
      shortcutsCloseBtnEl?.focus({ preventScroll: true });
    } else if (!open && dlg.open) {
      dlg.close();
    }
  });

  const scrollCmdItem = (idx: number) => {
    cmdListEl?.querySelectorAll<HTMLButtonElement>('.cmdk-item')[idx]?.scrollIntoView({
      block: 'nearest',
    });
  };

  const handleCmdKeyNavigation = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette(true);
      return;
    }
    const list = filteredCommands();
    if (!list.length) return;
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key.toLowerCase() === 'n')) {
      e.preventDefault();
      const next = (cmdActiveIdx() + 1) % list.length;
      setCmdActiveIdx(next);
      scrollCmdItem(next);
    } else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key.toLowerCase() === 'p')) {
      e.preventDefault();
      const prev = (cmdActiveIdx() - 1 + list.length) % list.length;
      setCmdActiveIdx(prev);
      scrollCmdItem(prev);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setCmdActiveIdx(0);
      scrollCmdItem(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      const last = list.length - 1;
      setCmdActiveIdx(last);
      scrollCmdItem(last);
    } else if (e.key === 'Enter') {
      if (e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      const target = list[cmdActiveIdx()] ?? list[0];
      if (target) target.run();
    }
  };

  onMount(() => {
    ensureLiquidGooFilterDom();

    const cleanups = [
      initShellProgressivesLazy(shellRootEl ?? document),
      wireAccessibleDialogLazy(studioDialogEl ?? null),
    ];

    const shortcutsAc = new AbortController();
    const blockShortcutsBackdropScroll = (e: Event) => {
      if (e.target === shortcutsDialogEl) e.preventDefault();
    };
    shortcutsDialogEl?.addEventListener('wheel', blockShortcutsBackdropScroll, {
      passive: false,
      signal: shortcutsAc.signal,
    });
    shortcutsDialogEl?.addEventListener('touchmove', blockShortcutsBackdropScroll, {
      passive: false,
      signal: shortcutsAc.signal,
    });

    const mobileMedia =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 680px)')
        : null;
    const onMediaChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    if (mobileMedia) {
      setIsMobile(mobileMedia.matches);
      mobileMedia.addEventListener('change', onMediaChange);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (shortcutsOpen()) setShortcutsOpen(false);
        if (commandOpen()) {
          closeCommandPalette(true);
        } else {
          setCommandOpen(true);
        }
        return;
      }

      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableKeyboardTarget(e.target)) {
        if (shortcutsOpen()) {
          e.preventDefault();
          setShortcutsOpen(false);
          return;
        }
        if (!commandOpen() && !studioOpen() && !document.querySelector('dialog[open]')) {
          e.preventDefault();
          setShortcutsOpen(true);
          return;
        }
      }

      if (
        e.key === 'Escape' &&
        focusMode() &&
        !commandOpen() &&
        !studioOpen() &&
        !shortcutsOpen() &&
        !document.querySelector('dialog[open]')
      ) {
        setFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
      if (scrollResetRafId) {
        window.cancelAnimationFrame(scrollResetRafId);
        scrollResetRafId = 0;
      }
      shortcutsAc.abort();
      if (shortcutsDialogEl?.open) shortcutsDialogEl.close();
      mobileMedia?.removeEventListener('change', onMediaChange);
      window.removeEventListener('keydown', onKeyDown);
      for (const fn of cleanups) {
        try {
          fn();
        } catch {
          // ignore cleanup errors
        }
      }
    });
  });

  const kbdShortcutLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

  return (
    <div ref={shellRootEl} class="app-main" data-focus-mode={focusMode() ? 'true' : undefined}>
      <div ref={appContainerEl} class="app-container">
        {/* Main View (.app-view + .app-header + .app-view-content) */}
        <div ref={appViewEl} class="app-view">
          <div class="du-scroll-progress" aria-hidden="true" />

          {/* Crisp 44px studio top bar — context title + instant Command Palette & ghost utilities */}
          <header
            class="app-header"
            style={
              !isMobile() && navStyle() === 'style-3'
                ? { position: 'sticky', 'inset-block-start': '0', 'z-index': 'var(--z-header, 20)' }
                : undefined
            }
          >
            <div class="simple-container align-center gap-2 min-w-0 flex-1">
              <Show when={showHeaderBrand()}>
                <button
                  type="button"
                  onClick={() => selectDestination('home')}
                  onPointerEnter={() => prefetchDestination('home')}
                  onFocus={() => prefetchDestination('home')}
                  class="inline-flex items-center justify-center border-0 bg-transparent p-0 cursor-pointer shrink-0"
                  aria-label="DevandChess"
                  title={`DevandChess · ${t('app.tagline')}`}
                >
                  <img
                    src="/brand/devandchess-logo.png"
                    alt=""
                    aria-hidden="true"
                    width="22"
                    height="22"
                    class="dc-brand-icon"
                  />
                </button>
              </Show>
              <h1 class="app-header-title truncate">{t(activeNav().labelKey)}</h1>
              <Show when={focusMode()}>
                <DuTooltip text={tr('Exit Focus / Zen mode (Esc)', 'Salir del modo Enfoque / Zen (Esc)')}>
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      onClick={() => setFocusMode(false)}
                      class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact shrink-0"
                      aria-label={tr('Exit Focus mode', 'Salir del modo Enfoque')}
                    >
                      <Minimize2 class="h-3 w-3 opacity-80" aria-hidden="true" />
                      <span class="hidden sm:inline">Zen</span>
                      <kbd class="dc-kbd hidden sm:inline-flex">Esc</kbd>
                    </button>
                  )}
                </DuTooltip>
              </Show>
            </div>

            <div class="simple-container align-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                class="sm:hidden dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                aria-label={tr('Open command palette', 'Abrir paleta de comandos')}
              >
                <Search class="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <DuTooltip text={tr('Search or jump (Ctrl+K)', 'Buscar o ir a… (Ctrl+K)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => setCommandOpen(true)}
                    class="hidden sm:inline-flex dc-tool-btn dc-tool-btn--compact dc-tool-btn--search"
                    aria-label={tr('Open command palette', 'Abrir paleta de comandos')}
                  >
                    <span class="inline-flex items-center gap-1.5">
                      <Search class="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                      <span class="text-[12px] opacity-80">{tr('Search', 'Buscar')}</span>
                    </span>
                    <kbd class="dc-kbd">{kbdShortcutLabel}</kbd>
                  </button>
                )}
              </DuTooltip>

              <span
                class="hidden sm:block mx-1 h-3.5 w-px shrink-0"
                style={{ background: 'var(--border-hairline)' }}
                aria-hidden="true"
              />

              {/* Borderless inline EN | ES switcher (fixed width — 0px shift on toggle) */}
              <fieldset
                class="dc-lang-switch"
                aria-label={tr('Interface language', 'Idioma de la interfaz')}
                style={{ margin: 0 }}
              >
                <button
                  type="button"
                  class="dc-lang-switch__btn"
                  aria-pressed={lang() === 'en' ? 'true' : 'false'}
                  onClick={() => void switchLanguage('en')}
                  aria-label="English"
                >
                  EN
                </button>
                <button
                  type="button"
                  class="dc-lang-switch__btn"
                  aria-pressed={lang() === 'es' ? 'true' : 'false'}
                  onClick={() => void switchLanguage('es')}
                  aria-label="Español"
                >
                  ES
                </button>
              </fieldset>

              {/* Crisp inline KQRBN | RDTAC segmented control (0px shift on language toggle) */}
              <fieldset
                class="hidden md:inline-flex dc-lang-switch"
                aria-label={tr('Piece notation', 'Notación de piezas')}
                style={{ margin: 0 }}
              >
                <DuTooltip
                  text={tr(
                    'International notation (K, Q, R, B, N)',
                    'Notación internacional (K, Q, R, B, N)'
                  )}
                >
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      class="dc-lang-switch__btn tabular-nums"
                      aria-pressed={activeNotation() === 'en' ? 'true' : 'false'}
                      aria-label={tr('International notation KQRBN', 'Notación internacional KQRBN')}
                      onClick={() => handleNotationPick('en')}
                      style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '10.5px' }}
                    >
                      KQRBN
                    </button>
                  )}
                </DuTooltip>
                <DuTooltip
                  text={tr('Spanish notation (R, D, T, A, C)', 'Notación en español (R, D, T, A, C)')}
                >
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      class="dc-lang-switch__btn tabular-nums"
                      aria-pressed={activeNotation() === 'es' ? 'true' : 'false'}
                      aria-label={tr('Spanish notation RDTAC', 'Notación en español RDTAC')}
                      onClick={() => handleNotationPick('es')}
                      style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '10.5px' }}
                    >
                      RDTAC
                    </button>
                  )}
                </DuTooltip>
              </fieldset>

              <DuTooltip text={tr('Keyboard shortcuts (?)', 'Atajos de teclado (?)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => setShortcutsOpen(true)}
                    class="hidden sm:inline-flex dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                    aria-label={tr('Keyboard shortcuts', 'Atajos de teclado')}
                    aria-keyshortcuts="?"
                  >
                    <Keyboard class="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </DuTooltip>

              <DuTooltip
                text={
                  boardPrefs().soundEnabled
                    ? tr('Mute board sound', 'Silenciar sonido del tablero')
                    : tr('Enable board sound', 'Activar sonido del tablero')
                }
              >
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => void updateBoardPrefs({ soundEnabled: !boardPrefs().soundEnabled })}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                    aria-label={tr('Toggle board sound', 'Alternar sonido del tablero')}
                    aria-pressed={boardPrefs().soundEnabled ? 'true' : 'false'}
                  >
                    <Show
                      when={!boardPrefs().soundEnabled}
                      fallback={<Volume2 class="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      <VolumeX class="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                    </Show>
                  </button>
                )}
              </DuTooltip>

              <DuTooltip
                text={
                  resolvedScheme() === 'light'
                    ? tr('Switch to dark mode', 'Cambiar a modo oscuro')
                    : tr('Switch to light mode', 'Cambiar a modo claro')
                }
              >
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => void toggleUiTheme()}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                    aria-label={tr('Toggle light or dark mode', 'Alternar modo claro u oscuro')}
                  >
                    <Show
                      when={resolvedScheme() === 'light'}
                      fallback={<Sun class="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      <Moon class="h-3.5 w-3.5" aria-hidden="true" />
                    </Show>
                  </button>
                )}
              </DuTooltip>

              {/* Quick Customize theme color-dot trigger */}
              <DuTooltip
                text={tr(
                  'Quick Customize: presets, piece sets, boards & themes',
                  'Personalizar rápido: estilos, piezas, tableros y temas'
                )}
              >
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onPointerEnter={preloadQuickCustomize}
                    onFocus={preloadQuickCustomize}
                    onClick={(e) => openQuickCustomize(e.currentTarget)}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
                    aria-label={t('shell.quickCustomize')}
                  >
                    <span
                      class="dc-swatch-dot"
                      style={{ background: activeThemeSwatch() }}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </DuTooltip>
            </div>
          </header>

          <main
            ref={appViewContentEl}
            class="app-view-content"
            style={focusMode() ? { 'padding-block-end': '16px' } : undefined}
          >
            <div class="mx-auto w-full max-w-[1440px]">{props.children}</div>
          </main>
        </div>

        {/* Calm, airy 6-destination Navigation across ALL 7 devand-ui nav styles + mobile-style-1 */}
        <nav
          class={`app-nav ${navStyle()} mobile-style-1`}
          aria-label={tr('Primary', 'Principal')}
          aria-hidden={focusMode() ? 'true' : undefined}
          style={focusMode() ? { display: 'none' } : undefined}
        >
          <button
            type="button"
            class="nav-button first-button"
            aria-label="DevandChess"
            onPointerEnter={() => prefetchDestination('home')}
            onFocus={() => prefetchDestination('home')}
            onClick={() => selectDestination('home')}
            title={`DevandChess · ${t('app.tagline')} (${t('app.alpha')})`}
          >
            <img
              src="/brand/devandchess-logo.png"
              alt=""
              aria-hidden="true"
              width="24"
              height="24"
              class={isCompactNavBrand() ? 'brand-mark-mini dc-brand-icon' : 'dc-brand-icon'}
            />
            <span class="nav-name title-small font-semibold tracking-tight" translate="no">
              DevandChess
            </span>
          </button>

          <div class="nav-buttons-container">
            <For each={PRIMARY_NAV_ITEMS}>
              {(item) => {
                const Icon = item.icon;
                const isActive = () => item.id === activeDestination();
                const label = () => t(item.labelKey);
                return (
                  <button
                    type="button"
                    class="nav-button"
                    {...(isActive() ? { active: 'true' } : {})}
                    aria-current={isActive() ? 'page' : undefined}
                    aria-label={label()}
                    title={label()}
                    onPointerEnter={() => prefetchDestination(item.id)}
                    onFocus={() => prefetchDestination(item.id)}
                    onClick={() => selectDestination(item.id)}
                  >
                    <Icon class="du-icon h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span class="nav-name truncate">{label()}</span>
                  </button>
                );
              }}
            </For>
          </div>

          <div
            class="action-buttons-container"
            style={!isMobile() && navStyle() === 'style-2' ? { 'inset-inline-end': '16px' } : undefined}
          >
            <button
              type="button"
              class="nav-button action-button"
              title={t('shell.quickCustomize')}
              aria-label={t('shell.quickCustomize')}
              style={
                !isMobile() && navStyle() === 'style-2'
                  ? { 'max-inline-size': '100%', overflow: 'hidden', 'padding-inline': '16px' }
                  : !isMobile() && navStyle() === 'style-7'
                    ? { 'font-size': '14px', 'block-size': '36px' }
                    : undefined
              }
              onPointerEnter={() => {
                prefetchDestination('customize');
                preloadQuickCustomize();
              }}
              onFocus={() => {
                prefetchDestination('customize');
                preloadQuickCustomize();
              }}
              onClick={(e) => openQuickCustomize(e.currentTarget)}
            >
              <Palette class="du-icon h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span class="nav-name truncate">{t('shell.quickCustomize')}</span>
            </button>
          </div>
        </nav>
      </div>

      {/* 1. Command Palette (.du-dialog.du-cmdk — instant-kbd 0ms open & 0ms close) */}
      <dialog
        ref={commandDialogEl}
        class="du-dialog du-cmdk"
        data-trigger="keyboard"
        aria-labelledby="devandchess-cmdk-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        onCancel={(e) => {
          e.preventDefault();
          closeCommandPalette(true);
        }}
        onKeyDown={(e) => {
          if (e.defaultPrevented) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            closeCommandPalette(true);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
            handleCmdKeyNavigation(e);
            searchInputEl?.focus();
          }
        }}
        onClick={(e) => {
          if (e.target === commandDialogEl) {
            closeCommandPalette(true);
          }
        }}
        onClose={() => {
          setCommandOpen(false);
          setQuery('');
        }}
      >
        <div class="cmdk-panel">
          <h2 id="devandchess-cmdk-title" class="sr-only">
            {tr('DevandChess Command Palette', 'Paleta de comandos de DevandChess')}
          </h2>
          <div class="cmdk-header">
            <Search class="h-4 w-4 shrink-0 outline-text" aria-hidden="true" />
            <input
              ref={searchInputEl}
              type="search"
              name="command-palette-search"
              role="combobox"
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls="devandchess-cmdk-list"
              aria-activedescendant={activeCommandOptionId()}
              autocomplete="off"
              spellcheck={false}
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setCmdActiveIdx(0);
              }}
              onKeyDown={handleCmdKeyNavigation}
              placeholder={t('shell.cmdkPlaceholder')}
              class="cmdk-input"
            />
            <Show when={query().length > 0}>
              <button
                type="button"
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                aria-label={tr('Clear search', 'Limpiar búsqueda')}
                onClick={() => {
                  setQuery('');
                  setCmdActiveIdx(0);
                  searchInputEl?.focus();
                }}
              >
                <X class="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </Show>
            <span class="cmdk-kbd">ESC</span>
          </div>

          <Show when={commandOpen()}>
            <div
              ref={cmdListEl}
              id="devandchess-cmdk-list"
              class="cmdk-list"
              role="listbox"
              aria-label={tr('Commands and destinations', 'Comandos y destinos')}
            >
              <Show
                when={filteredCommands().length > 0}
                fallback={<div class="body-small outline-text padding-16">{t('shell.cmdkEmpty')}</div>}
              >
                <For each={filteredCommands()}>
                  {(item, idx) => {
                    const Icon = item.icon;
                    const active = () => item.isActive?.() ?? false;
                    return (
                      <button
                        id={`cmdk-opt-${item.id}`}
                        type="button"
                        role="option"
                        aria-selected={idx() === cmdActiveIdx() ? 'true' : 'false'}
                        onMouseEnter={() => {
                          setCmdActiveIdx(idx());
                          if (item.prefetch) prefetchDestination(item.prefetch);
                        }}
                        onClick={() => item.run()}
                        class="cmdk-item"
                      >
                        <span class="simple-container align-center gap-12" style={{ 'min-inline-size': '0' }}>
                          <Show
                            when={item.boardSwatch}
                            fallback={
                              <Show
                                when={item.swatch}
                                fallback={<Icon class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />}
                              >
                                {(hex) => (
                                  <span
                                    class="dc-swatch-dot shrink-0"
                                    style={{ background: hex() }}
                                    aria-hidden="true"
                                  />
                                )}
                              </Show>
                            }
                          >
                            {(pair) => (
                              <span
                                class="inline-block h-4 w-4 shrink-0 rounded-[4px]"
                                style={{
                                  background: `repeating-conic-gradient(${pair()[1]} 0% 25%, ${pair()[0]} 0% 50%) 50% / 8px 8px`,
                                  'box-shadow': '0 0 0 1px var(--border-strong) inset',
                                }}
                                aria-hidden="true"
                              />
                            )}
                          </Show>
                          <span class="simple-container direction-column" style={{ 'min-inline-size': '0' }}>
                            <span class="label-large on-surface-text truncate">
                              {lang() === 'es' ? item.labelEs : item.labelEn}
                            </span>
                            <span class="body-small outline-text truncate">
                              {lang() === 'es' ? item.descEs : item.descEn}
                            </span>
                          </span>
                        </span>
                        <span class="inline-flex items-center gap-1.5 shrink-0">
                          <Show when={active()}>
                            <Check class="h-3.5 w-3.5 primary-text" aria-hidden="true" />
                          </Show>
                          <Show when={item.shortcut}>
                            {(keyHint) => <kbd class="cmdk-kbd">{keyHint()}</kbd>}
                          </Show>
                          <span class="cmdk-kbd">{lang() === 'es' ? item.groupEs : item.groupEn}</span>
                        </span>
                      </button>
                    );
                  }}
                </For>
              </Show>
            </div>

            {/* Visible keyboard hints strip */}
            <div
              class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[11px] outline-text"
              style={{
                'border-block-start': '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
              }}
            >
              <div class="flex flex-wrap items-center gap-3">
                <span class="inline-flex items-center gap-1">
                  <kbd class="cmdk-kbd">↑↓</kbd>
                  <span>{tr('navigate', 'navegar')}</span>
                </span>
                <span class="inline-flex items-center gap-1">
                  <kbd class="cmdk-kbd">↵</kbd>
                  <span>{tr('run', 'ejecutar')}</span>
                </span>
                <span class="inline-flex items-center gap-1">
                  <kbd class="cmdk-kbd">Esc</kbd>
                  <span>{tr('close', 'cerrar')}</span>
                </span>
              </div>
              <span class="tabular-nums opacity-80">
                <Show
                  when={query().trim().length > 0}
                  fallback={tr('Type theme, board, nav or view…', 'Escribe tema, tablero, nav o vista…')}
                >
                  {`${filteredCommands().length} ${
                    filteredCommands().length === 1 ? tr('result', 'resultado') : tr('results', 'resultados')
                  }`}
                </Show>
              </span>
            </div>
          </Show>
        </div>
      </dialog>

      {/* 2. Quick Customize Drawer (radial-origin on Desktop, sheet-slide on Mobile; strictly lazy body) */}
      <dialog
        ref={studioDialogEl}
        class="du-dialog du-dialog--stage du-dialog--settings-stage"
        aria-labelledby="devandchess-studio-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => {
          setStudioOpen(false);
          if (lastStudioTriggerEl?.isConnected && !commandOpen()) {
            lastStudioTriggerEl.focus();
          }
          lastStudioTriggerEl = null;
        }}
      >
        <Show when={studioOpen()}>
          <div class="modal-window-container settings-modal-container">
            <div class="modal-window settings-modal increased">
              <div class="settings-panel">
                <aside class="settings-sidebar">
                  <div class="settings-sidebar__head">
                    <div class="flex items-center gap-2">
                      <img
                        src="/brand/devandchess-logo.png"
                        alt="DevandChess"
                        width="22"
                        height="22"
                        class="h-5 w-5 rounded-md"
                      />
                      <h2 id="devandchess-studio-title" class="settings-sidebar__title">
                        {t('shell.customize')}
                      </h2>
                    </div>
                    <button
                      type="button"
                      class="dc-tool-btn dc-tool-btn--icon"
                      aria-label={tr('Close Customize', 'Cerrar Personalizar')}
                      onClick={() => studioDialogEl && void closeModalLazy(studioDialogEl)}
                    >
                      <X class="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div onPointerEnter={preloadThemeStudio} onFocusIn={preloadThemeStudio}>
                    <DuPrettyTabs
                      orientation="vertical"
                      class="settings-tabs"
                      value={studioTab()}
                      onChange={setStudioTab}
                      ariaLabel={tr('Customize sections', 'Secciones de personalización')}
                      options={[
                        { id: 'board', label: t('customize.board') },
                        { id: 'appearance', label: tr('Theme', 'Tema') },
                        { id: 'shortcuts', label: t('shell.shortcuts') },
                      ]}
                    />
                  </div>

                  <div
                    class="mt-2 grid grid-cols-2 gap-1.5 pt-2.5 sm:mt-auto sm:flex sm:flex-col"
                    style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                  >
                    <button
                      type="button"
                      class="dc-tool-btn w-full justify-start"
                      onPointerEnter={() => prefetchDestination('customize')}
                      onFocus={() => prefetchDestination('customize')}
                      onClick={() => {
                        if (studioDialogEl) void closeModalLazy(studioDialogEl);
                        openCustomizeTab('engines');
                      }}
                    >
                      <Cpu class="h-3.5 w-3.5 opacity-75 shrink-0" aria-hidden="true" />
                      <span class="truncate">{tr('Engines & Profile', 'Motores y perfil')}</span>
                    </button>
                    <button
                      type="button"
                      class="dc-tool-btn dc-tool-btn--tonal w-full justify-start"
                      onPointerEnter={() => prefetchDestination('customize')}
                      onFocus={() => prefetchDestination('customize')}
                      onClick={() => {
                        if (studioDialogEl) void closeModalLazy(studioDialogEl);
                        openCustomizeTab('board');
                      }}
                    >
                      <SlidersHorizontal class="h-3.5 w-3.5 opacity-75 shrink-0" aria-hidden="true" />
                      <span class="truncate">{t('shell.openFullCustomize')}</span>
                    </button>
                  </div>
                </aside>

                <div class="settings-content" style={{ 'overscroll-behavior': 'contain' }}>
                  <Show when={studioTab() === 'board'}>
                    <div class="settings-tab-pane dc-view-enter">
                      <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} />}>
                        <LazyBoardStudio compact />
                      </Suspense>
                    </div>
                  </Show>

                  <Show when={studioTab() === 'appearance'}>
                    <div class="settings-tab-pane dc-view-enter">
                      <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} />}>
                        <LazyDuThemeStudio compact />
                      </Suspense>
                    </div>
                  </Show>

                  <Show when={studioTab() === 'shortcuts'}>
                    <div class="settings-tab-pane dc-view-enter space-y-3">
                      <div class="flex items-center justify-between gap-2 px-0.5">
                        <span class="title-small on-surface-text">
                          {tr('Keyboard Shortcuts', 'Atajos de teclado')}
                        </span>
                        <div class="inline-flex items-center gap-1.5">
                          <kbd class="dc-kbd">?</kbd>
                          <DuTag size="xs" mono>
                            {TOTAL_SHORTCUT_COUNT}
                          </DuTag>
                        </div>
                      </div>

                      <div class="space-y-2.5">
                        <For each={SHORTCUT_SECTIONS}>
                          {(sec) => (
                            <div class="content-box surface-container-low" style={{ padding: 0, gap: 0 }}>
                              <div
                                class="px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.04em] on-surface-variant-text"
                                style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                              >
                                {lang() === 'es' ? sec.titleEs : sec.titleEn}
                              </div>
                              <For each={sec.rows}>
                                {(row) => (
                                  <div class="dc-list-row py-2">
                                    <span class="body-small on-surface-variant-text">
                                      {lang() === 'es' ? row.es : row.en}
                                    </span>
                                    <kbd class="dc-kbd shrink-0">
                                      {lang() === 'es' ? (row.keysEs ?? row.keysEn) : row.keysEn}
                                    </kbd>
                                  </div>
                                )}
                              </For>
                            </div>
                          )}
                        </For>
                      </div>

                      <div class="content-box surface-container-low gap-1.5" style={{ padding: '12px 14px' }}>
                        <div class="flex items-center justify-between gap-2">
                          <span class="title-small on-surface-text">DevandChess</span>
                          <DuTag tone="primary" size="xs" mono>
                            0.1.0-alpha
                          </DuTag>
                        </div>
                        <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                          {tr(
                            '20 offline SVG piece sets, 28 boards, 12 one-click presets, 19 palettes, and local engines running privately on your machine.',
                            '20 sets de piezas SVG offline, 28 tableros, 12 estilos en un clic, 19 paletas y motores locales en tu equipo.'
                          )}
                        </p>
                      </div>
                    </div>
                  </Show>
                </div>
              </div>
            </div>
          </div>
        </Show>
      </dialog>

      {/* 3. Global ? Keyboard Shortcuts Overlay (native instant-kbd 0ms <dialog> — zero DevandPrimitives boot cost) */}
      <dialog
        ref={shortcutsDialogEl}
        class="du-dialog du-dialog--stage d2-universal-dialog dc-kbd-modal"
        data-trigger="keyboard"
        data-modal-anim="instant-kbd"
        aria-labelledby="devandchess-shortcuts-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        onCancel={(e) => {
          e.preventDefault();
          closeShortcutsModal();
        }}
        onPointerDown={(e) => {
          shortcutsPressedBackdrop = e.target === shortcutsDialogEl;
        }}
        onPointerUp={(e) => {
          const shouldDismiss = shortcutsPressedBackdrop && e.target === shortcutsDialogEl;
          shortcutsPressedBackdrop = false;
          if (shouldDismiss && shortcutsDialogEl?.open) {
            closeShortcutsModal();
          }
        }}
        onClose={() => {
          shortcutsPressedBackdrop = false;
          setShortcutsOpen(false);
          const target = lastShortcutsTriggerEl;
          lastShortcutsTriggerEl = null;
          if (target?.isConnected && !commandOpen() && !target.hasAttribute('disabled')) {
            target.focus({ preventScroll: true });
          }
        }}
      >
        <Show when={shortcutsOpen()}>
          <div class="modal-window-container">
            <div
              class="modal-window d2-modal-surface d2-modal--increased"
              style={{ 'overscroll-behavior': 'contain' }}
            >
              <div class="flex flex-col gap-3.5">
                <div
                  class="flex items-center justify-between gap-3 pb-2.5"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <div class="flex min-w-0 items-center gap-2">
                    <Keyboard class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                    <h2
                      id="devandchess-shortcuts-title"
                      class="truncate text-[15px] font-semibold tracking-[-0.015em] on-surface-text"
                      style={{ margin: 0 }}
                    >
                      {tr('Keyboard Shortcuts', 'Atajos de teclado')}
                    </h2>
                    <kbd class="dc-kbd shrink-0">?</kbd>
                  </div>
                  <button
                    ref={shortcutsCloseBtnEl}
                    type="button"
                    autofocus
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                    aria-label={tr('Close keyboard shortcuts', 'Cerrar atajos de teclado')}
                    onClick={closeShortcutsModal}
                  >
                    <X class="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div class="dc-kbd-grid">
                  <For each={SHORTCUT_SECTIONS}>
                    {(sec) => (
                      <section class="dc-kbd-col" aria-label={lang() === 'es' ? sec.titleEs : sec.titleEn}>
                        <h3 class="dc-kbd-col__title" style={{ margin: 0 }}>
                          {lang() === 'es' ? sec.titleEs : sec.titleEn}
                        </h3>
                        <For each={sec.rows}>
                          {(row) => (
                            <div class="dc-kbd-row">
                              <span class="min-w-0 truncate on-surface-variant-text">
                                {lang() === 'es' ? row.es : row.en}
                              </span>
                              <kbd class="dc-kbd shrink-0">
                                {lang() === 'es' ? (row.keysEs ?? row.keysEn) : row.keysEn}
                              </kbd>
                            </div>
                          )}
                        </For>
                      </section>
                    )}
                  </For>
                </div>

                <div
                  class="flex flex-wrap items-center justify-between gap-2 pt-2.5 text-[11.5px] outline-text"
                  style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                >
                  <span>
                    {tr(
                      'Hold Shift / Alt while right-dragging to change arrow color',
                      'Mantén Shift / Alt al arrastrar con clic derecho para cambiar color'
                    )}
                  </span>
                  <span class="inline-flex items-center gap-1.5 shrink-0">
                    <kbd class="dc-kbd">?</kbd>
                    <span>{tr('or', 'o')}</span>
                    <kbd class="dc-kbd">Esc</kbd>
                    <span>{tr('to close', 'para cerrar')}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </Show>
      </dialog>
    </div>
  );
}
