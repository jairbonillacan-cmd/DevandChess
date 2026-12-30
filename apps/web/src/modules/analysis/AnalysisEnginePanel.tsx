import { type EngineEvaluation, formatEvalScore, formatSan, type MaiaPrediction } from '@escaque/shared';
import { Minus, Plus, ShieldAlert } from 'lucide-solid';
import { For, Show } from 'solid-js';
import {
  DuMagneticSlider,
  DuMatrixThinking,
  DuRollingNumber,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { localeTag, tr } from '../../lib/i18n';
import type { EngineMode } from './types';

export interface ThreatSummary {
  loading: boolean;
  available: boolean;
  moveUci: string | null;
  moveSan: string | null;
  scoreCp?: number;
  scoreMate?: number;
}

export interface AnalysisEnginePanelProps {
  engineMode: EngineMode;
  onEngineModeChange: (mode: EngineMode) => void;
  engineEnabled: boolean;
  onEngineEnabledChange: (enabled: boolean) => void;
  sfDepth: number;
  onSfDepthChange: (depth: number) => void;
  multiPv: number;
  onMultiPvChange: (mpv: number) => void;
  lc0Nodes: number;
  onLc0NodesChange: (nodes: number) => void;
  maiaElo: number;
  onMaiaEloChange: (elo: number) => void;
  showLines: boolean;
  onToggleLines: () => void;
  showArrows: boolean;
  onToggleArrows: () => void;
  showEvalBar: boolean;
  onToggleEvalBar: () => void;
  showThreat: boolean;
  onToggleThreat: () => void;
  threat: ThreatSummary | null;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  sfEval: EngineEvaluation | null;
  lc0Eval: EngineEvaluation | null;
  lc0Detail: string;
  maiaPred: MaiaPrediction | null;
  notation: 'en' | 'es';
  onPlayUci: (from: string, to: string, promo?: string) => void;
  onHoverUci?: (uci: string | null) => void;
}

export function AnalysisEnginePanel(props: AnalysisEnginePanelProps) {
  const topSfLine = () => props.sfEval?.lines[0];
  const activeWdl = () => {
    const raw = topSfLine()?.wdl ?? props.lc0Eval?.lines[0]?.wdl;
    if (!raw) return null;
    const total = raw[0] + raw[1] + raw[2];
    if (total <= 0) return null;
    const w = Math.round((raw[0] / total) * 100);
    const l = Math.round((raw[2] / total) * 100);
    const d = Math.max(0, 100 - w - l);
    return { w, d, l };
  };

  return (
    <section class="content-box surface-container-low gap-6" style={{ padding: '10px 14px' }}>
      <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5">
        <fieldset
          class="dc-toggle-group shrink-0"
          aria-label={tr('Select analysis engine', 'Seleccionar motor de análisis')}
        >
          <For
            each={[
              { id: 'stockfish' as const, label: 'SF 19' },
              { id: 'lc0' as const, label: 'Lc0' },
              { id: 'maia3' as const, label: 'Maia' },
              { id: 'triple' as const, label: tr('Triple', 'Triple') },
            ]}
          >
            {(opt) => (
              <button
                type="button"
                class="dc-toggle-chip"
                style={{ padding: '0 7px' }}
                data-active={props.engineMode === opt.id ? 'true' : 'false'}
                aria-pressed={props.engineMode === opt.id ? 'true' : 'false'}
                onClick={() => props.onEngineModeChange(opt.id)}
              >
                {opt.label}
              </button>
            )}
          </For>
        </fieldset>

        <div class="simple-container align-center gap-1.5 shrink-0">
          <Show when={props.engineMode === 'stockfish' || props.engineMode === 'triple'}>
            <select
              value={props.sfDepth}
              aria-label={tr('Stockfish depth', 'Profundidad Stockfish')}
              onChange={(e) => props.onSfDepthChange(Number(e.currentTarget.value))}
              class="du-custom-select"
              style={{
                'min-inline-size': 'auto',
                'min-block-size': '26px',
                padding: '2px 7px',
                'font-size': '11.5px',
              }}
            >
              <For each={[14, 18, 20, 22, 24]}>
                {(d) => <option value={d}>{tr(`D${d}`, `P${d}`)}</option>}
              </For>
            </select>
          </Show>

          <div
            class="inline-flex items-center gap-0.5 rounded-[8px] px-0.5 py-0.5 tabular-nums"
            style={{ background: 'var(--bg-elevated)' }}
            title={tr('MultiPV lines (1–4)', 'Líneas MultiPV (1–4)')}
          >
            <button
              type="button"
              disabled={props.multiPv <= 1}
              onClick={() => props.onMultiPvChange(Math.max(1, props.multiPv - 1))}
              class="dc-tool-btn dc-tool-btn--icon"
              style={{ 'inline-size': '20px', 'block-size': '20px' }}
              aria-label={tr('Fewer lines', 'Menos líneas')}
            >
              <Minus class="h-3 w-3" aria-hidden="true" />
            </button>
            <span class="px-1 text-[11px] font-semibold on-surface-text">
              <DuRollingNumber value={props.multiPv} />
            </span>
            <button
              type="button"
              disabled={props.multiPv >= 4}
              onClick={() => props.onMultiPvChange(Math.min(4, props.multiPv + 1))}
              class="dc-tool-btn dc-tool-btn--icon"
              style={{ 'inline-size': '20px', 'block-size': '20px' }}
              aria-label={tr('More lines', 'Más líneas')}
            >
              <Plus class="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <DuSwitch
            checked={props.engineEnabled}
            onChange={props.onEngineEnabledChange}
            ariaLabel={tr('Toggle local engine analysis', 'Activar o pausar motor local')}
          />
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-1.5">
        <fieldset class="dc-toggle-group" aria-label={tr('Engine overlays', 'Visibilidad del motor')}>
          <button
            type="button"
            data-active={props.showLines ? 'true' : 'false'}
            aria-pressed={props.showLines ? 'true' : 'false'}
            onClick={props.onToggleLines}
            class="dc-toggle-chip"
            style={{ padding: '0 7px' }}
          >
            {tr('Lines', 'Líneas')}
          </button>
          <button
            type="button"
            data-active={props.showArrows ? 'true' : 'false'}
            aria-pressed={props.showArrows ? 'true' : 'false'}
            onClick={props.onToggleArrows}
            class="dc-toggle-chip"
            style={{ padding: '0 7px' }}
          >
            {tr('Arrows', 'Flechas')}
          </button>
          <button
            type="button"
            data-active={props.showEvalBar ? 'true' : 'false'}
            aria-pressed={props.showEvalBar ? 'true' : 'false'}
            onClick={props.onToggleEvalBar}
            class="dc-toggle-chip"
            style={{ padding: '0 7px' }}
          >
            {tr('Eval', 'Eval')}
          </button>
          <button
            type="button"
            data-active={props.showThreat ? 'true' : 'false'}
            aria-pressed={props.showThreat ? 'true' : 'false'}
            onClick={props.onToggleThreat}
            class="dc-toggle-chip"
            style={{ padding: '0 7px' }}
            title={tr('Show opponent threat (X)', 'Mostrar amenaza rival (X)')}
          >
            {tr('Threat', 'Amenaza')}
          </button>
          <button
            type="button"
            data-active={props.showHeatmap ? 'true' : 'false'}
            aria-pressed={props.showHeatmap ? 'true' : 'false'}
            onClick={props.onToggleHeatmap}
            class="dc-toggle-chip"
            style={{ padding: '0 7px' }}
            title={tr('Tactical heatmap & hanging pieces (H)', 'Mapa táctico y piezas colgando (H)')}
          >
            {tr('Heat', 'Táctica')}
          </button>
        </fieldset>

        <Show when={props.engineEnabled && topSfLine()}>
          {(line) => (
            <span
              class="body-small outline-text tabular-nums shrink-0"
              style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '11px' }}
            >
              d{line().depth}
              {line().nps
                ? ` · ${Math.round((line().nps ?? 0) / 1000).toLocaleString(localeTag())} kN/s`
                : ''}
            </span>
          )}
        </Show>
      </div>

      {/* Nibbler-inspired live Stockfish 19 / Lc0 Win-Draw-Loss probability bar */}
      <Show when={props.engineEnabled && activeWdl()}>
        {(wdl) => (
          <div class="space-y-0.5">
            <div
              class="dc-wdl-bar"
              style={{ 'block-size': '13px' }}
              role="img"
              aria-label={tr(
                `Win ${wdl().w}%, Draw ${wdl().d}%, Loss ${wdl().l}%`,
                `Blancas ${wdl().w}%, Tablas ${wdl().d}%, Negras ${wdl().l}%`
              )}
            >
              <Show when={wdl().w > 0}>
                <span class="dc-wdl-bar__w" style={{ 'inline-size': `${wdl().w}%` }}>
                  {wdl().w >= 14 ? `${wdl().w}%` : ''}
                </span>
              </Show>
              <Show when={wdl().d > 0}>
                <span class="dc-wdl-bar__d" style={{ 'inline-size': `${wdl().d}%` }}>
                  {wdl().d >= 14 ? `${wdl().d}%` : ''}
                </span>
              </Show>
              <Show when={wdl().l > 0}>
                <span class="dc-wdl-bar__b" style={{ 'inline-size': `${wdl().l}%` }}>
                  {wdl().l >= 14 ? `${wdl().l}%` : ''}
                </span>
              </Show>
            </div>
          </div>
        )}
      </Show>

      {/* Lichess-style Null-Move Threat Banner */}
      <Show when={props.showThreat}>
        <div
          class="flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-1 text-[11.5px]"
          style={{
            background: 'color-mix(in oklab, var(--state-danger) 10%, var(--bg-elevated))',
            'box-shadow': '0 0 0 1px color-mix(in oklab, var(--state-danger) 28%, transparent) inset',
          }}
        >
          <span class="flex items-center gap-1.5 min-w-0 truncate text-[var(--text-primary)]">
            <ShieldAlert
              class="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--state-danger)' }}
              aria-hidden="true"
            />
            <Show
              when={!props.threat?.loading}
              fallback={
                <span class="text-[var(--text-muted)]">{tr('Checking threat…', 'Analizando amenaza…')}</span>
              }
            >
              <Show
                when={props.threat?.available && props.threat.moveSan}
                fallback={
                  <span class="text-[var(--text-muted)]">
                    {tr('No pass-turn threat (in check)', 'Sin amenaza directa (en jaque)')}
                  </span>
                }
              >
                <span class="truncate">
                  {tr('Threat:', 'Amenaza:')}{' '}
                  <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
                    {formatSan(props.threat!.moveSan!, props.notation)}
                  </strong>
                </span>
              </Show>
            </Show>
          </span>
          <Show
            when={
              props.threat?.available &&
              (props.threat.scoreCp !== undefined || props.threat.scoreMate !== undefined)
            }
          >
            <span
              class="shrink-0 font-semibold tabular-nums"
              style={{ color: 'var(--state-danger)', 'font-family': 'var(--app-mono-font)' }}
            >
              {formatEvalScore(props.threat!.scoreCp, props.threat!.scoreMate)}
            </span>
          </Show>
        </div>
      </Show>

      <Show when={props.showLines}>
        <Show
          when={props.engineEnabled}
          fallback={
            <p class="body-small outline-text pt-1" style={{ margin: 0 }}>
              {tr(
                'Engine paused. Press Space or toggle switch to resume.',
                'Motor pausado. Pulsa Espacio o activa el interruptor.'
              )}
            </p>
          }
        >
          <div class="space-y-2">
            {/* Stockfish 19 — open hairline-divided section */}
            <Show when={props.engineMode === 'stockfish' || props.engineMode === 'triple'}>
              <div class="dc-engine-section space-y-0.5">
                <div class="flex items-center gap-1.5 px-1 pb-0.5">
                  <span
                    class="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ background: 'var(--engine-sf)' }}
                    aria-hidden="true"
                  />
                  <span class="label-small outline-text">Stockfish 19</span>
                </div>
                <Show
                  when={props.sfEval?.lines.length}
                  fallback={
                    <div class="px-1 py-0.5">
                      <DuMatrixThinking
                        label={tr('Evaluating with Stockfish 19…', 'Calculando con Stockfish 19…')}
                      />
                    </div>
                  }
                >
                  <For each={(props.sfEval?.lines ?? []).slice(0, props.multiPv)}>
                    {(line) => (
                      <button
                        type="button"
                        onPointerEnter={() => props.onHoverUci?.(line.pvUci[0] ?? null)}
                        onPointerLeave={() => props.onHoverUci?.(null)}
                        onClick={() => {
                          props.onHoverUci?.(null);
                          const first = line.pvUci[0];
                          if (first && first.length >= 4) {
                            props.onPlayUci(first.slice(0, 2), first.slice(2, 4), first[4]);
                          }
                        }}
                        class="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-[var(--dc-row-hover)]"
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
                      >
                        <span
                          class="w-11 shrink-0 text-right text-[12px] font-semibold tabular-nums"
                          style={{ color: 'var(--engine-sf)', 'font-family': 'var(--app-mono-font)' }}
                        >
                          {formatEvalScore(line.scoreCp, line.scoreMate)}
                        </span>
                        <span class="truncate text-[12px] on-surface-text">
                          {line.pvSan
                            .slice(0, 9)
                            .map((s) => formatSan(s, props.notation))
                            .join(' ')}
                        </span>
                      </button>
                    )}
                  </For>
                </Show>
              </div>
            </Show>

            {/* Lc0 GPU — open hairline-divided section */}
            <Show when={props.engineMode === 'lc0' || props.engineMode === 'triple'}>
              <div class="dc-engine-section space-y-0.5">
                <div class="flex items-center justify-between px-1 pb-0.5">
                  <span class="flex items-center gap-1.5 label-small outline-text">
                    <span
                      class="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ background: 'var(--engine-lc0)' }}
                      aria-hidden="true"
                    />
                    Lc0 GPU
                  </span>
                  <select
                    value={props.lc0Nodes}
                    aria-label={tr('Lc0 GPU nodes', 'Nodos Lc0 GPU')}
                    onChange={(e) => props.onLc0NodesChange(Number(e.currentTarget.value))}
                    class="du-custom-select"
                    style={{
                      'min-inline-size': 'auto',
                      'min-block-size': '22px',
                      padding: '1px 6px',
                      'font-size': '11px',
                    }}
                  >
                    <For each={[400, 800, 1500, 2500]}>{(n) => <option value={n}>{n}n</option>}</For>
                  </select>
                </div>
                <Show
                  when={props.lc0Eval?.lines.length}
                  fallback={
                    <span class="px-1 body-small outline-text">
                      {props.lc0Detail || tr('Evaluating neural network…', 'Evaluando red neuronal…')}
                    </span>
                  }
                >
                  <For each={(props.lc0Eval?.lines ?? []).slice(0, Math.min(2, props.multiPv))}>
                    {(line) => (
                      <button
                        type="button"
                        onPointerEnter={() => props.onHoverUci?.(line.pvUci[0] ?? null)}
                        onPointerLeave={() => props.onHoverUci?.(null)}
                        onClick={() => {
                          props.onHoverUci?.(null);
                          const first = line.pvUci[0];
                          if (first && first.length >= 4) {
                            props.onPlayUci(first.slice(0, 2), first.slice(2, 4), first[4]);
                          }
                        }}
                        class="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-[var(--dc-row-hover)]"
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
                      >
                        <span
                          class="w-11 shrink-0 text-right text-[12px] font-semibold tabular-nums"
                          style={{ color: 'var(--engine-lc0)', 'font-family': 'var(--app-mono-font)' }}
                        >
                          {formatEvalScore(line.scoreCp, line.scoreMate)}
                        </span>
                        <span class="truncate text-[12px] on-surface-text">
                          {line.pvSan
                            .slice(0, 8)
                            .map((s) => formatSan(s, props.notation))
                            .join(' ')}
                        </span>
                      </button>
                    )}
                  </For>
                </Show>
              </div>
            </Show>

            {/* Maia-3 Human Radar — open hairline-divided section */}
            <Show when={props.engineMode === 'maia3' || props.engineMode === 'triple'}>
              <div class="dc-engine-section space-y-1.5">
                <div class="flex items-center justify-between px-1">
                  <span class="flex items-center gap-1.5 label-small outline-text">
                    <span
                      class="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ background: 'var(--engine-maia)' }}
                      aria-hidden="true"
                    />
                    {tr('Maia-3 Human Radar', 'Radar humano Maia-3')}
                  </span>
                  <span
                    class="text-[11px] font-semibold tabular-nums"
                    style={{ color: 'var(--engine-maia)', 'font-family': 'var(--app-mono-font)' }}
                  >
                    Elo <DuRollingNumber value={props.maiaElo} />
                  </span>
                </div>

                <Show when={props.engineMode === 'maia3'}>
                  <div class="px-1">
                    <DuMagneticSlider
                      min={600}
                      max={2600}
                      step={100}
                      value={props.maiaElo}
                      onChange={props.onMaiaEloChange}
                      accentColor="var(--engine-maia)"
                    />
                  </div>
                </Show>

                <Show
                  when={props.maiaPred?.candidates.length}
                  fallback={
                    <span class="px-1 body-small outline-text">
                      {tr('Predicting human moves…', 'Calculando jugadas humanas…')}
                    </span>
                  }
                >
                  <div class="grid grid-cols-2 gap-1.5">
                    <For each={(props.maiaPred?.candidates ?? []).slice(0, 4)}>
                      {(c) => {
                        const pct = Math.round(c.probability * 100);
                        return (
                          <button
                            type="button"
                            onClick={() => props.onPlayUci(c.uci.slice(0, 2), c.uci.slice(2, 4), c.uci[4])}
                            class="relative flex w-full items-center justify-between overflow-hidden rounded-[7px] px-2 py-1 text-left transition-colors hover:bg-[var(--bg-hover)]"
                            style={{
                              border: 'none',
                              background: 'var(--bg-elevated)',
                              cursor: 'pointer',
                            }}
                          >
                            <span
                              class="pointer-events-none absolute inset-y-0 left-0"
                              style={{
                                width: `${Math.min(100, pct)}%`,
                                background: 'color-mix(in oklab, var(--engine-maia) 15%, transparent)',
                              }}
                              aria-hidden="true"
                            />
                            <span class="relative z-10 text-[12px] font-medium on-surface-text">
                              {formatSan(c.san, props.notation)}
                            </span>
                            <span
                              class="relative z-10 text-[11px] outline-text tabular-nums"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {pct}%
                            </span>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      </Show>
    </section>
  );
}
