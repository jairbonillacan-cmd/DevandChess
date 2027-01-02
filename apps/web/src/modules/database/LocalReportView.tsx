import { RefreshCw, Search } from 'lucide-solid';
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuPrettyChoice,
  DuRollingNumber,
  DuSkeletonReveal,
  type PrettyChoiceOption,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, isAbortError } from '../../lib/api';
import { formatPlayerDisplayName, lang, tr } from '../../lib/i18n';
import { profile } from '../../store/appStore';

interface WdlCounts {
  wins: number;
  draws: number;
  losses: number;
}

interface ReportOpeningItem {
  eco: string;
  name: string;
  color?: 'white' | 'black';
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
}

interface LocalReportCompat {
  playerLabel?: string;
  totalGames: number;
  winRate?: number;
  averageAccuracy?: number | null;
  avgAccuracy?: number | null;
  asWhite?: WdlCounts;
  asBlack?: WdlCounts;
  byColor?: {
    white: WdlCounts;
    black: WdlCounts;
  };
  openings?: ReportOpeningItem[];
  topOpenings?: ReportOpeningItem[];
  weakestOpenings?: ReportOpeningItem[];
}

type ColorFilter = 'all' | 'white' | 'black';

const CV_FOLD_THRESHOLD = 10;

function calcWinRate(s: WdlCounts): number {
  const total = s.wins + s.draws + s.losses;
  if (total === 0) return 0;
  return Math.round(((s.wins + s.draws * 0.5) / total) * 100);
}

function scoreTone(pct: number, total: number): DuBadgeTone {
  if (total === 0) return 'neutral';
  if (pct >= 55) return 'success';
  if (pct < 45) return 'danger';
  return 'neutral';
}

function formatOpeningName(name: string | undefined): string {
  if (!name?.trim() || name.trim() === 'Sin clasificar') {
    return tr('Unclassified', 'Sin clasificar');
  }
  return name;
}

function formatReportPlayerLabel(raw: string | undefined): string {
  const fallback = formatPlayerDisplayName(profile()?.displayName, lang());
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === 'Tu Perfil') return fallback;
  return formatPlayerDisplayName(trimmed, lang());
}

function SideSwatch(props: { color: 'white' | 'black' }) {
  return (
    <span
      class="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
      style={{
        background: props.color === 'white' ? '#f4f3ee' : '#23262e',
        'box-shadow': '0 0 0 1px var(--border-strong) inset',
      }}
      aria-hidden="true"
    />
  );
}

function WdlSummaryStrip(props: { stats: WdlCounts }) {
  const total = () => props.stats.wins + props.stats.draws + props.stats.losses;

  return (
    <div class="space-y-2 pt-0.5">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[16px] font-semibold text-[var(--text-primary)] tabular-nums">
        <span class="inline-flex items-baseline gap-1">
          <DuRollingNumber value={props.stats.wins} />
          <span class="text-[11px] font-medium text-[var(--text-muted)]">{tr('W', 'V')}</span>
        </span>
        <span class="text-[var(--text-muted)] text-[12px] font-normal">/</span>
        <span class="inline-flex items-baseline gap-1">
          <DuRollingNumber value={props.stats.draws} />
          <span class="text-[11px] font-medium text-[var(--text-muted)]">{tr('D', 'E')}</span>
        </span>
        <span class="text-[var(--text-muted)] text-[12px] font-normal">/</span>
        <span class="inline-flex items-baseline gap-1">
          <DuRollingNumber value={props.stats.losses} />
          <span class="text-[11px] font-medium text-[var(--text-muted)]">{tr('L', 'D')}</span>
        </span>
      </div>
      <Show
        when={total() > 0}
        fallback={
          <div
            class="h-[14px] w-full rounded-[5px] bg-[var(--bg-elevated)]"
            style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
            aria-hidden="true"
          />
        }
      >
        <WdlBar
          white={props.stats.wins}
          draws={props.stats.draws}
          black={props.stats.losses}
          class="shadow-[0_0_0_1px_var(--border-subtle)]"
        />
      </Show>
    </div>
  );
}

export function LocalReportView() {
  let disposed = false;
  let reportAbort: AbortController | null = null;
  let refreshWrapEl: HTMLDivElement | undefined;

  const [loading, setLoading] = createSignal(true);
  const [reportPlayer, setReportPlayer] = createSignal('');
  const [colorFilter, setColorFilter] = createSignal<ColorFilter>('all');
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

  const whiteStats = createMemo<WdlCounts>(
    () => report()?.asWhite ?? report()?.byColor?.white ?? { wins: 0, draws: 0, losses: 0 }
  );
  const blackStats = createMemo<WdlCounts>(
    () => report()?.asBlack ?? report()?.byColor?.black ?? { wins: 0, draws: 0, losses: 0 }
  );
  const totalStats = createMemo<WdlCounts>(() => ({
    wins: whiteStats().wins + blackStats().wins,
    draws: whiteStats().draws + blackStats().draws,
    losses: whiteStats().losses + blackStats().losses,
  }));

  const reportOpenings = createMemo(() => report()?.openings ?? report()?.topOpenings ?? []);
  const filteredOpenings = createMemo(() => {
    const cf = colorFilter();
    const list = reportOpenings();
    if (cf === 'all') return list;
    return list.filter((o) => o.color === cf);
  });
  const weakestOpenings = createMemo(() => report()?.weakestOpenings ?? []);
  const reportAvgAcc = createMemo(() => report()?.averageAccuracy ?? report()?.avgAccuracy ?? null);

  const colorChoiceOptions = createMemo<readonly PrettyChoiceOption<ColorFilter>[]>(() => [
    { id: 'all', label: tr('All', 'Todas') },
    { id: 'white', label: tr('White', 'Blancas') },
    { id: 'black', label: tr('Black', 'Negras') },
  ]);

  const triggerRefreshButton = () => {
    refreshWrapEl?.querySelector<HTMLButtonElement>('button')?.click();
  };

  return (
    <div class="space-y-3">
      <section class="content-box surface-container-low" style={{ padding: '14px' }}>
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[200px] flex-1">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              autocomplete="off"
              spellcheck={false}
              aria-label={tr('Filter local report by player', 'Filtrar reporte local por jugador')}
              value={reportPlayer()}
              onInput={(e) => setReportPlayer(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  triggerRefreshButton();
                }
              }}
              placeholder={tr(
                'Filter local report by player name (blank = all)…',
                'Filtrar reporte local por nombre (vacío = todas)…'
              )}
              class="style-2 full-width"
              style={{ 'padding-inline-start': '34px' }}
            />
          </div>
          <div ref={refreshWrapEl} class="inline-flex">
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
        </div>
      </section>

      <Show
        when={!loading() || Boolean(report())}
        fallback={
          <div class="space-y-3">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <DuSkeletonReveal
                variant="card"
                rows={2}
                ariaLabel={tr('Loading local report…', 'Cargando reporte local…')}
              />
              <DuSkeletonReveal variant="card" rows={2} />
              <DuSkeletonReveal variant="card" rows={2} />
            </div>
            <DuSkeletonReveal variant="list" rows={4} />
          </div>
        }
      >
        <Show when={report()}>
          {(rep) => {
            const overallTotal = () => totalStats().wins + totalStats().draws + totalStats().losses;
            const overallPct = () => rep().winRate ?? calcWinRate(totalStats());
            const whiteTotal = () => whiteStats().wins + whiteStats().draws + whiteStats().losses;
            const whitePct = () => calcWinRate(whiteStats());
            const blackTotal = () => blackStats().wins + blackStats().draws + blackStats().losses;
            const blackPct = () => calcWinRate(blackStats());

            return (
              <div class="space-y-3 dc-view-enter">
                {/* 3-card KPI strip with DuRollingNumber + visual W/D/L distribution bars */}
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <section
                    class="content-box surface-container-low tabular-nums"
                    style={{ padding: '16px', gap: '6px' }}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[11.5px] font-medium text-[var(--text-muted)] truncate">
                        {formatReportPlayerLabel(rep().playerLabel)}
                      </span>
                      <DuBadge tone={scoreTone(overallPct(), overallTotal())} size="xs" mono>
                        <DuRollingNumber value={overallPct()} suffix="%" />
                      </DuBadge>
                    </div>
                    <div class="flex flex-wrap items-baseline gap-x-2 text-[12px] text-[var(--text-secondary)]">
                      <span>
                        <strong class="text-[var(--text-primary)] font-semibold">
                          <DuRollingNumber value={rep().totalGames} />
                        </strong>{' '}
                        {tr('games', 'partidas')}
                      </span>
                      <span class="text-[var(--text-muted)]">·</span>
                      <span>
                        {tr('Accuracy:', 'Precisión:')}{' '}
                        <Show
                          when={reportAvgAcc() !== null}
                          fallback={<span class="text-[var(--text-muted)]">—</span>}
                        >
                          <strong class="text-[var(--text-primary)] font-semibold">
                            <DuRollingNumber value={Math.round(reportAvgAcc()!)} suffix="%" />
                          </strong>
                        </Show>
                      </span>
                    </div>
                    <WdlSummaryStrip stats={totalStats()} />
                  </section>

                  <section
                    class="content-box surface-container-low tabular-nums"
                    style={{ padding: '16px', gap: '6px' }}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
                        <SideSwatch color="white" />
                        <span>{tr('As White', 'Con Blancas')}</span>
                      </span>
                      <DuBadge tone={scoreTone(whitePct(), whiteTotal())} size="xs" mono>
                        <DuRollingNumber value={whitePct()} suffix="%" />
                      </DuBadge>
                    </div>
                    <div class="text-[12px] text-[var(--text-secondary)]">
                      <DuRollingNumber value={whiteTotal()} /> {tr('games played', 'partidas jugadas')}
                    </div>
                    <WdlSummaryStrip stats={whiteStats()} />
                  </section>

                  <section
                    class="content-box surface-container-low tabular-nums"
                    style={{ padding: '16px', gap: '6px' }}
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
                        <SideSwatch color="black" />
                        <span>{tr('As Black', 'Con Negras')}</span>
                      </span>
                      <DuBadge tone={scoreTone(blackPct(), blackTotal())} size="xs" mono>
                        <DuRollingNumber value={blackPct()} suffix="%" />
                      </DuBadge>
                    </div>
                    <div class="text-[12px] text-[var(--text-secondary)]">
                      <DuRollingNumber value={blackTotal()} /> {tr('games played', 'partidas jugadas')}
                    </div>
                    <WdlSummaryStrip stats={blackStats()} />
                  </section>
                </div>

                {/* Focus areas when backend flags weakest openings */}
                <Show when={weakestOpenings().length > 0}>
                  <section class="content-box surface-container-low" style={{ padding: '14px', gap: '8px' }}>
                    <div class="text-[12px] font-semibold text-[var(--text-primary)]">
                      {tr('Priority openings to review', 'Aperturas prioritarias por revisar')}
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <For each={weakestOpenings()}>
                        {(weak) => (
                          <div class="dc-row-card inline-flex items-center gap-2 text-[12px]">
                            <Show when={weak.color}>{(col) => <SideSwatch color={col()} />}</Show>
                            <DuBadge variant="tag" tone="primary" size="xs" mono>
                              {weak.eco}
                            </DuBadge>
                            <span class="text-[var(--text-primary)] font-medium">
                              {formatOpeningName(weak.name)}
                            </span>
                            <DuBadge tone="danger" size="xs" mono>
                              {weak.scorePct}%
                            </DuBadge>
                          </div>
                        )}
                      </For>
                    </div>
                  </section>
                </Show>

                {/* Opening performance breakdown */}
                <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <h3 class="text-[13.5px] font-semibold text-[var(--text-primary)] m-0">
                        {tr('Opening performance', 'Rendimiento por apertura')}
                      </h3>
                      <Show when={filteredOpenings().length > 0}>
                        <DuBadge tone="neutral" size="xs" mono>
                          <DuRollingNumber value={filteredOpenings().length} />
                        </DuBadge>
                      </Show>
                    </div>
                    <Show when={reportOpenings().length > 0}>
                      <DuPrettyChoice
                        compact
                        ariaLabel={tr('Filter openings by color', 'Filtrar aperturas por color')}
                        value={colorFilter()}
                        onChange={setColorFilter}
                        options={colorChoiceOptions()}
                      />
                    </Show>
                  </div>

                  <Show
                    when={filteredOpenings().length > 0}
                    fallback={
                      <p class="text-[12.5px] text-[var(--text-muted)] m-0">
                        {reportOpenings().length > 0
                          ? tr(
                              'No openings recorded for this color filter.',
                              'No hay aperturas registradas para este color.'
                            )
                          : tr(
                              'Not enough local games yet for opening statistics.',
                              'Aún no hay suficientes partidas locales para estadísticas por apertura.'
                            )}
                      </p>
                    }
                  >
                    <section
                      aria-label={tr('Opening performance breakdown', 'Desglose de rendimiento por apertura')}
                      class="rounded-[10px] bg-[var(--bg-canvas)] overflow-y-auto tabular-nums"
                      style={{
                        'max-block-size': '380px',
                        'overscroll-behavior': 'contain',
                        'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                      }}
                    >
                      <div
                        aria-hidden="true"
                        class="hidden md:grid md:grid-cols-[84px_minmax(0,2fr)_64px_minmax(140px,1.3fr)_72px] items-center gap-3 px-3 py-2 text-[11.5px] font-medium text-[var(--text-muted)] sticky top-0 z-[2] bg-[var(--bg-canvas)] border-b border-[var(--border-subtle)]"
                      >
                        <span>{tr('Color', 'Color')}</span>
                        <span>{tr('Opening', 'Apertura')}</span>
                        <span class="text-right">{tr('Games', 'Partidas')}</span>
                        <span>{tr('W · D · L', 'V · E · D')}</span>
                        <span class="text-right">{tr('Score', 'Efectividad')}</span>
                      </div>

                      <ul class="m-0 p-0 list-none divide-y divide-[var(--border-subtle)]">
                        <For each={filteredOpenings()}>
                          {(o, idx) => {
                            const label = () => formatOpeningName(o.name);
                            return (
                              <li
                                class={`flex flex-col gap-1.5 px-3 py-2.5 md:grid md:grid-cols-[84px_minmax(0,2fr)_64px_minmax(140px,1.3fr)_72px] md:items-center md:gap-3 transition-colors hover:bg-[var(--dc-row-hover)] ${
                                  idx() >= CV_FOLD_THRESHOLD ? 'dc-cv-item' : ''
                                }`}
                              >
                                <div class="hidden md:flex items-center">
                                  <DuBadge variant="tag" tone="neutral" size="xs">
                                    <Show when={o.color}>{(col) => <SideSwatch color={col()} />}</Show>
                                    <span>
                                      {o.color === 'black'
                                        ? tr('Black', 'Negras')
                                        : o.color === 'white'
                                          ? tr('White', 'Blancas')
                                          : tr('Both', 'Mixto')}
                                    </span>
                                  </DuBadge>
                                </div>

                                <div class="min-w-0 flex items-center justify-between gap-2">
                                  <div class="min-w-0 flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--text-primary)]">
                                    <Show when={o.color}>
                                      {(col) => (
                                        <span class="md:hidden inline-flex">
                                          <SideSwatch color={col()} />
                                        </span>
                                      )}
                                    </Show>
                                    <DuBadge variant="tag" tone="primary" size="xs" mono>
                                      {o.eco}
                                    </DuBadge>
                                    <span class="truncate" title={label()}>
                                      {label()}
                                    </span>
                                  </div>
                                  <div class="shrink-0 md:hidden">
                                    <DuBadge tone={scoreTone(o.scorePct, o.games)} size="xs" mono>
                                      {o.scorePct}%
                                    </DuBadge>
                                  </div>
                                </div>

                                <div class="hidden md:block text-right text-[12px] text-[var(--text-secondary)]">
                                  {o.games}
                                </div>

                                <div class="flex items-center gap-2.5">
                                  <span class="md:hidden text-[11.5px] text-[var(--text-muted)] whitespace-nowrap">
                                    {o.games} {tr('g', 'p')}
                                  </span>
                                  <div class="min-w-0 flex-1">
                                    <WdlBar
                                      white={o.wins}
                                      draws={o.draws}
                                      black={o.losses}
                                      class="shadow-[0_0_0_1px_var(--border-subtle)]"
                                    />
                                  </div>
                                </div>

                                <div class="hidden md:flex justify-end">
                                  <DuBadge tone={scoreTone(o.scorePct, o.games)} size="xs" mono>
                                    {o.scorePct}%
                                  </DuBadge>
                                </div>
                              </li>
                            );
                          }}
                        </For>
                      </ul>
                    </section>
                  </Show>
                </section>
              </div>
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
