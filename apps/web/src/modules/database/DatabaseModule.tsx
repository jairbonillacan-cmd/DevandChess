import type { GameRecord } from '@escaque/shared';
import { Microscope, Play, Search, Trash2, Upload } from 'lucide-solid';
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
  DuPrettySelect,
  DuRollingNumber,
  DuSkeletonReveal,
  DuTag,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { openInAnalysis, setModule, showToast } from '../../store/appStore';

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
  { id: 'all', labelEn: 'All sources', labelEs: 'Todos los orígenes' },
  { id: 'sparring', labelEn: 'Local Play', labelEs: 'Locales' },
  { id: 'tournament', labelEn: 'Tournaments', labelEs: 'Torneos' },
  { id: 'lichess', labelEn: 'Lichess', labelEs: 'Lichess' },
  { id: 'chesscom', labelEn: 'Chess.com', labelEs: 'Chess.com' },
  { id: 'pgn', labelEn: 'PGN', labelEs: 'PGN' },
] as const;

function sourceLabel(src: string | undefined): string {
  const match = SOURCE_FILTERS.find((s) => s.id === src);
  if (!match || match.id === 'all') return src ?? 'PGN';
  return lang() === 'es' ? match.labelEs : match.labelEn;
}

function resultTone(result: string): DuBadgeTone {
  if (result === '1-0') return 'success';
  if (result === '0-1') return 'info';
  return 'neutral';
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

  const [tab, setTab] = createSignal<DatabaseTab>('games');
  const [loadingGames, setLoadingGames] = createSignal(true);
  const [games, setGames] = createSignal<GameRecord[]>([]);
  const [search, setSearch] = createSignal('');
  const [sourceFilter, setSourceFilter] = createSignal('all');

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
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingGames(false);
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
      {/* Sleek borderless underline sub-tabs (eliminates triple-stacked tab/pill tower) */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={tr('Game library sections', 'Secciones de partidas')}
          class="dc-subtabs"
        >
          <For each={DATABASE_MODES}>
            {(mode) => {
              const active = () => tab() === mode.id;
              return (
                <button
                  type="button"
                  role="tab"
                  class="dc-subtab"
                  aria-selected={active() ? 'true' : 'false'}
                  onPointerOver={() => preloadDatabaseMode(mode.id)}
                  onFocus={() => preloadDatabaseMode(mode.id)}
                  onClick={() => setTab(mode.id)}
                >
                  <span>{lang() === 'es' ? mode.labelEs : mode.labelEn}</span>
                  <Show when={mode.id === 'games' && games().length > 0}>
                    <DuBadge tone="neutral" size="xs" mono>
                      <DuRollingNumber value={games().length} />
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
          {/* Single clean row: Search input + DuPrettySelect source filter */}
          <div class="flex flex-wrap items-center gap-2">
            <div class="relative min-w-[220px] flex-1 max-w-md">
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
          </div>

          <DuSkeletonReveal loading={loadingGames() && games().length === 0} variant="list" rows={6}>
            <Show
              when={games().length > 0}
              fallback={
                <section
                  class="content-box surface-container-low items-center justify-center text-center"
                  style={{ padding: '32px 24px', gap: '8px' }}
                >
                  <p class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
                    {tr('No games saved locally yet.', 'Todavía no hay partidas en tu biblioteca local.')}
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
                      <span>{tr('Import from Lichess / Chess.com', 'Importar de Lichess / Chess.com')}</span>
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
                </section>
              }
            >
              <div
                class="du-table-wrap rounded-[13px] bg-[var(--bg-surface)]"
                style={{
                  'max-block-size': '560px',
                  'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                }}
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
                          <td class="whitespace-nowrap tabular-nums text-[var(--text-secondary)]">
                            {g.date}
                          </td>
                          <th>
                            <div class="text-[13px] font-medium text-[var(--text-primary)]">
                              {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                              {g.blackElo ? `(${g.blackElo})` : ''}
                            </div>
                            <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] font-normal text-[var(--text-muted)]">
                              <DuTag tone="neutral" size="xs">
                                {sourceLabel(g.source)}
                              </DuTag>
                              <span>
                                {g.event} {g.timeControl ? `· ${g.timeControl}` : ''}
                              </span>
                            </div>
                          </th>
                          <td>
                            <DuBadge tone={resultTone(g.result)} size="xs" mono>
                              {g.result}
                            </DuBadge>
                          </td>
                          <td class="text-[var(--text-secondary)]">
                            <Show when={g.eco}>
                              <DuTag tone="primary" size="xs" mono class="mr-1.5">
                                {g.eco}
                              </DuTag>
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
                                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                              >
                                <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{tr('Analyze', 'Analizar')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => setPendingDelete({ game: g, origin: e.currentTarget })}
                                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)]"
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
                  onConfirm={() => {
                    const id = target().game.id;
                    setPendingDelete(null);
                    void api.delete(`/api/games/${id}`).then(async () => {
                      await loadGames();
                      showToast(tr('Game deleted.', 'Partida eliminada.'), 'info');
                    });
                  }}
                />
              </div>
            </div>
          )}
        </Show>
      </DuModal>
    </div>
  );
}
