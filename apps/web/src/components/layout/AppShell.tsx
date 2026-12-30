import {
  closeModal,
  ensureLiquidGooFilter,
  initDetailsNameFallback,
  initFocusgroupMenuFallback,
  initScrollProgressFallback,
  initTooltipsAndToggletips,
  installInvokerCommandsFallback,
  openModal,
  THEMES,
  wireAccessibleDialog,
} from 'devand-ui';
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
import { lang, t, tr } from '../../lib/i18n';
import {
  activeDestination,
  boardPrefs,
  commandOpen,
  devandNavStyle,
  devandTheme,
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
import { DuPrettyTabs, DuTooltip } from '../devand/DuShellPrimitives';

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

export interface AppShellProps {
  children: JSX.Element;
}

export function AppShell(props: AppShellProps) {
  const [query, setQuery] = createSignal('');
  const [cmdActiveIdx, setCmdActiveIdx] = createSignal(0);
  const [cmdTriggerSource, setCmdTriggerSource] = createSignal<'pointer' | 'keyboard'>('pointer');
  const [studioOpen, setStudioOpen] = createSignal(false);
  const [studioTab, setStudioTab] = createSignal<'board' | 'appearance' | 'shortcuts'>('board');

  let shellRootEl: HTMLDivElement | undefined;
  let commandDialogEl: HTMLDialogElement | undefined;
  let searchInputEl: HTMLInputElement | undefined;
  let studioDialogEl: HTMLDialogElement | undefined;

  const activeNav = createMemo(
    () => PRIMARY_NAV_ITEMS.find((n) => n.id === activeDestination()) ?? PRIMARY_NAV_ITEMS[0]
  );

  const activeThemeSwatch = createMemo(
    () => THEMES.find((item) => item.id === devandTheme())?.swatch ?? 'var(--md-sys-color-primary)'
  );

  const selectDestination = (target: NavModule) => {
    setModule(target);
    setCommandOpen(false);
    setQuery('');
  };

  const openQuickCustomize = (originEl?: HTMLElement | null) => {
    if (!studioDialogEl) return;
    setStudioTab('board');
    setStudioOpen(true);
    openModal(studioDialogEl, {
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
      descEn: 'Instant presets, 14 piece sets and 18 board themes',
      descEs: 'Estilos en un clic, 14 sets de piezas y 18 tableros',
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

  // Sync Command Palette <dialog>
  createEffect(() => {
    const open = commandOpen();
    const dlg = commandDialogEl;
    if (!dlg) return;
    if (open && !dlg.open) {
      setCmdActiveIdx(0);
      openModal(dlg, {
        variant: cmdTriggerSource() === 'keyboard' ? 'instant-kbd' : 'fade-scale',
        triggerSource: cmdTriggerSource(),
      });
      requestAnimationFrame(() => searchInputEl?.focus());
    } else if (!open && dlg.open) {
      void closeModal(dlg);
    }
  });

  onMount(() => {
    ensureLiquidGooFilter();

    const cleanups = [
      installInvokerCommandsFallback(shellRootEl ?? document),
      initDetailsNameFallback(shellRootEl ?? document),
      initFocusgroupMenuFallback(shellRootEl ?? document),
      initScrollProgressFallback(shellRootEl ?? document),
      initTooltipsAndToggletips(shellRootEl ?? document),
      wireAccessibleDialog(commandDialogEl ?? null),
      wireAccessibleDialog(studioDialogEl ?? null),
    ];

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdTriggerSource('keyboard');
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
    <div ref={shellRootEl} class="app-main">
      <div class="app-container">
        {/* Main View (.app-view + .app-header + .app-view-content) */}
        <div class="app-view">
          <div class="du-scroll-progress" aria-hidden="true" />

          {/* Calm, borderless 52px toolbar — ONE tonal search field + quiet ghost controls */}
          <header class="app-header">
            <div class="simple-container align-center gap-2 min-w-0 flex-1">
              <img
                src="/brand/devandchess-logo.png"
                alt="DevandChess"
                width="24"
                height="24"
                class="dc-brand-icon sm:hidden"
              />
              <h1 class="app-header-title truncate">{t(activeNav().labelKey)}</h1>
            </div>

            <div class="simple-container align-center gap-1 shrink-0">
              <DuTooltip text={tr('Search or jump (Ctrl+K)', 'Buscar o ir a… (Ctrl+K)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => {
                      setCmdTriggerSource('pointer');
                      setCommandOpen(true);
                    }}
                    class="hidden sm:inline-flex dc-tool-btn dc-tool-btn--search"
                    aria-label={tr('Open command palette', 'Abrir paleta de comandos')}
                  >
                    <span class="inline-flex items-center gap-2">
                      <Search class="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                      <span class="text-[12px] opacity-80">{tr('Search…', 'Buscar…')}</span>
                    </span>
                    <kbd class="dc-kbd">{kbdShortcutLabel}</kbd>
                  </button>
                )}
              </DuTooltip>

              <span
                class="hidden sm:block mx-1 h-4 w-px shrink-0"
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
                text={tr(
                  'Piece notation: International (KQRBN) / Spanish (RDTAC)',
                  'Notación: Internacional (KQRBN) / Español (RDTAC)'
                )}
              >
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() => void toggleNotation()}
                    class="hidden md:inline-flex dc-tool-btn tabular-nums"
                    aria-label={tr('Toggle piece notation', 'Cambiar notación de piezas')}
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
                    class="dc-tool-btn dc-tool-btn--icon"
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
                    class="dc-tool-btn dc-tool-btn--icon"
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

              {/* Sleek subtle Theme color-dot trigger */}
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
                    class="dc-tool-btn dc-tool-btn--icon"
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
            <span class="dc-alpha-pill">{t('app.alpha')}</span>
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

      {/* 1. Command Palette (.du-dialog.du-cmdk) */}
      <dialog
        ref={commandDialogEl}
        class="du-dialog du-cmdk"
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
                  setCmdActiveIdx((i) => (i + 1) % list.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setCmdActiveIdx((i) => (i - 1 + list.length) % list.length);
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

          <div class="cmdk-list" role="listbox" aria-label={tr('Destinations', 'Destinos')}>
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
                    onClick={() => studioDialogEl && void closeModal(studioDialogEl)}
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
                    { id: 'appearance', label: t('customize.appearance') },
                    { id: 'shortcuts', label: t('shell.shortcuts') },
                  ]}
                />

                <div class="mt-2 sm:mt-auto">
                  <button
                    type="button"
                    class="dc-tool-btn w-full justify-center"
                    onPointerEnter={() => prefetchDestination('customize')}
                    onClick={() => {
                      if (studioDialogEl) void closeModal(studioDialogEl);
                      openCustomizeTab('board');
                    }}
                  >
                    <SlidersHorizontal class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('shell.openFullCustomize')}</span>
                  </button>
                </div>
              </aside>

              <div class="settings-content" style={{ 'overscroll-behavior': 'contain' }}>
                <Show when={studioOpen() && studioTab() === 'board'}>
                  <div class="settings-tab-pane">
                    <Suspense
                      fallback={
                        <div class="h-48 rounded-xl surface-container-low opacity-60" aria-busy="true" />
                      }
                    >
                      <LazyBoardStudio compact />
                    </Suspense>
                  </div>
                </Show>

                <Show when={studioOpen() && studioTab() === 'appearance'}>
                  <div class="settings-tab-pane">
                    <Suspense
                      fallback={
                        <div class="h-48 rounded-xl surface-container-low opacity-60" aria-busy="true" />
                      }
                    >
                      <LazyDuThemeStudio compact />
                    </Suspense>
                  </div>
                </Show>

                <Show when={studioTab() === 'shortcuts'}>
                  <div class="settings-tab-pane">
                    <div class="settings-agent-card">
                      <div class="title-small on-surface-text">
                        {tr('Keyboard Shortcuts', 'Atajos de teclado')}
                      </div>
                      <div class="simple-container direction-column gap-8 body-small on-surface-variant-text">
                        <div class="simple-container justify-between align-center">
                          <span>{tr('Quick jump palette', 'Paleta de acceso rápido')}</span>
                          <kbd class="cmdk-kbd">Ctrl + K</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>{tr('Step through moves in Analyze', 'Navegar jugadas en Analizar')}</span>
                          <kbd class="cmdk-kbd">← / → / Home / End</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>{tr('Flip board', 'Voltear tablero')}</span>
                          <kbd class="cmdk-kbd">F</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>{tr('Pause / resume engine', 'Pausar / reanudar motor')}</span>
                          <kbd class="cmdk-kbd">{tr('Space', 'Espacio')}</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>
                            {tr('Paste board screenshot in PDF Scanner', 'Pegar diagrama en Escáner PDF')}
                          </span>
                          <kbd class="cmdk-kbd">Ctrl + V</kbd>
                        </div>
                      </div>
                    </div>

                    <div class="settings-agent-card settings-agent-card--outlined">
                      <div class="title-small on-surface-text">DevandChess · Alpha (0.1.0-alpha)</div>
                      <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                        {tr(
                          '14 offline SVG piece sets, 18 boards, 6 one-click presets, 19 palettes, and local engines running privately on your machine.',
                          '14 sets de piezas SVG offline, 18 tableros, 6 estilos en un clic, 19 paletas y motores locales en tu equipo.'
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
