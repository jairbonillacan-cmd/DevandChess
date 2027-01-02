import type { TournamentMatch, TournamentParticipant, TournamentRecord } from '@escaque/shared';
import { CalendarDays, Plus, Swords, Trash2, Trophy } from 'lucide-solid';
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
  triggerErrorShake,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { formatPlayerDisplayName, lang, tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

const TOURNAMENT_TIME_CONTROLS = [
  { value: '1+0', label: '1+0', metaEn: 'Bullet', metaEs: 'Bullet' },
  { value: '3+2', label: '3+2', metaEn: 'Blitz', metaEs: 'Blitz' },
  { value: '5+0', label: '5+0', metaEn: 'Blitz', metaEs: 'Blitz' },
  { value: '10+5', label: '10+5', metaEn: 'Rapid', metaEs: 'Rápida' },
  { value: '15+10', label: '15+10', metaEn: 'Rapid', metaEs: 'Rápida' },
  { value: 'none', label: '∞', metaEn: 'Unlimited', metaEs: 'Sin límite' },
] as const;

const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

/** Subtle Light/Dark calibrated medal accents via devand-ui's semantic warning badge token. */
const PODIUM_BADGE_ACCENT: Readonly<Record<number, string>> = {
  1: 'light-dark(#a47104, #e5b84b)', // Gold
  2: 'light-dark(#5c6778, #b6c2d2)', // Silver
  3: 'light-dark(#9a5329, #d4895c)', // Bronze
};

function formatPoints(pts: number): string {
  return Number.isFinite(pts) ? pts.toFixed(1) : '0.0';
}

function formatMatchResult(res: TournamentMatch['result']): string {
  return res === '1/2-1/2' ? '½-½' : res;
}

function formatCountLabel(
  count: number,
  enOne: string,
  enMany: string,
  esOne: string,
  esMany: string
): string {
  return `${count} ${count === 1 ? tr(enOne, esOne) : tr(enMany, esMany)}`;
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

function RankBadge(props: { rank: number }) {
  const accent = () => PODIUM_BADGE_ACCENT[props.rank];
  const label = () => {
    if (props.rank === 1) return tr('1st place', '1.er lugar');
    if (props.rank === 2) return tr('2nd place', '2.º lugar');
    if (props.rank === 3) return tr('3rd place', '3.er lugar');
    return tr(`Rank #${props.rank}`, `Posición #${props.rank}`);
  };

  return (
    <Show
      when={accent()}
      fallback={
        <DuBadge tone="neutral" size="xs" mono class="min-w-[26px] justify-center opacity-75" title={label()}>
          {props.rank}
        </DuBadge>
      }
    >
      {(medalColor) => (
        <span class="inline-flex" style={{ '--md-sys-color-alert': medalColor() }}>
          <DuBadge tone="warning" size="xs" mono class="min-w-[26px] justify-center" title={label()}>
            {props.rank}
          </DuBadge>
        </span>
      )}
    </Show>
  );
}

export interface LocalTournamentsViewProps {
  timeControlId: string;
  onLaunchMatch: (tourn: TournamentRecord, match: TournamentMatch) => void;
  onCountChange?: (count: number) => void;
}

export function LocalTournamentsView(props: LocalTournamentsViewProps) {
  let disposed = false;
  let tournamentsAbort: AbortController | null = null;
  let nameInputEl: HTMLInputElement | undefined;
  let createBtnWrapEl: HTMLDivElement | undefined;
  let lastCompositionEndAt: number | null = null;

  const [loading, setLoading] = createSignal(true);
  const [tournaments, setTournaments] = createSignal<TournamentRecord[]>([]);
  const [newTournName, setNewTournName] = createSignal('DevandChess Cup');
  const [newTournElo, setNewTournElo] = createSignal(
    Math.max(700, Math.min(2600, Math.round((profile()?.estimatedElo ?? 1200) / 50) * 50))
  );
  // Backend bot pool supports 3..7 bots; odd opponent counts create even fields (4, 6, 8 players) with zero byes
  const [newTournOppCount, setNewTournOppCount] = createSignal<number>(3);
  const [selectedTimeControl, setSelectedTimeControl] = createSignal(props.timeControlId || '15+10');

  createEffect(() => {
    const incoming = props.timeControlId;
    if (incoming && TOURNAMENT_TIME_CONTROLS.some((tc) => tc.value === incoming)) {
      setSelectedTimeControl(incoming);
    }
  });

  const totalPlayersPreview = () => newTournOppCount() + 1;
  const totalRoundsPreview = () => newTournOppCount();
  const totalGamesPreview = () => (totalPlayersPreview() * (totalPlayersPreview() - 1)) / 2;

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
      triggerErrorShake(nameInputEl);
      nameInputEl?.focus();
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
    if (disposed) return false;
    await loadTournaments();
    showToast(tr('Local tournament created.', 'Torneo local creado.'), 'ok');
    return true;
  };

  const deleteTournament = async (id: string) => {
    try {
      await api.delete(`/api/tournaments/${id}`);
      if (disposed) return;
      await loadTournaments();
      showToast(tr('Tournament removed.', 'Torneo eliminado.'), 'info', { duration: 1600 });
    } catch {
      if (!disposed) {
        showToast(tr('Could not delete tournament.', 'No se pudo eliminar el torneo.'), 'err');
      }
    }
  };

  const handleNameKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.isComposing) return;
    if (lastCompositionEndAt !== null && Math.abs(e.timeStamp - lastCompositionEndAt) < 50) return;
    createBtnWrapEl?.querySelector<HTMLButtonElement>('button')?.click();
  };

  const displayParticipantName = (p: TournamentParticipant | undefined, fallbackId: string): string => {
    if (!p) return fallbackId;
    return p.isHuman ? formatPlayerDisplayName(p.name, lang()) : p.name;
  };

  return (
    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 dc-view-enter">
      {/* Fast tournament creation panel */}
      <section
        class="content-box surface-container-low lg:col-span-4"
        style={{ padding: '16px', gap: '14px' }}
        aria-label={tr('Create local tournament', 'Crear torneo local')}
      >
        <div class="flex items-center justify-between gap-2">
          <h3 class="m-0 text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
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
            ref={nameInputEl}
            id="tourn-name"
            type="text"
            maxLength={60}
            autocomplete="off"
            placeholder={tr('e.g. DevandChess Cup', 'ej. Copa DevandChess')}
            value={newTournName()}
            onInput={(e) => setNewTournName(e.currentTarget.value)}
            onCompositionEnd={(e) => {
              lastCompositionEndAt = e.timeStamp;
            }}
            onKeyDown={handleNameKeyDown}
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
              max={7}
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

        <div class="flex flex-wrap items-center justify-between gap-2 rounded-[9px] bg-[var(--bg-elevated)] px-2.5 py-2 text-[11.5px] text-[var(--text-secondary)] tabular-nums">
          <span>{formatCountLabel(totalPlayersPreview(), 'player', 'players', 'jugador', 'jugadores')}</span>
          <span class="opacity-40" aria-hidden="true">
            ·
          </span>
          <span>{formatCountLabel(totalRoundsPreview(), 'round', 'rounds', 'ronda', 'rondas')}</span>
          <span class="opacity-40" aria-hidden="true">
            ·
          </span>
          <span>{formatCountLabel(totalGamesPreview(), 'game', 'games', 'partida', 'partidas')}</span>
        </div>

        <div ref={createBtnWrapEl}>
          <DuAsyncButton
            label={tr('Create Tournament', 'Crear torneo')}
            loadingLabel={tr('Creating…', 'Creando…')}
            successLabel={tr('Created', 'Creado')}
            icon={() => <Plus class="h-4 w-4" aria-hidden="true" />}
            onAction={createTournament}
            class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center anim-ripple"
          />
        </div>
      </section>

      {/* Active & completed tournament cards */}
      <div class="space-y-3 lg:col-span-8">
        <DuSkeletonReveal
          loading={loading()}
          variant="card"
          rows={5}
          height="320px"
          ariaLabel={tr('Loading local tournaments…', 'Cargando torneos locales…')}
        >
          <Show
            when={tournaments().length > 0}
            fallback={
              <div
                class="content-box surface-container-low items-center justify-center gap-2 text-center"
                style={{ padding: '36px 24px' }}
              >
                <Trophy class="h-5 w-5 text-[var(--text-muted)] opacity-70" aria-hidden="true" />
                <p class="m-0 max-w-[360px] text-[13px] text-[var(--text-muted)]">
                  {tr(
                    'No local tournaments yet. Configure a field on the left to start a round-robin event.',
                    'Aún no hay torneos locales. Configura un grupo a la izquierda para empezar.'
                  )}
                </p>
              </div>
            }
          >
            <For each={tournaments()}>
              {(tourn, idx) => {
                const participantMap = createMemo(() => {
                  const map = new Map<string, TournamentParticipant>();
                  for (const p of tourn.participants) map.set(p.id, p);
                  return map;
                });

                const sorted = createMemo(() =>
                  [...tourn.participants].sort(
                    (a, b) => b.points - a.points || b.wins - a.wins || b.elo - a.elo
                  )
                );

                const myNextMatch = createMemo(() =>
                  tourn.matches.find(
                    (m) => m.result === '*' && (m.whiteId === 'human' || m.blackId === 'human')
                  )
                );

                const completedMatches = createMemo(
                  () => tourn.matches.filter((m) => m.result !== '*').length
                );

                const progressPct = createMemo(() =>
                  tourn.matches.length > 0 ? Math.round((completedMatches() / tourn.matches.length) * 100) : 0
                );

                const matchesByRound = createMemo(() => {
                  const grouped = new Map<number, TournamentMatch[]>();
                  for (const m of tourn.matches) {
                    const list = grouped.get(m.round);
                    if (list) list.push(m);
                    else grouped.set(m.round, [m]);
                  }
                  return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
                });

                const humanRank = createMemo(() => {
                  const pos = sorted().findIndex((p) => p.isHuman);
                  return pos >= 0 ? pos + 1 : null;
                });

                const winner = createMemo(() => sorted()[0] ?? null);

                const participantOf = (id: string) => participantMap().get(id);
                const nameOf = (id: string) => displayParticipantName(participantOf(id), id);
                const eloOf = (id: string) => participantOf(id)?.elo;

                return (
                  <section
                    class="content-box surface-container-low"
                    style={{
                      padding: '16px',
                      gap: '12px',
                      ...(idx() > 1
                        ? {
                            'content-visibility': 'auto',
                            'contain-intrinsic-size': 'auto 320px',
                          }
                        : {}),
                    }}
                  >
                    {/* Tournament header & progress */}
                    <div class="space-y-2">
                      <div class="flex flex-wrap items-start justify-between gap-2">
                        <div class="min-w-0 flex-1 space-y-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <h4 class="m-0 truncate text-[14.5px] font-semibold tracking-[-0.012em] text-[var(--text-primary)]">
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
                            <span class="opacity-40" aria-hidden="true">
                              ·
                            </span>
                            <span>
                              {completedMatches()}/{tourn.matches.length}{' '}
                              {tourn.matches.length === 1 ? tr('game', 'partida') : tr('games', 'partidas')}
                            </span>
                            <DuTag tone="neutral" size="xs" mono>
                              {tourn.timeControl === 'none' ? '∞' : tourn.timeControl}
                            </DuTag>
                          </div>
                        </div>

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

                      <div
                        class="du-linear-progress"
                        style={{ 'block-size': '4px' }}
                        role="progressbar"
                        aria-label={tr('Tournament completion', 'Progreso del torneo')}
                        aria-valuenow={progressPct()}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div class="du-linear-progress__bar" style={{ 'inline-size': `${progressPct()}%` }} />
                      </div>
                    </div>

                    {/* Featured next match pairing card OR completed podium summary */}
                    <Show
                      when={myNextMatch()}
                      fallback={
                        <Show when={tourn.status === 'completed' && winner()}>
                          {(champ) => (
                            <div
                              class="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-[var(--bg-elevated)] px-3 py-2.5 text-[12.5px]"
                              style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
                            >
                              <div class="flex min-w-0 items-center gap-2">
                                <Trophy class="h-4 w-4 shrink-0 primary-text" aria-hidden="true" />
                                <span class="truncate text-[var(--text-primary)] font-medium">
                                  {tr('Winner:', 'Ganador:')} {displayParticipantName(champ(), champ().id)}
                                </span>
                                <DuBadge tone="success" size="xs" mono>
                                  {formatPoints(champ().points)} {tr('pts', 'pts')}
                                </DuBadge>
                              </div>
                              <Show when={humanRank()}>
                                {(rank) => (
                                  <span class="text-[12px] text-[var(--text-muted)] tabular-nums shrink-0">
                                    {tr(`Your finish: #${rank()}`, `Tu posición: #${rank()}`)}
                                  </span>
                                )}
                              </Show>
                            </div>
                          )}
                        </Show>
                      }
                    >
                      {(match) => {
                        const humanIsWhite = () => match().whiteId === 'human';
                        return (
                          <div
                            class="flex flex-wrap items-center justify-between gap-3 rounded-[10px] px-3 py-2.5"
                            style={{
                              background: 'var(--dc-active-soft)',
                              'box-shadow': '0 0 0 1px var(--dc-active-border) inset',
                            }}
                          >
                            <div class="min-w-0 flex-1 space-y-1">
                              <div class="flex flex-wrap items-center gap-1.5">
                                <DuTag tone="primary" size="xs" mono>
                                  R{match().round}
                                </DuTag>
                                <span class="text-[11px] font-medium text-[var(--text-secondary)]">
                                  {tr('Your next match', 'Tu próxima partida')}
                                </span>
                              </div>
                              <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] tabular-nums">
                                <span
                                  class={`inline-flex items-center gap-1.5 truncate ${
                                    humanIsWhite()
                                      ? 'font-semibold text-[var(--text-primary)]'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  <SideDot color="white" />
                                  <span class="truncate">{nameOf(match().whiteId)}</span>
                                  <Show when={eloOf(match().whiteId)}>
                                    {(elo) => (
                                      <span class="text-[11.5px] text-[var(--text-muted)]">({elo()})</span>
                                    )}
                                  </Show>
                                </span>
                                <span class="text-[11px] text-[var(--text-muted)]">vs</span>
                                <span
                                  class={`inline-flex items-center gap-1.5 truncate ${
                                    !humanIsWhite()
                                      ? 'font-semibold text-[var(--text-primary)]'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  <SideDot color="black" />
                                  <span class="truncate">{nameOf(match().blackId)}</span>
                                  <Show when={eloOf(match().blackId)}>
                                    {(elo) => (
                                      <span class="text-[11.5px] text-[var(--text-muted)]">({elo()})</span>
                                    )}
                                  </Show>
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => props.onLaunchMatch(tourn, match())}
                              class="style-7 slim rounded primary-container on-primary-container-text shrink-0 anim-ripple focus-visible:outline-2 focus-visible:outline-[var(--md-sys-color-primary)] focus-visible:outline-offset-2"
                            >
                              <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {tr('Play Round', 'Jugar Ronda')} {match().round}
                              </span>
                            </button>
                          </div>
                        );
                      }}
                    </Show>

                    {/* Crisp 5-column Standings Table (Rank, Player, Elo, Pts, W-D-L) */}
                    <section
                      aria-label={tr(`${tourn.name} standings`, `Clasificación de ${tourn.name}`)}
                      class="du-table-wrap rounded-[10px]"
                      style={{ 'max-block-size': 'none' }}
                    >
                      <table
                        class="du-table tabular-nums"
                        style={{
                          '--label-1': `"${tr('Rank', 'Pos.')}"`,
                          '--label-3': '"Elo"',
                          '--label-4': `"${tr('Pts', 'Pts')}"`,
                        }}
                      >
                        <caption class="sr-only">
                          {tr(`${tourn.name} standings`, `Clasificación de ${tourn.name}`)}
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col" class="w-[56px]">
                              {tr('Rank', 'Pos.')}
                            </th>
                            <th scope="col">{tr('Player', 'Jugador')}</th>
                            <th scope="col" class="w-[74px] text-right">
                              Elo
                            </th>
                            <th scope="col" class="w-[68px] text-right">
                              {tr('Pts', 'Pts')}
                            </th>
                            <th scope="col" class="w-[92px] text-right">
                              {tr('W-D-L', 'V-E-D')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={sorted()}>
                            {(p: TournamentParticipant, rowIdx) => {
                              const rank = () => rowIdx() + 1;
                              return (
                                <tr aria-selected={p.isHuman ? 'true' : undefined}>
                                  <td class="whitespace-nowrap">
                                    <RankBadge rank={rank()} />
                                  </td>
                                  <th scope="row" class={p.isHuman ? 'primary-text' : ''}>
                                    <span class="inline-flex min-w-0 items-center gap-1.5">
                                      <span class="truncate">{displayParticipantName(p, p.id)}</span>
                                      <Show when={p.isHuman}>
                                        <DuBadge tone="primary" size="xs">
                                          {tr('You', 'Tú')}
                                        </DuBadge>
                                      </Show>
                                      <Show when={p.engineKind === 'stockfish'}>
                                        <DuTag tone="sf" size="xs" mono>
                                          SF
                                        </DuTag>
                                      </Show>
                                      <Show when={p.engineKind === 'lc0'}>
                                        <DuTag tone="lc0" size="xs" mono>
                                          Lc0
                                        </DuTag>
                                      </Show>
                                    </span>
                                  </th>
                                  <td class="text-right tabular-nums text-[var(--text-secondary)]">
                                    {p.elo}
                                  </td>
                                  <td class="text-right tabular-nums font-bold text-[var(--text-primary)]">
                                    {formatPoints(p.points)}
                                  </td>
                                  <td class="text-right tabular-nums whitespace-nowrap">
                                    <span class="text-[12px] font-normal text-[var(--text-muted)] @min-[380px]/table:hidden">
                                      {tr('W-D-L', 'V-E-D')}
                                    </span>
                                    <span class="inline-flex items-center gap-0.5 text-[12.5px]">
                                      <span class="font-medium text-[var(--text-primary)]">{p.wins}</span>
                                      <span class="text-[var(--text-muted)]">-</span>
                                      <span class="text-[var(--text-secondary)]">{p.draws}</span>
                                      <span class="text-[var(--text-muted)]">-</span>
                                      <span class="text-[var(--text-muted)]">{p.losses}</span>
                                    </span>
                                  </td>
                                </tr>
                              );
                            }}
                          </For>
                        </tbody>
                      </table>
                    </section>

                    {/* Clean Round-Grouped Match-Pairing Cards */}
                    <Show when={tourn.matches.length > 0}>
                      <DuPrettyDetails
                        summary={tr('Match pairings', 'Emparejamientos')}
                        icon={() => <CalendarDays class="h-3.5 w-3.5 opacity-70" aria-hidden="true" />}
                        meta={`${completedMatches()}/${tourn.matches.length}`}
                        badge={tourn.matches.length}
                      >
                        <div class="space-y-3">
                          <For each={matchesByRound()}>
                            {([roundNum, roundMatches]) => {
                              const roundDone = () => roundMatches.every((m) => m.result !== '*');
                              const isCurrent = () =>
                                tourn.status !== 'completed' && roundNum === tourn.currentRound;
                              return (
                                <div class="space-y-1.5">
                                  <div class="flex items-center justify-between gap-2 px-0.5">
                                    <span class="text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                                      {tr('Round', 'Ronda')} {roundNum}
                                    </span>
                                    <Show when={isCurrent()}>
                                      <DuBadge tone="primary" size="xs" dot>
                                        {tr('Current', 'Actual')}
                                      </DuBadge>
                                    </Show>
                                    <Show when={!isCurrent() && roundDone()}>
                                      <span class="text-[11px] text-[var(--text-muted)]">
                                        {tr('Finished', 'Completa')}
                                      </span>
                                    </Show>
                                  </div>

                                  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                    <For each={roundMatches}>
                                      {(m) => {
                                        const isHumanMatch = m.whiteId === 'human' || m.blackId === 'human';
                                        const isPending = m.result === '*';
                                        const isNext = myNextMatch()?.id === m.id;
                                        const whiteWon = m.result === '1-0';
                                        const blackWon = m.result === '0-1';

                                        return (
                                          <div
                                            class="flex flex-col gap-1.5 rounded-[10px] p-2.5 transition-colors duration-150"
                                            style={{
                                              background: isNext
                                                ? 'var(--dc-active-soft)'
                                                : 'var(--bg-elevated)',
                                              'box-shadow': isNext
                                                ? '0 0 0 1px var(--dc-active-border) inset'
                                                : '0 0 0 1px var(--border-subtle) inset',
                                            }}
                                          >
                                            <div class="flex items-center justify-between gap-2">
                                              <div class="flex items-center gap-1.5">
                                                <DuTag tone={isNext ? 'primary' : 'neutral'} size="xs" mono>
                                                  R{m.round}
                                                </DuTag>
                                                <Show when={isHumanMatch}>
                                                  <span class="text-[10.5px] font-medium primary-text">
                                                    {tr('Your board', 'Tu mesa')}
                                                  </span>
                                                </Show>
                                              </div>

                                              <Show
                                                when={isPending && isHumanMatch}
                                                fallback={
                                                  <DuBadge
                                                    tone={isPending ? 'neutral' : 'primary'}
                                                    size="xs"
                                                    mono
                                                  >
                                                    {isPending
                                                      ? tr('Pending', 'Pendiente')
                                                      : formatMatchResult(m.result)}
                                                  </DuBadge>
                                                }
                                              >
                                                <button
                                                  type="button"
                                                  onClick={() => props.onLaunchMatch(tourn, m)}
                                                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                                                  aria-label={`${tr('Play Round', 'Jugar Ronda')} ${m.round}: ${nameOf(m.whiteId)} vs ${nameOf(m.blackId)}`}
                                                >
                                                  <Swords class="h-3 w-3" aria-hidden="true" />
                                                  <span>{tr('Play', 'Jugar')}</span>
                                                </button>
                                              </Show>
                                            </div>

                                            <div class="space-y-1 text-[12px] tabular-nums">
                                              <div class="flex items-center justify-between gap-2">
                                                <span
                                                  class={`flex min-w-0 items-center gap-1.5 ${
                                                    whiteWon || m.whiteId === 'human'
                                                      ? 'font-semibold text-[var(--text-primary)]'
                                                      : 'text-[var(--text-secondary)]'
                                                  }`}
                                                >
                                                  <SideDot color="white" />
                                                  <span class="truncate">{nameOf(m.whiteId)}</span>
                                                </span>
                                                <Show when={eloOf(m.whiteId)}>
                                                  {(elo) => (
                                                    <span class="shrink-0 text-[11px] text-[var(--text-muted)]">
                                                      {elo()}
                                                    </span>
                                                  )}
                                                </Show>
                                              </div>

                                              <div class="flex items-center justify-between gap-2">
                                                <span
                                                  class={`flex min-w-0 items-center gap-1.5 ${
                                                    blackWon || m.blackId === 'human'
                                                      ? 'font-semibold text-[var(--text-primary)]'
                                                      : 'text-[var(--text-secondary)]'
                                                  }`}
                                                >
                                                  <SideDot color="black" />
                                                  <span class="truncate">{nameOf(m.blackId)}</span>
                                                </span>
                                                <Show when={eloOf(m.blackId)}>
                                                  {(elo) => (
                                                    <span class="shrink-0 text-[11px] text-[var(--text-muted)]">
                                                      {elo()}
                                                    </span>
                                                  )}
                                                </Show>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      }}
                                    </For>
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
