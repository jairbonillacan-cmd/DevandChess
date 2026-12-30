import type {
  BroadcastGame,
  BroadcastListResponse,
  BroadcastRoundResponse,
  BroadcastSummary,
} from '@escaque/shared';
import { Microscope, RefreshCw, Trophy } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { openInAnalysis, showToast } from '../../store/appStore';
import { ChessboardSolid } from '../board/ChessboardSolid';
import { DuMatrixThinking } from '../devand/DevandPrimitives';

export function LiveBroadcastsSection() {
  const [listData, setListData] = createSignal<BroadcastListResponse | null>(null);
  const [loadingList, setLoadingList] = createSignal(true);
  const [selectedBroadcast, setSelectedBroadcast] = createSignal<BroadcastSummary | null>(null);
  const [selectedRoundId, setSelectedRoundId] = createSignal<string>('');
  const [roundData, setRoundData] = createSignal<BroadcastRoundResponse | null>(null);
  const [loadingRound, setLoadingRound] = createSignal(false);
  const [previewGame, setPreviewGame] = createSignal<BroadcastGame | null>(null);

  const loadBroadcasts = async (forceRefresh = false) => {
    setLoadingList(true);
    try {
      const url = forceRefresh ? '/api/broadcasts?refresh=1' : '/api/broadcasts';
      const res = await api.get<BroadcastListResponse>(url);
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
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not load live tournaments.', 'No se pudieron cargar los torneos en vivo.'),
        'err'
      );
    } finally {
      setLoadingList(false);
    }
  };

  const loadRoundGames = async (roundId: string) => {
    if (!roundId) return;
    setLoadingRound(true);
    try {
      const res = await api.get<BroadcastRoundResponse>(`/api/broadcasts/${encodeURIComponent(roundId)}`);
      setRoundData(res);
      setPreviewGame(res.games[0] ?? null);
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not load round games.', 'No se pudieron cargar las partidas de la ronda.'),
        'err'
      );
    } finally {
      setLoadingRound(false);
    }
  };

  onMount(() => {
    void loadBroadcasts();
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

  return (
    <div class="space-y-3">
      {/* Slim single-line relay bar — keeps full board + primary Analyze CTA cleanly above the 900px fold */}
      <div class="flex flex-wrap items-center justify-between gap-2 px-1">
        <div class="flex items-center gap-2 body-small outline-text">
          <span
            class="h-2 w-2 rounded-full shrink-0"
            style={{
              background: listData()?.live ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-primary)',
            }}
            aria-hidden="true"
          />
          <span class="label-medium on-surface-text">
            {listData()?.live ? tr('Live feed', 'En vivo') : tr('Offline cache', 'Caché local')}
          </span>
          <span class="hidden sm:inline opacity-60" aria-hidden="true">
            ·
          </span>
          <span class="hidden sm:inline">
            {listData()?.source === 'lichess'
              ? tr('Lichess Broadcasts (60s cache)', 'Lichess Broadcasts (caché 60s)')
              : tr('Curated local tournament selection', 'Selección curada local')}
          </span>
        </div>

        <button
          type="button"
          disabled={loadingList()}
          onClick={() => void loadBroadcasts(true)}
          class="dc-tool-btn dc-tool-btn--compact"
        >
          <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{tr('Refresh', 'Actualizar')}</span>
        </button>
      </div>

      <Show
        when={!loadingList() || (listData()?.broadcasts.length ?? 0) > 0}
        fallback={
          <div class="content-box surface-container-low padding-32 align-center justify-center">
            <DuMatrixThinking
              label={tr('Loading live international tournaments…', 'Cargando torneos internacionales…')}
            />
          </div>
        }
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
                        <span
                          class="mt-1.5 h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ background: 'var(--md-sys-color-success)' }}
                          title={tr('Ongoing', 'En curso')}
                          aria-hidden="true"
                        />
                        <span class="sr-only">{tr('Ongoing', 'En curso')}</span>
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
                      <Show when={b().description}>
                        <p class="body-small outline-text mt-0.5 truncate" style={{ margin: 0 }}>
                          {b().description}
                        </p>
                      </Show>
                    </div>

                    <Show when={b().rounds.length > 0}>
                      <select
                        value={selectedRoundId()}
                        aria-label={tr('Select tournament round', 'Seleccionar ronda del torneo')}
                        onChange={(e) => setSelectedRoundId(e.currentTarget.value)}
                        class="du-custom-select shrink-0"
                        style={{ 'min-inline-size': '170px' }}
                      >
                        <For each={b().rounds}>
                          {(r) => (
                            <option value={r.id}>
                              {r.name}
                              {r.ongoing ? tr(' (Live)', ' (En vivo)') : ''}
                            </option>
                          )}
                        </For>
                      </select>
                    </Show>
                  </div>

                  <Show
                    when={!loadingRound()}
                    fallback={
                      <DuMatrixThinking
                        label={tr('Loading round boards…', 'Descargando mesas de la ronda…')}
                      />
                    }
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
                                  <span class="status-chip tabular-nums" data-tone="primary">
                                    {pg().result}
                                  </span>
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
                                    {pg().moveCount} {tr('moves', 'jug.')}
                                  </span>
                                </div>

                                <Show when={pg().opening || pg().eco}>
                                  <div class="body-small outline-text truncate">
                                    <Show when={pg().eco}>
                                      <strong class="primary-text mr-1">{pg().eco}</strong>
                                    </Show>
                                    {pg().opening}
                                  </div>
                                </Show>

                                <button
                                  type="button"
                                  onClick={() => openGameInAnalysisTab(pg())}
                                  class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center"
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
                                      <span class="status-chip shrink-0 tabular-nums" data-tone="primary">
                                        {g.result}
                                      </span>
                                    </div>
                                    <div class="flex items-center justify-between gap-2">
                                      <span class="truncate label-medium on-surface-variant-text">
                                        {g.black} {g.blackElo ? `(${g.blackElo})` : ''}
                                      </span>
                                      <span class="body-small outline-text tabular-nums shrink-0">
                                        {g.eco ? `${g.eco} · ` : ''}
                                        {g.moveCount} {tr('moves', 'jug.')}
                                      </span>
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openGameInAnalysisTab(g)}
                                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity"
                                    title={tr('Analyze in new tab', 'Analizar en pestaña')}
                                    aria-label={`${tr('Analyze in new tab', 'Analizar en pestaña')}: ${g.white} vs ${g.black}`}
                                  >
                                    <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              );
                            }}
                          </For>
                        </div>
                      </div>
                    </Show>
                  </Show>
                </div>
              )}
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
