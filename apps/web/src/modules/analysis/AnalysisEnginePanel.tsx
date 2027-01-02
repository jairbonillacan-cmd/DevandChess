import { type EngineEvaluation, formatEvalScore, formatSan, type MaiaPrediction } from '@escaque/shared';
import { Pause, Play, ShieldAlert } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, Index, onCleanup, Show } from 'solid-js';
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

const WDL_BAR_TRANSITION = 'width calc(180ms * var(--motion-scale, 1)) var(--ease-crisp), opacity 140ms ease';
const MAIA_FILL_TRANSITION =
  'transform calc(180ms * var(--motion-scale, 1)) var(--ease-crisp), opacity 140ms ease';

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

type HoveredSlot = { engine: 'sf' | 'lc0' | 'maia'; idx: number } | null;

function formatPvPreview(
  pvSan: readonly string[],
  notation: 'en' | 'es',
  maxMoves: number
): { first: string; rest: string } {
  if (!pvSan.length) return { first: '', rest: '' };
  const slice = pvSan.slice(0, maxMoves);
  const first = formatSan(slice[0], notation);
  const rest =
    slice.length > 1
      ? slice
          .slice(1)
          .map((s) => formatSan(s, notation))
          .join(' ')
      : '';
  return { first, rest };
}

export function AnalysisEnginePanel(props: AnalysisEnginePanelProps) {
  const [hoveredSlot, setHoveredSlot] = createSignal<HoveredSlot>(null);
  let hoverOwned = false;

  const sfRowCount = () => Math.max(1, Math.min(4, props.multiPv));
  const lc0RowCount = () => Math.max(1, Math.min(2, props.multiPv));
  const sfInnerHeight = () => sfRowCount() * 26 - 2;
  const lc0InnerHeight = () => lc0RowCount() * 26 - 2;
  const supportsWdl = () =>
    props.engineMode === 'stockfish' || props.engineMode === 'lc0' || props.engineMode === 'triple';

  const sfLines = createMemo(() => (props.sfEval?.lines ?? []).slice(0, sfRowCount()));
  const lc0Lines = createMemo(() => (props.lc0Eval?.lines ?? []).slice(0, lc0RowCount()));
  const maiaCandidates = createMemo(() => (props.maiaPred?.candidates ?? []).slice(0, 4));

  const topSfLine = () => props.sfEval?.lines[0];
  const topLc0Line = () => props.lc0Eval?.lines[0];

  const activeTelemetry = createMemo(() => {
    const sf = topSfLine();
    if (sf) return { depth: sf.depth, nps: sf.nps, nodes: sf.nodes };
    const lc0 = topLc0Line();
    if (lc0) return { depth: lc0.depth, nps: lc0.nps, nodes: lc0.nodes };
    return null;
  });

  const activeWdl = createMemo(() => {
    const raw = topSfLine()?.wdl ?? topLc0Line()?.wdl;
    if (!raw) return null;
    const total = raw[0] + raw[1] + raw[2];
    if (total <= 0) return null;
    const w = Math.round((raw[0] / total) * 100);
    const l = Math.min(100 - w, Math.round((raw[2] / total) * 100));
    const d = Math.max(0, 100 - w - l);
    return { w, d, l };
  });

  const wdlW = () => activeWdl()?.w ?? 0;
  const wdlD = () => activeWdl()?.d ?? 0;
  const wdlL = () => activeWdl()?.l ?? 0;

  const wdlSummary = () => {
    const wdl = activeWdl();
    if (!wdl) {
      return tr('Calculating win, draw, loss odds…', 'Calculando probabilidades de resultado…');
    }
    return tr(
      `Win ${wdl.w}%, Draw ${wdl.d}%, Loss ${wdl.l}%`,
      `Blancas ${wdl.w}%, Tablas ${wdl.d}%, Negras ${wdl.l}%`
    );
  };

  // Keep the yellow board preview arrow synced even if Stockfish/Lc0 updates PV while hovered
  createEffect(() => {
    const slot = hoveredSlot();
    if (!slot || !props.engineEnabled || !props.showLines) {
      if (hoverOwned) {
        hoverOwned = false;
        props.onHoverUci?.(null);
      }
      return;
    }
    hoverOwned = true;
    let uci: string | null = null;
    if (slot.engine === 'sf') {
      uci = sfLines()[slot.idx]?.pvUci[0] ?? null;
    } else if (slot.engine === 'lc0') {
      uci = lc0Lines()[slot.idx]?.pvUci[0] ?? null;
    } else {
      uci = maiaCandidates()[slot.idx]?.uci ?? null;
    }
    props.onHoverUci?.(uci);
  });

  onCleanup(() => {
    if (hoverOwned) {
      hoverOwned = false;
      props.onHoverUci?.(null);
    }
  });

  const clearHover = () => {
    setHoveredSlot(null);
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

      <div class="flex min-h-[28px] flex-wrap items-center justify-between gap-1.5">
        <fieldset class="dc-toggle-group" aria-label={tr('Engine overlays', 'Visibilidad del motor')}>
          <button
            type="button"
            data-active={props.showLines ? 'true' : 'false'}
            aria-pressed={props.showLines ? 'true' : 'false'}
            onClick={props.onToggleLines}
            class="dc-toggle-chip"
            style={{ padding: '0 6px' }}
          >
            {tr('Lines', 'Líneas')}
          </button>
          <button
            type="button"
            data-active={props.showArrows ? 'true' : 'false'}
            aria-pressed={props.showArrows ? 'true' : 'false'}
            onClick={props.onToggleArrows}
            class="dc-toggle-chip"
            style={{ padding: '0 6px' }}
          >
            {tr('Arrows', 'Flechas')}
          </button>
          <button
            type="button"
            data-active={props.showEvalBar ? 'true' : 'false'}
            aria-pressed={props.showEvalBar ? 'true' : 'false'}
            onClick={props.onToggleEvalBar}
            class="dc-toggle-chip"
            style={{ padding: '0 6px' }}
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
                style={{ padding: '0 6px' }}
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
                style={{ padding: '0 6px' }}
              >
                {tr('Heat', 'Táctica')}
              </button>
            )}
          </DuTooltip>
        </fieldset>

        <Show when={props.engineEnabled && activeTelemetry()}>
          {(tel) => (
            <span
              class="inline-flex shrink-0 items-center justify-end gap-1 whitespace-nowrap text-[11px] outline-text tabular-nums"
              style={{ 'font-family': 'var(--app-mono-font)' }}
            >
              <span class="inline-flex min-w-[26px] justify-end">
                <DuRollingNumber value={tel().depth} prefix="d" />
              </span>
              <Show when={tel().nps || tel().nodes}>
                <span aria-hidden="true" class="opacity-45">
                  ·
                </span>
                <span class="inline-block min-w-[70px] text-right">
                  {tel().nps
                    ? `${Math.round((tel().nps ?? 0) / 1000).toLocaleString(localeTag())} kN/s`
                    : `${(tel().nodes ?? 0).toLocaleString(localeTag())}n`}
                </span>
              </Show>
            </span>
          )}
        </Show>
      </div>

      {/* Live Stockfish 19 / Lc0 Win-Draw-Loss probability bar (fixed 13px slot prevents CLS) */}
      <Show when={props.engineEnabled && supportsWdl()}>
        <div class="space-y-0.5">
          <div
            class="dc-wdl-bar"
            style={{ 'block-size': '13px', background: 'var(--bg-elevated)' }}
            role="img"
            aria-label={wdlSummary()}
            title={wdlSummary()}
          >
            <span
              class="dc-wdl-bar__w"
              style={{
                width: `${wdlW()}%`,
                opacity: wdlW() > 0 ? 1 : 0,
                transition: WDL_BAR_TRANSITION,
              }}
              aria-hidden={wdlW() === 0 ? 'true' : undefined}
            >
              {wdlW() >= 14 ? `${wdlW()}%` : ''}
            </span>
            <span
              class="dc-wdl-bar__d"
              style={{
                width: `${wdlD()}%`,
                opacity: wdlD() > 0 ? 1 : 0,
                transition: WDL_BAR_TRANSITION,
              }}
              aria-hidden={wdlD() === 0 ? 'true' : undefined}
            >
              {wdlD() >= 14 ? `${wdlD()}%` : ''}
            </span>
            <span
              class="dc-wdl-bar__b"
              style={{
                width: `${wdlL()}%`,
                opacity: wdlL() > 0 ? 1 : 0,
                transition: WDL_BAR_TRANSITION,
              }}
              aria-hidden={wdlL() === 0 ? 'true' : undefined}
            >
              {wdlL() >= 14 ? `${wdlL()}%` : ''}
            </span>
          </div>
        </div>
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
            <DuBadge tone="danger" size="xs" mono class="min-w-[46px] shrink-0 justify-end">
              {formatEvalScore(props.threat!.scoreCp, props.threat!.scoreMate)}
            </DuBadge>
          </Show>
        </div>
      </Show>

      <Show when={props.showLines}>
        <Show
          when={props.engineEnabled}
          fallback={
            <div class="dc-engine-section flex items-center justify-between gap-2 px-1">
              <span class="inline-flex min-w-0 items-center gap-1.5 text-[12px] outline-text">
                <Pause class="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                <span class="truncate">
                  {tr('Engine paused · Press', 'Motor pausado · Pulsa')}{' '}
                  <kbd class="dc-kbd align-middle">{tr('Space', 'Espacio')}</kbd>
                </span>
              </span>
              <button
                type="button"
                onClick={() => props.onEngineEnabledChange(true)}
                class="dc-tool-btn dc-tool-btn--compact shrink-0"
                style={{ 'block-size': '24px', padding: '0 8px', 'font-size': '11.5px' }}
              >
                <Play class="h-3 w-3" aria-hidden="true" />
                <span>{tr('Resume', 'Reanudar')}</span>
              </button>
            </div>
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
                  loading={!sfLines().length}
                  variant="lines"
                  rows={Math.min(3, sfRowCount())}
                  height={`${sfInnerHeight() + 4}px`}
                  class="px-1 py-0.5"
                  ariaLabel={tr('Evaluating with Stockfish 19…', 'Calculando con Stockfish 19…')}
                >
                  <div
                    class="space-y-0.5"
                    style={{ 'min-block-size': `${sfInnerHeight()}px`, contain: 'layout style' }}
                  >
                    <Index each={sfLines()}>
                      {(line, idx) => {
                        const pv = () => formatPvPreview(line().pvSan, props.notation, 9);
                        return (
                          <button
                            type="button"
                            onPointerEnter={() => setHoveredSlot({ engine: 'sf', idx })}
                            onPointerLeave={clearHover}
                            onFocus={() => setHoveredSlot({ engine: 'sf', idx })}
                            onBlur={clearHover}
                            onClick={() => {
                              clearHover();
                              const first = line().pvUci[0];
                              if (first && first.length >= 4) {
                                props.onPlayUci(first.slice(0, 2), first.slice(2, 4), first[4]);
                              }
                            }}
                            class="group flex h-[24px] w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-1 py-0 text-left transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
                          >
                            <span
                              class="min-w-[46px] shrink-0 whitespace-nowrap text-right text-[12px] font-semibold tabular-nums"
                              style={{ color: 'var(--engine-sf)', 'font-family': 'var(--app-mono-font)' }}
                            >
                              {formatEvalScore(line().scoreCp, line().scoreMate)}
                            </span>
                            <span class="min-w-0 flex-1 truncate text-[12px] leading-[1.35] tabular-nums">
                              <span class="font-semibold on-surface-text">{pv().first}</span>
                              <Show when={pv().rest}>
                                <span class="text-[var(--text-secondary)]"> {pv().rest}</span>
                              </Show>
                            </span>
                          </button>
                        );
                      }}
                    </Index>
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
                  when={!lc0HasError() || Boolean(lc0Lines().length)}
                  fallback={
                    <span
                      class="flex items-center px-1 py-0.5 body-small outline-text"
                      style={{ 'min-block-size': `${lc0InnerHeight() + 4}px` }}
                    >
                      {props.lc0Detail}
                    </span>
                  }
                >
                  <DuSkeletonReveal
                    loading={!lc0Lines().length}
                    variant="lines"
                    rows={lc0RowCount()}
                    height={`${lc0InnerHeight() + 4}px`}
                    class="px-1 py-0.5"
                    ariaLabel={tr('Evaluating Lc0 neural network…', 'Evaluando red neuronal Lc0…')}
                  >
                    <div
                      class="space-y-0.5"
                      style={{ 'min-block-size': `${lc0InnerHeight()}px`, contain: 'layout style' }}
                    >
                      <Index each={lc0Lines()}>
                        {(line, idx) => {
                          const pv = () => formatPvPreview(line().pvSan, props.notation, 8);
                          return (
                            <button
                              type="button"
                              onPointerEnter={() => setHoveredSlot({ engine: 'lc0', idx })}
                              onPointerLeave={clearHover}
                              onFocus={() => setHoveredSlot({ engine: 'lc0', idx })}
                              onBlur={clearHover}
                              onClick={() => {
                                clearHover();
                                const first = line().pvUci[0];
                                if (first && first.length >= 4) {
                                  props.onPlayUci(first.slice(0, 2), first.slice(2, 4), first[4]);
                                }
                              }}
                              class="group flex h-[24px] w-full cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-1 py-0 text-left transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
                            >
                              <span
                                class="min-w-[46px] shrink-0 whitespace-nowrap text-right text-[12px] font-semibold tabular-nums"
                                style={{ color: 'var(--engine-lc0)', 'font-family': 'var(--app-mono-font)' }}
                              >
                                {formatEvalScore(line().scoreCp, line().scoreMate)}
                              </span>
                              <span class="min-w-0 flex-1 truncate text-[12px] leading-[1.35] tabular-nums">
                                <span class="font-semibold on-surface-text">{pv().first}</span>
                                <Show when={pv().rest}>
                                  <span class="text-[var(--text-secondary)]"> {pv().rest}</span>
                                </Show>
                              </span>
                            </button>
                          );
                        }}
                      </Index>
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
                  loading={!maiaCandidates().length}
                  variant="lines"
                  rows={2}
                  height="62px"
                  class="px-1 py-0.5"
                  ariaLabel={tr('Predicting human moves…', 'Calculando jugadas humanas…')}
                >
                  <div
                    class="grid min-h-[58px] grid-cols-2 content-start gap-1.5"
                    style={{ contain: 'layout style' }}
                  >
                    <Index each={maiaCandidates()}>
                      {(c, idx) => {
                        const prob = () => Math.max(0, Math.min(1, c().probability));
                        const pct = () => Math.round(prob() * 100);
                        return (
                          <button
                            type="button"
                            onPointerEnter={() => setHoveredSlot({ engine: 'maia', idx })}
                            onPointerLeave={clearHover}
                            onFocus={() => setHoveredSlot({ engine: 'maia', idx })}
                            onBlur={clearHover}
                            onClick={() => {
                              clearHover();
                              const uci = c().uci;
                              if (uci && uci.length >= 4) {
                                props.onPlayUci(uci.slice(0, 2), uci.slice(2, 4), uci[4]);
                              }
                            }}
                            class="group relative flex h-[26px] w-full cursor-pointer items-center justify-between gap-1.5 overflow-hidden rounded-[7px] border-0 bg-[var(--bg-elevated)] px-2 py-0 text-left transition-[background-color,box-shadow,transform] duration-150 ease-out hover:bg-[var(--bg-hover)] hover:shadow-[0_0_0_1px_color-mix(in_oklab,var(--engine-maia)_32%,transparent)_inset] active:scale-[0.97]"
                          >
                            <span
                              class="pointer-events-none absolute inset-0 origin-left opacity-85 group-hover:opacity-100 motion-reduce:transition-none!"
                              style={{
                                transform: `scaleX(${prob().toFixed(4)})`,
                                transition: MAIA_FILL_TRANSITION,
                                background:
                                  'linear-gradient(90deg, color-mix(in oklab, var(--engine-maia) 20%, transparent), color-mix(in oklab, var(--engine-maia) 11%, transparent))',
                              }}
                              aria-hidden="true"
                            />
                            <span
                              class={`relative z-10 truncate text-[12px] on-surface-text ${
                                idx === 0 ? 'font-semibold' : 'font-medium'
                              }`}
                            >
                              {formatSan(c().san, props.notation)}
                            </span>
                            <span
                              class="relative z-10 min-w-[30px] shrink-0 text-right text-[11px] outline-text tabular-nums transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {pct()}%
                            </span>
                          </button>
                        );
                      }}
                    </Index>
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
