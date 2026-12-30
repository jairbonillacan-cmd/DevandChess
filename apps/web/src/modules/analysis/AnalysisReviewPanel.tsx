import { formatSan, type GameReviewReport, MOVE_CLASS_META, type MoveClassification } from '@escaque/shared';
import { CheckCircle2, Eye, Lightbulb, Play, PlusCircle, RotateCcw, SkipForward, X } from 'lucide-solid';
import { createEffect, createMemo, createSignal, Show } from 'solid-js';
import { EvalGraph } from '../../components/charts/EvalGraph';
import {
  DuAsyncButton,
  DuBadge,
  DuPrettyChoice,
  DuRollingNumber,
  DuTooltip,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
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

export interface MistakeDrillState {
  items: GameReviewReport['moves'];
  index: number;
  solvedCount: number;
  status: 'prompt' | 'wrong' | 'solved' | 'revealed' | 'complete';
  lastTriedSan?: string;
  hintShown: boolean;
  attemptSeq?: number;
}

export interface AnalysisReviewPanelProps {
  review: GameReviewReport | null;
  currentPly: number;
  activeGameId?: string;
  notation: 'en' | 'es';
  onSelectPly: (ply: number) => void;
  mistakeDrill: MistakeDrillState | null;
  onStartMistakeDrill: (items: GameReviewReport['moves']) => void;
  onExitMistakeDrill: () => void;
  onNextMistake: () => void;
  onRequestMistakeHint: () => void;
  onRevealMistakeAnswer: () => void;
}

export function AnalysisReviewPanel(props: AnalysisReviewPanelProps) {
  const [drillSide, setDrillSide] = createSignal<'both' | 'w' | 'b'>('both');
  let drillCardEl: HTMLDivElement | undefined;
  let lastWrongKey = '';
  let lastSolvedKey = '';

  createEffect(() => {
    const drill = props.mistakeDrill;
    if (!drill) {
      lastWrongKey = '';
      lastSolvedKey = '';
      return;
    }
    if (!drillCardEl) return;
    if (drill.status === 'wrong') {
      const key = `${drill.index}:${drill.attemptSeq ?? 0}:${drill.lastTriedSan ?? ''}`;
      if (key !== lastWrongKey) {
        lastWrongKey = key;
        triggerErrorShake(drillCardEl);
      }
    } else if (drill.status === 'solved' || drill.status === 'complete') {
      const key = `${drill.index}:${drill.status}:${drill.solvedCount}`;
      if (key !== lastSolvedKey) {
        lastSolvedKey = key;
        triggerSpringPop(drillCardEl);
      }
    }
  });

  const currentReviewed = () => {
    const ply = props.currentPly;
    return ply > 0 ? props.review?.moves[ply - 1] : undefined;
  };

  const drillCandidates = createMemo(() => {
    const rev = props.review;
    if (!rev) return [];
    const side = drillSide();
    return rev.moves.filter((m) => {
      const isErr =
        m.classification === 'blunder' || m.classification === 'mistake' || m.classification === 'inaccuracy';
      if (!isErr || !m.bestMoveUci) return false;
      if (side === 'both') return true;
      return m.color === side;
    });
  });

  const activeDrillMove = () => {
    const drill = props.mistakeDrill;
    if (!drill || drill.status === 'complete') return null;
    return drill.items[drill.index] ?? null;
  };

  const sendErrorToFsrs = async (m: GameReviewReport['moves'][number]): Promise<boolean> => {
    if (!m.bestMoveUci) return false;
    try {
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
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not add FSRS card.', 'No se pudo añadir a FSRS.'),
        'err'
      );
      return false;
    }
  };

  return (
    <div class="dc-view-enter pt-2" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
      <Show
        when={props.review}
        fallback={
          <p class="body-small outline-text py-1" style={{ margin: 0 }}>
            {tr(
              'Run a full game review to measure accuracy (%), ACPL, eval graph, and retry mistakes.',
              'Ejecuta una revisión completa para calcular precisión (%), ACPL, gráfica y reintentar errores.'
            )}
          </p>
        }
      >
        {(rev) => (
          <div class="space-y-2.5">
            {/* Interactive "Learn from Your Mistakes" Drill (Lichess / Lucas Chess) */}
            <Show
              when={props.mistakeDrill}
              fallback={
                <>
                  <div class="grid grid-cols-2 gap-2">
                    <div class="dc-row-card space-y-1" style={{ padding: '8px 10px' }}>
                      <span class="label-small outline-text">{tr('White', 'Blancas')}</span>
                      <div class="title-medium on-surface-text tabular-nums">
                        <DuRollingNumber value={rev().accuracyWhite} suffix="%" />
                      </div>
                      <div class="flex flex-wrap items-center gap-1 body-small outline-text tabular-nums">
                        <DuRollingNumber value={rev().acplWhite} prefix="ACPL " />
                        <Show when={rev().summaryWhite.blunder > 0}>
                          <DuBadge tone="danger" size="xs" mono>
                            {rev().summaryWhite.blunder}??
                          </DuBadge>
                        </Show>
                        <Show when={rev().summaryWhite.mistake > 0}>
                          <DuBadge tone="warning" size="xs" mono>
                            {rev().summaryWhite.mistake}?
                          </DuBadge>
                        </Show>
                      </div>
                    </div>
                    <div class="dc-row-card space-y-1" style={{ padding: '8px 10px' }}>
                      <span class="label-small outline-text">{tr('Black', 'Negras')}</span>
                      <div class="title-medium on-surface-text tabular-nums">
                        <DuRollingNumber value={rev().accuracyBlack} suffix="%" />
                      </div>
                      <div class="flex flex-wrap items-center gap-1 body-small outline-text tabular-nums">
                        <DuRollingNumber value={rev().acplBlack} prefix="ACPL " />
                        <Show when={rev().summaryBlack.blunder > 0}>
                          <DuBadge tone="danger" size="xs" mono>
                            {rev().summaryBlack.blunder}??
                          </DuBadge>
                        </Show>
                        <Show when={rev().summaryBlack.mistake > 0}>
                          <DuBadge tone="warning" size="xs" mono>
                            {rev().summaryBlack.mistake}?
                          </DuBadge>
                        </Show>
                      </div>
                    </div>
                  </div>

                  {/* 1-Click Learn From Your Mistakes Launch Bar */}
                  <Show when={rev().moves.some((m) => m.isCritical && m.bestMoveUci)}>
                    <div
                      class="dc-row-card flex flex-wrap items-center justify-between gap-2"
                      style={{ padding: '8px 10px' }}
                    >
                      <DuPrettyChoice
                        compact
                        ariaLabel={tr('Mistake drill side', 'Bando de errores a practicar')}
                        value={drillSide()}
                        onChange={setDrillSide}
                        options={[
                          { id: 'both', label: tr('Both', 'Ambos') },
                          { id: 'w', label: tr('White', 'Blancas') },
                          { id: 'b', label: tr('Black', 'Negras') },
                        ]}
                      />

                      <button
                        type="button"
                        disabled={drillCandidates().length === 0}
                        onClick={() => props.onStartMistakeDrill(drillCandidates())}
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple disabled:opacity-40"
                      >
                        <Play class="h-3 w-3" aria-hidden="true" />
                        <span>
                          {tr(
                            `Retry mistakes (${drillCandidates().length})`,
                            `Practicar errores (${drillCandidates().length})`
                          )}
                        </span>
                      </button>
                    </div>
                  </Show>

                  <EvalGraph
                    moves={rev().moves}
                    currentPly={props.currentPly}
                    notation={props.notation}
                    onSelectPly={props.onSelectPly}
                  />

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
                          {tr('Played', 'Jugado')}{' '}
                          <span style={{ 'font-family': 'var(--app-mono-font)' }}>
                            {formatSan(crit().san, props.notation)}
                          </span>{' '}
                          · {tr('Best', 'Mejor')}{' '}
                          <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
                            {formatSan(crit().bestMoveSan ?? '', props.notation)}
                          </strong>
                        </div>
                        <DuAsyncButton
                          compact
                          label={tr('To FSRS', 'A FSRS')}
                          loadingLabel={tr('Saving…', 'Guardando…')}
                          successLabel={tr('Added', 'Añadido')}
                          icon={() => <PlusCircle class="h-3.5 w-3.5" aria-hidden="true" />}
                          onAction={() => sendErrorToFsrs(crit())}
                          class="style-7 slim rounded primary-container on-primary-container-text shrink-0"
                        />
                      </div>
                    )}
                  </Show>
                </>
              }
            >
              {(drill) => (
                <div
                  ref={drillCardEl}
                  class="dc-row-card dc-view-enter space-y-2.5"
                  style={{
                    padding: '10px 12px',
                    'box-shadow': '0 0 0 1px var(--dc-active-border) inset',
                  }}
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="label-large on-surface-text tabular-nums truncate">
                        <Show
                          when={drill().status !== 'complete'}
                          fallback={tr('Mistake Drill Complete', 'Práctica de errores completada')}
                        >
                          {tr(
                            `Mistake ${drill().index + 1}/${drill().items.length}`,
                            `Error ${drill().index + 1}/${drill().items.length}`
                          )}
                        </Show>
                      </span>
                      <Show when={drill().status === 'solved'}>
                        <DuBadge tone="success" size="xs" dot>
                          {tr('Solved', 'Resuelto')}
                        </DuBadge>
                      </Show>
                      <Show when={drill().status === 'wrong'}>
                        <DuBadge tone="warning" size="xs" dot>
                          {tr('Retry', 'Reintenta')}
                        </DuBadge>
                      </Show>
                    </div>
                    <DuTooltip text={tr('Exit mistake drill', 'Salir de práctica de errores')}>
                      {(hintId) => (
                        <button
                          type="button"
                          {...({ interestfor: hintId } as Record<string, string>)}
                          onClick={props.onExitMistakeDrill}
                          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                          aria-label={tr('Exit mistake drill', 'Salir de práctica de errores')}
                        >
                          <X class="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </DuTooltip>
                  </div>

                  <Show
                    when={drill().status !== 'complete' && activeDrillMove()}
                    fallback={
                      <div class="space-y-2">
                        <div class="flex items-center gap-2 text-[12.5px] font-medium text-[var(--text-primary)]">
                          <CheckCircle2
                            class="h-4 w-4 shrink-0"
                            style={{ color: 'var(--state-good)' }}
                            aria-hidden="true"
                          />
                          <span class="tabular-nums">
                            {tr('Solved', 'Resolviste')}{' '}
                            <strong>
                              <DuRollingNumber value={drill().solvedCount} />/{drill().items.length}
                            </strong>{' '}
                            {tr('critical moments.', 'momentos críticos.')}
                          </span>
                        </div>
                        <div class="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => props.onStartMistakeDrill(drill().items)}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                          >
                            <RotateCcw class="h-3 w-3" aria-hidden="true" />
                            <span>{tr('Repeat', 'Repetir')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={props.onExitMistakeDrill}
                            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                          >
                            {tr('Back to Report', 'Volver al reporte')}
                          </button>
                        </div>
                      </div>
                    }
                  >
                    {(mv) => (
                      <div class="space-y-2">
                        <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                          {tr(
                            `Move ${mv().moveNumber} (${mv().color === 'w' ? 'White' : 'Black'}): played `,
                            `Jugada ${mv().moveNumber} (${mv().color === 'w' ? 'Blancas' : 'Negras'}): se jugó `
                          )}
                          <strong class="on-surface-text" style={{ 'font-family': 'var(--app-mono-font)' }}>
                            {formatSan(mv().san, props.notation)}
                          </strong>
                          {tr(
                            '. Find the stronger move on the board.',
                            '. Encuentra la jugada más fuerte en el tablero.'
                          )}
                        </p>

                        <Show when={drill().status === 'wrong'}>
                          <div
                            class="rounded-[7px] px-2.5 py-1.5 text-[11.5px]"
                            style={{
                              background: 'color-mix(in oklab, var(--state-warn) 12%, var(--bg-surface))',
                              'box-shadow':
                                '0 0 0 1px color-mix(in oklab, var(--state-warn) 28%, transparent) inset',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {tr(
                              `${drill().lastTriedSan ? formatSan(drill().lastTriedSan!, props.notation) : 'That move'} isn’t the strongest — try again or use a hint.`,
                              `${drill().lastTriedSan ? formatSan(drill().lastTriedSan!, props.notation) : 'Esa jugada'} no es la más precisa — intenta otra vez o pide pista.`
                            )}
                          </div>
                        </Show>

                        <Show when={drill().status === 'solved' || drill().status === 'revealed'}>
                          <div
                            class="rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-medium"
                            style={{
                              background:
                                drill().status === 'solved'
                                  ? 'color-mix(in oklab, var(--state-good) 14%, var(--bg-surface))'
                                  : 'var(--bg-surface)',
                              'box-shadow':
                                drill().status === 'solved'
                                  ? '0 0 0 1px color-mix(in oklab, var(--state-good) 32%, transparent) inset'
                                  : '0 0 0 1px var(--border-subtle) inset',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {drill().status === 'solved'
                              ? tr('Spot on! Best move: ', '¡Exacto! Mejor jugada: ')
                              : tr('Engine best move: ', 'Mejor jugada del motor: ')}
                            <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
                              {formatSan(mv().bestMoveSan ?? mv().bestMoveUci ?? '', props.notation)}
                            </strong>
                          </div>
                        </Show>

                        <div class="flex flex-wrap items-center gap-1.5">
                          <Show
                            when={drill().status === 'solved' || drill().status === 'revealed'}
                            fallback={
                              <>
                                <button
                                  type="button"
                                  onClick={props.onRequestMistakeHint}
                                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                                >
                                  <Lightbulb class="h-3 w-3" aria-hidden="true" />
                                  <span>{tr('Hint', 'Pista')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={props.onRevealMistakeAnswer}
                                  class="dc-tool-btn dc-tool-btn--compact"
                                >
                                  <Eye class="h-3 w-3" aria-hidden="true" />
                                  <span>{tr('Show answer', 'Ver solución')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={props.onNextMistake}
                                  class="dc-tool-btn dc-tool-btn--compact ml-auto"
                                >
                                  <span>{tr('Skip', 'Saltar')}</span>
                                  <SkipForward class="h-3 w-3" aria-hidden="true" />
                                </button>
                              </>
                            }
                          >
                            <button
                              type="button"
                              onClick={props.onNextMistake}
                              class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                            >
                              <span>
                                {drill().index + 1 < drill().items.length
                                  ? tr('Next mistake', 'Siguiente error')
                                  : tr('Finish drill', 'Terminar')}
                              </span>
                            </button>
                            <DuAsyncButton
                              compact
                              label={tr('To FSRS', 'A FSRS')}
                              loadingLabel={tr('Saving…', 'Guardando…')}
                              successLabel={tr('Added', 'Añadido')}
                              icon={() => <PlusCircle class="h-3 w-3" aria-hidden="true" />}
                              onAction={() => sendErrorToFsrs(mv())}
                              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                            />
                          </Show>
                        </div>
                      </div>
                    )}
                  </Show>
                </div>
              )}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}
