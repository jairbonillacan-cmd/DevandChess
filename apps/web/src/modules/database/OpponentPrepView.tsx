import { formatSan, type OpponentMoveNode, type OpponentPrepReport } from '@escaque/shared';
import { GitBranch, UserSearch } from 'lucide-solid';
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuAsyncButton,
  DuBadge,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuTag,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { profile, showToast } from '../../store/appStore';

function OpponentMoveTreeRow(props: { node: OpponentMoveNode; notation: 'es' | 'en'; depth: number }) {
  const moveLabel = createMemo(() => {
    const moveNum = Math.ceil(props.node.ply / 2);
    const prefix = props.node.ply % 2 === 1 ? `${moveNum}. ` : `${moveNum}… `;
    return `${prefix}${formatSan(props.node.san, props.notation)}`;
  });

  return (
    <div style={{ 'padding-inline-start': `${props.depth * 14}px` }}>
      <Show
        when={props.node.children.length > 0}
        fallback={
          <div class="grid grid-cols-12 items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12px] hover:bg-[var(--dc-row-hover)] transition-colors">
            <span class="col-span-3 font-medium text-[var(--text-primary)] truncate">
              {moveLabel()}
              <Show when={props.node.eco}>
                <span class="ml-1.5 text-[var(--text-muted)]">{props.node.eco}</span>
              </Show>
            </span>
            <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {props.node.games} · {props.node.scorePct}%
            </span>
            <div class="col-span-5">
              <WdlBar
                white={props.node.wins}
                draws={props.node.draws}
                black={props.node.losses}
                whitePct={props.node.winPct}
                drawPct={props.node.drawPct}
                blackPct={props.node.lossPct}
              />
            </div>
            <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {props.node.averageElo ?? '—'}
            </span>
          </div>
        }
      >
        <DuPrettyDetails
          open={props.depth === 0}
          summary={
            <div class="grid w-full grid-cols-12 items-center gap-2 pr-2">
              <span class="col-span-3 text-[12px] font-medium text-[var(--text-primary)] truncate">
                {moveLabel()}
                <Show when={props.node.eco}>
                  <span class="ml-1.5 text-[var(--text-muted)]">{props.node.eco}</span>
                </Show>
              </span>
              <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {props.node.games} · {props.node.scorePct}%
              </span>
              <div class="col-span-5">
                <WdlBar
                  white={props.node.wins}
                  draws={props.node.draws}
                  black={props.node.losses}
                  whitePct={props.node.winPct}
                  drawPct={props.node.drawPct}
                  blackPct={props.node.lossPct}
                />
              </div>
              <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {props.node.averageElo ?? '—'}
              </span>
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
  let reportWrapEl: HTMLDivElement | undefined;

  const [prepUser, setPrepUser] = createSignal('');
  const [prepPlatform, setPrepPlatform] = createSignal<'lichess' | 'chesscom'>('lichess');
  const [prepColorTab, setPrepColorTab] = createSignal<'asWhite' | 'asBlack'>('asWhite');
  const [prepReport, setPrepReport] = createSignal<OpponentPrepReport | null>(null);
  const [prepLoading, setPrepLoading] = createSignal(false);

  const platformOptions = createMemo(() => [
    { id: 'lichess' as const, label: 'Lichess' },
    { id: 'chesscom' as const, label: 'Chess.com' },
  ]);

  const colorTabOptions = createMemo(() => [
    { id: 'asWhite' as const, label: tr('As White', 'Con Blancas') },
    { id: 'asBlack' as const, label: tr('As Black', 'Con Negras') },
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
          max: 40,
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
      if (!isAbortError(err)) {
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

  return (
    <section class="content-box surface-container-low" style={{ padding: '16px', gap: '16px' }}>
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-[14px] font-semibold text-[var(--text-primary)] flex items-center gap-2 m-0">
            <UserSearch class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span>{tr('Opponent Prep', 'Preparación contra rival')}</span>
          </h3>
          <DuBadge tone="neutral" size="xs">
            {tr('Scouts last 40 public games', 'Analiza últimas 40 partidas públicas')}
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
            onKeyDown={(e) => e.key === 'Enter' && void runOpponentPrep()}
            placeholder={tr('Public opponent username…', 'Usuario público del rival…')}
            class="style-2 min-w-[200px] flex-1"
          />
          <DuPrettyChoice
            compact
            ariaLabel={tr('Opponent platform', 'Plataforma del rival')}
            value={prepPlatform()}
            onChange={setPrepPlatform}
            options={platformOptions()}
          />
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

        <Show when={prepLoading()}>
          <div class="space-y-3">
            <DuMatrixThinking
              label={tr('Fetching games and building opening tree…', 'Construyendo árbol de aperturas…')}
            />
            <Show when={!prepReport()}>
              <DuSkeletonReveal variant="lines" rows={4} />
            </Show>
          </div>
        </Show>
      </div>

      <Show when={prepReport()}>
        {(pr) => {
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
                  <DuTag tone="primary" size="xs">
                    {pr().source ?? pr().platform}
                  </DuTag>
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

              <Show when={pr().recommendations.length > 0}>
                <div class="dc-row-card space-y-1.5">
                  <For each={pr().recommendations}>
                    {(rec) => (
                      <div class="text-[12px] text-[var(--text-secondary)] flex items-start gap-2">
                        <span class="text-[var(--accent)]">•</span>
                        <span>{rec}</span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Hairline-divided Opening Breakdown */}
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
                    <div class="grid grid-cols-12 items-center gap-2 px-1 text-[11px] font-medium text-[var(--text-muted)]">
                      <span class="col-span-5">{tr('Opening', 'Apertura')}</span>
                      <span class="col-span-2 text-right">{tr('Games', 'Partidas')}</span>
                      <span class="col-span-4 text-center">{tr('W · D · L', 'V · E · D')}</span>
                      <span class="col-span-1 text-right">Elo</span>
                    </div>
                    <For each={breakdownList().slice(0, 8)}>
                      {(o) => (
                        <div class="grid grid-cols-12 items-center gap-2 rounded-[7px] px-1 py-1 text-[12px] hover:bg-[var(--dc-row-hover)] transition-colors">
                          <div class="col-span-5 truncate text-[var(--text-primary)]">
                            <DuTag tone="primary" size="xs" mono class="mr-1.5">
                              {o.eco}
                            </DuTag>
                            <span>{o.name}</span>
                          </div>
                          <span class="col-span-2 text-right text-[var(--text-muted)] tabular-nums">
                            {o.games} ({o.sharePct}%)
                          </span>
                          <div class="col-span-4">
                            <WdlBar
                              white={o.wins}
                              draws={o.draws}
                              black={o.losses}
                              whitePct={o.winPct}
                              drawPct={o.drawPct}
                              blackPct={o.lossPct}
                            />
                          </div>
                          <span class="col-span-1 text-right text-[var(--text-muted)] tabular-nums">
                            {o.averageElo ?? '—'}
                          </span>
                        </div>
                      )}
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
