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
  type WoodpeckerSet,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  EyeOff,
  Flame,
  HelpCircle,
  Layers,
  Microscope,
  Play,
  Plus,
  RefreshCw,
  Timer,
  Trash2,
  XCircle,
} from 'lucide-solid';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { DuPrettyTabs, DuRollingNumber, DuSwitch } from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, loadProfile, openInAnalysis, profile, showToast } from '../../store/appStore';

type TacticsTab = 'adaptive' | 'woodpecker' | 'storm' | 'blindfold' | 'fsrs';

type StatsCompat = Partial<PuzzleStats> & {
  totalInDb?: number;
  dueFsrsTactics?: number;
};

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const THEME_ENTRIES = Object.entries(TACTIC_THEMES_ES);

const QUICK_MOTIFS = [
  { id: 'all', labelEn: 'All', labelEs: 'Todos' },
  { id: 'mate', labelEn: 'Mate', labelEs: 'Mate' },
  { id: 'fork', labelEn: 'Fork', labelEs: 'Horquilla' },
  { id: 'pin', labelEn: 'Pin', labelEs: 'Clavada' },
  { id: 'sacrifice', labelEn: 'Sacrifice', labelEs: 'Sacrificio' },
  { id: 'endgame', labelEn: 'Endgame', labelEs: 'Final' },
] as const;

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
  let wpAbort: AbortController | null = null;
  let fsrsAbort: AbortController | null = null;

  const clearPendingTimer = () => {
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      pendingTimer = undefined;
    }
  };

  const [tab, setTab] = createSignal<TacticsTab>('adaptive');
  const [stats, setStats] = createSignal<StatsCompat | null>(null);
  const [dueFsrsCount, setDueFsrsCount] = createSignal(0);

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

  const [stormActive, setStormActive] = createSignal(false);
  const [stormSeconds, setStormSeconds] = createSignal(180);
  const [stormScore, setStormScore] = createSignal(0);
  const [stormStreak, setStormStreak] = createSignal(0);
  const [stormErrors, setStormErrors] = createSignal(0);

  const [wpSets, setWpSets] = createSignal<WoodpeckerSet[]>([]);
  const [wpName, setWpName] = createSignal('Woodpecker Set #1');
  const [wpCount, setWpCount] = createSignal(50);
  const [wpMin, setWpMin] = createSignal(900);
  const [wpMax, setWpMax] = createSignal(1400);
  const [activeWp, setActiveWp] = createSignal<{
    set: WoodpeckerSet;
    cycleId: string;
    elapsedSeconds: number;
    puzzles: PuzzleRecord[];
    index: number;
  } | null>(null);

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

  const loadWoodpecker = async () => {
    wpAbort?.abort();
    const ac = new AbortController();
    wpAbort = ac;
    try {
      const res = await apiRequest<{ sets: WoodpeckerSet[] }>('/api/puzzles/woodpecker', {
        signal: ac.signal,
      });
      if (!disposed && !ac.signal.aborted) setWpSets(res.sets);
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
    }
  };

  onMount(() => {
    void loadStats();
    void loadWoodpecker();
    void fetchNextPuzzle('adaptive');
    onCleanup(() => {
      disposed = true;
      clearPendingTimer();
      puzzleAbort?.abort();
      statsAbort?.abort();
      wpAbort?.abort();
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
      } else {
        setStatus('wrong');
        playChessSound('wrong', soundOn());
        setHintArrow([{ from: expected.slice(0, 2), to: expected.slice(2, 4), brush: 'yellow' }]);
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
      setFailedOnce(true);
      setStatus('wrong');
      playChessSound('wrong', soundOn());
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
      setStatus('solved');
      playChessSound('correct', soundOn());
      const elapsedMs = Date.now() - startTimeMs;

      const wp = activeWp();
      if (tab() === 'woodpecker' && wp) {
        const nextWpIdx = wp.index + 1;
        const completed = nextWpIdx >= wp.puzzles.length;
        const deltaSec = Math.max(1, Math.round(elapsedMs / 1000));
        const totalElapsed = wp.elapsedSeconds + deltaSec;
        await api.post(`/api/puzzles/woodpecker/cycles/${wp.cycleId}/progress`, {
          solvedDelta: 1,
          correctDelta: failedOnce() ? 0 : 1,
          elapsedSeconds: totalElapsed,
          currentIndex: nextWpIdx,
          completed,
        });
        if (disposed) return;
        await loadWoodpecker();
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
        setStormStreak((s) => s + 1);
        void api.post('/api/puzzles/attempt', {
          puzzleId: activePuz.id,
          mode: 'storm',
          solved: !failedOnce(),
          timeMs: elapsedMs,
          puzzleRating: activePuz.rating,
        });
        clearPendingTimer();
        pendingTimer = window.setTimeout(() => {
          if (!disposed) void fetchNextPuzzle('storm');
        }, 280);
        return;
      }

      const res = await api.post<{ ratingAfter: number; delta: number }>('/api/puzzles/attempt', {
        puzzleId: activePuz.id,
        mode: tab(),
        solved: !failedOnce(),
        timeMs: elapsedMs,
        puzzleRating: activePuz.rating,
      });
      if (disposed) return;
      setRatingDelta(res.delta);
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

  const createWoodpeckerSet = async () => {
    if (!wpName().trim()) return;
    try {
      await api.post('/api/puzzles/woodpecker', {
        name: wpName().trim(),
        minRating: wpMin(),
        maxRating: wpMax(),
        count: wpCount(),
      });
      showToast(tr('Woodpecker set created.', 'Set Woodpecker creado.'), 'ok');
      await loadWoodpecker();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not create Woodpecker set.', 'Error creando set.'),
        'err'
      );
    }
  };

  const resumeWoodpecker = async (set: WoodpeckerSet) => {
    let activeCycle = set.cycles.find((c) => c.status === 'active');
    if (!activeCycle) {
      const created = await api.post<{ id?: string; cycleId?: string; cycleNumber: number }>(
        `/api/puzzles/woodpecker/${set.id}/cycles`
      );
      await loadWoodpecker();
      activeCycle = {
        id: created.id ?? created.cycleId ?? '',
        setId: set.id,
        cycleNumber: created.cycleNumber,
        solvedCount: 0,
        correctCount: 0,
        totalPuzzles: set.puzzleIds.length,
        elapsedSeconds: 0,
        status: 'active',
        currentIndex: 0,
        startedAt: new Date().toISOString(),
      };
    }
    const res = await api.get<{ puzzles: PuzzleRecord[] }>(`/api/puzzles/woodpecker/${set.id}/puzzles`);
    if (disposed) return;
    const idx = Math.min(activeCycle.currentIndex, Math.max(0, res.puzzles.length - 1));
    setActiveWp({
      set,
      cycleId: activeCycle.id,
      elapsedSeconds: activeCycle.elapsedSeconds ?? 0,
      puzzles: res.puzzles,
      index: idx,
    });
    if (res.puzzles[idx]) setupPuzzleOnBoard(res.puzzles[idx]);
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
    } else if (next === 'woodpecker') {
      void loadWoodpecker();
    } else if (next === 'adaptive' || next === 'blindfold') {
      void fetchNextPuzzle(next);
    }
  };

  const applyThemeFilter = (nextTheme: string) => {
    setThemeFilter(nextTheme);
    void fetchNextPuzzle();
  };

  const activeFsrsCard = () => fsrsQueue()[fsrsIdx()];
  const turnSide = () => (fen().split(' ')[1] === 'b' ? 'black' : 'white');
  const totalInParquet = () => stats()?.totalInParquet ?? stats()?.totalInDb ?? 50000;

  return (
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Puzzle modes', 'Modos de táctica')}
          value={tab()}
          onChange={switchTab}
          options={[
            {
              id: 'adaptive',
              label: tr('Adaptive', 'Adaptativo'),
              icon: () => <Brain class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'woodpecker',
              label: 'Woodpecker',
              icon: () => <Layers class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'storm',
              label: tr('3-min Storm', 'Storm 3 min'),
              icon: () => <Timer class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'blindfold',
              label: tr('Blindfold', 'A ciegas'),
              icon: () => <EyeOff class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'fsrs',
              label: tr('Review Deck', 'Repaso FSRS'),
              icon: () => <Flame class="h-3.5 w-3.5" aria-hidden="true" />,
              badge: dueFsrsCount() || undefined,
            },
          ]}
        />

        <Show when={stats()}>
          {(st) => (
            <div class="flex items-center gap-2.5 text-[12px] text-[var(--text-secondary)] tabular-nums">
              <span class="rounded-[7px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                {tr('Rating', 'Rating')}{' '}
                <strong class="ml-0.5 text-[var(--accent)]">
                  <DuRollingNumber value={st().tacticalRating ?? 1000} />
                </strong>
              </span>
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
              <ChessboardSolid
                fen={fen()}
                orientation={orientation()}
                movableColor={turnSide()}
                lastMove={lastMove()}
                arrows={hintArrow()}
                blindfold={tab() === 'blindfold'}
                onMove={(from, to, promo) => void handlePuzzleMove(from, to, promo)}
                maxWidth={540}
              />
            </div>

            <div class="space-y-3 lg:col-span-5">
              {/* Primary Puzzle Companion Card */}
              <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3.5">
                <Show when={tab() === 'storm'}>
                  <div class="flex items-center justify-between gap-3 rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-2.5">
                    <div class="flex items-center gap-3.5 tabular-nums">
                      <span
                        class="text-[22px] font-semibold text-[var(--accent)] leading-none"
                        style={{ 'font-family': 'var(--app-mono-font)' }}
                      >
                        {Math.floor(stormSeconds() / 60)}:{String(stormSeconds() % 60).padStart(2, '0')}
                      </span>
                      <div class="text-[12px] text-[var(--text-secondary)] leading-snug">
                        <div>
                          {tr('Score:', 'Puntos:')}{' '}
                          <strong class="text-[var(--text-primary)]">
                            <DuRollingNumber value={stormScore()} />
                          </strong>
                        </div>
                        <div>
                          {tr('Streak:', 'Racha:')} {stormStreak()} · {tr('Misses:', 'Errores:')}{' '}
                          {stormErrors()}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStormSeconds(180);
                        setStormScore(0);
                        setStormStreak(0);
                        setStormErrors(0);
                        setStormActive(true);
                        void fetchNextPuzzle('storm');
                      }}
                      class="inline-flex h-8 items-center rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                      style={{
                        background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                        color: 'var(--md-sys-color-on-primary)',
                      }}
                    >
                      {stormActive() ? tr('Restart', 'Reiniciar') : tr('Start Storm', 'Iniciar Storm')}
                    </button>
                  </div>
                </Show>

                <Show when={tab() === 'woodpecker' && activeWp()}>
                  {(wp) => (
                    <div class="flex items-center justify-between gap-2 rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-2.5">
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                          {wp().set.name}
                        </div>
                        <div class="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                          {tr('Puzzle', 'Ejercicio')} <DuRollingNumber value={wp().index + 1} /> /{' '}
                          {wp().puzzles.length}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveWp(null)}
                        class="inline-flex h-7 items-center rounded-[7px] bg-[var(--bg-surface)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        {tr('Exit cycle', 'Salir')}
                      </button>
                    </div>
                  )}
                </Show>

                <Show
                  when={tab() === 'fsrs'}
                  fallback={
                    <>
                      <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                          <span
                            class="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-[var(--border-strong)]"
                            style={{ background: orientation() === 'white' ? '#f4f2ec' : '#23262c' }}
                            aria-hidden="true"
                          />
                          <span class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
                            {orientation() === 'white'
                              ? tr('White to move', 'Juegan las Blancas')
                              : tr('Black to move', 'Juegan las Negras')}
                          </span>
                        </div>
                        <Show when={puzzle()}>
                          {(p) => (
                            <span class="rounded-[7px] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)] tabular-nums">
                              {p().rating} Elo
                            </span>
                          )}
                        </Show>
                      </div>

                      <Show when={tab() === 'blindfold'}>
                        <p class="text-[12.5px] text-[var(--text-secondary)] m-0">
                          {tr(
                            'Hover the board briefly to peek at piece placement.',
                            'Pasa el cursor sobre el tablero para confirmar posiciones.'
                          )}
                        </p>
                      </Show>

                      <div aria-live="polite">
                        <Show when={status() === 'solved'}>
                          <div
                            class="flex items-center gap-2 rounded-[10px] px-3 py-2.5 text-[12.5px]"
                            style={{
                              background: 'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))',
                              color: 'var(--text-primary)',
                            }}
                          >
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
                          </div>
                        </Show>

                        <Show when={status() === 'wrong'}>
                          <div
                            class="flex items-center gap-2 rounded-[10px] px-3 py-2.5 text-[12.5px] anim-error-shake"
                            style={{
                              background: 'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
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

                      <div class="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={showHint}
                          class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                        >
                          <HelpCircle class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                          <span>{tr('Hint', 'Pista')}</span>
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
                            class="inline-flex h-8 items-center rounded-[8px] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                          >
                            {tr('Solution', 'Ver solución')}
                          </button>
                        </Show>
                        <button
                          type="button"
                          onClick={() =>
                            openInAnalysis({ fen: fen(), title: `Puzzle #${puzzle()?.id ?? ''}` })
                          }
                          class="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--bg-elevated)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                        >
                          <Microscope class="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                          <span>{tr('Analyze', 'Analizar')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void fetchNextPuzzle()}
                          class="ml-auto inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                          style={{
                            background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                            color: 'var(--md-sys-color-on-primary)',
                          }}
                        >
                          <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('Next', 'Siguiente')}</span>
                        </button>
                      </div>

                      <Show when={puzzle() && status() === 'solved'}>
                        <div class="flex flex-wrap gap-1.5 pt-0.5">
                          <For each={puzzle()!.themes.slice(0, 5)}>
                            {(th) => (
                              <span class="rounded-[6px] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                                {formatThemeLabel(th)}
                              </span>
                            )}
                          </For>
                        </div>
                      </Show>
                    </>
                  }
                >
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
                      <div class="space-y-3">
                        <div class="flex items-center justify-between text-[12px] text-[var(--text-muted)] tabular-nums">
                          <span>
                            {tr('Card', 'Tarjeta')} {fsrsIdx() + 1} / {fsrsQueue().length}
                          </span>
                          <span>
                            {tr('Reps:', 'Repasos:')} {card().reps}
                          </span>
                        </div>
                        <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
                          {card().title}
                        </h3>
                        <p class="text-[12.5px] text-[var(--text-secondary)] m-0">{card().promptNote}</p>

                        <Show when={fsrsAwaitingGrade()}>
                          <div class="space-y-2 pt-1" aria-live="polite">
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
                                class="h-8 rounded-[8px] px-2 text-[12px] font-medium cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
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
                                class="h-8 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.97]"
                              >
                                {tr('Hard', 'Difícil')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void gradeFsrs(3)}
                                class="h-8 rounded-[8px] px-2 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
                                style={{
                                  background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                                  color: 'var(--md-sys-color-on-primary)',
                                }}
                              >
                                {tr('Good', 'Bien')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void gradeFsrs(4)}
                                class="h-8 rounded-[8px] px-2 text-[12px] font-medium cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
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
                </Show>
              </div>

              {/* Motif Filter & Elo Range Card — Tonal Quick Chips + Custom-Chevron Select */}
              <Show when={tab() === 'adaptive' || tab() === 'blindfold'}>
                <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3">
                  <div class="space-y-2">
                    <span class="block text-[11.5px] font-medium text-[var(--text-secondary)]">
                      {tr('Tactical motif', 'Motivo táctico')}
                    </span>

                    <fieldset
                      aria-label={tr('Quick tactical motifs', 'Motivos tácticos rápidos')}
                      class="flex flex-wrap gap-1.5 border-0 m-0 p-0 min-w-0"
                    >
                      <For each={QUICK_MOTIFS}>
                        {(m) => {
                          const isSelected = () => themeFilter() === m.id;
                          return (
                            <button
                              type="button"
                              aria-pressed={isSelected() ? 'true' : 'false'}
                              onClick={() => applyThemeFilter(m.id)}
                              class={`h-7 rounded-[8px] px-2.5 text-[12px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                                isSelected()
                                  ? 'bg-[var(--dc-active-soft)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--accent)]'
                                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {lang() === 'es' ? m.labelEs : m.labelEn}
                            </button>
                          );
                        }}
                      </For>
                    </fieldset>

                    <div class="relative">
                      <select
                        id="tactics-theme-select"
                        aria-label={tr('All tactical motifs', 'Todos los motivos tácticos')}
                        value={themeFilter()}
                        onChange={(e) => applyThemeFilter(e.currentTarget.value)}
                        class="w-full h-9 appearance-none rounded-[9px] bg-[var(--bg-elevated)] pl-3 pr-8 text-[12.5px] font-medium text-[var(--text-primary)] border-0 ring-1 ring-inset ring-transparent hover:bg-[var(--bg-hover)] focus:ring-[var(--accent)] focus:outline-none transition-[background-color,box-shadow] cursor-pointer"
                      >
                        <option
                          value="all"
                          style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                        >
                          {tr('All motifs (adaptive)', 'Todos los motivos (adaptativo)')}
                        </option>
                        <For each={THEME_ENTRIES}>
                          {([k, v]) => (
                            <option
                              value={k}
                              style={{ background: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                            >
                              {lang() === 'es' ? v.label : formatThemeLabel(k)}
                            </option>
                          )}
                        </For>
                      </select>
                      <ChevronDown
                        class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <DuSwitch
                    checked={customRange()}
                    onChange={setCustomRange}
                    label={tr('Custom Elo range', 'Rango manual de ELO')}
                  />

                  <Show when={customRange()}>
                    <div class="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        step={50}
                        aria-label={tr('Minimum Elo', 'ELO mínimo')}
                        value={minRating()}
                        onInput={(e) => setMinRating(Number(e.currentTarget.value))}
                        class="h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[12.5px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                        placeholder={tr('Min', 'Mín.')}
                      />
                      <input
                        type="number"
                        step={50}
                        aria-label={tr('Maximum Elo', 'ELO máximo')}
                        value={maxRating()}
                        onInput={(e) => setMaxRating(Number(e.currentTarget.value))}
                        class="h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[12.5px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                        placeholder={tr('Max', 'Máx.')}
                      />
                    </div>
                  </Show>
                </div>
              </Show>
            </div>
          </div>
        }
      >
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3.5 lg:col-span-5">
            <h3 class="text-[14px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0">
              {tr('New Woodpecker Set', 'Nuevo set Woodpecker')}
            </h3>
            <div class="space-y-3">
              <div class="space-y-1.5">
                <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-name">
                  {tr('Set name', 'Nombre del set')}
                </label>
                <input
                  id="wp-name"
                  type="text"
                  autocomplete="off"
                  value={wpName()}
                  onInput={(e) => setWpName(e.currentTarget.value)}
                  class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                />
              </div>
              <div class="grid grid-cols-3 gap-2">
                <div class="space-y-1.5">
                  <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-count">
                    {tr('Count', 'Cantidad')}
                  </label>
                  <input
                    id="wp-count"
                    type="number"
                    min={10}
                    max={300}
                    value={wpCount()}
                    onInput={(e) => setWpCount(Number(e.currentTarget.value))}
                    class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div class="space-y-1.5">
                  <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-min">
                    {tr('Min Elo', 'ELO mín.')}
                  </label>
                  <input
                    id="wp-min"
                    type="number"
                    step={50}
                    value={wpMin()}
                    onInput={(e) => setWpMin(Number(e.currentTarget.value))}
                    class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div class="space-y-1.5">
                  <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="wp-max">
                    {tr('Max Elo', 'ELO máx.')}
                  </label>
                  <input
                    id="wp-max"
                    type="number"
                    step={50}
                    value={wpMax()}
                    onInput={(e) => setWpMax(Number(e.currentTarget.value))}
                    class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] tabular-nums border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => void createWoodpeckerSet()}
                class="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
                style={{
                  background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                <Plus class="h-4 w-4" aria-hidden="true" />
                <span>{tr('Create Set & Cycle 1', 'Crear set y Ciclo 1')}</span>
              </button>
            </div>
          </div>

          <div class="space-y-3 lg:col-span-7">
            <Show
              when={wpSets().length > 0}
              fallback={
                <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-8 text-center">
                  <span class="text-[13px] text-[var(--text-muted)]">
                    {tr(
                      'No Woodpecker sets yet. Create your first block of puzzles on the left.',
                      'Aún no tienes sets Woodpecker. Crea tu primer bloque a la izquierda.'
                    )}
                  </span>
                </div>
              }
            >
              <For each={wpSets()}>
                {(set) => (
                  <div
                    class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3"
                    style={{
                      'content-visibility': 'auto',
                      'contain-intrinsic-size': 'auto 124px',
                    }}
                  >
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                          {set.name}
                        </h4>
                        <p class="text-[12px] text-[var(--text-muted)] tabular-nums mt-0.5 m-0">
                          {set.puzzleIds.length} {tr('puzzles', 'puzzles')} · {set.minRating}–{set.maxRating}{' '}
                          Elo
                        </p>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void resumeWoodpecker(set)}
                          class="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                          style={{
                            background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                            color: 'var(--md-sys-color-on-primary)',
                          }}
                        >
                          <Play class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {set.cycles.some((c) => c.status === 'active')
                              ? tr('Continue cycle', 'Continuar ciclo')
                              : tr('Start next cycle', 'Nuevo ciclo')}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.delete(`/api/puzzles/woodpecker/${set.id}`);
                            await loadWoodpecker();
                          }}
                          class="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)] transition-[background-color,color,transform] duration-150 active:scale-[0.96] cursor-pointer"
                          title={tr('Delete set', 'Eliminar set')}
                          aria-label={tr('Delete Woodpecker set', 'Eliminar set Woodpecker')}
                        >
                          <Trash2 class="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div class="grid grid-cols-1 gap-2 sm:grid-cols-3 tabular-nums">
                      <For each={set.cycles}>
                        {(c) => {
                          const pct =
                            c.solvedCount > 0 ? Math.round((c.correctCount / c.solvedCount) * 100) : 0;
                          return (
                            <div class="rounded-[10px] bg-[var(--bg-elevated)] p-2.5 space-y-1">
                              <div class="flex items-center justify-between gap-2">
                                <span class="text-[12px] font-semibold text-[var(--text-primary)]">
                                  {tr('Cycle', 'Ciclo')} {c.cycleNumber}
                                </span>
                                <span
                                  class="rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-medium"
                                  style={
                                    c.status === 'completed'
                                      ? {
                                          background:
                                            'color-mix(in oklab, var(--state-good) 14%, var(--bg-surface))',
                                          color: 'var(--state-good)',
                                        }
                                      : {
                                          background: 'var(--dc-active-bg)',
                                          color: 'var(--text-primary)',
                                        }
                                  }
                                >
                                  {c.status === 'completed' ? tr('Done', 'Listo') : tr('Active', 'En curso')}
                                </span>
                              </div>
                              <div class="text-[11.5px] text-[var(--text-secondary)]">
                                {c.currentIndex}/{c.totalPuzzles} · {pct}% ·{' '}
                                {Math.round(c.elapsedSeconds / 60)} min
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                )}
              </For>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
