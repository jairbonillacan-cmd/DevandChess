import type { EngineConfig } from '@escaque/shared';
import {
  Brain,
  CheckCircle2,
  Cpu,
  Gauge,
  Grid2x2,
  Layers,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-solid';
import { createEffect, createSignal, For, onMount, Show } from 'solid-js';
import { BoardStudio } from '../../components/board/BoardStudio';
import {
  DuAsyncButton,
  DuHoldConfirmButton,
  DuPrettyChoice,
  DuPrettyTabs,
  DuRollingNumber,
} from '../../components/devand/DevandPrimitives';
import { DuThemeStudio } from '../../components/devand/DuThemeStudio';
import { api } from '../../lib/api';
import { bloodStatus, loadBloodStatus, profile, showToast, updateProfile } from '../../store/appStore';

interface EnginesResponse {
  engines: Array<EngineConfig & { nodesLimit?: number; backend?: string; weightsPath?: string }>;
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

export function SettingsModule() {
  const [sectionTab, setSectionTab] = createSignal<'board' | 'appearance' | 'engines' | 'core' | 'profile'>(
    'board'
  );
  const [data, setData] = createSignal<EnginesResponse | null>(null);
  const [benchResult, setBenchResult] = createSignal<Record<string, string>>({});
  const [switchingMaia, setSwitchingMaia] = createSignal(false);

  // Registro de motor UCI adicional
  const [customName, setCustomName] = createSignal('');
  const [customPath, setCustomPath] = createSignal('');

  // Panel Blood Core interactivo
  const [bloodTestOutput, setBloodTestOutput] = createSignal('');
  const [bloodTesting, setBloodTesting] = createSignal(false);

  // Configuración LLM Coach local
  const [llmProvider, setLlmProvider] = createSignal<'none' | 'ollama' | 'llamacpp' | 'custom'>('none');
  const [llmBaseUrl, setLlmBaseUrl] = createSignal('http://127.0.0.1:11434');
  const [llmModel, setLlmModel] = createSignal('');
  const [llmStatus, setLlmStatus] = createSignal<LlmStatusResponse | null>(null);
  const [checkingLlm, setCheckingLlm] = createSignal(false);

  // Campos de perfil
  const [displayName, setDisplayName] = createSignal(profile()?.displayName ?? 'Jugador');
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

  const runBenchmark = async (id: string) => {
    setBenchResult((b) => ({ ...b, [id]: 'Ejecutando prueba de rendimiento...' }));
    try {
      const res = await api.post<Record<string, unknown>>(`/api/engines/${id}/benchmark`);
      if (res.nps) {
        const npsK = Math.round(Number(res.nps) / 1000).toLocaleString('es-MX');
        const extra = res.nodes ? `${String(res.nodes)} nodos` : `prof. ${String(res.depth ?? '-')}`;
        setBenchResult((b) => ({
          ...b,
          [id]: `${String(res.engineName)} · ${npsK} kN/s (${extra} en ${String(res.elapsedMs)} ms)`,
        }));
      } else {
        setBenchResult((b) => ({
          ...b,
          [id]: `${String(res.engineName)} · Inferencia en ${String(res.inferenceMs ?? res.elapsedMs)} ms`,
        }));
      }
      await loadEngines();
    } catch (err) {
      setBenchResult((b) => ({
        ...b,
        [id]: err instanceof Error ? err.message : 'Error ejecutando benchmark.',
      }));
    }
  };

  const switchMaiaVariant = async (variant: '5m' | '23m' | '79m') => {
    setSwitchingMaia(true);
    try {
      await api.post('/api/engines/maia/variant', { variant });
      await loadEngines();
      showToast(`Maia-3 cambiado a la variante ${variant}.`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error cambiando variante Maia-3.', 'err');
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
      showToast('Motor UCI externo registrado.', 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar el motor.', 'err');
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
      setBloodTestOutput(`Comando ${cmd} (${ms} ms):\n${JSON.stringify(out, null, 2)}`);
      await loadBloodStatus();
    } catch (err) {
      setBloodTestOutput(err instanceof Error ? err.message : 'Error consultando Blood Core.');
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
      showToast('Configuración del Coach LLM guardada.', 'ok');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la configuración LLM.', 'err');
      return false;
    }
  };

  const saveProfile = async (): Promise<boolean> => {
    const res = await updateProfile({
      displayName: displayName().trim() || 'Jugador',
      estimatedElo: estimatedElo(),
      stage: stage(),
      lichessUsername: lichessUser().trim(),
      chesscomUsername: chesscomUser().trim(),
    });
    if (res) {
      showToast('Perfil y cuentas guardados.', 'ok');
      return true;
    }
    return false;
  };

  return (
    <div class="space-y-6">
      <DuPrettyTabs
        size="sm"
        ariaLabel="Categorías de configuración"
        value={sectionTab()}
        onChange={setSectionTab}
        options={[
          {
            id: 'board',
            label: 'Estudio de Tablero y Piezas',
            icon: () => <Grid2x2 class="h-3.5 w-3.5" />,
          },
          {
            id: 'appearance',
            label: 'devand-ui (19 temas y 7 navs)',
            icon: () => <Palette class="h-3.5 w-3.5" />,
          },
          { id: 'engines', label: 'Triple Motor IA', icon: () => <Cpu class="h-3.5 w-3.5" /> },
          { id: 'core', label: 'Blood Core y LLM', icon: () => <Terminal class="h-3.5 w-3.5" /> },
          { id: 'profile', label: 'Perfil y cuentas', icon: () => <Sparkles class="h-3.5 w-3.5" /> },
        ]}
      />

      {/* TAB 1: ESTUDIO DE TABLERO Y PIEZAS (7 SETS SVG OFFLINE × 10 TABLEROS) */}
      <Show when={sectionTab() === 'board'}>
        <BoardStudio />
      </Show>

      {/* TAB 2: ESTUDIO DEVAND-UI 1:1 (19 TEMAS + 7 NAVEGACIONES + MOVIMIENTO) */}
      <Show when={sectionTab() === 'appearance'}>
        <DuThemeStudio />
      </Show>

      {/* TAB 3: GESTOR TRIPLE MOTOR IA LOCAL */}
      <Show when={sectionTab() === 'engines'}>
        <section class="content-box surface-container-low border-radius-24 padding-20 gap-16">
          <div>
            <h2 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
              <Cpu class="h-4 w-4 primary-text" />
              Gestor de Triple Motor Local (Stockfish 19, Lc0 DirectML GPU y Maia-3)
            </h2>
            <Show when={data()?.hardware}>
              {(hw) => (
                <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                  Hardware: {hw().cpuModel} · {hw().logicalCores} hilos lógicos · {hw().totalMemoryGb} GB RAM
                </p>
              )}
            </Show>
          </div>

          <div class="simple-container direction-column gap-12">
            <For each={data()?.engines ?? []}>
              {(eng) => (
                <div class="content-box background border-radius-20 padding-16 gap-12">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div class="simple-container align-center gap-8 title-small on-surface-text">
                        <Show when={eng.kind === 'lc0'}>
                          <Layers class="h-4 w-4" style={{ color: 'var(--engine-lc0)' }} />
                        </Show>
                        <Show when={eng.kind === 'maia3'}>
                          <Sparkles class="h-4 w-4" style={{ color: 'var(--engine-maia)' }} />
                        </Show>
                        <span>{eng.name}</span>
                        <Show when={eng.available}>
                          <CheckCircle2 class="h-4 w-4" style={{ color: 'var(--md-sys-color-success)' }} />
                        </Show>
                      </div>
                      <div class="body-small outline-text break-all mt-0.5">
                        {eng.version ? `${eng.version} · ` : ''}
                        {eng.backend ? `Backend ${eng.backend} · ` : ''}
                        {eng.binaryPath}
                      </div>
                    </div>

                    <div class="simple-container align-center gap-8">
                      <button
                        type="button"
                        onClick={() => void runBenchmark(eng.id)}
                        class="style-7 slim rounded surface-container anim-ripple"
                      >
                        <Gauge class="h-3.5 w-3.5" />
                        <span>Probar rendimiento</span>
                      </button>
                      <Show when={eng.kind === 'uci'}>
                        <DuHoldConfirmButton
                          label="Mantén para quitar"
                          confirmedLabel="Eliminado"
                          icon={() => <Trash2 class="h-3.5 w-3.5" />}
                          onConfirm={() => {
                            void api.delete(`/api/engines/${eng.id}`).then(() => loadEngines());
                          }}
                          class="py-1.5 px-3 text-xs"
                        />
                      </Show>
                    </div>
                  </div>

                  <Show when={eng.kind === 'maia3'}>
                    <div class="simple-container align-center wrap gap-12">
                      <span class="body-small on-surface-variant-text">Variante ONNX Chessformer:</span>
                      <DuPrettyChoice
                        ariaLabel="Variante de red Maia-3"
                        value={data()?.maia.variant ?? '23m'}
                        onChange={(v) =>
                          !switchingMaia() && void switchMaiaVariant(v as '5m' | '23m' | '79m')
                        }
                        options={[
                          { id: '5m', label: '5M Rápido', accent: 'var(--engine-maia)' },
                          { id: '23m', label: '23M Equilibrado', accent: 'var(--engine-maia)' },
                          { id: '79m', label: '79M Máxima', accent: 'var(--engine-maia)' },
                        ]}
                      />
                    </div>
                  </Show>

                  <Show when={eng.kind === 'lc0'}>
                    <div class="grid max-w-md grid-cols-2 gap-3">
                      <div class="du-field-group">
                        <label class="du-field-label" for={`eng-${eng.id}-nodes`}>
                          Límite de nodos GPU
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
                          class="style-2 tabular-nums"
                        />
                      </div>
                      <div class="du-field-group">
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
                          class="style-2 tabular-nums"
                        />
                      </div>
                    </div>
                  </Show>

                  <Show when={eng.kind === 'stockfish' || eng.kind === 'uci'}>
                    <div class="grid max-w-md grid-cols-3 gap-3">
                      <div class="du-field-group">
                        <label class="du-field-label" for={`eng-${eng.id}-threads`}>
                          Hilos CPU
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
                          class="style-2 tabular-nums"
                        />
                      </div>
                      <div class="du-field-group">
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
                          class="style-2 tabular-nums"
                        />
                      </div>
                      <div class="du-field-group">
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
                          class="style-2 tabular-nums"
                        />
                      </div>
                    </div>
                  </Show>

                  <Show when={benchResult()[eng.id]}>
                    <div
                      class="body-small tabular-nums"
                      style={{ color: 'var(--md-sys-color-success)', 'font-weight': '600' }}
                    >
                      {benchResult()[eng.id]}
                    </div>
                  </Show>
                </div>
              )}
            </For>
          </div>

          <div class="content-box background border-radius-20 padding-16 gap-12">
            <div class="title-small on-surface-text">
              Registrar motor UCI adicional (Obsidian, Dragon, Berserk...)
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                value={customName()}
                onInput={(e) => setCustomName(e.currentTarget.value)}
                placeholder="Nombre del motor"
                class="style-2 sm:col-span-4"
              />
              <input
                type="text"
                value={customPath()}
                onInput={(e) => setCustomPath(e.currentTarget.value)}
                placeholder="Ruta absoluta al .exe"
                class="style-2 sm:col-span-6"
              />
              <button
                type="button"
                onClick={() => void addCustomEngine()}
                class="style-7 slim rounded primary-container on-primary-container-text variant-bright sm:col-span-2"
              >
                <Plus class="h-3.5 w-3.5" />
                <span>Añadir</span>
              </button>
            </div>
          </div>
        </section>
      </Show>

      {/* TAB 4: BLOOD SYSTEMS CORE + LOCAL LLM COACH */}
      <Show when={sectionTab() === 'core'}>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section class="content-box surface-container-low border-radius-24 padding-20 gap-16">
            <div class="simple-container justify-between align-center gap-8">
              <h3 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                <Terminal class="h-4 w-4 primary-text" />
                Núcleo de Sistemas Blood (DevandChess Core)
              </h3>
              <button type="button" onClick={() => void loadBloodStatus()} class="style-7 slim rounded clear">
                <RefreshCw class="h-3.5 w-3.5" />
                <span>Actualizar</span>
              </button>
            </div>

            <Show
              when={bloodStatus()}
              fallback={<p class="body-small outline-text">Consultando estado del núcleo Blood...</p>}
            >
              {(b) => (
                <div class="content-box background border-radius-16 padding-16 gap-8 tabular-nums">
                  <div class="simple-container justify-between align-center">
                    <span class="body-small on-surface-variant-text">Modo activo</span>
                    <span class="status-chip" data-tone={b().mode === 'blood-native' ? 'success' : 'alert'}>
                      {b().mode === 'blood-native' ? 'Binario nativo Blood LLVM' : 'Respaldo TypeScript'}
                    </span>
                  </div>
                  <Show when={b().bloodVersion}>
                    <div class="simple-container justify-between align-center">
                      <span class="body-small on-surface-variant-text">Compilador Blood</span>
                      <span class="label-large on-surface-text">v{b().bloodVersion}</span>
                    </div>
                  </Show>
                  <div class="simple-container justify-between align-center">
                    <span class="body-small on-surface-variant-text">Latencia / Solicitudes</span>
                    <span class="label-large on-surface-text">
                      {b().pingMs ?? 0} ms · <DuRollingNumber value={b().requestsServed ?? 0} /> llamadas
                    </span>
                  </div>
                  <Show when={b().binaryPath}>
                    <div class="body-small outline-text truncate">{b().binaryPath}</div>
                  </Show>
                </div>
              )}
            </Show>

            <div class="space-y-3">
              <div class="body-small on-surface-variant-text">Pruebas en vivo contra el demonio NDJSON:</div>
              <div class="simple-container wrap gap-8">
                <button
                  type="button"
                  disabled={bloodTesting()}
                  onClick={() => void runBloodTest('notation')}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  Probar notación ES/EN
                </button>
                <button
                  type="button"
                  disabled={bloodTesting()}
                  onClick={() => void runBloodTest('inspect-fen')}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  Probar inspect-fen
                </button>
                <button
                  type="button"
                  disabled={bloodTesting()}
                  onClick={() => void runBloodTest('zobrist')}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  Probar Zobrist 64-bit
                </button>
              </div>
              <Show when={bloodTestOutput()}>
                <pre class="content-box background border-radius-16 padding-12 max-h-44 overflow-auto body-small on-surface-variant-text">
                  {bloodTestOutput()}
                </pre>
              </Show>
            </div>
          </section>

          <section class="content-box surface-container-low border-radius-24 padding-20 gap-16">
            <div class="simple-container justify-between align-center gap-8">
              <h3 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                <Brain class="h-4 w-4 primary-text" />
                Coach Explicativo LLM Local (Opcional)
              </h3>
              <button
                type="button"
                disabled={checkingLlm()}
                onClick={() => void checkLlmStatus()}
                class="style-7 slim rounded clear"
              >
                <RefreshCw class="h-3.5 w-3.5" />
                <span>Probar conexión</span>
              </button>
            </div>

            <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
              El Coach determinista de Nivel 1 (Blood Core) funciona siempre offline. Opcionalmente puedes
              conectar Ollama o llama.cpp local para explicaciones redactadas a profundidad.
            </p>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="du-field-group">
                <label class="du-field-label" for="llm-provider">
                  Proveedor local
                </label>
                <select
                  id="llm-provider"
                  value={llmProvider()}
                  onChange={(e) => {
                    const val = e.currentTarget.value as 'none' | 'ollama' | 'llamacpp' | 'custom';
                    setLlmProvider(val);
                    if (val === 'ollama') setLlmBaseUrl('http://127.0.0.1:11434');
                    if (val === 'llamacpp') setLlmBaseUrl('http://127.0.0.1:8080');
                  }}
                  class="du-custom-select full-width"
                >
                  <option value="none">Solo Coach Blood (sin LLM)</option>
                  <option value="ollama">Ollama (127.0.0.1:11434)</option>
                  <option value="llamacpp">llama.cpp server (127.0.0.1:8080)</option>
                  <option value="custom">Endpoint OpenAI compatible</option>
                </select>
              </div>

              <div class="du-field-group">
                <label class="du-field-label" for="llm-model">
                  Modelo local
                </label>
                <input
                  id="llm-model"
                  type="text"
                  value={llmModel()}
                  onInput={(e) => setLlmModel(e.currentTarget.value)}
                  placeholder="Ej. qwen2.5:7b o llama3.2"
                  class="style-2 full-width"
                />
              </div>

              <div class="du-field-group sm:col-span-2">
                <label class="du-field-label" for="llm-url">
                  URL base local
                </label>
                <input
                  id="llm-url"
                  type="text"
                  value={llmBaseUrl()}
                  onInput={(e) => setLlmBaseUrl(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
            </div>

            <Show when={llmStatus()}>
              {(st) => (
                <div class="content-box background border-radius-16 padding-12 gap-8">
                  <div class="simple-container align-center gap-8 body-small">
                    <span class="on-surface-variant-text">Estado:</span>
                    <span class="status-chip" data-tone={st().reachable ? 'success' : 'primary'}>
                      {st().reachable ? 'Conectado localmente' : 'No detectado en esta URL'}
                    </span>
                  </div>
                  <Show when={st().availableModels.length > 0}>
                    <div class="simple-container wrap gap-6">
                      <For each={st().availableModels.slice(0, 6)}>
                        {(m) => (
                          <button
                            type="button"
                            onClick={() => setLlmModel(m)}
                            class="style-2 playful"
                            style={{ padding: '4px 10px', 'font-size': '12px' }}
                          >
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
              label="Guardar configuración LLM"
              loadingLabel="Guardando…"
              successLabel="Guardado"
              icon={() => <Save class="h-4 w-4" />}
              onAction={saveLlmConfig}
              class="style-7 rounded primary-container on-primary-container-text variant-bright anim-ripple"
            />
          </section>
        </div>
      </Show>

      {/* TAB 5: PERFIL, CUENTAS Y PRIVACIDAD */}
      <Show when={sectionTab() === 'profile'}>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section class="content-box surface-container-low border-radius-24 padding-20 gap-16">
            <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
              Tu perfil y cuentas
            </h3>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="du-field-group">
                <label class="du-field-label" for="prof-name">
                  Nombre para mostrar
                </label>
                <input
                  id="prof-name"
                  type="text"
                  value={displayName()}
                  onInput={(e) => setDisplayName(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
              <div class="du-field-group">
                <label class="du-field-label" for="prof-elo">
                  ELO estimado de referencia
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
              <div class="du-field-group">
                <label class="du-field-label" for="prof-stage">
                  Etapa activa del currículo
                </label>
                <select
                  id="prof-stage"
                  value={stage()}
                  onChange={(e) => setStage(Number(e.currentTarget.value) as 1 | 2 | 3 | 4)}
                  class="du-custom-select full-width"
                >
                  <option value={1}>Etapa 1 · Fundamentos (0 a 900)</option>
                  <option value={2}>Etapa 2 · Patrones y Finales (900 a 1300)</option>
                  <option value={3}>Etapa 3 · Estrategia y Cálculo (1300 a 1700)</option>
                  <option value={4}>Etapa 4 · Dominio y Torneo (1700+)</option>
                </select>
              </div>
              <div class="du-field-group">
                <label class="du-field-label" for="prof-lichess">
                  Usuario Lichess (opcional)
                </label>
                <input
                  id="prof-lichess"
                  type="text"
                  value={lichessUser()}
                  onInput={(e) => setLichessUser(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
              <div class="du-field-group sm:col-span-2">
                <label class="du-field-label" for="prof-chesscom">
                  Usuario Chess.com (opcional)
                </label>
                <input
                  id="prof-chesscom"
                  type="text"
                  value={chesscomUser()}
                  onInput={(e) => setChesscomUser(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
            </div>

            <DuAsyncButton
              label="Guardar perfil"
              loadingLabel="Guardando…"
              successLabel="Guardado"
              icon={() => <Save class="h-4 w-4" />}
              onAction={saveProfile}
              class="style-7 rounded primary-container on-primary-container-text variant-bright anim-ripple"
            />
          </section>

          <section class="content-box surface-container-low border-radius-24 padding-20 gap-12">
            <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
              Privacidad local y atajos
            </h3>
            <div class="settings-agent-card">
              <div class="title-small on-surface-text">DevandChess · 100% Local-First en tu PC</div>
              <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                Tus datos viven localmente en <code>data/escaque.db</code> (SQLite WAL) y tus 50,000 puzzles +
                3,865 aperturas ECO en DuckDB Parquet. Stockfish 19, Lc0 DirectML, Maia-3 ONNX, ChessTal CNN
                ONNX y el núcleo Blood nativo corren 100% en tu máquina.
              </p>
            </div>
            <div class="settings-agent-card settings-agent-card--outlined">
              <div class="title-small on-surface-text">Atajos principales</div>
              <div class="simple-container direction-column gap-6 body-small on-surface-variant-text">
                <div>
                  <kbd class="cmdk-kbd">Ctrl K</kbd> Ir a cualquier módulo
                </div>
                <div>
                  <kbd class="cmdk-kbd">← / →</kbd> Navegar jugadas en Laboratorio
                </div>
                <div>
                  <kbd class="cmdk-kbd">F</kbd> Voltear tablero · <kbd class="cmdk-kbd">Espacio</kbd> Pausar
                  motor
                </div>
                <div>
                  <kbd class="cmdk-kbd">Ctrl V</kbd> Pegar captura de tablero en Lector PDF (ONNX)
                </div>
              </div>
            </div>
          </section>
        </div>
      </Show>
    </div>
  );
}
