import type { PuzzleRecord, WoodpeckerSet } from '@escaque/shared';
import { Play, Plus, Trash2 } from 'lucide-solid';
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

          <div class="flex flex-wrap items-center gap-2">
            <DuStepper
              compact
              label={tr('Min', 'Mín.')}
              value={wpMin()}
              min={400}
              max={Math.max(500, wpMax() - 100)}
              step={50}
              unit="Elo"
              onChange={setWpMin}
            />
            <DuStepper
              compact
              label={tr('Max', 'Máx.')}
              value={wpMax()}
              min={Math.min(2900, wpMin() + 100)}
              max={3000}
              step={50}
              unit="Elo"
              onChange={setWpMax}
            />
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
                {(set, idx) => (
                  <section
                    class="content-box surface-container-low"
                    style={{
                      padding: '16px',
                      gap: '12px',
                      ...(idx() > 2
                        ? {
                            'content-visibility': 'auto',
                            'contain-intrinsic-size': 'auto 124px',
                          }
                        : {}),
                    }}
                  >
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="min-w-0">
                        <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                          {set.name}
                        </h4>
                        <p class="text-[12px] text-[var(--text-muted)] tabular-nums mt-0.5 m-0">
                          <DuRollingNumber value={set.puzzleIds.length} /> {tr('puzzles', 'puzzles')} ·{' '}
                          {set.minRating}–{set.maxRating} Elo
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
                            void api.delete(`/api/puzzles/woodpecker/${set.id}`).then(async () => {
                              await loadWoodpecker();
                              showToast(tr('Woodpecker set deleted.', 'Set Woodpecker eliminado.'), 'info');
                            });
                          }}
                        />
                      </div>
                    </div>

                    <div class="grid grid-cols-1 gap-2 sm:grid-cols-3 tabular-nums">
                      <For each={set.cycles}>
                        {(c) => {
                          const pct =
                            c.solvedCount > 0 ? Math.round((c.correctCount / c.solvedCount) * 100) : 0;
                          return (
                            <div class="dc-row-card space-y-1">
                              <div class="flex items-center justify-between gap-2">
                                <span class="text-[12px] font-semibold text-[var(--text-primary)]">
                                  {tr('Cycle', 'Ciclo')} {c.cycleNumber}
                                </span>
                                <DuBadge
                                  tone={c.status === 'completed' ? 'success' : 'primary'}
                                  size="xs"
                                  dot
                                >
                                  {c.status === 'completed' ? tr('Done', 'Listo') : tr('Active', 'En curso')}
                                </DuBadge>
                              </div>
                              <div class="text-[11.5px] text-[var(--text-secondary)]">
                                <DuRollingNumber value={c.currentIndex} />/{c.totalPuzzles} ·{' '}
                                <DuRollingNumber value={pct} suffix="%" /> ·{' '}
                                {Math.round(c.elapsedSeconds / 60)} min
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </section>
                )}
              </For>
            </div>
          </Show>
        </DuSkeletonReveal>
      </div>
    </div>
  );
}
