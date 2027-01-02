import type { EngineBenchmarkResult, EngineConfig } from '@escaque/shared';
import {
  AlertCircle,
  Brain,
  Check,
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
import { ApiError, api } from '../../lib/api';
import { formatPlayerDisplayName, lang, t, tr } from '../../lib/i18n';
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

interface EngineBenchMetrics {
  kind: EngineConfig['kind'];
  rateValue: number;
  rateUnit: 'kN/s' | 'N/s' | 'pos/s';
  depth: number;
  nodes: number;
  elapsedMs: number;
  avgInferenceMs?: number;
}

interface EngineBenchState {
  status: 'running' | 'done' | 'error';
  runningMs: number;
  metrics?: EngineBenchMetrics;
  error?: string;
}

const HASH_SNAPS = [128, 256, 512, 1024, 2048] as const;
const LC0_NODES_SNAPS = [400, 800, 1600, 3200] as const;
const ELO_SNAPS = [800, 1200, 1600, 2000, 2400] as const;

const NON_BINARY_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.pgn',
  '.fen',
  '.pdf',
  '.json',
  '.yaml',
  '.yml',
  '.zip',
  '.rar',
  '.7z',
  '.png',
  '.jpg',
  '.jpeg',
  '.svg',
  '.webp',
  '.nnue',
  '.pb',
  '.gz',
  '.onnx',
]);

function normalizeBinaryPath(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractBasename(filePath: string): string {
  const normalized = normalizeBinaryPath(filePath);
  if (!normalized) return '';
  const parts = normalized.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

function validateCustomName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return tr(
      'Enter a display name for the engine (e.g. Berserk 13).',
      'Escribe un nombre para el motor (ej. Berserk 13).'
    );
  }
  if (trimmed.length < 2) {
    return tr(
      'Engine name must be at least 2 characters.',
      'El nombre del motor debe tener al menos 2 caracteres.'
    );
  }
  if (trimmed.length > 60) {
    return tr('Engine name must be 60 characters or fewer.', 'El nombre debe tener máximo 60 caracteres.');
  }
  return null;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) < 32) return true;
  }
  return false;
}

function validateCustomPath(raw: string): string | null {
  const normalized = normalizeBinaryPath(raw);
  if (!normalized) {
    return tr(
      'Enter the full path to a local UCI executable.',
      'Escribe la ruta completa al ejecutable UCI local.'
    );
  }
  // Reject control chars or forbidden filename punctuation (allow `:` only as Windows drive letter)
  const withoutDrive = normalized.replace(/^[A-Za-z]:/, '');
  if (hasControlChar(withoutDrive) || /[<>"|?*]/.test(withoutDrive) || withoutDrive.includes(':')) {
    return tr(
      'Path contains invalid filename characters.',
      'La ruta contiene caracteres no válidos para un archivo.'
    );
  }
  if (/[\\/]$/.test(normalized)) {
    return tr(
      'Path points to a folder — include the executable filename at the end.',
      'La ruta apunta a una carpeta; incluye el ejecutable al final.'
    );
  }
  const hasPathStructure =
    /^[A-Za-z]:[\\/].+/.test(normalized) ||
    /^\\\\[^\\]+[\\/].+/.test(normalized) ||
    /^\/.+/.test(normalized) ||
    /[\\/]/.test(normalized);
  if (!hasPathStructure) {
    return tr(
      'Use a full path to the binary (e.g. C:\\Engines\\berserk.exe).',
      'Usa una ruta completa al binario (ej. C:\\Motores\\berserk.exe).'
    );
  }
  const base = extractBasename(normalized);
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx > 0) {
    const ext = base.slice(dotIdx).toLowerCase();
    if (NON_BINARY_EXTENSIONS.has(ext)) {
      return tr(
        'That file is not an executable. Point to the UCI binary (.exe, .cmd, or native binary).',
        'Ese archivo no es ejecutable. Indica el binario UCI (.exe, .cmd o binario nativo).'
      );
    }
  }
  return null;
}

function formatCleanCpuModel(model: string): string {
  return model.replace(/\s+/g, ' ').trim();
}

function engineTone(kind: EngineConfig['kind']): DuBadgeTone {
  if (kind === 'stockfish') return 'sf';
  if (kind === 'lc0') return 'lc0';
  if (kind === 'maia3') return 'maia';
  return 'primary';
}

function engineAccentVar(kind: EngineConfig['kind']): string {
  if (kind === 'stockfish') return 'var(--engine-sf)';
  if (kind === 'lc0') return 'var(--engine-lc0)';
  if (kind === 'maia3') return 'var(--engine-maia)';
  return 'var(--md-sys-color-primary)';
}

function computeBenchMetrics(
  engKind: EngineConfig['kind'],
  res: Partial<EngineBenchmarkResult> & Record<string, unknown>
): EngineBenchMetrics {
  const elapsedMs = Math.max(1, Math.round(Number(res.elapsedMs ?? res.inferenceMs ?? 1)));
  const nodes = Math.max(0, Math.round(Number(res.nodes ?? 0)));
  const depth = Math.max(0, Math.round(Number(res.depth ?? 0)));
  const rawNps = Number(res.nps ?? 0);

  if (engKind === 'maia3') {
    const runs = Math.max(1, nodes || 5);
    const posPerSec = rawNps > 0 ? Math.round(rawNps) : Math.max(1, Math.round((runs / elapsedMs) * 1000));
    const avgInferenceMs = Math.max(1, Math.round(elapsedMs / runs));
    return {
      kind: engKind,
      rateValue: posPerSec,
      rateUnit: 'pos/s',
      depth: 1,
      nodes: runs,
      elapsedMs,
      avgInferenceMs,
    };
  }

  const effectiveNps = rawNps > 0 ? rawNps : nodes > 0 ? (nodes / elapsedMs) * 1000 : 0;
  if (effectiveNps >= 1000) {
    const kns =
      effectiveNps >= 10_000 ? Math.round(effectiveNps / 1000) : Math.round(effectiveNps / 100) / 10;
    return {
      kind: engKind,
      rateValue: kns,
      rateUnit: 'kN/s',
      depth,
      nodes,
      elapsedMs,
    };
  }
  return {
    kind: engKind,
    rateValue: Math.max(0, Math.round(effectiveNps)),
    rateUnit: 'N/s',
    depth,
    nodes,
    elapsedMs,
  };
}

function BenchmarkReadout(props: { engine: EngineRowItem; state: EngineBenchState }) {
  const accent = () => engineAccentVar(props.engine.kind);
  const runningLabel = () => {
    if (props.engine.kind === 'lc0') {
      return tr('Running GPU neural node pass…', 'Midiendo pasada neuronal en GPU…');
    }
    if (props.engine.kind === 'maia3') {
      return tr('Running 5× neural policy passes…', 'Midiendo 5 pasadas neuronales…');
    }
    return tr('Running 14-ply NNUE search…', 'Midiendo búsqueda NNUE (prof. 14)…');
  };

  return (
    <div class="pt-1.5 space-y-1.5" role="status" aria-live="polite">
      <Show when={props.state.metrics}>
        {(m) => (
          <div
            class={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums transition-opacity duration-150 ${
              props.state.status === 'running' ? 'opacity-55' : 'dc-view-enter'
            }`}
          >
            <span
              class="inline-flex items-baseline font-semibold"
              style={{ color: accent(), 'font-family': 'var(--app-mono-font)' }}
            >
              <DuRollingNumber value={m().rateValue} suffix={` ${m().rateUnit}`} />
            </span>
            <span class="outline-text" aria-hidden="true">
              ·
            </span>
            <Show
              when={m().kind === 'maia3'}
              fallback={
                <span class="text-[var(--text-secondary)]">
                  <Show
                    when={m().kind === 'lc0'}
                    fallback={
                      <>
                        {tr('Depth', 'Prof.')} <DuRollingNumber value={m().depth} />
                      </>
                    }
                  >
                    <DuRollingNumber value={m().nodes} suffix={tr(' nodes', ' nodos')} />
                  </Show>
                </span>
              }
            >
              <span class="text-[var(--text-secondary)]">
                <DuRollingNumber value={m().avgInferenceMs ?? m().elapsedMs} suffix=" ms/pos" />
              </span>
            </Show>
            <span class="outline-text" aria-hidden="true">
              ·
            </span>
            <span class="text-[var(--text-muted)]">
              <DuRollingNumber value={m().elapsedMs} suffix=" ms" />
            </span>
          </div>
        )}
      </Show>

      <Show when={props.state.status === 'running'}>
        <div class="space-y-1 max-w-[300px]">
          <div class="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
            <span class="text-[var(--text-secondary)] truncate">{runningLabel()}</span>
            <span class="text-[var(--text-muted)] shrink-0" style={{ 'font-family': 'var(--app-mono-font)' }}>
              {(props.state.runningMs / 1000).toFixed(1)}s
            </span>
          </div>
          <div
            class="h-[3px] w-full overflow-hidden rounded-full"
            style={{ background: 'var(--bg-hover)' }}
            aria-hidden="true"
          >
            <div class="dc-route-bar" style={{ background: accent(), opacity: '0.9' }} />
          </div>
        </div>
      </Show>

      <Show when={props.state.status === 'error' && props.state.error}>
        <div
          class="flex items-start gap-1.5 text-[12px] leading-snug"
          style={{ color: 'var(--md-sys-color-error)' }}
        >
          <AlertCircle class="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{props.state.error}</span>
        </div>
      </Show>
    </div>
  );
}

export function EnginesAdvancedPanel() {
  const [data, setData] = createSignal<EnginesResponse | null>(null);
  const [benchStates, setBenchStates] = createSignal<Record<string, EngineBenchState>>({});
  const [switchingMaia, setSwitchingMaia] = createSignal(false);

  const [customName, setCustomName] = createSignal('');
  const [customPath, setCustomPath] = createSignal('');
  const [nameTouched, setNameTouched] = createSignal(false);
  const [pathTouched, setPathTouched] = createSignal(false);
  const [customSubmitAttempted, setCustomSubmitAttempted] = createSignal(false);
  const [customServerPathError, setCustomServerPathError] = createSignal<string | null>(null);
  const [formAnnounce, setFormAnnounce] = createSignal('');

  let customNameInputEl: HTMLInputElement | undefined;
  let customPathInputEl: HTMLInputElement | undefined;
  let addCustomBtnHost: HTMLDivElement | undefined;

  const [bloodTestOutput, setBloodTestOutput] = createSignal('');
  const [bloodTesting, setBloodTesting] = createSignal(false);

  const [llmProvider, setLlmProvider] = createSignal<'none' | 'ollama' | 'llamacpp' | 'custom'>('none');
  const [llmBaseUrl, setLlmBaseUrl] = createSignal('http://127.0.0.1:11434');
  const [llmUrlError, setLlmUrlError] = createSignal<string | null>(null);
  const [llmModel, setLlmModel] = createSignal('');
  const [llmStatus, setLlmStatus] = createSignal<LlmStatusResponse | null>(null);
  let llmUrlInputEl: HTMLInputElement | undefined;

  const [displayName, setDisplayName] = createSignal(formatPlayerDisplayName(profile()?.displayName, lang()));
  const [estimatedElo, setEstimatedElo] = createSignal(profile()?.estimatedElo ?? 1000);
  const [stage, setStage] = createSignal<1 | 2 | 3 | 4>(profile()?.stage ?? 1);
  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');

  const patchTimers = new Map<string, number>();
  const benchTimers = new Map<string, number>();

  onCleanup(() => {
    for (const timer of patchTimers.values()) {
      window.clearTimeout(timer);
    }
    patchTimers.clear();
    for (const timer of benchTimers.values()) {
      window.clearInterval(timer);
    }
    benchTimers.clear();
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
    setDisplayName(formatPlayerDisplayName(p.displayName, lang()));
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
  const readyBuiltinCount = createMemo(() => builtinEngines().filter((e) => e.available).length);
  const customUciEngines = createMemo(() => (data()?.engines ?? []).filter((e) => e.kind === 'uci'));
  const tunableEngines = createMemo(() =>
    (data()?.engines ?? []).filter((e) => e.kind === 'stockfish' || e.kind === 'lc0' || e.kind === 'uci')
  );
  const primaryStockfish = createMemo(() => (data()?.engines ?? []).find((e) => e.kind === 'stockfish'));
  const maxThreads = createMemo(() => Math.max(1, Math.min(8, data()?.hardware?.logicalCores ?? 8)));

  const lc0BackendOptions = createMemo<readonly DuSelectOption<string>[]>(() => [
    {
      value: 'onnx-dml',
      label: 'DirectML (ONNX GPU)',
      meta: tr('Windows AMD / NVIDIA / Intel GPU', 'GPU Windows AMD / NVIDIA / Intel'),
    },
    {
      value: 'dx12',
      label: 'DirectX 12',
      meta: tr('Native Windows GPU backend', 'Backend nativo GPU en Windows'),
    },
    {
      value: 'eigen',
      label: 'Eigen (CPU)',
      meta: tr('Portable CPU fallback', 'Respaldo portable en CPU'),
    },
    {
      value: 'blas',
      label: 'OpenBLAS (CPU)',
      meta: tr('Optimized CPU BLAS', 'BLAS optimizado en CPU'),
    },
    {
      value: 'cuda-auto',
      label: 'CUDA Auto',
      meta: tr('NVIDIA CUDA GPUs', 'GPUs NVIDIA CUDA'),
    },
  ]);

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

  // Deferred inline validation: only visible after blur (with value) or submit attempt
  const nameValidationError = createMemo(() => {
    if (!customSubmitAttempted() && !(nameTouched() && customName().trim().length > 0)) return null;
    return validateCustomName(customName());
  });

  const pathValidationError = createMemo(() => {
    const serverErr = customServerPathError();
    if (serverErr) return serverErr;
    if (!customSubmitAttempted() && !(pathTouched() && customPath().trim().length > 0)) return null;
    return validateCustomPath(customPath());
  });

  const detectedBinaryFilename = createMemo(() => {
    const raw = customPath().trim();
    if (!raw || pathValidationError()) return '';
    return validateCustomPath(raw) === null ? extractBasename(raw) : '';
  });

  const patchEngineConfig = (
    id: string,
    patch: Partial<Pick<EngineRowItem, 'threads' | 'hashMb' | 'multiPv' | 'nodesLimit' | 'backend'>>,
    debounceMs = 0
  ) => {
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

  const stopBenchTimer = (id: string) => {
    const timer = benchTimers.get(id);
    if (timer !== undefined) {
      window.clearInterval(timer);
      benchTimers.delete(id);
    }
  };

  const runBenchmark = async (eng: EngineRowItem): Promise<boolean> => {
    const id = eng.id;
    const startedAt = performance.now();
    stopBenchTimer(id);

    setBenchStates((prev) => ({
      ...prev,
      [id]: {
        status: 'running',
        runningMs: 0,
        metrics: prev[id]?.metrics,
      },
    }));

    const tick = window.setInterval(() => {
      const elapsed = Math.max(0, Math.round(performance.now() - startedAt));
      setBenchStates((prev) => {
        const cur = prev[id];
        if (cur?.status !== 'running') return prev;
        return { ...prev, [id]: { ...cur, runningMs: elapsed } };
      });
    }, 100);
    benchTimers.set(id, tick);

    try {
      const res = await api.post<Partial<EngineBenchmarkResult> & Record<string, unknown>>(
        `/api/engines/${id}/benchmark`
      );
      stopBenchTimer(id);
      const metrics = computeBenchMetrics(eng.kind, res);
      setBenchStates((prev) => ({
        ...prev,
        [id]: {
          status: 'done',
          runningMs: metrics.elapsedMs,
          metrics,
        },
      }));
      await loadEngines();
      return true;
    } catch (err) {
      stopBenchTimer(id);
      let message = tr('Benchmark failed.', 'Error ejecutando benchmark.');
      if (err instanceof ApiError && err.code === 'ENGINE_UNAVAILABLE') {
        message = tr(`${eng.name} is not available on disk.`, `${eng.name} no está disponible en disco.`);
      } else if (err instanceof Error && err.message) {
        message = err.message;
      }
      setBenchStates((prev) => ({
        ...prev,
        [id]: {
          status: 'error',
          runningMs: Math.round(performance.now() - startedAt),
          metrics: prev[id]?.metrics,
          error: message,
        },
      }));
      return false;
    }
  };

  const switchMaiaVariant = async (variant: '5m' | '23m' | '79m') => {
    setSwitchingMaia(true);
    try {
      await api.post('/api/engines/maia/variant', { variant });
      await loadEngines();
      showToast(
        tr(`Maia-3 switched to ${variant.toUpperCase()}.`, `Maia-3 cambiado a ${variant.toUpperCase()}.`),
        'ok'
      );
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
    setCustomSubmitAttempted(true);
    setNameTouched(true);
    setPathTouched(true);
    setCustomServerPathError(null);

    const nameErr = validateCustomName(customName());
    const pathErr = validateCustomPath(customPath());

    if (nameErr || pathErr) {
      if (nameErr) triggerErrorShake(customNameInputEl);
      if (pathErr) triggerErrorShake(customPathInputEl);
      if (nameErr) {
        customNameInputEl?.focus();
        setFormAnnounce(nameErr);
      } else if (pathErr) {
        customPathInputEl?.focus();
        setFormAnnounce(pathErr);
      }
      return false;
    }

    const cleanName = customName().trim();
    const cleanPath = normalizeBinaryPath(customPath());

    try {
      await api.post('/api/engines', {
        name: cleanName,
        kind: 'uci',
        binaryPath: cleanPath,
      });
      setCustomName('');
      setCustomPath('');
      setNameTouched(false);
      setPathTouched(false);
      setCustomSubmitAttempted(false);
      setCustomServerPathError(null);
      setFormAnnounce('');
      await loadEngines();
      showToast(tr(`Added ${cleanName}.`, `Motor ${cleanName} añadido.`), 'ok');
      return true;
    } catch (err) {
      let msg = tr('Could not add custom UCI engine.', 'No se pudo añadir el motor UCI.');
      if (err instanceof ApiError && err.code === 'BINARY_NOT_FOUND') {
        msg = tr(
          'Executable not found on disk at this path. Verify the file exists.',
          'No se encontró el ejecutable en esta ruta. Verifica que el archivo exista.'
        );
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      }
      setCustomServerPathError(msg);
      setFormAnnounce(msg);
      triggerErrorShake(customPathInputEl);
      customPathInputEl?.focus();
      return false;
    }
  };

  const handleCustomFormSubmit = (e: Event) => {
    e.preventDefault();
    const btn = addCustomBtnHost?.querySelector<HTMLButtonElement>('button');
    if (btn && !btn.disabled) {
      btn.click();
    } else {
      void addCustomEngine();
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
    const trimmedUrl = llmBaseUrl().trim();
    if (llmProvider() !== 'none') {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('protocol');
        }
      } catch {
        const msg = tr(
          'Enter a valid local URL starting with http:// or https://.',
          'Escribe una URL local válida que inicie con http:// o https://.'
        );
        setLlmUrlError(msg);
        triggerErrorShake(llmUrlInputEl);
        llmUrlInputEl?.focus();
        return false;
      }
    }
    setLlmUrlError(null);
    try {
      const status = await api.patch<LlmStatusResponse>('/api/coach/llm-config', {
        provider: llmProvider(),
        baseUrl: trimmedUrl,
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
      displayName: displayName().trim() || formatPlayerDisplayName('', lang()),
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
      {/* ==================== 1. HARDWARE TELEMETRY BANNER + 3-ROW LOCAL ENGINES STUDIO ==================== */}
      <section class="content-box surface-container-low" style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <div
          class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
          style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
        >
          <div class="flex items-center gap-2 min-w-0">
            <Cpu class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />
            <h2 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
              {tr('Local Engines Status', 'Estado de motores locales')}
            </h2>
            <Show when={data()}>
              <DuBadge
                tone={readyBuiltinCount() === builtinEngines().length ? 'success' : 'warning'}
                size="xs"
                dot
                mono
              >
                {readyBuiltinCount()}/{builtinEngines().length}
              </DuBadge>
            </Show>
          </div>

          <Show when={data()?.hardware}>
            {(hw) => {
              const cleanCpu = () => formatCleanCpuModel(hw().cpuModel);
              return (
                <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[var(--text-secondary)] tabular-nums min-w-0">
                  <span class="sr-only">{tr('Local hardware:', 'Hardware local:')}</span>
                  <span
                    class="truncate max-w-[200px] sm:max-w-[280px] text-[var(--text-primary)] font-medium"
                    title={cleanCpu()}
                  >
                    {cleanCpu()}
                  </span>
                  <span class="outline-text" aria-hidden="true">
                    ·
                  </span>
                  <span class="inline-flex items-baseline gap-1 whitespace-nowrap">
                    <span class="font-medium text-[var(--text-primary)]">
                      <DuRollingNumber value={hw().logicalCores} />
                    </span>
                    <span class="text-[var(--text-muted)]">{tr('threads', 'hilos')}</span>
                  </span>
                  <span class="outline-text" aria-hidden="true">
                    ·
                  </span>
                  <span class="inline-flex items-baseline gap-1 whitespace-nowrap">
                    <span class="font-medium text-[var(--text-primary)]">
                      <DuRollingNumber value={hw().totalMemoryGb} suffix=" GB" />
                    </span>
                    <span class="text-[var(--text-muted)]">RAM</span>
                  </span>
                  <Show when={data()?.lc0?.available}>
                    <span class="hidden sm:inline outline-text" aria-hidden="true">
                      ·
                    </span>
                    <DuBadge tone="lc0" size="xs" variant="tag" mono>
                      {data()?.lc0?.backend ?? 'onnx-dml'}
                    </DuBadge>
                  </Show>
                </div>
              );
            }}
          </Show>
        </div>

        <DuSkeletonReveal loading={!data()} variant="list" rows={3}>
          <div>
            <For each={builtinEngines()}>
              {(eng) => {
                const bench = () => benchStates()[eng.id];
                const isRunning = () => bench()?.status === 'running';
                return (
                  <div class="dc-list-row flex-wrap gap-y-2.5">
                    <div class="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        class="mt-1 shrink-0 rounded-full"
                        aria-hidden="true"
                        style={{
                          'inline-size': '3px',
                          'block-size': '28px',
                          background: eng.available ? engineAccentVar(eng.kind) : 'var(--border-strong)',
                          opacity: eng.available ? '0.9' : '0.45',
                        }}
                      />
                      <div class="min-w-0 flex-1 space-y-0.5">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                            {eng.name}
                          </span>
                          <DuBadge
                            tone={eng.available ? engineTone(eng.kind) : 'warning'}
                            size="xs"
                            dot
                            pulse={isRunning()}
                          >
                            {isRunning()
                              ? tr('Benchmarking', 'Midiendo')
                              : eng.available
                                ? tr('Ready', 'Listo')
                                : tr('Missing', 'Faltante')}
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
                              ? `${eng.threads} ${tr('threads', 'hilos')} · ${eng.hashMb} MB · MultiPV ${eng.multiPv}`
                              : eng.kind === 'lc0'
                                ? `${eng.nodesLimit ?? 800} ${tr('nodes', 'nodos')} · MultiPV ${eng.multiPv}`
                                : `${tr('Human neural policy', 'Red neuronal humana')} · ${
                                    data()?.maia.loaded
                                      ? tr('Loaded', 'Cargado')
                                      : tr('On demand', 'Bajo demanda')
                                  }`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        <Show when={bench()}>
                          {(state) => <BenchmarkReadout engine={eng} state={state()} />}
                        </Show>
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-2">
                      <Show when={eng.kind === 'maia3'}>
                        <DuPrettyChoice
                          compact
                          disabled={switchingMaia() || isRunning()}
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
                        loadingLabel={tr('Running…', 'Midiendo…')}
                        successLabel={tr('Done', 'Listo')}
                        icon={() => <Gauge class="h-3.5 w-3.5" aria-hidden="true" />}
                        onAction={() => runBenchmark(eng)}
                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal whitespace-nowrap"
                      />
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </DuSkeletonReveal>
      </section>

      {/* ==================== 2. REFINED COLLAPSIBLE SECTIONS (ZERO CARD SOUP IN DARK + LIGHT) ==================== */}
      <section
        aria-label={tr('Advanced studio settings', 'Ajustes avanzados del estudio')}
        class="space-y-2.5"
      >
        <DuPrettyDetails
          icon={() => <SlidersHorizontal class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
          summary={tr('Engine Tuning & Custom UCI', 'Ajustes de motor y UCI personalizados')}
          meta={
            <Show when={primaryStockfish()}>
              {(sf) => (
                <span class="hidden sm:inline tabular-nums">
                  {sf().threads}T · {sf().hashMb} MB
                </span>
              )}
            </Show>
          }
          badge={customUciEngines().length > 0 ? `+${customUciEngines().length}` : undefined}
        >
          <div class="space-y-4 pt-3" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
            <div>
              <For each={tunableEngines()}>
                {(eng, idx) => {
                  const customBench = () => benchStates()[eng.id];
                  return (
                    <div
                      class="space-y-3"
                      style={{
                        'padding-block-start': idx() > 0 ? '14px' : '0',
                        'margin-block-start': idx() > 0 ? '14px' : '0',
                        'border-block-start': idx() > 0 ? '1px solid var(--border-subtle)' : 'none',
                      }}
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="min-w-0 flex-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <span class="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {eng.name}
                            </span>
                            <DuBadge tone={engineTone(eng.kind)} size="xs" variant="tag" mono>
                              {eng.kind.toUpperCase()}
                            </DuBadge>
                          </div>
                          <div
                            class="body-small outline-text truncate pt-0.5"
                            style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '11.5px' }}
                            title={eng.binaryPath}
                          >
                            {eng.binaryPath}
                          </div>
                          <Show when={eng.kind === 'uci' && customBench()}>
                            {(state) => <BenchmarkReadout engine={eng} state={state()} />}
                          </Show>
                        </div>
                        <Show when={eng.kind === 'uci'}>
                          <div class="flex shrink-0 items-center gap-1.5">
                            <DuAsyncButton
                              compact
                              disabled={!eng.available}
                              label={tr('Benchmark', 'Probar')}
                              loadingLabel={tr('Running…', 'Midiendo…')}
                              successLabel={tr('Done', 'Listo')}
                              icon={() => <Gauge class="h-3.5 w-3.5" aria-hidden="true" />}
                              onAction={() => runBenchmark(eng)}
                              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal whitespace-nowrap"
                            />
                            <DuHoldButton
                              compact
                              label={tr('Hold to remove', 'Mantén para quitar')}
                              confirmedLabel={tr('Removed', 'Eliminado')}
                              icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                              onConfirm={() => {
                                void api.delete(`/api/engines/${eng.id}`).then(() => loadEngines());
                              }}
                            />
                          </div>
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
                              options={lc0BackendOptions()}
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
                  );
                }}
              </For>
            </div>

            <form
              novalidate
              onSubmit={handleCustomFormSubmit}
              class="space-y-2.5 pt-3.5"
              style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
            >
              <div class="space-y-0.5">
                <div class="text-[13px] font-medium text-[var(--text-primary)]">
                  {tr('Add custom UCI engine', 'Añadir motor UCI externo')}
                </div>
                <p id="custom-uci-hint" class="body-small outline-text" style={{ margin: 0 }}>
                  {tr(
                    'Provide a display name and full path to a local UCI binary (.exe, .cmd, or native binary).',
                    'Indica un nombre y la ruta completa a un binario UCI local (.exe, .cmd o binario nativo).'
                  )}
                </p>
              </div>

              <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-start">
                <div class="space-y-1 sm:col-span-4 min-w-0">
                  <label
                    for="custom-engine-name"
                    class="text-[11.5px] font-medium text-[var(--text-secondary)] block"
                  >
                    {tr('Engine name', 'Nombre del motor')}
                  </label>
                  <input
                    id="custom-engine-name"
                    ref={customNameInputEl}
                    type="text"
                    name="custom-engine-name"
                    autocomplete="off"
                    value={customName()}
                    aria-invalid={nameValidationError() ? 'true' : 'false'}
                    aria-describedby={nameValidationError() ? 'custom-engine-name-err' : undefined}
                    onBlur={() => setNameTouched(true)}
                    onInput={(e) => {
                      setCustomName(e.currentTarget.value);
                      if (formAnnounce()) setFormAnnounce('');
                    }}
                    placeholder={tr('e.g. Berserk 13', 'ej. Berserk 13')}
                    class="style-2 w-full min-w-0"
                    style={
                      nameValidationError()
                        ? {
                            'box-shadow': '0 0 0 1.5px var(--md-sys-color-error) inset',
                            background:
                              'color-mix(in oklab, var(--md-sys-color-error) 7%, var(--bg-elevated))',
                          }
                        : undefined
                    }
                  />
                  <Show when={nameValidationError()}>
                    {(err) => (
                      <p
                        id="custom-engine-name-err"
                        class="flex items-start gap-1.5 text-[11.5px] leading-snug pt-0.5"
                        style={{ margin: 0, color: 'var(--md-sys-color-error)' }}
                      >
                        <AlertCircle class="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{err()}</span>
                      </p>
                    )}
                  </Show>
                </div>

                <div class="space-y-1 sm:col-span-6 min-w-0">
                  <div class="flex items-center justify-between gap-2">
                    <label
                      for="custom-engine-path"
                      class="text-[11.5px] font-medium text-[var(--text-secondary)]"
                    >
                      {tr('Binary path', 'Ruta del binario')}
                    </label>
                    <Show when={detectedBinaryFilename()}>
                      {(file) => (
                        <span
                          class="inline-flex items-center gap-1 text-[11px] truncate max-w-[160px]"
                          style={{
                            color: 'var(--md-sys-color-success)',
                            'font-family': 'var(--app-mono-font)',
                          }}
                        >
                          <Check class="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span class="truncate">{file()}</span>
                        </span>
                      )}
                    </Show>
                  </div>
                  <input
                    id="custom-engine-path"
                    ref={customPathInputEl}
                    type="text"
                    name="custom-engine-path"
                    autocomplete="off"
                    spellcheck={false}
                    value={customPath()}
                    aria-invalid={pathValidationError() ? 'true' : 'false'}
                    aria-describedby={
                      pathValidationError() ? 'custom-uci-hint custom-engine-path-err' : 'custom-uci-hint'
                    }
                    onBlur={() => setPathTouched(true)}
                    onInput={(e) => {
                      setCustomPath(e.currentTarget.value);
                      if (customServerPathError()) setCustomServerPathError(null);
                      if (formAnnounce()) setFormAnnounce('');
                    }}
                    placeholder={tr('C:\\Engines\\berserk.exe', 'C:\\Motores\\berserk.exe')}
                    class="style-2 w-full min-w-0"
                    style={
                      pathValidationError()
                        ? {
                            'box-shadow': '0 0 0 1.5px var(--md-sys-color-error) inset',
                            background:
                              'color-mix(in oklab, var(--md-sys-color-error) 7%, var(--bg-elevated))',
                          }
                        : undefined
                    }
                  />
                  <Show when={pathValidationError()}>
                    {(err) => (
                      <p
                        id="custom-engine-path-err"
                        class="flex items-start gap-1.5 text-[11.5px] leading-snug pt-0.5"
                        style={{ margin: 0, color: 'var(--md-sys-color-error)' }}
                      >
                        <AlertCircle class="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{err()}</span>
                      </p>
                    )}
                  </Show>
                </div>

                <div ref={addCustomBtnHost} class="sm:col-span-2 sm:pt-[20px]">
                  <DuAsyncButton
                    compact
                    label={tr('Add', 'Añadir')}
                    loadingLabel={tr('Adding…', 'Añadiendo…')}
                    successLabel={tr('Added', 'Añadido')}
                    icon={() => <Plus class="h-3.5 w-3.5" aria-hidden="true" />}
                    onAction={addCustomEngine}
                    class="style-7 slim rounded primary-container on-primary-container-text w-full justify-center whitespace-nowrap"
                  />
                </div>
              </div>

              <div class="sr-only" aria-live="polite">
                {formAnnounce()}
              </div>
            </form>
          </div>
        </DuPrettyDetails>

        <DuPrettyDetails
          icon={() => <User class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
          summary={tr('Profile & Linked Accounts', 'Perfil y cuentas en línea')}
          meta={
            <span class="hidden sm:inline tabular-nums">
              {formatPlayerDisplayName(displayName(), lang())} · <DuRollingNumber value={estimatedElo()} />
            </span>
          }
        >
          <div class="space-y-3.5 pt-3" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="space-y-1 min-w-0">
                <label class="text-[11.5px] font-medium text-[var(--text-secondary)] block" for="prof-name">
                  {tr('Display name', 'Nombre')}
                </label>
                <input
                  id="prof-name"
                  type="text"
                  autocomplete="name"
                  value={displayName()}
                  onInput={(e) => setDisplayName(e.currentTarget.value)}
                  class="style-2 w-full min-w-0"
                />
              </div>

              <div class="flex flex-col justify-center min-w-0">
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

              <div class="space-y-1.5 sm:col-span-2">
                <span
                  class="text-[11.5px] font-medium text-[var(--text-secondary)] block"
                  id="prof-stage-label"
                >
                  {tr('Study stage', 'Etapa de estudio')}
                </span>
                <fieldset
                  aria-labelledby="prof-stage-label"
                  class="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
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

              <div class="space-y-1 min-w-0">
                <label
                  class="text-[11.5px] font-medium text-[var(--text-secondary)] block"
                  for="prof-lichess"
                >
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
                  class="style-2 w-full min-w-0"
                />
              </div>

              <div class="space-y-1 min-w-0">
                <label
                  class="text-[11.5px] font-medium text-[var(--text-secondary)] block"
                  for="prof-chesscom"
                >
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
                  class="style-2 w-full min-w-0"
                />
              </div>
            </div>

            <div class="pt-1">
              <DuAsyncButton
                compact
                label={tr('Save profile', 'Guardar perfil')}
                loadingLabel={t('common.saving')}
                successLabel={t('common.saved')}
                icon={() => <Save class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={saveProfile}
                class="style-7 slim rounded primary-container on-primary-container-text"
              />
            </div>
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
          <div class="space-y-3.5 pt-3" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
            <p class="body-small outline-text" style={{ margin: 0 }}>
              {tr(
                'Deterministic explanations run offline by default. Optionally connect Ollama or llama.cpp.',
                'Las explicaciones deterministas funcionan siempre sin conexión. Conecta Ollama o llama.cpp si deseas comentarios extra.'
              )}
            </p>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="space-y-1.5 sm:col-span-2">
                <span
                  class="text-[11.5px] font-medium text-[var(--text-secondary)] block"
                  id="llm-provider-label"
                >
                  {tr('Provider', 'Proveedor')}
                </span>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Local LLM provider', 'Proveedor LLM local')}
                  value={llmProvider()}
                  onChange={(prov) => {
                    setLlmProvider(prov);
                    setLlmUrlError(null);
                    if (prov === 'ollama') setLlmBaseUrl('http://127.0.0.1:11434');
                    if (prov === 'llamacpp') setLlmBaseUrl('http://127.0.0.1:8080');
                  }}
                  options={llmProviderOptions()}
                />
              </div>

              <div class="space-y-1 min-w-0">
                <label class="text-[11.5px] font-medium text-[var(--text-secondary)] block" for="llm-model">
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
                      class="style-2 w-full min-w-0"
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
                      class="style-2 w-full min-w-0"
                    />
                  </div>
                </Show>
              </div>

              <div class="space-y-1 min-w-0">
                <label class="text-[11.5px] font-medium text-[var(--text-secondary)] block" for="llm-url">
                  {tr('Local base URL', 'URL base local')}
                </label>
                <input
                  id="llm-url"
                  ref={llmUrlInputEl}
                  type="url"
                  autocomplete="off"
                  spellcheck={false}
                  value={llmBaseUrl()}
                  aria-invalid={llmUrlError() ? 'true' : 'false'}
                  aria-describedby={llmUrlError() ? 'llm-url-err' : undefined}
                  onInput={(e) => {
                    setLlmBaseUrl(e.currentTarget.value);
                    if (llmUrlError()) setLlmUrlError(null);
                  }}
                  class="style-2 w-full min-w-0"
                  style={
                    llmUrlError()
                      ? {
                          'box-shadow': '0 0 0 1.5px var(--md-sys-color-error) inset',
                          background: 'color-mix(in oklab, var(--md-sys-color-error) 7%, var(--bg-elevated))',
                        }
                      : undefined
                  }
                />
                <Show when={llmUrlError()}>
                  {(err) => (
                    <p
                      id="llm-url-err"
                      class="flex items-start gap-1.5 text-[11.5px] leading-snug pt-0.5"
                      style={{ margin: 0, color: 'var(--md-sys-color-error)' }}
                    >
                      <AlertCircle class="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{err()}</span>
                    </p>
                  )}
                </Show>
              </div>
            </div>

            <div
              class="flex flex-wrap items-center justify-between gap-2 pt-3"
              style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
            >
              <div class="flex items-center gap-2">
                <Show when={llmStatus()}>
                  {(st) => (
                    <DuBadge tone={st().reachable ? 'success' : 'neutral'} size="xs" dot>
                      {st().reachable
                        ? tr('Connected locally', 'Conectado localmente')
                        : tr('Not detected at this URL', 'No detectado en esta URL')}
                    </DuBadge>
                  )}
                </Show>
              </div>
              <div class="flex items-center gap-2">
                <DuAsyncButton
                  compact
                  label={tr('Check', 'Probar')}
                  loadingLabel={tr('Checking…', 'Probando…')}
                  successLabel={tr('Checked', 'Listo')}
                  icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
                  onAction={checkLlmStatus}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                />
                <DuAsyncButton
                  compact
                  label={tr('Save LLM settings', 'Guardar configuración LLM')}
                  loadingLabel={t('common.saving')}
                  successLabel={t('common.saved')}
                  icon={() => <Save class="h-3.5 w-3.5" aria-hidden="true" />}
                  onAction={saveLlmConfig}
                  class="style-7 slim rounded primary-container on-primary-container-text"
                />
              </div>
            </div>
          </div>
        </DuPrettyDetails>

        <DuPrettyDetails
          icon={() => <Terminal class="h-4 w-4 primary-text shrink-0" aria-hidden="true" />}
          summary={tr('System & Blood Core Diagnostics', 'Diagnóstico del sistema y Blood Core')}
          meta={
            <Show when={bloodStatus()}>
              {(b) => (
                <span class="hidden sm:inline-flex items-center gap-1.5 tabular-nums">
                  <DuBadge tone={b().mode === 'blood-native' ? 'success' : 'warning'} size="xs" dot>
                    {b().mode === 'blood-native' ? 'Blood' : 'TS'}
                  </DuBadge>
                  <DuRollingNumber value={b().pingMs ?? 0} suffix=" ms" />
                </span>
              )}
            </Show>
          }
        >
          <div class="space-y-3 pt-3" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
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
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
              />
            </div>

            <Show when={bloodStatus()}>
              {(b) => (
                <dl class="tabular-nums" style={{ margin: 0 }}>
                  <div
                    class="flex items-center justify-between gap-3 py-2"
                    style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                  >
                    <dt class="body-small on-surface-variant-text">{tr('Core mode', 'Modo activo')}</dt>
                    <dd style={{ margin: 0 }}>
                      <DuBadge tone={b().mode === 'blood-native' ? 'success' : 'warning'} size="xs" dot>
                        {b().mode === 'blood-native'
                          ? tr('Native Blood binary', 'Binario nativo Blood')
                          : tr('TypeScript fallback', 'Respaldo TypeScript')}
                      </DuBadge>
                    </dd>
                  </div>
                  <Show when={b().bloodVersion}>
                    <div
                      class="flex items-center justify-between gap-3 py-2"
                      style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                    >
                      <dt class="body-small on-surface-variant-text">Blood</dt>
                      <dd style={{ margin: 0 }}>
                        <DuBadge tone="neutral" size="xs" variant="tag" mono>
                          v{b().bloodVersion}
                        </DuBadge>
                      </dd>
                    </div>
                  </Show>
                  <div
                    class="flex items-center justify-between gap-3 py-2"
                    style={{
                      'border-block-start': '1px solid var(--border-subtle)',
                      'border-block-end': '1px solid var(--border-subtle)',
                    }}
                  >
                    <dt class="body-small on-surface-variant-text">
                      {tr('Latency / Requests', 'Latencia / Solicitudes')}
                    </dt>
                    <dd
                      class="text-[12.5px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
                      style={{ margin: 0 }}
                    >
                      <DuRollingNumber value={b().pingMs ?? 0} suffix=" ms" />
                      <span class="outline-text">·</span>
                      <DuRollingNumber value={b().requestsServed ?? 0} />
                    </dd>
                  </div>
                </dl>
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
                class="max-h-44 overflow-auto rounded-lg px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]"
                style={{
                  margin: 0,
                  background: 'var(--bg-elevated)',
                  'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                }}
              >
                {bloodTestOutput()}
              </pre>
            </Show>
          </div>
        </DuPrettyDetails>
      </section>
    </div>
  );
}
