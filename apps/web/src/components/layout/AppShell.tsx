import {
  closeModal,
  ensureLiquidGooFilter,
  initBottomSheet,
  initDetailsNameFallback,
  initFocusgroupMenuFallback,
  initScrollProgressFallback,
  initTooltipsAndToggletips,
  installInvokerCommandsFallback,
  openModal,
  openNavMenu,
  THEMES,
  wireAccessibleDialog,
} from 'devand-ui';
import {
  BookOpen,
  Compass,
  Crown,
  Database,
  Eye,
  GraduationCap,
  LayoutDashboard,
  Library,
  Microscope,
  Moon,
  MoreHorizontal,
  Palette,
  Search,
  Settings,
  Sun,
  Swords,
  Target,
  Volume2,
  VolumeX,
  X,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, type JSX, onCleanup, onMount, Show } from 'solid-js';
import {
  activeModule,
  bloodStatus,
  boardPrefs,
  commandOpen,
  devandNavStyle,
  devandTheme,
  type NavModule,
  profile,
  resolvedScheme,
  setCommandOpen,
  setModule,
  toggleNotation,
  toggleUiTheme,
  updateBoardPrefs,
} from '../../store/appStore';
import { BoardStudio } from '../board/BoardStudio';
import { DuPrettyTabs, DuRollingNumber } from '../devand/DevandPrimitives';
import { DuThemeStudio } from '../devand/DuThemeStudio';

interface NavItem {
  id: NavModule;
  label: string;
  shortLabel: string;
  shortDesc: string;
  group: 'primary' | 'secondary';
  icon: typeof LayoutDashboard;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Panel diario',
    shortLabel: 'Panel',
    shortDesc: 'Rutina, diagnóstico y ruta de 4 etapas',
    group: 'primary',
    icon: LayoutDashboard,
  },
  {
    id: 'analysis',
    label: 'Laboratorio',
    shortLabel: 'Lab',
    shortDesc: 'Multi-pestaña, Stockfish 19, Lc0 GPU, Maia-3 y Explorador',
    group: 'primary',
    icon: Microscope,
  },
  {
    id: 'tactics',
    label: 'Táctica y Woodpecker',
    shortLabel: 'Táctica',
    shortDesc: '50,000 puzzles Parquet, ciclos y FSRS',
    group: 'primary',
    icon: Target,
  },
  {
    id: 'openings',
    label: 'Repertorios',
    shortLabel: 'Aperturas',
    shortDesc: 'Árboles FSRS y Explorador ECO',
    group: 'primary',
    icon: Compass,
  },
  {
    id: 'endgames',
    label: 'Finales',
    shortLabel: 'Finales',
    shortDesc: '32 finales y Tablebase Syzygy',
    group: 'primary',
    icon: Crown,
  },
  {
    id: 'play',
    label: 'Sparring y torneos',
    shortLabel: 'Sparring',
    shortDesc: 'Maia-3, Stockfish, Lc0 y Coach',
    group: 'primary',
    icon: Swords,
  },
  {
    id: 'calculation',
    label: 'Visualización',
    shortLabel: 'Cálculo',
    shortDesc: 'Coordenadas, escáner Blood y Kotov',
    group: 'secondary',
    icon: Eye,
  },
  {
    id: 'books',
    label: 'Lector PDF',
    shortLabel: 'PDF ONNX',
    shortDesc: 'Libros y escáner de diagramas ONNX',
    group: 'secondary',
    icon: BookOpen,
  },
  {
    id: 'database',
    label: 'Mis partidas',
    shortLabel: 'Partidas',
    shortDesc: 'Lichess, Chess.com y preparación rival',
    group: 'secondary',
    icon: Database,
  },
  {
    id: 'studies',
    label: 'Torneos y estudios',
    shortLabel: 'Estudios',
    shortDesc: 'Torneos en Vivo GM, Clásicas y cuadernos',
    group: 'secondary',
    icon: Library,
  },
  {
    id: 'settings',
    label: 'Motores y ajustes',
    shortLabel: 'Ajustes',
    shortDesc: 'Tablero, piezas, Triple Motor, Blood Core y devand-ui',
    group: 'secondary',
    icon: Settings,
  },
];

const PRIMARY_NAV = NAV_ITEMS.filter((n) => n.group === 'primary');
const SECONDARY_NAV = NAV_ITEMS.filter((n) => n.group === 'secondary');

export interface AppShellProps {
  children: JSX.Element;
}

export function AppShell(props: AppShellProps) {
  const [query, setQuery] = createSignal('');
  const [cmdActiveIdx, setCmdActiveIdx] = createSignal(0);
  const [cmdTriggerSource, setCmdTriggerSource] = createSignal<'pointer' | 'keyboard'>('pointer');
  const [studioOpen, setStudioOpen] = createSignal(false);
  const [studioTab, setStudioTab] = createSignal<'appearance' | 'board' | 'shortcuts'>('appearance');

  let shellRootEl: HTMLDivElement | undefined;
  let commandDialogEl: HTMLDialogElement | undefined;
  let searchInputEl: HTMLInputElement | undefined;
  let studioDialogEl: HTMLDialogElement | undefined;
  let navMenuDialogEl: HTMLDialogElement | undefined;
  let mobileSheetEl: HTMLDialogElement | undefined;

  const activeNav = createMemo(() => NAV_ITEMS.find((n) => n.id === activeModule()) ?? NAV_ITEMS[0]);
  const activeThemeLabel = createMemo(
    () => THEMES.find((t) => t.id === devandTheme())?.label ?? devandTheme()
  );

  const filteredNav = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        n.shortDesc.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q)
    );
  });

  const selectModule = (id: NavModule) => {
    setModule(id);
    setCommandOpen(false);
    setQuery('');
    if (navMenuDialogEl?.open) void closeModal(navMenuDialogEl);
    if (mobileSheetEl?.open) void closeModal(mobileSheetEl);
  };

  const openStudioModal = (originEl?: HTMLElement | null) => {
    if (!studioDialogEl) return;
    if (navMenuDialogEl?.open) void closeModal(navMenuDialogEl);
    if (mobileSheetEl?.open) void closeModal(mobileSheetEl);
    setStudioOpen(true);
    openModal(studioDialogEl, {
      variant: 'liquid-goo',
      originEl: originEl ?? null,
    });
  };

  const openQuickNavMenu = (originEl: HTMLElement) => {
    if (typeof window !== 'undefined' && window.innerWidth <= 680) {
      if (mobileSheetEl && !mobileSheetEl.open) {
        openModal(mobileSheetEl, { variant: 'sheet-slide' });
      }
      return;
    }
    if (navMenuDialogEl) {
      openNavMenu(navMenuDialogEl, originEl);
    }
  };

  // Sincronizar Command Palette <dialog class="du-dialog du-cmdk">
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
      wireAccessibleDialog(navMenuDialogEl ?? null),
      initBottomSheet(mobileSheetEl ?? null),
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
          // ignore cleanup error
        }
      }
    });
  });

  const isSidebarStyle = () =>
    devandNavStyle() === 'style-1' || devandNavStyle() === 'style-4' || devandNavStyle() === 'style-6';

  return (
    <div ref={shellRootEl} class="app-main">
      <div class="app-container">
        {/* Vista Principal (.app-view + .app-header + .app-view-content) */}
        <div class="app-view">
          <div class="du-scroll-progress" aria-hidden="true" />

          <header class="app-header">
            <div class="simple-container align-center gap-10" style={{ 'min-inline-size': '0' }}>
              <img src="/brand/devandchess-logo.png" alt="DevandChess" class="dc-brand-icon sm:hidden" />
              <h1 class="app-header-title truncate">{activeNav().label}</h1>
              <span class="hidden xl:inline body-small outline-text truncate">{activeNav().shortDesc}</span>
            </div>

            <div class="simple-container align-center gap-8 wrap">
              <button
                type="button"
                onClick={() => {
                  setCmdTriggerSource('pointer');
                  setCommandOpen(true);
                }}
                class="hidden sm:inline-flex style-7 slim rounded surface-container anim-ripple"
                title="Ir rápido a un módulo (Ctrl+K)"
              >
                <Search class="h-3.5 w-3.5" />
                <span>Ir a módulo</span>
                <kbd class="cmdk-kbd">Ctrl K</kbd>
              </button>

              <button
                type="button"
                onClick={() => void toggleNotation()}
                class="style-7 slim rounded surface-container anim-ripple"
                title="Alternar notación algebraica Español (R,D,T,A,C) / Internacional (K,Q,R,B,N)"
              >
                <span class="tabular-nums">{profile()?.notation === 'en' ? 'EN · KQRBN' : 'ES · RDTAC'}</span>
              </button>

              <button
                type="button"
                onClick={() => void updateBoardPrefs({ soundEnabled: !boardPrefs().soundEnabled })}
                class="style-7 for-icon small rounded surface-container anim-ripple"
                aria-label="Alternar sonido del tablero"
                title="Sonido del tablero"
              >
                <Show when={!boardPrefs().soundEnabled} fallback={<Volume2 class="h-4 w-4" />}>
                  <VolumeX class="h-4 w-4" />
                </Show>
              </button>

              <button
                type="button"
                onClick={() => void toggleUiTheme()}
                class="style-7 for-icon small rounded surface-container anim-ripple"
                aria-label="Alternar modo claro u oscuro"
                title="Cambiar modo Claro / Oscuro"
              >
                <Show when={resolvedScheme() === 'light'} fallback={<Sun class="h-4 w-4" />}>
                  <Moon class="h-4 w-4" />
                </Show>
              </button>

              <button
                type="button"
                onClick={(e) => openStudioModal(e.currentTarget)}
                class="style-7 slim rounded primary-container on-primary-container-text variant-bright animation-spring-pop anim-ripple"
                title="Abrir Estudio DevandChess (19 temas, 7 navegaciones, tableros y piezas)"
              >
                <Palette class="h-3.5 w-3.5" />
                <span class="hidden sm:inline">{activeThemeLabel()}</span>
              </button>
            </div>
          </header>

          <main class="app-view-content">
            <div class="mx-auto w-full max-w-[1460px]">{props.children}</div>
          </main>
        </div>

        {/* Navegación oficial 1:1 de devand-ui (7 estilos :has() + mobile-style-1) */}
        <nav class={`app-nav ${devandNavStyle()} mobile-style-1`} aria-label="Navegación principal">
          <button
            type="button"
            class="nav-button first-button"
            onClick={() => selectModule('dashboard')}
            title="DevandChess · Entorno de Maestría en Ajedrez"
          >
            <img src="/brand/devandchess-logo.png" alt="DevandChess" class="brand-mark-mini dc-brand-icon" />
            <img src="/brand/devandchess-logo.png" alt="DevandChess" class="dc-brand-icon" />
            <span class="nav-name title-medium font-semibold tracking-tight">DevandChess</span>
          </button>

          <div class="nav-buttons-container">
            <For each={PRIMARY_NAV}>
              {(item) => {
                const Icon = item.icon;
                const isActive = () => item.id === activeModule();
                return (
                  <button
                    type="button"
                    class="nav-button"
                    {...(isActive() ? { active: 'true' } : {})}
                    aria-current={isActive() ? 'page' : undefined}
                    title={item.label}
                    onClick={() => selectModule(item.id)}
                  >
                    <Icon class="du-icon h-5 w-5 shrink-0" />
                    <span class="nav-name truncate">{item.label}</span>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="nav-option-buttons">
            <div class="nav-option-label">Estudio y sistema</div>
            <For each={SECONDARY_NAV}>
              {(item) => {
                const Icon = item.icon;
                const isActive = () => item.id === activeModule();
                return (
                  <button
                    type="button"
                    class="nav-button"
                    {...(isActive() ? { active: 'true' } : {})}
                    aria-current={isActive() ? 'page' : undefined}
                    title={item.label}
                    onClick={() => selectModule(item.id)}
                  >
                    <Icon class="du-icon h-5 w-5 shrink-0" />
                    <span class="nav-name truncate">{item.label}</span>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="action-buttons-container">
            {/* Resumen de perfil visible en los estilos sidebar amplios */}
            <Show when={isSidebarStyle() ? profile() : null}>
              {(p) => (
                <div class="hidden sm:flex content-box surface-container-low border-radius-16 padding-12 gap-4 mb-1">
                  <div class="simple-container justify-between align-center gap-8">
                    <span class="simple-container align-center gap-4 label-medium on-surface-text">
                      <GraduationCap class="h-3.5 w-3.5 primary-text" />
                      Etapa {p().stage}/4
                    </span>
                    <span class="label-medium primary-text tabular-nums">
                      <DuRollingNumber value={p().estimatedElo} /> ELO
                    </span>
                  </div>
                  <div class="simple-container justify-between body-small outline-text tabular-nums">
                    <span>Táctica {p().tacticalRating}</span>
                    <span>Racha {p().streakDays}d</span>
                  </div>
                  <Show when={bloodStatus()}>
                    {(b) => (
                      <div class="body-small outline-text truncate tabular-nums">
                        {b().mode === 'blood-native' ? 'Blood nativo' : 'Respaldo TS'}
                        <Show when={b().pingMs !== undefined}>{` · ${b().pingMs} ms`}</Show>
                      </div>
                    )}
                  </Show>
                </div>
              )}
            </Show>

            <button
              type="button"
              class="nav-button action-button"
              title="Más módulos y herramientas"
              aria-label="Más módulos y herramientas"
              onClick={(e) => openQuickNavMenu(e.currentTarget)}
            >
              <MoreHorizontal class="du-icon h-5 w-5 shrink-0" />
              <span class="nav-name">Más módulos</span>
            </button>

            <button
              type="button"
              class="nav-button action-button btn-settings-gear"
              title="Estudio DevandChess (19 temas, 7 navegaciones, tablero y piezas)"
              aria-label="Abrir Estudio DevandChess"
              onClick={(e) => openStudioModal(e.currentTarget)}
            >
              <Palette class="du-icon h-5 w-5 shrink-0" />
              <span class="nav-name">Estudio UI</span>
            </button>
          </div>
        </nav>
      </div>

      {/* 1. Command Palette nativa devand-ui (.du-dialog.du-cmdk) */}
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
            Paleta de comandos de DevandChess
          </h2>
          <div class="cmdk-header">
            <Search class="h-4 w-4 shrink-0 outline-text" />
            <input
              ref={searchInputEl}
              type="search"
              value={query()}
              onInput={(e) => {
                setQuery(e.currentTarget.value);
                setCmdActiveIdx(0);
              }}
              onKeyDown={(e) => {
                const list = filteredNav();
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
                  if (target) selectModule(target.id);
                }
              }}
              placeholder="Saltar a módulo, herramienta o ajuste..."
              class="cmdk-input"
            />
            <span class="cmdk-kbd">ESC</span>
          </div>

          <div class="cmdk-list" role="listbox" aria-label="Módulos de DevandChess">
            <Show
              when={filteredNav().length > 0}
              fallback={
                <div class="body-small outline-text padding-16">Sin coincidencias para esa búsqueda.</div>
              }
            >
              <For each={filteredNav()}>
                {(item, idx) => {
                  const Icon = item.icon;
                  return (
                    <button
                      type="button"
                      role="option"
                      aria-selected={idx() === cmdActiveIdx() ? 'true' : 'false'}
                      onMouseEnter={() => setCmdActiveIdx(idx())}
                      onClick={() => selectModule(item.id)}
                      class="cmdk-item"
                    >
                      <span class="simple-container align-center gap-12" style={{ 'min-inline-size': '0' }}>
                        <Icon class="h-4 w-4 shrink-0 primary-text" />
                        <span class="simple-container direction-column" style={{ 'min-inline-size': '0' }}>
                          <span class="label-large on-surface-text">{item.label}</span>
                          <span class="body-small outline-text truncate">{item.shortDesc}</span>
                        </span>
                      </span>
                      <span class="cmdk-kbd">{item.group === 'primary' ? 'Entrenamiento' : 'Estudio'}</span>
                    </button>
                  );
                }}
              </For>
            </Show>
          </div>
        </div>
      </dialog>

      {/* 2. Modal Estudio DevandChess (19 Temas + 7 Navegaciones + Tablero y Piezas) con #liquidModalGoo */}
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
                    <img src="/brand/devandchess-logo.png" alt="DevandChess" class="h-6 w-6 rounded-md" />
                    <h2 id="devandchess-studio-title" class="settings-sidebar__title">
                      Estudio UI
                    </h2>
                  </div>
                  <button
                    type="button"
                    class="style-7 for-icon small rounded clear"
                    aria-label="Cerrar Estudio UI"
                    onClick={() => studioDialogEl && void closeModal(studioDialogEl)}
                  >
                    <X class="h-4 w-4" />
                  </button>
                </div>

                <DuPrettyTabs
                  orientation="vertical"
                  class="settings-tabs"
                  value={studioTab()}
                  onChange={setStudioTab}
                  ariaLabel="Secciones de Estudio DevandChess"
                  options={[
                    { id: 'appearance', label: 'Temas y Navegación' },
                    { id: 'board', label: 'Tablero y Piezas' },
                    { id: 'shortcuts', label: 'Atajos y Sistema' },
                  ]}
                />

                <div class="mt-auto hidden sm:block">
                  <button
                    type="button"
                    class="style-7 slim rounded surface-container-low full-width"
                    onClick={() => {
                      if (studioDialogEl) void closeModal(studioDialogEl);
                      setModule('settings');
                    }}
                  >
                    <Settings class="h-3.5 w-3.5" />
                    <span>Abrir Ajustes completos</span>
                  </button>
                </div>
              </aside>

              <div class="settings-content">
                <Show when={studioTab() === 'appearance'}>
                  <div class="settings-tab-pane">
                    <DuThemeStudio compact />
                  </div>
                </Show>

                <Show when={studioOpen() && studioTab() === 'board'}>
                  <div class="settings-tab-pane">
                    <BoardStudio compact />
                  </div>
                </Show>

                <Show when={studioTab() === 'shortcuts'}>
                  <div class="settings-tab-pane">
                    <div class="settings-agent-card">
                      <div class="title-small on-surface-text">Atajos globales y Laboratorio</div>
                      <div class="simple-container direction-column gap-8 body-small on-surface-variant-text">
                        <div class="simple-container justify-between align-center">
                          <span>Paleta de comandos instantánea</span>
                          <kbd class="cmdk-kbd">Ctrl + K</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>Navegar jugadas en Laboratorio</span>
                          <kbd class="cmdk-kbd">← / → / Inicio / Fin</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>Voltear tablero</span>
                          <kbd class="cmdk-kbd">F</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>Pausar / Reanudar motor</span>
                          <kbd class="cmdk-kbd">Espacio</kbd>
                        </div>
                        <div class="simple-container justify-between align-center">
                          <span>Pegar diagrama desde portapapeles (ONNX)</span>
                          <kbd class="cmdk-kbd">Ctrl + V</kbd>
                        </div>
                      </div>
                    </div>

                    <div class="settings-agent-card settings-agent-card--outlined">
                      <div class="title-small on-surface-text">DevandChess × devand-ui 1:1</div>
                      <p class="body-small on-surface-variant-text">
                        19 temas tonales M3 (Claro/Oscuro/Sistema), 7 layouts de navegación con{' '}
                        <code>:has()</code>, 7 sets de piezas SVG offline × 10 tableros curados, modales
                        top-layer con física <code>#liquidModalGoo</code> y pestañas con CSS Anchor
                        Positioning.
                      </p>
                    </div>
                  </div>
                </Show>
              </div>
            </div>
          </div>
        </div>
      </dialog>

      {/* 3. NavMenu translúcido invertido (desktop Dock / Rail / acceso rápido) */}
      <dialog
        ref={navMenuDialogEl}
        class="du-dialog du-dialog--stage du-dialog--no-backdrop"
        aria-label="Módulos adicionales de DevandChess"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="modal-window-container">
          <div class="modal-window mini style-translucent-inverted">
            <div class="nav-menu-head">
              <h2 class="nav-menu-title">Estudio</h2>
            </div>
            <div class="nav-menu-list">
              <For each={SECONDARY_NAV}>
                {(item) => {
                  const Icon = item.icon;
                  return (
                    <button type="button" class="nav-menu-item" onClick={() => selectModule(item.id)}>
                      <Icon class="du-icon h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                }}
              </For>
              <button
                type="button"
                class="nav-menu-item"
                data-open-settings="true"
                onClick={(e) => openStudioModal(e.currentTarget)}
              >
                <Palette class="du-icon h-4 w-4 shrink-0" />
                <span>Estudio UI (19 temas)</span>
              </button>
            </div>
          </div>
        </div>
      </dialog>

      {/* 4. Bottom Sheet arrastrable nativo de devand-ui (móvil <= 680px) */}
      <dialog
        ref={mobileSheetEl}
        class="du-sheet"
        aria-label="Todos los módulos de DevandChess"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div class="du-sheet__card">
          <div class="du-sheet__handle" aria-hidden="true" />
          <div class="simple-container justify-between align-center mb-3">
            <span class="title-medium on-surface-text">Módulos de DevandChess</span>
            <button
              type="button"
              class="style-7 for-icon small rounded clear"
              aria-label="Cerrar menú inferior"
              onClick={() => mobileSheetEl && void closeModal(mobileSheetEl)}
            >
              <X class="h-4 w-4" />
            </button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <For each={NAV_ITEMS}>
              {(item) => {
                const Icon = item.icon;
                const isActive = () => item.id === activeModule();
                return (
                  <button
                    type="button"
                    class="style-7 slim anim-ripple justify-start"
                    {...(isActive() ? { active: '' } : {})}
                    onClick={() => selectModule(item.id)}
                  >
                    <Icon class="h-4 w-4 shrink-0" />
                    <span class="truncate">{item.shortLabel}</span>
                  </button>
                );
              }}
            </For>
          </div>
        </div>
      </dialog>
    </div>
  );
}
