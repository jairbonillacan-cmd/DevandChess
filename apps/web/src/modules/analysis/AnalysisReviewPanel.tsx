import {
  computePhaseAccuracy,
  formatEvalScore,
  formatSan,
  type GameReviewReport,
  MOVE_CLASS_META,
  type MoveClassification,
  type PhaseAccuracySummary,
  type ReviewedMove,
} from '@escaque/shared';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Lightbulb,
  Play,
  PlusCircle,
  RotateCcw,
  SkipForward,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { EvalGraph } from '../../components/charts/EvalGraph';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuPrettyChoice,
  DuRollingNumber,
  DuTag,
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

const CLASS_COLOR_VAR: Record<MoveClassification, string> = {
  book: 'var(--md-sys-color-outline)',
  brilliant: 'var(--nag-brilliant)',
  best: 'var(--nag-good)',
  excellent: 'var(--nag-good)',
  good: 'var(--nag-good)',
  inaccuracy: 'var(--nag-dubious)',
  mistake: 'var(--nag-mistake)',
  blunder: 'var(--nag-blunder)',
};

const BREAKDOWN_PILLS: ReadonlyArray<{
  key: 'brilliant' | 'best' | 'inaccuracy' | 'mistake' | 'blunder';
  symbol: string;
  colorVar: string;
}> = [
  { key: 'brilliant', symbol: '!!', colorVar: 'var(--nag-brilliant)' },
  { key: 'best', symbol: '★', colorVar: 'var(--nag-good)' },
  { key: 'inaccuracy', symbol: '?!', colorVar: 'var(--nag-dubious)' },
  { key: 'mistake', symbol: '?', colorVar: 'var(--nag-mistake)' },
  { key: 'blunder', symbol: '??', colorVar: 'var(--nag-blunder)' },
];

function accuracyBarColor(accuracy: number): string {
  if (accuracy >= 85) return 'var(--nag-good)';
  if (accuracy >= 70) return 'var(--nag-interesting)';
  if (accuracy >= 55) return 'var(--nag-dubious)';
  return 'var(--nag-blunder)';
}

function phaseAccuracyTone(accuracy: number): DuBadgeTone {
  if (accuracy >= 85) return 'success';
  if (accuracy >= 70) return 'info';
  if (accuracy >= 55) return 'warning';
  return 'danger';
}

function selectTurningPoints(moves: readonly ReviewedMove[]): ReviewedMove[] {
  if (moves.length === 0) return [];
  const scored: Array<{ move: ReviewedMove; score: number; swing: number }> = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const swing = Math.abs(m.winProbAfter - m.winProbBefore);
    let bonus = 0;
    if (m.classification === 'brilliant') bonus += 42;
    else if (m.classification === 'blunder') bonus += 26;
    else if (m.classification === 'mistake') bonus += 13;
    else if (m.classification === 'inaccuracy') bonus += 4;
    if (m.isCritical) bonus += 8;

    scored.push({ move: m, score: swing + bonus, swing });
  }

  let candidates = scored.filter(
    (item) =>
      item.move.classification === 'brilliant' ||
      item.move.classification === 'blunder' ||
      item.move.classification === 'mistake' ||
      item.move.isCritical ||
      item.swing >= 10
  );

  if (candidates.length === 0) {
    candidates = scored.filter((item) => item.swing >= 4);
  }
  if (candidates.length === 0) return [];

  candidates.sort((a, b) => b.score - a.score || b.swing - a.swing || a.move.ply - b.move.ply);
  return candidates
    .slice(0, 4)
    .map((item) => item.move)
    .sort((a, b) => a.ply - b.ply);
}

function turningPointSymbol(m: ReviewedMove): string {
  const sym = MOVE_CLASS_META[m.classification].symbol;
  if (sym) return sym;
  return m.winProbAfter >= m.winProbBefore ? '▲' : '▼';
}

function classLabelLocalized(cls: MoveClassification): string {
  return lang() === 'es' ? MOVE_CLASS_META[cls].labelEs : MOVE_CLASS_LABEL_EN[cls];
}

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

  const hasDrillableMistakes = createMemo(() => {
    const rev = props.review;
    if (!rev) return false;
    return rev.moves.some(
      (m) =>
        (m.isCritical ||
          m.classification === 'blunder' ||
          m.classification === 'mistake' ||
          m.classification === 'inaccuracy') &&
        Boolean(m.bestMoveUci)
    );
  });

  const activeDrillMove = () => {
    const drill = props.mistakeDrill;
    if (!drill || drill.status === 'complete') return null;
    return drill.items[drill.index] ?? null;
  };

  const turningPoints = createMemo<ReviewedMove[]>(() => selectTurningPoints(props.review?.moves ?? []));
  const turningPointPlies = createMemo<number[]>(() => turningPoints().map((m) => m.ply));

  const jumpToClassification = (color: 'w' | 'b', cls: MoveClassification) => {
    const rev = props.review;
    if (!rev) return;
    const matches = rev.moves.filter((m) => m.color === color && m.classification === cls);
    if (matches.length === 0) return;
    const next = matches.find((m) => m.ply > props.currentPly) ?? matches[0];
    props.onSelectPly(next.ply);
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

  const renderAccuracyCard = (side: 'w' | 'b', rev: () => GameReviewReport) => {
    const isWhite = side === 'w';
    const sideLabel = () => (isWhite ? tr('White', 'Blancas') : tr('Black', 'Negras'));
    const accuracy = () => (isWhite ? rev().accuracyWhite : rev().accuracyBlack);
    const acpl = () => (isWhite ? rev().acplWhite : rev().acplBlack);
    const summary = () => (isWhite ? rev().summaryWhite : rev().summaryBlack);
    const clampedPct = () => Math.max(0, Math.min(100, accuracy()));
    const visiblePills = () => BREAKDOWN_PILLS.filter((item) => summary()[item.key] > 0);
    const phaseSummary = (): PhaseAccuracySummary | null => {
      const r = rev();
      const explicit = isWhite ? r.phaseAccuracyWhite : r.phaseAccuracyBlack;
      if (explicit) return explicit;
      return r.moves.length > 0 ? computePhaseAccuracy(r.moves, side) : null;
    };
    const phasePills = () => {
      const p = phaseSummary();
      if (!p) return [];
      const items: Array<{ key: string; shortLabel: string; fullLabel: string; value: number }> = [];
      if (p.opening !== null) {
        items.push({
          key: 'opening',
          shortLabel: tr('Open', 'Ap.'),
          fullLabel: tr('Opening accuracy', 'Precisión en apertura'),
          value: p.opening,
        });
      }
      if (p.middlegame !== null) {
        items.push({
          key: 'middlegame',
          shortLabel: tr('Mid', 'Med.'),
          fullLabel: tr('Middlegame accuracy', 'Precisión en medio juego'),
          value: p.middlegame,
        });
      }
      if (p.endgame !== null) {
        items.push({
          key: 'endgame',
          shortLabel: tr('End', 'Fin.'),
          fullLabel: tr('Endgame accuracy', 'Precisión en final'),
          value: p.endgame,
        });
      }
      return items;
    };

    return (
      <div class="dc-row-card space-y-1.5" style={{ padding: '9px 10px' }}>
        <div class="flex items-center justify-between gap-1.5">
          <span class="flex min-w-0 items-center gap-1.5">
            <span
              class="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{
                background: isWhite ? 'light-dark(#ffffff, #eceae2)' : 'light-dark(#242730, #12141a)',
                'box-shadow': isWhite
                  ? '0 0 0 1px rgba(0, 0, 0, 0.22) inset'
                  : '0 0 0 1px rgba(255, 255, 255, 0.22) inset',
              }}
              aria-hidden="true"
            />
            <span class="truncate text-[11.5px] font-semibold on-surface-variant-text">{sideLabel()}</span>
          </span>
          <span class="shrink-0 text-[10.5px] outline-text tabular-nums">
            <DuRollingNumber value={acpl()} prefix="ACPL " />
          </span>
        </div>

        <div class="space-y-1.5">
          <div class="text-[20px] font-semibold leading-none tracking-tight on-surface-text tabular-nums">
            <DuRollingNumber value={accuracy()} suffix="%" />
          </div>

          <div
            role="progressbar"
            aria-label={tr(`${sideLabel()} accuracy`, `Precisión de ${sideLabel()}`)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(clampedPct())}
            class="h-[5px] w-full overflow-hidden rounded-full"
            style={{ background: 'color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)' }}
          >
            <div
              class="h-full w-full origin-left rounded-full"
              style={{
                background: accuracyBarColor(clampedPct()),
                transform: `scaleX(${(clampedPct() / 100).toFixed(4)})`,
                transition:
                  'transform calc(260ms * var(--motion-scale, 1)) var(--ease-crisp), background-color 180ms ease',
              }}
            />
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1 pt-0.5">
          <Show
            when={visiblePills().length > 0}
            fallback={
              <span class="text-[10.5px] outline-text">{tr('No mistakes recorded', 'Sin errores')}</span>
            }
          >
            <For each={visiblePills()}>
              {(item) => {
                const count = () => summary()[item.key];
                const label = () => classLabelLocalized(item.key);
                return (
                  <button
                    type="button"
                    onClick={() => jumpToClassification(side, item.key)}
                    title={`${count()} ${label()}`}
                    aria-label={tr(
                      `${sideLabel()}: ${count()} ${label()} — jump to move`,
                      `${sideLabel()}: ${count()} ${label()} — ir a jugada`
                    )}
                    class="inline-flex h-[19px] cursor-pointer items-center gap-0.5 rounded-[5px] border-0 px-1.5 text-[10.5px] font-semibold leading-none tabular-nums transition-transform duration-150 hover:scale-[1.03] active:scale-[0.96]"
                    style={{
                      'font-family': 'var(--app-mono-font)',
                      color: item.colorVar,
                      background: `color-mix(in oklab, ${item.colorVar} 13%, var(--bg-surface))`,
                      'box-shadow': `0 0 0 1px color-mix(in oklab, ${item.colorVar} 28%, transparent) inset`,
                    }}
                  >
                    <span aria-hidden="true">{item.symbol}</span>
                    <span>{count()}</span>
                  </button>
                );
              }}
            </For>
          </Show>
        </div>

        <Show when={phasePills().length > 0}>
          <div
            class="flex flex-wrap items-center gap-1 pt-1.5"
            style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
          >
            <For each={phasePills()}>
              {(phase) => (
                <DuTag
                  size="xs"
                  mono
                  tone={phaseAccuracyTone(phase.value)}
                  title={`${phase.fullLabel}: ${phase.value}%`}
                >
                  {phase.shortLabel} {Math.round(phase.value)}%
                </DuTag>
              )}
            </For>
          </div>
        </Show>
      </div>
    );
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
                    {renderAccuracyCard('w', rev)}
                    {renderAccuracyCard('b', rev)}
                  </div>

                  {/* 1-Click Learn From Your Mistakes Launch Bar */}
                  <Show when={hasDrillableMistakes()}>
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
                    turningPointPlies={turningPointPlies()}
                    notation={props.notation}
                    onSelectPly={props.onSelectPly}
                  />

                  <Show when={turningPoints().length > 0}>
                    <div class="dc-row-card space-y-1.5" style={{ padding: '8px 10px' }}>
                      <div class="flex items-center justify-between gap-2">
                        <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold on-surface-variant-text">
                          <TrendingUp class="h-3 w-3 primary-text shrink-0" aria-hidden="true" />
                          <span>{tr('Turning Points', 'Momentos clave')}</span>
                        </span>
                        <span class="text-[10.5px] outline-text">
                          {tr('Jump to key moment', 'Ir al momento clave')}
                        </span>
                      </div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        <For each={turningPoints()}>
                          {(tp) => {
                            const isActive = () => props.currentPly === tp.ply;
                            const movePrefix = () =>
                              tp.color === 'w' ? `${tp.moveNumber}.` : `${tp.moveNumber}…`;
                            const sanText = () => formatSan(tp.san, props.notation);
                            const sym = () => turningPointSymbol(tp);
                            const colorVar = () => CLASS_COLOR_VAR[tp.classification];
                            const toneAttr = () =>
                              tp.classification === 'blunder' ||
                              tp.classification === 'mistake' ||
                              tp.classification === 'brilliant'
                                ? tp.classification
                                : undefined;
                            const evalBefore = () =>
                              formatEvalScore(tp.evalBeforeCp, tp.mateBefore ?? undefined);
                            const evalAfter = () =>
                              formatEvalScore(tp.evalAfterCp, tp.mateAfter ?? undefined);
                            const label = () => classLabelLocalized(tp.classification);
                            return (
                              <button
                                type="button"
                                data-tone={toneAttr()}
                                data-active={isActive() ? 'true' : 'false'}
                                aria-current={isActive() ? 'step' : undefined}
                                title={`${movePrefix()} ${sanText()} (${label()} · ${evalBefore()} → ${evalAfter()})`}
                                aria-label={`${movePrefix()} ${sanText()} ${label()}, ${evalBefore()} to ${evalAfter()}`}
                                onClick={() => props.onSelectPly(tp.ply)}
                                class="dc-turning-point"
                              >
                                <span class="font-semibold on-surface-text">
                                  {movePrefix()} {sanText()}
                                </span>
                                <span class="font-bold" style={{ color: colorVar() }}>
                                  {sym()}
                                </span>
                              </button>
                            );
                          }}
                        </For>
                      </div>
                    </div>
                  </Show>

                  <Show when={currentReviewed()?.isCritical ? currentReviewed() : null}>
                    {(crit) => {
                      const toneColor = () => CLASS_COLOR_VAR[crit().classification];
                      const symbol = () => MOVE_CLASS_META[crit().classification].symbol;
                      return (
                        <div
                          class="flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-2"
                          style={{
                            background: `color-mix(in oklab, ${toneColor()} 12%, var(--bg-elevated))`,
                            'box-shadow': `0 0 0 1px color-mix(in oklab, ${toneColor()} 30%, transparent) inset`,
                          }}
                        >
                          <div class="min-w-0 flex-1 body-small on-surface-text">
                            <span
                              class="mr-1.5 inline-flex items-center rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-bold leading-tight"
                              style={{
                                'font-family': 'var(--app-mono-font)',
                                color: toneColor(),
                                background: `color-mix(in oklab, ${toneColor()} 16%, var(--bg-surface))`,
                              }}
                            >
                              {symbol()}
                            </span>
                            <strong>{classLabelLocalized(crit().classification)}:</strong>{' '}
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
                      );
                    }}
                  </Show>
                </>
              }
            >
              {(drill) => {
                const totalItems = () => Math.max(1, drill().items.length);
                const currentStep = () =>
                  drill().status === 'complete' ? totalItems() : Math.min(totalItems(), drill().index + 1);
                const progressScale = () => Math.max(0, Math.min(1, currentStep() / totalItems()));
                const solvedRatio = () => Math.max(0, Math.min(1, drill().solvedCount / totalItems()));
                const solvedPct = () => Math.round(solvedRatio() * 100);

                const cardRingShadow = () => {
                  switch (drill().status) {
                    case 'wrong':
                      return '0 0 0 1.5px color-mix(in oklab, var(--state-warn) 52%, transparent) inset';
                    case 'solved':
                    case 'complete':
                      return '0 0 0 1.5px color-mix(in oklab, var(--state-good) 50%, transparent) inset';
                    case 'revealed':
                      return '0 0 0 1px var(--border-strong) inset';
                    default:
                      return '0 0 0 1px var(--dc-active-border) inset';
                  }
                };

                const progressColor = () => {
                  switch (drill().status) {
                    case 'wrong':
                      return 'var(--state-warn)';
                    case 'solved':
                    case 'complete':
                      return 'var(--state-good)';
                    case 'revealed':
                      return 'var(--md-sys-color-outline)';
                    default:
                      return 'var(--md-sys-color-primary)';
                  }
                };

                return (
                  <div
                    ref={drillCardEl}
                    class="dc-row-card dc-view-enter space-y-2.5"
                    style={{
                      padding: '10px 12px',
                      'box-shadow': cardRingShadow(),
                      transition: 'box-shadow 180ms var(--ease-crisp), background-color 180ms ease',
                    }}
                  >
                    {/* Header + Status Badge + Exit Control */}
                    <div class="space-y-2">
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex min-w-0 items-center gap-1.5">
                          <Show when={drill().status !== 'complete' && activeDrillMove()}>
                            {(mv) => (
                              <span
                                class="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                                style={{
                                  background:
                                    mv().color === 'w'
                                      ? 'light-dark(#ffffff, #eceae2)'
                                      : 'light-dark(#242730, #12141a)',
                                  'box-shadow':
                                    mv().color === 'w'
                                      ? '0 0 0 1px rgba(0, 0, 0, 0.22) inset'
                                      : '0 0 0 1px rgba(255, 255, 255, 0.22) inset',
                                }}
                                aria-hidden="true"
                              />
                            )}
                          </Show>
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
                          <Show when={drill().status === 'prompt' && drill().hintShown}>
                            <DuBadge tone="info" size="xs" dot>
                              {tr('Hint', 'Pista')}
                            </DuBadge>
                          </Show>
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
                          <Show when={drill().status === 'revealed'}>
                            <DuBadge tone="neutral" size="xs" dot>
                              {tr('Revealed', 'Solución')}
                            </DuBadge>
                          </Show>
                          <Show when={drill().status === 'complete'}>
                            <DuBadge tone={solvedPct() >= 60 ? 'success' : 'primary'} size="xs" mono>
                              {solvedPct()}%
                            </DuBadge>
                          </Show>
                        </div>

                        <div class="flex shrink-0 items-center gap-1.5">
                          <Show when={drill().status !== 'complete' && drill().solvedCount > 0}>
                            <span
                              class="text-[11px] font-semibold tabular-nums"
                              style={{ color: 'var(--state-good)' }}
                              title={tr('Solved so far', 'Resueltos hasta ahora')}
                            >
                              ✓ {drill().solvedCount}
                            </span>
                          </Show>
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
                      </div>

                      {/* Drill step progress bar (index + 1 / items.length) */}
                      <div
                        role="progressbar"
                        aria-label={tr('Mistake drill progress', 'Progreso de práctica de errores')}
                        aria-valuemin={0}
                        aria-valuemax={totalItems()}
                        aria-valuenow={currentStep()}
                        class="h-[4px] w-full overflow-hidden rounded-full"
                        style={{
                          background: 'color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)',
                        }}
                      >
                        <div
                          class="h-full w-full origin-left rounded-full"
                          style={{
                            background: progressColor(),
                            transform: `scaleX(${progressScale().toFixed(4)})`,
                            transition:
                              'transform calc(240ms * var(--motion-scale, 1)) var(--ease-crisp), background-color 180ms ease',
                          }}
                        />
                      </div>
                    </div>

                    <Show
                      when={drill().status !== 'complete' && activeDrillMove()}
                      fallback={
                        <div class="space-y-2.5">
                          <div
                            class="space-y-2 rounded-[9px] px-3 py-2.5"
                            style={{
                              background:
                                solvedPct() >= 50
                                  ? 'color-mix(in oklab, var(--state-good) 11%, var(--bg-surface))'
                                  : 'var(--bg-surface)',
                              'box-shadow':
                                solvedPct() >= 50
                                  ? '0 0 0 1px color-mix(in oklab, var(--state-good) 30%, transparent) inset'
                                  : '0 0 0 1px var(--border-subtle) inset',
                            }}
                          >
                            <div class="flex items-center justify-between gap-2">
                              <div class="flex items-center gap-2 text-[13px] font-semibold on-surface-text">
                                <Show
                                  when={solvedPct() >= 50}
                                  fallback={
                                    <CheckCircle2
                                      class="h-4 w-4 shrink-0"
                                      style={{ color: 'var(--md-sys-color-primary)' }}
                                      aria-hidden="true"
                                    />
                                  }
                                >
                                  <Trophy
                                    class="h-4 w-4 shrink-0"
                                    style={{ color: 'var(--state-good)' }}
                                    aria-hidden="true"
                                  />
                                </Show>
                                <span class="tabular-nums">
                                  {tr('Solved', 'Resolviste')} <DuRollingNumber value={drill().solvedCount} />
                                  /{drill().items.length}
                                </span>
                              </div>
                              <span
                                class="text-[12px] font-semibold tabular-nums"
                                style={{
                                  'font-family': 'var(--app-mono-font)',
                                  color: solvedPct() >= 60 ? 'var(--state-good)' : 'var(--text-secondary)',
                                }}
                              >
                                {solvedPct()}%
                              </span>
                            </div>

                            <div
                              role="progressbar"
                              aria-label={tr('Solved mistake ratio', 'Proporción de errores resueltos')}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={solvedPct()}
                              class="h-[5px] w-full overflow-hidden rounded-full"
                              style={{
                                background:
                                  'color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)',
                              }}
                            >
                              <div
                                class="h-full w-full origin-left rounded-full"
                                style={{
                                  background: solvedPct() >= 60 ? 'var(--state-good)' : 'var(--nag-dubious)',
                                  transform: `scaleX(${solvedRatio().toFixed(4)})`,
                                  transition:
                                    'transform calc(280ms * var(--motion-scale, 1)) var(--ease-crisp)',
                                }}
                              />
                            </div>

                            <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                              {solvedPct() === 100
                                ? tr(
                                    'Perfect sweep — every critical mistake corrected.',
                                    '¡Pleno! Corregiste cada error crítico de la partida.'
                                  )
                                : solvedPct() >= 60
                                  ? tr(
                                      'Strong tactical recovery across key moments.',
                                      'Sólida recuperación táctica en los momentos clave.'
                                    )
                                  : tr(
                                      'Good review — repeat the drill to lock in these patterns.',
                                      'Buen repaso — repite la práctica para fijar estos patrones.'
                                    )}
                            </p>
                          </div>

                          <div class="flex flex-wrap items-center gap-1.5">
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
                      {(mv) => {
                        const clsColor = () => CLASS_COLOR_VAR[mv().classification];
                        const hintSquare = () => mv().bestMoveUci?.slice(0, 2).toUpperCase() ?? '';
                        return (
                          <div class="space-y-2">
                            <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                              <span
                                class="mr-1.5 inline-flex items-center rounded-[5px] px-1.5 py-[1px] text-[10.5px] font-bold leading-tight"
                                style={{
                                  'font-family': 'var(--app-mono-font)',
                                  color: clsColor(),
                                  background: `color-mix(in oklab, ${clsColor()} 14%, var(--bg-surface))`,
                                }}
                              >
                                {MOVE_CLASS_META[mv().classification].symbol}
                              </span>
                              {tr(
                                `Move ${mv().moveNumber} (${mv().color === 'w' ? 'White' : 'Black'}): played `,
                                `Jugada ${mv().moveNumber} (${mv().color === 'w' ? 'Blancas' : 'Negras'}): se jugó `
                              )}
                              <strong
                                class="on-surface-text"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                              >
                                {formatSan(mv().san, props.notation)}
                              </strong>
                              {tr(
                                '. Find the stronger move on the board.',
                                '. Encuentra la jugada más fuerte en el tablero.'
                              )}
                            </p>

                            <Show
                              when={
                                (drill().status === 'prompt' || drill().status === 'wrong') &&
                                drill().hintShown &&
                                hintSquare()
                              }
                            >
                              <div
                                aria-live="polite"
                                class="flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[11.5px]"
                                style={{
                                  background:
                                    'color-mix(in oklab, var(--engine-maia) 12%, var(--bg-surface))',
                                  'box-shadow':
                                    '0 0 0 1px color-mix(in oklab, var(--engine-maia) 28%, transparent) inset',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <Lightbulb
                                  class="h-3.5 w-3.5 shrink-0"
                                  style={{ color: 'var(--engine-maia)' }}
                                  aria-hidden="true"
                                />
                                <span>
                                  {tr('Move the highlighted piece on ', 'Mueve la pieza resaltada en ')}
                                  <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
                                    {hintSquare()}
                                  </strong>
                                  .
                                </span>
                              </div>
                            </Show>

                            <Show when={drill().status === 'wrong'}>
                              <div
                                aria-live="polite"
                                class="flex items-start gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[11.5px]"
                                style={{
                                  background: 'color-mix(in oklab, var(--state-warn) 12%, var(--bg-surface))',
                                  'box-shadow':
                                    '0 0 0 1px color-mix(in oklab, var(--state-warn) 30%, transparent) inset',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <AlertCircle
                                  class="mt-[1px] h-3.5 w-3.5 shrink-0"
                                  style={{ color: 'var(--state-warn)' }}
                                  aria-hidden="true"
                                />
                                <span>
                                  <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
                                    {drill().lastTriedSan
                                      ? formatSan(drill().lastTriedSan!, props.notation)
                                      : tr('That move', 'Esa jugada')}
                                  </strong>{' '}
                                  {tr(
                                    'isn’t the strongest — try again or use a hint.',
                                    'no es la más precisa — intenta otra vez o pide pista.'
                                  )}
                                </span>
                              </div>
                            </Show>

                            <Show when={drill().status === 'solved' || drill().status === 'revealed'}>
                              <div
                                aria-live="polite"
                                class="flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[11.5px] font-medium"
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
                                <Show
                                  when={drill().status === 'solved'}
                                  fallback={
                                    <Eye
                                      class="h-3.5 w-3.5 shrink-0"
                                      style={{ color: 'var(--text-secondary)' }}
                                      aria-hidden="true"
                                    />
                                  }
                                >
                                  <CheckCircle2
                                    class="h-3.5 w-3.5 shrink-0"
                                    style={{ color: 'var(--state-good)' }}
                                    aria-hidden="true"
                                  />
                                </Show>
                                <span>
                                  {drill().status === 'solved'
                                    ? tr('Spot on! Best move: ', '¡Exacto! Mejor jugada: ')
                                    : tr('Engine best move: ', 'Mejor jugada del motor: ')}
                                  <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
                                    {formatSan(mv().bestMoveSan ?? mv().bestMoveUci ?? '', props.notation)}
                                  </strong>
                                </span>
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
                                  <ArrowRight class="h-3 w-3" aria-hidden="true" />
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
                        );
                      }}
                    </Show>
                  </div>
                );
              }}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}
