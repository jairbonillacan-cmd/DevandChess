import type {
  BroadcastGame,
  BroadcastListResponse,
  BroadcastRoundResponse,
  BroadcastSummary,
} from '@escaque/shared';
import { Info, Microscope, RefreshCw, Trophy } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { openInAnalysis, showToast } from '../../store/appStore';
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

export function LiveBroadcastsSection() {
  let disposed = false;
  let listAbort: AbortController | null = null;
  let roundAbort: AbortController | null = null;

  const [listData, setListData] = createSignal<BroadcastListResponse | null>(null);
  const [loadingList, setLoadingList] = createSignal(true);
  const [selectedBroadcast, setSelectedBroadcast] = createSignal<BroadcastSummary | null>(null);
  const [selectedRoundId, setSelectedRoundId] = createSignal<string>('');
  const [roundData, setRoundData] = createSignal<BroadcastRoundResponse | null>(null);
  const [loadingRound, setLoadingRound] = createSignal(false);
  const [previewGame, setPreviewGame] = createSignal<BroadcastGame | null>(null);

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
        if (!selectedRoundId() || !pick.rounds.some((r) => r.id === selectedRoundId())) {
          setSelectedRoundId(pick.defaultRoundId || pick.rounds[0]?.id || '');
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

  const loadRoundGames = async (roundId: string) => {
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
      setPreviewGame(res.games[0] ?? null);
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

  const games = createMemo(() => roundData()?.games ?? []);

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

  const isLiveGameResult = (res: string) => res === '*' || res === '';

  return (
    <div class="space-y-3 dc-view-enter">
      {/* Slim single-line relay bar — keeps full board + primary Analyze CTA cleanly above the 900px fold */}
      <div class="flex flex-wrap items-center justify-between gap-2 px-1">
        <div class="flex flex-wrap items-center gap-2 body-small outline-text">
          <DuBadge
            tone={listData()?.live ? 'success' : 'primary'}
            size="sm"
            dot
            pulse={Boolean(listData()?.live)}
          >
            {listData()?.live ? tr('Live feed', 'En vivo') : tr('Offline cache', 'Caché local')}
          </DuBadge>
          <span class="hidden sm:inline opacity-50" aria-hidden="true">
            ·
          </span>
          <span class="hidden sm:inline">
            {listData()?.source === 'lichess'
              ? tr('Lichess Broadcasts (60s cache)', 'Lichess Broadcasts (caché 60s)')
              : tr('Curated local tournament selection', 'Selección curada local')}
          </span>
          <Show when={(listData()?.broadcasts.length ?? 0) > 0}>
            <span class="opacity-50" aria-hidden="true">
              ·
            </span>
            <span class="tabular-nums">
              <DuRollingNumber
                value={listData()?.broadcasts.length ?? 0}
                suffix={` ${(listData()?.broadcasts.length ?? 0) === 1 ? tr('event', 'torneo') : tr('events', 'torneos')}`}
              />
            </span>
          </Show>
        </div>

        <DuAsyncButton
          compact
          label={tr('Refresh', 'Actualizar')}
          loadingLabel={tr('Syncing…', 'Sincronizando…')}
          successLabel={tr('Updated', 'Actualizado')}
          icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
          onAction={() => loadBroadcasts(true)}
          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
        />
      </div>

      <DuSkeletonReveal
        loading={loadingList() && (listData()?.broadcasts.length ?? 0) === 0}
        variant="card"
        rows={6}
        ariaLabel={tr('Loading live international tournaments…', 'Cargando torneos internacionales…')}
      >
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Tournament list — standard block scroll container (never flex-shrinks items) */}
          <div
            class="block max-h-[560px] space-y-1.5 overflow-y-auto rounded-[13px] bg-[var(--bg-surface)] p-2.5 xl:col-span-4"
            style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
          >
            <For each={listData()?.broadcasts ?? []}>
              {(b) => {
                const isSelected = () => selectedBroadcast()?.id === b.id;
                return (
                  <button
                    type="button"
                    onClick={() => selectBroadcast(b)}
                    data-active={isSelected() ? 'true' : 'false'}
                    aria-pressed={isSelected() ? 'true' : 'false'}
                    class="dc-row-card dc-cv-item flex w-full flex-col items-start gap-1 text-left cursor-pointer"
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
                    <span class="w-full truncate body-small outline-text leading-[1.35]">
                      {b.location || b.group || tr('International tournament', 'Torneo internacional')}
                      {b.timeControl ? ` · ${b.timeControl}` : ''}
                    </span>
                  </button>
                );
              }}
            </For>
          </div>

          {/* Round games + Live preview board */}
          <div class="space-y-3 xl:col-span-8">
            <Show when={selectedBroadcast()}>
              {(b) => (
                <div class="content-box surface-container-low gap-10" style={{ padding: '14px' }}>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                      <h3
                        class="title-small on-surface-text flex items-center gap-2 truncate"
                        style={{ margin: 0 }}
                      >
                        <Trophy class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                        <span class="truncate">{b().name}</span>
                      </h3>
                      <Show when={b().description && (b().description?.length ?? 0) <= 100}>
                        <p class="body-small outline-text mt-0.5 truncate" style={{ margin: 0 }}>
                          {b().description}
                        </p>
                      </Show>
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

                  <Show when={b().description && (b().description?.length ?? 0) > 100}>
                    <DuPrettyDetails
                      summary={tr('Tournament overview', 'Detalles del torneo')}
                      icon={() => <Info class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                    >
                      <p class="body-small on-surface-variant-text m-0 leading-relaxed">{b().description}</p>
                    </DuPrettyDetails>
                  </Show>

                  <DuSkeletonReveal
                    loading={loadingRound()}
                    variant="list"
                    rows={5}
                    ariaLabel={tr('Loading round boards…', 'Descargando mesas de la ronda…')}
                  >
                    <Show
                      when={games().length > 0}
                      fallback={
                        <p class="body-small outline-text" style={{ margin: 0 }}>
                          {tr(
                            'No games available for this round yet. Try another round from the selector.',
                            'Esta ronda aún no tiene partidas disponibles. Prueba otra ronda.'
                          )}
                        </p>
                      }
                    >
                      <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
                        <div class="lg:col-span-6">
                          <Show when={previewGame()}>
                            {(pg) => (
                              <div class="mx-auto w-full max-w-[340px] space-y-2.5">
                                <div class="simple-container justify-between align-center gap-8 body-small">
                                  <span class="label-medium on-surface-text truncate">
                                    {pg().black}{' '}
                                    <Show when={pg().blackElo}>
                                      <span class="outline-text tabular-nums">({pg().blackElo})</span>
                                    </Show>
                                  </span>
                                  <DuBadge
                                    tone={isLiveGameResult(pg().result) ? 'success' : 'primary'}
                                    size="xs"
                                    mono
                                    dot={isLiveGameResult(pg().result)}
                                  >
                                    {isLiveGameResult(pg().result) ? tr('Live', 'En juego') : pg().result}
                                  </DuBadge>
                                </div>

                                <div class="flex justify-center">
                                  <ChessboardSolid fen={pg().lastFen} interactive={false} maxWidth={340} />
                                </div>

                                <div class="simple-container justify-between align-center gap-8 body-small">
                                  <span class="label-medium on-surface-text truncate">
                                    {pg().white}{' '}
                                    <Show when={pg().whiteElo}>
                                      <span class="outline-text tabular-nums">({pg().whiteElo})</span>
                                    </Show>
                                  </span>
                                  <span class="body-small outline-text tabular-nums">
                                    <DuRollingNumber
                                      value={pg().moveCount}
                                      suffix={` ${pg().moveCount === 1 ? tr('move', 'jug.') : tr('moves', 'jug.')}`}
                                    />
                                  </span>
                                </div>

                                <Show when={pg().opening || pg().eco}>
                                  <div class="flex items-center gap-1.5 body-small outline-text truncate">
                                    <Show when={pg().eco}>
                                      {(eco) => (
                                        <DuTag tone="primary" size="xs" mono class="shrink-0">
                                          {eco()}
                                        </DuTag>
                                      )}
                                    </Show>
                                    <span class="truncate">{pg().opening}</span>
                                  </div>
                                </Show>

                                <button
                                  type="button"
                                  onClick={() => openGameInAnalysisTab(pg())}
                                  class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center anim-ripple"
                                  style={{ 'min-block-size': '34px' }}
                                >
                                  <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{tr('Analyze in new tab', 'Analizar en pestaña')}</span>
                                </button>
                              </div>
                            )}
                          </Show>
                        </div>

                        <div class="max-h-[440px] space-y-1.5 overflow-y-auto lg:col-span-6">
                          <For each={games()}>
                            {(g) => {
                              const active = () => previewGame()?.id === g.id;
                              return (
                                <div
                                  class="dc-row-card dc-cv-item group relative flex items-center gap-2"
                                  data-active={active() ? 'true' : 'false'}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setPreviewGame(g)}
                                    class="min-w-0 flex-1 space-y-1 text-left cursor-pointer"
                                    style={{ border: 'none', background: 'transparent', padding: 0 }}
                                    aria-pressed={active() ? 'true' : 'false'}
                                  >
                                    <div class="flex items-center justify-between gap-2">
                                      <span class="truncate label-medium on-surface-text">
                                        {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''}
                                      </span>
                                      <DuBadge
                                        tone={isLiveGameResult(g.result) ? 'success' : 'primary'}
                                        size="xs"
                                        mono
                                        class="shrink-0"
                                      >
                                        {isLiveGameResult(g.result) ? '*' : g.result}
                                      </DuBadge>
                                    </div>
                                    <div class="flex items-center justify-between gap-2">
                                      <span class="truncate label-medium on-surface-variant-text">
                                        {g.black} {g.blackElo ? `(${g.blackElo})` : ''}
                                      </span>
                                      <span class="body-small outline-text tabular-nums shrink-0">
                                        {g.eco ? `${g.eco} · ` : ''}
                                        {g.moveCount}{' '}
                                        {g.moveCount === 1 ? tr('move', 'jug.') : tr('moves', 'jug.')}
                                      </span>
                                    </div>
                                  </button>
                                  <DuTooltip text={tr('Analyze in new tab', 'Analizar en pestaña')}>
                                    {(hintId) => (
                                      <button
                                        type="button"
                                        {...({ interestfor: hintId } as Record<string, string>)}
                                        onClick={() => openGameInAnalysisTab(g)}
                                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0 opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
                                        aria-label={`${tr('Analyze in new tab', 'Analizar en pestaña')}: ${g.white} vs ${g.black}`}
                                      >
                                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    )}
                                  </DuTooltip>
                                </div>
                              );
                            }}
                          </For>
                        </div>
                      </div>
                    </Show>
                  </DuSkeletonReveal>
                </div>
              )}
            </Show>
          </div>
        </div>
      </DuSkeletonReveal>
    </div>
  );
}
