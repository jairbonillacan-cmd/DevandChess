import { RefreshCw } from 'lucide-solid';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuAsyncButton,
  DuBadge,
  DuRollingNumber,
  DuSkeletonReveal,
  DuTag,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, isAbortError } from '../../lib/api';
import { formatPlayerDisplayName, lang, tr } from '../../lib/i18n';
import { profile } from '../../store/appStore';

interface LocalReportCompat {
  playerLabel?: string;
  totalGames: number;
  averageAccuracy?: number | null;
  avgAccuracy?: number | null;
  asWhite?: { wins: number; draws: number; losses: number };
  asBlack?: { wins: number; draws: number; losses: number };
  byColor?: {
    white: { wins: number; draws: number; losses: number };
    black: { wins: number; draws: number; losses: number };
  };
  openings?: Array<{
    eco: string;
    name: string;
    color: 'white' | 'black';
    games: number;
    wins: number;
    draws: number;
    losses: number;
    scorePct: number;
  }>;
  topOpenings?: Array<{
    eco: string;
    name: string;
    color?: 'white' | 'black';
    games: number;
    wins: number;
    draws: number;
    losses: number;
    scorePct: number;
  }>;
}

function calcWinRate(s: { wins: number; draws: number; losses: number }): number {
  const total = s.wins + s.draws + s.losses;
  if (total === 0) return 0;
  return Math.round(((s.wins + s.draws * 0.5) / total) * 100);
}

export function LocalReportView() {
  let disposed = false;
  let reportAbort: AbortController | null = null;

  const [loading, setLoading] = createSignal(true);
  const [reportPlayer, setReportPlayer] = createSignal('');
  const [report, setReport] = createSignal<LocalReportCompat | null>(null);

  const loadReport = async (player?: string): Promise<boolean> => {
    reportAbort?.abort();
    const ac = new AbortController();
    reportAbort = ac;
    try {
      const trimmed = player?.trim() ?? '';
      const q = trimmed
        ? `?username=${encodeURIComponent(trimmed)}&player=${encodeURIComponent(trimmed)}`
        : '';
      const res = await apiRequest<LocalReportCompat>(`/api/games/report${q}`, { signal: ac.signal });
      if (!disposed && !ac.signal.aborted) setReport(res);
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        return false;
      }
      return false;
    } finally {
      if (!disposed && !ac.signal.aborted) setLoading(false);
    }
  };

  onMount(() => {
    void loadReport('');
    onCleanup(() => {
      disposed = true;
      reportAbort?.abort();
      reportAbort = null;
    });
  });

  const whiteStats = () => report()?.asWhite ?? report()?.byColor?.white ?? { wins: 0, draws: 0, losses: 0 };
  const blackStats = () => report()?.asBlack ?? report()?.byColor?.black ?? { wins: 0, draws: 0, losses: 0 };
  const reportOpenings = () => report()?.openings ?? report()?.topOpenings ?? [];
  const reportAvgAcc = () => report()?.averageAccuracy ?? report()?.avgAccuracy ?? null;

  return (
    <div class="space-y-3">
      <section class="content-box surface-container-low" style={{ padding: '14px' }}>
        <div class="flex flex-wrap items-center gap-2">
          <input
            type="text"
            autocomplete="off"
            aria-label={tr('Filter local report by player', 'Filtrar reporte local por jugador')}
            value={reportPlayer()}
            onInput={(e) => setReportPlayer(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && void loadReport(reportPlayer())}
            placeholder={tr(
              'Filter local report by player name (blank = all)…',
              'Filtrar reporte local por nombre (vacío = todas)…'
            )}
            class="style-2 min-w-[220px] flex-1"
          />
          <DuAsyncButton
            compact
            label={tr('Refresh Report', 'Actualizar reporte')}
            loadingLabel={tr('Refreshing…', 'Actualizando…')}
            successLabel={tr('Updated', 'Actualizado')}
            icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
            onAction={() => loadReport(reportPlayer())}
            class="style-7 slim rounded surface-container anim-ripple"
          />
        </div>
      </section>

      <DuSkeletonReveal loading={loading() && !report()} variant="card" rows={5}>
        <Show when={report()}>
          {(rep) => (
            <div class="space-y-3">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <section class="content-box surface-container-low" style={{ padding: '16px', gap: '4px' }}>
                  <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                    {tr('Analyzed profile', 'Perfil analizado')}
                  </div>
                  <div class="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                    {formatPlayerDisplayName(rep().playerLabel || profile()?.displayName, lang())}
                  </div>
                  <div class="text-[12px] text-[var(--text-secondary)] tabular-nums">
                    <DuRollingNumber value={rep().totalGames} /> {tr('games', 'partidas')} ·{' '}
                    {tr('Accuracy:', 'Precisión:')}{' '}
                    <Show when={reportAvgAcc() !== null} fallback="—">
                      <DuRollingNumber value={Math.round(reportAvgAcc()!)} suffix="%" />
                    </Show>
                  </div>
                </section>
                <section
                  class="content-box surface-container-low tabular-nums"
                  style={{ padding: '16px', gap: '4px' }}
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11.5px] font-medium text-[var(--text-muted)]">
                      {tr('As White (W / D / L)', 'Con Blancas (V / E / D)')}
                    </span>
                    <DuBadge tone="neutral" size="xs" mono>
                      <DuRollingNumber value={calcWinRate(whiteStats())} suffix="%" />
                    </DuBadge>
                  </div>
                  <div class="text-[20px] font-semibold text-[var(--text-primary)]">
                    <DuRollingNumber value={whiteStats().wins} /> /{' '}
                    <DuRollingNumber value={whiteStats().draws} /> /{' '}
                    <DuRollingNumber value={whiteStats().losses} />
                  </div>
                </section>
                <section
                  class="content-box surface-container-low tabular-nums"
                  style={{ padding: '16px', gap: '4px' }}
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11.5px] font-medium text-[var(--text-muted)]">
                      {tr('As Black (W / D / L)', 'Con Negras (V / E / D)')}
                    </span>
                    <DuBadge tone="neutral" size="xs" mono>
                      <DuRollingNumber value={calcWinRate(blackStats())} suffix="%" />
                    </DuBadge>
                  </div>
                  <div class="text-[20px] font-semibold text-[var(--text-primary)]">
                    <DuRollingNumber value={blackStats().wins} /> /{' '}
                    <DuRollingNumber value={blackStats().draws} /> /{' '}
                    <DuRollingNumber value={blackStats().losses} />
                  </div>
                </section>
              </div>

              <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-[13px] font-semibold text-[var(--text-primary)] m-0">
                    {tr('Opening performance', 'Rendimiento por apertura')}
                  </h3>
                  <Show when={reportOpenings().length > 0}>
                    <DuBadge tone="neutral" size="xs" mono>
                      <DuRollingNumber value={reportOpenings().length} />
                    </DuBadge>
                  </Show>
                </div>
                <Show
                  when={reportOpenings().length > 0}
                  fallback={
                    <p class="text-[12px] text-[var(--text-muted)] m-0">
                      {tr('Not enough games yet for opening statistics.', 'Aún no hay suficientes partidas.')}
                    </p>
                  }
                >
                  <div class="du-table-wrap rounded-[10px]" style={{ 'max-block-size': '360px' }}>
                    <table class="du-table tabular-nums">
                      <thead>
                        <tr>
                          <th>{tr('Color', 'Color')}</th>
                          <th>{tr('Opening', 'Apertura')}</th>
                          <th style={{ 'text-align': 'end' }}>{tr('Games', 'Partidas')}</th>
                          <th style={{ 'min-inline-size': '150px' }}>{tr('W · D · L', 'V · E · D')}</th>
                          <th style={{ 'text-align': 'end' }}>{tr('Score', 'Efectividad')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={reportOpenings()}>
                          {(o) => (
                            <tr>
                              <td>
                                <DuTag tone="neutral" size="xs">
                                  {o.color === 'black'
                                    ? tr('Black', 'Negras')
                                    : o.color === 'white'
                                      ? tr('White', 'Blancas')
                                      : tr('Both', 'Mixto')}
                                </DuTag>
                              </td>
                              <th>
                                <DuTag tone="primary" size="xs" mono class="mr-1.5">
                                  {o.eco}
                                </DuTag>
                                {o.name}
                              </th>
                              <td style={{ 'text-align': 'end' }}>{o.games}</td>
                              <td>
                                <WdlBar white={o.wins} draws={o.draws} black={o.losses} />
                              </td>
                              <td style={{ 'text-align': 'end' }}>
                                <DuBadge
                                  tone={o.scorePct >= 55 ? 'success' : o.scorePct < 45 ? 'danger' : 'neutral'}
                                  size="xs"
                                  mono
                                >
                                  {o.scorePct}%
                                </DuBadge>
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>
              </section>
            </div>
          )}
        </Show>
      </DuSkeletonReveal>
    </div>
  );
}
