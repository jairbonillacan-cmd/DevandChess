import type { GameRecord } from '@escaque/shared';
import { ClipboardCheck, Microscope, Play, RotateCcw, Search, Trash2, Upload } from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import {
  DuBadge,
  type DuBadgeTone,
  DuHoldButton,
  DuModal,
  DuPrettyChoice,
  DuPrettySelect,
  DuRollingNumber,
  DuSkeletonReveal,
  type PrettyChoiceOption,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { openInAnalysis, profile, setModule, showToast } from '../../store/appStore';

const LocalReportView = lazy(() => import('./LocalReportView').then((m) => ({ default: m.LocalReportView })));
const OpponentPrepView = lazy(() =>
  import('./OpponentPrepView').then((m) => ({ default: m.OpponentPrepView }))
);
const ImportGamesView = lazy(() => import('./ImportGamesView').then((m) => ({ default: m.ImportGamesView })));

type DatabaseTab = 'games' | 'report' | 'prep' | 'import';
type ResultFilter = 'all' | '1-0' | '1/2-1/2' | '0-1';

const SEARCH_DEBOUNCE_MS = 140;
const CV_FOLD_THRESHOLD = 10;

const DATABASE_MODES: ReadonlyArray<{ id: DatabaseTab; labelEn: string; labelEs: string }> = [
  { id: 'games', labelEn: 'Games', labelEs: 'Partidas' },
  { id: 'report', labelEn: 'Report', labelEs: 'Reporte' },
  { id: 'prep', labelEn: 'Opponent Prep', labelEs: 'Preparación rival' },
  { id: 'import', labelEn: 'Import', labelEs: 'Importar' },
];

const SOURCE_FILTERS = [
  { id: 'all', labelEn: 'All sources', labelEs: 'Todos los orígenes' },
  { id: 'sparring', labelEn: 'Local Play', labelEs: 'Locales' },
  { id: 'tournament', labelEn: 'Tournaments', labelEs: 'Torneos' },
  { id: 'lichess', labelEn: 'Lichess', labelEs: 'Lichess' },
  { id: 'chesscom', labelEn: 'Chess.com', labelEs: 'Chess.com' },
  { id: 'pgn', labelEn: 'PGN', labelEs: 'PGN' },
] as const;

function sourceLabel(src: string | undefined): string {
  if (src === 'local') return tr('Local', 'Local');
  const match = SOURCE_FILTERS.find((s) => s.id === src);
  if (!match || match.id === 'all') return src ?? 'PGN';
  return lang() === 'es' ? match.labelEs : match.labelEn;
}

function sourceTone(src: GameRecord['source']): DuBadgeTone {
  if (src === 'tournament') return 'warning';
  if (src === 'lichess' || src === 'chesscom') return 'info';
  return 'neutral';
}

function resultTone(result: GameRecord['result']): DuBadgeTone {
  if (result === '1-0') return 'success';
  if (result === '0-1') return 'info';
  if (result === '*') return 'warning';
  return 'neutral';
}

function formatResult(result: GameRecord['result']): string {
  return result === '1/2-1/2' ? '½-½' : result;
}

function formatOpeningName(name: string | null | undefined): string {
  if (!name?.trim() || name.trim() === 'Sin clasificar') {
    return tr('Unclassified', 'Sin clasificar');
  }
  return name;
}

function formatEventName(event: string | undefined): string {
  if (!event?.trim()) return '';
  if (event.trim() === 'Partida Local') return tr('Local Game', 'Partida Local');
  return event;
}

function hasReviewedAccuracy(g: GameRecord): boolean {
  return (
    g.accuracyWhite !== null &&
    g.accuracyWhite !== undefined &&
    g.accuracyBlack !== null &&
    g.accuracyBlack !== undefined
  );
}

function preloadDatabaseMode(mode: DatabaseTab): void {
  if (mode === 'report') void LocalReportView.preload();
  else if (mode === 'prep') void OpponentPrepView.preload();
  else if (mode === 'import') void ImportGamesView.preload();
}

function SubViewFallback() {
  return (
    <div class="space-y-3">
      <DuSkeletonReveal variant="card" rows={2} ariaLabel={tr('Loading section…', 'Cargando sección…')} />
      <DuSkeletonReveal variant="list" rows={4} />
    </div>
  );
}

export function DatabaseModule() {
  let disposed = false;
  let gamesAbort: AbortController | null = null;
  let subtabsEl: HTMLDivElement | undefined;

  const [tab, setTab] = createSignal<DatabaseTab>('games');
  const [loadingGames, setLoadingGames] = createSignal(true);
  const [games, setGames] = createSignal<GameRecord[]>([]);
  const [search, setSearch] = createSignal('');
  const [sourceFilter, setSourceFilter] = createSignal('all');
  const [resultFilter, setResultFilter] = createSignal<ResultFilter>('all');

  const [pendingDelete, setPendingDelete] = createSignal<{
    game: GameRecord;
    origin: HTMLElement | null;
  } | null>(null);

  const sourceSelectOptions = createMemo(() =>
    SOURCE_FILTERS.map((src) => ({
      value: src.id,
      label: lang() === 'es' ? src.labelEs : src.labelEn,
    }))
  );

  const resultChoiceOptions = createMemo<readonly PrettyChoiceOption<ResultFilter>[]>(() => [
    { id: 'all', label: tr('All', 'Todas') },
    { id: '1-0', label: '1-0' },
    { id: '1/2-1/2', label: '½-½' },
    { id: '0-1', label: '0-1' },
  ]);

  const filteredGames = createMemo(() => {
    const resFilter = resultFilter();
    const list = games();
    if (resFilter === 'all') return list;
    return list.filter((g) => g.result === resFilter);
  });

  const quickStats = createMemo(() => {
    const list = filteredGames();
    const total = list.length;
    const p = profile();
    const playerAliases = [
      p?.displayName,
      p?.lichessUsername,
      p?.chesscomUsername,
      'tú',
      'jugador',
      'you',
      'player',
    ]
      .map((s) => s?.trim().toLowerCase() ?? '')
      .filter(Boolean);

    let matched = 0;
    let pWins = 0;
    let pDraws = 0;
    let pLosses = 0;

    let whiteWins = 0;
    let draws = 0;
    let blackWins = 0;

    for (const g of list) {
      if (g.result === '1-0') whiteWins++;
      else if (g.result === '1/2-1/2') draws++;
      else if (g.result === '0-1') blackWins++;

      if (playerAliases.length > 0) {
        const wLower = g.white.toLowerCase();
        const bLower = g.black.toLowerCase();
        const isWhite = playerAliases.some((a) => wLower.includes(a));
        const isBlack = !isWhite && playerAliases.some((a) => bLower.includes(a));
        if (isWhite || isBlack) {
          matched++;
          if (g.result === '1/2-1/2') {
            pDraws++;
          } else if ((isWhite && g.result === '1-0') || (isBlack && g.result === '0-1')) {
            pWins++;
          } else if (g.result === '1-0' || g.result === '0-1') {
            pLosses++;
          }
        }
      }
    }

    const isPersonal = total > 0 && matched === total;
    const w = isPersonal ? pWins : whiteWins;
    const d = isPersonal ? pDraws : draws;
    const l = isPersonal ? pLosses : blackWins;
    const decided = w + d + l;

    let winPct = 0;
    let drawPct = 0;
    let lossPct = 0;
    if (decided > 0) {
      winPct = Math.round((w / decided) * 100);
      drawPct = Math.min(100 - winPct, Math.round((d / decided) * 100));
      lossPct = Math.max(0, 100 - winPct - drawPct);
    }

    const winLabel = isPersonal ? tr('Win', 'Victorias') : tr('White', 'Blancas');
    const drawLabel = tr('Draw', 'Tablas');
    const lossLabel = isPersonal ? tr('Loss', 'Derrotas') : tr('Black', 'Negras');
    const barLabel = `${total} ${total === 1 ? tr('game', 'partida') : tr('games', 'partidas')}: ${winLabel} ${winPct}%, ${drawLabel} ${drawPct}%, ${lossLabel} ${lossPct}%`;

    return {
      total,
      decided,
      isPersonal,
      winPct,
      drawPct,
      lossPct,
      winLabel,
      drawLabel,
      lossLabel,
      barLabel,
    };
  });

  const hasActiveFilters = createMemo(
    () => search().trim().length > 0 || sourceFilter() !== 'all' || resultFilter() !== 'all'
  );

  const resetFilters = () => {
    setSearch('');
    setSourceFilter('all');
    setResultFilter('all');
  };

  onMount(() => {
    onCleanup(() => {
      disposed = true;
      gamesAbort?.abort();
      gamesAbort = null;
    });
  });

  const loadGames = async (queryText = search(), source = sourceFilter()) => {
    gamesAbort?.abort();
    const ac = new AbortController();
    gamesAbort = ac;
    try {
      const params = new URLSearchParams();
      if (queryText.trim()) {
        params.set('q', queryText.trim());
        params.set('search', queryText.trim());
      }
      if (source !== 'all') params.set('source', source);
      const res = await apiRequest<{ games: GameRecord[] }>(`/api/games?${params.toString()}`, {
        signal: ac.signal,
      });
      if (!disposed && !ac.signal.aborted) setGames(res.games);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient fetch error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingGames(false);
    }
  };

  // Fetch games cleanly with 140ms debounce on typing, instant when clearing or switching source
  createEffect(() => {
    const q = search();
    const src = sourceFilter();
    const delay = q.trim() ? SEARCH_DEBOUNCE_MS : 0;
    const timer = window.setTimeout(() => {
      void loadGames(q, src);
    }, delay);
    onCleanup(() => window.clearTimeout(timer));
  });

  const handleSubtabKeyDown = (e: KeyboardEvent, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % DATABASE_MODES.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + DATABASE_MODES.length) % DATABASE_MODES.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = DATABASE_MODES.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = DATABASE_MODES[nextIdx];
      setTab(target.id);
      subtabsEl?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx]?.focus();
    }
  };

  const confirmDeleteGame = async (id: string) => {
    setPendingDelete(null);
    try {
      await api.delete(`/api/games/${encodeURIComponent(id)}`);
      if (disposed) return;
      setGames((prev) => prev.filter((item) => item.id !== id));
      showToast(tr('Game deleted.', 'Partida eliminada.'), 'info');
    } catch (err) {
      if (disposed) return;
      showToast(
        err instanceof Error ? err.message : tr('Could not delete game.', 'No se pudo eliminar la partida.'),
        'err'
      );
      void loadGames();
    }
  };

  return (
    <div class="space-y-3">
      {/* Sleek borderless underline sub-tabs (eliminates triple-stacked tab/pill tower) */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          ref={subtabsEl}
          role="tablist"
          aria-label={tr('Game library sections', 'Secciones de partidas')}
          class="dc-subtabs"
        >
          <For each={DATABASE_MODES}>
            {(mode, idx) => {
              const active = () => tab() === mode.id;
              return (
                <button
                  type="button"
                  role="tab"
                  class="dc-subtab"
                  tabIndex={active() ? 0 : -1}
                  aria-selected={active() ? 'true' : 'false'}
                  onPointerOver={() => preloadDatabaseMode(mode.id)}
                  onFocus={() => preloadDatabaseMode(mode.id)}
                  onKeyDown={(e) => handleSubtabKeyDown(e, idx())}
                  onClick={() => setTab(mode.id)}
                >
                  <span>{lang() === 'es' ? mode.labelEs : mode.labelEn}</span>
                  <Show when={mode.id === 'games' && games().length > 0}>
                    <DuBadge tone="neutral" size="xs" mono>
                      <DuRollingNumber value={filteredGames().length} />
                    </DuBadge>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>
      </div>

      <Show when={tab() === 'games'}>
        <div class="space-y-3">
          {/* Single crisp filter bar: Search + Source DuPrettySelect + Result DuPrettyChoice */}
          <div class="flex flex-wrap items-center gap-2">
            <div class="relative min-w-[200px] flex-1 max-w-md">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                autocomplete="off"
                spellcheck={false}
                aria-label={tr('Search saved games', 'Buscar partidas guardadas')}
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadGames(e.currentTarget.value, sourceFilter());
                }}
                placeholder={tr(
                  'Search player, ECO opening, or event…',
                  'Buscar jugador, apertura ECO o evento…'
                )}
                class="style-2 full-width"
                style={{ 'padding-inline-start': '34px' }}
              />
            </div>

            <DuPrettySelect
              compact
              ariaLabel={tr('Filter by source', 'Filtrar por origen')}
              value={sourceFilter()}
              onChange={setSourceFilter}
              options={sourceSelectOptions()}
            />

            <DuPrettyChoice
              compact
              ariaLabel={tr('Filter by result', 'Filtrar por resultado')}
              value={resultFilter()}
              onChange={setResultFilter}
              options={resultChoiceOptions()}
            />

            <Show when={hasActiveFilters()}>
              <button
                type="button"
                onClick={resetFilters}
                class="dc-tool-btn dc-tool-btn--compact"
                aria-label={tr('Reset filters', 'Limpiar filtros')}
              >
                <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Reset', 'Limpiar')}</span>
              </button>
            </Show>
          </div>

          <DuSkeletonReveal loading={loadingGames() && games().length === 0} variant="list" rows={6}>
            <Show
              when={filteredGames().length > 0}
              fallback={
                <section
                  class="content-box surface-container-low items-center justify-center text-center"
                  style={{ padding: '32px 24px', gap: '8px' }}
                >
                  <Show
                    when={hasActiveFilters()}
                    fallback={
                      <>
                        <p class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
                          {tr(
                            'No games saved locally yet.',
                            'Todavía no hay partidas en tu biblioteca local.'
                          )}
                        </p>
                        <p class="text-[12.5px] text-[var(--text-muted)] m-0 max-w-md">
                          {tr(
                            'Import your public Lichess or Chess.com games, paste a PGN, or play against Maia-3 and Stockfish.',
                            'Importa tu historial público de Lichess o Chess.com, pega un PGN o juega contra Maia-3 y Stockfish.'
                          )}
                        </p>
                        <div class="flex flex-wrap items-center justify-center gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setTab('import')}
                            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                          >
                            <Upload class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {tr('Import from Lichess / Chess.com', 'Importar de Lichess / Chess.com')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setModule('play')}
                            class="dc-tool-btn dc-tool-btn--tonal"
                          >
                            <Play class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Play a Game', 'Jugar una partida')}</span>
                          </button>
                        </div>
                      </>
                    }
                  >
                    <p class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
                      {tr('No games match your filters.', 'Ninguna partida coincide con los filtros.')}
                    </p>
                    <p class="text-[12.5px] text-[var(--text-muted)] m-0 max-w-md">
                      {tr(
                        'Try broadening your search query, source, or result filter.',
                        'Prueba ajustando la búsqueda, el origen o el resultado.'
                      )}
                    </p>
                    <div class="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={resetFilters}
                        class="style-7 slim rounded surface-container anim-ripple"
                      >
                        <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Clear filters', 'Limpiar filtros')}</span>
                      </button>
                    </div>
                  </Show>
                </section>
              }
            >
              <div class="space-y-2">
                {/* Quick stats summary ribbon — computed directly from loaded games (0 extra API calls) */}
                <div
                  class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[11px] bg-[var(--bg-surface)] px-3.5 py-2 text-[12px] tabular-nums"
                  style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
                >
                  <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[var(--text-secondary)]">
                    <span class="font-semibold text-[var(--text-primary)]">
                      <DuRollingNumber value={quickStats().total} />{' '}
                      <span class="font-normal text-[var(--text-secondary)]">
                        {quickStats().total === 1 ? tr('game', 'partida') : tr('games', 'partidas')}
                      </span>
                    </span>
                    <span class="text-[var(--text-muted)]" aria-hidden="true">
                      ·
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <span
                        class="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{
                          background: quickStats().isPersonal ? 'var(--state-good)' : '#dedcd4',
                          'box-shadow': '0 0 0 1px var(--border-strong) inset',
                        }}
                        aria-hidden="true"
                      />
                      <span>{quickStats().winLabel}</span>
                      <strong
                        class="font-semibold text-[var(--text-primary)]"
                        style={{ 'font-family': 'var(--app-mono-font)' }}
                      >
                        <DuRollingNumber value={quickStats().winPct} suffix="%" />
                      </strong>
                    </span>
                    <span class="text-[var(--text-muted)]" aria-hidden="true">
                      ·
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <span
                        class="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{
                          background: '#7f838c',
                          'box-shadow': '0 0 0 1px var(--border-strong) inset',
                        }}
                        aria-hidden="true"
                      />
                      <span>{quickStats().drawLabel}</span>
                      <strong
                        class="font-semibold text-[var(--text-primary)]"
                        style={{ 'font-family': 'var(--app-mono-font)' }}
                      >
                        <DuRollingNumber value={quickStats().drawPct} suffix="%" />
                      </strong>
                    </span>
                    <span class="text-[var(--text-muted)]" aria-hidden="true">
                      ·
                    </span>
                    <span class="inline-flex items-center gap-1.5">
                      <span
                        class="inline-block h-2 w-2 rounded-full shrink-0"
                        style={{
                          background: quickStats().isPersonal ? 'var(--state-danger)' : '#25282f',
                          'box-shadow': '0 0 0 1px var(--border-strong) inset',
                        }}
                        aria-hidden="true"
                      />
                      <span>{quickStats().lossLabel}</span>
                      <strong
                        class="font-semibold text-[var(--text-primary)]"
                        style={{ 'font-family': 'var(--app-mono-font)' }}
                      >
                        <DuRollingNumber value={quickStats().lossPct} suffix="%" />
                      </strong>
                    </span>
                  </div>

                  {/* Slim 6px stacked W/D/B bar (compositor-only layered scaleX, zero sub-pixel seams) */}
                  <div
                    role="img"
                    aria-label={quickStats().barLabel}
                    title={quickStats().barLabel}
                    class="relative h-[6px] w-full sm:w-44 md:w-52 shrink-0 overflow-hidden rounded-full"
                    style={{
                      background:
                        quickStats().decided > 0
                          ? quickStats().isPersonal
                            ? 'var(--state-danger)'
                            : '#25282f'
                          : 'var(--bg-elevated)',
                      'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                    }}
                  >
                    <Show when={quickStats().decided > 0}>
                      <span
                        aria-hidden="true"
                        class="pointer-events-none absolute inset-0 block w-full"
                        style={{
                          background: '#7f838c',
                          'transform-origin': 'left center',
                          transform: `scaleX(${((quickStats().winPct + quickStats().drawPct) / 100).toFixed(4)})`,
                          transition: 'transform calc(220ms * var(--motion-scale, 1)) var(--ease-crisp)',
                        }}
                      />
                      <span
                        aria-hidden="true"
                        class="pointer-events-none absolute inset-0 block w-full"
                        style={{
                          background: quickStats().isPersonal ? 'var(--state-good)' : '#dedcd4',
                          'transform-origin': 'left center',
                          transform: `scaleX(${(quickStats().winPct / 100).toFixed(4)})`,
                          transition: 'transform calc(220ms * var(--motion-scale, 1)) var(--ease-crisp)',
                        }}
                      />
                    </Show>
                  </div>
                </div>

                <section
                  aria-label={tr('Saved games', 'Partidas guardadas')}
                  class="rounded-[13px] bg-[var(--bg-surface)] overflow-y-auto"
                  style={{
                    'max-block-size': '560px',
                    'overscroll-behavior': 'contain',
                    'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                  }}
                >
                  {/* Sticky tabular header on desktop */}
                  <div
                    aria-hidden="true"
                    class="hidden lg:grid lg:grid-cols-[88px_minmax(0,2.1fr)_68px_minmax(0,1.4fr)_88px_216px] items-center gap-3 px-3.5 py-2.5 text-[11.5px] font-medium text-[var(--text-muted)] sticky top-0 z-[2] bg-[var(--bg-surface)] border-b border-[var(--border-subtle)]"
                  >
                    <span>{tr('Date', 'Fecha')}</span>
                    <span>{tr('Players', 'Jugadores')}</span>
                    <span>{tr('Result', 'Resultado')}</span>
                    <span>{tr('Opening', 'Apertura')}</span>
                    <span class="text-right">{tr('Accuracy', 'Precisión')}</span>
                    <span class="text-right">{tr('Actions', 'Acciones')}</span>
                  </div>

                  <ul class="m-0 p-0 list-none divide-y divide-[var(--border-subtle)]">
                    <For each={filteredGames()}>
                      {(g, idx) => {
                        const openingText = () => formatOpeningName(g.openingName);
                        const eventText = () => formatEventName(g.event);
                        const reviewed = () => hasReviewedAccuracy(g);
                        const title = () => `${g.white} vs ${g.black}`;

                        return (
                          <li
                            class={`flex flex-col gap-2 px-3.5 py-2.5 lg:grid lg:grid-cols-[88px_minmax(0,2.1fr)_68px_minmax(0,1.4fr)_88px_216px] lg:items-center lg:gap-3 transition-colors hover:bg-[var(--dc-row-hover)] ${
                              idx() >= CV_FOLD_THRESHOLD ? 'dc-cv-item' : ''
                            }`}
                          >
                            {/* Col 1: Date (desktop) */}
                            <div class="hidden lg:block whitespace-nowrap text-[12px] tabular-nums text-[var(--text-secondary)]">
                              {g.date}
                            </div>

                            {/* Col 2: Players + Source/Event metadata */}
                            <div class="min-w-0">
                              <div class="flex items-start justify-between gap-2">
                                <div class="min-w-0 text-[13px] font-medium text-[var(--text-primary)] leading-snug truncate">
                                  <span>{g.white}</span>
                                  <Show when={g.whiteElo}>
                                    <span class="ml-1 text-[11.5px] font-normal text-[var(--text-muted)] tabular-nums">
                                      ({g.whiteElo})
                                    </span>
                                  </Show>
                                  <span class="mx-1.5 text-[var(--text-muted)] font-normal">vs</span>
                                  <span>{g.black}</span>
                                  <Show when={g.blackElo}>
                                    <span class="ml-1 text-[11.5px] font-normal text-[var(--text-muted)] tabular-nums">
                                      ({g.blackElo})
                                    </span>
                                  </Show>
                                </div>
                                {/* Result badge inline on mobile */}
                                <div class="shrink-0 lg:hidden">
                                  <DuBadge tone={resultTone(g.result)} size="xs" mono>
                                    {formatResult(g.result)}
                                  </DuBadge>
                                </div>
                              </div>
                              <div class="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                                <DuBadge variant="tag" tone={sourceTone(g.source)} size="xs">
                                  {sourceLabel(g.source)}
                                </DuBadge>
                                <span class="lg:hidden tabular-nums">{g.date}</span>
                                <Show when={eventText() || g.timeControl}>
                                  <span class="truncate">
                                    {eventText()}
                                    {eventText() && g.timeControl ? ' · ' : ''}
                                    {g.timeControl}
                                  </span>
                                </Show>
                              </div>
                            </div>

                            {/* Col 3: Result (desktop) */}
                            <div class="hidden lg:flex items-center">
                              <DuBadge tone={resultTone(g.result)} size="xs" mono>
                                {formatResult(g.result)}
                              </DuBadge>
                            </div>

                            {/* Col 4: ECO + Opening */}
                            <div class="min-w-0 flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                              <Show when={g.eco}>
                                <DuBadge variant="tag" tone="primary" size="xs" mono>
                                  {g.eco}
                                </DuBadge>
                              </Show>
                              <span class="truncate" title={openingText()}>
                                {openingText()}
                              </span>
                            </div>

                            {/* Col 5: Accuracy */}
                            <div class="flex items-center justify-between lg:justify-end gap-2 text-[12px] tabular-nums text-[var(--text-secondary)]">
                              <span class="text-[11px] text-[var(--text-muted)] lg:hidden">
                                {tr('Accuracy', 'Precisión')}
                              </span>
                              <Show
                                when={reviewed()}
                                fallback={<span class="text-[var(--text-muted)]">—</span>}
                              >
                                <span class="whitespace-nowrap">
                                  {Math.round(g.accuracyWhite!)}% / {Math.round(g.accuracyBlack!)}%
                                </span>
                              </Show>
                            </div>

                            {/* Col 6: Instant Analyze, Review & Delete actions */}
                            <div class="flex items-center justify-end gap-1 pt-0.5 lg:pt-0">
                              <button
                                type="button"
                                onClick={() =>
                                  openInAnalysis({
                                    pgn: g.pgn,
                                    gameId: g.id,
                                    title: title(),
                                    autoReview: false,
                                    newTab: true,
                                  })
                                }
                                aria-label={tr(`Analyze ${title()}`, `Analizar ${title()}`)}
                                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                              >
                                <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{tr('Analyze', 'Analizar')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openInAnalysis({
                                    pgn: g.pgn,
                                    gameId: g.id,
                                    title: title(),
                                    autoReview: true,
                                    newTab: true,
                                  })
                                }
                                aria-label={tr(`Review ${title()}`, `Revisar ${title()}`)}
                                class="dc-tool-btn dc-tool-btn--compact"
                                title={tr(
                                  'Open and run full accuracy review',
                                  'Abrir y ejecutar revisión completa de precisión'
                                )}
                              >
                                <ClipboardCheck class="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{tr('Review', 'Revisar')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => setPendingDelete({ game: g, origin: e.currentTarget })}
                                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)]"
                                aria-label={tr(`Delete ${title()}`, `Eliminar ${title()}`)}
                              >
                                <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </li>
                        );
                      }}
                    </For>
                  </ul>
                </section>
              </div>
            </Show>
          </DuSkeletonReveal>
        </div>
      </Show>

      <Show when={tab() === 'report'}>
        <Suspense fallback={<SubViewFallback />}>
          <LocalReportView />
        </Suspense>
      </Show>

      <Show when={tab() === 'prep'}>
        <Suspense fallback={<SubViewFallback />}>
          <OpponentPrepView />
        </Suspense>
      </Show>

      <Show when={tab() === 'import'}>
        <Suspense fallback={<SubViewFallback />}>
          <ImportGamesView
            onImported={(switchToGames) => {
              void loadGames();
              if (switchToGames) setTab('games');
            }}
          />
        </Suspense>
      </Show>

      <DuModal
        open={Boolean(pendingDelete())}
        onClose={() => setPendingDelete(null)}
        originEl={pendingDelete()?.origin ?? null}
        variant="danger-pop"
        size="mini"
        title={tr('Delete game', 'Eliminar partida')}
      >
        <Show when={pendingDelete()}>
          {(target) => (
            <div class="d2-confirm-dialog">
              <div class="d2-confirm-copy">
                <h2 class="title-large on-surface-text">{tr('Delete this game?', '¿Eliminar partida?')}</h2>
                <p class="body-medium on-surface-variant-text">
                  <strong>{target().game.white}</strong> vs <strong>{target().game.black}</strong>{' '}
                  {tr('will be removed from your local database.', 'se borrará de tu base local.')}
                </p>
              </div>
              <div class="d2-confirm-actions">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  class="style-7 slim rounded surface-container"
                >
                  {tr('Cancel', 'Cancelar')}
                </button>
                <DuHoldButton
                  label={tr('Hold to delete', 'Mantén para eliminar')}
                  confirmedLabel={tr('Deleted', 'Eliminada')}
                  icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                  onConfirm={() => void confirmDeleteGame(target().game.id)}
                />
              </div>
            </div>
          )}
        </Show>
      </DuModal>
    </div>
  );
}
