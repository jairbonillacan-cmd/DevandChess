import {
  BookOpen,
  Compass,
  Cpu,
  Crown,
  Database,
  Eye,
  Home,
  Library,
  Microscope,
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
import {
  closeModalLazy,
  ensureLiquidGooFilterDom,
  getThemeSwatch,
  initShellProgressivesLazy,
  openModalLazy,
  wireAccessibleDialogLazy,
} from '../../lib/devandRuntime';
import { lang, t, tr } from '../../lib/i18n';
import {
  activeDestination,
  boardPrefs,
  commandOpen,
  devandNavStyle,
  devandTheme,
  focusMode,
  type NavDestination,
  type NavModule,
  openCustomizeTab,
  prefetchDestination,
  profile,
  resolvedScheme,
  setCommandOpen,
  setModule,
  switchLanguage,
  toggleNotation,
  toggleUiTheme,
  updateBoardPrefs,
} from '../../store/appStore';
import { DuPrettyTabs, DuSkeletonReveal, DuTag, DuTooltip } from '../devand/DuShellPrimitives';

const LazyBoardStudio = lazy(() => import('../board/BoardStudio').then((m) => ({ default: m.BoardStudio })));
const LazyDuThemeStudio = lazy(() =>
  import('../devand/DuThemeStudio').then((m) => ({ default: m.DuThemeStudio }))
);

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
  run: () => void;
}

const SHORTCUT_ROWS: ReadonlyArray<{ en: string; es: string; keysEn: string; keysEs?: string }> = [
  { en: 'Quick jump palette', es: 'Paleta de acceso rápido', keysEn: 'Ctrl + K' },
  { en: 'Step through moves in Analyze', es: 'Navegar jugadas en Analizar', keysEn: '← / → / Home / End' },
  { en: 'Flip board', es: 'Voltear tablero', keysEn: 'F' },
  { en: 'Pause / resume engine', es: 'Pausar / reanudar motor', keysEn: 'Space', keysEs: 'Espacio' },
  { en: 'Show opponent threat arrow', es: 'Mostrar flecha de amenaza rival', keysEn: 'X' },
  { en: 'Toggle tactical heatmap', es: 'Activar mapa táctico', keysEn: 'H' },
  { en: 'Practice vs engine from position', es: 'Practicar vs motor desde aquí', keysEn: 'P' },
  { en: 'Focus / Zen mode (hide sidebar)', es: 'Modo Enfoque / Zen', keysEn: 'Z' },
  { en: 'Paste board screenshot in PDF Scanner', es: 'Pegar diagrama en Escáner PDF', keysEn: 'Ctrl + V' },
];

export interface AppShellProps {
  children: JSX.Element;
}

export function AppShell(props: AppShellProps) {
  const [query, setQuery] = createSignal('');
  const [cmdActiveIdx, setCmdActiveIdx] = createSignal(0);
  const [studioOpen, setStudioOpen] = createSignal(false);
  const [studioTab, setStudioTab] = createSignal<'board' | 'appearance' | 'shortcuts'>('board');

  let shellRootEl: HTMLDivElement | undefined;
  let commandDialogEl: HTMLDialogElement | undefined;
  let cmdListEl: HTMLDivElement | undefined;
  let searchInputEl: HTMLInputElement | undefined;
  let studioDialogEl: HTMLDialogElement | undefined;

  const activeNav = createMemo(
    () => PRIMARY_NAV_ITEMS.find((n) => n.id === activeDestination()) ?? PRIMARY_NAV_ITEMS[0]
  );

  const activeThemeSwatch = createMemo(() => getThemeSwatch(devandTheme()));

  const selectDestination = (target: NavModule) => {
    setModule(target);
    setCommandOpen(false);
    setQuery('');
  };

  const openQuickCustomize = (originEl?: HTMLElement | null) => {
    const dlg = studioDialogEl;
    if (!dlg) return;
    setStudioTab('board');
    setStudioOpen(true);
    void openModalLazy(dlg, {
      variant: 'liquid-goo',
      originEl: originEl ?? null,
    });
  };

  const commandEntries = createMemo<readonly CommandEntry[]>(() => [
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
      run: () => {
        openCustomizeTab('board');
        setCommandOpen(false);
        setQuery('');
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
      run: () => {
        openCustomizeTab('appearance');
        setCommandOpen(false);
        setQuery('');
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
      run: () => {
        openCustomizeTab('engines');
        setCommandOpen(false);
        setQuery('');
      },
    },
  ]);

  const filteredCommands = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return commandEntries();
    return commandEntries().filter(
      (c) =>
        c.labelEn.toLowerCase().includes(q) ||
        c.labelEs.toLowerCase().includes(q) ||
        c.descEn.toLowerCase().includes(q) ||
        c.descEs.toLowerCase().includes(q) ||
        c.keywords.includes(q)
    );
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
      setCmdActiveIdx(0);
      dlg.dataset.trigger = 'keyboard';
      dlg.showModal();
      searchInputEl?.focus();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  });

  const scrollCmdItem = (idx: number) => {
    cmdListEl?.querySelectorAll<HTMLButtonElement>('.cmdk-item')[idx]?.scrollIntoView({
      block: 'nearest',
    });
  };

  onMount(() => {
    ensureLiquidGooFilterDom();

    const cleanups = [
      initShellProgressivesLazy(shellRootEl ?? document),
      wireAccessibleDialogLazy(commandDialogEl ?? null),
      wireAccessibleDialogLazy(studioDialogEl ?? null),
    ];

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen(!commandOpen());
      }
    };
    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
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

  const notationDisplay = () => (profile()?.notation === 'es' ? 'RDTAC' : 'KQRBN');
  const kbdShortcutLabel =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl K';

  return (
    <div ref={shellRootEl} class="app-main" data-focus-mode={focusMode() ? 'true' : undefined}>
      <div class="app-container">
        {/* Main View (.app-view + .app-header + .app-view-content) */}
        <div class="app-view">
          <div class="du-scroll-progress" aria-hidden="true" />

          {/* Crisp 44px studio top bar — context title + instant Command Palette & ghost utilities */}
          <header class="app-header">
            <div class="simple-container align-center gap-2 min-w-0 flex-1">
              <img
                src="/brand/devandchess-logo.png"
                alt="DevandChess"
                width="22"
                height="22"
                class="dc-brand-icon sm:hidden"
              />
              <h1 class="app-header-title truncate">{t(activeNav().labelKey)}</h1>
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

              {/* Borderless inline EN | ES switcher */}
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

              <DuTooltip
                text={
                  profile()?.notation === 'es'
                    ? tr(
                        'Notation: Spanish (RDTAC) — switch to KQRBN',
                        'Notación: Español (RDTAC) — cambiar a KQRBN'
                      )
                    : tr(
                        'Notation: International (KQRBN) — switch to RDTAC',
                        'Notación: Internacional (KQRBN) — cambiar a RDTAC'
                      )
                }
              >
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => void toggleNotation()}
                    class="hidden md:inline-flex dc-tool-btn dc-tool-btn--compact tabular-nums"
                    aria-label={tr('Toggle piece notation', 'Cambiar notación de piezas')}
                    aria-pressed={profile()?.notation === 'es' ? 'true' : 'false'}
                    style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '11px' }}
                  >
                    {notationDisplay()}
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

          <main class="app-view-content">
            <div class="mx-auto w-full max-w-[1440px]">{props.children}</div>
          </main>
        </div>

        {/* Calm, airy 6-destination Navigation with instant hover/focus chunk prefetch */}
        <nav class={`app-nav ${devandNavStyle()} mobile-style-1`} aria-label={tr('Primary', 'Principal')}>
          <button
            type="button"
            class="nav-button first-button"
            onPointerEnter={() => prefetchDestination('home')}
            onFocus={() => prefetchDestination('home')}
            onClick={() => selectDestination('home')}
            title={`DevandChess · ${t('app.tagline')} (${t('app.alpha')})`}
          >
            <img
              src="/brand/devandchess-logo.png"
              alt="DevandChess"
              width="24"
              height="24"
              class="brand-mark-mini dc-brand-icon"
            />
            <img
              src="/brand/devandchess-logo.png"
              alt="DevandChess"
              width="24"
              height="24"
              class="dc-brand-icon"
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

          <div class="action-buttons-container">
            <button
              type="button"
              class="nav-button action-button"
              title={t('shell.quickCustomize')}
              aria-label={t('shell.quickCustomize')}
              onPointerEnter={() => prefetchDestination('customize')}
              onClick={(e) => openQuickCustomize(e.currentTarget)}
            >
              <Palette class="du-icon h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span class="nav-name truncate">{t('shell.quickCustomize')}</span>
            </button>
          </div>
        </nav>
      </div>

      {/* 1. Command Palette (.du-dialog.du-cmdk — instant-kbd 0ms) */}
      <dialog
        ref={commandDialogEl}
        class="du-dialog du-cmdk"
        data-trigger="keyboard"
        aria-labelledby="devandchess-cmdk-title"
        {...({ closedby: 'any' } as Record<string, string>)}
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
              autocomplete="off"
              spellcheck={false}
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setCmdActiveIdx(0);
              }}
              onKeyDown={(e) => {
                const list = filteredCommands();
                if (!list.length) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  const next = (cmdActiveIdx() + 1) % list.length;
                  setCmdActiveIdx(next);
                  scrollCmdItem(next);
                } else if (e.key === 'ArrowUp') {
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
              }}
              placeholder={t('shell.cmdkPlaceholder')}
              class="cmdk-input"
            />
            <span class="cmdk-kbd">ESC</span>
          </div>

          <div ref={cmdListEl} class="cmdk-list" role="listbox" aria-label={tr('Destinations', 'Destinos')}>
            <Show
              when={filteredCommands().length > 0}
              fallback={<div class="body-small outline-text padding-16">{t('shell.cmdkEmpty')}</div>}
            >
              <For each={filteredCommands()}>
                {(item, idx) => {
                  const Icon = item.icon;
                  return (
                    <button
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
                        <Icon class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                        <span class="simple-container direction-column" style={{ 'min-inline-size': '0' }}>
                          <span class="label-large on-surface-text">
                            {lang() === 'es' ? item.labelEs : item.labelEn}
                          </span>
                          <span class="body-small outline-text truncate">
                            {lang() === 'es' ? item.descEs : item.descEn}
                          </span>
                        </span>
                      </span>
                      <span class="cmdk-kbd">{lang() === 'es' ? item.groupEs : item.groupEn}</span>
                    </button>
                  );
                }}
              </For>
            </Show>
          </div>
        </div>
      </dialog>

      {/* 2. Quick Customize Modal (#liquidModalGoo) — lazily loads studio panels on open */}
      <dialog
        ref={studioDialogEl}
        class="du-dialog du-dialog--stage du-dialog--settings-stage"
        aria-labelledby="devandchess-studio-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        onClose={() => setStudioOpen(false)}
      >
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

                <div
                  class="mt-2 space-y-1.5 pt-2.5 sm:mt-auto"
                  style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                >
                  <button
                    type="button"
                    class="dc-tool-btn w-full justify-start"
                    onPointerEnter={() => prefetchDestination('customize')}
                    onClick={() => {
                      if (studioDialogEl) void closeModalLazy(studioDialogEl);
                      openCustomizeTab('engines');
                    }}
                  >
                    <Cpu class="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    <span>{tr('Engines & Profile', 'Motores y perfil')}</span>
                  </button>
                  <button
                    type="button"
                    class="dc-tool-btn dc-tool-btn--tonal w-full justify-start"
                    onPointerEnter={() => prefetchDestination('customize')}
                    onClick={() => {
                      if (studioDialogEl) void closeModalLazy(studioDialogEl);
                      openCustomizeTab('board');
                    }}
                  >
                    <SlidersHorizontal class="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    <span>{t('shell.openFullCustomize')}</span>
                  </button>
                </div>
              </aside>

              <div class="settings-content" style={{ 'overscroll-behavior': 'contain' }}>
                <Show when={studioOpen() && studioTab() === 'board'}>
                  <div class="settings-tab-pane dc-view-enter">
                    <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} />}>
                      <LazyBoardStudio compact />
                    </Suspense>
                  </div>
                </Show>

                <Show when={studioOpen() && studioTab() === 'appearance'}>
                  <div class="settings-tab-pane dc-view-enter">
                    <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} />}>
                      <LazyDuThemeStudio compact />
                    </Suspense>
                  </div>
                </Show>

                <Show when={studioTab() === 'shortcuts'}>
                  <div class="settings-tab-pane dc-view-enter space-y-3">
                    <div class="content-box surface-container-low" style={{ padding: 0, gap: 0 }}>
                      <div
                        class="flex items-center justify-between px-3.5 py-2.5"
                        style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                      >
                        <span class="title-small on-surface-text">
                          {tr('Keyboard Shortcuts', 'Atajos de teclado')}
                        </span>
                        <DuTag size="xs" mono>
                          {SHORTCUT_ROWS.length}
                        </DuTag>
                      </div>
                      <For each={SHORTCUT_ROWS}>
                        {(row) => (
                          <div class="dc-list-row py-2">
                            <span class="body-small on-surface-variant-text">
                              {lang() === 'es' ? row.es : row.en}
                            </span>
                            <kbd class="cmdk-kbd shrink-0">
                              {lang() === 'es' ? (row.keysEs ?? row.keysEn) : row.keysEn}
                            </kbd>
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
      </dialog>
    </div>
  );
}
