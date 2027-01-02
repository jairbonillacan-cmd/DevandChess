import type {
  BroadcastGame,
  BroadcastListResponse,
  BroadcastRoundResponse,
  BroadcastSummary,
} from '@escaque/shared';
import { Info, Microscope, Radio, RefreshCw, Search, Swords, Trophy, X } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { openInAnalysis, openInPlay, showToast } from '../../store/appStore';
import { ChessboardSolid } from '../board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  DuPrettyDetails,
  DuPrettySelect,
  DuRollingNumber,
  type DuSelectOption,
  DuSkeletonReveal,
  DuTag,
  DuTooltip,
} from '../devand/DevandPrimitives';

const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function isLiveGameResult(res: string): boolean {
  return res === '*' || res === '';
}

function formatBroadcastResult(res: string): string {
  if (isLiveGameResult(res)) return tr('Live', 'Vivo');
  return res === '1/2-1/2' ? '½-½' : res;
}

function formatMovesSuffix(count: number): string {
  return ` ${count === 1 ? tr('move', 'jugada') : tr('moves', 'jugadas')}`;
}

function formatEventsSuffix(count: number): string {
  return ` ${count === 1 ? tr('event', 'torneo') : tr('events', 'torneos')}`;
}

function SideDot(props: { color: 'white' | 'black' }) {
  return (
    <span
      class="inline-block h-2 w-2 rounded-full shrink-0"
      style={{
        background: props.color === 'white' ? '#f4f2ec' : '#1e2127',
        border: SIDE_DOT_BORDER,
      }}
      aria-hidden="true"
    />
  );
}

export function LiveBroadcastsSection() {
  let disposed = false;
  let listAbort: AbortController | null = null;
  let roundAbort: AbortController | null = null;
  let searchInputEl: HTMLInputElement | undefined;
  let lastCompositionEndAt: number | null = null;

  const [listData, setListData] = createSignal<BroadcastListResponse | null>(null);
  const [loadingList, setLoadingList] = createSignal(true);
  const [selectedBroadcast, setSelectedBroadcast] = createSignal<BroadcastSummary | null>(null);
  const [selectedRoundId, setSelectedRoundId] = createSignal<string>('');
  const [roundData, setRoundData] = createSignal<BroadcastRoundResponse | null>(null);
  const [loadingRound, setLoadingRound] = createSignal(false);
  const [previewGame, setPreviewGame] = createSignal<BroadcastGame | null>(null);

  const [searchQuery, setSearchQuery] = createSignal('');
  const [liveOnly, setLiveOnly] = createSignal(false);

  const loadRoundGames = async (roundId: string, preserveSelection = false) => {
    if (!roundId) return;
    roundAbort?.abort();
    const ac = new AbortController();
    roundAbort = ac;
    setLoadingRound(true);
    try {
      const res = await apiRequest<BroadcastRoundResponse>(`/api/broadcasts/${encodeURIComponent(roundId)}`, {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setRoundData(res);
      const currentPreviewId = previewGame()?.id;
      const kept =
        preserveSelection && currentPreviewId
          ? (res.games.find((g) => g.id === currentPreviewId) ?? null)
          : null;
      setPreviewGame(kept ?? res.games[0] ?? null);
    } catch (err) {
      if (isAbortError(err) || disposed) return;
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not load round games.', 'No se pudieron cargar las partidas de la ronda.'),
        'err'
      );
    } finally {
      if (!disposed && !ac.signal.aborted) {
        setLoadingRound(false);
      }
    }
  };

  const loadBroadcasts = async (forceRefresh = false): Promise<boolean> => {
    listAbort?.abort();
    const ac = new AbortController();
    listAbort = ac;
    setLoadingList(true);
    try {
      const url = forceRefresh ? '/api/broadcasts?refresh=1' : '/api/broadcasts';
      const res = await apiRequest<BroadcastListResponse>(url, { signal: ac.signal });
      if (disposed || ac.signal.aborted) return false;
      setListData(res);
      if (res.broadcasts.length > 0) {
        const current = selectedBroadcast();
        const found = current ? res.broadcasts.find((b) => b.id === current.id) : null;
        const pick = found ?? res.broadcasts[0];
        setSelectedBroadcast(pick);
        const currentRound = selectedRoundId();
        const nextRoundId =
          currentRound && pick.rounds.some((r) => r.id === currentRound)
            ? currentRound
            : pick.defaultRoundId || pick.rounds[0]?.id || '';
        if (nextRoundId !== currentRound) {
          setSelectedRoundId(nextRoundId);
        } else if (forceRefresh && nextRoundId) {
          void loadRoundGames(nextRoundId, true);
        }
      }
      return true;
    } catch (err) {
      if (isAbortError(err) || disposed) return false;
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not load live tournaments.', 'No se pudieron cargar los torneos en vivo.'),
        'err'
      );
      return false;
    } finally {
      if (!disposed && !ac.signal.aborted) {
        setLoadingList(false);
      }
    }
  };

  onMount(() => {
    void loadBroadcasts();
    onCleanup(() => {
      disposed = true;
      listAbort?.abort();
      roundAbort?.abort();
      listAbort = null;
      roundAbort = null;
    });
  });

  createEffect(() => {
    const rid = selectedRoundId();
    if (rid) void loadRoundGames(rid);
  });

  const selectBroadcast = (b: BroadcastSummary) => {
    setSelectedBroadcast(b);
    const activeRound =
      b.rounds.find((r) => r.ongoing) ?? b.rounds.find((r) => r.id === b.defaultRoundId) ?? b.rounds[0];
    setSelectedRoundId(activeRound?.id ?? b.defaultRoundId);
  };

  const openGameInAnalysisTab = (g: BroadcastGame) => {
    openInAnalysis({
      pgn: g.pgn || undefined,
      fen: g.pgn ? undefined : g.lastFen,
      title: `${g.white} - ${g.black}`,
      newTab: true,
    });
    showToast(
      tr(
        `Opened "${g.white} vs ${g.black}" in a new analysis tab.`,
        `Partida "${g.white} vs ${g.black}" abierta en una nueva pestaña.`
      ),
      'ok'
    );
  };

  const playGameFromHere = (g: BroadcastGame) => {
    const targetFen = g.lastFen || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const turnColor: 'white' | 'black' = targetFen.split(' ')[1] === 'b' ? 'black' : 'white';
    openInPlay({
      fen: targetFen,
      color: turnColor,
      title: `${g.white} - ${g.black}`,
    });
  };

  const allBroadcasts = createMemo(() => listData()?.broadcasts ?? []);
  const liveBroadcastsCount = createMemo(() => allBroadcasts().filter((b) => b.ongoing).length);
  const games = createMemo(() => roundData()?.games ?? []);
  const normalizedQuery = createMemo(() => normalizeSearch(searchQuery().trim()));

  const gameMatchesQuery = (g: BroadcastGame, q: string): boolean => {
    if (!q) return true;
    return (
      normalizeSearch(g.white).includes(q) ||
      normalizeSearch(g.black).includes(q) ||
      (g.eco ? normalizeSearch(g.eco).includes(q) : false) ||
      (g.opening ? normalizeSearch(g.opening).includes(q) : false)
    );
  };

  const matchingGamesInRound = createMemo(() => {
    const q = normalizedQuery();
    const list = games();
    if (!q) return list;
    return list.filter((g) => gameMatchesQuery(g, q));
  });

  const isFilteringGamesByQuery = createMemo(
    () => Boolean(normalizedQuery()) && matchingGamesInRound().length > 0
  );

  const visibleGames = createMemo(() => {
    const base = isFilteringGamesByQuery() ? matchingGamesInRound() : games();
    if (!liveOnly()) return base;
    return [...base].sort((a, b) => Number(isLiveGameResult(b.result)) - Number(isLiveGameResult(a.result)));
  });

  const liveGamesCount = createMemo(() => games().filter((g) => isLiveGameResult(g.result)).length);

  const filteredBroadcasts = createMemo(() => {
    const q = normalizedQuery();
    const onlyLive = liveOnly();
    const currentId = selectedBroadcast()?.id;
    const currentHasPlayerMatch = isFilteringGamesByQuery();

    return allBroadcasts().filter((b) => {
      if (onlyLive && !b.ongoing) return false;
      if (!q) return true;
      if (currentHasPlayerMatch && b.id === currentId) return true;
      return (
        normalizeSearch(b.name).includes(q) ||
        (b.location ? normalizeSearch(b.location).includes(q) : false) ||
        (b.group ? normalizeSearch(b.group).includes(q) : false) ||
        (b.format ? normalizeSearch(b.format).includes(q) : false) ||
        (b.timeControl ? normalizeSearch(b.timeControl).includes(q) : false) ||
        b.rounds.some((r) => normalizeSearch(r.name).includes(q))
      );
    });
  });

  const hasActiveFilter = () => Boolean(searchQuery().trim()) || liveOnly();

  const clearFilters = () => {
    setSearchQuery('');
    setLiveOnly(false);
    searchInputEl?.focus();
  };

  const handleSearchKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && searchQuery()) {
      e.preventDefault();
      setSearchQuery('');
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.isComposing) return;
    if (lastCompositionEndAt !== null && Math.abs(e.timeStamp - lastCompositionEndAt) < 50) return;

    if (isFilteringGamesByQuery()) {
      const firstGame = visibleGames()[0];
      if (firstGame) setPreviewGame(firstGame);
      return;
    }
    const firstEvent = filteredBroadcasts()[0];
    if (firstEvent && firstEvent.id !== selectedBroadcast()?.id) {
      selectBroadcast(firstEvent);
    }
  };

  const roundOptions = createMemo<readonly DuSelectOption<string>[]>(() => {
    const b = selectedBroadcast();
    if (!b) return [];
    return b.rounds.map((r) => ({
      value: r.id,
      label: r.name,
      badge: r.ongoing ? tr('Live', 'En vivo') : undefined,
      color: r.ongoing ? 'var(--md-sys-color-success)' : undefined,
    }));
  });

  const selectedRoundName = createMemo(() => {
    const b = selectedBroadcast();
    const rid = selectedRoundId();
    return b?.rounds.find((r) => r.id === rid)?.name ?? '';
  });

  const selectedBroadcastMeta = createMemo(() => {
    const b = selectedBroadcast();
    if (!b) return '';
    const parts = [b.location || b.group, b.timeControl, b.format].filter(Boolean);
    if (parts.length > 0) return parts.join(' · ');
    return tr('International GM broadcast', 'Transmisión internacional GM');
  });

  return (
    <div class="space-y-3 dc-view-enter">
      {/* Slim relay status + instant filter bar — keeps preview board & Analyze CTA cleanly above the 900px fold */}
      <div class="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div class="flex flex-wrap items-center gap-2 body-small outline-text">
          <DuBadge
            tone={listData()?.live ? 'success' : 'primary'}
            size="sm"
            dot
            pulse={Boolean(listData()?.live)}
          >
            {listData()?.live ? tr('Live feed', 'En vivo') : tr('Offline cache', 'Caché local')}
          </DuBadge>
          <span class="hidden md:inline opacity-50" aria-hidden="true">
            ·
          </span>
          <span class="hidden md:inline">
            {listData()?.source === 'lichess'
              ? tr('Lichess Broadcasts (60s cache)', 'Lichess Broadcasts (caché 60s)')
              : tr('Curated local tournament selection', 'Selección curada local')}
          </span>
          <Show when={allBroadcasts().length > 0}>
            <span class="opacity-50" aria-hidden="true">
              ·
            </span>
            <span class="tabular-nums">
              <DuRollingNumber
                value={filteredBroadcasts().length}
                suffix={formatEventsSuffix(filteredBroadcasts().length)}
              />
              <Show when={hasActiveFilter() && filteredBroadcasts().length !== allBroadcasts().length}>
                <span class="opacity-70"> / {allBroadcasts().length}</span>
              </Show>
            </span>
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div class="relative flex-1 min-w-[180px] sm:w-[244px] sm:flex-none">
            <Search
              class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              ref={searchInputEl}
              type="text"
              autocomplete="off"
              spellcheck={false}
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
              onCompositionEnd={(e) => {
                lastCompositionEndAt = e.timeStamp;
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={tr('Filter events, players, ECO…', 'Filtrar torneos, jugadores, ECO…')}
              aria-label={tr(
                'Filter broadcast tournaments or players',
                'Filtrar torneos en vivo o jugadores'
              )}
              class="style-2 full-width !min-h-[30px] !py-1 !pl-8 !pr-7 text-[12.5px]"
            />
            <Show when={searchQuery().length > 0}>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputEl?.focus();
                }}
                aria-label={tr('Clear search filter', 'Limpiar filtro de búsqueda')}
                class="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-[5px] border-0 bg-transparent text-[var(--text-muted)] cursor-pointer transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--bg-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)]"
              >
                <X class="h-3 w-3" aria-hidden="true" />
              </button>
            </Show>
          </div>

          <button
            type="button"
            aria-pressed={liveOnly() ? 'true' : 'false'}
            onClick={() => setLiveOnly((prev) => !prev)}
            class="dc-filter-pill gap-1.5 shrink-0 !h-[30px]"
          >
            <span
              class={`inline-block h-1.5 w-1.5 rounded-full shrink-0 ${
                liveBroadcastsCount() > 0 && liveOnly() ? 'dc-badge__dot is-pulsing' : ''
              }`}
              style={{
                background: liveBroadcastsCount() > 0 ? 'var(--md-sys-color-success)' : 'var(--text-muted)',
              }}
              aria-hidden="true"
            />
            <span>{tr('Live only', 'Solo en vivo')}</span>
            <span class="tabular-nums text-[11px] opacity-70">{liveBroadcastsCount()}</span>
          </button>

          <DuAsyncButton
            compact
            label={tr('Refresh', 'Actualizar')}
            loadingLabel={tr('Syncing…', 'Sincronizando…')}
            successLabel={tr('Updated', 'Actualizado')}
            icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
            onAction={() => loadBroadcasts(true)}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
          />
        </div>
      </div>

      <DuSkeletonReveal
        loading={loadingList() && allBroadcasts().length === 0}
        variant="card"
        rows={6}
        height="520px"
        ariaLabel={tr('Loading live international tournaments…', 'Cargando torneos internacionales…')}
      >
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Tournament list — stable height & scrollbar gutter prevent horizontal/vertical jump while filtering */}
          <section
            class="block max-h-[560px] min-h-[260px] xl:min-h-[540px] space-y-1.5 overflow-y-auto rounded-[13px] bg-[var(--bg-surface)] p-2.5 xl:col-span-4"
            style={{
              'box-shadow': '0 0 0 1px var(--border-subtle) inset',
              'scrollbar-gutter': 'stable',
            }}
            aria-label={tr('Broadcast events list', 'Lista de torneos en transmisión')}
          >
            <Show
              when={filteredBroadcasts().length > 0}
              fallback={
                <div class="flex min-h-[220px] flex-col items-center justify-center gap-2.5 px-4 py-8 text-center">
                  <Radio class="h-5 w-5 text-[var(--text-muted)] opacity-60" aria-hidden="true" />
                  <p class="m-0 text-[12.5px] text-[var(--text-muted)]">
                    {liveOnly() && liveBroadcastsCount() === 0
                      ? tr(
                          'No broadcasts are currently live right now.',
                          'No hay transmisiones en curso en este momento.'
                        )
                      : tr(
                          'No broadcasts match your current filter.',
                          'Ningún torneo coincide con tu filtro actual.'
                        )}
                  </p>
                  <Show when={hasActiveFilter()}>
                    <button
                      type="button"
                      onClick={clearFilters}
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                    >
                      {tr('Show all events', 'Mostrar todos')}
                    </button>
                  </Show>
                </div>
              }
            >
              <For each={filteredBroadcasts()}>
                {(b) => {
                  const isSelected = () => selectedBroadcast()?.id === b.id;
                  return (
                    <button
                      type="button"
                      onClick={() => selectBroadcast(b)}
                      data-active={isSelected() ? 'true' : 'false'}
                      aria-pressed={isSelected() ? 'true' : 'false'}
                      class="dc-row-card dc-cv-item flex w-full flex-col items-start gap-1 text-left cursor-pointer active:scale-[0.99] motion-reduce:transform-none transition-[background-color,border-color,box-shadow,transform] duration-150"
                    >
                      <div class="flex w-full items-start justify-between gap-2">
                        <span class="min-w-0 flex-1 line-clamp-2 label-medium on-surface-text leading-[1.35]">
                          {b.name}
                        </span>
                        <Show when={b.ongoing}>
                          <DuBadge tone="success" size="xs" dot pulse class="shrink-0">
                            {tr('Live', 'Vivo')}
                          </DuBadge>
                        </Show>
                      </div>
                      <div class="flex w-full items-center justify-between gap-2 body-small outline-text leading-[1.35]">
                        <span class="min-w-0 truncate">
                          {b.location || b.group || tr('International tournament', 'Torneo internacional')}
                          {b.timeControl ? ` · ${b.timeControl}` : ''}
                        </span>
                        <Show when={b.rounds.length > 0}>
                          <span class="shrink-0 text-[11px] opacity-75 tabular-nums">
                            {b.rounds.length} {b.rounds.length === 1 ? tr('rd', 'rda') : tr('rds', 'rdas')}
                          </span>
                        </Show>
                      </div>
                    </button>
                  );
                }}
              </For>
            </Show>
          </section>

          {/* Round games + Live preview board — pixel-locked stage prevents layout jump on tournament/round switch */}
          <div class="space-y-3 xl:col-span-8">
            <Show when={selectedBroadcast()}>
              {(b) => (
                <div class="content-box surface-container-low" style={{ padding: '14px', gap: '10px' }}>
                  {/* Fixed-rhythm tournament header + preserved DuPrettySelect round picker */}
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                      <h3
                        class="title-small on-surface-text flex items-center gap-2 truncate"
                        style={{ margin: 0 }}
                      >
                        <Trophy class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                        <span class="truncate">{b().name}</span>
                        <Show when={b().ongoing}>
                          <DuBadge tone="success" size="xs" dot pulse class="shrink-0">
                            {tr('Live', 'Vivo')}
                          </DuBadge>
                        </Show>
                      </h3>
                      <p class="body-small outline-text mt-0.5 min-h-[18px] truncate" style={{ margin: 0 }}>
                        {selectedBroadcastMeta()}
                      </p>
                    </div>

                    <Show when={roundOptions().length > 0}>
                      <DuPrettySelect
                        compact
                        align="end"
                        searchable={roundOptions().length > 8}
                        ariaLabel={tr('Select tournament round', 'Seleccionar ronda del torneo')}
                        options={roundOptions()}
                        value={selectedRoundId()}
                        onChange={setSelectedRoundId}
                        class="shrink-0 min-w-[168px]"
                      />
                    </Show>
                  </div>

                  {/* Reserved 2px sync bar — zero layout shift during tournament/round transitions */}
                  <div
                    class="h-[2px] w-full overflow-hidden rounded-full bg-transparent"
                    aria-hidden={!loadingRound()}
                  >
                    <Show when={loadingRound()}>
                      <div class="dc-route-bar" />
                    </Show>
                  </div>

                  {/* Stable-height board + game cards stage (keeps board mounted across switches) */}
                  <div class="min-h-[468px]">
                    <Show
                      when={roundData() !== null}
                      fallback={
                        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
                          <div class="lg:col-span-6">
                            <div class="mx-auto w-full max-w-[340px] space-y-2.5">
                              <DuSkeletonReveal loading variant="bar" height="24px" />
                              <DuSkeletonReveal loading variant="board" />
                              <DuSkeletonReveal loading variant="bar" height="24px" />
                              <DuSkeletonReveal loading variant="bar" height="34px" />
                            </div>
                          </div>
                          <div class="lg:col-span-6">
                            <DuSkeletonReveal
                              loading
                              variant="list"
                              rows={6}
                              ariaLabel={tr('Loading round boards…', 'Cargando mesas de la ronda…')}
                            />
                          </div>
                        </div>
                      }
                    >
                      <Show
                        when={games().length > 0}
                        fallback={
                          <div class="flex min-h-[440px] flex-col items-center justify-center gap-2 text-center">
                            <Radio class="h-5 w-5 text-[var(--text-muted)] opacity-60" aria-hidden="true" />
                            <p class="body-small outline-text max-w-[320px]" style={{ margin: 0 }}>
                              {tr(
                                'No games available for this round yet. Try another round from the selector.',
                                'Esta ronda aún no tiene partidas disponibles. Prueba otra ronda.'
                              )}
                            </p>
                          </div>
                        }
                      >
                        <div
                          class={`grid grid-cols-1 items-start gap-4 lg:grid-cols-12 transition-opacity duration-150 ${
                            loadingRound() ? 'opacity-65 pointer-events-none' : 'opacity-100'
                          }`}
                        >
                          {/* Live Preview Board (Lichess TV / ChessBase Live stage) */}
                          <div class="lg:col-span-6">
                            <Show when={previewGame()}>
                              {(pg) => {
                                const isLive = () => isLiveGameResult(pg().result);
                                const whiteWon = () => pg().result === '1-0';
                                const blackWon = () => pg().result === '0-1';

                                return (
                                  <div class="mx-auto w-full max-w-[340px] space-y-2">
                                    {/* Top (Black) player bar — fixed height prevents vertical board shift */}
                                    <div class="flex h-[26px] items-center justify-between gap-2 body-small">
                                      <span
                                        class={`flex min-w-0 items-center gap-1.5 truncate ${
                                          blackWon()
                                            ? 'font-semibold text-[var(--text-primary)]'
                                            : 'label-medium on-surface-text'
                                        }`}
                                      >
                                        <SideDot color="black" />
                                        <span class="truncate">{pg().black}</span>
                                        <Show when={pg().blackElo}>
                                          {(elo) => (
                                            <span class="shrink-0 outline-text tabular-nums">({elo()})</span>
                                          )}
                                        </Show>
                                      </span>
                                      <DuBadge
                                        tone={isLive() ? 'success' : 'primary'}
                                        size="xs"
                                        mono
                                        dot={isLive()}
                                        pulse={isLive()}
                                      >
                                        {isLive()
                                          ? tr('Live', 'En juego')
                                          : formatBroadcastResult(pg().result)}
                                      </DuBadge>
                                    </div>

                                    {/* Aspect-locked board frame */}
                                    <div class="aspect-square w-full max-w-[340px]">
                                      <ChessboardSolid
                                        fen={pg().lastFen}
                                        interactive={false}
                                        maxWidth={340}
                                      />
                                    </div>

                                    {/* Bottom (White) player bar — fixed height */}
                                    <div class="flex h-[26px] items-center justify-between gap-2 body-small">
                                      <span
                                        class={`flex min-w-0 items-center gap-1.5 truncate ${
                                          whiteWon()
                                            ? 'font-semibold text-[var(--text-primary)]'
                                            : 'label-medium on-surface-text'
                                        }`}
                                      >
                                        <SideDot color="white" />
                                        <span class="truncate">{pg().white}</span>
                                        <Show when={pg().whiteElo}>
                                          {(elo) => (
                                            <span class="shrink-0 outline-text tabular-nums">({elo()})</span>
                                          )}
                                        </Show>
                                      </span>
                                      <span class="shrink-0 body-small outline-text tabular-nums">
                                        <DuRollingNumber
                                          value={pg().moveCount}
                                          suffix={formatMovesSuffix(pg().moveCount)}
                                        />
                                      </span>
                                    </div>

                                    {/* Fixed-height opening / round bar — Analyze button never jumps vertically */}
                                    <div class="flex min-h-[22px] items-center gap-1.5 body-small outline-text truncate">
                                      <Show
                                        when={pg().opening || pg().eco}
                                        fallback={
                                          <span class="truncate opacity-75">
                                            {selectedRoundName() ||
                                              tr('Live relay board', 'Mesa en transmisión')}
                                          </span>
                                        }
                                      >
                                        <Show when={pg().eco}>
                                          {(eco) => (
                                            <DuTag tone="primary" size="xs" mono class="shrink-0">
                                              {eco()}
                                            </DuTag>
                                          )}
                                        </Show>
                                        <span class="truncate">{pg().opening}</span>
                                      </Show>
                                    </div>

                                    <div class="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openGameInAnalysisTab(pg())}
                                        class="style-7 slim rounded primary-container on-primary-container-text flex-1 justify-center anim-ripple whitespace-nowrap"
                                        style={{ 'min-block-size': '34px', padding: '0 10px' }}
                                      >
                                        <Microscope class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                        <span>{tr('Analyze in new tab', 'Analizar en pestaña')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => playGameFromHere(pg())}
                                        class="dc-tool-btn dc-tool-btn--tonal shrink-0 justify-center whitespace-nowrap"
                                        style={{
                                          'min-block-size': '34px',
                                          'border-radius': '999px',
                                          padding: '0 12px',
                                        }}
                                        title={tr(
                                          'Play out this live position vs Maia-3 or Stockfish 19',
                                          'Juega esta posición en vivo contra Maia-3 o Stockfish 19'
                                        )}
                                      >
                                        <Swords class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                        <span>{tr('Play from here', 'Jugar desde aquí')}</span>
                                      </button>
                                    </div>
                                  </div>
                                );
                              }}
                            </Show>
                          </div>

                          {/* Game Cards Column */}
                          <div class="space-y-1.5 lg:col-span-6">
                            <div class="flex h-[24px] items-center justify-between gap-2 px-1 text-[11.5px] text-[var(--text-muted)] tabular-nums">
                              <span>
                                {visibleGames().length}{' '}
                                {visibleGames().length === 1
                                  ? tr('game', 'partida')
                                  : tr('games', 'partidas')}
                                <Show when={isFilteringGamesByQuery()}>
                                  <span class="opacity-75"> ({tr('filtered', 'filtrado')})</span>
                                </Show>
                              </span>
                              <Show when={liveGamesCount() > 0}>
                                <DuBadge tone="success" size="xs" dot>
                                  {liveGamesCount()} {tr('live', 'en vivo')}
                                </DuBadge>
                              </Show>
                            </div>

                            <div
                              class="max-h-[420px] space-y-1.5 overflow-y-auto pr-0.5"
                              style={{ 'scrollbar-gutter': 'stable' }}
                            >
                              <For each={visibleGames()}>
                                {(g, gIdx) => {
                                  const active = () => previewGame()?.id === g.id;
                                  const isLive = () => isLiveGameResult(g.result);
                                  const whiteWon = () => g.result === '1-0';
                                  const blackWon = () => g.result === '0-1';

                                  return (
                                    <div
                                      class="dc-row-card dc-cv-item group relative flex items-center gap-2 transition-[background-color,border-color,box-shadow,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-[1px] motion-reduce:transform-none"
                                      data-active={active() ? 'true' : 'false'}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => setPreviewGame(g)}
                                        onDblClick={() => openGameInAnalysisTab(g)}
                                        class="min-w-0 flex-1 space-y-1 text-left cursor-pointer rounded-[6px] focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2"
                                        style={{ border: 'none', background: 'transparent', padding: 0 }}
                                        aria-pressed={active() ? 'true' : 'false'}
                                      >
                                        <div class="flex items-center justify-between gap-2">
                                          <span
                                            class={`flex min-w-0 items-center gap-1.5 truncate ${
                                              whiteWon()
                                                ? 'font-semibold text-[var(--text-primary)]'
                                                : 'label-medium on-surface-text'
                                            }`}
                                          >
                                            <span class="w-[22px] shrink-0 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                                              #{gIdx() + 1}
                                            </span>
                                            <SideDot color="white" />
                                            <span class="truncate">{g.white}</span>
                                            <Show when={g.whiteElo}>
                                              {(elo) => (
                                                <span class="shrink-0 text-[11px] outline-text tabular-nums">
                                                  ({elo()})
                                                </span>
                                              )}
                                            </Show>
                                          </span>
                                          <DuBadge
                                            tone={isLive() ? 'success' : 'primary'}
                                            size="xs"
                                            mono
                                            dot={isLive()}
                                            pulse={isLive()}
                                            class="shrink-0"
                                          >
                                            {formatBroadcastResult(g.result)}
                                          </DuBadge>
                                        </div>

                                        <div class="flex items-center justify-between gap-2">
                                          <span
                                            class={`flex min-w-0 items-center gap-1.5 truncate ${
                                              blackWon()
                                                ? 'font-semibold text-[var(--text-primary)]'
                                                : 'label-medium on-surface-variant-text'
                                            }`}
                                          >
                                            <span class="w-[22px] shrink-0" aria-hidden="true" />
                                            <SideDot color="black" />
                                            <span class="truncate">{g.black}</span>
                                            <Show when={g.blackElo}>
                                              {(elo) => (
                                                <span class="shrink-0 text-[11px] outline-text tabular-nums">
                                                  ({elo()})
                                                </span>
                                              )}
                                            </Show>
                                          </span>
                                          <span class="body-small outline-text tabular-nums shrink-0">
                                            {g.eco ? `${g.eco} · ` : ''}
                                            {g.moveCount}
                                            {formatMovesSuffix(g.moveCount)}
                                          </span>
                                        </div>
                                      </button>

                                      <div class="flex items-center gap-1 shrink-0 opacity-100 [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150">
                                        <DuTooltip text={tr('Play from here', 'Jugar desde aquí')}>
                                          {(hintId) => (
                                            <button
                                              type="button"
                                              {...({ interestfor: hintId } as Record<string, string>)}
                                              onClick={() => playGameFromHere(g)}
                                              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                                              aria-label={`${tr('Play from here', 'Jugar desde aquí')}: ${g.white} vs ${g.black}`}
                                            >
                                              <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                          )}
                                        </DuTooltip>
                                        <DuTooltip text={tr('Analyze in new tab', 'Analizar en pestaña')}>
                                          {(hintId) => (
                                            <button
                                              type="button"
                                              {...({ interestfor: hintId } as Record<string, string>)}
                                              onClick={() => openGameInAnalysisTab(g)}
                                              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                                              aria-label={`${tr('Analyze in new tab', 'Analizar en pestaña')}: ${g.white} vs ${g.black}`}
                                            >
                                              <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                          )}
                                        </DuTooltip>
                                      </div>
                                    </div>
                                  );
                                }}
                              </For>
                            </div>
                          </div>
                        </div>
                      </Show>
                    </Show>
                  </div>

                  {/* Long overview placed below the stage so board y-position stays locked across tournaments */}
                  <Show when={b().description && (b().description?.length ?? 0) > 80}>
                    <DuPrettyDetails
                      summary={tr('Tournament overview', 'Detalles del torneo')}
                      icon={() => <Info class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                    >
                      <p class="body-small on-surface-variant-text m-0 leading-relaxed">{b().description}</p>
                    </DuPrettyDetails>
                  </Show>
                </div>
              )}
            </Show>
          </div>
        </div>
      </DuSkeletonReveal>
    </div>
  );
}
