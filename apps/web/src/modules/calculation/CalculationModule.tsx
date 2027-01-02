import {
  type BloodInspectFenData,
  type EngineEvaluation,
  findHangingPieces,
  formatEvalScore,
  formatSan,
  type PuzzleRecord,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  Cpu,
  FlipVertical2,
  Grid2x2,
  Lightbulb,
  Microscope,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Swords,
  Target,
  Trophy,
  X,
  Zap,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, type JSX, onCleanup, onMount, Show } from 'solid-js';
import {
  type BoardArrow,
  type BoardBrush,
  type BoardHighlight,
  ChessboardSolid,
} from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyDetails,
  DuPrettyTabs,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSwitch,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { isReducedMotionPreferred, loadDevandUiLazy } from '../../lib/devandRuntime';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, openInPlay, profile, showToast } from '../../store/appStore';

type DrillTab = 'coordinates' | 'colors' | 'hanging' | 'candidates';

interface CalculationStatsResponse {
  byDrill?: Record<
    string,
    {
      sessions: number;
      bestScore: number;
      avgAccuracy: number;
    }
  >;
}

interface ColorAttemptProof {
  square: string;
  actualLight: boolean;
  ok: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
const COORD_ROUND_SEC = 30;
const COORD_ROUND_MS = COORD_ROUND_SEC * 1000;
const BEST_COORD_KEY = 'dc-calc-best-coord';
const BEST_COLOR_STREAK_KEY = 'dc-calc-best-color-streak';
const BEST_HANGING_STREAK_KEY = 'dc-calc-best-hanging-streak';
const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';
const CAND_BRUSHES: readonly BoardBrush[] = ['green', 'blue', 'purple'];
const CAND_DOT_COLORS = ['var(--engine-sf)', 'var(--engine-maia)', 'var(--engine-lc0)'] as const;

function readStoredBest(key: string): number {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = Number.parseInt(raw ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeStoredBest(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(Math.max(0, Math.floor(value))));
  } catch {
    // ignore storage restrictions
  }
}

function randomSquare(exclude?: string): string {
  for (let i = 0; i < 6; i++) {
    const sq = FILES[Math.floor(Math.random() * 8)] + RANKS[Math.floor(Math.random() * 8)];
    if (sq !== exclude) return sq;
  }
  return exclude === 'e4' ? 'd5' : 'e4';
}

function isLightSquare(sq: string): boolean {
  const f = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const r = RANKS.indexOf(sq[1] as (typeof RANKS)[number]);
  return (f + r) % 2 === 1;
}

function isStreakMilestone(combo: number): boolean {
  return combo >= 3 && (combo === 3 || combo === 5 || combo % 5 === 0);
}

function formatParityProof(sq: string): string {
  const fileNum = FILES.indexOf(sq[0] as (typeof FILES)[number]) + 1;
  const rankNum = Number.parseInt(sq[1] ?? '1', 10);
  const sum = fileNum + rankNum;
  const isOdd = sum % 2 === 1;
  return tr(
    `${sq[0]}(${fileNum})+${rankNum}=${sum} ${isOdd ? 'odd' : 'even'}`,
    `${sq[0]}(${fileNum})+${rankNum}=${sum} ${isOdd ? 'impar' : 'par'}`
  );
}

function normalizeSanToken(token: string): string {
  return token
    .replace(/^\d+\.{1,3}/, '')
    .replace(/[+#!?.,;:()[\]]+/g, '')
    .trim()
    .toLowerCase();
}

function extractUserMoveTokens(raw: string): Set<string> {
  const tokens = raw
    .split(/[\s,;/]+/)
    .map(normalizeSanToken)
    .filter((tok) => tok.length >= 2);
  return new Set(tokens);
}

function matchesEngineMove(userTokens: Set<string>, sanEn: string): boolean {
  if (userTokens.size === 0 || !sanEn) return false;
  const enNorm = normalizeSanToken(sanEn);
  const esNorm = normalizeSanToken(formatSan(sanEn, 'es'));
  return userTokens.has(enNorm) || userTokens.has(esNorm);
}

function formatGamePhase(phase: string): string {
  const p = phase.toLowerCase();
  if (p === 'opening') return tr('Opening', 'Apertura');
  if (p === 'middlegame') return tr('Middlegame', 'Medio juego');
  if (p === 'endgame') return tr('Endgame', 'Final');
  return phase;
}

interface HudStatCardProps {
  label: string;
  value: number;
  suffix?: string;
  meta: string;
  accent?: string;
  highlight?: boolean;
  icon?: () => JSX.Element;
  valueRef?: (el: HTMLSpanElement) => void;
}

function HudStatCard(props: HudStatCardProps) {
  return (
    <div
      class="dc-row-card flex min-w-0 flex-col gap-1"
      data-active={props.highlight ? 'true' : undefined}
      style={{ padding: '10px 12px' }}
    >
      <div class="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
        <Show when={props.icon}>{(renderIcon) => renderIcon()()}</Show>
        <span class="truncate">{props.label}</span>
      </div>
      <span
        ref={props.valueRef}
        class="inline-flex min-h-[26px] items-baseline text-[21px] font-semibold leading-none tabular-nums"
        style={{
          'font-family': 'var(--app-mono-font)',
          color: props.accent ?? 'var(--text-primary)',
        }}
      >
        <DuRollingNumber value={props.value} suffix={props.suffix} />
      </span>
      <span class="min-h-[15px] truncate text-[11px] leading-tight text-[var(--text-muted)] tabular-nums">
        {props.meta}
      </span>
    </div>
  );
}

export function CalculationModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let statsAbort: AbortController | null = null;
  let hangingAbort: AbortController | null = null;
  let candAbort: AbortController | null = null;
  let evalAbort: AbortController | null = null;

  let coordTimerInterval: number | undefined;
  let coordTimerAnim: Animation | null = null;
  let coordFlashTimer: number | undefined;
  let coordCardFlashTimer: number | undefined;
  let colorFlashTimer: number | undefined;
  let colorPressTimer: number | undefined;
  let hangingFlashTimer: number | undefined;

  let roundBeatBest = false;
  let colorBatchHits = 0;
  let colorBatchStartedAt = Date.now();
  let hangingLoadedOnce = false;
  let candLoadedOnce = false;

  let coordBoardEl: HTMLDivElement | undefined;
  let coordOverlayEl: HTMLDivElement | undefined;
  let coordTimerBarEl: HTMLDivElement | undefined;
  let coordComboEl: HTMLSpanElement | undefined;
  let coordBestEl: HTMLSpanElement | undefined;

  let colorCardEl: HTMLDivElement | undefined;
  let colorComboEl: HTMLSpanElement | undefined;
  let colorBestEl: HTMLSpanElement | undefined;

  let hangingBoardEl: HTMLDivElement | undefined;
  let hangingDoneEl: HTMLDivElement | undefined;
  let hangingComboEl: HTMLSpanElement | undefined;
  let hangingBestEl: HTMLSpanElement | undefined;

  let candEvalWrapEl: HTMLDivElement | undefined;

  const [tab, setTab] = createSignal<DrillTab>('coordinates');

  // 1. 30s Coordinates Sprint state
  const [coordActive, setCoordActive] = createSignal(false);
  const [coordSeconds, setCoordSeconds] = createSignal(COORD_ROUND_SEC);
  const [coordTarget, setCoordTarget] = createSignal('e4');
  const [coordNextTarget, setCoordNextTarget] = createSignal('c6');
  const [coordScore, setCoordScore] = createSignal(0);
  const [coordTotal, setCoordTotal] = createSignal(0);
  const [coordCombo, setCoordCombo] = createSignal(0);
  const [coordBest, setCoordBest] = createSignal(readStoredBest(BEST_COORD_KEY));
  const [coordNewRecord, setCoordNewRecord] = createSignal(false);
  const [coordSqFlash, setCoordSqFlash] = createSignal<BoardHighlight | null>(null);
  const [coordCardFlash, setCoordCardFlash] = createSignal<'ok' | 'err' | null>(null);
  const [hideCoords, setHideCoords] = createSignal(true);
  const [coordOrient, setCoordOrient] = createSignal<'white' | 'black'>('white');

  // 2. Square Color Drill state
  const [colorTarget, setColorTarget] = createSignal('d5');
  const [colorScore, setColorScore] = createSignal(0);
  const [colorTotal, setColorTotal] = createSignal(0);
  const [colorCombo, setColorCombo] = createSignal(0);
  const [colorBestStreak, setColorBestStreak] = createSignal(readStoredBest(BEST_COLOR_STREAK_KEY));
  const [colorProof, setColorProof] = createSignal<ColorAttemptProof | null>(null);
  const [colorCardFlash, setColorCardFlash] = createSignal<'ok' | 'err' | null>(null);
  const [pressedColorBtn, setPressedColorBtn] = createSignal<'light' | 'dark' | null>(null);

  // 3. Loose / Hanging Pieces Scanner state
  const [loadingHanging, setLoadingHanging] = createSignal(false);
  const [scanFen, setScanFen] = createSignal(
    'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5'
  );
  const [hangingOrient, setHangingOrient] = createSignal<'white' | 'black'>('white');
  const [targetHangingSquares, setTargetHangingSquares] = createSignal<string[]>([]);
  const [bloodInspection, setBloodInspection] = createSignal<BloodInspectFenData | null>(null);
  const [foundSquares, setFoundSquares] = createSignal<string[]>([]);
  const [hangingHintSq, setHangingHintSq] = createSignal<string | null>(null);
  const [hangingWrongSq, setHangingWrongSq] = createSignal<string | null>(null);
  const [hangingFeedback, setHangingFeedback] = createSignal('');
  const [hangingCleared, setHangingCleared] = createSignal(0);
  const [hangingCombo, setHangingCombo] = createSignal(0);
  const [hangingBestStreak, setHangingBestStreak] = createSignal(readStoredBest(BEST_HANGING_STREAK_KEY));
  const [scanDone, setScanDone] = createSignal(false);

  // 4. Candidate Moves state
  const [loadingCandPos, setLoadingCandPos] = createSignal(false);
  const [candFen, setCandFen] = createSignal(
    'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 2 8'
  );
  const [candOrient, setCandOrient] = createSignal<'white' | 'black'>('white');
  const [candInput, setCandInput] = createSignal('');
  const [candPlan, setCandPlan] = createSignal('');
  const [candEval, setCandEval] = createSignal<EngineEvaluation | null>(null);
  const [candLoading, setCandLoading] = createSignal(false);
  const [focusedCandIdx, setFocusedCandIdx] = createSignal<number | null>(null);

  const drillTabOptions = createMemo(() => {
    const isEs = lang() === 'es';
    return [
      {
        id: 'coordinates' as const,
        label: isEs ? 'Coordenadas 30s' : '30s Coordinates',
        icon: () => <Target class="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: 'colors' as const,
        label: isEs ? 'Color de casilla' : 'Square Color',
        icon: () => <Grid2x2 class="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: 'hanging' as const,
        label: isEs ? 'Piezas sueltas' : 'Loose Pieces',
        icon: () => <ShieldAlert class="h-3.5 w-3.5" aria-hidden="true" />,
      },
      {
        id: 'candidates' as const,
        label: isEs ? 'Candidatas' : 'Candidate Moves',
        icon: () => <Cpu class="h-3.5 w-3.5" aria-hidden="true" />,
      },
    ];
  });

  const orientOptions = createMemo(() => [
    {
      id: 'white' as const,
      label: tr('White', 'Blancas'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#f4f2ec', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
    {
      id: 'black' as const,
      label: tr('Black', 'Negras'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#1e2127', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
  ]);

  const stopCoordTimerResources = () => {
    if (coordTimerInterval !== undefined) {
      window.clearInterval(coordTimerInterval);
      coordTimerInterval = undefined;
    }
    if (coordTimerAnim) {
      coordTimerAnim.cancel();
      coordTimerAnim = null;
    }
  };

  const stopCoordRound = () => {
    stopCoordTimerResources();
    setCoordActive(false);
    setCoordSeconds(COORD_ROUND_SEC);
    setCoordSqFlash(null);
    setCoordCardFlash(null);
  };

  const finishCoordRound = () => {
    stopCoordTimerResources();
    setCoordSeconds(0);
    setCoordActive(false);
    playChessSound('finish', soundOn());
    const finalScore = coordScore();
    const finalTotal = Math.max(1, coordTotal());
    if (finalScore > coordBest()) {
      setCoordBest(finalScore);
      writeStoredBest(BEST_COORD_KEY, finalScore);
    }
    queueMicrotask(() => triggerSpringPop(coordOverlayEl));
    void api
      .post('/api/calculation/log', {
        drillType: 'coordinates',
        score: finalScore,
        total: finalTotal,
        durationSec: COORD_ROUND_SEC,
      })
      .catch(() => {});
  };

  const startCoordRound = () => {
    stopCoordTimerResources();
    window.clearTimeout(coordFlashTimer);
    window.clearTimeout(coordCardFlashTimer);

    const firstSq = randomSquare();
    const nextSq = randomSquare(firstSq);
    roundBeatBest = false;
    setCoordNewRecord(false);
    setCoordScore(0);
    setCoordTotal(0);
    setCoordCombo(0);
    setCoordSeconds(COORD_ROUND_SEC);
    setCoordTarget(firstSq);
    setCoordNextTarget(nextSq);
    setCoordSqFlash(null);
    setCoordCardFlash(null);
    setCoordActive(true);

    const endAt = performance.now() + COORD_ROUND_MS;
    if (coordTimerBarEl && !isReducedMotionPreferred() && typeof coordTimerBarEl.animate === 'function') {
      coordTimerAnim = coordTimerBarEl.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
        duration: COORD_ROUND_MS,
        easing: 'linear',
        fill: 'forwards',
      });
    }

    coordTimerInterval = window.setInterval(() => {
      if (disposed) {
        stopCoordTimerResources();
        return;
      }
      const remainingMs = Math.max(0, endAt - performance.now());
      const nextSec = Math.ceil(remainingMs / 1000);
      if (nextSec !== coordSeconds()) {
        setCoordSeconds(nextSec);
      }
      if (remainingMs <= 0) {
        finishCoordRound();
      }
    }, 100);
  };

  const handleCoordClick = (sq: string) => {
    if (!coordActive()) return;
    setCoordTotal((t) => t + 1);
    window.clearTimeout(coordFlashTimer);
    window.clearTimeout(coordCardFlashTimer);

    if (sq === coordTarget()) {
      const nextScore = coordScore() + 1;
      const nextCombo = coordCombo() + 1;
      const prevBest = coordBest();

      setCoordScore(nextScore);
      setCoordCombo(nextCombo);

      // Pipeline next target immediately for <16ms arcade cadence
      const upcoming = coordNextTarget();
      setCoordTarget(upcoming);
      setCoordNextTarget(randomSquare(upcoming));

      setCoordSqFlash({ square: sq, brush: 'green' });
      coordFlashTimer = window.setTimeout(() => setCoordSqFlash(null), 150);

      setCoordCardFlash('ok');
      coordCardFlashTimer = window.setTimeout(() => setCoordCardFlash(null), 140);

      playChessSound('correct', soundOn());

      if (nextScore > prevBest) {
        setCoordBest(nextScore);
        writeStoredBest(BEST_COORD_KEY, nextScore);
        if (!roundBeatBest && prevBest > 0) {
          roundBeatBest = true;
          setCoordNewRecord(true);
          triggerSpringPop(coordBestEl);
        }
      }
      if (isStreakMilestone(nextCombo)) {
        triggerSpringPop(coordComboEl);
      }
    } else {
      setCoordCombo(0);
      setCoordSqFlash({ square: sq, brush: 'red' });
      coordFlashTimer = window.setTimeout(() => setCoordSqFlash(null), 220);

      setCoordCardFlash('err');
      coordCardFlashTimer = window.setTimeout(() => setCoordCardFlash(null), 220);

      playChessSound('wrong', soundOn());
      triggerErrorShake(coordBoardEl);
    }
  };

  const handleColorGuess = (guessLight: boolean) => {
    const target = colorTarget();
    const actualLight = isLightSquare(target);
    const ok = guessLight === actualLight;
    const nextTotal = colorTotal() + 1;
    const nextScore = colorScore() + (ok ? 1 : 0);

    setColorTotal(nextTotal);
    setColorScore(nextScore);
    setColorProof({ square: target, actualLight, ok });

    // Immediate next coordinate (synchronous, zero blur)
    setColorTarget(randomSquare(target));

    window.clearTimeout(colorFlashTimer);
    window.clearTimeout(colorPressTimer);
    setPressedColorBtn(guessLight ? 'light' : 'dark');
    colorPressTimer = window.setTimeout(() => setPressedColorBtn(null), 95);

    if (ok) {
      colorBatchHits++;
      const nextCombo = colorCombo() + 1;
      const prevBest = colorBestStreak();
      setColorCombo(nextCombo);
      setColorCardFlash('ok');
      colorFlashTimer = window.setTimeout(() => setColorCardFlash(null), 140);
      playChessSound('correct', soundOn());

      if (nextCombo > prevBest) {
        setColorBestStreak(nextCombo);
        writeStoredBest(BEST_COLOR_STREAK_KEY, nextCombo);
        if (prevBest > 0 && nextCombo === prevBest + 1) {
          triggerSpringPop(colorBestEl);
        }
      }
      if (isStreakMilestone(nextCombo)) {
        triggerSpringPop(colorComboEl);
      }
    } else {
      setColorCombo(0);
      setColorCardFlash('err');
      colorFlashTimer = window.setTimeout(() => setColorCardFlash(null), 220);
      playChessSound('wrong', soundOn());
      triggerErrorShake(colorCardEl);
    }

    if (nextTotal % 10 === 0) {
      const elapsedSec = Math.max(2, Math.round((Date.now() - colorBatchStartedAt) / 1000));
      const batchScore = colorBatchHits;
      colorBatchHits = 0;
      colorBatchStartedAt = Date.now();
      void api
        .post('/api/calculation/log', {
          drillType: 'square_color',
          score: batchScore,
          total: 10,
          durationSec: elapsedSec,
        })
        .catch(() => {});
    }
  };

  const resetColorSession = () => {
    window.clearTimeout(colorFlashTimer);
    setColorScore(0);
    setColorTotal(0);
    setColorCombo(0);
    setColorProof(null);
    setColorCardFlash(null);
    setColorTarget(randomSquare(colorTarget()));
    colorBatchHits = 0;
    colorBatchStartedAt = Date.now();
  };

  const loadHangingPosition = async (): Promise<boolean> => {
    hangingAbort?.abort();
    const ac = new AbortController();
    hangingAbort = ac;
    setLoadingHanging(true);
    setHangingHintSq(null);
    setHangingWrongSq(null);
    setHangingFeedback('');
    try {
      const res = await apiRequest<{
        fen: string;
        inspection: BloodInspectFenData;
        undefendedSquares: string[];
      }>('/api/calculation/hanging-position?minRating=900&maxRating=1750', { signal: ac.signal });
      if (disposed || ac.signal.aborted) return false;
      const undef =
        res.undefendedSquares?.length > 0
          ? res.undefendedSquares
          : res.inspection.hangingPieces.filter((h) => h.status === 'undefended').map((h) => h.square);
      setScanFen(res.fen);
      setHangingOrient(res.fen.split(' ')[1] === 'b' ? 'black' : 'white');
      setBloodInspection(res.inspection);
      setTargetHangingSquares(undef);
      setFoundSquares([]);
      setScanDone(false);
      hangingLoadedOnce = true;
      return true;
    } catch (err) {
      if (isAbortError(err) || disposed) return false;
      const fallback = 'r1bqk2r/pppp1ppp/2n5/4n3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5';
      const localFound = findHangingPieces(fallback).map((h) => h.square);
      setScanFen(fallback);
      setHangingOrient('white');
      setBloodInspection(null);
      setTargetHangingSquares(localFound);
      setFoundSquares([]);
      setScanDone(false);
      hangingLoadedOnce = true;
      return true;
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingHanging(false);
    }
  };

  const revealHangingHint = () => {
    if (scanDone()) return;
    const remaining = targetHangingSquares().filter((sq) => !foundSquares().includes(sq));
    if (remaining.length === 0) return;
    setHangingCombo(0);
    setHangingHintSq(remaining[0]);
    setHangingFeedback(
      tr(
        `Hint highlighted in amber (${remaining.length} remaining).`,
        `Pista resaltada en ámbar (${remaining.length} pendientes).`
      )
    );
  };

  const handleHangingClick = (sq: string) => {
    if (scanDone() || loadingHanging()) return;
    const targets = targetHangingSquares();
    window.clearTimeout(hangingFlashTimer);

    if (targets.includes(sq)) {
      if (!foundSquares().includes(sq)) {
        const next = [...foundSquares(), sq];
        const nextCombo = hangingCombo() + 1;
        const prevBest = hangingBestStreak();

        setFoundSquares(next);
        setHangingCombo(nextCombo);
        setHangingWrongSq(null);
        if (hangingHintSq() === sq) setHangingHintSq(null);

        if (nextCombo > prevBest) {
          setHangingBestStreak(nextCombo);
          writeStoredBest(BEST_HANGING_STREAK_KEY, nextCombo);
          if (prevBest > 0 && nextCombo === prevBest + 1) {
            triggerSpringPop(hangingBestEl);
          }
        }
        if (isStreakMilestone(nextCombo)) {
          triggerSpringPop(hangingComboEl);
        }

        if (next.length >= targets.length) {
          setScanDone(true);
          setHangingCleared((c) => c + 1);
          setHangingFeedback('');
          playChessSound('finish', soundOn());
          queueMicrotask(() => triggerSpringPop(hangingDoneEl));
          void api
            .post('/api/calculation/log', {
              drillType: 'hanging_scanner',
              score: next.length,
              total: targets.length,
              durationSec: 15,
            })
            .catch(() => {});
        } else {
          playChessSound('correct', soundOn());
          setHangingFeedback(
            tr(
              `${sq} is undefended! ${targets.length - next.length} more to find.`,
              `¡${sq} está indefensa! Faltan ${targets.length - next.length}.`
            )
          );
        }
      }
    } else {
      setHangingCombo(0);
      setHangingWrongSq(sq);
      hangingFlashTimer = window.setTimeout(() => setHangingWrongSq(null), 280);
      playChessSound('wrong', soundOn());
      triggerErrorShake(hangingBoardEl);
      setHangingFeedback(
        tr(
          `${sq} is defended or empty. Look for attacked pieces with zero defenders.`,
          `${sq} está defendida o vacía. Busca piezas atacadas sin defensores.`
        )
      );
    }
  };

  const loadCandidatePosition = async (): Promise<boolean> => {
    candAbort?.abort();
    evalAbort?.abort();
    const ac = new AbortController();
    candAbort = ac;
    setCandLoading(false);
    setLoadingCandPos(true);
    try {
      const res = await apiRequest<{ puzzle?: PuzzleRecord | null; puzzles?: PuzzleRecord[] }>(
        '/api/puzzles/next?mode=theme&theme=middlegame&minRating=1200&maxRating=1850&limit=1',
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return false;
      const picked = res.puzzles?.[0] ?? res.puzzle;
      if (picked) {
        const c = new Chess(picked.fen);
        const first = picked.movesUci[0];
        if (first && first.length >= 4) {
          c.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
        }
        const nextFen = c.fen();
        setCandFen(nextFen);
        setCandOrient(nextFen.split(' ')[1] === 'b' ? 'black' : 'white');
      }
      candLoadedOnce = true;
      setCandInput('');
      setCandPlan('');
      setCandEval(null);
      setFocusedCandIdx(null);
      return true;
    } catch (err) {
      if (isAbortError(err)) return false;
      candLoadedOnce = true;
      return true;
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingCandPos(false);
    }
  };

  const revealCandidates = async (): Promise<boolean> => {
    evalAbort?.abort();
    const ac = new AbortController();
    evalAbort = ac;
    setCandLoading(true);
    try {
      const ev = await apiRequest<EngineEvaluation>('/api/engines/evaluate', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          fen: candFen(),
          depth: 16,
          multiPv: 3,
        }),
      });
      if (disposed || ac.signal.aborted) return false;
      setCandEval(ev);
      setFocusedCandIdx(null);
      queueMicrotask(() => triggerSpringPop(candEvalWrapEl));
      void api
        .post('/api/calculation/log', {
          drillType: 'candidates',
          score: 1,
          total: 1,
          durationSec: 60,
        })
        .catch(() => {});
      return true;
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Engine evaluation failed.', 'Error al evaluar con el motor.'), 'err');
      }
      return false;
    } finally {
      if (!disposed && !ac.signal.aborted) setCandLoading(false);
    }
  };

  const openHangingInPlay = () => {
    const fen = scanFen();
    const turnColor = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    openInPlay({
      fen,
      color: turnColor,
      title: tr('Loose Pieces Position', 'Posición de piezas sueltas'),
    });
  };

  const openHangingInAnalysis = () => {
    openInAnalysis({
      fen: scanFen(),
      title: tr('Loose Pieces Position', 'Posición de piezas sueltas'),
    });
  };

  const openCandInPlay = () => {
    const fen = candFen();
    const turnColor = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    openInPlay({
      fen,
      color: turnColor,
      title: tr('Candidate Moves Position', 'Posición de jugadas candidatas'),
    });
  };

  const openCandInAnalysis = () => {
    openInAnalysis({
      fen: candFen(),
      title: tr('Candidate Moves Position', 'Posición de jugadas candidatas'),
    });
  };

  const handleTabChange = (nextTab: DrillTab) => {
    if (tab() === 'coordinates' && nextTab !== 'coordinates' && coordActive()) {
      stopCoordRound();
    }
    setTab(nextTab);
  };

  onMount(() => {
    // Pre-warm lazy rolling odometer chunk once Board Vision opens (zero cold Home boot cost)
    void loadDevandUiLazy();

    // Hydrate persisted Best records from local SQLite stats
    statsAbort = new AbortController();
    void apiRequest<CalculationStatsResponse>('/api/calculation/stats', { signal: statsAbort.signal })
      .then((res) => {
        if (disposed) return;
        const dbCoordBest = res.byDrill?.coordinates?.bestScore ?? 0;
        if (dbCoordBest > coordBest()) {
          setCoordBest(dbCoordBest);
          writeStoredBest(BEST_COORD_KEY, dbCoordBest);
        }
      })
      .catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (document.querySelector('dialog[open]')) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;

      const currentTab = tab();
      const key = e.key;
      const lower = key.toLowerCase();

      if (currentTab === 'colors') {
        if (key === 'ArrowLeft' || lower === 'l') {
          e.preventDefault();
          handleColorGuess(true);
        } else if (key === 'ArrowRight' || lower === 'd') {
          e.preventDefault();
          handleColorGuess(false);
        } else if (lower === 'r') {
          e.preventDefault();
          resetColorSession();
        }
        return;
      }

      if (currentTab === 'coordinates') {
        if (key === 'Escape' && coordActive()) {
          e.preventDefault();
          stopCoordRound();
        } else if (lower === 'r') {
          e.preventDefault();
          startCoordRound();
        } else if (lower === 'f') {
          e.preventDefault();
          setCoordOrient((o) => (o === 'white' ? 'black' : 'white'));
        } else if (
          key === ' ' &&
          !coordActive() &&
          tag !== 'BUTTON' &&
          tag !== 'A' &&
          !target?.closest('button, [role="tab"], [role="switch"]')
        ) {
          e.preventDefault();
          startCoordRound();
        }
        return;
      }

      if (currentTab === 'hanging') {
        if (lower === 'n') {
          e.preventDefault();
          void loadHangingPosition();
        } else if (lower === 'h') {
          e.preventDefault();
          revealHangingHint();
        } else if (lower === 'f') {
          e.preventDefault();
          setHangingOrient((o) => (o === 'white' ? 'black' : 'white'));
        } else if (lower === 'p') {
          e.preventDefault();
          openHangingInPlay();
        } else if (lower === 'a') {
          e.preventDefault();
          openHangingInAnalysis();
        }
        return;
      }

      if (currentTab === 'candidates') {
        if (lower === 'n') {
          e.preventDefault();
          void loadCandidatePosition();
        } else if (lower === 'f') {
          e.preventDefault();
          setCandOrient((o) => (o === 'white' ? 'black' : 'white'));
        } else if (lower === 'p') {
          e.preventDefault();
          openCandInPlay();
        } else if (lower === 'a') {
          e.preventDefault();
          openCandInAnalysis();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      stopCoordTimerResources();
      window.clearTimeout(coordFlashTimer);
      window.clearTimeout(coordCardFlashTimer);
      window.clearTimeout(colorFlashTimer);
      window.clearTimeout(colorPressTimer);
      window.clearTimeout(hangingFlashTimer);
      statsAbort?.abort();
      hangingAbort?.abort();
      candAbort?.abort();
      evalAbort?.abort();
    });
  });

  createEffect(() => {
    const current = tab();
    if (current === 'hanging' && !hangingLoadedOnce) void loadHangingPosition();
    if (current === 'candidates' && !candLoadedOnce) void loadCandidatePosition();
  });

  const coordAccuracy = createMemo(() => {
    const tot = coordTotal();
    return tot > 0 ? Math.round((coordScore() / tot) * 100) : 100;
  });

  const colorAccuracy = createMemo(() => {
    const tot = colorTotal();
    return tot > 0 ? Math.round((colorScore() / tot) * 100) : 100;
  });

  const coordHighlights = createMemo<BoardHighlight[]>(() => {
    const flash = coordSqFlash();
    return flash ? [flash] : [];
  });

  const hangingHighlights = createMemo<BoardHighlight[]>(() => {
    const list: BoardHighlight[] = foundSquares().map((sq) => ({ square: sq, brush: 'green' as const }));
    const hint = hangingHintSq();
    if (hint && !foundSquares().includes(hint)) {
      list.push({ square: hint, brush: 'yellow' });
    }
    const wrong = hangingWrongSq();
    if (wrong) {
      list.push({ square: wrong, brush: 'red' });
    }
    return list;
  });

  const userCandidateTokens = createMemo(() => extractUserMoveTokens(candInput()));

  const matchedCandidateCount = createMemo(() => {
    const ev = candEval();
    const tokens = userCandidateTokens();
    if (!ev || tokens.size === 0) return 0;
    return ev.lines.filter((line) => matchesEngineMove(tokens, line.pvSan[0] ?? '')).length;
  });

  const candArrows = createMemo<BoardArrow[]>(() => {
    const lines = candEval()?.lines ?? [];
    if (lines.length === 0) return [];
    const focused = focusedCandIdx();
    if (focused !== null) {
      const mv = lines[focused]?.pvUci[0];
      if (!mv || mv.length < 4) return [];
      return [
        {
          from: mv.slice(0, 2),
          to: mv.slice(2, 4),
          brush: CAND_BRUSHES[focused] ?? 'green',
        },
      ];
    }
    const out: BoardArrow[] = [];
    for (let i = 0; i < Math.min(3, lines.length); i++) {
      const mv = lines[i]?.pvUci[0];
      if (mv && mv.length >= 4) {
        out.push({
          from: mv.slice(0, 2),
          to: mv.slice(2, 4),
          brush: CAND_BRUSHES[i] ?? 'green',
        });
      }
    }
    return out;
  });

  const coordTimerColor = () => {
    if (!coordActive()) return 'var(--accent)';
    if (coordSeconds() <= 5) return 'var(--state-danger)';
    if (coordSeconds() <= 10) return 'var(--state-warn)';
    return 'var(--accent)';
  };

  const cardRingStyle = (flash: 'ok' | 'err' | null) => {
    if (flash === 'ok') {
      return {
        'border-color': 'color-mix(in oklab, var(--state-good) 60%, transparent)',
        'box-shadow': '0 0 0 1px color-mix(in oklab, var(--state-good) 35%, transparent) inset',
      };
    }
    if (flash === 'err') {
      return {
        'border-color': 'color-mix(in oklab, var(--state-danger) 62%, transparent)',
        'box-shadow': '0 0 0 1px color-mix(in oklab, var(--state-danger) 35%, transparent) inset',
      };
    }
    return undefined;
  };

  const shortcutHint = () => {
    switch (tab()) {
      case 'coordinates':
        return tr('Space start · R restart · F flip', 'Espacio iniciar · R reiniciar · F girar');
      case 'colors':
        return tr('L / ← Light · D / → Dark · R reset', 'L / ← Clara · D / → Oscura · R reiniciar');
      case 'hanging':
        return tr(
          'N next · H hint · F flip · P play · A analyze',
          'N sig. · H pista · F girar · P jugar · A analizar'
        );
      case 'candidates':
        return tr(
          'Ctrl+Enter evaluate · N next · P play · A analyze',
          'Ctrl+Enter evaluar · N sig. · P jugar · A analizar'
        );
    }
  };

  const handleCandidateKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!candLoading()) void revealCandidates();
    }
  };

  return (
    <div class="space-y-3">
      {/* Stable single-row drill selector (DuPrettyTabs plain — CSS Anchor indicator, zero layout shift) */}
      <div class="flex min-h-[36px] flex-wrap items-center justify-between gap-2">
        <DuPrettyTabs
          size="sm"
          variant="plain"
          ariaLabel={tr('Board vision and calculation drills', 'Ejercicios de visualización y cálculo')}
          value={tab()}
          onChange={handleTabChange}
          options={drillTabOptions()}
        />
        <span class="hidden items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] md:inline-flex">
          {shortcutHint()}
        </span>
      </div>

      {/* Consistent 12-col (6 + 6) stage across ALL 4 drills for 0px layout shift on tab switch */}
      <Show when={tab() === 'coordinates'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div ref={coordBoardEl} class="relative w-full" style={{ 'max-width': '540px' }}>
              <ChessboardSolid
                fen="8/8/8/8/8/8/8/8 w - - 0 1"
                orientation={coordOrient()}
                interactive={false}
                coordinates={!hideCoords()}
                highlightedSquares={coordHighlights()}
                onSquareClick={handleCoordClick}
                maxWidth={540}
              />
              <Show when={!coordActive()}>
                <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
                  <div
                    ref={coordOverlayEl}
                    class="pointer-events-auto flex max-w-[300px] flex-col items-center gap-2 rounded-[14px] px-5 py-4 text-center"
                    style={{
                      background:
                        'color-mix(in oklab, var(--md-sys-color-surface-container-low) 92%, transparent)',
                      'backdrop-filter': 'blur(10px)',
                      'box-shadow':
                        '0 0 0 1px var(--border-strong) inset, 0 14px 32px -12px rgba(0, 0, 0, 0.35)',
                    }}
                  >
                    <Show when={coordNewRecord() && coordTotal() > 0}>
                      <DuBadge tone="success" size="xs" icon={() => <Trophy class="h-3 w-3" />}>
                        {tr('New personal best!', '¡Nuevo récord personal!')}
                      </DuBadge>
                    </Show>
                    <span class="text-[14px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {coordTotal() > 0
                        ? tr(
                            `Time up · ${coordScore()} hits (${coordAccuracy()}%)`,
                            `Tiempo · ${coordScore()} aciertos (${coordAccuracy()}%)`
                          )
                        : tr('30-Second Coordinate Sprint', 'Sprint de coordenadas (30s)')}
                    </span>
                    <span class="text-[12px] text-[var(--text-secondary)]">
                      {tr(
                        'Click each called square as fast as you can.',
                        'Haz clic en cada casilla indicada lo más rápido posible.'
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={startCoordRound}
                      class="style-7 slim rounded primary-container on-primary-container-text mt-1 anim-ripple"
                    >
                      <Play class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {coordTotal() > 0
                          ? tr('Play again (30s)', 'Jugar otra vez (30s)')
                          : tr('Start 30s Sprint', 'Iniciar sprint 30s')}
                      </span>
                    </button>
                  </div>
                </div>
              </Show>
            </div>
          </div>

          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '18px', gap: '14px' }}
          >
            {/* Header + GPU-composited scaleX countdown bar */}
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                    {tr('Find the square', 'Encuentra la casilla')}
                  </span>
                  <DuBadge tone={coordActive() ? 'primary' : 'neutral'} size="xs">
                    {coordActive()
                      ? tr('Live', 'En curso')
                      : coordTotal() > 0
                        ? tr('Done', 'Fin')
                        : tr('Ready', 'Listo')}
                  </DuBadge>
                </div>
                <span
                  class="text-[20px] font-semibold leading-none tabular-nums"
                  style={{
                    'font-family': 'var(--app-mono-font)',
                    color: coordTimerColor(),
                  }}
                >
                  <DuRollingNumber value={coordSeconds()} suffix="s" />
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={tr('30-second countdown', 'Cuenta regresiva de 30 segundos')}
                aria-valuemin={0}
                aria-valuemax={COORD_ROUND_SEC}
                aria-valuenow={coordSeconds()}
                aria-valuetext={`${coordSeconds()}s`}
                class="h-2 w-full overflow-hidden rounded-full"
                style={{
                  background: 'color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)',
                }}
              >
                <div
                  ref={coordTimerBarEl}
                  class="h-full w-full rounded-full"
                  style={{
                    'transform-origin': 'left center',
                    transform:
                      coordActive() && !isReducedMotionPreferred()
                        ? 'scaleX(1)'
                        : `scaleX(${(coordSeconds() / COORD_ROUND_SEC).toFixed(4)})`,
                    background: coordTimerColor(),
                    transition: 'background-color 220ms ease',
                    'will-change': coordActive() ? 'transform' : 'auto',
                  }}
                />
              </div>
            </div>

            {/* Zero-blur synchronous target coordinate (<16ms swap) */}
            <div
              class="dc-row-card flex flex-col items-center justify-center gap-1.5"
              style={{
                padding: '24px 16px',
                ...cardRingStyle(coordCardFlash()),
              }}
            >
              <span
                class="text-[48px] font-bold leading-none tracking-tight text-[var(--text-primary)] tabular-nums select-none"
                style={{ 'font-family': 'var(--app-mono-font)' }}
              >
                {coordTarget()}
              </span>
              <span class="min-h-[18px] text-[12px] text-[var(--text-secondary)] tabular-nums">
                <Show
                  when={coordActive()}
                  fallback={tr('Press Space or Start to begin.', 'Pulsa Espacio o Iniciar para comenzar.')}
                >
                  {tr('Next:', 'Siguiente:')}{' '}
                  <strong
                    class="font-semibold text-[var(--text-primary)]"
                    style={{ 'font-family': 'var(--app-mono-font)' }}
                  >
                    {coordNextTarget()}
                  </strong>
                </Show>
              </span>
            </div>

            {/* Score / Best / Combo rolling HUD */}
            <div class="grid grid-cols-3 gap-2">
              <HudStatCard
                label={tr('Score', 'Puntos')}
                value={coordScore()}
                meta={
                  coordTotal() > 0
                    ? `${coordAccuracy()}% · ${coordScore()}/${coordTotal()}`
                    : tr('0 clicks', '0 clics')
                }
              />
              <HudStatCard
                label={tr('Best', 'Récord')}
                value={coordBest()}
                meta={tr('30s record', 'Récord 30s')}
                accent="var(--accent)"
                icon={() => <Trophy class="h-3 w-3 shrink-0" aria-hidden="true" />}
                valueRef={(el) => {
                  coordBestEl = el;
                }}
              />
              <HudStatCard
                label={tr('Combo', 'Racha')}
                value={coordCombo()}
                suffix={coordCombo() >= 3 ? '×' : undefined}
                meta={coordCombo() >= 3 ? tr('On fire', 'En racha') : tr('No misses', 'Sin fallos')}
                highlight={coordCombo() >= 3}
                accent={coordCombo() >= 3 ? 'var(--state-good)' : undefined}
                icon={() => <Zap class="h-3 w-3 shrink-0" aria-hidden="true" />}
                valueRef={(el) => {
                  coordComboEl = el;
                }}
              />
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3">
              <DuSwitch
                checked={hideCoords()}
                onChange={setHideCoords}
                label={tr('Hide board coordinates', 'Ocultar coordenadas')}
              />

              <DuPrettyChoice
                compact
                ariaLabel={tr('Board orientation', 'Orientación del tablero')}
                value={coordOrient()}
                onChange={setCoordOrient}
                options={orientOptions()}
              />
            </div>

            {/* Fixed-height footer row — 0px shift between idle and live */}
            <div class="flex min-h-[36px] items-center gap-2">
              <Show
                when={coordActive()}
                fallback={
                  <button
                    type="button"
                    onClick={startCoordRound}
                    class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center anim-ripple"
                  >
                    <Play class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {coordTotal() > 0
                        ? tr('Play again (30s)', 'Jugar otra vez (30s)')
                        : tr('Start 30s Sprint', 'Iniciar sprint 30s')}
                    </span>
                    <kbd class="dc-kbd hidden sm:inline-flex">{tr('Space', 'Espacio')}</kbd>
                  </button>
                }
              >
                <button
                  type="button"
                  onClick={startCoordRound}
                  class="dc-tool-btn dc-tool-btn--tonal flex-1 justify-center"
                  style={{ 'block-size': '34px' }}
                >
                  <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Restart', 'Reiniciar')}</span>
                  <kbd class="dc-kbd hidden sm:inline-flex">R</kbd>
                </button>
                <button
                  type="button"
                  onClick={stopCoordRound}
                  class="dc-tool-btn dc-tool-btn--tonal justify-center px-3"
                  style={{ 'block-size': '34px' }}
                  aria-label={tr('Stop sprint', 'Detener sprint')}
                >
                  <X class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Stop', 'Detener')}</span>
                  <kbd class="dc-kbd hidden sm:inline-flex">Esc</kbd>
                </button>
              </Show>
            </div>
          </section>
        </div>
      </Show>

      <Show when={tab() === 'colors'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <section
              class="content-box surface-container-low w-full text-center"
              style={{ 'max-width': '540px', padding: '20px', gap: '16px' }}
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                  {tr('Square Color Drill', 'Color de casilla')}
                </span>
                <DuBadge tone="primary" size="xs" mono>
                  L / ← · D / →
                </DuBadge>
              </div>

              {/* Zero-blur instant target coordinate */}
              <div
                ref={colorCardEl}
                class="dc-row-card flex flex-col items-center justify-center gap-2"
                style={{
                  padding: '38px 16px',
                  ...cardRingStyle(colorCardFlash()),
                }}
              >
                <span
                  class="text-[56px] font-bold leading-none tracking-tight text-[var(--text-primary)] tabular-nums select-none"
                  style={{ 'font-family': 'var(--app-mono-font)' }}
                >
                  {colorTarget()}
                </span>
                <span class="min-h-[18px] text-[12px] text-[var(--text-secondary)]">
                  {tr('Light or dark square?', '¿Casilla clara u oscura?')}
                </span>
              </div>

              {/* High-contrast arcade Light & Dark buttons (AAA in both Light & Dark themes) */}
              <div class="grid w-full grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleColorGuess(true)}
                  class="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-3 text-[13.5px] font-semibold transition-[filter,transform] duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-95 active:scale-[0.97]"
                  style={{
                    background: '#f2eee6',
                    color: '#16181d',
                    border: '1px solid color-mix(in oklab, var(--md-sys-color-on-surface) 24%, transparent)',
                    transform:
                      pressedColorBtn() === 'light' && !isReducedMotionPreferred()
                        ? 'scale(0.97)'
                        : undefined,
                  }}
                >
                  <span
                    class="h-3 w-3 shrink-0 rounded-[3px]"
                    style={{ background: '#ffffff', border: '1px solid rgba(22, 24, 29, 0.28)' }}
                    aria-hidden="true"
                  />
                  <span>{tr('Light', 'Clara')}</span>
                  <kbd
                    class="rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold"
                    style={{ background: 'rgba(22, 24, 29, 0.1)', color: '#16181d' }}
                  >
                    L
                  </kbd>
                  <kbd
                    class="hidden rounded px-1 py-0.5 text-[10px] font-mono font-semibold sm:inline-block"
                    style={{ background: 'rgba(22, 24, 29, 0.08)', color: '#16181d' }}
                  >
                    ←
                  </kbd>
                </button>
                <button
                  type="button"
                  onClick={() => handleColorGuess(false)}
                  class="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-3 text-[13.5px] font-semibold transition-[filter,transform] duration-100 [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-110 active:scale-[0.97]"
                  style={{
                    background: '#22262e',
                    color: '#f5f2eb',
                    border: '1px solid color-mix(in oklab, var(--md-sys-color-on-surface) 24%, transparent)',
                    transform:
                      pressedColorBtn() === 'dark' && !isReducedMotionPreferred() ? 'scale(0.97)' : undefined,
                  }}
                >
                  <span
                    class="h-3 w-3 shrink-0 rounded-[3px]"
                    style={{ background: '#111318', border: '1px solid rgba(245, 242, 235, 0.32)' }}
                    aria-hidden="true"
                  />
                  <span>{tr('Dark', 'Oscura')}</span>
                  <kbd
                    class="rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold"
                    style={{ background: 'rgba(245, 242, 235, 0.14)', color: '#f5f2eb' }}
                  >
                    D
                  </kbd>
                  <kbd
                    class="hidden rounded px-1 py-0.5 text-[10px] font-mono font-semibold sm:inline-block"
                    style={{ background: 'rgba(245, 242, 235, 0.1)', color: '#f5f2eb' }}
                  >
                    →
                  </kbd>
                </button>
              </div>

              {/* Fixed-height live answer proof bar (0px shift) */}
              <div
                class="flex min-h-[36px] items-center justify-center gap-2 rounded-[9px] px-3 py-1.5 text-[12px]"
                style={{ background: 'var(--bg-elevated)' }}
                aria-live="polite"
              >
                <Show
                  when={colorProof()}
                  fallback={
                    <span class="text-[var(--text-secondary)]">
                      {tr(
                        'Use L / D or ← / → keys for instant drills.',
                        'Usa L / D o ← / → para entrenar al instante.'
                      )}
                    </span>
                  }
                >
                  {(proof) => (
                    <>
                      <span
                        class="h-3.5 w-3.5 shrink-0 rounded-[3px]"
                        style={{
                          background: proof().actualLight ? '#f2eee6' : '#22262e',
                          border:
                            '1px solid color-mix(in oklab, var(--md-sys-color-on-surface) 28%, transparent)',
                        }}
                        aria-hidden="true"
                      />
                      <span
                        class="font-semibold"
                        style={{
                          color: proof().ok ? 'var(--state-good)' : 'var(--state-danger)',
                        }}
                      >
                        {proof().square}: {proof().actualLight ? tr('light', 'clara') : tr('dark', 'oscura')}
                      </span>
                      <span class="text-[var(--text-muted)]">·</span>
                      <span class="truncate text-[var(--text-secondary)] tabular-nums">
                        {proof().ok ? tr('Correct', 'Acierto') : formatParityProof(proof().square)}
                      </span>
                    </>
                  )}
                </Show>
              </div>
            </section>
          </div>

          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '18px', gap: '14px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                {tr('Session HUD', 'Marcador de sesión')}
              </span>
              <button
                type="button"
                onClick={resetColorSession}
                class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact"
              >
                <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Reset', 'Reiniciar')}</span>
                <kbd class="dc-kbd hidden sm:inline-flex">R</kbd>
              </button>
            </div>

            <div class="grid grid-cols-3 gap-2">
              <HudStatCard
                label={tr('Score', 'Puntos')}
                value={colorScore()}
                meta={
                  colorTotal() > 0
                    ? `${colorAccuracy()}% · ${colorScore()}/${colorTotal()}`
                    : tr('0 answers', '0 respuestas')
                }
              />
              <HudStatCard
                label={tr('Best', 'Récord')}
                value={colorBestStreak()}
                meta={tr('Best streak', 'Mejor racha')}
                accent="var(--accent)"
                icon={() => <Trophy class="h-3 w-3 shrink-0" aria-hidden="true" />}
                valueRef={(el) => {
                  colorBestEl = el;
                }}
              />
              <HudStatCard
                label={tr('Combo', 'Racha')}
                value={colorCombo()}
                suffix={colorCombo() >= 3 ? '×' : undefined}
                meta={colorCombo() >= 3 ? tr('On fire', 'En racha') : tr('Current run', 'Racha actual')}
                highlight={colorCombo() >= 3}
                accent={colorCombo() >= 3 ? 'var(--state-good)' : undefined}
                icon={() => <Zap class="h-3 w-3 shrink-0" aria-hidden="true" />}
                valueRef={(el) => {
                  colorComboEl = el;
                }}
              />
            </div>

            <DuPrettyDetails
              icon={() => <Lightbulb class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />}
              summary={tr('Quick parity rule', 'Regla rápida de paridad')}
              badge={tr('a1 = dark', 'a1 = oscura')}
            >
              <p class="m-0 pt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                {tr(
                  'Assign a=1 through h=8 and add the rank number. An odd sum is always a light square (e.g. e4 → 5+4=9 → light); an even sum is always dark (e.g. c5 → 3+5=8 → dark).',
                  'Asigna a=1 hasta h=8 y suma la fila. Una suma impar siempre es casilla clara (ej. e4 → 5+4=9 → clara); una suma par siempre es oscura (ej. c5 → 3+5=8 → oscura).'
                )}
              </p>
            </DuPrettyDetails>
          </section>
        </div>
      </Show>

      <Show when={tab() === 'hanging'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div ref={hangingBoardEl} class="w-full" style={{ 'max-width': '540px' }}>
              <DuSkeletonReveal loading={loadingHanging()} variant="board">
                <ChessboardSolid
                  fen={scanFen()}
                  orientation={hangingOrient()}
                  interactive={false}
                  highlightedSquares={hangingHighlights()}
                  onSquareClick={handleHangingClick}
                  maxWidth={540}
                />
              </DuSkeletonReveal>
            </div>
          </div>

          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '18px', gap: '14px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                <ShieldAlert class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span>{tr('Undefended Pieces', 'Piezas sin defensa')}</span>
              </div>
              <div class="flex items-center gap-1.5">
                <DuBadge tone={scanDone() ? 'success' : 'primary'} size="xs">
                  {scanFen().split(' ')[1] === 'b'
                    ? tr('Black to move', 'Juegan Negras')
                    : tr('White to move', 'Juegan Blancas')}
                </DuBadge>
                <button
                  type="button"
                  onClick={() => setHangingOrient((o) => (o === 'white' ? 'black' : 'white'))}
                  class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact dc-tool-btn--icon"
                  title={tr('Flip board (F)', 'Girar tablero (F)')}
                  aria-label={tr('Flip board', 'Girar tablero')}
                >
                  <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2">
              <HudStatCard
                label={tr('Found', 'Detectadas')}
                value={foundSquares().length}
                suffix={`/${targetHangingSquares().length}`}
                meta={
                  hangingCleared() === 1
                    ? tr('1 board cleared', '1 tablero listo')
                    : tr(`${hangingCleared()} boards`, `${hangingCleared()} tableros`)
                }
              />
              <HudStatCard
                label={tr('Best', 'Récord')}
                value={hangingBestStreak()}
                meta={tr('Clean streak', 'Mejor racha')}
                accent="var(--accent)"
                icon={() => <Trophy class="h-3 w-3 shrink-0" aria-hidden="true" />}
                valueRef={(el) => {
                  hangingBestEl = el;
                }}
              />
              <HudStatCard
                label={tr('Combo', 'Racha')}
                value={hangingCombo()}
                suffix={hangingCombo() >= 3 ? '×' : undefined}
                meta={hangingCombo() >= 3 ? tr('Sharp eye', 'Ojo clínico') : tr('No misses', 'Sin fallos')}
                highlight={hangingCombo() >= 3}
                accent={hangingCombo() >= 3 ? 'var(--state-good)' : undefined}
                icon={() => <Zap class="h-3 w-3 shrink-0" aria-hidden="true" />}
                valueRef={(el) => {
                  hangingComboEl = el;
                }}
              />
            </div>

            {/* Fixed-height inspection & found-squares chip row */}
            <div class="flex min-h-[26px] flex-wrap items-center gap-1.5">
              <Show when={bloodInspection()}>
                {(ins) => (
                  <>
                    <DuBadge tone="neutral" size="xs">
                      {tr('Phase:', 'Fase:')} {formatGamePhase(ins().phase)}
                    </DuBadge>
                    <DuBadge tone="neutral" size="xs" mono>
                      {tr('Material:', 'Material:')} {ins().material.white} vs {ins().material.black}
                    </DuBadge>
                  </>
                )}
              </Show>
              <For each={foundSquares()}>
                {(sq) => (
                  <DuBadge tone="success" size="xs" mono>
                    {sq}
                  </DuBadge>
                )}
              </For>
            </div>

            {/* Fixed-height status/completion slot (0px vertical layout shift) */}
            <div class="min-h-[44px]" aria-live="polite">
              <Show
                when={scanDone()}
                fallback={
                  <div
                    class="flex min-h-[44px] items-center rounded-[10px] px-3 py-2 text-[12.5px] leading-snug text-[var(--text-secondary)]"
                    style={{ background: 'var(--bg-elevated)' }}
                  >
                    {hangingFeedback() ||
                      tr(
                        'Click every attacked piece (White or Black) with zero defenders.',
                        'Haz clic sobre cada pieza atacada (blanca o negra) con cero defensores.'
                      )}
                  </div>
                }
              >
                <div
                  ref={hangingDoneEl}
                  class="flex min-h-[44px] items-center gap-2 rounded-[10px] px-3 py-2 text-[12.5px] font-medium text-[var(--text-primary)]"
                  style={{
                    background: 'color-mix(in oklab, var(--state-good) 14%, var(--bg-elevated))',
                    'box-shadow': '0 0 0 1px color-mix(in oklab, var(--state-good) 32%, transparent) inset',
                  }}
                >
                  <CheckCircle2
                    class="h-4 w-4 shrink-0"
                    style={{ color: 'var(--state-good)' }}
                    aria-hidden="true"
                  />
                  <span>
                    {tr('Scan complete', 'Escaneo completo')} ({targetHangingSquares().join(', ')}).
                  </span>
                </div>
              </Show>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <DuAsyncButton
                compact
                label={tr('Next Position', 'Nueva posición')}
                loadingLabel={tr('Loading…', 'Cargando…')}
                successLabel={tr('Loaded', 'Lista')}
                icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={loadHangingPosition}
                class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
              />
              <button
                type="button"
                disabled={scanDone() || loadingHanging()}
                onClick={revealHangingHint}
                aria-keyshortcuts="h"
                title={tr('Hint (H)', 'Pista (H)')}
                class="dc-tool-btn dc-tool-btn--tonal"
                style={{ 'block-size': '32px' }}
              >
                <Lightbulb class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Hint', 'Pista')}</span>
                <kbd class="dc-kbd hidden sm:inline-flex">H</kbd>
              </button>
            </div>

            <div
              class="flex flex-wrap items-center gap-1.5 pt-2.5"
              style={{ 'border-top': '1px solid var(--border-subtle)' }}
            >
              <button
                type="button"
                disabled={loadingHanging()}
                onClick={openHangingInPlay}
                aria-keyshortcuts="p"
                title={tr('Play vs Engine (P)', 'Jugar vs Motor (P)')}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
              >
                <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Play vs Engine', 'Jugar vs Motor')}</span>
                <kbd class="dc-kbd hidden sm:inline-flex">P</kbd>
              </button>
              <button
                type="button"
                disabled={loadingHanging()}
                onClick={openHangingInAnalysis}
                aria-keyshortcuts="a"
                title={tr('Open in Analyze (A)', 'Abrir en Analizar (A)')}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
              >
                <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                <kbd class="dc-kbd hidden sm:inline-flex">A</kbd>
              </button>
            </div>
          </section>
        </div>
      </Show>

      <Show when={tab() === 'candidates'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div class="w-full" style={{ 'max-width': '540px' }}>
              <DuSkeletonReveal loading={loadingCandPos()} variant="board">
                <ChessboardSolid
                  fen={candFen()}
                  orientation={candOrient()}
                  interactive={false}
                  arrows={candArrows()}
                  maxWidth={540}
                />
              </DuSkeletonReveal>
            </div>
          </div>

          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '18px', gap: '14px' }}
          >
            <div class="flex items-center justify-between gap-2">
              <h3 class="m-0 text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                {tr('Candidate Moves', 'Jugadas candidatas')}
              </h3>
              <div class="flex items-center gap-1.5">
                <DuBadge tone="primary" size="xs">
                  {candFen().split(' ')[1] === 'b'
                    ? tr('Black to move', 'Juegan Negras')
                    : tr('White to move', 'Juegan Blancas')}
                </DuBadge>
                <button
                  type="button"
                  onClick={() => setCandOrient((o) => (o === 'white' ? 'black' : 'white'))}
                  class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact dc-tool-btn--icon"
                  title={tr('Flip board (F)', 'Girar tablero (F)')}
                  aria-label={tr('Flip board', 'Girar tablero')}
                >
                  <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="cand-moves">
                {tr('Your 2–3 candidate moves', 'Tus 2–3 jugadas candidatas')}
              </label>
              <input
                id="cand-moves"
                type="text"
                autocomplete="off"
                spellcheck={false}
                value={candInput()}
                onInput={(e) => setCandInput(e.currentTarget.value)}
                onKeyDown={handleCandidateKeyDown}
                placeholder={tr('e.g. 1) Nd5  2) Bxf6  3) Re1…', 'Ej. 1) Cd5  2) Axf6  3) Te1…')}
                class="style-2 full-width"
              />
            </div>

            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="cand-plan">
                {tr('Calculated line & assessment', 'Línea calculada y valoración')}
              </label>
              <textarea
                id="cand-plan"
                rows={3}
                value={candPlan()}
                onInput={(e) => setCandPlan(e.currentTarget.value)}
                onKeyDown={handleCandidateKeyDown}
                placeholder={tr('If I play…, opponent replies…', 'Si juego…, el rival responde…')}
                class="style-2 full-width resize-y"
              />
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <DuAsyncButton
                compact
                label={tr('Compare with Stockfish 19', 'Comparar con Stockfish 19')}
                loadingLabel={tr('Evaluating…', 'Evaluando…')}
                successLabel={tr('Evaluated', 'Evaluado')}
                icon={() => <Cpu class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={revealCandidates}
                class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
              />
              <DuAsyncButton
                compact
                label={tr('Another position', 'Otra posición')}
                loadingLabel={tr('Loading…', 'Cargando…')}
                successLabel={tr('Ready', 'Lista')}
                icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
                onAction={loadCandidatePosition}
                class="style-7 slim rounded surface-container anim-ripple"
              />
            </div>

            <div
              class="flex flex-wrap items-center gap-1.5 pt-2.5"
              style={{ 'border-top': '1px solid var(--border-subtle)' }}
            >
              <button
                type="button"
                disabled={loadingCandPos()}
                onClick={openCandInPlay}
                aria-keyshortcuts="p"
                title={tr('Play vs Engine (P)', 'Jugar vs Motor (P)')}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
              >
                <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Play vs Engine', 'Jugar vs Motor')}</span>
                <kbd class="dc-kbd hidden sm:inline-flex">P</kbd>
              </button>
              <button
                type="button"
                disabled={loadingCandPos()}
                onClick={openCandInAnalysis}
                aria-keyshortcuts="a"
                title={tr('Open in Analyze (A)', 'Abrir en Analizar (A)')}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
              >
                <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                <kbd class="dc-kbd hidden sm:inline-flex">A</kbd>
              </button>
            </div>

            <Show when={candLoading()}>
              <DuMatrixThinking label={tr('Calculating top 3 lines…', 'Calculando top 3…')} />
            </Show>

            <Show when={candEval()}>
              {(ev) => (
                <div ref={candEvalWrapEl} aria-live="polite">
                  <DuPrettyDetails
                    open
                    icon={() => (
                      <Cpu class="h-3.5 w-3.5" style={{ color: 'var(--engine-sf)' }} aria-hidden="true" />
                    )}
                    summary={tr('Stockfish 19 Top 3', 'Top 3 Stockfish 19')}
                    meta={
                      matchedCandidateCount() > 0
                        ? tr(`${matchedCandidateCount()}/3 matched`, `${matchedCandidateCount()}/3 acertadas`)
                        : tr('Click line to focus arrow', 'Clic para enfocar flecha')
                    }
                    badge={`${tr('Depth', 'Prof.')} ${ev().depth}`}
                  >
                    <div class="space-y-1.5 pt-1.5">
                      <For each={ev().lines}>
                        {(line, idx) => {
                          const isFocused = () => focusedCandIdx() === idx();
                          const isMatched = () =>
                            matchesEngineMove(userCandidateTokens(), line.pvSan[0] ?? '');
                          return (
                            <button
                              type="button"
                              onClick={() => setFocusedCandIdx((cur) => (cur === idx() ? null : idx()))}
                              class="dc-row-card flex w-full cursor-pointer items-baseline gap-2 text-left"
                              data-active={isFocused() ? 'true' : undefined}
                              style={{ padding: '7px 10px' }}
                            >
                              <span
                                class="mt-1 inline-block h-2 w-2 shrink-0 rounded-full"
                                style={{ background: CAND_DOT_COLORS[idx()] ?? 'var(--engine-sf)' }}
                                aria-hidden="true"
                              />
                              <span
                                class="text-[11px] font-semibold text-[var(--text-muted)] tabular-nums"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                              >
                                #{idx() + 1}
                              </span>
                              <DuBadge tone="sf" size="xs" mono class="shrink-0">
                                {formatEvalScore(line.scoreCp, line.scoreMate)}
                              </DuBadge>
                              <span
                                class="min-w-0 flex-1 break-words text-[12.5px] text-[var(--text-primary)]"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                              >
                                {line.pvSan
                                  .slice(0, 6)
                                  .map((s) => formatSan(s, notation()))
                                  .join(' ')}
                              </span>
                              <Show when={isMatched()}>
                                <DuBadge tone="success" size="xs" class="shrink-0">
                                  {tr('Match', 'Acierto')}
                                </DuBadge>
                              </Show>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </DuPrettyDetails>
                </div>
              )}
            </Show>
          </section>
        </div>
      </Show>
    </div>
  );
}
