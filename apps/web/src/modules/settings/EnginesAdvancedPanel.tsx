import type { EngineConfig } from '@escaque/shared';
import {
  Brain,
  Cpu,
  Gauge,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Terminal,
  Trash2,
  User,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuHoldButton,
  DuMagneticSlider,
  DuPrettyChoice,
  DuPrettyDetails,
  DuPrettySelect,
  DuRollingNumber,
  type DuSelectOption,
  DuSkeletonReveal,
  DuStepper,
  triggerErrorShake,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { formatPlayerDisplayName, lang, localeTag, t, tr } from '../../lib/i18n';
import { bloodStatus, loadBloodStatus, profile, showToast, updateProfile } from '../../store/appStore';

type EngineRowItem = EngineConfig & {
  nodesLimit?: number;
  backend?: string;
  weightsPath?: string;
};

interface EnginesResponse {
  engines: EngineRowItem[];
  maia: {
    variant: '5m' | '23m' | '79m';
    loaded: boolean;
    loading: boolean;
    availableVariants?: Array<'5m' | '23m' | '79m'>;
  };
  lc0?: {
    available: boolean;
    backend?: string;
    weightsPath?: string;
  };
  hardware?: {
    cpuModel: string;
    logicalCores: number;
    totalMemoryGb: number;
  };
}

interface LlmStatusResponse {
  configured: boolean;
  reachable: boolean;
  provider: string;
  baseUrl: string;
  model: string;
  availableModels: string[];
}

const HASH_SNAPS = [128, 256, 512, 1024, 2048] as const;
const LC0_NODES_SNAPS = [400, 800, 1600, 3200] as const;
const ELO_SNAPS = [800, 1200, 1600, 2000, 2400] as const;

const LC0_BACKEND_OPTIONS: readonly DuSelectOption<string>[] = [
  { value: 'onnx-dml', label: 'DirectML (ONNX GPU)', meta: 'Windows AMD / NVIDIA / Intel GPU' },
  { value: 'dx12', label: 'DirectX 12', meta: 'Native Windows GPU backend' },
  { value: 'eigen', label: 'Eigen (CPU)', meta: 'Portable CPU fallback' },
  { value: 'blas', label: 'OpenBLAS (CPU)', meta: 'Optimized CPU BLAS' },
  { value: 'cuda-auto', label: 'CUDA Auto', meta: 'NVIDIA CUDA GPUs' },
];

export function EnginesAdvancedPanel() {
  const [data, setData] = createSignal<EnginesResponse | null>(null);
  const [benchResult, setBenchResult] = createSignal<Record<string, string>>({});
  const [switchingMaia, setSwitchingMaia] = createSignal(false);

  const [customName, setCustomName] = createSignal('');
  const [customPath, setCustomPath] = createSignal('');
  let customNameInputEl: HTMLInputElement | undefined;
  let customPathInputEl: HTMLInputElement | undefined;

  const [bloodTestOutput, setBloodTestOutput] = createSignal('');
  const [bloodTesting, setBloodTesting] = createSignal(false);

  const [llmProvider, setLlmProvider] = createSignal<'none' | 'ollama' | 'llamacpp' | 'custom'>('none');
  const [llmBaseUrl, setLlmBaseUrl] = createSignal('http://127.0.0.1:11434');
  const [llmModel, setLlmModel] = createSignal('');
  const [llmStatus, setLlmStatus] = createSignal<LlmStatusResponse | null>(null);

  const [displayName, setDisplayName] = createSignal(profile()?.displayName ?? 'Player');
  const [estimatedElo, setEstimatedElo] = createSignal(profile()?.estimatedElo ?? 1000);
  const [stage, setStage] = createSignal<1 | 2 | 3 | 4>(profile()?.stage ?? 1);
  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');

  const patchTimers = new Map<string, number>();

  onCleanup(() => {
    for (const timer of patchTimers.values()) {
      window.clearTimeout(timer);
    }
    patchTimers.clear();
  });

  const loadEngines = async () => {
    try {
      const res = await api.get<EnginesResponse>('/api/engines');
      setData(res);
    } catch {
      // ignore initial error
    }
  };

  const checkLlmStatus = async (): Promise<boolean> => {
    try {
      const res = await api.get<LlmStatusResponse>('/api/coach/llm-status');
      setLlmStatus(res);
      if (res.model && !llmModel()) setLlmModel(res.model);
      return true;
    } catch {
      setLlmStatus(null);
      return false;
    }
  };

  onMount(() => {
    void loadEngines();
    void loadBloodStatus();
    void checkLlmStatus();
  });

  createEffect(() => {
    const p = profile();
    if (!p) return;
    setDisplayName(p.displayName);
    setEstimatedElo(p.estimatedElo);
    setStage(p.stage);
    setLichessUser(p.lichessUsername);
    setChesscomUser(p.chesscomUsername);
    if ('llmProvider' in p && typeof p.llmProvider === 'string') {
      setLlmProvider(p.llmProvider as 'none' | 'ollama' | 'llamacpp' | 'custom');
    }
    if ('llmBaseUrl' in p && typeof p.llmBaseUrl === 'string' && p.llmBaseUrl) {
      setLlmBaseUrl(p.llmBaseUrl);
    }
    if ('llmModel' in p && typeof p.llmModel === 'string') {
      setLlmModel(p.llmModel);
    }
  });

  const builtinEngines = createMemo(() =>
    (data()?.engines ?? []).filter((e) => e.kind === 'stockfish' || e.kind === 'lc0' || e.kind === 'maia3')
  );
  const customUciEngines = createMemo(() => (data()?.engines ?? []).filter((e) => e.kind === 'uci'));
  const tunableEngines = createMemo(() =>
    (data()?.engines ?? []).filter((e) => e.kind === 'stockfish' || e.kind === 'lc0' || e.kind === 'uci')
  );
  const maxThreads = createMemo(() => Math.max(1, Math.min(8, data()?.hardware?.logicalCores ?? 8)));

  const maiaVariantOptions = createMemo<ReadonlyArray<{ id: '5m' | '23m' | '79m'; label: string }>>(() => [
    { id: '5m', label: '5M' },
    { id: '23m', label: '23M' },
    { id: '79m', label: '79M' },
  ]);

  const llmProviderOptions = createMemo<
    ReadonlyArray<{ id: 'none' | 'ollama' | 'llamacpp' | 'custom'; label: string }>
  >(() => [
    { id: 'none', label: tr('Built-in only', 'Solo integrado') },
    { id: 'ollama', label: 'Ollama' },
    { id: 'llamacpp', label: 'llama.cpp' },
    { id: 'custom', label: 'OpenAI Local' },
  ]);

  const detectedLlmOptions = createMemo<readonly DuSelectOption<string>[]>(() =>
    (llmStatus()?.availableModels ?? []).map((m) => ({ value: m, label: m }))
  );

  const engineTone = (kind: EngineConfig['kind']): DuBadgeTone => {
    if (kind === 'stockfish') return 'sf';
    if (kind === 'lc0') return 'lc0';
    if (kind === 'maia3') return 'maia';
    return 'primary';
  };

  const patchEngineConfig = (
    id: string,
    patch: Partial<Pick<EngineRowItem, 'threads' | 'hashMb' | 'multiPv' | 'nodesLimit' | 'backend'>>,
    debounceMs = 0
  ) => {
    // Optimistically update local engine state so sliders/steppers stay 1:1 responsive
    setData((prev) =>
      prev
        ? {
            ...prev,
            engines: prev.engines.map((e) => (e.id === id ? { ...e, ...patch } : e)),
          }
        : prev
    );

    const key = `${id}:${Object.keys(patch).sort().join(',')}`;
    const existing = patchTimers.get(key);
    if (existing !== undefined) window.clearTimeout(existing);

    const commit = () => {
      patchTimers.delete(key);
      void api.patch(`/api/engines/${id}`, patch).catch(() => {
        void loadEngines();
      });
    };

    if (debounceMs > 0) {
      patchTimers.set(key, window.setTimeout(commit, debounceMs));
    } else {
      commit();
    }
  };

  const runBenchmark = async (id: string): Promise<boolean> => {
    setBenchResult((b) => ({
      ...b,
      [id]: tr('Running benchmark…', 'Ejecutando prueba…'),
    }));
    try {
      const res = await api.post<Record<string, unknown>>(`/api/engines/${id}/benchmark`);
      if (res.nps) {
        const npsK = Math.round(Number(res.nps) / 1000).toLocaleString(localeTag());
        const extra = res.nodes
          ? `${String(res.nodes)} ${tr('nodes', 'nodos')}`
          : `${tr('depth', 'prof.')} ${String(res.depth ?? '-')}`;
        setBenchResult((b) => ({
          ...b,
          [id]: `${npsK} kN/s · ${extra} · ${String(res.elapsedMs)} ms`,
        }));
      } else {
        setBenchResult((b) => ({
          ...b,
          [id]: `${tr('Inference', 'Inferencia')} ${String(res.inferenceMs ?? res.elapsedMs)} ms`,
        }));
      }
      await loadEngines();
      return true;
    } catch (err) {
      setBenchResult((b) => ({
        ...b,
        [id]: err instanceof Error ? err.message : tr('Benchmark failed.', 'Error ejecutando benchmark.'),
      }));
      return false;
    }
  };

  const switchMaiaVariant = async (variant: '5m' | '23m' | '79m') => {
    setSwitchingMaia(true);
    try {
      await api.post('/api/engines/maia/variant', { variant });
      await loadEngines();
      showToast(tr(`Maia-3 switched to ${variant}.`, `Maia-3 cambiado a ${variant}.`), 'ok');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not switch Maia-3 variant.', 'Error cambiando variante Maia-3.'),
        'err'
      );
    } finally {
      setSwitchingMaia(false);
    }
  };

  const addCustomEngine = async (): Promise<boolean> => {
    if (!customName().trim()) {
      triggerErrorShake(customNameInputEl);
      customNameInputEl?.focus();
      return false;
    }
    if (!customPath().trim()) {
      triggerErrorShake(customPathInputEl);
      customPathInputEl?.focus();
      return false;
    }
    try {
      await api.post('/api/engines', {
        name: customName().trim(),
        kind: 'uci',
        binaryPath: customPath().trim(),
      });
      setCustomName('');
      setCustomPath('');
      await loadEngines();
      showToast(tr('Custom UCI engine added.', 'Motor UCI añadido.'), 'ok');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not add engine.', 'No se pudo añadir el motor.'),
        'err'
      );
      return false;
    }
  };

  const runBloodTest = async (cmd: 'notation' | 'inspect-fen' | 'zobrist') => {
    setBloodTesting(true);
    const t0 = performance.now();
    try {
      let out: unknown;
      if (cmd === 'notation') {
        out = await api.post('/api/blood/notation', {
          direction: 'en_to_es',
          moves: ['Nf3', 'Bb5', 'Qxd5+', 'e8=Q#', 'O-O'],
        });
      } else if (cmd === 'inspect-fen') {
        out = await api.post('/api/blood/inspect-fen', {
          fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
        });
      } else {
        out = await api.post('/api/blood/zobrist', {
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        });
      }
      const ms = (performance.now() - t0).toFixed(1);
      setBloodTestOutput(`${cmd} (${ms} ms):\n${JSON.stringify(out, null, 2)}`);
      await loadBloodStatus();
    } catch (err) {
      setBloodTestOutput(
        err instanceof Error
          ? err.message
          : tr('Could not reach Blood Core.', 'Error consultando Blood Core.')
      );
    } finally {
      setBloodTesting(false);
    }
  };

  const saveLlmConfig = async (): Promise<boolean> => {
    try {
      const status = await api.patch<LlmStatusResponse>('/api/coach/llm-config', {
        provider: llmProvider(),
        baseUrl: llmBaseUrl().trim(),
        model: llmModel().trim(),
      });
      setLlmStatus(status);
      showToast(tr('Local LLM settings saved.', 'Configuración del Coach LLM guardada.'), 'ok');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not save LLM settings.', 'Error guardando LLM.'),
        'err'
      );
      return false;
    }
  };

  const saveProfile = async (): Promise<boolean> => {
    const res = await updateProfile({
      displayName: displayName().trim() || 'Player',
      estimatedElo: estimatedElo(),
      stage: stage(),
      lichessUsername: lichessUser().trim(),
      chesscomUsername: chesscomUser().trim(),
    });
    if (res) {
      showToast(tr('Profile saved.', 'Perfil guardado.'), 'ok');
      return true;
    }
    return false;
  };

  return (
    <div class="space-y-3">
      {/* ==================== 1. CLEAN 3-ROW LOCAL ENGINES STATUS HERO CARD ==================== */}
      <section class="content-box surface-container-low" style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <div
          class="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
          style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
        >
          <h2 class="title-small on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
            <Cpu class="h-4 w-4 primary-text" aria-hidden="true" />
            <span>{tr('Local Engines Status', 'Estado de motores locales')}</span>
          </h2>
          <Show when={data()?.hardware}>
            {(hw) => (
              <span class="body-small outline-text inline-flex flex-wrap items-center gap-1.5 tabular-nums">
                <span class="truncate max-w-[220px] sm:max-w-none">{hw().cpuModel}</span>
                <span>·</span>
                <span>
                  <DuRollingNumber value={hw().logicalCores} /> {tr('threads', 'hilos')}
                </span>
                <span>·</span>
                <span>
                  <DuRollingNumber value={hw().totalMemoryGb} suffix=" GB" />
                </span>
              </span>
            )}
          </Show>
        </div>

        <DuSkeletonReveal loading={!data()} variant="list" rows={3}>
          <div>
            <For each={builtinEngines()}>
              {(eng) => (
                <div class="dc-list-row flex-wrap">
                  <div class="flex min-w-0 flex-1 items-center gap-3">
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                          {eng.name}
                        </span>
                        <DuBadge tone={eng.available ? engineTone(eng.kind) : 'warning'} size="xs" dot>
                          {eng.available ? tr('Ready', 'Listo') : tr('Missing', 'Faltante')}
                        </DuBadge>
                        <Show when={eng.backend}>
                          {(b) => (
                            <DuBadge tone="neutral" size="xs" variant="tag" mono>
                              {b()}
                            </DuBadge>
                          )}
                        </Show>
                      </div>
                      <div class="body-small outline-text truncate tabular-nums">
                        {[
                          eng.version,
                          eng.kind === 'stockfish'
                            ? `${eng.threads}T · ${eng.hashMb} MB · MPV ${eng.multiPv}`
                            : eng.kind === 'lc0'
                              ? `${eng.nodesLimit ?? 800}n · MPV ${eng.multiPv}`
                              : tr('Human neural policy', 'Red neuronal humana'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                      <Show when={benchResult()[eng.id]}>
                        <div
                          class="body-small tabular-nums pt-0.5"
                          style={{ color: 'var(--md-sys-color-success)', 'font-weight': '600' }}
                        >
                          {benchResult()[eng.id]}
                        </div>
                      </Show>
                    </div>
                  </div>

                  <div class="flex shrink-0 items-center gap-2">
                    <Show when={eng.kind === 'maia3'}>
                      <DuPrettyChoice
                        compact
                        disabled={switchingMaia()}
                        ariaLabel={tr('Maia-3 model variant', 'Variante de Maia-3')}
                        value={data()?.maia.variant ?? '23m'}
                        onChange={(v) => void switchMaiaVariant(v)}
                        options={maiaVariantOptions()}
                      />
                    </Show>

                    <DuAsyncButton
                      compact
                      disabled={!eng.available}
                      label={tr('Benchmark', 'Probar')}
                      loadingLabel={tr('Testing…', 'Probando…')}
                      successLabel={tr('Done', 'Listo')}
                      icon={() => <Gauge class="h-3.5 w-3.5" aria-hidden="true" />}
                      onAction={() => runBenchmark(eng.id)}
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                    />
                  </div>
                </div>
              )}
            </For>
          </div>
        </DuSkeletonReveal>
      </section>

      {/* ==================== 2. COLLAPSIBLE POWER-USER DRAWERS (ZERO WALL OF FORMS) ==================== */}
      <DuPrettyDetails
        icon={() => <SlidersHorizontal class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
        summary={tr('Engine Tuning & Custom UCI', 'Ajustes de motor y UCI personalizados')}
        badge={customUciEngines().length > 0 ? `+${customUciEngines().length}` : undefined}
      >
        <div class="space-y-3 pt-2">
          <div class="space-y-2.5">
            <For each={tunableEngines()}>
              {(eng) => (
                <div class="dc-row-card space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="label-large on-surface-text truncate">{eng.name}</span>
                        <DuBadge tone={engineTone(eng.kind)} size="xs" variant="tag" mono>
                          {eng.kind.toUpperCase()}
                        </DuBadge>
                      </div>
                      <div class="body-small outline-text truncate">{eng.binaryPath}</div>
                    </div>
                    <Show when={eng.kind === 'uci'}>
                      <DuHoldButton
                        compact
                        label={tr('Hold to remove', 'Mantén para quitar')}
                        confirmedLabel={tr('Removed', 'Eliminado')}
                        icon={() => <Trash2 class="h-3.5 w-3.5" />}
                        onConfirm={() => {
                          void api.delete(`/api/engines/${eng.id}`).then(() => loadEngines());
                        }}
                      />
                    </Show>
                  </div>

                  <Show when={eng.kind === 'lc0'}>
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                      <div class="sm:col-span-5">
                        <DuMagneticSlider
                          label={tr('GPU node limit', 'Límite de nodos GPU')}
                          min={100}
                          max={4000}
                          step={100}
                          snapPoints={LC0_NODES_SNAPS}
                          value={eng.nodesLimit ?? 800}
                          unit={tr('nodes', 'nodos')}
                          accentColor="var(--engine-lc0)"
                          onChange={(v) => patchEngineConfig(eng.id, { nodesLimit: v }, 220)}
                        />
                      </div>
                      <div class="space-y-1 sm:col-span-4">
                        <span class="text-[11.5px] font-medium text-[var(--text-secondary)] block">
                          {tr('Compute backend', 'Backend de cómputo')}
                        </span>
                        <DuPrettySelect
                          compact
                          class="w-full"
                          ariaLabel={tr('Lc0 compute backend', 'Backend de cómputo Lc0')}
                          value={eng.backend ?? 'onnx-dml'}
                          options={LC0_BACKEND_OPTIONS}
                          onChange={(val) => patchEngineConfig(eng.id, { backend: val })}
                        />
                      </div>
                      <div class="sm:col-span-3 flex sm:justify-end">
                        <DuStepper
                          compact
                          label="MultiPV"
                          min={1}
                          max={4}
                          value={eng.multiPv}
                          onChange={(v) => patchEngineConfig(eng.id, { multiPv: v })}
                        />
                      </div>
                    </div>
                  </Show>

                  <Show when={eng.kind === 'stockfish' || eng.kind === 'uci'}>
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
                      <div class="sm:col-span-5">
                        <DuMagneticSlider
                          label={tr('Hash memory', 'Memoria Hash')}
                          min={64}
                          max={2048}
                          step={64}
                          snapPoints={HASH_SNAPS}
                          value={Math.max(64, Math.min(2048, eng.hashMb))}
                          unit="MB"
                          accentColor={eng.kind === 'stockfish' ? 'var(--engine-sf)' : undefined}
                          onChange={(v) => patchEngineConfig(eng.id, { hashMb: v }, 220)}
                        />
                      </div>
                      <div class="flex flex-wrap items-center gap-3 sm:col-span-7 sm:justify-end">
                        <DuStepper
                          compact
                          label={tr('Threads', 'Hilos')}
                          min={1}
                          max={maxThreads()}
                          value={Math.min(maxThreads(), eng.threads)}
                          onChange={(v) => patchEngineConfig(eng.id, { threads: v })}
                        />
                        <DuStepper
                          compact
                          label="MultiPV"
                          min={1}
                          max={5}
                          value={eng.multiPv}
                          onChange={(v) => patchEngineConfig(eng.id, { multiPv: v })}
                        />
                      </div>
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>

          <div class="space-y-2 pt-2.5" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
            <div class="label-large on-surface-text">
              {tr('Add custom UCI engine', 'Añadir motor UCI externo')}
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                ref={customNameInputEl}
                type="text"
                name="custom-engine-name"
                autocomplete="off"
                value={customName()}
                onInput={(e) => setCustomName(e.currentTarget.value)}
                placeholder={tr('Engine name…', 'Nombre del motor…')}
                aria-label={tr('Custom engine name', 'Nombre del motor UCI')}
                class="style-2 sm:col-span-4"
              />
              <input
                ref={customPathInputEl}
                type="text"
                name="custom-engine-path"
                autocomplete="off"
                spellcheck={false}
                value={customPath()}
                onInput={(e) => setCustomPath(e.currentTarget.value)}
                placeholder={tr('Full path to .exe binary…', 'Ruta completa al ejecutable .exe…')}
                aria-label={tr('Custom engine binary path', 'Ruta al binario del motor')}
                class="style-2 sm:col-span-6"
              />
              <DuAsyncButton
                compact
                label={tr('Add', 'Añadir')}
                loadingLabel={tr('Adding…', 'Añadiendo…')}
                successLabel={tr('Added', 'Añadido')}
                icon={() => <Plus class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={addCustomEngine}
                class="style-7 slim rounded primary-container on-primary-container-text sm:col-span-2"
              />
            </div>
          </div>
        </div>
      </DuPrettyDetails>

      <DuPrettyDetails
        icon={() => <User class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
        summary={tr('Profile & Linked Accounts', 'Perfil y cuentas en línea')}
        meta={
          <span class="tabular-nums">
            {formatPlayerDisplayName(displayName(), lang())} · <DuRollingNumber value={estimatedElo()} />
          </span>
        }
      >
        <div class="space-y-3 pt-2">
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div class="du-field-group">
              <label class="du-field-label" for="prof-name">
                {tr('Display name', 'Nombre')}
              </label>
              <input
                id="prof-name"
                type="text"
                autocomplete="name"
                value={displayName()}
                onInput={(e) => setDisplayName(e.currentTarget.value)}
                class="style-2 full-width"
              />
            </div>
            <div class="du-field-group justify-center">
              <DuMagneticSlider
                label={tr('Estimated Elo', 'Elo estimado')}
                min={400}
                max={2800}
                step={50}
                snapPoints={ELO_SNAPS}
                value={estimatedElo()}
                unit="Elo"
                onChange={setEstimatedElo}
              />
            </div>
            <div class="du-field-group sm:col-span-2">
              <span class="du-field-label" id="prof-stage-label">
                {tr('Study stage', 'Etapa de estudio')}
              </span>
              <fieldset
                aria-labelledby="prof-stage-label"
                class="grid grid-cols-2 gap-1.5 pt-1 sm:grid-cols-4"
                style={{ border: 'none', padding: 0, margin: 0 }}
              >
                <For
                  each={[
                    {
                      id: 1 as const,
                      nameEn: 'Stage 1 · Foundations',
                      nameEs: 'Etapa 1 · Base',
                      range: '0–900',
                    },
                    {
                      id: 2 as const,
                      nameEn: 'Stage 2 · Patterns',
                      nameEs: 'Etapa 2 · Patrones',
                      range: '900–1300',
                    },
                    {
                      id: 3 as const,
                      nameEn: 'Stage 3 · Strategy',
                      nameEs: 'Etapa 3 · Estrategia',
                      range: '1300–1700',
                    },
                    {
                      id: 4 as const,
                      nameEn: 'Stage 4 · Mastery',
                      nameEs: 'Etapa 4 · Dominio',
                      range: '1700+',
                    },
                  ]}
                >
                  {(st) => (
                    <button
                      type="button"
                      data-active={stage() === st.id ? 'true' : 'false'}
                      aria-pressed={stage() === st.id ? 'true' : 'false'}
                      onClick={() => setStage(st.id)}
                      class="dc-swatch-card"
                      style={{ padding: '7px 10px', gap: '2px' }}
                    >
                      <span class="label-small on-surface-text truncate">{tr(st.nameEn, st.nameEs)}</span>
                      <span class="text-[11px] outline-text tabular-nums">{st.range}</span>
                    </button>
                  )}
                </For>
              </fieldset>
            </div>
            <div class="du-field-group">
              <label class="du-field-label" for="prof-lichess">
                {tr('Lichess username', 'Usuario Lichess')}
              </label>
              <input
                id="prof-lichess"
                type="text"
                autocomplete="off"
                spellcheck={false}
                value={lichessUser()}
                onInput={(e) => setLichessUser(e.currentTarget.value)}
                placeholder={tr('Optional…', 'Opcional…')}
                class="style-2 full-width"
              />
            </div>
            <div class="du-field-group">
              <label class="du-field-label" for="prof-chesscom">
                {tr('Chess.com username', 'Usuario Chess.com')}
              </label>
              <input
                id="prof-chesscom"
                type="text"
                autocomplete="off"
                spellcheck={false}
                value={chesscomUser()}
                onInput={(e) => setChesscomUser(e.currentTarget.value)}
                placeholder={tr('Optional…', 'Opcional…')}
                class="style-2 full-width"
              />
            </div>
          </div>

          <DuAsyncButton
            compact
            label={tr('Save profile', 'Guardar perfil')}
            loadingLabel={t('common.saving')}
            successLabel={t('common.saved')}
            icon={() => <Save class="h-3.5 w-3.5" />}
            onAction={saveProfile}
            class="style-7 slim rounded primary-container on-primary-container-text"
          />
        </div>
      </DuPrettyDetails>

      <DuPrettyDetails
        icon={() => <Brain class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
        summary={tr('Local LLM Coach (Optional)', 'Coach LLM local (Opcional)')}
        meta={
          <Show when={llmStatus()?.reachable}>
            <DuBadge tone="success" size="xs" dot>
              {tr('Connected', 'Conectado')}
            </DuBadge>
          </Show>
        }
      >
        <div class="space-y-3 pt-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="body-small outline-text" style={{ margin: 0 }}>
              {tr(
                'Deterministic explanations run offline by default. Optionally connect Ollama or llama.cpp.',
                'Las explicaciones deterministas funcionan siempre sin conexión. Conecta Ollama o llama.cpp si deseas comentarios extra.'
              )}
            </p>
            <DuAsyncButton
              compact
              label={tr('Check', 'Probar')}
              loadingLabel={tr('Checking…', 'Probando…')}
              successLabel={tr('Checked', 'Listo')}
              icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={checkLlmStatus}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
            />
          </div>

          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div class="du-field-group sm:col-span-2">
              <span class="du-field-label" id="llm-provider-label">
                {tr('Provider', 'Proveedor')}
              </span>
              <div class="pt-1">
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Local LLM provider', 'Proveedor LLM local')}
                  value={llmProvider()}
                  onChange={(prov) => {
                    setLlmProvider(prov);
                    if (prov === 'ollama') setLlmBaseUrl('http://127.0.0.1:11434');
                    if (prov === 'llamacpp') setLlmBaseUrl('http://127.0.0.1:8080');
                  }}
                  options={llmProviderOptions()}
                />
              </div>
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="llm-model">
                {tr('Model', 'Modelo')}
              </label>
              <Show
                when={detectedLlmOptions().length > 0}
                fallback={
                  <input
                    id="llm-model"
                    type="text"
                    autocomplete="off"
                    spellcheck={false}
                    value={llmModel()}
                    onInput={(e) => setLlmModel(e.currentTarget.value)}
                    placeholder="qwen2.5:7b, llama3.2…"
                    class="style-2 full-width"
                  />
                }
              >
                <div class="space-y-1.5">
                  <DuPrettySelect
                    compact
                    searchable
                    class="w-full"
                    ariaLabel={tr('Detected local models', 'Modelos locales detectados')}
                    placeholder={tr('Choose detected model…', 'Elegir modelo detectado…')}
                    value={llmModel()}
                    options={detectedLlmOptions()}
                    onChange={setLlmModel}
                  />
                  <input
                    id="llm-model"
                    type="text"
                    autocomplete="off"
                    spellcheck={false}
                    value={llmModel()}
                    onInput={(e) => setLlmModel(e.currentTarget.value)}
                    placeholder="qwen2.5:7b, llama3.2…"
                    class="style-2 full-width"
                  />
                </div>
              </Show>
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="llm-url">
                {tr('Local base URL', 'URL base local')}
              </label>
              <input
                id="llm-url"
                type="url"
                autocomplete="off"
                spellcheck={false}
                value={llmBaseUrl()}
                onInput={(e) => setLlmBaseUrl(e.currentTarget.value)}
                class="style-2 full-width"
              />
            </div>
          </div>

          <Show when={llmStatus()}>
            {(st) => (
              <div class="dc-row-card flex flex-wrap items-center justify-between gap-2">
                <span class="body-small on-surface-variant-text">{tr('Connection status', 'Estado')}</span>
                <DuBadge tone={st().reachable ? 'success' : 'neutral'} size="xs" dot>
                  {st().reachable
                    ? tr('Connected locally', 'Conectado localmente')
                    : tr('Not detected at this URL', 'No detectado en esta URL')}
                </DuBadge>
              </div>
            )}
          </Show>

          <DuAsyncButton
            compact
            label={tr('Save LLM settings', 'Guardar configuración LLM')}
            loadingLabel={t('common.saving')}
            successLabel={t('common.saved')}
            icon={() => <Save class="h-3.5 w-3.5" />}
            onAction={saveLlmConfig}
            class="style-7 slim rounded primary-container on-primary-container-text"
          />
        </div>
      </DuPrettyDetails>

      <DuPrettyDetails
        icon={() => <Terminal class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
        summary={tr('System & Blood Core Diagnostics', 'Diagnóstico del sistema y Blood Core')}
      >
        <div class="space-y-3 pt-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="body-small outline-text" style={{ margin: 0 }}>
              {tr(
                'All data stays locally in data/escaque.db (SQLite) and Parquet datasets.',
                'Todos tus datos viven localmente en data/escaque.db (SQLite) y archivos Parquet.'
              )}
            </p>
            <DuAsyncButton
              compact
              label={tr('Refresh', 'Actualizar')}
              loadingLabel={tr('Refreshing…', 'Actualizando…')}
              successLabel={tr('Updated', 'Actualizado')}
              icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={async () => {
                await loadBloodStatus();
                return true;
              }}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
            />
          </div>

          <Show when={bloodStatus()}>
            {(b) => (
              <div class="dc-row-card space-y-2 tabular-nums">
                <div class="simple-container justify-between align-center">
                  <span class="body-small on-surface-variant-text">{tr('Core mode', 'Modo activo')}</span>
                  <DuBadge tone={b().mode === 'blood-native' ? 'success' : 'warning'} size="xs" dot>
                    {b().mode === 'blood-native'
                      ? tr('Native Blood binary', 'Binario nativo Blood')
                      : tr('TypeScript fallback', 'Respaldo TypeScript')}
                  </DuBadge>
                </div>
                <Show when={b().bloodVersion}>
                  <div class="simple-container justify-between align-center">
                    <span class="body-small on-surface-variant-text">Blood</span>
                    <DuBadge tone="neutral" size="xs" variant="tag" mono>
                      v{b().bloodVersion}
                    </DuBadge>
                  </div>
                </Show>
                <div class="simple-container justify-between align-center">
                  <span class="body-small on-surface-variant-text">
                    {tr('Latency / Requests', 'Latencia / Solicitudes')}
                  </span>
                  <span class="label-large on-surface-text inline-flex items-center gap-1.5">
                    <DuRollingNumber value={b().pingMs ?? 0} suffix=" ms" />
                    <span class="outline-text">·</span>
                    <DuRollingNumber value={b().requestsServed ?? 0} />
                  </span>
                </div>
              </div>
            )}
          </Show>

          <div class="simple-container wrap gap-1.5">
            <button
              type="button"
              disabled={bloodTesting()}
              onClick={() => void runBloodTest('notation')}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
            >
              {tr('Test notation', 'Probar notación')}
            </button>
            <button
              type="button"
              disabled={bloodTesting()}
              onClick={() => void runBloodTest('inspect-fen')}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
            >
              {tr('Test inspect-fen', 'Probar inspect-fen')}
            </button>
            <button
              type="button"
              disabled={bloodTesting()}
              onClick={() => void runBloodTest('zobrist')}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
            >
              {tr('Test Zobrist', 'Probar Zobrist')}
            </button>
          </div>

          <Show when={bloodTestOutput()}>
            <pre
              class="dc-row-card max-h-44 overflow-auto body-small on-surface-variant-text"
              style={{ margin: 0 }}
            >
              {bloodTestOutput()}
            </pre>
          </Show>
        </div>
      </DuPrettyDetails>
    </div>
  );
}
