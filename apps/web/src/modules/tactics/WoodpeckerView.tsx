import type { PuzzleRecord, WoodpeckerSet } from '@escaque/shared';
import { Play, Plus, Trash2 } from 'lucide-solid';
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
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

  const createWoodpeckerSet = async () => {
    if (!wpName().trim()) return;
    try {
      await api.post('/api/puzzles/woodpecker', {
        name: wpName().trim(),
        minRating: wpMin(),
        maxRating: wpMax(),
        count: wpCount(),
      });
      showToast(tr('Woodpecker set created.', 'Set Woodpecker creado.'), 'ok');
      await loadWoodpecker();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not create Woodpecker set.', 'Error creando set.'),
        'err'
      );
    }
  };

  const resumeWoodpecker = async (set: WoodpeckerSet) => {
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
    if (disposed) return;
    const idx = Math.min(activeCycle.currentIndex, Math.max(0, res.puzzles.length - 1));
    props.onStartCycle({
      set,
      cycleId: activeCycle.id,
      elapsedSeconds: activeCycle.elapsedSeconds ?? 0,
      puzzles: res.puzzles,
      index: idx,
    });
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
        <div class="space-y-3">
          <div class="space-y-1.5">
            <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-name">
              {tr('Set name', 'Nombre del set')}
            </label>
            <input
              id="wp-name"
              type="text"
              autocomplete="off"
              value={wpName()}
              onInput={(e) => setWpName(e.currentTarget.value)}
              class="style-2 full-width"
            />
          </div>
          <div class="grid grid-cols-3 gap-2">
            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-count">
                {tr('Count', 'Cantidad')}
              </label>
              <input
                id="wp-count"
                type="number"
                min={10}
                max={300}
                value={wpCount()}
                onInput={(e) => setWpCount(Number(e.currentTarget.value))}
                class="style-2 full-width tabular-nums"
              />
            </div>
            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-min">
                {tr('Min Elo', 'Elo mín.')}
              </label>
              <input
                id="wp-min"
                type="number"
                step={50}
                value={wpMin()}
                onInput={(e) => setWpMin(Number(e.currentTarget.value))}
                class="style-2 full-width tabular-nums"
              />
            </div>
            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-max">
                {tr('Max Elo', 'Elo máx.')}
              </label>
              <input
                id="wp-max"
                type="number"
                step={50}
                value={wpMax()}
                onInput={(e) => setWpMax(Number(e.currentTarget.value))}
                class="style-2 full-width tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void createWoodpeckerSet()}
            class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center"
            style={{ 'min-block-size': '36px' }}
          >
            <Plus class="h-4 w-4" aria-hidden="true" />
            <span>{tr('Create Set & Cycle 1', 'Crear set y Ciclo 1')}</span>
          </button>
        </div>
      </section>

      <div class="space-y-3 lg:col-span-7">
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
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                      {set.name}
                    </h4>
                    <p class="text-[12px] text-[var(--text-muted)] tabular-nums mt-0.5 m-0">
                      {set.puzzleIds.length} {tr('puzzles', 'puzzles')} · {set.minRating}–{set.maxRating} Elo
                    </p>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void resumeWoodpecker(set)}
                      class="style-7 slim rounded primary-container on-primary-container-text"
                    >
                      <Play class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {set.cycles.some((c) => c.status === 'active')
                          ? tr('Continue cycle', 'Continuar ciclo')
                          : tr('Start next cycle', 'Nuevo ciclo')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.delete(`/api/puzzles/woodpecker/${set.id}`);
                        await loadWoodpecker();
                      }}
                      class="dc-tool-btn dc-tool-btn--icon hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)]"
                      title={tr('Delete set', 'Eliminar set')}
                      aria-label={tr('Delete Woodpecker set', 'Eliminar set Woodpecker')}
                    >
                      <Trash2 class="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div class="grid grid-cols-1 gap-2 sm:grid-cols-3 tabular-nums">
                  <For each={set.cycles}>
                    {(c) => {
                      const pct = c.solvedCount > 0 ? Math.round((c.correctCount / c.solvedCount) * 100) : 0;
                      return (
                        <div class="dc-row-card space-y-1">
                          <div class="flex items-center justify-between gap-2">
                            <span class="text-[12px] font-semibold text-[var(--text-primary)]">
                              {tr('Cycle', 'Ciclo')} {c.cycleNumber}
                            </span>
                            <span
                              class="rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium"
                              style={
                                c.status === 'completed'
                                  ? {
                                      background:
                                        'color-mix(in oklab, var(--state-good) 14%, var(--bg-surface))',
                                      color: 'var(--state-good)',
                                    }
                                  : {
                                      background: 'var(--dc-active-bg)',
                                      color: 'var(--text-primary)',
                                    }
                              }
                            >
                              {c.status === 'completed' ? tr('Done', 'Listo') : tr('Active', 'En curso')}
                            </span>
                          </div>
                          <div class="text-[11.5px] text-[var(--text-secondary)]">
                            {c.currentIndex}/{c.totalPuzzles} · {pct}% · {Math.round(c.elapsedSeconds / 60)}{' '}
                            min
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </section>
            )}
          </For>
        </Show>
      </div>
    </div>
  );
}
