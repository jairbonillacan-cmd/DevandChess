import type { GameRecord } from '@escaque/shared';
import { Microscope, Search, Trash2 } from 'lucide-solid';
import { createEffect, createSignal, For, lazy, onCleanup, onMount, Show, Suspense } from 'solid-js';
import { DuModal } from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { openInAnalysis, showToast } from '../../store/appStore';

const LocalReportView = lazy(() => import('./LocalReportView').then((m) => ({ default: m.LocalReportView })));
const OpponentPrepView = lazy(() =>
  import('./OpponentPrepView').then((m) => ({ default: m.OpponentPrepView }))
);
const ImportGamesView = lazy(() => import('./ImportGamesView').then((m) => ({ default: m.ImportGamesView })));

type DatabaseTab = 'games' | 'report' | 'prep' | 'import';

const DATABASE_MODES: ReadonlyArray<{ id: DatabaseTab; labelEn: string; labelEs: string }> = [
  { id: 'games', labelEn: 'Games', labelEs: 'Partidas' },
  { id: 'report', labelEn: 'Report', labelEs: 'Reporte' },
  { id: 'prep', labelEn: 'Opponent Prep', labelEs: 'Preparación rival' },
  { id: 'import', labelEn: 'Import', labelEs: 'Importar' },
];

const SOURCE_FILTERS = [
  { id: 'all', labelEn: 'All', labelEs: 'Todas' },
  { id: 'sparring', labelEn: 'Local Play', labelEs: 'Locales' },
  { id: 'tournament', labelEn: 'Tournaments', labelEs: 'Torneos' },
  { id: 'lichess', labelEn: 'Lichess', labelEs: 'Lichess' },
  { id: 'chesscom', labelEn: 'Chess.com', labelEs: 'Chess.com' },
  { id: 'pgn', labelEn: 'PGN', labelEs: 'PGN' },
] as const;

function preloadDatabaseMode(mode: DatabaseTab): void {
  if (mode === 'report') void LocalReportView.preload();
  else if (mode === 'prep') void OpponentPrepView.preload();
  else if (mode === 'import') void ImportGamesView.preload();
}

function SubViewFallback() {
  return (
    <div
      role="status"
      aria-busy="true"
      class="space-y-3"
      aria-label={tr('Loading section…', 'Cargando sección…')}
    >
      <div class="rounded-[14px] bg-[var(--bg-surface)] h-28 opacity-70" />
      <div class="rounded-[14px] bg-[var(--bg-surface)] h-56 opacity-55" />
    </div>
  );
}

export function DatabaseModule() {
  let disposed = false;
  let gamesAbort: AbortController | null = null;

  const [tab, setTab] = createSignal<DatabaseTab>('games');
  const [games, setGames] = createSignal<GameRecord[]>([]);
  const [search, setSearch] = createSignal('');
  const [sourceFilter, setSourceFilter] = createSignal('all');

  const [pendingDelete, setPendingDelete] = createSignal<{
    game: GameRecord;
    origin: HTMLElement | null;
  } | null>(null);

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
        // ignore transient error
      }
    }
  };

  // Fetch games cleanly with debounce on search typing, immediate on source switch
  createEffect(() => {
    const q = search();
    const src = sourceFilter();
    const delay = q.trim() ? 200 : 0;
    const timer = window.setTimeout(() => {
      void loadGames(q, src);
    }, delay);
    onCleanup(() => window.clearTimeout(timer));
  });

  return (
    <div class="space-y-3">
      {/* Whisper-quiet 28px inline mode pills — ZERO double-nested DuPrettyTabs! */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <fieldset
          aria-label={tr('Game library sections', 'Secciones de partidas')}
          class="dc-toggle-group h-7 border-0 m-0 min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <For each={DATABASE_MODES}>
            {(mode) => {
              const active = () => tab() === mode.id;
              return (
                <button
                  type="button"
                  class="dc-toggle-pill shrink-0 whitespace-nowrap"
                  data-active={active() ? 'true' : 'false'}
                  aria-pressed={active() ? 'true' : 'false'}
                  onPointerOver={() => preloadDatabaseMode(mode.id)}
                  onFocus={() => preloadDatabaseMode(mode.id)}
                  onClick={() => setTab(mode.id)}
                >
                  <span>{lang() === 'es' ? mode.labelEs : mode.labelEn}</span>
                  <Show when={mode.id === 'games' && games().length > 0}>
                    <span class="rounded px-1 text-[10px] font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] tabular-nums">
                      {games().length}
                    </span>
                  </Show>
                </button>
              );
            }}
          </For>
        </fieldset>
      </div>

      <Show when={tab() === 'games'}>
        <div class="space-y-3">
          {/* Calm Tonal Search + Segmented Source Filter Pills */}
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="relative min-w-[240px] flex-1 max-w-md">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                autocomplete="off"
                aria-label={tr('Search saved games', 'Buscar partidas guardadas')}
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadGames()}
                placeholder={tr(
                  'Search player, ECO opening, or event…',
                  'Buscar jugador, apertura ECO o evento…'
                )}
                class="w-full h-9 rounded-[9px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] pl-9 pr-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 focus:ring-[var(--accent)] focus:outline-none transition-[box-shadow]"
              />
            </div>

            <fieldset
              aria-label={tr('Filter by source', 'Filtrar por origen')}
              class="inline-flex flex-wrap items-center gap-0.5 rounded-[9px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-0.5 border-0 m-0 min-w-0"
            >
              <For each={SOURCE_FILTERS}>
                {(src) => {
                  const selected = () => sourceFilter() === src.id;
                  return (
                    <button
                      type="button"
                      aria-pressed={selected() ? 'true' : 'false'}
                      onClick={() => setSourceFilter(src.id)}
                      class={`h-7 rounded-[7px] px-2.5 text-[12px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                        selected()
                          ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {lang() === 'es' ? src.labelEs : src.labelEn}
                    </button>
                  );
                }}
              </For>
            </fieldset>
          </div>

          <Show
            when={games().length > 0}
            fallback={
              <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-8 text-center space-y-1.5">
                <p class="text-[13.5px] font-medium text-[var(--text-secondary)] m-0">
                  {tr('No games saved locally yet.', 'Todavía no hay partidas en tu biblioteca local.')}
                </p>
                <p class="text-[12px] text-[var(--text-muted)] m-0">
                  {tr(
                    'Play a game or import public Lichess / Chess.com games from Import.',
                    'Juega una partida o importa tu historial público de Lichess / Chess.com en Importar.'
                  )}
                </p>
              </div>
            }
          >
            <div
              class="du-table-wrap rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)]"
              style={{ 'max-block-size': '560px', 'box-shadow': 'none' }}
            >
              <table class="du-table">
                <thead>
                  <tr>
                    <th>{tr('Date', 'Fecha')}</th>
                    <th>{tr('Players', 'Jugadores')}</th>
                    <th>{tr('Result', 'Resultado')}</th>
                    <th>{tr('Opening', 'Apertura')}</th>
                    <th>{tr('Accuracy', 'Precisión')}</th>
                    <th style={{ 'text-align': 'end' }}>{tr('Actions', 'Acciones')}</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={games()}>
                    {(g) => (
                      <tr>
                        <td class="whitespace-nowrap tabular-nums text-[var(--text-secondary)]">{g.date}</td>
                        <th>
                          <div class="text-[13px] font-medium text-[var(--text-primary)]">
                            {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                            {g.blackElo ? `(${g.blackElo})` : ''}
                          </div>
                          <div class="text-[11.5px] font-normal text-[var(--text-muted)]">
                            {g.event} {g.timeControl ? `· ${g.timeControl}` : ''}
                          </div>
                        </th>
                        <td class="text-[var(--accent)] tabular-nums font-semibold">{g.result}</td>
                        <td class="text-[var(--text-secondary)]">
                          <Show when={g.eco}>
                            <span class="mr-1.5 rounded-[5px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                              {g.eco}
                            </span>
                          </Show>
                          {g.openingName || tr('Unclassified', 'Sin clasificar')}
                        </td>
                        <td class="tabular-nums text-[var(--text-secondary)]">
                          {g.accuracyWhite !== null &&
                          g.accuracyWhite !== undefined &&
                          g.accuracyBlack !== null &&
                          g.accuracyBlack !== undefined
                            ? `${g.accuracyWhite}% / ${g.accuracyBlack}%`
                            : '—'}
                        </td>
                        <td class="whitespace-nowrap" style={{ 'text-align': 'end' }}>
                          <div class="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                openInAnalysis({
                                  pgn: g.pgn,
                                  gameId: g.id,
                                  title: `${g.white} vs ${g.black}`,
                                  autoReview: g.accuracyWhite === null || g.accuracyWhite === undefined,
                                  newTab: true,
                                })
                              }
                              class="inline-flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                            >
                              <Microscope
                                class="h-3.5 w-3.5 text-[var(--text-secondary)]"
                                aria-hidden="true"
                              />
                              <span>{tr('Analyze', 'Analizar')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => setPendingDelete({ game: g, origin: e.currentTarget })}
                              class="inline-flex h-7 w-7 items-center justify-center rounded-[7px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)] transition-colors cursor-pointer"
                              aria-label={tr('Delete game', 'Eliminar partida')}
                            >
                              <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Show>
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
                <button
                  type="button"
                  onClick={async () => {
                    const id = target().game.id;
                    setPendingDelete(null);
                    await api.delete(`/api/games/${id}`);
                    await loadGames();
                    showToast(tr('Game deleted.', 'Partida eliminada.'), 'info');
                  }}
                  class="style-7 slim rounded error-container on-error-container-text d2-danger-btn"
                >
                  {tr('Delete', 'Eliminar')}
                </button>
              </div>
            </div>
          )}
        </Show>
      </DuModal>
    </div>
  );
}
