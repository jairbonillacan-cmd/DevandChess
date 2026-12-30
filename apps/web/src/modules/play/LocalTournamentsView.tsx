import type { TournamentMatch, TournamentParticipant, TournamentRecord } from '@escaque/shared';
import { Plus, Swords, Trash2 } from 'lucide-solid';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

const TOURNAMENT_OPPONENT_COUNTS = [3, 5, 7] as const;

export interface LocalTournamentsViewProps {
  timeControlId: string;
  onLaunchMatch: (tourn: TournamentRecord, match: TournamentMatch) => void;
  onCountChange?: (count: number) => void;
}

export function LocalTournamentsView(props: LocalTournamentsViewProps) {
  let disposed = false;
  let tournamentsAbort: AbortController | null = null;

  const [tournaments, setTournaments] = createSignal<TournamentRecord[]>([]);
  const [newTournName, setNewTournName] = createSignal('DevandChess Cup');
  const [newTournElo, setNewTournElo] = createSignal(profile()?.estimatedElo ?? 1200);
  const [newTournOppCount, setNewTournOppCount] = createSignal<number>(3);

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

  const createTournament = async () => {
    if (!newTournName().trim()) return;
    await api.post('/api/tournaments', {
      name: newTournName().trim(),
      format: 'round_robin',
      playerElo: newTournElo(),
      baseElo: newTournElo(),
      opponentCount: newTournOppCount(),
      opponentsCount: newTournOppCount(),
      timeControl: props.timeControlId,
    });
    await loadTournaments();
    showToast(tr('Local tournament created.', 'Torneo local creado.'), 'ok');
  };

  return (
    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
      <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3.5 lg:col-span-4">
        <h3 class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
          {tr('New Round-Robin Tournament', 'Nuevo torneo local')}
        </h3>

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
            class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none transition-[box-shadow]"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="tourn-elo">
              {tr('Average Elo', 'ELO promedio')}
            </label>
            <input
              id="tourn-elo"
              type="number"
              step={50}
              value={newTournElo()}
              onInput={(e) => setNewTournElo(Number(e.currentTarget.value))}
              class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none transition-[box-shadow]"
            />
          </div>
          <div class="space-y-1.5">
            <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
              {tr('Opponents', 'Rivales')}
            </span>
            <fieldset
              aria-label={tr('Number of opponents', 'Número de rivales')}
              class="grid grid-cols-3 gap-1 rounded-[9px] bg-[var(--bg-elevated)] p-0.5 h-9 border-0 m-0 min-w-0"
            >
              <For each={TOURNAMENT_OPPONENT_COUNTS}>
                {(cnt) => {
                  const isSelected = () => newTournOppCount() === cnt;
                  return (
                    <button
                      type="button"
                      aria-pressed={isSelected() ? 'true' : 'false'}
                      onClick={() => setNewTournOppCount(cnt)}
                      class={`rounded-[7px] text-[12.5px] font-medium tabular-nums cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                        isSelected()
                          ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cnt}
                    </button>
                  );
                }}
              </For>
            </fieldset>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void createTournament()}
          class="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
          style={{
            background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
            color: 'var(--md-sys-color-on-primary)',
          }}
        >
          <Plus class="h-4 w-4" aria-hidden="true" />
          <span>{tr('Create Tournament', 'Crear torneo')}</span>
        </button>
      </div>

      <div class="space-y-3 lg:col-span-8">
        <Show
          when={tournaments().length > 0}
          fallback={
            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-8 text-center">
              <span class="text-[13px] text-[var(--text-muted)]">
                {tr(
                  'No local tournaments yet. Create one on the left to play rounds.',
                  'Aún no hay torneos locales. Crea uno a la izquierda para empezar.'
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
                <div
                  class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3"
                  style={
                    idx() > 1
                      ? {
                          'content-visibility': 'auto',
                          'contain-intrinsic-size': 'auto 220px',
                        }
                      : undefined
                  }
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                      <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                        {tourn.name}
                      </h4>
                      <p class="text-[12px] text-[var(--text-muted)] mt-0.5 tabular-nums m-0">
                        {tr('Round', 'Ronda')} {tourn.currentRound}/{tourn.totalRounds} · {tourn.timeControl}{' '}
                        ·{' '}
                        {tourn.status === 'completed'
                          ? tr('Completed', 'Finalizado')
                          : tr('In progress', 'En curso')}
                      </p>
                    </div>
                    <div class="flex items-center gap-2">
                      <Show when={myNextMatch()}>
                        {(match) => (
                          <button
                            type="button"
                            onClick={() => props.onLaunchMatch(tourn, match())}
                            class="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
                            style={{
                              background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                              color: 'var(--md-sys-color-on-primary)',
                            }}
                          >
                            <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {tr('Round', 'Ronda')} {match().round}: {nameOf(match().whiteId)} vs{' '}
                              {nameOf(match().blackId)}
                            </span>
                          </button>
                        )}
                      </Show>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.delete(`/api/tournaments/${tourn.id}`);
                          await loadTournaments();
                        }}
                        class="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)] transition-[background-color,color,transform] duration-150 active:scale-[0.96] cursor-pointer"
                        aria-label={tr('Delete tournament', 'Eliminar torneo')}
                      >
                        <Trash2 class="h-4 w-4" aria-hidden="true" />
                      </button>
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
                              <th class={p.isHuman ? 'primary-text' : ''}>{p.name}</th>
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
                </div>
              );
            }}
          </For>
        </Show>
      </div>
    </div>
  );
}
