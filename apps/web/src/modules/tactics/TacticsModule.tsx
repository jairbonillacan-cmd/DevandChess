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
import { api } from '../../lib/api';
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
    try {
      const [s, due] = await Promise.all([
        api.get<StatsCompat>('/api/puzzles/stats'),
        api.get<{ cards: FsrsCardRecord[]; totalDue?: number }>('/api/fsrs/due?type=all&limit=50'),
      ]);
      if (disposed) return;
      setStats(s);
      setDueFsrsCount(due.totalDue ?? due.cards.length);
    } catch {
      // ignore
    }
  };

  const loadWoodpecker = async () => {
    try {
      const res = await api.get<{ sets: WoodpeckerSet[] }>('/api/puzzles/woodpecker');
      if (!disposed) setWpSets(res.sets);
    } catch {
      // ignore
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
    const res = await api.get<{ cards: FsrsCardRecord[] }>('/api/fsrs/due?type=all&all=1&limit=50');
    if (disposed) return;
    const filtered = res.cards.filter((c) => c.cardType === 'puzzle' || c.cardType === 'blunder');
    const queue = filtered.length > 0 ? filtered : res.cards;
    setFsrsQueue(queue);
    setFsrsIdx(0);
    setFsrsAwaitingGrade(false);
    if (queue[0]) setupFsrsCard(queue[0]);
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
    const res = await api.get<{ puzzle?: PuzzleRecord | null; puzzles?: PuzzleRecord[] }>(
      `/api/puzzles/next?${params.toString()}`
    );
    if (disposed) return;
    const picked = res.puzzles?.[0] ?? res.puzzle ?? null;
    if (picked) {
      seenIds.push(picked.id);
      if (seenIds.length > 80) seenIds = seenIds.slice(-40);
      setupPuzzleOnBoard(picked);
    }
  };

  onMount(() => {
    void loadStats();
    void loadWoodpecker();
    void fetchNextPuzzle('adaptive');
    onCleanup(() => {
      disposed = true;
      clearPendingTimer();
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

  const activeFsrsCard = () => fsrsQueue()[fsrsIdx()];
  const turnSide = () => (fen().split(' ')[1] === 'b' ? 'black' : 'white');
  const totalInParquet = () => stats()?.totalInParquet ?? stats()?.totalInDb ?? 50000;

  return (
    <div class="space-y-3.5">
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
            <div class="simple-container align-center gap-12 body-small on-surface-variant-text tabular-nums">
              <span class="status-chip" data-tone="primary">
                {tr('Rating:', 'Rating:')} <DuRollingNumber value={st().tacticalRating ?? 1000} />
              </span>
              <span>
                {totalInParquet().toLocaleString(localeTag())} {tr('puzzles', 'puzzles')}
              </span>
            </div>
          )}
        </Show>
      </div>

      <Show
        when={tab() === 'woodpecker' && !activeWp()}
        fallback={
          <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <div class="flex justify-center lg:col-span-7">
              <ChessboardSolid
                fen={fen()}
                orientation={orientation()}
                movableColor={turnSide()}
                lastMove={lastMove()}
                arrows={hintArrow()}
                blindfold={tab() === 'blindfold'}
                onMove={(from, to, promo) => void handlePuzzleMove(from, to, promo)}
                maxWidth={560}
              />
            </div>

            <div class="space-y-3 lg:col-span-5">
              <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
                <Show when={tab() === 'storm'}>
                  <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-3">
                    <div class="simple-container justify-between align-center gap-12">
                      <div class="simple-container align-center gap-16 tabular-nums">
                        <span
                          class="headline-small primary-text"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                        >
                          {Math.floor(stormSeconds() / 60)}:{String(stormSeconds() % 60).padStart(2, '0')}
                        </span>
                        <div class="body-small on-surface-variant-text">
                          <div>
                            {tr('Score:', 'Puntos:')}{' '}
                            <strong class="on-surface-text">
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
                        class="style-7 slim rounded primary-container on-primary-container-text variant-bright"
                      >
                        {stormActive()
                          ? tr('Restart Storm', 'Reiniciar')
                          : tr('Start Storm', 'Iniciar Storm')}
                      </button>
                    </div>
                  </div>
                </Show>

                <Show when={tab() === 'woodpecker' && activeWp()}>
                  {(wp) => (
                    <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-3">
                      <div class="simple-container justify-between align-center gap-8">
                        <div class="min-w-0">
                          <div class="label-large on-surface-text truncate">{wp().set.name}</div>
                          <div class="body-small outline-text tabular-nums">
                            {tr('Puzzle', 'Ejercicio')} <DuRollingNumber value={wp().index + 1} /> /{' '}
                            {wp().puzzles.length}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveWp(null)}
                          class="style-7 slim rounded surface-container"
                        >
                          {tr('Exit cycle', 'Salir')}
                        </button>
                      </div>
                    </div>
                  )}
                </Show>

                <Show
                  when={tab() === 'fsrs'}
                  fallback={
                    <>
                      <div class="simple-container justify-between align-center gap-8">
                        <span class="title-small on-surface-text">
                          {orientation() === 'white'
                            ? tr('White to move', 'Juegan las Blancas')
                            : tr('Black to move', 'Juegan las Negras')}
                        </span>
                        <Show when={puzzle()}>
                          {(p) => (
                            <span class="status-chip tabular-nums" data-tone="primary">
                              {p().rating} Elo
                            </span>
                          )}
                        </Show>
                      </div>

                      <Show when={tab() === 'blindfold'}>
                        <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                          {tr(
                            'Hover the board briefly to peek at piece placement.',
                            'Pasa el cursor sobre el tablero para confirmar posiciones.'
                          )}
                        </p>
                      </Show>

                      <div aria-live="polite">
                        <Show when={status() === 'solved'}>
                          <div class="du-banner">
                            <CheckCircle2
                              class="h-4 w-4 shrink-0"
                              style={{ color: 'var(--md-sys-color-success)' }}
                              aria-hidden="true"
                            />
                            <span class="body-small on-surface-text">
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
                          <div class="du-banner anim-error-shake" data-tone="error">
                            <XCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span class="body-small">
                              {tr(
                                'Not the strongest move. Check forcing lines and try again.',
                                'No es la más fuerte. Revisa jugadas forzadas e intenta de nuevo.'
                              )}
                            </span>
                          </div>
                        </Show>
                      </div>

                      <div class="simple-container wrap align-center gap-8">
                        <button
                          type="button"
                          onClick={showHint}
                          class="style-7 slim rounded surface-container anim-ripple"
                        >
                          <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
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
                            class="style-7 slim rounded surface-container anim-ripple"
                          >
                            {tr('Solution', 'Ver solución')}
                          </button>
                        </Show>
                        <button
                          type="button"
                          onClick={() =>
                            openInAnalysis({ fen: fen(), title: `Puzzle #${puzzle()?.id ?? ''}` })
                          }
                          class="style-7 slim rounded surface-container anim-ripple"
                        >
                          <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('Analyze', 'Analizar')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void fetchNextPuzzle()}
                          class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple ml-auto"
                        >
                          <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{tr('Next', 'Siguiente')}</span>
                        </button>
                      </div>

                      <Show when={puzzle() && status() === 'solved'}>
                        <div class="simple-container wrap gap-4">
                          <For each={puzzle()!.themes.slice(0, 5)}>
                            {(th) => (
                              <span class="status-chip" data-tone="primary">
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
                      <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                        {tr(
                          'No tactical review cards due. Missed puzzles and mistakes from Analyze queue here automatically.',
                          'Sin tarjetas FSRS pendientes. Los puzzles fallados y errores de Analizar aparecerán aquí.'
                        )}
                      </p>
                    }
                  >
                    {(card) => (
                      <div class="space-y-3">
                        <div class="simple-container justify-between body-small outline-text tabular-nums">
                          <span>
                            {tr('Card', 'Tarjeta')} {fsrsIdx() + 1} / {fsrsQueue().length}
                          </span>
                          <span>
                            {tr('Reps:', 'Repasos:')} {card().reps}
                          </span>
                        </div>
                        <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                          {card().title}
                        </h3>
                        <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                          {card().promptNote}
                        </p>

                        <Show when={fsrsAwaitingGrade()}>
                          <div class="space-y-2 pt-1" aria-live="polite">
                            <p class="body-small" style={{ color: 'var(--md-sys-color-success)', margin: 0 }}>
                              {tr(
                                'Correct. Rate recall to schedule the next interval:',
                                'Exacto. Califica tu recuerdo para programar el siguiente intervalo:'
                              )}
                            </p>
                            <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              <button
                                type="button"
                                onClick={() => void gradeFsrs(1)}
                                class="style-7 slim rounded error-container on-error-container-text anim-ripple"
                              >
                                {tr('Again', 'Otra vez')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void gradeFsrs(2)}
                                class="style-7 slim rounded secondary-container on-secondary-container-text anim-ripple"
                              >
                                {tr('Hard', 'Difícil')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void gradeFsrs(3)}
                                class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                              >
                                {tr('Good', 'Bien')}
                              </button>
                              <button
                                type="button"
                                onClick={() => void gradeFsrs(4)}
                                class="style-7 slim rounded tertiary-container on-tertiary-container-text anim-ripple"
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

              <Show when={tab() === 'adaptive' || tab() === 'blindfold'}>
                <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
                  <div class="du-field-group">
                    <label class="du-field-label" for="tactics-theme-select">
                      {tr('Tactical motif', 'Motivo táctico')}
                    </label>
                    <select
                      id="tactics-theme-select"
                      value={themeFilter()}
                      onChange={(e) => {
                        setThemeFilter(e.currentTarget.value);
                        void fetchNextPuzzle();
                      }}
                      class="du-custom-select full-width"
                    >
                      <option value="all">
                        {tr('All motifs (adaptive)', 'Todos los motivos (adaptativo)')}
                      </option>
                      <For each={THEME_ENTRIES}>
                        {([k, v]) => (
                          <option value={k}>{lang() === 'es' ? v.label : formatThemeLabel(k)}</option>
                        )}
                      </For>
                    </select>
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
                        class="style-2 tabular-nums"
                        placeholder={tr('Min', 'Mín.')}
                      />
                      <input
                        type="number"
                        step={50}
                        aria-label={tr('Maximum Elo', 'ELO máximo')}
                        value={maxRating()}
                        onInput={(e) => setMaxRating(Number(e.currentTarget.value))}
                        class="style-2 tabular-nums"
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
        <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5 lg:col-span-5">
            <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
              {tr('New Woodpecker Set', 'Nuevo set Woodpecker')}
            </h3>
            <div class="space-y-3">
              <div class="du-field-group">
                <label class="du-field-label" for="wp-name">
                  {tr('Set name', 'Nombre del set')}
                </label>
                <input
                  id="wp-name"
                  type="text"
                  autocomplete="off"
                  value={wpName()}
                  onInput={(e) => setWpName(e.currentTarget.value)}
                  class="style-2 full-width"
                />
              </div>
              <div class="grid grid-cols-3 gap-2">
                <div class="du-field-group">
                  <label class="du-field-label" for="wp-count">
                    {tr('Count', 'Cantidad')}
                  </label>
                  <input
                    id="wp-count"
                    type="number"
                    min={10}
                    max={300}
                    value={wpCount()}
                    onInput={(e) => setWpCount(Number(e.currentTarget.value))}
                    class="style-2 full-width tabular-nums"
                  />
                </div>
                <div class="du-field-group">
                  <label class="du-field-label" for="wp-min">
                    {tr('Min Elo', 'ELO mín.')}
                  </label>
                  <input
                    id="wp-min"
                    type="number"
                    step={50}
                    value={wpMin()}
                    onInput={(e) => setWpMin(Number(e.currentTarget.value))}
                    class="style-2 full-width tabular-nums"
                  />
                </div>
                <div class="du-field-group">
                  <label class="du-field-label" for="wp-max">
                    {tr('Max Elo', 'ELO máx.')}
                  </label>
                  <input
                    id="wp-max"
                    type="number"
                    step={50}
                    value={wpMax()}
                    onInput={(e) => setWpMax(Number(e.currentTarget.value))}
                    class="style-2 full-width tabular-nums"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => void createWoodpeckerSet()}
                class="style-7 rounded primary-container on-primary-container-text variant-bright full-width anim-ripple"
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
                <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-8 text-center">
                  <span class="body-medium outline-text">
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
                    class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3"
                    style={{
                      'content-visibility': 'auto',
                      'contain-intrinsic-size': 'auto 124px',
                    }}
                  >
                    <div class="flex items-start justify-between gap-3">
                      <div class="min-w-0">
                        <h4 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
                          {set.name}
                        </h4>
                        <p class="body-small outline-text tabular-nums mt-0.5" style={{ margin: 0 }}>
                          {set.puzzleIds.length} {tr('puzzles', 'puzzles')} · {set.minRating}–{set.maxRating}{' '}
                          Elo
                        </p>
                      </div>
                      <div class="simple-container align-center gap-6 shrink-0">
                        <button
                          type="button"
                          onClick={() => void resumeWoodpecker(set)}
                          class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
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
                          class="style-7 for-icon small rounded clear error-text"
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
                            <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-2.5 gap-1">
                              <div class="simple-container justify-between align-center">
                                <span class="label-medium on-surface-text">
                                  {tr('Cycle', 'Ciclo')} {c.cycleNumber}
                                </span>
                                <span
                                  class="status-chip"
                                  data-tone={c.status === 'completed' ? 'success' : 'primary'}
                                >
                                  {c.status === 'completed' ? tr('Done', 'Listo') : tr('Active', 'En curso')}
                                </span>
                              </div>
                              <div class="body-small on-surface-variant-text">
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
