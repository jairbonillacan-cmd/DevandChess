import { type EngineEvaluation, formatEvalScore, formatSan, type MaiaPrediction } from '@escaque/shared';
import { ShieldAlert } from 'lucide-solid';
import { createMemo, For, Show } from 'solid-js';
import {
  DuBadge,
  DuMagneticSlider,
  DuPrettySelect,
  DuRollingNumber,
  DuSkeletonReveal,
  DuStepper,
  DuSwitch,
  DuTooltip,
} from '../../components/devand/DevandPrimitives';
import { localeTag, tr } from '../../lib/i18n';
import type { EngineMode } from './types';

const SF_DEPTHS = [14, 18, 20, 22, 24] as const;
const LC0_NODES = [400, 800, 1500, 2500] as const;
const MAIA_ELOS = [1100, 1300, 1500, 1700, 1900, 2100, 2300, 2500] as const;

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

  const sfDepthOptions = createMemo(() =>
    SF_DEPTHS.map((d) => ({
      value: String(d),
      label: tr(`D${d}`, `P${d}`),
      meta: tr(`Depth ${d}`, `Prof. ${d}`),
    }))
  );

  const lc0NodeOptions = createMemo(() =>
    LC0_NODES.map((n) => ({
      value: String(n),
      label: `${n}n`,
      meta: `${n.toLocaleString(localeTag())} ${tr('nodes', 'nodos')}`,
    }))
  );

  const maiaEloOptions = createMemo(() => {
    const set = new Set<number>(MAIA_ELOS);
    set.add(props.maiaElo);
    return Array.from(set)
      .sort((a, b) => a - b)
      .map((elo) => ({
        value: String(elo),
        label: `${elo}`,
        meta: tr(`Human ~${elo} Elo`, `Humano ~${elo} Elo`),
      }));
  });

  const lc0HasError = () => {
    const detail = props.lc0Detail.trim().toLowerCase();
    return Boolean(
      detail && (detail.includes('unavail') || detail.includes('no disponible') || detail.includes('error'))
    );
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
            <DuPrettySelect
              compact
              align="end"
              ariaLabel={tr('Stockfish depth', 'Profundidad Stockfish')}
              value={String(props.sfDepth)}
              onChange={(v) => props.onSfDepthChange(Number(v))}
              options={sfDepthOptions()}
            />
          </Show>

          <DuStepper
            compact
            value={props.multiPv}
            min={1}
            max={4}
            onChange={props.onMultiPvChange}
            ariaLabel={tr('MultiPV lines (1–4)', 'Líneas MultiPV (1–4)')}
          />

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
          <DuTooltip text={tr('Show opponent threat (X)', 'Mostrar amenaza rival (X)')}>
            {(hintId) => (
              <button
                type="button"
                {...({ interestfor: hintId } as Record<string, string>)}
                data-active={props.showThreat ? 'true' : 'false'}
                aria-pressed={props.showThreat ? 'true' : 'false'}
                onClick={props.onToggleThreat}
                class="dc-toggle-chip"
                style={{ padding: '0 7px' }}
              >
                {tr('Threat', 'Amenaza')}
              </button>
            )}
          </DuTooltip>
          <DuTooltip text={tr('Tactical heatmap & hanging pieces (H)', 'Mapa táctico y piezas colgando (H)')}>
            {(hintId) => (
              <button
                type="button"
                {...({ interestfor: hintId } as Record<string, string>)}
                data-active={props.showHeatmap ? 'true' : 'false'}
                aria-pressed={props.showHeatmap ? 'true' : 'false'}
                onClick={props.onToggleHeatmap}
                class="dc-toggle-chip"
                style={{ padding: '0 7px' }}
              >
                {tr('Heat', 'Táctica')}
              </button>
            )}
          </DuTooltip>
        </fieldset>

        <Show when={props.engineEnabled && topSfLine()}>
          {(line) => (
            <span
              class="body-small outline-text tabular-nums shrink-0"
              style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '11px' }}
            >
              <DuRollingNumber value={line().depth} prefix="d" />
              {line().nps
                ? ` · ${Math.round((line().nps ?? 0) / 1000).toLocaleString(localeTag())} kN/s`
                : ''}
            </span>
          )}
        </Show>
      </div>

      {/* Live Stockfish 19 / Lc0 Win-Draw-Loss probability bar */}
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
          class="dc-view-enter flex items-center justify-between gap-2 rounded-[8px] px-2.5 py-1 text-[11.5px]"
          style={{
            background: 'color-mix(in oklab, var(--state-danger) 10%, var(--bg-elevated))',
            'box-shadow': '0 0 0 1px color-mix(in oklab, var(--state-danger) 28%, transparent) inset',
          }}
        >
          <span class="flex items-center gap-1.5 min-w-0 flex-1 text-[var(--text-primary)]">
            <ShieldAlert
              class="h-3.5 w-3.5 shrink-0"
              style={{ color: 'var(--state-danger)' }}
              aria-hidden="true"
            />
            <Show
              when={!props.threat?.loading}
              fallback={
                <DuSkeletonReveal
                  variant="bar"
                  height="13px"
                  class="flex-1 max-w-[160px]"
                  ariaLabel={tr('Checking threat…', 'Analizando amenaza…')}
                />
              }
            >
              <Show
                when={props.threat?.available && props.threat.moveSan}
                fallback={
                  <span class="truncate text-[var(--text-muted)]">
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
            <DuBadge tone="danger" size="xs" mono class="shrink-0">
              {formatEvalScore(props.threat!.scoreCp, props.threat!.scoreMate)}
            </DuBadge>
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
          <div class="space-y-1.5">
            {/* Stockfish 19 — open hairline-divided section */}
            <Show when={props.engineMode === 'stockfish' || props.engineMode === 'triple'}>
              <div class="dc-engine-section space-y-0.5">
                <div class="flex items-center justify-between gap-2 px-1 pb-0.5">
                  <DuBadge tone="sf" size="xs" dot>
                    Stockfish 19
                  </DuBadge>
                </div>
                <DuSkeletonReveal
                  loading={!props.sfEval?.lines.length}
                  variant="lines"
                  rows={Math.min(2, props.multiPv)}
                  class="px-1 py-0.5"
                  ariaLabel={tr('Evaluating with Stockfish 19…', 'Calculando con Stockfish 19…')}
                >
                  <div class="space-y-0.5">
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
                          class="flex w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left transition-[background-color,transform] duration-150 hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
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
                  </div>
                </DuSkeletonReveal>
              </div>
            </Show>

            {/* Lc0 GPU — open hairline-divided section */}
            <Show when={props.engineMode === 'lc0' || props.engineMode === 'triple'}>
              <div class="dc-engine-section space-y-0.5">
                <div class="flex items-center justify-between gap-2 px-1 pb-0.5">
                  <DuBadge tone="lc0" size="xs" dot>
                    Lc0 GPU
                  </DuBadge>
                  <DuPrettySelect
                    compact
                    align="end"
                    ariaLabel={tr('Lc0 GPU nodes', 'Nodos Lc0 GPU')}
                    value={String(props.lc0Nodes)}
                    onChange={(v) => props.onLc0NodesChange(Number(v))}
                    options={lc0NodeOptions()}
                  />
                </div>
                <Show
                  when={!lc0HasError() || Boolean(props.lc0Eval?.lines.length)}
                  fallback={<span class="block px-1 py-0.5 body-small outline-text">{props.lc0Detail}</span>}
                >
                  <DuSkeletonReveal
                    loading={!props.lc0Eval?.lines.length}
                    variant="lines"
                    rows={1}
                    class="px-1 py-0.5"
                    ariaLabel={tr('Evaluating Lc0 neural network…', 'Evaluando red neuronal Lc0…')}
                  >
                    <div class="space-y-0.5">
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
                            class="flex w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left transition-[background-color,transform] duration-150 hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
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
                    </div>
                  </DuSkeletonReveal>
                </Show>
              </div>
            </Show>

            {/* Maia-3 Human Radar — open hairline-divided section */}
            <Show when={props.engineMode === 'maia3' || props.engineMode === 'triple'}>
              <div class="dc-engine-section space-y-1.5">
                <div class="flex items-center justify-between gap-2 px-1">
                  <DuBadge tone="maia" size="xs" dot>
                    {tr('Maia-3 Human Radar', 'Radar humano Maia-3')}
                  </DuBadge>
                  <Show
                    when={props.engineMode === 'maia3'}
                    fallback={
                      <DuPrettySelect
                        compact
                        align="end"
                        ariaLabel={tr('Maia-3 target Elo', 'Elo objetivo Maia-3')}
                        value={String(props.maiaElo)}
                        onChange={(v) => props.onMaiaEloChange(Number(v))}
                        options={maiaEloOptions()}
                      />
                    }
                  >
                    <span
                      class="text-[11px] font-semibold tabular-nums"
                      style={{ color: 'var(--engine-maia)', 'font-family': 'var(--app-mono-font)' }}
                    >
                      <DuRollingNumber value={props.maiaElo} prefix="Elo " />
                    </span>
                  </Show>
                </div>

                <Show when={props.engineMode === 'maia3'}>
                  <div class="px-1">
                    <DuMagneticSlider
                      min={600}
                      max={2600}
                      step={100}
                      snapPoints={[1100, 1500, 1900, 2300]}
                      ariaLabel={tr('Maia-3 target Elo', 'Elo objetivo Maia-3')}
                      value={props.maiaElo}
                      onChange={props.onMaiaEloChange}
                      accentColor="var(--engine-maia)"
                    />
                  </div>
                </Show>

                <DuSkeletonReveal
                  loading={!props.maiaPred?.candidates.length}
                  variant="lines"
                  rows={1}
                  class="px-1 py-0.5"
                  ariaLabel={tr('Predicting human moves…', 'Calculando jugadas humanas…')}
                >
                  <div class="grid grid-cols-2 gap-1.5">
                    <For each={(props.maiaPred?.candidates ?? []).slice(0, 4)}>
                      {(c) => {
                        const pct = Math.round(c.probability * 100);
                        return (
                          <button
                            type="button"
                            onPointerEnter={() => props.onHoverUci?.(c.uci)}
                            onPointerLeave={() => props.onHoverUci?.(null)}
                            onClick={() => {
                              props.onHoverUci?.(null);
                              props.onPlayUci(c.uci.slice(0, 2), c.uci.slice(2, 4), c.uci[4]);
                            }}
                            class="relative flex w-full cursor-pointer items-center justify-between overflow-hidden rounded-[7px] border-0 bg-[var(--bg-elevated)] px-2 py-1 text-left transition-[background-color,transform] duration-150 hover:bg-[var(--bg-hover)] active:scale-[0.97]"
                          >
                            <span
                              class="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-200 ease-out"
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
                </DuSkeletonReveal>
              </div>
            </Show>
          </div>
        </Show>
      </Show>
    </section>
  );
}
