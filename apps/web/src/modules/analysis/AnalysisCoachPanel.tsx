import {
  type EngineEvaluation,
  formatSan,
  type GameReviewReport,
  type MaiaPrediction,
} from '@escaque/shared';
import { Brain, RefreshCw, Target } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuSkeletonReveal,
} from '../../components/devand/DevandPrimitives';
import { api, createAbortableLane, isAbortError } from '../../lib/api';
import { lang, t, tr } from '../../lib/i18n';
import { showToast } from '../../store/appStore';
import type { CoachDeterministic, CoachExplainResponse, MoveEntry } from './types';

const MOTIF_META: Readonly<Record<string, { en: string; es: string; tone: DuBadgeTone }>> = {
  mate_missed: { en: 'Missed mate', es: 'Mate omitido', tone: 'danger' },
  mate_allowed: { en: 'Mate allowed', es: 'Mate permitido', tone: 'danger' },
  hanging_piece: { en: 'Undefended piece', es: 'Pieza indefensa', tone: 'danger' },
  material_loss: { en: 'Material loss', es: 'Pérdida de material', tone: 'warning' },
  king_exposed: { en: 'Exposed king', es: 'Rey expuesto', tone: 'warning' },
  opening_development: { en: 'Opening development', es: 'Desarrollo en apertura', tone: 'primary' },
  endgame_precision: { en: 'Endgame precision', es: 'Precisión en final', tone: 'primary' },
  tactical_missed: { en: 'Missed tactic', es: 'Táctica omitida', tone: 'warning' },
  solid_play: { en: 'Solid play', es: 'Juego sólido', tone: 'success' },
};

const SEVERITY_META: Readonly<
  Record<CoachDeterministic['severity'], { tone: DuBadgeTone; accent: string; en: string; es: string }>
> = {
  info: { tone: 'info', accent: 'var(--engine-maia)', en: 'Insight', es: 'Lectura' },
  caution: { tone: 'warning', accent: 'var(--nag-dubious)', en: 'Caution', es: 'Cuidado' },
  warning: { tone: 'warning', accent: 'var(--nag-mistake)', en: 'Warning', es: 'Alerta' },
  critical: { tone: 'danger', accent: 'var(--nag-blunder)', en: 'Critical', es: 'Crítico' },
};

function formatLatency(ms: number): string {
  const rounded = Math.max(0, Math.round(ms));
  if (rounded >= 1000) return `${(rounded / 1000).toFixed(1)}s`;
  return `${rounded}ms`;
}

export interface AnalysisCoachPanelProps {
  fenBefore: string;
  fenAfter: string;
  ply: number;
  moved?: MoveEntry;
  reviewed?: GameReviewReport['moves'][number];
  sfEval: EngineEvaluation | null;
  lc0Eval: EngineEvaluation | null;
  maiaPred: MaiaPrediction | null;
  notation: 'en' | 'es';
}

export function AnalysisCoachPanel(props: AnalysisCoachPanelProps) {
  const [coachData, setCoachData] = createSignal<CoachExplainResponse | null>(null);
  const [coachLoading, setCoachLoading] = createSignal(false);
  const requestLane = createAbortableLane();
  let latestReqSeq = 0;

  onCleanup(() => {
    requestLane.abort();
  });

  const moveContextLabel = createMemo(() => {
    const mv = props.moved;
    if (!mv) return null;
    const rev = props.reviewed;
    const fenParts = props.fenBefore.split(' ');
    const moveNumber = rev?.moveNumber ?? Math.max(1, Number(fenParts[5] ?? 1) || 1);
    const isBlack = (rev?.color ?? fenParts[1]) === 'b';
    const san = formatSan(mv.san, props.notation);
    return `${moveNumber}${isBlack ? '...' : '.'} ${san}`;
  });

  const fetchCoachExplain = async (useLlm = false): Promise<boolean> => {
    const seq = ++latestReqSeq;
    const signal = requestLane.nextSignal();
    const sfTop = props.sfEval?.lines[0];
    const lc0Top = props.lc0Eval?.lines[0];
    const maiaTop = props.maiaPred?.candidates.slice(0, 3);
    const rev = props.reviewed;

    if (!useLlm) setCoachLoading(true);

    try {
      const res = await api.post<CoachExplainResponse>(
        '/api/coach/explain',
        {
          fenBefore: props.fenBefore,
          fenAfter: props.fenAfter,
          moveSan: props.moved?.san,
          bestMoveSan: rev?.bestMoveSan ?? sfTop?.pvSan[0],
          evalBeforeCp: rev?.evalBeforeCp ?? sfTop?.scoreCp ?? 0,
          evalAfterCp: rev?.evalAfterCp ?? sfTop?.scoreCp ?? 0,
          mateAfter: rev?.mateAfter ?? sfTop?.scoreMate ?? null,
          color:
            rev?.color ?? (props.moved ? (props.ply % 2 === 1 ? 'w' : 'b') : props.fenAfter.split(' ')[1]),
          classification: rev?.classification ?? 'good',
          ply: props.ply,
          notation: props.notation,
          maiaTopMoves: maiaTop?.map((c) => ({ san: c.san, probability: c.probability })),
          lc0TopMove: lc0Top?.pvSan[0] ? formatSan(lc0Top.pvSan[0], props.notation) : undefined,
          useLlm,
        },
        { signal }
      );
      if (seq !== latestReqSeq) return true;
      setCoachData(res);
      if (useLlm && res.llmError) {
        showToast(res.llmError, 'info');
        return false;
      }
      return true;
    } catch (err) {
      if (isAbortError(err) || seq !== latestReqSeq) return true;
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not generate explanation.', 'No se pudo generar la explicación.'),
        'err'
      );
      return false;
    } finally {
      if (!useLlm && seq === latestReqSeq) setCoachLoading(false);
    }
  };

  createEffect(() => {
    const fen = props.fenAfter;
    const _ply = props.ply;
    const _notation = props.notation;
    const _reviewed = props.reviewed;
    if (!fen || _ply < 0 || !_notation) return;
    void _reviewed;
    setCoachData((prev) => (prev?.llm ? { ...prev, llm: null } : prev));
    void untrack(() => fetchCoachExplain(false));
  });

  return (
    <div
      class="dc-view-enter space-y-2.5 pt-2"
      style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
    >
      <DuSkeletonReveal
        loading={coachLoading() && !coachData()}
        variant="card"
        rows={3}
        ariaLabel={tr('Analyzing position…', 'Analizando posición…')}
      >
        <Show
          when={coachData()}
          fallback={
            <div
              class="rounded-[10px] px-3 py-2.5"
              style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <p class="body-small outline-text" style={{ margin: 0 }}>
                {tr('Click refresh for a position breakdown.', 'Pulsa actualizar para ver la lectura.')}
              </p>
            </div>
          }
        >
          {(cd) => {
            const sev = () => SEVERITY_META[cd().deterministic.severity] ?? SEVERITY_META.info;
            const hangingSquares = () => cd().deterministic.hangingAfter ?? [];
            return (
              <div
                aria-busy={coachLoading() ? 'true' : 'false'}
                class={`space-y-2 transition-opacity duration-150 ${coachLoading() ? 'opacity-65' : 'opacity-100'}`}
              >
                <article
                  aria-label={tr('Structured move readout', 'Lectura estructurada de jugada')}
                  class="rounded-[10px] space-y-2"
                  style={{
                    padding: '10px 12px',
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border-hairline)',
                    'border-inline-start': `3px solid ${sev().accent}`,
                  }}
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-1.5">
                      <Show
                        when={moveContextLabel()}
                        fallback={
                          <span class="label-small outline-text truncate">
                            {tr('Position readout', 'Lectura de posición')}
                          </span>
                        }
                      >
                        {(mvLabel) => (
                          <DuBadge tone="neutral" size="xs" variant="tag" mono class="bg-[var(--bg-surface)]">
                            {mvLabel()}
                          </DuBadge>
                        )}
                      </Show>
                    </div>
                    <DuBadge
                      tone={sev().tone}
                      size="xs"
                      dot={
                        cd().deterministic.severity === 'critical' ||
                        cd().deterministic.severity === 'warning'
                      }
                      class="shrink-0"
                    >
                      {lang() === 'es' ? sev().es : sev().en}
                    </DuBadge>
                  </div>

                  <h3 class="label-large on-surface-text leading-snug" style={{ margin: 0 }}>
                    {cd().deterministic.headline}
                  </h3>

                  <p class="body-small on-surface-variant-text leading-relaxed" style={{ margin: 0 }}>
                    {cd().deterministic.explanation}
                  </p>

                  <Show when={cd().deterministic.actionTip}>
                    <div
                      class="flex items-start gap-2 rounded-[8px] px-2.5 py-1.5 text-[11.5px] on-surface-text"
                      style={{
                        background: 'color-mix(in oklab, var(--md-sys-color-primary) 5%, var(--bg-surface))',
                        border: '1px solid var(--border-subtle)',
                        'border-inline-start': '2px solid var(--md-sys-color-primary)',
                      }}
                    >
                      <Target class="mt-0.5 h-3.5 w-3.5 shrink-0 primary-text" aria-hidden="true" />
                      <span class="min-w-0 flex-1 leading-snug">
                        <strong class="font-semibold on-surface-text">{tr('Key habit:', 'Clave:')}</strong>{' '}
                        {cd().deterministic.actionTip}
                      </span>
                    </div>
                  </Show>

                  <Show when={cd().deterministic.motifs.length > 0 || hangingSquares().length > 0}>
                    <div class="flex flex-wrap items-center gap-1 pt-0.5">
                      <For each={cd().deterministic.motifs}>
                        {(m) => {
                          const found = MOTIF_META[m];
                          return (
                            <DuBadge tone={found?.tone ?? 'primary'} size="xs" variant="tag">
                              {found ? (lang() === 'es' ? found.es : found.en) : m}
                            </DuBadge>
                          );
                        }}
                      </For>
                      <Show when={hangingSquares().length > 0}>
                        <DuBadge tone="danger" size="xs" variant="tag" mono>
                          {tr('Undefended:', 'Indefensas:')} {hangingSquares().slice(0, 4).join(', ')}
                        </DuBadge>
                      </Show>
                    </div>
                  </Show>
                </article>

                <Show when={cd().llm}>
                  {(llm) => (
                    <article
                      aria-label={tr('Local LLM deep explanation', 'Explicación profunda LLM local')}
                      class="dc-view-enter rounded-[10px] space-y-1.5"
                      style={{
                        padding: '10px 12px',
                        background: 'var(--dc-active-soft)',
                        border: '1px solid var(--dc-active-border)',
                      }}
                    >
                      <div class="flex flex-wrap items-center justify-between gap-1.5">
                        <span class="inline-flex items-center gap-1.5 label-small on-surface-text">
                          <Brain class="h-3.5 w-3.5 shrink-0 primary-text" aria-hidden="true" />
                          <span>{tr('Local LLM Note', 'Nota LLM local')}</span>
                        </span>
                        <div class="flex min-w-0 max-w-full items-center gap-1">
                          <DuBadge tone="primary" size="xs" variant="tag" mono title={llm().model}>
                            <span class="block max-w-[136px] truncate">{llm().model}</span>
                          </DuBadge>
                          <DuBadge tone="neutral" size="xs" variant="tag" mono>
                            {formatLatency(llm().latencyMs)}
                          </DuBadge>
                        </div>
                      </div>
                      <p
                        class="body-small on-surface-variant-text whitespace-pre-line leading-relaxed"
                        style={{ margin: 0 }}
                      >
                        {llm().text}
                      </p>
                    </article>
                  )}
                </Show>
              </div>
            );
          }}
        </Show>
      </DuSkeletonReveal>

      <div class="simple-container wrap gap-1.5 pt-0.5">
        <DuAsyncButton
          compact
          label={tr('Deepen with local LLM', 'Profundizar (LLM local)')}
          loadingLabel={tr('Consulting LLM…', 'Consultando LLM…')}
          successLabel={tr('Updated', 'Actualizado')}
          icon={() => <Brain class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          onAction={() => fetchCoachExplain(true)}
          class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
        />
        <DuAsyncButton
          compact
          disabled={coachLoading()}
          label={t('common.refresh')}
          loadingLabel={tr('Refreshing…', 'Actualizando…')}
          successLabel={tr('Ready', 'Listo')}
          icon={() => <RefreshCw class="h-3 w-3 shrink-0" aria-hidden="true" />}
          onAction={() => fetchCoachExplain(false)}
          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
        />
      </div>
    </div>
  );
}
