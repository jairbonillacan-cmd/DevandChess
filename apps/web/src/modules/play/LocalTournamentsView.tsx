import type { TournamentMatch, TournamentParticipant, TournamentRecord } from '@escaque/shared';
import { CalendarDays, Plus, Swords, Trash2 } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  DuHoldButton,
  DuMagneticSlider,
  DuPrettyDetails,
  DuPrettySelect,
  DuRollingNumber,
  type DuSelectOption,
  DuSkeletonReveal,
  DuStepper,
  DuTag,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

const TOURNAMENT_TIME_CONTROLS = [
  { value: '3+2', label: '3+2', metaEn: 'Blitz', metaEs: 'Blitz' },
  { value: '5+3', label: '5+3', metaEn: 'Blitz', metaEs: 'Blitz' },
  { value: '10+5', label: '10+5', metaEn: 'Rapid', metaEs: 'Rápida' },
  { value: '15+10', label: '15+10', metaEn: 'Rapid', metaEs: 'Rápida' },
  { value: 'none', label: '∞', metaEn: 'Unlimited', metaEs: 'Sin límite' },
] as const;

export interface LocalTournamentsViewProps {
  timeControlId: string;
  onLaunchMatch: (tourn: TournamentRecord, match: TournamentMatch) => void;
  onCountChange?: (count: number) => void;
}

export function LocalTournamentsView(props: LocalTournamentsViewProps) {
  let disposed = false;
  let tournamentsAbort: AbortController | null = null;

  const [loading, setLoading] = createSignal(true);
  const [tournaments, setTournaments] = createSignal<TournamentRecord[]>([]);
  const [newTournName, setNewTournName] = createSignal('DevandChess Cup');
  const [newTournElo, setNewTournElo] = createSignal(
    Math.max(700, Math.min(2600, Math.round((profile()?.estimatedElo ?? 1200) / 50) * 50))
  );
  const [newTournOppCount, setNewTournOppCount] = createSignal<number>(3);
  const [selectedTimeControl, setSelectedTimeControl] = createSignal(props.timeControlId || '15+10');

  createEffect(() => {
    const incoming = props.timeControlId;
    if (incoming) setSelectedTimeControl(incoming);
  });

  const timeControlOptions = createMemo<readonly DuSelectOption<string>[]>(() =>
    TOURNAMENT_TIME_CONTROLS.map((tc) => ({
      value: tc.value,
      label: tc.label === '∞' ? tr('Unlimited', 'Sin límite') : tc.label,
      meta: tr(tc.metaEn, tc.metaEs),
    }))
  );

  const loadTournaments = async () => {
    tournamentsAbort?.abort();
    const ac = new AbortController();
    tournamentsAbort = ac;
    try {
      const res = await apiRequest<{ tournaments: TournamentRecord[] }>('/api/tournaments', {
        signal: ac.signal,
      });
      if (!disposed && !ac.signal.aborted) {
        setTournaments(res.tournaments);
        props.onCountChange?.(res.tournaments.length);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore offline error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) {
        setLoading(false);
      }
    }
  };

  onMount(() => {
    void loadTournaments();
    onCleanup(() => {
      disposed = true;
      tournamentsAbort?.abort();
      tournamentsAbort = null;
    });
  });

  const createTournament = async (): Promise<boolean> => {
    const trimmed = newTournName().trim();
    if (!trimmed) {
      showToast(tr('Enter a tournament name first.', 'Escribe un nombre para el torneo.'), 'warn');
      return false;
    }
    await api.post('/api/tournaments', {
      name: trimmed,
      format: 'round_robin',
      playerElo: newTournElo(),
      baseElo: newTournElo(),
      opponentCount: newTournOppCount(),
      opponentsCount: newTournOppCount(),
      timeControl: selectedTimeControl(),
    });
    await loadTournaments();
    showToast(tr('Local tournament created.', 'Torneo local creado.'), 'ok');
    return true;
  };

  const deleteTournament = async (id: string) => {
    try {
      await api.delete(`/api/tournaments/${id}`);
      await loadTournaments();
      showToast(tr('Tournament removed.', 'Torneo eliminado.'), 'info', { duration: 1600 });
    } catch {
      showToast(tr('Could not delete tournament.', 'No se pudo eliminar el torneo.'), 'err');
    }
  };

  return (
    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 dc-view-enter">
      <section
        class="content-box surface-container-low lg:col-span-4"
        style={{ padding: '16px', gap: '14px' }}
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
            {tr('New Round-Robin', 'Nuevo torneo local')}
          </h3>
          <DuTag tone="neutral" size="xs">
            {tr('All-play-all', 'Todos vs todos')}
          </DuTag>
        </div>

        <div class="space-y-1.5">
          <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="tourn-name">
            {tr('Tournament name', 'Nombre del torneo')}
          </label>
          <input
            id="tourn-name"
            type="text"
            autocomplete="off"
            value={newTournName()}
            onInput={(e) => setNewTournName(e.currentTarget.value)}
            class="style-2 full-width"
          />
        </div>

        <DuMagneticSlider
          label={tr('Average field Elo', 'Elo promedio')}
          min={700}
          max={2600}
          step={50}
          snapPoints={[1000, 1400, 1800, 2200]}
          value={newTournElo()}
          unit="Elo"
          onChange={setNewTournElo}
        />

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              {tr('Opponents', 'Rivales')}
            </span>
            <DuStepper
              compact
              rolling
              min={3}
              max={9}
              step={2}
              value={newTournOppCount()}
              ariaLabel={tr('Number of opponents', 'Número de rivales')}
              onChange={setNewTournOppCount}
            />
          </div>

          <div class="space-y-1.5">
            <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              {tr('Time control', 'Ritmo')}
            </span>
            <DuPrettySelect
              compact
              ariaLabel={tr('Tournament time control', 'Ritmo del torneo')}
              options={timeControlOptions()}
              value={selectedTimeControl()}
              onChange={setSelectedTimeControl}
              class="w-full"
            />
          </div>
        </div>

        <DuAsyncButton
          label={tr('Create Tournament', 'Crear torneo')}
          loadingLabel={tr('Creating…', 'Creando…')}
          successLabel={tr('Created', 'Creado')}
          icon={() => <Plus class="h-4 w-4" aria-hidden="true" />}
          onAction={createTournament}
          class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center anim-ripple"
        />
      </section>

      <div class="space-y-3 lg:col-span-8">
        <DuSkeletonReveal
          loading={loading()}
          variant="card"
          rows={5}
          ariaLabel={tr('Loading local tournaments…', 'Cargando torneos locales…')}
        >
          <Show
            when={tournaments().length > 0}
            fallback={
              <div
                class="content-box surface-container-low items-center justify-center text-center"
                style={{ padding: '32px' }}
              >
                <span class="text-[13px] text-[var(--text-muted)]">
                  {tr(
                    'No local tournaments yet. Configure a field on the left to play round-robin matches.',
                    'Aún no hay torneos locales. Configura un grupo a la izquierda para empezar.'
                  )}
                </span>
              </div>
            }
          >
            <For each={tournaments()}>
              {(tourn, idx) => {
                const sorted = () => [...tourn.participants].sort((a, b) => b.points - a.points);
                const myNextMatch = () =>
                  tourn.matches.find(
                    (m) => m.result === '*' && (m.whiteId === 'human' || m.blackId === 'human')
                  );
                const nameOf = (id: string) => tourn.participants.find((p) => p.id === id)?.name ?? id;

                return (
                  <section
                    class="content-box surface-container-low"
                    style={{
                      padding: '16px',
                      gap: '12px',
                      ...(idx() > 1
                        ? {
                            'content-visibility': 'auto',
                            'contain-intrinsic-size': 'auto 220px',
                          }
                        : {}),
                    }}
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="min-w-0 space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                            {tourn.name}
                          </h4>
                          <DuBadge
                            tone={tourn.status === 'completed' ? 'success' : 'primary'}
                            size="xs"
                            dot={tourn.status !== 'completed'}
                          >
                            {tourn.status === 'completed'
                              ? tr('Completed', 'Finalizado')
                              : tr('In progress', 'En curso')}
                          </DuBadge>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                          <span>
                            {tr('Round', 'Ronda')} <DuRollingNumber value={tourn.currentRound} />/
                            {tourn.totalRounds}
                          </span>
                          <DuTag tone="neutral" size="xs" mono>
                            {tourn.timeControl}
                          </DuTag>
                        </div>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        <Show when={myNextMatch()}>
                          {(match) => (
                            <button
                              type="button"
                              onClick={() => props.onLaunchMatch(tourn, match())}
                              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                            >
                              <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {tr('Round', 'Ronda')} {match().round}: {nameOf(match().whiteId)} vs{' '}
                                {nameOf(match().blackId)}
                              </span>
                            </button>
                          )}
                        </Show>
                        <DuHoldButton
                          compact
                          holdDurationMs={750}
                          label={tr('Delete', 'Borrar')}
                          confirmedLabel={tr('Deleted', 'Eliminado')}
                          title={tr('Hold to delete tournament', 'Mantén presionado para eliminar torneo')}
                          icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                          onConfirm={() => void deleteTournament(tourn.id)}
                        />
                      </div>
                    </div>

                    <div class="du-table-wrap rounded-[10px]" style={{ 'max-block-size': 'none' }}>
                      <table class="du-table tabular-nums">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>{tr('Player', 'Jugador')}</th>
                            <th>Elo</th>
                            <th>{tr('Style', 'Estilo')}</th>
                            <th style={{ 'text-align': 'end' }}>{tr('W/D/L', 'V/E/D')}</th>
                            <th style={{ 'text-align': 'end' }}>{tr('Pts', 'Pts')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={sorted()}>
                            {(p: TournamentParticipant, rowIdx) => (
                              <tr aria-selected={p.isHuman ? 'true' : undefined}>
                                <td>{rowIdx() + 1}</td>
                                <th class={p.isHuman ? 'primary-text' : ''}>
                                  <span class="inline-flex items-center gap-1.5">
                                    <span>{p.name}</span>
                                    <Show when={p.isHuman}>
                                      <DuBadge tone="primary" size="xs">
                                        {tr('You', 'Tú')}
                                      </DuBadge>
                                    </Show>
                                  </span>
                                </th>
                                <td>{p.elo}</td>
                                <td class="on-surface-variant-text">{p.style}</td>
                                <td style={{ 'text-align': 'end' }}>
                                  {p.wins}/{p.draws}/{p.losses}
                                </td>
                                <td style={{ 'text-align': 'end', 'font-weight': '700' }}>{p.points}</td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>

                    <Show when={tourn.matches.length > 0}>
                      <DuPrettyDetails
                        summary={tr('Match schedule', 'Calendario de partidas')}
                        icon={() => <CalendarDays class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                        badge={tourn.matches.length}
                      >
                        <div class="space-y-1">
                          <For each={tourn.matches}>
                            {(m) => {
                              const isHumanMatch = m.whiteId === 'human' || m.blackId === 'human';
                              const isPending = m.result === '*';
                              return (
                                <div class="flex flex-wrap items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-[12px] odd:bg-[var(--bg-elevated)]/45">
                                  <div class="flex min-w-0 items-center gap-2">
                                    <DuTag tone="neutral" size="xs" mono>
                                      R{m.round}
                                    </DuTag>
                                    <span class="truncate text-[var(--text-primary)]">
                                      {nameOf(m.whiteId)} <span class="text-[var(--text-muted)]">vs</span>{' '}
                                      {nameOf(m.blackId)}
                                    </span>
                                  </div>
                                  <div class="flex items-center gap-2 shrink-0">
                                    <Show
                                      when={isPending && isHumanMatch}
                                      fallback={
                                        <DuBadge tone={isPending ? 'neutral' : 'primary'} size="xs" mono>
                                          {isPending ? tr('Pending', 'Pendiente') : m.result}
                                        </DuBadge>
                                      }
                                    >
                                      <button
                                        type="button"
                                        onClick={() => props.onLaunchMatch(tourn, m)}
                                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                                      >
                                        <Swords class="h-3 w-3" aria-hidden="true" />
                                        <span>{tr('Play', 'Jugar')}</span>
                                      </button>
                                    </Show>
                                  </div>
                                </div>
                              );
                            }}
                          </For>
                        </div>
                      </DuPrettyDetails>
                    </Show>
                  </section>
                );
              }}
            </For>
          </Show>
        </DuSkeletonReveal>
      </div>
    </div>
  );
}
