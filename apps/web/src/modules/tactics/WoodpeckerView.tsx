import type { PuzzleRecord, WoodpeckerCycle, WoodpeckerSet } from '@escaque/shared';
import { Clock, Play, Plus, Trash2, Zap } from 'lucide-solid';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  DuHoldButton,
  DuMagneticSlider,
  DuRollingNumber,
  DuSkeletonReveal,
  DuStepper,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { showToast } from '../../store/appStore';

export interface ActiveWoodpeckerSession {
  set: WoodpeckerSet;
  cycleId: string;
  elapsedSeconds: number;
  puzzles: PuzzleRecord[];
  index: number;
}

export interface WoodpeckerViewProps {
  onStartCycle: (session: ActiveWoodpeckerSession) => void;
}

function getCycleSolvedCount(c: WoodpeckerCycle): number {
  return Math.min(c.totalPuzzles, Math.max(c.solvedCount, c.currentIndex));
}

function getSecPerPuzzle(c: WoodpeckerCycle): number | null {
  const solved = getCycleSolvedCount(c);
  if (solved <= 0 || c.elapsedSeconds <= 0) return null;
  return Math.max(1, Math.round(c.elapsedSeconds / solved));
}

function formatDurationCompact(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

function computeSpeedDeltaPct(baseline: WoodpeckerCycle, current: WoodpeckerCycle): number | null {
  const basePace = getSecPerPuzzle(baseline);
  const currPace = getSecPerPuzzle(current);
  if (!basePace || !currPace) return null;
  return Math.round(((basePace - currPace) / basePace) * 100);
}

export function WoodpeckerView(props: WoodpeckerViewProps) {
  let disposed = false;
  let wpAbort: AbortController | null = null;
  let nameInputEl: HTMLInputElement | undefined;
  let listWrapEl: HTMLDivElement | undefined;

  const [loading, setLoading] = createSignal(true);
  const [wpSets, setWpSets] = createSignal<WoodpeckerSet[]>([]);
  const [wpName, setWpName] = createSignal('Woodpecker Set #1');
  const [wpCount, setWpCount] = createSignal(50);
  const [wpMin, setWpMin] = createSignal(900);
  const [wpMax, setWpMax] = createSignal(1400);

  const loadWoodpecker = async () => {
    wpAbort?.abort();
    const ac = new AbortController();
    wpAbort = ac;
    try {
      const res = await apiRequest<{ sets: WoodpeckerSet[] }>('/api/puzzles/woodpecker', {
        signal: ac.signal,
      });
      if (!disposed && !ac.signal.aborted) setWpSets(res.sets);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoading(false);
    }
  };

  onMount(() => {
    void loadWoodpecker();
    onCleanup(() => {
      disposed = true;
      wpAbort?.abort();
      wpAbort = null;
    });
  });

  const createWoodpeckerSet = async (): Promise<boolean> => {
    if (!wpName().trim()) {
      triggerErrorShake(nameInputEl);
      nameInputEl?.focus();
      return false;
    }
    try {
      await api.post('/api/puzzles/woodpecker', {
        name: wpName().trim(),
        minRating: wpMin(),
        maxRating: wpMax(),
        count: wpCount(),
      });
      showToast(tr('Woodpecker set created.', 'Set Woodpecker creado.'), 'ok');
      await loadWoodpecker();
      queueMicrotask(() => triggerSpringPop(listWrapEl));
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not create Woodpecker set.', 'Error creando set.'),
        'err'
      );
      return false;
    }
  };

  const resumeWoodpecker = async (set: WoodpeckerSet): Promise<boolean> => {
    try {
      let activeCycle = set.cycles.find((c) => c.status === 'active');
      if (!activeCycle) {
        const created = await api.post<{ id?: string; cycleId?: string; cycleNumber: number }>(
          `/api/puzzles/woodpecker/${set.id}/cycles`
        );
        await loadWoodpecker();
        activeCycle = {
          id: created.id ?? created.cycleId ?? '',
          setId: set.id,
          cycleNumber: created.cycleNumber,
          solvedCount: 0,
          correctCount: 0,
          totalPuzzles: set.puzzleIds.length,
          elapsedSeconds: 0,
          status: 'active',
          currentIndex: 0,
          startedAt: new Date().toISOString(),
        };
      }
      const res = await api.get<{ puzzles: PuzzleRecord[] }>(`/api/puzzles/woodpecker/${set.id}/puzzles`);
      if (disposed) return false;
      const idx = Math.min(activeCycle.currentIndex, Math.max(0, res.puzzles.length - 1));
      props.onStartCycle({
        set,
        cycleId: activeCycle.id,
        elapsedSeconds: activeCycle.elapsedSeconds ?? 0,
        puzzles: res.puzzles,
        index: idx,
      });
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not load Woodpecker cycle.', 'Error abriendo ciclo.'),
        'err'
      );
      return false;
    }
  };

  return (
    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
      <section
        class="content-box surface-container-low lg:col-span-5"
        style={{ padding: '16px', gap: '14px' }}
      >
        <h3 class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
          {tr('New Woodpecker Set', 'Nuevo set Woodpecker')}
        </h3>
        <div class="space-y-3.5">
          <div class="space-y-1.5">
            <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-name">
              {tr('Set name', 'Nombre del set')}
            </label>
            <input
              ref={nameInputEl}
              id="wp-name"
              type="text"
              autocomplete="off"
              value={wpName()}
              onInput={(e) => setWpName(e.currentTarget.value)}
              class="style-2 full-width"
            />
          </div>

          <DuMagneticSlider
            label={tr('Puzzle count', 'Cantidad de puzzles')}
            value={wpCount()}
            min={10}
            max={300}
            step={10}
            snapPoints={[25, 50, 100, 150, 200, 300]}
            unit={tr('puzzles', 'puzzles')}
            onChange={setWpCount}
          />

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2 text-[11.5px]">
              <span class="font-medium text-[var(--text-secondary)]">{tr('Elo range', 'Rango de Elo')}</span>
              <span
                class="text-[var(--text-muted)] tabular-nums"
                style={{ 'font-family': 'var(--app-mono-font)' }}
              >
                {wpMin()}–{wpMax()} Elo
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2.5">
              <DuStepper
                label={tr('Min', 'Mín.')}
                value={wpMin()}
                min={400}
                max={Math.max(500, wpMax() - 100)}
                step={50}
                unit="Elo"
                class="[&_.dc-stepper__val]:min-w-[68px]"
                onChange={setWpMin}
              />
              <DuStepper
                label={tr('Max', 'Máx.')}
                value={wpMax()}
                min={Math.min(2900, wpMin() + 100)}
                max={3000}
                step={50}
                unit="Elo"
                class="[&_.dc-stepper__val]:min-w-[68px]"
                onChange={setWpMax}
              />
            </div>
          </div>

          <DuAsyncButton
            label={tr('Create Set & Cycle 1', 'Crear set y Ciclo 1')}
            loadingLabel={tr('Building set…', 'Creando set…')}
            successLabel={tr('Set created', 'Set creado')}
            icon={() => <Plus class="h-4 w-4" aria-hidden="true" />}
            onAction={createWoodpeckerSet}
            class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center anim-ripple"
          />
        </div>
      </section>

      <div ref={listWrapEl} class="space-y-3 lg:col-span-7">
        <DuSkeletonReveal loading={loading()} variant="card" rows={4}>
          <Show
            when={wpSets().length > 0}
            fallback={
              <div
                class="content-box surface-container-low items-center justify-center text-center"
                style={{ padding: '32px' }}
              >
                <span class="text-[13px] text-[var(--text-muted)]">
                  {tr(
                    'No Woodpecker sets yet. Create your first block of puzzles on the left.',
                    'Aún no tienes sets Woodpecker. Crea tu primer bloque a la izquierda.'
                  )}
                </span>
              </div>
            }
          >
            <div class="space-y-3">
              <For each={wpSets()}>
                {(set, idx) => {
                  const activeCycle = () =>
                    set.cycles.find((c) => c.status === 'active') ?? set.cycles[set.cycles.length - 1];
                  const activeSolved = () => {
                    const c = activeCycle();
                    return c ? getCycleSolvedCount(c) : 0;
                  };
                  const activeTotal = () => activeCycle()?.totalPuzzles ?? set.puzzleIds.length;
                  const activeRatio = () =>
                    activeTotal() > 0 ? Math.max(0, Math.min(1, activeSolved() / activeTotal())) : 0;
                  const activePct = () => Math.round(activeRatio() * 100);

                  const speedSummary = () => {
                    const timed = set.cycles.filter((c) => getSecPerPuzzle(c) !== null);
                    if (timed.length < 2) return null;
                    const first = timed[0];
                    const latest = timed[timed.length - 1];
                    const deltaPct = computeSpeedDeltaPct(first, latest);
                    const basePace = getSecPerPuzzle(first);
                    const latestPace = getSecPerPuzzle(latest);
                    if (deltaPct === null || basePace === null || latestPace === null) return null;
                    return {
                      fromNum: first.cycleNumber,
                      toNum: latest.cycleNumber,
                      deltaPct,
                      basePace,
                      latestPace,
                    };
                  };

                  return (
                    <section
                      class="content-box surface-container-low"
                      style={{
                        padding: '15px 16px',
                        gap: '12px',
                        ...(idx() > 2
                          ? {
                              'content-visibility': 'auto',
                              'contain-intrinsic-size': 'auto 164px',
                            }
                          : {}),
                      }}
                    >
                      <div class="flex flex-wrap items-start justify-between gap-3">
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-2">
                            <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                              {set.name}
                            </h4>
                            <Show when={speedSummary()}>
                              {(sp) => (
                                <DuBadge
                                  tone={sp().deltaPct > 0 ? 'success' : 'neutral'}
                                  size="xs"
                                  mono
                                  icon={() => <Zap class="h-3 w-3" aria-hidden="true" />}
                                  title={tr(
                                    `Pace C${sp().fromNum} (${sp().basePace}s/pz) vs C${sp().toNum} (${sp().latestPace}s/pz)`,
                                    `Ritmo C${sp().fromNum} (${sp().basePace}s/ej) vs C${sp().toNum} (${sp().latestPace}s/ej)`
                                  )}
                                >
                                  <Show
                                    when={sp().deltaPct > 0}
                                    fallback={
                                      <DuRollingNumber
                                        value={Math.abs(sp().deltaPct)}
                                        prefix={sp().deltaPct < 0 ? '+' : ''}
                                        suffix={`% vs C${sp().fromNum}`}
                                      />
                                    }
                                  >
                                    <DuRollingNumber
                                      value={sp().deltaPct}
                                      prefix="-"
                                      suffix={`% ${tr('faster', 'más rápido')}`}
                                    />
                                  </Show>
                                </DuBadge>
                              )}
                            </Show>
                          </div>
                          <p class="text-[12px] text-[var(--text-muted)] tabular-nums mt-0.5 m-0">
                            <DuRollingNumber value={set.puzzleIds.length} /> {tr('puzzles', 'puzzles')} ·{' '}
                            {set.minRating}–{set.maxRating} Elo · {set.cycles.length}{' '}
                            {set.cycles.length === 1 ? tr('cycle', 'ciclo') : tr('cycles', 'ciclos')}
                          </p>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                          <DuAsyncButton
                            compact
                            label={
                              set.cycles.some((c) => c.status === 'active')
                                ? tr('Continue cycle', 'Continuar ciclo')
                                : tr('Start next cycle', 'Nuevo ciclo')
                            }
                            loadingLabel={tr('Opening…', 'Abriendo…')}
                            successLabel={tr('Ready', 'Listo')}
                            icon={() => <Play class="h-3.5 w-3.5" aria-hidden="true" />}
                            onAction={() => resumeWoodpecker(set)}
                            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                          />
                          <DuHoldButton
                            compact
                            label={tr('Delete', 'Eliminar')}
                            confirmedLabel={tr('Deleted', 'Eliminado')}
                            icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                            title={tr('Hold to delete set', 'Mantén presionado para eliminar set')}
                            onConfirm={() => {
                              void api
                                .delete(`/api/puzzles/woodpecker/${set.id}`)
                                .then(async () => {
                                  if (disposed) return;
                                  await loadWoodpecker();
                                  showToast(
                                    tr('Woodpecker set deleted.', 'Set Woodpecker eliminado.'),
                                    'info'
                                  );
                                })
                                .catch((err) => {
                                  if (disposed) return;
                                  showToast(
                                    err instanceof Error
                                      ? err.message
                                      : tr('Could not delete Woodpecker set.', 'Error eliminando set.'),
                                    'err'
                                  );
                                });
                            }}
                          />
                        </div>
                      </div>

                      {/* Visual active-cycle progress bar (solved / total) */}
                      <Show when={activeCycle()}>
                        {(cur) => (
                          <div class="space-y-1.5">
                            <div class="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
                              <span class="font-medium text-[var(--text-secondary)]">
                                {tr('Cycle', 'Ciclo')} {cur().cycleNumber} {tr('progress', 'progreso')}
                              </span>
                              <span class="text-[var(--text-primary)] font-semibold">
                                <DuRollingNumber value={activeSolved()} />/{activeTotal()}{' '}
                                <span class="text-[var(--text-muted)] font-normal">
                                  (<DuRollingNumber value={activePct()} suffix="%" />)
                                </span>
                              </span>
                            </div>
                            <div
                              role="progressbar"
                              aria-label={tr(
                                `${set.name} cycle ${cur().cycleNumber} progress`,
                                `Progreso de ${set.name} ciclo ${cur().cycleNumber}`
                              )}
                              aria-valuemin={0}
                              aria-valuemax={activeTotal()}
                              aria-valuenow={activeSolved()}
                              class="h-1.5 w-full overflow-hidden rounded-full"
                              style={{
                                background:
                                  'color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
                              }}
                            >
                              <div
                                class="h-full w-full rounded-full"
                                style={{
                                  background:
                                    cur().status === 'completed' ? 'var(--state-good)' : 'var(--accent)',
                                  transform: `scaleX(${activeRatio().toFixed(4)})`,
                                  'transform-origin': 'left center',
                                  transition:
                                    'transform calc(220ms * var(--motion-scale, 1)) var(--ease-crisp)',
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </Show>

                      <div class="grid grid-cols-1 gap-2 sm:grid-cols-3 tabular-nums">
                        <For each={set.cycles}>
                          {(c, cIdx) => {
                            const solved = () => getCycleSolvedCount(c);
                            const ratio = () =>
                              c.totalPuzzles > 0 ? Math.max(0, Math.min(1, solved() / c.totalPuzzles)) : 0;
                            const accPct = () =>
                              c.solvedCount > 0 ? Math.round((c.correctCount / c.solvedCount) * 100) : 0;
                            const secPerPz = () => getSecPerPuzzle(c);
                            const prevCycle = () => (cIdx() > 0 ? set.cycles[cIdx() - 1] : undefined);
                            const vsPrevPct = () => {
                              const prev = prevCycle();
                              return prev ? computeSpeedDeltaPct(prev, c) : null;
                            };

                            return (
                              <div class="dc-row-card space-y-1.5">
                                <div class="flex items-center justify-between gap-2">
                                  <span class="text-[12px] font-semibold text-[var(--text-primary)]">
                                    {tr('Cycle', 'Ciclo')} {c.cycleNumber}
                                  </span>
                                  <DuBadge
                                    tone={c.status === 'completed' ? 'success' : 'primary'}
                                    size="xs"
                                    dot
                                  >
                                    {c.status === 'completed'
                                      ? tr('Done', 'Listo')
                                      : tr('Active', 'En curso')}
                                  </DuBadge>
                                </div>

                                <div
                                  role="progressbar"
                                  aria-label={tr(
                                    `Cycle ${c.cycleNumber} solved puzzles`,
                                    `Ejercicios resueltos en ciclo ${c.cycleNumber}`
                                  )}
                                  aria-valuemin={0}
                                  aria-valuemax={c.totalPuzzles}
                                  aria-valuenow={solved()}
                                  class="h-1 w-full overflow-hidden rounded-full"
                                  style={{
                                    background:
                                      'color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
                                  }}
                                >
                                  <div
                                    class="h-full w-full rounded-full"
                                    style={{
                                      background:
                                        c.status === 'completed' ? 'var(--state-good)' : 'var(--accent)',
                                      transform: `scaleX(${ratio().toFixed(4)})`,
                                      'transform-origin': 'left center',
                                      transition:
                                        'transform calc(200ms * var(--motion-scale, 1)) var(--ease-crisp)',
                                    }}
                                  />
                                </div>

                                <div class="flex items-center justify-between gap-1 text-[11.5px] text-[var(--text-secondary)]">
                                  <span>
                                    <DuRollingNumber value={solved()} />/{c.totalPuzzles} ·{' '}
                                    <DuRollingNumber value={accPct()} suffix="%" />
                                  </span>
                                  <span class="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                                    <Clock class="h-3 w-3 shrink-0" aria-hidden="true" />
                                    {formatDurationCompact(c.elapsedSeconds)}
                                  </span>
                                </div>

                                <Show when={secPerPz()}>
                                  {(pace) => (
                                    <div class="flex items-center justify-between gap-1 text-[11px] text-[var(--text-muted)]">
                                      <span>
                                        <DuRollingNumber value={pace()} suffix={tr('s/pz', 's/ej')} />
                                      </span>
                                      <Show
                                        when={
                                          vsPrevPct() !== null ? { pct: vsPrevPct() as number } : undefined
                                        }
                                      >
                                        {(delta) => (
                                          <span
                                            class="font-semibold"
                                            style={{
                                              color:
                                                delta().pct > 0
                                                  ? 'var(--state-good)'
                                                  : delta().pct < 0
                                                    ? 'var(--state-warn)'
                                                    : 'var(--text-muted)',
                                            }}
                                          >
                                            <DuRollingNumber
                                              value={Math.abs(delta().pct)}
                                              prefix={delta().pct > 0 ? '-' : delta().pct < 0 ? '+' : ''}
                                              suffix="%"
                                            />
                                          </span>
                                        )}
                                      </Show>
                                    </div>
                                  )}
                                </Show>
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </section>
                  );
                }}
              </For>
            </div>
          </Show>
        </DuSkeletonReveal>
      </div>
    </div>
  );
}
