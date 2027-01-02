import {
  describeIntervalEs,
  type FsrsCardRecord,
  type FsrsGrade,
  formatSan,
  type PuzzleRecord,
  type PuzzleStats,
  TACTIC_THEMES_ES,
  translateTheme,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  CheckCircle2,
  Copy,
  Flame,
  HelpCircle,
  Microscope,
  RefreshCw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  DuIconSwapButton,
  DuPrettyDetails,
  DuPrettySelect,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  DuStepper,
  DuSwitch,
  DuTag,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, loadProfile, openInAnalysis, profile, showToast } from '../../store/appStore';
import type { ActiveWoodpeckerSession } from './WoodpeckerView';

const WoodpeckerView = lazy(() => import('./WoodpeckerView').then((m) => ({ default: m.WoodpeckerView })));

type TacticsTab = 'adaptive' | 'woodpecker' | 'storm' | 'blindfold' | 'fsrs';

type StatsCompat = Partial<PuzzleStats> & {
  totalInDb?: number;
  dueFsrsTactics?: number;
};

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const STORM_DURATION_SEC = 180;
const THEME_ENTRIES = Object.entries(TACTIC_THEMES_ES);
const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';
const SPARKLINE_W = 112;
const SPARKLINE_H = 26;
const GENERIC_THEME_TAGS = new Set([
  'short',
  'long',
  'veryLong',
  'oneMove',
  'crushing',
  'advantage',
  'equality',
  'middlegame',
  'opening',
  'master',
  'masterVsMaster',
  'superGM',
]);

function pickPrimaryMotif(themes: readonly string[] | undefined): string | null {
  if (!themes || themes.length === 0) return null;
  const specific = themes.find((t) => Object.hasOwn(TACTIC_THEMES_ES, t) && !GENERIC_THEME_TAGS.has(t));
  if (specific) return specific;
  const known = themes.find((t) => Object.hasOwn(TACTIC_THEMES_ES, t));
  return known ?? themes[0] ?? null;
}

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const QUICK_MOTIFS = [
  { id: 'all', labelEn: 'All', labelEs: 'Todos' },
  { id: 'mate', labelEn: 'Mate', labelEs: 'Mate' },
  { id: 'fork', labelEn: 'Fork', labelEs: 'Horquilla' },
  { id: 'pin', labelEn: 'Pin', labelEs: 'Clavada' },
  { id: 'sacrifice', labelEn: 'Sacrifice', labelEs: 'Sacrificio' },
  { id: 'endgame', labelEn: 'Endgame', labelEs: 'Final' },
] as const;

const MODE_OPTIONS: ReadonlyArray<{ id: TacticsTab; labelEn: string; labelEs: string }> = [
  { id: 'adaptive', labelEn: 'Adaptive', labelEs: 'Adaptativo' },
  { id: 'woodpecker', labelEn: 'Woodpecker', labelEs: 'Woodpecker' },
  { id: 'storm', labelEn: '3-min Storm', labelEs: 'Storm 3 min' },
  { id: 'blindfold', labelEn: 'Blindfold', labelEs: 'A ciegas' },
  { id: 'fsrs', labelEn: 'FSRS', labelEs: 'FSRS' },
];

function formatThemeLabel(key: string): string {
  if (lang() === 'es') return translateTheme(key);
  return key.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
}

export function TacticsModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let pendingTimer: number | undefined;
  let seenIds: string[] = [];
  let startTimeMs = Date.now();
  let puzzleAbort: AbortController | null = null;
  let statsAbort: AbortController | null = null;
  let fsrsAbort: AbortController | null = null;
  let boardWrapEl: HTMLDivElement | undefined;
  let feedbackEl: HTMLDivElement | undefined;
  let streakEl: HTMLDivElement | undefined;
  let streakBadgeEl: HTMLSpanElement | undefined;
  let eloBadgeEl: HTMLSpanElement | undefined;
  let subtabsEl: HTMLDivElement | undefined;

  const clearPendingTimer = () => {
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      pendingTimer = undefined;
    }
  };

  const [tab, setTab] = createSignal<TacticsTab>('adaptive');
  const [stats, setStats] = createSignal<StatsCompat | null>(null);
  const [dueFsrsCount, setDueFsrsCount] = createSignal(0);
  const [loadingPuzzle, setLoadingPuzzle] = createSignal(true);
  const [loadingFsrs, setLoadingFsrs] = createSignal(false);

  const [themeFilter, setThemeFilter] = createSignal('all');
  const [minRating, setMinRating] = createSignal(600);
  const [maxRating, setMaxRating] = createSignal(2200);
  const [customRange, setCustomRange] = createSignal(false);

  const [puzzle, setPuzzle] = createSignal<PuzzleRecord | null>(null);
  const [fen, setFen] = createSignal(START_FEN);
  const [orientation, setOrientation] = createSignal<'white' | 'black'>('white');
  const [moveIndex, setMoveIndex] = createSignal(0);
  const [lastMove, setLastMove] = createSignal<[string, string] | null>(null);
  const [status, setStatus] = createSignal<'solving' | 'wrong' | 'solved'>('solving');
  const [failedOnce, setFailedOnce] = createSignal(false);
  const [hintArrow, setHintArrow] = createSignal<BoardArrow[]>([]);
  const [ratingDelta, setRatingDelta] = createSignal<number | null>(null);
  const [sessionStreak, setSessionStreak] = createSignal(0);
  const [sessionRatings, setSessionRatings] = createSignal<number[]>([]);
  const [sessionCompleted, setSessionCompleted] = createSignal(0);
  const [missedMotifs, setMissedMotifs] = createSignal<Record<string, { count: number; lastAt: number }>>({});

  const recordSessionRating = (ratingAfter: number, delta: number) => {
    if (!Number.isFinite(ratingAfter)) return;
    const safeDelta = Number.isFinite(delta) ? delta : 0;
    const ratingBefore = Math.round(ratingAfter - safeDelta);
    setSessionRatings((prev) =>
      prev.length === 0 ? [ratingBefore, ratingAfter] : [...prev.slice(-39), ratingAfter]
    );
    setSessionCompleted((c) => c + 1);
  };

  const recordMissedMotif = (themes: readonly string[] | undefined) => {
    const motif = pickPrimaryMotif(themes);
    if (!motif) return;
    setMissedMotifs((prev) => {
      const cur = prev[motif];
      return {
        ...prev,
        [motif]: { count: (cur?.count ?? 0) + 1, lastAt: Date.now() },
      };
    });
  };

  const [stormActive, setStormActive] = createSignal(false);
  const [stormSeconds, setStormSeconds] = createSignal(180);
  const [stormScore, setStormScore] = createSignal(0);
  const [stormStreak, setStormStreak] = createSignal(0);
  const [stormErrors, setStormErrors] = createSignal(0);

  const [activeWp, setActiveWp] = createSignal<ActiveWoodpeckerSession | null>(null);

  const [fsrsQueue, setFsrsQueue] = createSignal<FsrsCardRecord[]>([]);
  const [fsrsIdx, setFsrsIdx] = createSignal(0);
  const [fsrsAwaitingGrade, setFsrsAwaitingGrade] = createSignal(false);

  const loadStats = async () => {
    statsAbort?.abort();
    const ac = new AbortController();
    statsAbort = ac;
    try {
      const [s, due] = await Promise.all([
        apiRequest<StatsCompat>('/api/puzzles/stats', { signal: ac.signal }),
        apiRequest<{ cards: FsrsCardRecord[]; totalDue?: number }>('/api/fsrs/due?type=all&limit=50', {
          signal: ac.signal,
        }),
      ]);
      if (disposed || ac.signal.aborted) return;
      setStats(s);
      setDueFsrsCount(due.totalDue ?? due.cards.length);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const setupFsrsCard = (card: FsrsCardRecord) => {
    clearPendingTimer();
    setHintArrow([]);
    setStatus('solving');
    setFsrsAwaitingGrade(false);
    setFen(card.fen);
    setLastMove(null);
    setOrientation(card.fen.split(' ')[1] === 'b' ? 'black' : 'white');
  };

  const loadFsrs = async () => {
    fsrsAbort?.abort();
    const ac = new AbortController();
    fsrsAbort = ac;
    setLoadingFsrs(true);
    try {
      const res = await apiRequest<{ cards: FsrsCardRecord[] }>('/api/fsrs/due?type=all&all=1&limit=50', {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      const filtered = res.cards.filter((c) => c.cardType === 'puzzle' || c.cardType === 'blunder');
      const queue = filtered.length > 0 ? filtered : res.cards;
      setFsrsQueue(queue);
      setFsrsIdx(0);
      setFsrsAwaitingGrade(false);
      if (queue[0]) setupFsrsCard(queue[0]);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingFsrs(false);
    }
  };

  const setupPuzzleOnBoard = (p: PuzzleRecord) => {
    clearPendingTimer();
    setPuzzle(p);
    setHintArrow([]);
    setRatingDelta(null);
    setFailedOnce(false);
    setStatus('solving');
    startTimeMs = Date.now();

    const chess = new Chess(p.fen);
    const first = p.movesUci[0];
    if (first && first.length >= 4) {
      const m = chess.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
      setFen(chess.fen());
      setLastMove(m ? [m.from, m.to] : null);
      setOrientation(chess.turn() === 'w' ? 'white' : 'black');
      setMoveIndex(1);
    } else {
      setFen(p.fen);
      setLastMove(null);
      setOrientation(chess.turn() === 'w' ? 'white' : 'black');
      setMoveIndex(0);
    }
  };

  const fetchNextPuzzle = async (overrideMode?: string) => {
    puzzleAbort?.abort();
    const ac = new AbortController();
    puzzleAbort = ac;
    if (!puzzle()) setLoadingPuzzle(true);

    const params = new URLSearchParams();
    const mode = overrideMode ?? tab();
    params.set('mode', themeFilter() !== 'all' && mode === 'adaptive' ? 'theme' : mode);
    if (themeFilter() !== 'all') params.set('theme', themeFilter());
    if (customRange()) {
      params.set('minRating', String(minRating()));
      params.set('maxRating', String(maxRating()));
    }
    if (seenIds.length > 0) {
      const tail = seenIds.slice(-30).join(',');
      params.set('excludeIds', tail);
      params.set('exclude', tail);
    }
    params.set('limit', '1');

    try {
      const res = await apiRequest<{ puzzle?: PuzzleRecord | null; puzzles?: PuzzleRecord[] }>(
        `/api/puzzles/next?${params.toString()}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      const picked = res.puzzles?.[0] ?? res.puzzle ?? null;
      if (picked) {
        seenIds.push(picked.id);
        if (seenIds.length > 80) seenIds = seenIds.slice(-40);
        setupPuzzleOnBoard(picked);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingPuzzle(false);
    }
  };

  const openCurrentInAnalysis = () => {
    const activeCard = tab() === 'fsrs' ? fsrsQueue()[fsrsIdx()] : undefined;
    const title =
      tab() === 'fsrs' && activeCard
        ? activeCard.title
        : `${tr('Puzzle', 'Ejercicio')} #${puzzle()?.id ?? ''}`;
    openInAnalysis({ fen: fen(), title });
  };

  const copyCurrentFen = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        showToast(tr('Clipboard unavailable.', 'Portapapeles no disponible.'), 'info');
        return;
      }
      await navigator.clipboard.writeText(fen());
      showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
    } catch {
      showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
    }
  };

  onMount(() => {
    void loadStats();
    void fetchNextPuzzle('adaptive');

    const keyAc = new AbortController();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (tab() === 'woodpecker' && !activeWp()) return;

      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }
      if (document.querySelector('dialog[open]') || target?.closest('dialog[open], [popover]:popover-open')) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'h') {
        if (status() !== 'solved') {
          e.preventDefault();
          showHint();
        }
        return;
      }

      if (key === 'a') {
        e.preventDefault();
        openCurrentInAnalysis();
        return;
      }

      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && status() === 'solved' && tab() !== 'fsrs') {
        const interactiveTarget = target?.closest<HTMLElement>(
          'button, a, summary, [role="tab"], [role="option"], [role="slider"], [role="spinbutton"]'
        );
        if (interactiveTarget?.matches(':focus-visible')) return;

        if (tab() === 'woodpecker' && activeWp()) return;
        e.preventDefault();
        clearPendingTimer();
        void fetchNextPuzzle(tab() === 'storm' ? 'storm' : undefined);
      }
    };

    window.addEventListener('keydown', onKeyDown, { signal: keyAc.signal });

    onCleanup(() => {
      disposed = true;
      keyAc.abort();
      clearPendingTimer();
      puzzleAbort?.abort();
      statsAbort?.abort();
      fsrsAbort?.abort();
    });
  });

  createEffect(() => {
    if (!stormActive()) return;
    const id = window.setInterval(() => {
      setStormSeconds((s) => {
        if (s <= 1) {
          setStormActive(false);
          playChessSound('finish', soundOn());
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    onCleanup(() => window.clearInterval(id));
  });

  const handlePuzzleMove = async (from: string, to: string, promotion?: string) => {
    if (tab() === 'fsrs') {
      const card = fsrsQueue()[fsrsIdx()];
      if (!card || fsrsAwaitingGrade()) return;
      const uci = `${from}${to}${promotion ?? ''}`;
      const expected = card.solutionUci[0] ?? '';
      const isRight = uci === expected || uci.slice(0, 4) === expected.slice(0, 4);
      const chess = new Chess(fen());
      const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
      if (!mv) return;

      if (isRight) {
        setFen(chess.fen());
        setLastMove([from, to]);
        setStatus('solved');
        setFsrsAwaitingGrade(true);
        playChessSound('correct', soundOn());
        queueMicrotask(() => triggerSpringPop(feedbackEl));
      } else {
        setStatus('wrong');
        playChessSound('wrong', soundOn());
        setHintArrow([{ from: expected.slice(0, 2), to: expected.slice(2, 4), brush: 'yellow' }]);
        triggerErrorShake(boardWrapEl);
        queueMicrotask(() => triggerErrorShake(feedbackEl));
      }
      return;
    }

    const activePuz = puzzle();
    if (!activePuz || status() === 'solved') return;
    const idx = moveIndex();
    const expected = activePuz.movesUci[idx];
    if (!expected) return;

    const uci = `${from}${to}${promotion ?? ''}`;
    const chess = new Chess(fen());
    const attempt = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!attempt) return;

    const matchesExpected =
      uci === expected || (expected.length === 4 && uci.startsWith(expected)) || chess.isCheckmate();

    if (!matchesExpected) {
      if (!failedOnce()) {
        recordMissedMotif(activePuz.themes);
      }
      setFailedOnce(true);
      setSessionStreak(0);
      setStatus('wrong');
      playChessSound('wrong', soundOn());
      triggerErrorShake(boardWrapEl);
      queueMicrotask(() => triggerErrorShake(feedbackEl));
      if (tab() === 'storm' && stormActive()) {
        setStormStreak(0);
        setStormErrors((e) => e + 1);
      }
      return;
    }

    setFen(chess.fen());
    setLastMove([from, to]);
    setHintArrow([]);
    setStatus('solving');

    const nextIdx = idx + 1;
    if (nextIdx >= activePuz.movesUci.length || chess.isCheckmate()) {
      const cleanSolve = !failedOnce();
      setStatus('solved');
      const nextStreak = cleanSolve
        ? (tab() === 'storm' && stormActive() ? stormStreak() : sessionStreak()) + 1
        : 0;
      const voiceMilestone =
        cleanSolve && (nextStreak === 3 || nextStreak === 5 || nextStreak === 10)
          ? 'streak'
          : chess.isCheckmate()
            ? 'checkmate'
            : 'correct';
      playChessSound('correct', soundOn(), {
        voice:
          tab() === 'storm' && stormActive()
            ? voiceMilestone === 'streak'
              ? 'streak'
              : false
            : voiceMilestone,
      });
      const elapsedMs = Date.now() - startTimeMs;

      const wp = activeWp();
      if (tab() === 'woodpecker' && wp) {
        queueMicrotask(() => triggerSpringPop(feedbackEl));
        const nextWpIdx = wp.index + 1;
        const completed = nextWpIdx >= wp.puzzles.length;
        const deltaSec = Math.max(1, Math.round(elapsedMs / 1000));
        const totalElapsed = wp.elapsedSeconds + deltaSec;
        await api.post(`/api/puzzles/woodpecker/cycles/${wp.cycleId}/progress`, {
          solvedDelta: 1,
          correctDelta: cleanSolve ? 1 : 0,
          elapsedSeconds: totalElapsed,
          currentIndex: nextWpIdx,
          completed,
        });
        if (disposed) return;
        if (completed) {
          showToast(
            tr(
              'Woodpecker cycle complete! Compare your speed on the next cycle.',
              'Ciclo Woodpecker completado.'
            ),
            'ok'
          );
          setActiveWp(null);
        } else {
          clearPendingTimer();
          pendingTimer = window.setTimeout(() => {
            if (disposed) return;
            setActiveWp((prev) =>
              prev ? { ...prev, index: nextWpIdx, elapsedSeconds: totalElapsed } : null
            );
            setupPuzzleOnBoard(wp.puzzles[nextWpIdx]);
          }, 420);
        }
        return;
      }

      if (tab() === 'storm' && stormActive()) {
        setStormScore((s) => s + 1);
        setStormStreak((s) => (cleanSolve ? s + 1 : 0));
        queueMicrotask(() => {
          triggerSpringPop(feedbackEl);
          if (cleanSolve) {
            triggerSpringPop(streakEl);
            triggerSpringPop(streakBadgeEl);
          }
        });
        void api
          .post<{ ratingAfter?: number; delta?: number }>('/api/puzzles/attempt', {
            puzzleId: activePuz.id,
            mode: 'storm',
            solved: cleanSolve,
            timeMs: elapsedMs,
            puzzleRating: activePuz.rating,
          })
          .then((res) => {
            if (disposed || typeof res.ratingAfter !== 'number') return;
            recordSessionRating(res.ratingAfter, res.delta ?? 0);
          })
          .catch(() => {});
        clearPendingTimer();
        pendingTimer = window.setTimeout(() => {
          if (!disposed) void fetchNextPuzzle('storm');
        }, 280);
        return;
      }

      setSessionStreak((s) => (cleanSolve ? s + 1 : 0));
      queueMicrotask(() => {
        triggerSpringPop(feedbackEl);
        if (cleanSolve) {
          triggerSpringPop(streakEl);
          triggerSpringPop(streakBadgeEl);
        }
      });

      const res = await api.post<{ ratingAfter: number; delta: number }>('/api/puzzles/attempt', {
        puzzleId: activePuz.id,
        mode: tab(),
        solved: cleanSolve,
        timeMs: elapsedMs,
        puzzleRating: activePuz.rating,
      });
      if (disposed) return;
      recordSessionRating(res.ratingAfter, res.delta);
      setRatingDelta(res.delta);
      if (cleanSolve) triggerSpringPop(eloBadgeEl);
      await loadStats();
      await loadProfile();
      return;
    }

    playChessSound(attempt.captured ? 'capture' : 'move', soundOn());
    const puzId = activePuz.id;
    clearPendingTimer();
    pendingTimer = window.setTimeout(() => {
      if (disposed || puzzle()?.id !== puzId) return;
      const oppUci = activePuz.movesUci[nextIdx];
      if (!oppUci || oppUci.length < 4) return;
      const oppMove = chess.move({
        from: oppUci.slice(0, 2),
        to: oppUci.slice(2, 4),
        promotion: oppUci[4],
      });
      if (oppMove) {
        setFen(chess.fen());
        setLastMove([oppMove.from, oppMove.to]);
        setMoveIndex(nextIdx + 1);
        playChessSound(oppMove.captured ? 'capture' : 'move', soundOn());
      }
    }, 240);
  };

  const showHint = () => {
    const target =
      tab() === 'fsrs' ? fsrsQueue()[fsrsIdx()]?.solutionUci[0] : puzzle()?.movesUci[moveIndex()];
    if (!target || target.length < 4) return;
    setHintArrow([{ from: target.slice(0, 2), to: target.slice(2, 4), brush: 'yellow' }]);
  };

  const handleStartWoodpeckerCycle = (session: ActiveWoodpeckerSession) => {
    setActiveWp(session);
    if (session.puzzles[session.index]) {
      setupPuzzleOnBoard(session.puzzles[session.index]);
    }
  };

  const gradeFsrs = async (grade: FsrsGrade) => {
    const card = fsrsQueue()[fsrsIdx()];
    if (!card) return;
    const res = await api.post<{ card: FsrsCardRecord }>(`/api/fsrs/${card.id}/review`, { grade });
    const days = res.card.scheduledDays;
    showToast(
      tr(
        days <= 0 ? 'Next review: today' : `Next review in ${days}d`,
        `Próximo repaso FSRS: ${describeIntervalEs(days)}`
      ),
      'ok'
    );
    const next = fsrsIdx() + 1;
    if (next < fsrsQueue().length) {
      setFsrsIdx(next);
      setupFsrsCard(fsrsQueue()[next]);
    } else {
      await loadFsrs();
      await loadStats();
    }
  };

  const switchTab = (next: TacticsTab) => {
    clearPendingTimer();
    puzzleAbort?.abort();
    setTab(next);
    setStormActive(false);
    setActiveWp(null);
    if (next === 'fsrs') {
      void loadFsrs();
    } else if (next === 'adaptive' || next === 'blindfold') {
      void fetchNextPuzzle(next);
    }
  };

  const applyThemeFilter = (nextTheme: string) => {
    setThemeFilter(nextTheme);
    void fetchNextPuzzle();
  };

  const drillMissedMotif = (motif: string) => {
    const targetMode: TacticsTab = tab() === 'blindfold' ? 'blindfold' : 'adaptive';
    if (tab() !== targetMode) {
      clearPendingTimer();
      puzzleAbort?.abort();
      setStormActive(false);
      setActiveWp(null);
      setTab(targetMode);
    }
    setThemeFilter(motif);
    void fetchNextPuzzle(targetMode);
  };

  const topMissedMotif = createMemo(() => {
    const entries = Object.entries(missedMotifs());
    if (entries.length === 0) return null;
    const isTargetedMode = tab() === 'adaptive' || tab() === 'blindfold';
    const activeTheme = themeFilter();
    const candidates = entries
      .filter(([motif]) => !(isTargetedMode && motif === activeTheme))
      .sort((a, b) => b[1].count - a[1].count || b[1].lastAt - a[1].lastAt);
    const top = candidates[0];
    if (!top) return null;
    return { motif: top[0], count: top[1].count };
  });

  const sessionSparkline = createMemo(() => {
    if (sessionCompleted() < 2) return null;
    const pts = sessionRatings();
    if (pts.length < 2) return null;

    const start = pts[0];
    const end = pts[pts.length - 1];
    const delta = Math.round(end - start);
    const padX = 4;
    const padY = 4;
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = max - min;

    const coords = pts.map((val, i) => {
      const x = padX + (i / (pts.length - 1)) * (SPARKLINE_W - padX * 2);
      const y =
        span === 0 ? SPARKLINE_H / 2 : SPARKLINE_H - padY - ((val - min) / span) * (SPARKLINE_H - padY * 2);
      return { x, y };
    });

    const points = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPoints = `${coords[0].x.toFixed(1)},${SPARKLINE_H - 2} ${points} ${coords[coords.length - 1].x.toFixed(1)},${SPARKLINE_H - 2}`;
    const strokeColor = delta > 0 ? 'var(--state-good)' : delta < 0 ? 'var(--state-danger)' : 'var(--accent)';
    const tone = delta > 0 ? ('success' as const) : delta < 0 ? ('danger' as const) : ('neutral' as const);
    const deltaText = delta > 0 ? `+${delta}` : String(delta);

    return {
      points,
      areaPoints,
      baselineY: coords[0].y.toFixed(1),
      lastX: coords[coords.length - 1].x.toFixed(1),
      lastY: coords[coords.length - 1].y.toFixed(1),
      strokeColor,
      tone,
      deltaText,
      ariaLabel: tr(
        `Session rating trend: ${Math.round(start)} to ${Math.round(end)} (${deltaText} Elo)`,
        `Tendencia de Elo en sesión: ${Math.round(start)} a ${Math.round(end)} (${deltaText} Elo)`
      ),
    };
  });

  const activeFsrsCard = () => fsrsQueue()[fsrsIdx()];
  const turnSide = () => (fen().split(' ')[1] === 'b' ? 'black' : 'white');
  const totalInParquet = () => stats()?.totalInParquet ?? stats()?.totalInDb ?? 50000;
  const activeStreak = () => (tab() === 'storm' ? stormStreak() : sessionStreak());
  const streakTone = () => {
    const s = activeStreak();
    if (s >= 5) return 'warning' as const;
    if (s >= 2) return 'success' as const;
    return 'primary' as const;
  };
  const stormRatio = () => Math.max(0, Math.min(1, stormSeconds() / STORM_DURATION_SEC));
  const stormUrgent = () => stormActive() && stormSeconds() <= 20;
  const stormWarn = () => stormActive() && stormSeconds() > 20 && stormSeconds() <= 45;

  const handleSubtabKeyDown = (e: KeyboardEvent, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MODE_OPTIONS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MODE_OPTIONS.length) % MODE_OPTIONS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = MODE_OPTIONS.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = MODE_OPTIONS[nextIdx];
      switchTab(target.id);
      const btn = subtabsEl?.querySelector<HTMLButtonElement>(`[data-mode="${target.id}"]`);
      btn?.focus();
    }
  };

  const themeSelectOptions = createMemo(() => {
    const current = themeFilter();
    const base = [
      { value: 'all', label: tr('All motifs', 'Todos los motivos') },
      ...THEME_ENTRIES.map(([k, v]) => ({
        value: k,
        label: lang() === 'es' ? v.label : formatThemeLabel(k),
      })),
    ];
    if (current !== 'all' && !Object.hasOwn(TACTIC_THEMES_ES, current)) {
      base.push({ value: current, label: formatThemeLabel(current) });
    }
    return base;
  });

  const statusHeading = createMemo(() => {
    if (status() === 'solved') return tr('Solved!', '¡Resuelto!');
    if (status() === 'wrong') return tr('Try again', 'Intenta otra vez');
    return orientation() === 'white'
      ? tr('White to move', 'Juegan las Blancas')
      : tr('Black to move', 'Juegan las Negras');
  });

  return (
    <div class="space-y-2.5">
      {/* Sleek borderless underline sub-tabs (eliminates stacked dark pill tower) */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div
          ref={subtabsEl}
          role="tablist"
          aria-label={tr('Puzzle modes', 'Modos de táctica')}
          class="dc-subtabs"
        >
          <For each={MODE_OPTIONS}>
            {(opt, idx) => {
              const active = () => tab() === opt.id;
              return (
                <button
                  type="button"
                  role="tab"
                  data-mode={opt.id}
                  tabIndex={active() ? 0 : -1}
                  class="dc-subtab"
                  aria-selected={active() ? 'true' : 'false'}
                  onPointerOver={() => {
                    if (opt.id === 'woodpecker') void WoodpeckerView.preload();
                  }}
                  onFocus={() => {
                    if (opt.id === 'woodpecker') void WoodpeckerView.preload();
                  }}
                  onKeyDown={(e) => handleSubtabKeyDown(e, idx())}
                  onClick={() => switchTab(opt.id)}
                >
                  <span>{lang() === 'es' ? opt.labelEs : opt.labelEn}</span>
                  <Show when={opt.id === 'fsrs' && dueFsrsCount() > 0}>
                    <DuBadge tone="primary" size="xs" mono>
                      {dueFsrsCount()}
                    </DuBadge>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>

        <Show when={stats()}>
          {(st) => (
            <div class="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)] tabular-nums">
              <span ref={eloBadgeEl} class="inline-flex">
                <DuBadge tone="primary" size="sm" mono>
                  {tr('Tactical Elo', 'Elo táctico')} <DuRollingNumber value={st().tacticalRating ?? 1000} />
                </DuBadge>
              </span>
              <Show when={sessionSparkline()}>
                {(sp) => (
                  <div
                    class="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5"
                    style={{
                      background: 'var(--bg-elevated)',
                      'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                    }}
                    title={sp().ariaLabel}
                  >
                    <svg
                      role="img"
                      width={SPARKLINE_W}
                      height={SPARKLINE_H}
                      viewBox={`0 0 ${SPARKLINE_W} ${SPARKLINE_H}`}
                      aria-label={sp().ariaLabel}
                      class="block shrink-0"
                    >
                      <line
                        x1="3"
                        x2={SPARKLINE_W - 3}
                        y1={sp().baselineY}
                        y2={sp().baselineY}
                        stroke="var(--text-muted)"
                        stroke-opacity="0.34"
                        stroke-width="1"
                        stroke-dasharray="2 2"
                      />
                      <polygon points={sp().areaPoints} fill={sp().strokeColor} fill-opacity="0.13" />
                      <polyline
                        points={sp().points}
                        fill="none"
                        stroke={sp().strokeColor}
                        stroke-width="1.75"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                      <circle cx={sp().lastX} cy={sp().lastY} r="2.4" fill={sp().strokeColor} />
                    </svg>
                    <DuBadge tone={sp().tone} size="xs" mono>
                      {sp().deltaText}
                    </DuBadge>
                  </div>
                )}
              </Show>
              <span class="text-[var(--text-muted)]">
                {totalInParquet().toLocaleString(localeTag())} {tr('puzzles', 'puzzles')}
              </span>
            </div>
          )}
        </Show>
      </div>

      <Show
        when={tab() === 'woodpecker' && !activeWp()}
        fallback={
          <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <div class="flex justify-center lg:col-span-7">
              <div
                ref={boardWrapEl}
                class="w-full"
                style={{ 'max-width': 'min(calc(100dvh - 196px), 552px)' }}
              >
                <ChessboardSolid
                  fen={fen()}
                  orientation={orientation()}
                  movableColor={turnSide()}
                  lastMove={lastMove()}
                  arrows={hintArrow()}
                  blindfold={tab() === 'blindfold'}
                  onMove={(from, to, promo) => void handlePuzzleMove(from, to, promo)}
                  maxWidth={552}
                />
              </div>
            </div>

            <div class="space-y-2.5 lg:col-span-5">
              {/* Primary Puzzle Companion Card */}
              <section
                class="content-box surface-container-low"
                style={{ padding: '14px 16px', gap: '11px' }}
              >
                <Show when={tab() === 'storm'}>
                  <div class="dc-row-card space-y-2" style={{ padding: '10px 12px' }}>
                    <div class="flex items-center justify-between gap-2.5">
                      <div class="flex items-center gap-3 tabular-nums">
                        <span
                          class="text-[21px] font-semibold leading-none"
                          style={{
                            'font-family': 'var(--app-mono-font)',
                            color: stormUrgent()
                              ? 'var(--state-danger)'
                              : stormWarn()
                                ? 'var(--state-warn)'
                                : 'var(--accent)',
                            transition: 'color 200ms ease',
                          }}
                        >
                          {formatClock(stormSeconds())}
                        </span>
                        <div class="text-[12px] text-[var(--text-secondary)] leading-snug">
                          <div class="flex items-center gap-1.5">
                            <span>
                              {tr('Score:', 'Puntos:')}{' '}
                              <strong class="text-[var(--text-primary)]">
                                <DuRollingNumber value={stormScore()} />
                              </strong>
                            </span>
                            <Show when={!stormActive() && stormSeconds() === 0}>
                              <DuBadge tone="warning" size="xs">
                                {tr("Time's up", '¡Tiempo!')}
                              </DuBadge>
                            </Show>
                          </div>
                          <div>
                            {tr('Streak:', 'Racha:')} <DuRollingNumber value={stormStreak()} /> ·{' '}
                            {tr('Misses:', 'Errores:')} {stormErrors()}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setStormSeconds(STORM_DURATION_SEC);
                          setStormScore(0);
                          setStormStreak(0);
                          setStormErrors(0);
                          setStormActive(true);
                          void fetchNextPuzzle('storm');
                        }}
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple shrink-0"
                      >
                        {stormActive() ? tr('Restart', 'Reiniciar') : tr('Start Storm', 'Iniciar Storm')}
                      </button>
                    </div>

                    {/* GPU-composited scaleX Storm countdown progress bar */}
                    <div
                      role="progressbar"
                      aria-label={tr('Storm time remaining', 'Tiempo restante de Storm')}
                      aria-valuemin={0}
                      aria-valuemax={STORM_DURATION_SEC}
                      aria-valuenow={stormSeconds()}
                      aria-valuetext={formatClock(stormSeconds())}
                      class="h-1.5 w-full overflow-hidden rounded-full"
                      style={{
                        background: 'color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
                      }}
                    >
                      <div
                        class="h-full w-full rounded-full"
                        style={{
                          background: stormUrgent()
                            ? 'var(--state-danger)'
                            : stormWarn()
                              ? 'var(--state-warn)'
                              : 'var(--accent)',
                          opacity: stormActive() || stormSeconds() > 0 ? 1 : 0.4,
                          transform: `scaleX(${stormRatio().toFixed(4)})`,
                          'transform-origin': 'left center',
                          transition: stormActive()
                            ? 'transform calc(950ms * var(--motion-scale, 1)) linear, background-color 220ms ease'
                            : 'transform calc(180ms * var(--motion-scale, 1)) var(--ease-crisp), background-color 220ms ease',
                          'will-change': stormActive() ? 'transform' : 'auto',
                        }}
                      />
                    </div>
                  </div>
                </Show>

                <Show when={tab() === 'woodpecker' && activeWp()}>
                  {(wp) => {
                    const ratio = () =>
                      wp().puzzles.length > 0 ? Math.min(1, wp().index / wp().puzzles.length) : 0;
                    return (
                      <div class="dc-row-card space-y-2" style={{ padding: '10px 12px' }}>
                        <div class="flex items-center justify-between gap-2">
                          <div class="min-w-0">
                            <div class="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                              {wp().set.name}
                            </div>
                            <div class="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                              {tr('Puzzle', 'Ejercicio')} <DuRollingNumber value={wp().index + 1} /> /{' '}
                              {wp().puzzles.length} · {formatClock(wp().elapsedSeconds)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveWp(null)}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                          >
                            {tr('Exit cycle', 'Salir')}
                          </button>
                        </div>
                        <div
                          role="progressbar"
                          aria-label={tr('Woodpecker cycle progress', 'Progreso del ciclo Woodpecker')}
                          aria-valuemin={0}
                          aria-valuemax={wp().puzzles.length}
                          aria-valuenow={wp().index}
                          class="h-1.5 w-full overflow-hidden rounded-full"
                          style={{
                            background:
                              'color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
                          }}
                        >
                          <div
                            class="h-full w-full rounded-full"
                            style={{
                              background: 'var(--accent)',
                              transform: `scaleX(${ratio().toFixed(4)})`,
                              'transform-origin': 'left center',
                              transition: 'transform calc(200ms * var(--motion-scale, 1)) var(--ease-crisp)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  }}
                </Show>

                <Show
                  when={tab() === 'fsrs'}
                  fallback={
                    <DuSkeletonReveal loading={loadingPuzzle() && !puzzle()} variant="lines" rows={4}>
                      <div class="space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                          <div class="flex items-center gap-2 min-w-0">
                            <span
                              class="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                              style={{
                                background: orientation() === 'white' ? '#f4f2ec' : '#1e2127',
                                border: SIDE_DOT_BORDER,
                              }}
                              aria-hidden="true"
                            />
                            <span class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                              <DuSlotText text={statusHeading()} />
                            </span>
                          </div>
                          <div class="flex items-center gap-1.5 shrink-0">
                            <Show when={activeStreak() > 0}>
                              <span ref={streakBadgeEl} class="inline-flex">
                                <DuBadge
                                  tone={streakTone()}
                                  size="sm"
                                  mono
                                  icon={() => <Flame class="h-3 w-3" aria-hidden="true" />}
                                  title={tr('Current clean solve streak', 'Racha actual sin errores')}
                                >
                                  <DuRollingNumber
                                    value={activeStreak()}
                                    suffix={activeStreak() >= 3 ? '×' : undefined}
                                  />
                                </DuBadge>
                              </span>
                            </Show>
                            <Show when={puzzle()}>
                              {(p) => (
                                <DuBadge tone="neutral" size="sm" mono>
                                  {p().rating} Elo
                                </DuBadge>
                              )}
                            </Show>
                          </div>
                        </div>

                        <Show when={tab() === 'blindfold'}>
                          <p class="text-[12px] text-[var(--text-secondary)] m-0">
                            {tr(
                              'Hover the board briefly to peek at piece placement.',
                              'Pasa el cursor sobre el tablero para confirmar posiciones.'
                            )}
                          </p>
                        </Show>

                        <div aria-live="polite">
                          <Show when={status() === 'solved'}>
                            <div
                              ref={feedbackEl}
                              class="flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[12.5px]"
                              style={{
                                background: 'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <span class="flex items-center gap-2 min-w-0">
                                <CheckCircle2
                                  class="h-4 w-4 shrink-0"
                                  style={{ color: 'var(--state-good)' }}
                                  aria-hidden="true"
                                />
                                <span>
                                  {tr('Solved.', 'Resuelto.')}{' '}
                                  <Show when={ratingDelta() !== null}>
                                    <strong class="tabular-nums">
                                      ({(ratingDelta() ?? 0) >= 0 ? `+${ratingDelta()}` : ratingDelta()} Elo)
                                    </strong>
                                  </Show>
                                </span>
                              </span>
                              <Show when={tab() !== 'woodpecker'}>
                                <span class="hidden sm:inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0">
                                  <kbd class="dc-kbd">{tr('Space', 'Espacio')}</kbd>
                                  <span>{tr('next', 'sig.')}</span>
                                </span>
                              </Show>
                            </div>
                          </Show>

                          <Show when={status() === 'wrong'}>
                            <div
                              ref={feedbackEl}
                              class="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[12.5px]"
                              style={{
                                background:
                                  'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                                color: 'var(--state-danger)',
                              }}
                            >
                              <XCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>
                                {tr(
                                  'Not the strongest move. Check forcing lines and try again.',
                                  'No es la más fuerte. Revisa jugadas forzadas e intenta de nuevo.'
                                )}
                              </span>
                            </div>
                          </Show>
                        </div>

                        <Show when={topMissedMotif()}>
                          {(missed) => (
                            <div class="flex items-center">
                              <button
                                type="button"
                                onClick={() => drillMissedMotif(missed().motif)}
                                class="dc-filter-pill gap-1.5 max-w-full"
                                style={{
                                  background:
                                    'color-mix(in oklab, var(--state-warn) 12%, var(--bg-elevated))',
                                  'border-color': 'color-mix(in oklab, var(--state-warn) 38%, transparent)',
                                  color: 'var(--text-primary)',
                                }}
                                title={tr(
                                  'Immediately target puzzles with this missed motif',
                                  'Practicar de inmediato ejercicios con este motivo fallado'
                                )}
                              >
                                <Target
                                  class="h-3 w-3 shrink-0"
                                  style={{ color: 'var(--state-warn)' }}
                                  aria-hidden="true"
                                />
                                <span class="truncate">
                                  {tr('Drill missed motif:', 'Practicar motivo:')}{' '}
                                  <strong>{formatThemeLabel(missed().motif)}</strong>
                                </span>
                                <Show when={missed().count > 1}>
                                  <span
                                    class="shrink-0 text-[10.5px] font-semibold tabular-nums opacity-80"
                                    style={{ 'font-family': 'var(--app-mono-font)' }}
                                  >
                                    ×{missed().count}
                                  </span>
                                </Show>
                              </button>
                            </div>
                          )}
                        </Show>

                        <div class="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={showHint}
                            aria-keyshortcuts="h"
                            title={tr('Hint (H)', 'Pista (H)')}
                            class="dc-tool-btn dc-tool-btn--tonal"
                          >
                            <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Hint', 'Pista')}</span>
                            <kbd class="dc-kbd hidden sm:inline-flex">H</kbd>
                          </button>
                          <Show when={puzzle() && status() !== 'solved'}>
                            <button
                              type="button"
                              onClick={() => {
                                const exp = puzzle()?.movesUci[moveIndex()];
                                if (exp) {
                                  const san = uciToSan(fen(), exp) ?? exp;
                                  showToast(
                                    tr(
                                      `Best move: ${formatSan(san, notation())}`,
                                      `Mejor jugada: ${formatSan(san, notation())}`
                                    ),
                                    'info'
                                  );
                                  setHintArrow([
                                    { from: exp.slice(0, 2), to: exp.slice(2, 4), brush: 'green' },
                                  ]);
                                }
                              }}
                              class="dc-tool-btn dc-tool-btn--tonal"
                            >
                              {tr('Solution', 'Solución')}
                            </button>
                          </Show>
                          <button
                            type="button"
                            onClick={openCurrentInAnalysis}
                            aria-keyshortcuts="a"
                            title={tr('Open in Analyze (A)', 'Abrir en Analizar (A)')}
                            class="dc-tool-btn dc-tool-btn--tonal"
                          >
                            <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Analyze', 'Analizar')}</span>
                            <kbd class="dc-kbd hidden sm:inline-flex">A</kbd>
                          </button>
                          <DuIconSwapButton
                            icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                            iconOnly
                            title={tr('Copy FEN', 'Copiar FEN')}
                            ariaLabel={tr('Copy puzzle FEN', 'Copiar FEN del ejercicio')}
                            class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
                            onClick={copyCurrentFen}
                          />
                          <Show when={tab() !== 'woodpecker'}>
                            <button
                              type="button"
                              onClick={() => void fetchNextPuzzle()}
                              aria-keyshortcuts={status() === 'solved' ? 'Space Enter' : undefined}
                              title={
                                status() === 'solved'
                                  ? tr('Next puzzle (Space / Enter)', 'Siguiente puzzle (Espacio / Enter)')
                                  : tr('Skip to next puzzle', 'Saltar al siguiente puzzle')
                              }
                              class="ml-auto style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                            >
                              <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{tr('Next', 'Siguiente')}</span>
                              <Show when={status() === 'solved'}>
                                <kbd
                                  class="dc-kbd hidden sm:inline-flex"
                                  style={{
                                    background: 'color-mix(in oklab, currentColor 16%, transparent)',
                                    color: 'inherit',
                                  }}
                                >
                                  ↵
                                </kbd>
                              </Show>
                            </button>
                          </Show>
                        </div>

                        <Show when={puzzle() && status() === 'solved'}>
                          <DuPrettyDetails
                            open
                            icon={() => <Sparkles class="h-3.5 w-3.5 text-[var(--accent)]" />}
                            summary={tr('Tactical themes', 'Temas tácticos')}
                            badge={puzzle()!.themes.length}
                          >
                            <div class="flex flex-wrap gap-1.5 pt-1">
                              <For each={puzzle()!.themes.slice(0, 6)}>
                                {(th) => (
                                  <DuTag tone="neutral" size="xs">
                                    {formatThemeLabel(th)}
                                  </DuTag>
                                )}
                              </For>
                            </div>
                          </DuPrettyDetails>
                        </Show>

                        {/* Quiet Session Stats Footer — balanced right rail inside 1440×900 */}
                        <div
                          class="grid grid-cols-3 gap-2 pt-2.5 tabular-nums"
                          style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                        >
                          <div>
                            <div class="text-[11px] text-[var(--text-muted)]">
                              {tr('Solved today', 'Resueltos hoy')}
                            </div>
                            <div class="text-[13px] font-semibold text-[var(--text-primary)]">
                              <DuRollingNumber value={stats()?.solvedToday ?? 0} />
                            </div>
                          </div>
                          <div ref={streakEl}>
                            <div class="text-[11px] text-[var(--text-muted)]">{tr('Streak', 'Racha')}</div>
                            <div class="text-[13px] font-semibold text-[var(--text-primary)]">
                              <DuRollingNumber value={activeStreak()} />
                            </div>
                          </div>
                          <div class="text-right">
                            <div class="text-[11px] text-[var(--text-muted)]">
                              {tr('Puzzle ID', 'ID puzzle')}
                            </div>
                            <div
                              class="text-[12.5px] font-medium text-[var(--text-secondary)] truncate"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {puzzle()?.id ? `#${puzzle()!.id}` : '—'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </DuSkeletonReveal>
                  }
                >
                  <DuSkeletonReveal loading={loadingFsrs()} variant="lines" rows={3}>
                    <Show
                      when={activeFsrsCard()}
                      fallback={
                        <p class="text-[12.5px] text-[var(--text-secondary)] m-0">
                          {tr(
                            'No tactical review cards due. Missed puzzles and mistakes from Analyze queue here automatically.',
                            'Sin tarjetas FSRS pendientes. Los puzzles fallados y errores de Analizar aparecerán aquí.'
                          )}
                        </p>
                      }
                    >
                      {(card) => (
                        <div class="space-y-2.5">
                          <div class="flex items-center justify-between text-[12px] text-[var(--text-muted)] tabular-nums">
                            <span>
                              {tr('Card', 'Tarjeta')} <DuRollingNumber value={fsrsIdx() + 1} /> /{' '}
                              {fsrsQueue().length}
                            </span>
                            <DuBadge tone="neutral" size="xs" mono>
                              {tr('Reps:', 'Repasos:')} <DuRollingNumber value={card().reps} />
                            </DuBadge>
                          </div>
                          <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
                            {card().title}
                          </h3>
                          <Show when={card().promptNote}>
                            <p class="text-[12.5px] text-[var(--text-secondary)] m-0">{card().promptNote}</p>
                          </Show>

                          <div aria-live="polite">
                            <Show when={status() === 'wrong'}>
                              <div
                                ref={feedbackEl}
                                class="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[12.5px]"
                                style={{
                                  background:
                                    'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                                  color: 'var(--state-danger)',
                                }}
                              >
                                <XCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>
                                  {tr(
                                    'Not the saved move. Follow the hint arrow and try again.',
                                    'No es la jugada guardada. Revisa la flecha guía e intenta de nuevo.'
                                  )}
                                </span>
                              </div>
                            </Show>
                          </div>

                          <div class="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={showHint}
                              aria-keyshortcuts="h"
                              title={tr('Hint (H)', 'Pista (H)')}
                              class="dc-tool-btn dc-tool-btn--tonal"
                            >
                              <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{tr('Hint', 'Pista')}</span>
                              <kbd class="dc-kbd hidden sm:inline-flex">H</kbd>
                            </button>
                            <button
                              type="button"
                              onClick={openCurrentInAnalysis}
                              aria-keyshortcuts="a"
                              title={tr('Open in Analyze (A)', 'Abrir en Analizar (A)')}
                              class="dc-tool-btn dc-tool-btn--tonal"
                            >
                              <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{tr('Analyze', 'Analizar')}</span>
                              <kbd class="dc-kbd hidden sm:inline-flex">A</kbd>
                            </button>
                            <DuIconSwapButton
                              icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                              iconOnly
                              title={tr('Copy FEN', 'Copiar FEN')}
                              ariaLabel={tr('Copy card FEN', 'Copiar FEN de la tarjeta')}
                              class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
                              onClick={copyCurrentFen}
                            />
                          </div>

                          <Show when={fsrsAwaitingGrade()}>
                            <div ref={feedbackEl} class="space-y-2 pt-1" aria-live="polite">
                              <p class="text-[12px] font-medium m-0" style={{ color: 'var(--state-good)' }}>
                                {tr(
                                  'Correct. Rate recall to schedule the next interval:',
                                  'Exacto. Califica tu recuerdo para programar el siguiente intervalo:'
                                )}
                              </p>
                              <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                                <button
                                  type="button"
                                  onClick={() => void gradeFsrs(1)}
                                  class="dc-tool-btn justify-center"
                                  style={{
                                    background:
                                      'color-mix(in oklab, var(--state-danger) 15%, var(--bg-elevated))',
                                    color: 'var(--state-danger)',
                                  }}
                                >
                                  {tr('Again', 'Otra vez')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void gradeFsrs(2)}
                                  class="dc-tool-btn dc-tool-btn--tonal justify-center"
                                >
                                  {tr('Hard', 'Difícil')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void gradeFsrs(3)}
                                  class="style-7 slim rounded primary-container on-primary-container-text justify-center anim-ripple"
                                >
                                  {tr('Good', 'Bien')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void gradeFsrs(4)}
                                  class="dc-tool-btn justify-center"
                                  style={{
                                    background:
                                      'color-mix(in oklab, var(--state-good) 15%, var(--bg-elevated))',
                                    color: 'var(--state-good)',
                                  }}
                                >
                                  {tr('Easy', 'Fácil')}
                                </button>
                              </div>
                            </div>
                          </Show>
                        </div>
                      )}
                    </Show>
                  </DuSkeletonReveal>
                </Show>
              </section>

              {/* Motif Filter & Elo Range Card — ONE clean row + hairline divider */}
              <Show when={tab() === 'adaptive' || tab() === 'blindfold'}>
                <section
                  class="content-box surface-container-low"
                  style={{ padding: '12px 16px', gap: '10px' }}
                >
                  <div class="space-y-1.5">
                    <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {tr('Tactical motif', 'Motivo táctico')}
                    </span>

                    <div class="flex flex-wrap items-center gap-1.5">
                      <For each={QUICK_MOTIFS}>
                        {(m) => {
                          const isSelected = () => themeFilter() === m.id;
                          return (
                            <button
                              type="button"
                              aria-pressed={isSelected() ? 'true' : 'false'}
                              onClick={() => applyThemeFilter(m.id)}
                              class="dc-filter-pill"
                            >
                              {lang() === 'es' ? m.labelEs : m.labelEn}
                            </button>
                          );
                        }}
                      </For>

                      <DuPrettySelect
                        id="tactics-theme-select"
                        compact
                        searchable
                        ariaLabel={tr('More tactical motifs', 'Más motivos tácticos')}
                        placeholder={tr('More motifs…', 'Más motivos…')}
                        searchPlaceholder={tr('Search motif…', 'Buscar motivo…')}
                        value={themeFilter()}
                        onChange={applyThemeFilter}
                        options={themeSelectOptions()}
                      />
                    </div>
                  </div>

                  <div
                    class="space-y-2 pt-2"
                    style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                  >
                    <DuSwitch
                      checked={customRange()}
                      onChange={setCustomRange}
                      label={tr('Custom Elo range', 'Rango manual de Elo')}
                    />

                    <Show when={customRange()}>
                      <div class="space-y-2">
                        <div class="flex flex-wrap items-center gap-x-3.5 gap-y-2">
                          <DuStepper
                            compact
                            label={tr('Min', 'Mín.')}
                            value={minRating()}
                            min={400}
                            max={Math.max(500, maxRating() - 100)}
                            step={50}
                            unit="Elo"
                            class="[&_.dc-stepper__val]:min-w-[64px]"
                            onChange={setMinRating}
                          />
                          <DuStepper
                            compact
                            label={tr('Max', 'Máx.')}
                            value={maxRating()}
                            min={Math.min(2900, minRating() + 100)}
                            max={3000}
                            step={50}
                            unit="Elo"
                            class="[&_.dc-stepper__val]:min-w-[64px]"
                            onChange={setMaxRating}
                          />
                        </div>
                        <DuAsyncButton
                          compact
                          label={tr('Apply range', 'Aplicar rango')}
                          loadingLabel={tr('Loading…', 'Cargando…')}
                          successLabel={tr('Applied', 'Aplicado')}
                          icon={() => <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />}
                          onAction={() => fetchNextPuzzle()}
                          class="style-7 slim rounded surface-container anim-ripple"
                        />
                      </div>
                    </Show>
                  </div>
                </section>
              </Show>
            </div>
          </div>
        }
      >
        <Suspense
          fallback={
            <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div class="lg:col-span-5">
                <DuSkeletonReveal
                  variant="card"
                  rows={4}
                  ariaLabel={tr('Loading Woodpecker sets…', 'Cargando sets Woodpecker…')}
                />
              </div>
              <div class="lg:col-span-7">
                <DuSkeletonReveal variant="card" rows={4} />
              </div>
            </div>
          }
        >
          <WoodpeckerView onStartCycle={handleStartWoodpeckerCycle} />
        </Suspense>
      </Show>
    </div>
  );
}
