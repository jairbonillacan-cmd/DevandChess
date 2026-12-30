import type { EngineConfig } from '@escaque/shared';
import {
  Brain,
  CheckCircle2,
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
import { createEffect, createMemo, createSignal, For, onMount, Show } from 'solid-js';
import {
  DuAsyncButton,
  DuHoldConfirmButton,
  DuPrettyDetails,
  DuRollingNumber,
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

export function EnginesAdvancedPanel() {
  const [data, setData] = createSignal<EnginesResponse | null>(null);
  const [benchResult, setBenchResult] = createSignal<Record<string, string>>({});
  const [switchingMaia, setSwitchingMaia] = createSignal(false);

  const [customName, setCustomName] = createSignal('');
  const [customPath, setCustomPath] = createSignal('');

  const [bloodTestOutput, setBloodTestOutput] = createSignal('');
  const [bloodTesting, setBloodTesting] = createSignal(false);

  const [llmProvider, setLlmProvider] = createSignal<'none' | 'ollama' | 'llamacpp' | 'custom'>('none');
  const [llmBaseUrl, setLlmBaseUrl] = createSignal('http://127.0.0.1:11434');
  const [llmModel, setLlmModel] = createSignal('');
  const [llmStatus, setLlmStatus] = createSignal<LlmStatusResponse | null>(null);
  const [checkingLlm, setCheckingLlm] = createSignal(false);

  const [displayName, setDisplayName] = createSignal(profile()?.displayName ?? 'Player');
  const [estimatedElo, setEstimatedElo] = createSignal(profile()?.estimatedElo ?? 1000);
  const [stage, setStage] = createSignal<1 | 2 | 3 | 4>(profile()?.stage ?? 1);
  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');

  const loadEngines = async () => {
    try {
      const res = await api.get<EnginesResponse>('/api/engines');
      setData(res);
    } catch {
      // ignore initial error
    }
  };

  const checkLlmStatus = async () => {
    setCheckingLlm(true);
    try {
      const res = await api.get<LlmStatusResponse>('/api/coach/llm-status');
      setLlmStatus(res);
      if (res.model && !llmModel()) setLlmModel(res.model);
    } catch {
      setLlmStatus(null);
    } finally {
      setCheckingLlm(false);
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

  const engineAccent = (kind: EngineConfig['kind']) => {
    if (kind === 'stockfish') return 'var(--engine-sf)';
    if (kind === 'lc0') return 'var(--engine-lc0)';
    if (kind === 'maia3') return 'var(--engine-maia)';
    return 'var(--md-sys-color-primary)';
  };

  const runBenchmark = async (id: string) => {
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
    } catch (err) {
      setBenchResult((b) => ({
        ...b,
        [id]: err instanceof Error ? err.message : tr('Benchmark failed.', 'Error ejecutando benchmark.'),
      }));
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

  const addCustomEngine = async () => {
    if (!customName().trim() || !customPath().trim()) return;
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
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not add engine.', 'No se pudo añadir el motor.'),
        'err'
      );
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
              <span class="body-small outline-text tabular-nums">
                {hw().cpuModel} · {hw().logicalCores} {tr('threads', 'hilos')} · {hw().totalMemoryGb}&nbsp;GB
              </span>
            )}
          </Show>
        </div>

        <div>
          <For each={builtinEngines()}>
            {(eng) => (
              <div class="dc-list-row flex-wrap">
                <div class="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    class="h-2 w-2 rounded-full shrink-0"
                    style={{ background: engineAccent(eng.kind) }}
                    aria-hidden="true"
                  />
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--text-primary)]">
                      <span class="truncate">{eng.name}</span>
                      <Show when={eng.available}>
                        <CheckCircle2
                          class="h-3.5 w-3.5 shrink-0"
                          style={{ color: 'var(--md-sys-color-success)' }}
                          aria-hidden="true"
                        />
                      </Show>
                    </div>
                    <div class="body-small outline-text truncate tabular-nums">
                      {[
                        eng.version,
                        eng.backend,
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
                        class="body-small tabular-nums mt-0.5"
                        style={{ color: 'var(--md-sys-color-success)', 'font-weight': '600' }}
                      >
                        {benchResult()[eng.id]}
                      </div>
                    </Show>
                  </div>
                </div>

                <div class="flex shrink-0 items-center gap-2">
                  <Show when={eng.kind === 'maia3'}>
                    <fieldset
                      class="dc-toggle-group"
                      aria-label={tr('Maia-3 model variant', 'Variante de Maia-3')}
                    >
                      <For each={['5m', '23m', '79m'] as const}>
                        {(v) => (
                          <button
                            type="button"
                            disabled={switchingMaia()}
                            class="dc-toggle-chip uppercase"
                            data-active={(data()?.maia.variant ?? '23m') === v ? 'true' : 'false'}
                            aria-pressed={(data()?.maia.variant ?? '23m') === v ? 'true' : 'false'}
                            onClick={() => void switchMaiaVariant(v)}
                          >
                            {v}
                          </button>
                        )}
                      </For>
                    </fieldset>
                  </Show>

                  <button
                    type="button"
                    onClick={() => void runBenchmark(eng.id)}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                  >
                    <Gauge class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Benchmark', 'Probar')}</span>
                  </button>
                </div>
              </div>
            )}
          </For>
        </div>
      </section>

      {/* ==================== 2. COLLAPSIBLE POWER-USER DRAWERS (ZERO WALL OF FORMS) ==================== */}
      <DuPrettyDetails
        summary={
          <span class="inline-flex items-center gap-2">
            <SlidersHorizontal class="h-4 w-4 primary-text" aria-hidden="true" />
            <span>{tr('Engine Tuning & Custom UCI', 'Ajustes de motor y UCI personalizados')}</span>
            <Show when={customUciEngines().length > 0}>
              <span class="body-small outline-text tabular-nums">+{customUciEngines().length}</span>
            </Show>
          </span>
        }
      >
        <div class="space-y-3 pt-2">
          <div class="space-y-2.5">
            <For each={tunableEngines()}>
              {(eng) => (
                <div class="dc-row-card space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="label-large on-surface-text truncate">{eng.name}</div>
                      <div class="body-small outline-text truncate">{eng.binaryPath}</div>
                    </div>
                    <Show when={eng.kind === 'uci'}>
                      <DuHoldConfirmButton
                        label={tr('Hold to remove', 'Mantén para quitar')}
                        confirmedLabel={tr('Removed', 'Eliminado')}
                        icon={() => <Trash2 class="h-3.5 w-3.5" />}
                        onConfirm={() => {
                          void api.delete(`/api/engines/${eng.id}`).then(() => loadEngines());
                        }}
                        class="py-1 px-2.5 text-xs"
                      />
                    </Show>
                  </div>

                  <Show when={eng.kind === 'lc0'}>
                    <div class="grid max-w-md grid-cols-2 gap-2.5">
                      <div>
                        <label class="du-field-label" for={`eng-${eng.id}-nodes`}>
                          {tr('GPU node limit', 'Límite de nodos GPU')}
                        </label>
                        <input
                          id={`eng-${eng.id}-nodes`}
                          type="number"
                          step={100}
                          min={100}
                          max={4000}
                          value={eng.nodesLimit ?? 800}
                          onBlur={(e) =>
                            void api.patch(`/api/engines/${eng.id}`, {
                              nodesLimit: Number(e.currentTarget.value),
                            })
                          }
                          class="style-2 full-width tabular-nums mt-1"
                        />
                      </div>
                      <div>
                        <label class="du-field-label" for={`eng-${eng.id}-lc0-mpv`}>
                          MultiPV
                        </label>
                        <input
                          id={`eng-${eng.id}-lc0-mpv`}
                          type="number"
                          min={1}
                          max={4}
                          value={eng.multiPv}
                          onBlur={(e) =>
                            void api.patch(`/api/engines/${eng.id}`, {
                              multiPv: Number(e.currentTarget.value),
                            })
                          }
                          class="style-2 full-width tabular-nums mt-1"
                        />
                      </div>
                    </div>
                  </Show>

                  <Show when={eng.kind === 'stockfish' || eng.kind === 'uci'}>
                    <div class="grid max-w-md grid-cols-3 gap-2.5">
                      <div>
                        <label class="du-field-label" for={`eng-${eng.id}-threads`}>
                          {tr('CPU threads', 'Hilos CPU')}
                        </label>
                        <input
                          id={`eng-${eng.id}-threads`}
                          type="number"
                          min={1}
                          max={data()?.hardware?.logicalCores ?? 12}
                          value={eng.threads}
                          onBlur={(e) =>
                            void api.patch(`/api/engines/${eng.id}`, {
                              threads: Number(e.currentTarget.value),
                            })
                          }
                          class="style-2 full-width tabular-nums mt-1"
                        />
                      </div>
                      <div>
                        <label class="du-field-label" for={`eng-${eng.id}-hash`}>
                          Hash (MB)
                        </label>
                        <input
                          id={`eng-${eng.id}-hash`}
                          type="number"
                          step={128}
                          min={64}
                          max={4096}
                          value={eng.hashMb}
                          onBlur={(e) =>
                            void api.patch(`/api/engines/${eng.id}`, {
                              hashMb: Number(e.currentTarget.value),
                            })
                          }
                          class="style-2 full-width tabular-nums mt-1"
                        />
                      </div>
                      <div>
                        <label class="du-field-label" for={`eng-${eng.id}-mpv`}>
                          MultiPV
                        </label>
                        <input
                          id={`eng-${eng.id}-mpv`}
                          type="number"
                          min={1}
                          max={5}
                          value={eng.multiPv}
                          onBlur={(e) =>
                            void api.patch(`/api/engines/${eng.id}`, {
                              multiPv: Number(e.currentTarget.value),
                            })
                          }
                          class="style-2 full-width tabular-nums mt-1"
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
              <button
                type="button"
                onClick={() => void addCustomEngine()}
                class="style-7 slim rounded primary-container on-primary-container-text sm:col-span-2"
              >
                <Plus class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Add', 'Añadir')}</span>
              </button>
            </div>
          </div>
        </div>
      </DuPrettyDetails>

      <DuPrettyDetails
        summary={
          <span class="inline-flex items-center gap-2">
            <User class="h-4 w-4 primary-text" aria-hidden="true" />
            <span>{tr('Profile & Linked Accounts', 'Perfil y cuentas en línea')}</span>
            <span class="body-small outline-text tabular-nums">
              · {formatPlayerDisplayName(displayName(), lang())} ({estimatedElo()})
            </span>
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
            <div class="du-field-group">
              <label class="du-field-label" for="prof-elo">
                {tr('Estimated Elo', 'Elo estimado')}
              </label>
              <input
                id="prof-elo"
                type="number"
                step={50}
                value={estimatedElo()}
                onInput={(e) => setEstimatedElo(Number(e.currentTarget.value))}
                class="style-2 full-width tabular-nums"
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
        summary={
          <span class="inline-flex items-center gap-2">
            <Brain class="h-4 w-4 primary-text" aria-hidden="true" />
            <span>{tr('Local LLM Coach (Optional)', 'Coach LLM local (Opcional)')}</span>
            <Show when={llmStatus()?.reachable}>
              <span class="status-chip" data-tone="success">
                {tr('Connected', 'Conectado')}
              </span>
            </Show>
          </span>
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
            <button
              type="button"
              disabled={checkingLlm()}
              onClick={() => void checkLlmStatus()}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
            >
              <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Check', 'Probar')}</span>
            </button>
          </div>

          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div class="du-field-group sm:col-span-2">
              <span class="du-field-label" id="llm-provider-label">
                {tr('Provider', 'Proveedor')}
              </span>
              <fieldset aria-labelledby="llm-provider-label" class="dc-toggle-group flex-wrap mt-1">
                <For
                  each={[
                    { id: 'none' as const, label: tr('Built-in only', 'Solo integrado') },
                    { id: 'ollama' as const, label: 'Ollama' },
                    { id: 'llamacpp' as const, label: 'llama.cpp' },
                    { id: 'custom' as const, label: tr('OpenAI Local', 'OpenAI Local') },
                  ]}
                >
                  {(prov) => (
                    <button
                      type="button"
                      class="dc-toggle-chip"
                      data-active={llmProvider() === prov.id ? 'true' : 'false'}
                      aria-pressed={llmProvider() === prov.id ? 'true' : 'false'}
                      onClick={() => {
                        setLlmProvider(prov.id);
                        if (prov.id === 'ollama') setLlmBaseUrl('http://127.0.0.1:11434');
                        if (prov.id === 'llamacpp') setLlmBaseUrl('http://127.0.0.1:8080');
                      }}
                    >
                      {prov.label}
                    </button>
                  )}
                </For>
              </fieldset>
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="llm-model">
                {tr('Model', 'Modelo')}
              </label>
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
              <div class="dc-row-card space-y-2">
                <div class="simple-container align-center gap-8 body-small">
                  <span class="on-surface-variant-text">{tr('Status:', 'Estado:')}</span>
                  <span class="status-chip" data-tone={st().reachable ? 'success' : 'primary'}>
                    {st().reachable
                      ? tr('Connected locally', 'Conectado localmente')
                      : tr('Not detected at this URL', 'No detectado en esta URL')}
                  </span>
                </div>
                <Show when={st().availableModels.length > 0}>
                  <div class="simple-container wrap gap-1.5">
                    <For each={st().availableModels.slice(0, 6)}>
                      {(m) => (
                        <button type="button" onClick={() => setLlmModel(m)} class="dc-filter-pill">
                          {m}
                        </button>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            )}
          </Show>

          <DuAsyncButton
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
        summary={
          <span class="inline-flex items-center gap-2">
            <Terminal class="h-4 w-4 primary-text" aria-hidden="true" />
            <span>{tr('System & Blood Core Diagnostics', 'Diagnóstico del sistema y Blood Core')}</span>
          </span>
        }
      >
        <div class="space-y-3 pt-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="body-small outline-text" style={{ margin: 0 }}>
              {tr(
                'All data stays locally in data/escaque.db (SQLite) and Parquet datasets.',
                'Todos tus datos viven localmente en data/escaque.db (SQLite) y archivos Parquet.'
              )}
            </p>
            <button
              type="button"
              onClick={() => void loadBloodStatus()}
              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
            >
              <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Refresh', 'Actualizar')}</span>
            </button>
          </div>

          <Show when={bloodStatus()}>
            {(b) => (
              <div class="dc-row-card space-y-1.5 tabular-nums">
                <div class="simple-container justify-between align-center">
                  <span class="body-small on-surface-variant-text">{tr('Core mode', 'Modo activo')}</span>
                  <span class="status-chip" data-tone={b().mode === 'blood-native' ? 'success' : 'alert'}>
                    {b().mode === 'blood-native'
                      ? tr('Native Blood binary', 'Binario nativo Blood')
                      : tr('TypeScript fallback', 'Respaldo TypeScript')}
                  </span>
                </div>
                <Show when={b().bloodVersion}>
                  <div class="simple-container justify-between align-center">
                    <span class="body-small on-surface-variant-text">Blood</span>
                    <span class="label-large on-surface-text">v{b().bloodVersion}</span>
                  </div>
                </Show>
                <div class="simple-container justify-between align-center">
                  <span class="body-small on-surface-variant-text">
                    {tr('Latency / Requests', 'Latencia / Solicitudes')}
                  </span>
                  <span class="label-large on-surface-text">
                    {b().pingMs ?? 0}&nbsp;ms · <DuRollingNumber value={b().requestsServed ?? 0} />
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
