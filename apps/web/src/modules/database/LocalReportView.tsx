import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import { apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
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

export function LocalReportView() {
  let disposed = false;
  let reportAbort: AbortController | null = null;

  const [reportPlayer, setReportPlayer] = createSignal('');
  const [report, setReport] = createSignal<LocalReportCompat | null>(null);

  const loadReport = async (player?: string) => {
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
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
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
      <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-3.5">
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
            class="min-w-[240px] flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void loadReport(reportPlayer())}
            class="inline-flex h-9 items-center rounded-[9px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
          >
            {tr('Refresh Report', 'Actualizar reporte')}
          </button>
        </div>
      </div>

      <Show when={report()}>
        {(rep) => (
          <div class="space-y-3">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-1">
                <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                  {tr('Analyzed profile', 'Perfil analizado')}
                </div>
                <div class="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                  {(() => {
                    const raw = (rep().playerLabel || profile()?.displayName || '').trim();
                    if (!raw || raw === 'Jugador' || raw === 'Player') {
                      return tr('Player', 'Jugador');
                    }
                    return raw;
                  })()}
                </div>
                <div class="text-[12px] text-[var(--text-secondary)] tabular-nums">
                  {rep().totalGames} {tr('games', 'partidas')} · {tr('Accuracy:', 'Precisión:')}{' '}
                  {reportAvgAcc() !== null ? `${reportAvgAcc()}%` : '—'}
                </div>
              </div>
              <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-1 tabular-nums">
                <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                  {tr('As White (W / D / L)', 'Con Blancas (V / E / D)')}
                </div>
                <div class="text-[20px] font-semibold text-[var(--text-primary)]">
                  {whiteStats().wins} / {whiteStats().draws} / {whiteStats().losses}
                </div>
              </div>
              <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-1 tabular-nums">
                <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                  {tr('As Black (W / D / L)', 'Con Negras (V / E / D)')}
                </div>
                <div class="text-[20px] font-semibold text-[var(--text-primary)]">
                  {blackStats().wins} / {blackStats().draws} / {blackStats().losses}
                </div>
              </div>
            </div>

            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3">
              <h3 class="text-[13px] font-semibold text-[var(--text-primary)] m-0">
                {tr('Opening performance', 'Rendimiento por apertura')}
              </h3>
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
                              {o.color === 'black'
                                ? tr('Black', 'Negras')
                                : o.color === 'white'
                                  ? tr('White', 'Blancas')
                                  : tr('Both', 'Mixto')}
                            </td>
                            <th>
                              <span class="mr-1.5 rounded-[5px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                                {o.eco}
                              </span>
                              {o.name}
                            </th>
                            <td style={{ 'text-align': 'end' }}>{o.games}</td>
                            <td>
                              <WdlBar white={o.wins} draws={o.draws} black={o.losses} />
                            </td>
                            <td
                              style={{
                                'text-align': 'end',
                                'font-weight': '600',
                                color:
                                  o.scorePct >= 55
                                    ? 'var(--state-good)'
                                    : o.scorePct < 45
                                      ? 'var(--state-danger)'
                                      : undefined,
                              }}
                            >
                              {o.scorePct}%
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
