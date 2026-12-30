import { formatSan, type GameReviewReport, MOVE_CLASS_META, type MoveClassification } from '@escaque/shared';
import { PlusCircle } from 'lucide-solid';
import { Show } from 'solid-js';
import { EvalGraph } from '../../components/charts/EvalGraph';
import { api } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { showToast } from '../../store/appStore';

const MOVE_CLASS_LABEL_EN: Record<MoveClassification, string> = {
  book: 'Book',
  brilliant: 'Brilliant',
  best: 'Best',
  excellent: 'Excellent',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
};

export interface AnalysisReviewPanelProps {
  review: GameReviewReport | null;
  currentPly: number;
  activeGameId?: string;
  notation: 'en' | 'es';
  onSelectPly: (ply: number) => void;
}

export function AnalysisReviewPanel(props: AnalysisReviewPanelProps) {
  const currentReviewed = () => {
    const ply = props.currentPly;
    return ply > 0 ? props.review?.moves[ply - 1] : undefined;
  };

  const sendErrorToFsrs = async (m: GameReviewReport['moves'][number]) => {
    if (!m.bestMoveUci) return;
    await api.post('/api/fsrs/card', {
      cardType: 'blunder',
      refId: props.activeGameId ?? 'analysis',
      title: tr(
        `Move ${m.moveNumber} mistake (${formatSan(m.san, props.notation)} vs ${formatSan(m.bestMoveSan ?? m.bestMoveUci, props.notation)})`,
        `Error en jugada ${m.moveNumber} (${formatSan(m.san, props.notation)} por ${formatSan(m.bestMoveSan ?? m.bestMoveUci, props.notation)})`
      ),
      fen: m.fenBefore,
      solutionUci: [m.bestMoveUci],
      promptNote: tr(
        `You played ${formatSan(m.san, props.notation)}. Find the stronger continuation.`,
        `Jugaste ${formatSan(m.san, props.notation)}. Encuentra la continuación exacta.`
      ),
    });
    showToast(tr('Added to your FSRS review deck.', 'Añadido a tu mazo de repaso FSRS.'), 'ok');
  };

  return (
    <div class="pt-2" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
      <Show
        when={props.review}
        fallback={
          <p class="body-small outline-text py-1" style={{ margin: 0 }}>
            {tr(
              'Run a full game review to measure accuracy (%), ACPL, eval graph, and send mistakes to FSRS.',
              'Ejecuta una revisión completa para calcular precisión (%), ACPL, gráfica y enviar errores a FSRS.'
            )}
          </p>
        }
      >
        {(rev) => (
          <div class="space-y-2.5">
            <div class="grid grid-cols-2 gap-2">
              <div class="dc-row-card space-y-0.5" style={{ padding: '8px 10px' }}>
                <span class="label-small outline-text">{tr('White', 'Blancas')}</span>
                <div class="title-medium on-surface-text tabular-nums">{rev().accuracyWhite}%</div>
                <div class="body-small outline-text tabular-nums">
                  ACPL {rev().acplWhite} · {rev().summaryWhite.blunder} ?? · {rev().summaryWhite.mistake} ?
                </div>
              </div>
              <div class="dc-row-card space-y-0.5" style={{ padding: '8px 10px' }}>
                <span class="label-small outline-text">{tr('Black', 'Negras')}</span>
                <div class="title-medium on-surface-text tabular-nums">{rev().accuracyBlack}%</div>
                <div class="body-small outline-text tabular-nums">
                  ACPL {rev().acplBlack} · {rev().summaryBlack.blunder} ?? · {rev().summaryBlack.mistake} ?
                </div>
              </div>
            </div>

            <EvalGraph moves={rev().moves} currentPly={props.currentPly} onSelectPly={props.onSelectPly} />

            <Show when={currentReviewed()?.isCritical ? currentReviewed() : null}>
              {(crit) => (
                <div class="du-banner" data-tone="error">
                  <div class="flex-1 body-small">
                    <strong>
                      {lang() === 'es'
                        ? MOVE_CLASS_META[crit().classification].labelEs
                        : MOVE_CLASS_LABEL_EN[crit().classification]}
                      :
                    </strong>{' '}
                    {tr('Played', 'Jugado')} {formatSan(crit().san, props.notation)} · {tr('Best', 'Mejor')}{' '}
                    <strong>{formatSan(crit().bestMoveSan ?? '', props.notation)}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => void sendErrorToFsrs(crit())}
                    class="style-7 slim rounded primary-container on-primary-container-text shrink-0"
                  >
                    <PlusCircle class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('To FSRS', 'A FSRS')}</span>
                  </button>
                </div>
              )}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}
