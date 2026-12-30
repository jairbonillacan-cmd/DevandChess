import {
  type EngineEvaluation,
  formatSan,
  type GameReviewReport,
  type MaiaPrediction,
} from '@escaque/shared';
import { Brain, RefreshCw, Target } from 'lucide-solid';
import { createEffect, createSignal, For, Show } from 'solid-js';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuSkeletonReveal,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { lang, t, tr } from '../../lib/i18n';
import { showToast } from '../../store/appStore';
import type { CoachDeterministic, CoachExplainResponse, MoveEntry } from './types';

const MOTIF_LABELS: Record<string, { en: string; es: string }> = {
  mate_missed: { en: 'Missed mate', es: 'Mate omitido' },
  mate_allowed: { en: 'Mate allowed', es: 'Mate permitido' },
  hanging_piece: { en: 'Undefended piece', es: 'Pieza indefensa' },
  material_loss: { en: 'Material loss', es: 'Pérdida de material' },
  king_exposed: { en: 'Exposed king', es: 'Rey expuesto' },
  opening_development: { en: 'Opening development', es: 'Desarrollo en apertura' },
  endgame_precision: { en: 'Endgame precision', es: 'Precisión en final' },
  tactical_missed: { en: 'Missed tactic', es: 'Táctica omitida' },
  solid_play: { en: 'Solid play', es: 'Juego sólido' },
};

const SEVERITY_META: Record<CoachDeterministic['severity'], { tone: DuBadgeTone; en: string; es: string }> = {
  info: { tone: 'info', en: 'Insight', es: 'Lectura' },
  caution: { tone: 'warning', en: 'Caution', es: 'Cuidado' },
  warning: { tone: 'warning', en: 'Warning', es: 'Alerta' },
  critical: { tone: 'danger', en: 'Critical', es: 'Crítico' },
};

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
  let latestReqSeq = 0;

  const fetchCoachExplain = async (useLlm = false): Promise<boolean> => {
    const seq = ++latestReqSeq;
    const sfTop = props.sfEval?.lines[0];
    const lc0Top = props.lc0Eval?.lines[0];
    const maiaTop = props.maiaPred?.candidates.slice(0, 3);
    const rev = props.reviewed;

    if (!useLlm) setCoachLoading(true);

    try {
      const res = await api.post<CoachExplainResponse>('/api/coach/explain', {
        fenBefore: props.fenBefore,
        fenAfter: props.fenAfter,
        moveSan: props.moved?.san,
        bestMoveSan: rev?.bestMoveSan ?? sfTop?.pvSan[0],
        evalBeforeCp: rev?.evalBeforeCp ?? sfTop?.scoreCp ?? 0,
        evalAfterCp: rev?.evalAfterCp ?? sfTop?.scoreCp ?? 0,
        mateAfter: rev?.mateAfter ?? sfTop?.scoreMate ?? null,
        color: rev?.color ?? (props.moved ? (props.ply % 2 === 1 ? 'w' : 'b') : props.fenAfter.split(' ')[1]),
        classification: rev?.classification ?? 'good',
        ply: props.ply,
        notation: props.notation,
        maiaTopMoves: maiaTop?.map((c) => ({ san: c.san, probability: c.probability })),
        lc0TopMove: lc0Top?.pvSan[0] ? formatSan(lc0Top.pvSan[0], props.notation) : undefined,
        useLlm,
      });
      if (seq !== latestReqSeq) return true;
      setCoachData(res);
      if (useLlm && res.llmError) {
        showToast(res.llmError, 'info');
        return false;
      }
      return true;
    } catch (err) {
      if (seq !== latestReqSeq) return false;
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
    if (fen) {
      void fetchCoachExplain(false);
    }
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
        ariaLabel={tr('Reading position…', 'Analizando posición…')}
      >
        <Show
          when={coachData()}
          fallback={
            <p class="body-small outline-text" style={{ margin: 0 }}>
              {tr('Click refresh for a position breakdown.', 'Pulsa actualizar para ver la lectura.')}
            </p>
          }
        >
          {(cd) => {
            const sev = () => SEVERITY_META[cd().deterministic.severity] ?? SEVERITY_META.info;
            return (
              <div
                class={`space-y-2 transition-opacity duration-150 ${coachLoading() ? 'opacity-65' : 'opacity-100'}`}
              >
                <div class="dc-row-card space-y-1.5" style={{ padding: '9px 11px' }}>
                  <div class="flex items-start justify-between gap-2">
                    <div class="label-large on-surface-text leading-snug">{cd().deterministic.headline}</div>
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

                  <p class="body-small on-surface-variant-text leading-relaxed" style={{ margin: 0 }}>
                    {cd().deterministic.explanation}
                  </p>

                  <Show when={cd().deterministic.actionTip}>
                    <div
                      class="flex items-start gap-1.5 rounded-[7px] px-2 py-1.5 text-[11.5px] on-surface-text"
                      style={{
                        background: 'var(--bg-surface)',
                        'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                      }}
                    >
                      <Target class="mt-0.5 h-3.5 w-3.5 shrink-0 primary-text" aria-hidden="true" />
                      <span class="leading-snug">{cd().deterministic.actionTip}</span>
                    </div>
                  </Show>

                  <Show when={cd().deterministic.motifs.length > 0}>
                    <div class="flex flex-wrap gap-1 pt-0.5">
                      <For each={cd().deterministic.motifs}>
                        {(m) => {
                          const found = MOTIF_LABELS[m];
                          return (
                            <DuBadge tone="primary" size="xs" variant="tag">
                              {found ? (lang() === 'es' ? found.es : found.en) : m}
                            </DuBadge>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </div>

                <Show when={cd().llm}>
                  {(llm) => (
                    <div class="dc-row-card dc-view-enter space-y-1.5" style={{ padding: '9px 11px' }}>
                      <div class="flex items-center justify-between gap-2">
                        <span class="inline-flex items-center gap-1.5 label-small on-surface-text">
                          <Brain class="h-3 w-3 primary-text" aria-hidden="true" />
                          <span>{tr('Local LLM Note', 'Nota LLM local')}</span>
                        </span>
                        <DuBadge tone="neutral" size="xs" mono>
                          {llm().model} · {Math.round(llm().latencyMs)}ms
                        </DuBadge>
                      </div>
                      <p
                        class="body-small on-surface-variant-text whitespace-pre-line leading-relaxed"
                        style={{ margin: 0 }}
                      >
                        {llm().text}
                      </p>
                    </div>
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
          loadingLabel={tr('Asking local LLM…', 'Consultando LLM…')}
          successLabel={tr('Updated', 'Actualizado')}
          icon={() => <Brain class="h-3.5 w-3.5" aria-hidden="true" />}
          onAction={() => fetchCoachExplain(true)}
          class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
        />
        <DuAsyncButton
          compact
          label={t('common.refresh')}
          loadingLabel={tr('Refreshing…', 'Actualizando…')}
          successLabel={tr('Ready', 'Listo')}
          icon={() => <RefreshCw class="h-3 w-3" aria-hidden="true" />}
          onAction={() => fetchCoachExplain(false)}
          class="dc-tool-btn dc-tool-btn--compact"
        />
      </div>
    </div>
  );
}
