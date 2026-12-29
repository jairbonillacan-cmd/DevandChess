import type {
  BroadcastGame,
  BroadcastListResponse,
  BroadcastRoundResponse,
  BroadcastSummary,
} from '@escaque/shared';
import { Globe, Microscope, Radio, RefreshCw, Trophy } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { api } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { openInAnalysis, showToast } from '../../store/appStore';
import { ChessboardSolid } from '../board/ChessboardSolid';
import { DuMatrixThinking, DuTiltCard } from '../devand/DevandPrimitives';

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
    <div class="space-y-4">
      <div class="content-box surface-container-low border-radius-24 padding-16">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <Radio class="h-4 w-4 primary-text" />
            <div>
              <div class="title-small on-surface-text">
                {tr('Live GM & FIDE Tournaments', 'Torneos GM y FIDE en Vivo')}
              </div>
              <div class="body-small outline-text">
                {listData()?.source === 'lichess'
                  ? tr(
                      'Official live relays via Lichess Broadcasts (60s cache)',
                      'Retransmisiones oficiales vía Lichess Broadcasts (caché 60s)'
                    )
                  : tr(
                      'Curated offline selection ready to inspect without internet',
                      'Selección curada offline lista para estudiar sin conexión'
                    )}
              </div>
            </div>
          </div>

          <div class="simple-container align-center gap-8">
            <Show when={listData()}>
              {(d) => (
                <span class="status-chip" data-tone={d().live ? 'success' : 'primary'}>
                  <Globe class="h-3.5 w-3.5" />
                  {d().live ? tr('Live feed', 'En vivo') : tr('Offline cache', 'Caché local')}
                </span>
              )}
            </Show>
            <button
              type="button"
              disabled={loadingList()}
              onClick={() => void loadBroadcasts(true)}
              class="style-7 slim rounded surface-container anim-ripple"
            >
              <RefreshCw class="h-3.5 w-3.5" />
              <span>{tr('Refresh', 'Actualizar')}</span>
            </button>
          </div>
        </div>
      </div>

      <Show
        when={!loadingList() || (listData()?.broadcasts.length ?? 0) > 0}
        fallback={
          <div class="content-box surface-container-low border-radius-24 padding-32 align-center justify-center">
            <DuMatrixThinking
              label={tr('Loading live international tournaments...', 'Cargando torneos internacionales...')}
            />
          </div>
        }
      >
        <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          {/* Tournament list */}
          <div class="content-box surface-container-low border-radius-24 padding-12 max-h-[640px] overflow-y-auto gap-4 xl:col-span-4">
            <For each={listData()?.broadcasts ?? []}>
              {(b) => {
                const isSelected = () => selectedBroadcast()?.id === b.id;
                return (
                  <button
                    type="button"
                    onClick={() => selectBroadcast(b)}
                    class={`d2-select-opt ${isSelected() ? 'selected' : ''}`}
                    style={{ padding: '12px 14px' }}
                  >
                    <div class="d2-select-opt-row">
                      <span class="d2-select-opt-label on-surface-text">{b.name}</span>
                      <Show when={b.ongoing}>
                        <span class="status-chip shrink-0" data-tone="success">
                          {tr('Ongoing', 'En curso')}
                        </span>
                      </Show>
                    </div>
                    <span class="d2-select-opt-desc">
                      {b.location || b.group || tr('International tournament', 'Torneo internacional')}
                      {b.timeControl ? ` · ${b.timeControl}` : ''}
                    </span>
                  </button>
                );
              }}
            </For>
          </div>

          {/* Round games + Live preview board */}
          <div class="space-y-4 xl:col-span-8">
            <Show when={selectedBroadcast()}>
              {(b) => (
                <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                        <Trophy class="h-4 w-4 primary-text" />
                        <span>{b().name}</span>
                      </h3>
                      <Show when={b().description}>
                        <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                          {b().description}
                        </p>
                      </Show>
                    </div>

                    <Show when={b().rounds.length > 0}>
                      <select
                        value={selectedRoundId()}
                        aria-label={tr('Select tournament round', 'Seleccionar ronda del torneo')}
                        onChange={(e) => setSelectedRoundId(e.currentTarget.value)}
                        class="du-custom-select"
                        style={{ 'min-inline-size': '190px' }}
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
                        label={tr('Loading round boards...', 'Descargando mesas de la ronda...')}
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
                      <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                        <div class="space-y-3 lg:col-span-6">
                          <Show when={previewGame()}>
                            {(pg) => (
                              <div
                                class="content-box background border-radius-20 gap-10"
                                style={{ padding: '14px' }}
                              >
                                <div class="simple-container justify-between align-center gap-8 body-small">
                                  <span class="label-large on-surface-text truncate">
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
                                  <span class="label-large on-surface-text truncate">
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
                                  <div class="body-small on-surface-variant-text truncate">
                                    <Show when={pg().eco}>
                                      <strong class="primary-text mr-1">{pg().eco}</strong>
                                    </Show>
                                    {pg().opening}
                                  </div>
                                </Show>

                                <button
                                  type="button"
                                  onClick={() => openGameInAnalysisTab(pg())}
                                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright full-width animation-spring-pop anim-ripple"
                                >
                                  <Microscope class="h-3.5 w-3.5" />
                                  <span>{tr('Analyze in new tab', 'Analizar en pestaña')}</span>
                                </button>
                              </div>
                            )}
                          </Show>
                        </div>

                        <div class="max-h-[460px] space-y-2 overflow-y-auto lg:col-span-6">
                          <For each={games()}>
                            {(g) => {
                              const active = () => previewGame()?.id === g.id;
                              return (
                                <DuTiltCard class="padding-12">
                                  <div
                                    class="space-y-1.5"
                                    style={
                                      active()
                                        ? {
                                            'border-inline-start': '3px solid var(--md-sys-color-primary)',
                                            'padding-inline-start': '8px',
                                          }
                                        : undefined
                                    }
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setPreviewGame(g)}
                                      class="w-full space-y-1 text-left cursor-pointer"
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
                                    <div class="pt-1">
                                      <button
                                        type="button"
                                        onClick={() => openGameInAnalysisTab(g)}
                                        class="style-7 slim rounded surface-container anim-ripple"
                                        style={{ padding: '4px 10px', 'font-size': '12px' }}
                                      >
                                        <Microscope class="h-3 w-3" />
                                        <span>{tr('Analyze in tab', 'Analizar en pestaña')}</span>
                                      </button>
                                    </div>
                                  </div>
                                </DuTiltCard>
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
