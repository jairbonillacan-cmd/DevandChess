import {
  countPiecesOnBoard,
  type EndgameLesson,
  formatSan,
  type SyzygyMove,
  type SyzygyResult,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Crown,
  HelpCircle,
  Lightbulb,
  Microscope,
  RotateCcw,
  Shield,
  Swords,
  Table2,
  XCircle,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  type DuBadgeTone,
  DuIconSwapButton,
  DuMatrixThinking,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  DuTag,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, openInPlay, profile, showToast } from '../../store/appStore';

const TOTAL_LAB_POSITIONS = 32;
const DRAW_FORTRESS_TARGET_MOVES = 18;
const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

const STOCKFISH_LEVELS = [
  { elo: 1500, label: '1500', titleEn: '1500 Elo (Friendly)', titleEs: '1500 Elo (Accesible)' },
  { elo: 1900, label: '1900', titleEn: '1900 Elo (Club)', titleEs: '1900 Elo (Club)' },
  { elo: 2400, label: '2400', titleEn: '2400 Elo (Master)', titleEs: '2400 Elo (Maestro)' },
  { elo: 3190, label: 'Max', titleEn: 'Stockfish Max', titleEs: 'Stockfish Máximo' },
] as const;

type EndgameCategoryFilter = 'all' | EndgameLesson['category'];

interface SyzygyState {
  available?: boolean;
  cached?: boolean;
  offline?: boolean;
  reason?: string;
  data?: SyzygyResult | null;
}

interface WdlDisplay {
  label: string;
  shortLabel: string;
  tone: DuBadgeTone;
}

function invertOpponentCategory(category: string): string {
  switch (category) {
    case 'loss':
      return 'win';
    case 'maybe-loss':
      return 'maybe-win';
    case 'blessed-loss':
      return 'cursed-win';
    case 'cursed-win':
      return 'blessed-loss';
    case 'maybe-win':
      return 'maybe-loss';
    case 'win':
      return 'loss';
    default:
      return category;
  }
}

function describeSyzygyWdl(category: string): WdlDisplay {
  switch (category) {
    case 'win':
    case 'maybe-win':
      return {
        label: tr('Win', 'Gana'),
        shortLabel: tr('Win', 'Gana'),
        tone: 'success',
      };
    case 'cursed-win':
      return {
        label: tr('Cursed win (50m)', 'Victoria (50m)'),
        shortLabel: tr('50m draw', 'Tablas 50m'),
        tone: 'warning',
      };
    case 'draw':
      return {
        label: tr('Draw', 'Tablas'),
        shortLabel: tr('Draw', 'Tablas'),
        tone: 'info',
      };
    case 'blessed-loss':
      return {
        label: tr('Blessed draw (50m)', 'Tablas (50m)'),
        shortLabel: tr('50m draw', 'Tablas 50m'),
        tone: 'warning',
      };
    case 'loss':
    case 'maybe-loss':
      return {
        label: tr('Loss', 'Pierde'),
        shortLabel: tr('Loss', 'Pierde'),
        tone: 'danger',
      };
    default:
      return {
        label: category,
        shortLabel: category,
        tone: 'neutral',
      };
  }
}

function formatMoveCount(count: number): string {
  return count === 1 ? tr('1 move', '1 jugada') : tr(`${count} moves`, `${count} jugadas`);
}

function formatSyzygyMoveMetrics(move: SyzygyMove): string {
  const parts: string[] = [];
  if (move.dtz !== null && move.dtz !== undefined) {
    parts.push(`DTZ ${Math.abs(move.dtz)}`);
  }
  if (move.checkmate) {
    parts.push('#');
  } else if (move.dtm !== null && move.dtm !== undefined) {
    parts.push(`DTM ${Math.abs(move.dtm)}`);
  }
  return parts.join(' · ');
}

export function EndgamesModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let lessonSessionId = 0;
  let lessonsAbort: AbortController | null = null;
  let moveAbort: AbortController | null = null;
  let syzygyAbort: AbortController | null = null;
  let boardWrapEl: HTMLDivElement | undefined;
  let outcomeEl: HTMLDivElement | undefined;
  let moveFeedbackEl: HTMLDivElement | undefined;
  let moveCounterEl: HTMLSpanElement | undefined;
  let masteredBadgeEl: HTMLSpanElement | undefined;
  let syzygyReadoutEl: HTMLDivElement | undefined;
  let lessonListEl: HTMLDivElement | undefined;

  const [loadingLessons, setLoadingLessons] = createSignal(true);
  const [lessons, setLessons] = createSignal<EndgameLesson[]>([]);
  const [category, setCategory] = createSignal<EndgameCategoryFilter>('all');
  const [selected, setSelected] = createSignal<EndgameLesson | null>(null);

  const [fen, setFen] = createSignal('');
  const [movesCount, setMovesCount] = createSignal(0);
  const [lastMove, setLastMove] = createSignal<[string, string] | null>(null);
  const [thinking, setThinking] = createSignal(false);
  const [statusMsg, setStatusMsg] = createSignal('');
  const [outcomeTone, setOutcomeTone] = createSignal<'neutral' | 'good' | 'bad'>('neutral');
  const [moveFeedback, setMoveFeedback] = createSignal('');
  const [moveFeedbackTone, setMoveFeedbackTone] = createSignal<'neutral' | 'good' | 'bad'>('neutral');
  const [techniqueOpen, setTechniqueOpen] = createSignal(false);
  const [hintIdx, setHintIdx] = createSignal(-1);
  const [arrows, setArrows] = createSignal<BoardArrow[]>([]);
  const [activeSyzygyUci, setActiveSyzygyUci] = createSignal<string | null>(null);
  const [botElo, setBotElo] = createSignal<number>(1900);

  const [syzygy, setSyzygy] = createSignal<SyzygyState | null>(null);
  const [loadingSyzygy, setLoadingSyzygy] = createSignal(false);

  const totalCount = createMemo(() => lessons().length || TOTAL_LAB_POSITIONS);
  const completedCount = createMemo(() => lessons().filter((l) => l.completed).length);
  const completionRatio = createMemo(() =>
    totalCount() > 0 ? Math.max(0, Math.min(1, completedCount() / totalCount())) : 0
  );
  const completionPct = createMemo(() => Math.round(completionRatio() * 100));
  const lessonFinished = createMemo(() => outcomeTone() !== 'neutral');

  const categoryStats = createMemo(() => {
    const list = lessons();
    const counts: Record<EndgameCategoryFilter, { total: number; done: number }> = {
      all: { total: list.length || TOTAL_LAB_POSITIONS, done: 0 },
      mates: { total: 0, done: 0 },
      peones: { total: 0, done: 0 },
      torres: { total: 0, done: 0 },
      menores: { total: 0, done: 0 },
      dama: { total: 0, done: 0 },
    };
    for (const item of list) {
      if (item.completed) counts.all.done++;
      const bucket = counts[item.category];
      if (bucket) {
        bucket.total++;
        if (item.completed) bucket.done++;
      }
    }
    return counts;
  });

  const categories = createMemo<
    readonly { id: EndgameCategoryFilter; label: string; total: number; done: number }[]
  >(() => {
    const stats = categoryStats();
    return [
      { id: 'all', label: tr('All', 'Todos'), total: stats.all.total, done: stats.all.done },
      { id: 'peones', label: tr('Pawn', 'Peones'), total: stats.peones.total, done: stats.peones.done },
      { id: 'torres', label: tr('Rook', 'Torres'), total: stats.torres.total, done: stats.torres.done },
      { id: 'menores', label: tr('Minor', 'Menores'), total: stats.menores.total, done: stats.menores.done },
      { id: 'dama', label: tr('Queen', 'Dama'), total: stats.dama.total, done: stats.dama.done },
      { id: 'mates', label: tr('Mates', 'Mates'), total: stats.mates.total, done: stats.mates.done },
    ];
  });

  const filtered = createMemo(() =>
    category() === 'all' ? lessons() : lessons().filter((l) => l.category === category())
  );

  const activeFilteredMeta = createMemo(() => {
    const list = filtered();
    const cur = selected();
    const idx = cur ? list.findIndex((l) => l.id === cur.id) : -1;
    const next =
      list.length > 0
        ? idx >= 0
          ? list.length > 1
            ? list[(idx + 1) % list.length]
            : null
          : list[0]
        : null;
    const done = list.filter((l) => l.completed).length;
    return { idx, total: list.length, next, done };
  });

  const piecesNow = createMemo(() => (fen() ? countPiecesOnBoard(fen()) : 0));

  const stockfishChoiceOptions = createMemo(() =>
    STOCKFISH_LEVELS.map((lvl) => ({
      id: String(lvl.elo),
      label: lvl.label,
    }))
  );

  const scrollActiveRowIntoList = (lessonId: string) => {
    const list = lessonListEl;
    if (!list) return;
    const row = list.querySelector<HTMLElement>(`[data-lesson-id="${CSS.escape(lessonId)}"]`);
    if (!row) return;
    const rowTop = row.offsetTop;
    const rowBottom = rowTop + row.offsetHeight;
    if (rowTop < list.scrollTop) {
      list.scrollTop = Math.max(0, rowTop - 8);
    } else if (rowBottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = rowBottom - list.clientHeight + 8;
    }
  };

  const selectLesson = (lesson: EndgameLesson, keepListScroll = false) => {
    lessonSessionId++;
    moveAbort?.abort();
    syzygyAbort?.abort();
    setSelected(lesson);
    setFen(lesson.fen);
    setMovesCount(0);
    setLastMove(null);
    setThinking(false);
    setLoadingSyzygy(false);
    setStatusMsg('');
    setOutcomeTone('neutral');
    setMoveFeedback('');
    setMoveFeedbackTone('neutral');
    setTechniqueOpen(false);
    setHintIdx(-1);
    setArrows([]);
    setActiveSyzygyUci(null);
    setSyzygy(null);
    if (!keepListScroll) {
      queueMicrotask(() => scrollActiveRowIntoList(lesson.id));
    }
  };

  const handleCategoryChange = (nextCat: EndgameCategoryFilter) => {
    setCategory(nextCat);
    const nextList = nextCat === 'all' ? lessons() : lessons().filter((l) => l.category === nextCat);
    const cur = selected();
    const curInList = cur ? nextList.some((l) => l.id === cur.id) : false;
    if (!curInList && nextList.length > 0 && movesCount() === 0 && !statusMsg()) {
      const firstTodo = nextList.find((l) => !l.completed) ?? nextList[0];
      if (firstTodo) selectLesson(firstTodo, true);
    }
  };

  const goNextLesson = () => {
    const next = activeFilteredMeta().next;
    if (next) selectLesson(next);
  };

  const revealNextHint = () => {
    const cur = selected();
    if (!cur) return;
    setTechniqueOpen(true);
    if (cur.hints.length > 0) {
      setHintIdx((i) => Math.min(cur.hints.length - 1, i + 1));
    }
  };

  const saveProgress = async (lessonId: string, completed: boolean, totalPlayerMoves: number) => {
    try {
      await api.post(`/api/endgames/${lessonId}/progress`, {
        completed,
        movesCount: totalPlayerMoves,
        ...(completed ? { movesUsed: totalPlayerMoves } : {}),
      });
    } catch {
      // Progress save failed transiently; keep local drill responsive
    }
  };

  const loadLessons = async (currentLang = lang()) => {
    lessonsAbort?.abort();
    const ac = new AbortController();
    lessonsAbort = ac;
    try {
      const res = await apiRequest<{ lessons: EndgameLesson[] }>(`/api/endgames?lang=${currentLang}`, {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setLessons(res.lessons);
      const cur = selected();
      if (!cur && res.lessons[0]) {
        selectLesson(res.lessons[0], true);
      } else if (cur) {
        const refreshed = res.lessons.find((l) => l.id === cur.id);
        if (refreshed) setSelected(refreshed);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Could not load endgame positions.', 'No se pudieron cargar los finales.'), 'err');
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingLessons(false);
    }
  };

  const querySyzygy = async (): Promise<boolean> => {
    const currentFen = fen();
    if (!currentFen || countPiecesOnBoard(currentFen) > 7) return false;
    const session = lessonSessionId;
    syzygyAbort?.abort();
    const ac = new AbortController();
    syzygyAbort = ac;
    setLoadingSyzygy(true);
    try {
      const res = await apiRequest<SyzygyState>(
        `/api/endgames/syzygy?fen=${encodeURIComponent(currentFen)}&lang=${lang()}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted || session !== lessonSessionId) return false;
      setSyzygy(res);
      const bestMove = res.data?.moves?.[0];
      if (bestMove) {
        setActiveSyzygyUci(bestMove.uci);
        setArrows([{ from: bestMove.uci.slice(0, 2), to: bestMove.uci.slice(2, 4), brush: 'green' }]);
      } else {
        setActiveSyzygyUci(null);
      }
      if (res.data) {
        queueMicrotask(() => triggerSpringPop(syzygyReadoutEl));
      }
      return Boolean(res.data);
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(tr('Could not query Syzygy tablebase.', 'Error consultando Tablebase Syzygy.'), 'err');
      }
      return false;
    } finally {
      if (!disposed && session === lessonSessionId) setLoadingSyzygy(false);
    }
  };

  const copyFen = async () => {
    const currentFen = fen();
    if (!currentFen) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(currentFen);
      showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
    } catch {
      showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
    }
  };

  const openSelectedInPlay = () => {
    const cur = selected();
    if (!cur) return;
    openInPlay({
      fen: fen() || cur.fen,
      color: cur.playerColor,
      title: cur.title,
    });
  };

  const openSelectedInAnalysis = () => {
    const cur = selected();
    if (!cur) return;
    openInAnalysis({
      fen: fen() || cur.fen,
      title: cur.title,
    });
  };

  onMount(() => {
    const keyAc = new AbortController();
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        if (document.querySelector('dialog[open]')) return;

        const key = e.key.toLowerCase();
        if (key === 'r') {
          const cur = selected();
          if (cur) {
            e.preventDefault();
            selectLesson(cur, true);
          }
        } else if (key === 'n') {
          const next = activeFilteredMeta().next;
          if (next) {
            e.preventDefault();
            selectLesson(next);
          }
        } else if (key === 'h') {
          if (selected()) {
            e.preventDefault();
            revealNextHint();
          }
        } else if (key === 'p') {
          if (selected()) {
            e.preventDefault();
            openSelectedInPlay();
          }
        } else if (key === 'a') {
          if (selected()) {
            e.preventDefault();
            openSelectedInAnalysis();
          }
        } else if (key === 's' && piecesNow() <= 7 && !loadingSyzygy()) {
          e.preventDefault();
          void querySyzygy();
        }
      },
      { signal: keyAc.signal }
    );

    onCleanup(() => {
      disposed = true;
      lessonSessionId++;
      keyAc.abort();
      lessonsAbort?.abort();
      moveAbort?.abort();
      syzygyAbort?.abort();
    });
  });

  createEffect(() => {
    const currentLang = lang();
    void loadLessons(currentLang);
  });

  const checkLessonOutcome = async (chess: Chess, totalPlayerMoves: number) => {
    const cur = selected();
    if (!cur || disposed) return false;
    const playerTurnChar = cur.playerColor === 'white' ? 'w' : 'b';

    if (chess.isCheckmate()) {
      const playerWon = chess.turn() !== playerTurnChar;
      setMoveFeedback('');
      setMoveFeedbackTone('neutral');
      if (playerWon && cur.goal === 'win') {
        setOutcomeTone('good');
        setStatusMsg(
          tr(
            `Checkmate in ${formatMoveCount(totalPlayerMoves)}. Endgame mastered.`,
            `Jaque mate en ${formatMoveCount(totalPlayerMoves)}. Final dominado.`
          )
        );
        playChessSound('finish', soundOn());
        queueMicrotask(() => {
          triggerSpringPop(outcomeEl);
          triggerSpringPop(masteredBadgeEl);
        });
        await saveProgress(cur.id, true, totalPlayerMoves);
        await loadLessons();
        return true;
      }
      setOutcomeTone('bad');
      setStatusMsg(
        tr('Checkmated. Reset and apply the key technique.', 'Recibiste mate. Reinicia e intenta de nuevo.')
      );
      playChessSound('wrong', soundOn());
      triggerErrorShake(boardWrapEl);
      queueMicrotask(() => triggerErrorShake(outcomeEl));
      await saveProgress(cur.id, false, totalPlayerMoves);
      return true;
    }

    if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) {
      setMoveFeedback('');
      setMoveFeedbackTone('neutral');
      if (cur.goal === 'draw') {
        setOutcomeTone('good');
        setStatusMsg(
          tr('Draw held accurately. Defensive endgame mastered.', 'Tablas conseguidas con precisión.')
        );
        playChessSound('finish', soundOn());
        queueMicrotask(() => {
          triggerSpringPop(outcomeEl);
          triggerSpringPop(masteredBadgeEl);
        });
        await saveProgress(cur.id, true, totalPlayerMoves);
        await loadLessons();
        return true;
      }
      setOutcomeTone('bad');
      setStatusMsg(
        tr(
          'Ended in a draw, but the objective is to win. Reset and try again.',
          'Terminó en tablas, pero el objetivo era ganar. Reinicia e intenta de nuevo.'
        )
      );
      playChessSound('wrong', soundOn());
      triggerErrorShake(boardWrapEl);
      queueMicrotask(() => triggerErrorShake(outcomeEl));
      await saveProgress(cur.id, false, totalPlayerMoves);
      return true;
    }

    if (cur.goal === 'draw' && totalPlayerMoves >= DRAW_FORTRESS_TARGET_MOVES) {
      setMoveFeedback('');
      setMoveFeedbackTone('neutral');
      setOutcomeTone('good');
      setStatusMsg(
        tr(
          `Held the fortress for ${DRAW_FORTRESS_TARGET_MOVES} moves. Defensive goal complete.`,
          `${DRAW_FORTRESS_TARGET_MOVES} jugadas sosteniendo la fortaleza. Final dominado.`
        )
      );
      playChessSound('finish', soundOn());
      queueMicrotask(() => {
        triggerSpringPop(outcomeEl);
        triggerSpringPop(masteredBadgeEl);
      });
      await saveProgress(cur.id, true, totalPlayerMoves);
      await loadLessons();
      return true;
    }
    return false;
  };

  const evaluateMoveWithSyzygy = (
    cur: EndgameLesson,
    prevSyzygyData: SyzygyResult | null | undefined,
    playedUci: string,
    wasPromotion: boolean
  ) => {
    const matched = prevSyzygyData?.moves?.find((m) => m.uci === playedUci);
    if (matched) {
      const playerOutcome = invertOpponentCategory(matched.category);
      if (cur.goal === 'win') {
        if (playerOutcome === 'win' || playerOutcome === 'maybe-win') {
          setMoveFeedbackTone('good');
          setMoveFeedback(
            tr('Tablebase accurate — still winning.', 'Jugada exacta según Syzygy — sigue ganado.')
          );
          queueMicrotask(() => triggerSpringPop(moveFeedbackEl));
          return;
        }
        setMoveFeedbackTone('bad');
        setMoveFeedback(
          tr(
            'Inaccuracy — that move lets the forced win slip.',
            'Imprecisión: esa jugada deja escapar la victoria forzada.'
          )
        );
        playChessSound('wrong', soundOn());
        triggerErrorShake(boardWrapEl);
        queueMicrotask(() => triggerErrorShake(moveFeedbackEl));
        return;
      }

      if (playerOutcome === 'loss' || playerOutcome === 'maybe-loss') {
        setMoveFeedbackTone('bad');
        setMoveFeedback(
          tr('Careful — that move allows a forced loss.', 'Cuidado: esa jugada permite una derrota forzada.')
        );
        playChessSound('wrong', soundOn());
        triggerErrorShake(boardWrapEl);
        queueMicrotask(() => triggerErrorShake(moveFeedbackEl));
        return;
      }
      setMoveFeedbackTone('good');
      setMoveFeedback(
        tr('Solid defense — holding the theoretical draw.', 'Defensa sólida — sostienes las tablas.')
      );
      queueMicrotask(() => triggerSpringPop(moveFeedbackEl));
      return;
    }

    setMoveFeedback('');
    setMoveFeedbackTone('neutral');
    if (wasPromotion) {
      queueMicrotask(() => triggerSpringPop(moveCounterEl));
    }
  };

  const handleMove = async (from: string, to: string, promotion?: string) => {
    const cur = selected();
    if (!cur || thinking() || lessonFinished()) return;
    const session = lessonSessionId;
    const chess = new Chess(fen());
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    const prevSyzygyData = syzygy()?.data;
    const playedUci = `${from}${to}${mv.promotion ?? ''}`;
    const nextMoves = movesCount() + 1;
    setFen(chess.fen());
    setLastMove([from, to]);
    setMovesCount(nextMoves);
    setArrows([]);
    setActiveSyzygyUci(null);
    setSyzygy(null);
    playChessSound(chess.inCheck() ? 'check' : mv.captured ? 'capture' : 'move', soundOn());

    if (await checkLessonOutcome(chess, nextMoves)) return;
    evaluateMoveWithSyzygy(cur, prevSyzygyData, playedUci, Boolean(mv.promotion));

    moveAbort?.abort();
    const ac = new AbortController();
    moveAbort = ac;
    setThinking(true);
    try {
      const botRes = await apiRequest<{ moveUci: string | null }>('/api/sparring/move', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          fen: chess.fen(),
          opponentKind: 'stockfish',
          engine: 'stockfish',
          elo: botElo(),
        }),
      });
      if (disposed || ac.signal.aborted || session !== lessonSessionId) return;
      if (botRes.moveUci && botRes.moveUci.length >= 4) {
        const reply = chess.move({
          from: botRes.moveUci.slice(0, 2),
          to: botRes.moveUci.slice(2, 4),
          promotion: botRes.moveUci[4] ?? 'q',
        });
        if (reply) {
          setFen(chess.fen());
          setLastMove([reply.from, reply.to]);
          playChessSound(chess.inCheck() ? 'check' : reply.captured ? 'capture' : 'move', soundOn());
          await checkLessonOutcome(chess, nextMoves);
        }
      }
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(
          tr('Engine reply interrupted. Try resetting.', 'Respuesta del motor interrumpida.'),
          'info'
        );
      }
    } finally {
      if (!disposed && session === lessonSessionId) setThinking(false);
    }
  };

  return (
    <div class="space-y-3">
      {/* Category Filter Pills + Global Mastery Progress Readout & Bar */}
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <fieldset
          aria-label={tr('Endgame categories', 'Categorías de finales')}
          class="flex flex-wrap items-center gap-1.5"
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={categories()}>
            {(cat) => {
              const active = () => category() === cat.id;
              const allDone = () => cat.total > 0 && cat.done >= cat.total;
              return (
                <button
                  type="button"
                  class="dc-filter-pill gap-1.5"
                  aria-pressed={active() ? 'true' : 'false'}
                  onClick={() => handleCategoryChange(cat.id)}
                >
                  <span>{cat.label}</span>
                  <span
                    class="text-[10.5px] tabular-nums"
                    style={{
                      color: allDone() ? 'var(--state-good)' : undefined,
                      opacity: allDone() ? 1 : 0.65,
                    }}
                  >
                    {cat.total}
                  </span>
                </button>
              );
            }}
          </For>
        </fieldset>

        <div class="flex items-center gap-2.5">
          <span ref={masteredBadgeEl} class="inline-flex">
            <DuBadge
              tone={completedCount() > 0 && completedCount() >= totalCount() ? 'success' : 'primary'}
              size="sm"
              mono
            >
              <DuRollingNumber
                value={completedCount()}
                prefix={`${tr('Mastered', 'Dominados')} `}
                suffix={` / ${totalCount()}`}
              />
            </DuBadge>
          </span>

          <div class="flex items-center gap-2">
            <div
              role="progressbar"
              aria-label={tr('Endgame mastery progress', 'Progreso de dominio de finales')}
              aria-valuemin={0}
              aria-valuemax={totalCount()}
              aria-valuenow={completedCount()}
              aria-valuetext={`${completedCount()} / ${totalCount()} (${completionPct()}%)`}
              class="relative h-2 w-24 sm:w-28 overflow-hidden rounded-full bg-[var(--bg-elevated)]"
              style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
            >
              <div
                class="h-full w-full origin-left rounded-full"
                style={{
                  background:
                    completedCount() >= totalCount() && totalCount() > 0
                      ? 'var(--state-good)'
                      : 'var(--accent)',
                  transform: `scaleX(${completionRatio()})`,
                  transition: 'transform calc(260ms * var(--motion-scale, 1)) var(--ease-crisp)',
                }}
              />
            </div>
            <span class="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
              {completionPct()}%
            </span>
          </div>
        </div>
      </div>

      {/* Main 3-Column Studio Grid — Board first on 390×844 mobile, List | Board | Card on 1440×900 desktop */}
      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Left Sidebar on Desktop / Bottom Index on Mobile */}
        <div
          class="order-3 flex flex-col overflow-hidden rounded-[13px] bg-[var(--bg-surface)] xl:order-1 xl:col-span-3"
          style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
        >
          <div
            class="flex items-center justify-between gap-2 px-3 py-2 text-[11.5px]"
            style={{ 'border-bottom': '1px solid var(--border-subtle)' }}
          >
            <span class="font-medium text-[var(--text-secondary)]">
              {categories().find((c) => c.id === category())?.label ?? tr('All', 'Todos')}
            </span>
            <span class="text-[var(--text-muted)] tabular-nums">
              {activeFilteredMeta().done}/{activeFilteredMeta().total} {tr('done', 'listos')}
            </span>
          </div>

          <div ref={lessonListEl} class="max-h-[320px] overflow-y-auto p-1.5 space-y-1 xl:max-h-[550px]">
            <DuSkeletonReveal loading={loadingLessons()} variant="list" rows={7}>
              <Show
                when={filtered().length > 0}
                fallback={
                  <p class="px-2.5 py-4 text-center text-[12px] text-[var(--text-muted)] m-0">
                    {tr('No endgame positions in this category.', 'No hay finales en esta categoría.')}
                  </p>
                }
              >
                <div class="space-y-1">
                  <For each={filtered()}>
                    {(lesson, idx) => {
                      const isActive = () => selected()?.id === lesson.id;
                      return (
                        <button
                          type="button"
                          data-lesson-id={lesson.id}
                          onClick={() => selectLesson(lesson, true)}
                          data-active={isActive() ? 'true' : 'false'}
                          aria-pressed={isActive() ? 'true' : 'false'}
                          class="dc-row-card flex h-auto w-full flex-col items-start gap-0.5 text-left cursor-pointer"
                          style={{
                            padding: '8px 10px',
                            background: isActive() ? undefined : 'transparent',
                          }}
                        >
                          <div class="flex w-full min-w-0 items-center justify-between gap-2">
                            <span class="text-[10.5px] font-medium text-[var(--text-muted)] tabular-nums shrink-0">
                              {String(idx() + 1).padStart(2, '0')}
                            </span>
                            <span class="block min-w-0 flex-1 truncate text-[12.5px] font-medium leading-[1.35] text-[var(--text-primary)]">
                              {lesson.title}
                            </span>
                            <Show when={lesson.completed}>
                              <CheckCircle2
                                class="h-3.5 w-3.5 shrink-0"
                                style={{ color: 'var(--state-good)' }}
                                aria-hidden="true"
                              />
                            </Show>
                          </div>
                          <div class="flex w-full min-w-0 items-center justify-between gap-2 pl-[22px] text-[11px] leading-[1.35] text-[var(--text-muted)] tabular-nums">
                            <span class="truncate">
                              {lesson.goal === 'win' ? tr('Win', 'Ganar') : tr('Hold draw', 'Tablas')} ·{' '}
                              {tr('Lv.', 'Nv.')} {lesson.difficulty}/4
                            </span>
                            <Show when={lesson.bestMoves !== null && lesson.bestMoves !== undefined}>
                              <span class="shrink-0 opacity-85">
                                {tr('Best', 'Mejor')} {lesson.bestMoves}
                              </span>
                            </Show>
                          </div>
                        </button>
                      );
                    }}
                  </For>
                </div>
              </Show>
            </DuSkeletonReveal>
          </div>
        </div>

        {/* Center Board + Instant Reset / Next / Copy FEN / Open in Analyze Ergonomics */}
        <div class="order-1 flex flex-col items-center gap-2.5 xl:order-2 xl:col-span-5">
          <div
            ref={boardWrapEl}
            class="flex w-full flex-col gap-2.5"
            style={{ 'max-width': 'min(calc(100dvh - 215px), 540px)' }}
          >
            <DuSkeletonReveal loading={loadingLessons() && !selected()} variant="board">
              <Show when={selected()}>
                {(lesson) => (
                  <ChessboardSolid
                    fen={fen()}
                    orientation={lesson().playerColor}
                    movableColor={thinking() || lessonFinished() ? null : lesson().playerColor}
                    lastMove={lastMove()}
                    arrows={arrows()}
                    onMove={(f, t, p) => void handleMove(f, t, p)}
                    maxWidth={540}
                  />
                )}
              </Show>
            </DuSkeletonReveal>

            <div class="content-box surface-container-low w-full" style={{ padding: '8px 10px', gap: '8px' }}>
              {/* Primary Ergonomics Row: Reset / Next / Copy FEN */}
              <div class="flex flex-wrap items-center justify-between gap-1.5">
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = selected();
                      if (cur) selectLesson(cur, true);
                    }}
                    aria-keyshortcuts="r"
                    title={tr('Reset position (R)', 'Reiniciar posición (R)')}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                  >
                    <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Reset', 'Reiniciar')}</span>
                    <kbd class="dc-kbd hidden sm:inline-flex">R</kbd>
                  </button>

                  <button
                    type="button"
                    disabled={!activeFilteredMeta().next}
                    onClick={goNextLesson}
                    aria-keyshortcuts="n"
                    title={tr('Next endgame (N)', 'Siguiente final (N)')}
                    class={
                      outcomeTone() === 'good'
                        ? 'style-7 slim rounded primary-container on-primary-container-text anim-ripple inline-flex items-center gap-1.5'
                        : 'dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal'
                    }
                    style={
                      outcomeTone() === 'good'
                        ? { 'min-block-size': '28px', padding: '0 10px', 'font-size': '12px' }
                        : undefined
                    }
                  >
                    <span>{tr('Next', 'Siguiente')}</span>
                    <ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
                    <kbd class="dc-kbd hidden sm:inline-flex">N</kbd>
                  </button>
                </div>

                <DuIconSwapButton
                  icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                  iconOnly
                  title={tr('Copy FEN', 'Copiar FEN')}
                  ariaLabel={tr('Copy endgame FEN', 'Copiar FEN del final')}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon dc-tool-btn--tonal"
                  onClick={copyFen}
                />
              </div>

              {/* Zero-Friction Study Loop Row: 1-click Play vs Engine & Open in Analyze */}
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!selected()}
                  onClick={openSelectedInPlay}
                  aria-keyshortcuts="p"
                  title={tr('Play vs Engine (P)', 'Jugar vs Motor (P)')}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal w-full justify-center"
                >
                  <Swords class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span class="truncate">{tr('Play vs Engine', 'Jugar vs Motor')}</span>
                  <kbd class="dc-kbd hidden sm:inline-flex">P</kbd>
                </button>

                <button
                  type="button"
                  disabled={!selected()}
                  onClick={openSelectedInAnalysis}
                  aria-keyshortcuts="a"
                  title={tr('Open in Analyze (A)', 'Abrir en Analizar (A)')}
                  class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal w-full justify-center"
                >
                  <Microscope class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span class="truncate">{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                  <kbd class="dc-kbd hidden sm:inline-flex">A</kbd>
                </button>
              </div>

              {/* Sparring Strength Row */}
              <div
                class="flex flex-wrap items-center justify-between gap-2 pt-2"
                style={{ 'border-top': '1px solid var(--border-subtle)' }}
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-[11.5px] font-medium text-[var(--text-secondary)]">Stockfish</span>
                  <Show when={thinking()}>
                    <span
                      class="text-[11px] font-medium"
                      style={{ color: 'var(--accent)' }}
                      aria-live="polite"
                    >
                      {tr('Thinking…', 'Pensando…')}
                    </span>
                  </Show>
                </div>
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Stockfish endgame strength', 'Fuerza de Stockfish')}
                  value={String(botElo())}
                  onChange={(val) => setBotElo(Number(val))}
                  options={stockfishChoiceOptions()}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Active Endgame Card: Objective, Syzygy WDL/DTZ Strip & Collapsible Key Technique Hints */}
        <div class="order-2 space-y-3 xl:order-3 xl:col-span-4">
          <DuSkeletonReveal loading={loadingLessons() && !selected()} variant="card" rows={6}>
            <Show when={selected()}>
              {(lesson) => (
                <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
                  {/* Objective Badge + Side + Moves Readout */}
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <DuBadge
                        tone={lesson().goal === 'win' ? 'primary' : 'info'}
                        size="sm"
                        icon={() =>
                          lesson().goal === 'win' ? (
                            <Crown class="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Shield class="h-3 w-3" aria-hidden="true" />
                          )
                        }
                      >
                        {lesson().goal === 'win' ? tr('Win', 'Ganar') : tr('Hold draw', 'Sostener tablas')}
                      </DuBadge>

                      <DuTag size="sm" tone="neutral">
                        <span class="inline-flex items-center gap-1.5">
                          <span
                            class="inline-block h-2 w-2 rounded-full shrink-0"
                            style={{
                              background: lesson().playerColor === 'white' ? '#f5f5f5' : '#1f232b',
                              border: SIDE_DOT_BORDER,
                            }}
                            aria-hidden="true"
                          />
                          {lesson().playerColor === 'white' ? tr('White', 'Blancas') : tr('Black', 'Negras')}
                        </span>
                      </DuTag>

                      <Show when={lesson().completed}>
                        <DuBadge
                          tone="success"
                          size="sm"
                          icon={() => <CheckCircle2 class="h-3 w-3" aria-hidden="true" />}
                        >
                          {tr('Mastered', 'Dominado')}
                        </DuBadge>
                      </Show>
                    </div>

                    <span
                      ref={moveCounterEl}
                      class="inline-flex items-baseline gap-1 text-[12px] text-[var(--text-muted)] tabular-nums"
                    >
                      <span>{tr('Moves', 'Jugadas')}</span>
                      <DuRollingNumber
                        value={movesCount()}
                        suffix={lesson().goal === 'draw' ? `/${DRAW_FORTRESS_TARGET_MOVES}` : undefined}
                      />
                    </span>
                  </div>

                  {/* Title & Concise Briefing */}
                  <div class="space-y-1">
                    <div class="flex items-baseline justify-between gap-2">
                      <h3 class="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0 leading-snug">
                        <DuSlotText text={lesson().title} />
                      </h3>
                      <Show when={activeFilteredMeta().idx >= 0}>
                        <span class="shrink-0 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                          {activeFilteredMeta().idx + 1}/{activeFilteredMeta().total}
                        </span>
                      </Show>
                    </div>
                    <p class="text-[12.5px] text-[var(--text-secondary)] m-0 leading-relaxed">
                      {lesson().summary}
                    </p>
                  </div>

                  {/* Outcome / Tactile Move Feedback Banner */}
                  <div aria-live="polite" class="space-y-2">
                    <Show when={statusMsg()}>
                      <div
                        ref={outcomeEl}
                        class="dc-row-card flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
                        data-active="true"
                        style={
                          outcomeTone() === 'good'
                            ? {
                                background: 'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))',
                                color: 'var(--text-primary)',
                              }
                            : outcomeTone() === 'bad'
                              ? {
                                  background:
                                    'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                                  color: 'var(--state-danger)',
                                }
                              : { color: 'var(--text-primary)' }
                        }
                      >
                        <div class="flex min-w-0 flex-1 items-start gap-2">
                          <Show
                            when={outcomeTone() === 'good'}
                            fallback={<XCircle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
                          >
                            <CheckCircle2
                              class="mt-0.5 h-4 w-4 shrink-0"
                              style={{ color: 'var(--state-good)' }}
                              aria-hidden="true"
                            />
                          </Show>
                          <span class="leading-snug">{statusMsg()}</span>
                        </div>
                        <Show when={outcomeTone() === 'good' && activeFilteredMeta().next}>
                          <button
                            type="button"
                            onClick={goNextLesson}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                          >
                            <span>{tr('Next', 'Siguiente')}</span>
                            <ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Show>
                        <Show when={outcomeTone() === 'bad'}>
                          <button
                            type="button"
                            onClick={() => selectLesson(lesson(), true)}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                          >
                            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Retry', 'Reintentar')}</span>
                          </button>
                        </Show>
                      </div>
                    </Show>

                    <Show when={!statusMsg() && moveFeedback()}>
                      <div
                        ref={moveFeedbackEl}
                        class="dc-row-card flex items-start gap-2 text-[12px]"
                        style={
                          moveFeedbackTone() === 'good'
                            ? {
                                background: 'color-mix(in oklab, var(--state-good) 11%, var(--bg-elevated))',
                                color: 'var(--text-primary)',
                              }
                            : moveFeedbackTone() === 'bad'
                              ? {
                                  background:
                                    'color-mix(in oklab, var(--state-danger) 11%, var(--bg-elevated))',
                                  color: 'var(--state-danger)',
                                }
                              : { color: 'var(--text-secondary)' }
                        }
                      >
                        <Show
                          when={moveFeedbackTone() === 'good'}
                          fallback={<AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        >
                          <CheckCircle2
                            class="mt-0.5 h-3.5 w-3.5 shrink-0"
                            style={{ color: 'var(--state-good)' }}
                            aria-hidden="true"
                          />
                        </Show>
                        <span class="leading-snug">{moveFeedback()}</span>
                      </div>
                    </Show>
                  </div>

                  {/* Syzygy Tablebase WDL / DTZ Readout Strip */}
                  <div
                    class="rounded-[10px] bg-[var(--bg-elevated)] p-2.5 space-y-2.5"
                    style={{ 'box-shadow': '0 0 0 1px var(--border-subtle) inset' }}
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                        <Table2 class="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                        <span class="text-[12px] font-semibold text-[var(--text-primary)]">Syzygy</span>
                        <DuBadge tone={piecesNow() <= 7 ? 'info' : 'neutral'} size="xs" mono>
                          {piecesNow() <= 7
                            ? `${piecesNow()}/7 ${tr('pcs', 'pzs')}`
                            : `${piecesNow()} ${tr('pcs · >7', 'pzs · >7')}`}
                        </DuBadge>
                        <Show when={syzygy()?.cached}>
                          <DuTag size="xs" tone="neutral">
                            {tr('Cached', 'Caché')}
                          </DuTag>
                        </Show>
                      </div>

                      <DuAsyncButton
                        compact
                        label={
                          syzygy()?.data ? tr('Refresh', 'Actualizar') : tr('Query WDL', 'Consultar WDL')
                        }
                        loadingLabel={tr('Querying…', 'Consultando…')}
                        successLabel={tr('Exact', 'Exacto')}
                        disabled={piecesNow() > 7}
                        title={
                          piecesNow() > 7
                            ? tr(
                                'Syzygy tablebase covers 7 pieces or fewer',
                                'La tablebase Syzygy cubre 7 piezas o menos'
                              )
                            : tr(
                                'Query exact Syzygy WDL/DTZ evaluation (S)',
                                'Consultar evaluación exacta Syzygy WDL/DTZ (S)'
                              )
                        }
                        icon={() => <Table2 class="h-3.5 w-3.5" aria-hidden="true" />}
                        onAction={querySyzygy}
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                      />
                    </div>

                    <Show when={loadingSyzygy()}>
                      <DuMatrixThinking
                        label={tr('Querying Syzygy WDL/DTZ…', 'Consultando Syzygy WDL/DTZ…')}
                      />
                    </Show>

                    <Show when={!loadingSyzygy() && !syzygy() && piecesNow() > 7}>
                      <p class="m-0 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                        {tr(
                          'Trade down to 7 pieces or fewer for exact WDL/DTZ lookup. Local Stockfish remains active.',
                          'Simplifica a 7 piezas o menos para WDL/DTZ exacto. Stockfish local sigue activo.'
                        )}
                      </p>
                    </Show>

                    <Show when={!loadingSyzygy() && syzygy()}>
                      {(syz) => (
                        <Show
                          when={syz().data}
                          fallback={
                            <div
                              class="flex flex-wrap items-center gap-2 pt-2 text-[12px] text-[var(--text-muted)]"
                              style={{ 'border-top': '1px solid var(--border-subtle)' }}
                            >
                              <DuBadge tone={syz().offline ? 'warning' : 'neutral'} size="xs">
                                {syz().offline
                                  ? tr('Offline', 'Sin conexión')
                                  : tr('Unavailable', 'No disponible')}
                              </DuBadge>
                              <span class="leading-snug">
                                {syz().reason ||
                                  tr(
                                    'Syzygy covers positions with 7 pieces or fewer.',
                                    'Syzygy solo cubre posiciones de 7 piezas o menos.'
                                  )}
                              </span>
                            </div>
                          }
                        >
                          {(data) => {
                            const wdl = () => describeSyzygyWdl(data().category);
                            return (
                              <div
                                class="space-y-2 pt-2"
                                style={{ 'border-top': '1px solid var(--border-subtle)' }}
                              >
                                <div ref={syzygyReadoutEl} class="flex flex-wrap items-center gap-1.5">
                                  <DuBadge tone={wdl().tone} size="sm" mono>
                                    WDL: {wdl().label}
                                  </DuBadge>
                                  <Show when={data().dtz !== null && data().dtz !== undefined}>
                                    <DuBadge tone="neutral" size="sm" mono>
                                      DTZ {Math.abs(data().dtz ?? 0)}
                                    </DuBadge>
                                  </Show>
                                  <Show when={data().dtm !== null && data().dtm !== undefined}>
                                    <DuBadge tone="primary" size="sm" mono>
                                      DTM {Math.abs(data().dtm ?? 0)}
                                    </DuBadge>
                                  </Show>
                                </div>

                                <Show when={data().moves.length > 0}>
                                  <div class="space-y-1">
                                    <For each={data().moves.slice(0, 5)}>
                                      {(m) => {
                                        const isSelectedMove = () => activeSyzygyUci() === m.uci;
                                        const playerWdl = () =>
                                          m.checkmate
                                            ? {
                                                label: tr('Mate', 'Mate'),
                                                shortLabel: tr('Mate', 'Mate'),
                                                tone: 'success' as DuBadgeTone,
                                              }
                                            : m.stalemate
                                              ? {
                                                  label: tr('Stalemate', 'Ahogado'),
                                                  shortLabel: tr('Stalemate', 'Ahogado'),
                                                  tone: 'info' as DuBadgeTone,
                                                }
                                              : describeSyzygyWdl(invertOpponentCategory(m.category));
                                        const metrics = () => formatSyzygyMoveMetrics(m);
                                        return (
                                          <button
                                            type="button"
                                            data-active={isSelectedMove() ? 'true' : 'false'}
                                            aria-pressed={isSelectedMove() ? 'true' : 'false'}
                                            onClick={() => {
                                              setActiveSyzygyUci(m.uci);
                                              setArrows([
                                                {
                                                  from: m.uci.slice(0, 2),
                                                  to: m.uci.slice(2, 4),
                                                  brush: 'green',
                                                },
                                              ]);
                                            }}
                                            class="dc-row-card flex w-full items-center justify-between gap-2 cursor-pointer"
                                            style={{
                                              padding: '6px 9px',
                                              background: isSelectedMove() ? undefined : 'var(--bg-surface)',
                                            }}
                                          >
                                            <span
                                              class="text-[12.5px] font-semibold text-[var(--text-primary)]"
                                              style={{ 'font-family': 'var(--app-mono-font)' }}
                                            >
                                              {formatSan(m.san, notation())}
                                            </span>
                                            <span class="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                                              <Show when={metrics()}>
                                                <span>{metrics()}</span>
                                              </Show>
                                              <DuBadge tone={playerWdl().tone} size="xs" mono>
                                                {playerWdl().shortLabel}
                                              </DuBadge>
                                            </span>
                                          </button>
                                        );
                                      }}
                                    </For>
                                  </div>
                                </Show>
                              </div>
                            );
                          }}
                        </Show>
                      )}
                    </Show>
                  </div>

                  {/* Collapsible Key Technique & Progressive Step Hints */}
                  <DuPrettyDetails
                    open={techniqueOpen()}
                    onToggle={(isOpen) => setTechniqueOpen(isOpen)}
                    icon={() => <Lightbulb class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />}
                    summary={tr('Key technique & hints', 'Idea técnica y pistas')}
                    badge={
                      hintIdx() >= 0
                        ? `${hintIdx() + 1}/${lesson().hints.length}`
                        : `${lesson().hints.length} ${tr(
                            lesson().hints.length === 1 ? 'hint' : 'hints',
                            lesson().hints.length === 1 ? 'pista' : 'pistas'
                          )}`
                    }
                  >
                    <div class="space-y-2.5 pt-1">
                      <p class="text-[12.5px] text-[var(--text-primary)] m-0 leading-relaxed">
                        {lesson().keyIdea}
                      </p>

                      <Show when={lesson().hints.length > 0}>
                        <div
                          class="space-y-2 pt-2"
                          style={{ 'border-top': '1px solid var(--border-subtle)' }}
                        >
                          <Show when={hintIdx() >= 0}>
                            <div class="space-y-1.5">
                              <For each={lesson().hints.slice(0, hintIdx() + 1)}>
                                {(h, idx) => (
                                  <div class="text-[12px] text-[var(--text-secondary)] leading-relaxed">
                                    <strong class="text-[var(--accent)]">
                                      {tr('Hint', 'Pista')} {idx() + 1}:
                                    </strong>{' '}
                                    {h}
                                  </div>
                                )}
                              </For>
                            </div>
                          </Show>

                          <div class="flex items-center justify-between gap-2">
                            <Show
                              when={hintIdx() < lesson().hints.length - 1}
                              fallback={
                                <span class="text-[11.5px] text-[var(--text-muted)]">
                                  {tr('All step hints shown.', 'Todas las pistas mostradas.')}
                                </span>
                              }
                            >
                              <button
                                type="button"
                                onClick={revealNextHint}
                                aria-keyshortcuts="h"
                                title={tr('Reveal next hint (H)', 'Mostrar siguiente pista (H)')}
                                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                              >
                                <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  {hintIdx() < 0
                                    ? tr('Show hint 1', 'Ver pista 1')
                                    : `${tr('Next hint', 'Siguiente pista')} (${hintIdx() + 2}/${lesson().hints.length})`}
                                </span>
                                <kbd class="dc-kbd hidden sm:inline-flex">H</kbd>
                              </button>
                            </Show>
                          </div>
                        </div>
                      </Show>
                    </div>
                  </DuPrettyDetails>
                </section>
              )}
            </Show>
          </DuSkeletonReveal>
        </div>
      </div>
    </div>
  );
}
