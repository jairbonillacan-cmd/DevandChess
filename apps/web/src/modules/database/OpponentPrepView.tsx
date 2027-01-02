import { formatSan, type OpeningStat, type OpponentMoveNode, type OpponentPrepReport } from '@escaque/shared';
import { GitBranch, UserSearch } from 'lucide-solid';
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuMagneticSlider,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  type PrettyChoiceOption,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

interface WdlCounts {
  wins: number;
  draws: number;
  losses: number;
}

function sumWdl(items: readonly OpeningStat[] | undefined): WdlCounts {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  if (!items) return { wins, draws, losses };
  for (const item of items) {
    wins += item.wins;
    draws += item.draws;
    losses += item.losses;
  }
  return { wins, draws, losses };
}

function calcScorePct(s: WdlCounts): number {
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

function formatScoutSource(source: OpponentPrepReport['source'] | OpponentPrepReport['platform']): string {
  if (source === 'lichess') return 'Lichess';
  if (source === 'chesscom') return 'Chess.com';
  return tr('Local DB', 'Base local');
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

function OpponentWdlKpiCard(props: { title: string; color?: 'white' | 'black'; stats: WdlCounts }) {
  const total = () => props.stats.wins + props.stats.draws + props.stats.losses;
  const pct = () => calcScorePct(props.stats);

  return (
    <div class="dc-row-card space-y-2 tabular-nums">
      <div class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">
          <Show when={props.color}>{(col) => <SideSwatch color={col()} />}</Show>
          <span>{props.title}</span>
        </span>
        <DuBadge tone={scoreTone(pct(), total())} size="xs" mono>
          <DuRollingNumber value={pct()} suffix="%" />
        </DuBadge>
      </div>
      <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[15px] font-semibold text-[var(--text-primary)]">
        <span class="inline-flex items-baseline gap-1">
          <DuRollingNumber value={props.stats.wins} />
          <span class="text-[11px] font-medium text-[var(--text-muted)]">{tr('W', 'V')}</span>
        </span>
        <span class="text-[12px] font-normal text-[var(--text-muted)]">/</span>
        <span class="inline-flex items-baseline gap-1">
          <DuRollingNumber value={props.stats.draws} />
          <span class="text-[11px] font-medium text-[var(--text-muted)]">{tr('D', 'E')}</span>
        </span>
        <span class="text-[12px] font-normal text-[var(--text-muted)]">/</span>
        <span class="inline-flex items-baseline gap-1">
          <DuRollingNumber value={props.stats.losses} />
          <span class="text-[11px] font-medium text-[var(--text-muted)]">{tr('L', 'D')}</span>
        </span>
      </div>
      <Show
        when={total() > 0}
        fallback={
          <div
            class="h-[14px] w-full rounded-[5px] bg-[var(--bg-surface)]"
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

function OpponentMoveTreeMetrics(props: { node: OpponentMoveNode; moveLabel: string }) {
  return (
    <div class="flex flex-col gap-1.5 w-full sm:grid sm:grid-cols-[minmax(0,1.2fr)_82px_minmax(110px,1.7fr)_52px] sm:items-center sm:gap-2.5">
      <div class="flex items-center justify-between gap-2 min-w-0">
        <span class="text-[12px] font-medium text-[var(--text-primary)] truncate">
          {props.moveLabel}
          <Show when={props.node.eco}>
            <span class="ml-1.5 font-mono text-[11px] text-[var(--text-muted)]">{props.node.eco}</span>
          </Show>
        </span>
        <span class="sm:hidden text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
          {props.node.games} · {props.node.scorePct}%
        </span>
      </div>
      <span class="hidden sm:block text-right text-[11.5px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
        {props.node.games} · {props.node.scorePct}%
      </span>
      <div class="flex items-center gap-2 min-w-0">
        <div class="min-w-0 flex-1">
          <WdlBar
            white={props.node.wins}
            draws={props.node.draws}
            black={props.node.losses}
            whitePct={props.node.winPct}
            drawPct={props.node.drawPct}
            blackPct={props.node.lossPct}
            class="shadow-[0_0_0_1px_var(--border-subtle)]"
          />
        </div>
        <span class="sm:hidden text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
          {props.node.averageElo ?? '—'}
        </span>
      </div>
      <span class="hidden sm:block text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
        {props.node.averageElo ?? '—'}
      </span>
    </div>
  );
}

function OpponentMoveTreeRow(props: { node: OpponentMoveNode; notation: 'es' | 'en'; depth: number }) {
  const moveLabel = createMemo(() => {
    const moveNum = Math.ceil(props.node.ply / 2);
    const prefix = props.node.ply % 2 === 1 ? `${moveNum}. ` : `${moveNum}… `;
    return `${prefix}${formatSan(props.node.san, props.notation)}`;
  });

  const indentStyle = () =>
    props.depth > 0 ? { 'padding-inline-start': `calc(${Math.min(props.depth, 3)} * min(14px, 3vw))` } : {};

  return (
    <div style={indentStyle()}>
      <Show
        when={props.node.children.length > 0}
        fallback={
          <div class="rounded-[8px] px-2.5 py-1.5 text-[12px] hover:bg-[var(--dc-row-hover)] transition-colors">
            <OpponentMoveTreeMetrics node={props.node} moveLabel={moveLabel()} />
          </div>
        }
      >
        <DuPrettyDetails
          open={props.depth === 0}
          summary={
            <div class="w-full pr-2">
              <OpponentMoveTreeMetrics node={props.node} moveLabel={moveLabel()} />
            </div>
          }
        >
          <div class="space-y-1 pt-1">
            <For each={props.node.children.slice(0, 6)}>
              {(child) => (
                <OpponentMoveTreeRow node={child} notation={props.notation} depth={props.depth + 1} />
              )}
            </For>
          </div>
        </DuPrettyDetails>
      </Show>
    </div>
  );
}

export function OpponentPrepView() {
  const notation = () => profile()?.notation ?? 'en';

  let disposed = false;
  let prepAbort: AbortController | null = null;
  let userInputEl: HTMLInputElement | undefined;
  let scoutBtnWrapEl: HTMLDivElement | undefined;
  let reportWrapEl: HTMLDivElement | undefined;

  const [prepUser, setPrepUser] = createSignal('');
  const [prepPlatform, setPrepPlatform] = createSignal<'lichess' | 'chesscom'>('lichess');
  const [scoutLimit, setScoutLimit] = createSignal(40);
  const [prepColorTab, setPrepColorTab] = createSignal<'asWhite' | 'asBlack'>('asWhite');
  const [prepReport, setPrepReport] = createSignal<OpponentPrepReport | null>(null);
  const [prepLoading, setPrepLoading] = createSignal(false);

  const platformOptions = createMemo<readonly PrettyChoiceOption<'lichess' | 'chesscom'>[]>(() => [
    { id: 'lichess', label: 'Lichess' },
    { id: 'chesscom', label: 'Chess.com' },
  ]);

  const colorTabOptions = createMemo<readonly PrettyChoiceOption<'asWhite' | 'asBlack'>[]>(() => [
    { id: 'asWhite', label: tr('As White', 'Con Blancas') },
    { id: 'asBlack', label: tr('As Black', 'Con Negras') },
  ]);

  onMount(() => {
    onCleanup(() => {
      disposed = true;
      prepAbort?.abort();
      prepAbort = null;
    });
  });

  const runOpponentPrep = async (): Promise<boolean> => {
    const u = prepUser().trim();
    if (!u) {
      triggerErrorShake(userInputEl);
      userInputEl?.focus();
      return false;
    }
    prepAbort?.abort();
    const ac = new AbortController();
    prepAbort = ac;
    setPrepLoading(true);
    try {
      const res = await apiRequest<OpponentPrepReport>('/api/opponents/scout', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          username: u,
          platform: prepPlatform(),
          max: scoutLimit(),
        }),
      });
      if (disposed || ac.signal.aborted) return false;
      setPrepReport(res);
      queueMicrotask(() => triggerSpringPop(reportWrapEl));
      showToast(
        tr(
          `Report ready for ${res.username} (${res.gamesAnalyzed} games).`,
          `Preparación generada para ${res.username} (${res.gamesAnalyzed} partidas).`
        ),
        'ok'
      );
      return true;
    } catch (err) {
      if (!isAbortError(err) && !disposed) {
        showToast(
          err instanceof Error
            ? err.message
            : tr('Could not scout opponent.', 'No se pudo analizar al rival.'),
          'err'
        );
      }
      return false;
    } finally {
      if (!disposed && !ac.signal.aborted) setPrepLoading(false);
    }
  };

  const triggerScoutButton = () => {
    scoutBtnWrapEl?.querySelector<HTMLButtonElement>('button')?.click();
  };

  return (
    <section class="content-box surface-container-low" style={{ padding: '16px', gap: '16px' }}>
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold text-[var(--text-primary)] flex items-center gap-2 m-0">
            <UserSearch class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>{tr('Opponent Prep', 'Preparación contra rival')}</span>
          </h3>
          <DuBadge tone="neutral" size="xs" mono>
            {tr(`Last ${scoutLimit()} games`, `Últimas ${scoutLimit()} partidas`)}
          </DuBadge>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input
            ref={userInputEl}
            type="text"
            autocomplete="off"
            spellcheck={false}
            aria-label={tr('Public opponent username', 'Usuario público del rival')}
            value={prepUser()}
            onInput={(e) => setPrepUser(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                triggerScoutButton();
              }
            }}
            placeholder={tr(
              'Public opponent username (e.g. DrNykterstein)…',
              'Usuario público del rival (ej. DrNykterstein)…'
            )}
            class="style-2 min-w-[200px] flex-1"
          />
          <DuPrettyChoice
            compact
            ariaLabel={tr('Opponent platform', 'Plataforma del rival')}
            value={prepPlatform()}
            onChange={setPrepPlatform}
            options={platformOptions()}
          />
          <div ref={scoutBtnWrapEl} class="inline-flex">
            <DuAsyncButton
              compact
              label={tr('Scout Opponent', 'Analizar rival')}
              loadingLabel={tr('Scouting…', 'Perfilando…')}
              successLabel={tr('Ready', 'Listo')}
              icon={() => <UserSearch class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={runOpponentPrep}
              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
            />
          </div>
        </div>

        <DuMagneticSlider
          label={tr('Public games sample size', 'Muestra de partidas públicas')}
          value={scoutLimit()}
          min={10}
          max={60}
          step={5}
          snapPoints={[10, 20, 40, 60]}
          unit={tr('games', 'partidas')}
          onChange={setScoutLimit}
        />

        <Show when={prepLoading()}>
          <div class="space-y-3 pt-1">
            <DuMatrixThinking
              label={tr('Fetching games and building opening tree…', 'Construyendo árbol de aperturas…')}
            />
            <Show when={!prepReport()}>
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DuSkeletonReveal variant="card" rows={2} />
                <DuSkeletonReveal variant="card" rows={2} />
                <DuSkeletonReveal variant="card" rows={2} />
              </div>
              <DuSkeletonReveal variant="lines" rows={4} />
            </Show>
          </div>
        </Show>
      </div>

      <Show when={prepReport()}>
        {(pr) => {
          const whiteWdl = () => sumWdl(pr().asWhite);
          const blackWdl = () => sumWdl(pr().asBlack);
          const overallWdl = () => ({
            wins: whiteWdl().wins + blackWdl().wins,
            draws: whiteWdl().draws + blackWdl().draws,
            losses: whiteWdl().losses + blackWdl().losses,
          });
          const breakdownList = () =>
            prepColorTab() === 'asWhite'
              ? (pr().openingBreakdown?.asWhite ?? [])
              : (pr().openingBreakdown?.asBlack ?? []);
          const treeNodes = () =>
            prepColorTab() === 'asWhite' ? (pr().moveTree?.asWhite ?? []) : (pr().moveTree?.asBlack ?? []);

          return (
            <div ref={reportWrapEl} class="space-y-4 pt-3 border-t border-[var(--border-subtle)]">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                  <span>{pr().username}</span>
                  <DuBadge variant="tag" tone="primary" size="xs">
                    {formatScoutSource(pr().source ?? pr().platform)}
                  </DuBadge>
                  <DuBadge tone="neutral" size="xs" mono>
                    <DuRollingNumber value={pr().gamesAnalyzed} /> {tr('games', 'partidas')}
                  </DuBadge>
                </div>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Opponent color', 'Color del rival')}
                  value={prepColorTab()}
                  onChange={setPrepColorTab}
                  options={colorTabOptions()}
                />
              </div>

              {/* Opponent Win/Draw/Loss KPI strip with DuRollingNumber + WdlBars */}
              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <OpponentWdlKpiCard title={tr('Overall sample', 'Muestra total')} stats={overallWdl()} />
                <OpponentWdlKpiCard title={tr('As White', 'Con Blancas')} color="white" stats={whiteWdl()} />
                <OpponentWdlKpiCard title={tr('As Black', 'Con Negras')} color="black" stats={blackWdl()} />
              </div>

              <Show when={pr().recommendations.length > 0}>
                <div class="dc-row-card space-y-1.5">
                  <For each={pr().recommendations}>
                    {(rec) => (
                      <div class="text-[12px] text-[var(--text-secondary)] flex items-start gap-2">
                        <span class="text-[var(--accent)]" aria-hidden="true">
                          •
                        </span>
                        <span>{rec}</span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Hairline-divided Opening Breakdown (responsive on 390px mobile + desktop) */}
              <div class="space-y-2 pt-3 border-t border-[var(--border-subtle)]">
                <div class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  {tr('Opening breakdown', 'Desglose de aperturas')} (
                  {prepColorTab() === 'asWhite' ? tr('White', 'Blancas') : tr('Black', 'Negras')})
                </div>
                <Show
                  when={breakdownList().length > 0}
                  fallback={
                    <p class="text-[12px] text-[var(--text-muted)] m-0">
                      {tr(
                        'Not enough games with this color yet.',
                        'Sin suficientes partidas con este color.'
                      )}
                    </p>
                  }
                >
                  <div class="space-y-1">
                    <div
                      aria-hidden="true"
                      class="hidden sm:grid sm:grid-cols-[minmax(0,2.2fr)_88px_minmax(130px,1.5fr)_56px] items-center gap-2.5 px-2 text-[11px] font-medium text-[var(--text-muted)]"
                    >
                      <span>{tr('Opening', 'Apertura')}</span>
                      <span class="text-right">{tr('Games', 'Partidas')}</span>
                      <span class="text-center">{tr('W · D · L', 'V · E · D')}</span>
                      <span class="text-right">Elo</span>
                    </div>
                    <For each={breakdownList().slice(0, 8)}>
                      {(o) => {
                        const nameText = () => formatOpeningName(o.name);
                        return (
                          <div class="flex flex-col gap-1.5 rounded-[8px] px-2 py-1.5 text-[12px] sm:grid sm:grid-cols-[minmax(0,2.2fr)_88px_minmax(130px,1.5fr)_56px] sm:items-center sm:gap-2.5 hover:bg-[var(--dc-row-hover)] transition-colors">
                            <div class="min-w-0 flex items-center justify-between gap-2">
                              <div class="min-w-0 flex items-center gap-1.5 text-[var(--text-primary)]">
                                <DuBadge variant="tag" tone="primary" size="xs" mono>
                                  {o.eco}
                                </DuBadge>
                                <span class="truncate" title={nameText()}>
                                  {nameText()}
                                </span>
                              </div>
                              <span class="sm:hidden text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                                {o.games} ({o.sharePct}%)
                              </span>
                            </div>
                            <span class="hidden sm:block text-right text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                              {o.games} ({o.sharePct}%)
                            </span>
                            <div class="flex items-center gap-2 min-w-0">
                              <div class="min-w-0 flex-1">
                                <WdlBar
                                  white={o.wins}
                                  draws={o.draws}
                                  black={o.losses}
                                  whitePct={o.winPct}
                                  drawPct={o.drawPct}
                                  blackPct={o.lossPct}
                                  class="shadow-[0_0_0_1px_var(--border-subtle)]"
                                />
                              </div>
                              <span class="sm:hidden text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                                {o.averageElo ?? '—'}
                              </span>
                            </div>
                            <span class="hidden sm:block text-right text-[var(--text-muted)] tabular-nums">
                              {o.averageElo ?? '—'}
                            </span>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </div>

              <Show when={treeNodes().length > 0}>
                <div class="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
                  <div class="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    <GitBranch class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    <span>{tr('Move-by-move opening tree', 'Árbol jugada a jugada')}</span>
                  </div>
                  <div class="space-y-1">
                    <For each={treeNodes().slice(0, 6)}>
                      {(node) => <OpponentMoveTreeRow node={node} notation={notation()} depth={0} />}
                    </For>
                  </div>
                </div>
              </Show>
            </div>
          );
        }}
      </Show>
    </section>
  );
}
