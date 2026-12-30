import {
  type EngineEvaluation,
  formatSan,
  type GameReviewReport,
  type MaiaPrediction,
} from '@escaque/shared';
import { Brain } from 'lucide-solid';
import { createEffect, createSignal, For, Show } from 'solid-js';
import { DuMatrixThinking } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { lang, t, tr } from '../../lib/i18n';
import { showToast } from '../../store/appStore';
import type { CoachExplainResponse, MoveEntry } from './types';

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
  const [llmLoading, setLlmLoading] = createSignal(false);

  const fetchCoachExplain = async (useLlm = false) => {
    const sfTop = props.sfEval?.lines[0];
    const lc0Top = props.lc0Eval?.lines[0];
    const maiaTop = props.maiaPred?.candidates.slice(0, 3);
    const rev = props.reviewed;

    if (useLlm) setLlmLoading(true);
    else setCoachLoading(true);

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
      setCoachData(res);
      if (useLlm && res.llmError) showToast(res.llmError, 'info');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not generate explanation.', 'No se pudo generar la explicación.'),
        'err'
      );
    } finally {
      setCoachLoading(false);
      setLlmLoading(false);
    }
  };

  createEffect(() => {
    const fen = props.fenAfter;
    if (fen) {
      void fetchCoachExplain(false);
    }
  });

  return (
    <div class="space-y-2.5 pt-2" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
      <Show
        when={coachData()}
        fallback={
          <Show
            when={coachLoading()}
            fallback={
              <p class="body-small outline-text" style={{ margin: 0 }}>
                {tr('Click refresh for a position breakdown.', 'Pulsa actualizar para ver la lectura.')}
              </p>
            }
          >
            <DuMatrixThinking label={tr('Reading position…', 'Analizando posición…')} />
          </Show>
        }
      >
        {(cd) => (
          <div class="space-y-2">
            <div class="simple-container justify-between align-center gap-8">
              <span class="label-large on-surface-text">{cd().deterministic.headline}</span>
              <span class="status-chip" data-tone="primary">
                Coach
              </span>
            </div>
            <p class="body-small on-surface-variant-text leading-relaxed" style={{ margin: 0 }}>
              {cd().deterministic.explanation}
            </p>
            <Show when={cd().deterministic.motifs.length > 0}>
              <div class="simple-container wrap gap-4">
                <For each={cd().deterministic.motifs}>
                  {(m) => {
                    const found = MOTIF_LABELS[m];
                    return (
                      <span class="status-chip" data-tone="primary">
                        {found ? (lang() === 'es' ? found.es : found.en) : m}
                      </span>
                    );
                  }}
                </For>
              </div>
            </Show>
            <Show when={cd().llm}>
              {(llm) => (
                <p
                  class="body-small on-surface-text whitespace-pre-line pt-1.5"
                  style={{ margin: 0, 'border-block-start': '1px solid var(--border-subtle)' }}
                >
                  {llm().text}
                </p>
              )}
            </Show>
          </div>
        )}
      </Show>

      <div class="simple-container wrap gap-1.5 pt-0.5">
        <button
          type="button"
          disabled={llmLoading()}
          onClick={() => void fetchCoachExplain(true)}
          class="style-7 slim rounded primary-container on-primary-container-text"
        >
          <Brain class="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {llmLoading()
              ? tr('Asking local LLM…', 'Consultando LLM…')
              : tr('Deepen with local LLM', 'Profundizar (LLM local)')}
          </span>
        </button>
        <button
          type="button"
          disabled={coachLoading()}
          onClick={() => void fetchCoachExplain(false)}
          class="dc-tool-btn dc-tool-btn--compact"
        >
          {t('common.refresh')}
        </button>
      </div>
    </div>
  );
}
