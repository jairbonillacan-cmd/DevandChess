import { formatSan, type GameRecord } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Circle,
  Compass,
  Flame,
  Gauge,
  Microscope,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Target,
} from 'lucide-solid';
import {
  batch,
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
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuPrettyChoice,
  DuRollingNumber,
  DuSlotText,
  DuTiltCard,
  type PrettyChoiceOption,
} from '../../components/devand/DevandPrimitives';
import {
  DuBadge,
  DuPrettyTabs,
  DuSkeletonReveal,
  DuTag,
  DuTooltip,
  type PrettyTabOption,
} from '../../components/devand/DuShellPrimitives';
import { api, getCachedApiGet } from '../../lib/api';
import { isReducedMotionPreferred } from '../../lib/devandRuntime';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import {
  activeAnalysisSnapshot,
  boardPrefs,
  FEATURED_CLASSIC_GAMES,
  loadProfile,
  type NavModule,
  openInAnalysis,
  prefetchDestination,
  profile,
  refreshActiveAnalysisSnapshot,
  setModule,
  showToast,
  updateProfile,
} from '../../store/appStore';
import type {
  CurriculumData,
  CurriculumLesson,
  DiagnosticAnswerSummary,
  DiagnosticFeedback,
  DiagnosticQuestion,
  DiagnosticResult,
} from './DashboardSubViews';

const LazyStudyRoadmapView = lazy(() =>
  import('./DashboardSubViews').then((m) => ({ default: m.StudyRoadmapView }))
);
const LazyLevelCheckView = lazy(() =>
  import('./DashboardSubViews').then((m) => ({ default: m.LevelCheckView }))
);

interface RoutineItem {
  id: string;
  title: string;
  description: string;
  minutes: number;
  done: boolean;
  progress: number;
  target: number;
  module: NavModule;
}

interface DashboardData {
  profile: {
    displayName: string;
    estimatedElo: number;
    tacticalRating: number;
    stage: 1 | 2 | 3 | 4;
    dailyGoalMinutes: 30 | 45 | 60;
    diagnosticCompleted: boolean;
    streakDays: number;
  };
  todayLog: {
    puzzles_solved?: number;
    puzzlesSolved?: number;
    fsrs_reviews?: number;
    fsrsReviews?: number;
    sparring_games?: number;
    sparringGames?: number;
  };
  routine?: RoutineItem[];
  dailyRoutine?: RoutineItem[];
  skillRadar: {
    tactica: number;
    aperturas: number;
    finales: number;
    calculo: number;
    precision: number;
    constancia: number;
  };
  counts?: {
    dueFsrsTotal: number;
    dueRepertoire: number;
    dueBlunders: number;
    completedEndgames: number;
    totalEndgames: number;
  };
  dueFsrsCount?: number;
}

interface QuickOpenGameItem {
  id: string;
  title: string;
  subtitle: string;
  eco: string;
  result: string;
  pgn: string;
  gameId?: string;
}

interface CachedRecentGameSummary {
  id: string;
  white: string;
  black: string;
  openingName?: string | null;
  event: string;
  date: string;
  eco?: string | null;
  result: GameRecord['result'];
}

interface StoredHomeSnapshot {
  v: 1;
  ts: number;
  dash: DashboardData;
  recentGames?: CachedRecentGameSummary[];
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const HOME_CACHE_STORAGE_KEY = 'devandchess-home-cache-v1';
const HOME_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const DEFAULT_SKILL_RADAR: DashboardData['skillRadar'] = {
  tactica: 25,
  aperturas: 20,
  finales: 15,
  calculo: 25,
  precision: 50,
  constancia: 15,
};

let lastSerializedHomeCache = '';

function sanitizeDashboardForCache(d: DashboardData): DashboardData {
  const rawRoutine = (d.routine ?? d.dailyRoutine ?? []).slice(0, 4).map((item) => ({
    id: String(item.id).slice(0, 40),
    title: String(item.title).slice(0, 96),
    description: String(item.description).slice(0, 160),
    minutes: Number.isFinite(item.minutes) ? item.minutes : 10,
    done: Boolean(item.done),
    progress: Number.isFinite(item.progress) ? item.progress : 0,
    target: Number.isFinite(item.target) ? Math.max(1, item.target) : 1,
    module: item.module,
  }));

  return {
    profile: {
      displayName: String(d.profile.displayName ?? '').slice(0, 64),
      estimatedElo: Number.isFinite(d.profile.estimatedElo) ? d.profile.estimatedElo : 1000,
      tacticalRating: Number.isFinite(d.profile.tacticalRating) ? d.profile.tacticalRating : 1000,
      stage:
        d.profile.stage === 1 || d.profile.stage === 2 || d.profile.stage === 3 || d.profile.stage === 4
          ? d.profile.stage
          : 1,
      dailyGoalMinutes:
        d.profile.dailyGoalMinutes === 30 ||
        d.profile.dailyGoalMinutes === 45 ||
        d.profile.dailyGoalMinutes === 60
          ? d.profile.dailyGoalMinutes
          : 45,
      diagnosticCompleted: Boolean(d.profile.diagnosticCompleted),
      streakDays: Number.isFinite(d.profile.streakDays) ? d.profile.streakDays : 0,
    },
    todayLog: {
      puzzles_solved: d.todayLog.puzzles_solved ?? d.todayLog.puzzlesSolved ?? 0,
      fsrs_reviews: d.todayLog.fsrs_reviews ?? d.todayLog.fsrsReviews ?? 0,
      sparring_games: d.todayLog.sparring_games ?? d.todayLog.sparringGames ?? 0,
    },
    routine: rawRoutine,
    skillRadar: {
      tactica: Number(d.skillRadar?.tactica ?? 25),
      aperturas: Number(d.skillRadar?.aperturas ?? 20),
      finales: Number(d.skillRadar?.finales ?? 15),
      calculo: Number(d.skillRadar?.calculo ?? 25),
      precision: Number(d.skillRadar?.precision ?? 50),
      constancia: Number(d.skillRadar?.constancia ?? 15),
    },
    counts: d.counts
      ? {
          dueFsrsTotal: Number(d.counts.dueFsrsTotal ?? 0),
          dueRepertoire: Number(d.counts.dueRepertoire ?? 0),
          dueBlunders: Number(d.counts.dueBlunders ?? 0),
          completedEndgames: Number(d.counts.completedEndgames ?? 0),
          totalEndgames: Number(d.counts.totalEndgames ?? 32),
        }
      : undefined,
    dueFsrsCount: typeof d.dueFsrsCount === 'number' ? d.dueFsrsCount : undefined,
  };
}

function summarizeRecentGamesForCache(games: readonly GameRecord[]): CachedRecentGameSummary[] {
  return games.slice(0, 5).map((g) => ({
    id: String(g.id).slice(0, 64),
    white: String(g.white ?? '').slice(0, 64),
    black: String(g.black ?? '').slice(0, 64),
    openingName: g.openingName ? String(g.openingName).slice(0, 96) : null,
    event: String(g.event ?? '').slice(0, 80),
    date: String(g.date ?? '').slice(0, 24),
    eco: g.eco ? String(g.eco).slice(0, 12) : null,
    result:
      g.result === '1-0' || g.result === '0-1' || g.result === '1/2-1/2' || g.result === '*' ? g.result : '*',
  }));
}

function toStubGameRecords(summaries: readonly CachedRecentGameSummary[]): GameRecord[] {
  return summaries.slice(0, 5).map((g) => ({
    id: g.id,
    source: 'local',
    white: g.white,
    black: g.black,
    result: g.result,
    date: g.date,
    event: g.event,
    timeControl: '',
    eco: g.eco ?? null,
    openingName: g.openingName ?? null,
    pgn: '',
    tags: [],
    createdAt: '',
  }));
}

function readStoredHomeSnapshot(): StoredHomeSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(HOME_CACHE_STORAGE_KEY);
    if (!raw || raw.length > 8192) return null;
    const parsed = JSON.parse(raw) as Partial<StoredHomeSnapshot> | null;
    if (parsed?.v !== 1 || !parsed.dash || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > HOME_CACHE_MAX_AGE_MS) return null;
    if (!parsed.dash.profile || typeof parsed.dash.profile.tacticalRating !== 'number') return null;
    lastSerializedHomeCache = JSON.stringify({ dash: parsed.dash, recentGames: parsed.recentGames });
    return parsed as StoredHomeSnapshot;
  } catch {
    return null;
  }
}

function writeStoredHomeSnapshot(dashData: DashboardData, games?: readonly GameRecord[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const payload: StoredHomeSnapshot = {
      v: 1,
      ts: Date.now(),
      dash: sanitizeDashboardForCache(dashData),
      recentGames: games ? summarizeRecentGamesForCache(games) : undefined,
    };
    const comparable = JSON.stringify({ dash: payload.dash, recentGames: payload.recentGames });
    if (comparable === lastSerializedHomeCache) return;
    lastSerializedHomeCache = comparable;
    localStorage.setItem(HOME_CACHE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function DashboardModule() {
  const memDash = getCachedApiGet<DashboardData>('/api/dashboard') ?? null;
  const memGames = getCachedApiGet<{ games?: GameRecord[] }>('/api/games?limit=5');
  const storedHome = memDash && memGames ? null : readStoredHomeSnapshot();

  const initialDash = memDash ?? storedHome?.dash ?? null;
  const initialGames: GameRecord[] = Array.isArray(memGames?.games)
    ? memGames.games.slice(0, 5)
    : Array.isArray(storedHome?.recentGames)
      ? toStubGameRecords(storedHome.recentGames)
      : [];
  const hasInitialGames = Array.isArray(memGames?.games) || Array.isArray(storedHome?.recentGames);

  const [subView, setSubView] = createSignal<'home' | 'plan' | 'diagnostic'>('home');
  const [dash, setDash] = createSignal<DashboardData | null>(initialDash);
  const [curriculum, setCurriculum] = createSignal<CurriculumData | null>(
    getCachedApiGet<CurriculumData>('/api/curriculum') ?? null
  );
  const [savedGames, setSavedGames] = createSignal<GameRecord[]>(initialGames);
  const [gamesHydrated, setGamesHydrated] = createSignal<boolean>(hasInitialGames);
  const [selectedStage, setSelectedStage] = createSignal<1 | 2 | 3 | 4>(
    initialDash?.profile.stage ?? profile()?.stage ?? 1
  );
  const [loadError, setLoadError] = createSignal('');

  const snapshot = activeAnalysisSnapshot;
  const [previewFen, setPreviewFen] = createSignal(snapshot().fen);
  const [previewLast, setPreviewLast] = createSignal<[string, string] | null>(snapshot().lastMove);
  const [previewLastSan, setPreviewLastSan] = createSignal<string | null>(snapshot().lastMoveSan);
  const [previewDirty, setPreviewDirty] = createSignal(false);

  createEffect(() => {
    const snap = snapshot();
    if (!previewDirty()) {
      setPreviewFen(snap.fen);
      setPreviewLast(snap.lastMove);
      setPreviewLastSan(snap.lastMoveSan);
    }
  });

  const [diagQuestions, setDiagQuestions] = createSignal<DiagnosticQuestion[]>([]);
  const [diagIndex, setDiagIndex] = createSignal(0);
  const [diagAnswers, setDiagAnswers] = createSignal<
    Array<{ id: string; moveUci: string; timeMs: number; correct: boolean }>
  >([]);
  const [diagFeedback, setDiagFeedback] = createSignal<DiagnosticFeedback | null>(null);
  const [diagSubmitting, setDiagSubmitting] = createSignal(false);
  const [diagResult, setDiagResult] = createSignal<DiagnosticResult | null>(null);
  const [loadingDiag, setLoadingDiag] = createSignal(false);
  let diagStartAt = Date.now();
  let diagAdvanceTimer: number | undefined;
  let disposed = false;

  const clearDiagTimer = () => {
    if (diagAdvanceTimer !== undefined) {
      window.clearTimeout(diagAdvanceTimer);
      diagAdvanceTimer = undefined;
    }
  };

  const refreshHome = async () => {
    setLoadError('');
    const [dashOutcome, gamesOutcome] = await Promise.allSettled([
      api.get<DashboardData>('/api/dashboard', {
        onRevalidate: (fresh) => {
          if (disposed || !fresh || typeof fresh !== 'object') return;
          const freshDash = fresh as DashboardData;
          batch(() => {
            setDash(freshDash);
            setSelectedStage(freshDash.profile.stage);
          });
          writeStoredHomeSnapshot(freshDash, gamesHydrated() ? savedGames() : undefined);
        },
      }),
      api.get<{ games?: GameRecord[] }>('/api/games?limit=5', {
        onRevalidate: (fresh) => {
          if (disposed || !fresh || typeof fresh !== 'object') return;
          const gamesArr = (fresh as { games?: GameRecord[] }).games;
          const list = Array.isArray(gamesArr) ? gamesArr.slice(0, 5) : [];
          batch(() => {
            setSavedGames(list);
            setGamesHydrated(true);
          });
          const curDash = dash();
          if (curDash) writeStoredHomeSnapshot(curDash, list);
        },
      }),
    ]);

    if (disposed) return;

    const nextDash = dashOutcome.status === 'fulfilled' ? dashOutcome.value : null;
    const nextGames =
      gamesOutcome.status === 'fulfilled'
        ? Array.isArray(gamesOutcome.value.games)
          ? gamesOutcome.value.games.slice(0, 5)
          : []
        : null;

    batch(() => {
      if (nextDash) {
        setDash(nextDash);
        setSelectedStage(nextDash.profile.stage);
      } else if (!dash()) {
        const err = dashOutcome.status === 'rejected' ? dashOutcome.reason : null;
        setLoadError(
          err instanceof Error
            ? err.message
            : tr('Could not load home overview.', 'No se pudo cargar el inicio.')
        );
      }

      if (nextGames !== null) {
        setSavedGames(nextGames);
        setGamesHydrated(true);
      } else if (!gamesHydrated()) {
        setGamesHydrated(true);
      }
    });

    const effectiveDash = nextDash ?? dash();
    if (effectiveDash) {
      writeStoredHomeSnapshot(effectiveDash, nextGames ?? (gamesHydrated() ? savedGames() : undefined));
    }
  };

  const ensureCurriculum = async () => {
    try {
      const c = await api.get<CurriculumData>('/api/curriculum', {
        onRevalidate: (fresh) => {
          if (!disposed && fresh && typeof fresh === 'object') {
            setCurriculum(fresh as CurriculumData);
          }
        },
      });
      if (!disposed) setCurriculum(c);
    } catch {
      // ignore
    }
  };

  const prefetchRoadmap = () => {
    api.prefetch('/api/curriculum', { priority: 'low' });
  };

  const handleQuickOpenGame = (item: QuickOpenGameItem) => {
    if (item.pgn || !item.gameId) {
      openInAnalysis({
        pgn: item.pgn,
        gameId: item.gameId,
        title: item.title,
        newTab: true,
      });
      return;
    }
    void api
      .get<GameRecord>(`/api/games/${encodeURIComponent(item.gameId)}`)
      .then((fullGame) => {
        openInAnalysis({
          pgn: fullGame.pgn,
          gameId: fullGame.id,
          title: item.title,
          newTab: true,
        });
      })
      .catch(() => {
        showToast(tr('Could not open saved game.', 'No se pudo abrir la partida guardada.'), 'err');
      });
  };

  onMount(() => {
    refreshActiveAnalysisSnapshot();
    void refreshHome();
    onCleanup(() => {
      disposed = true;
      clearDiagTimer();
    });
  });

  const routineList = () => dash()?.routine ?? dash()?.dailyRoutine ?? [];
  const allLessons = (): CurriculumLesson[] => {
    const cur = curriculum();
    if (!cur) return [];
    const doneSet = new Set(cur.completedLessonIds ?? []);
    if (cur.lessons && cur.lessons.length > 0) {
      return cur.lessons.map((l) => ({
        ...l,
        completed: l.completed ?? doneSet.has(l.id),
      }));
    }
    return cur.stages.flatMap((s) =>
      (s.lessons ?? []).map((l) => ({
        ...l,
        stage: l.stage ?? s.stage,
        completed: l.completed ?? doneSet.has(l.id),
      }))
    );
  };

  const quickOpenGames = createMemo<readonly QuickOpenGameItem[]>(() => {
    const real = savedGames();
    if (real.length > 0) {
      return real.slice(0, 5).map((g) => ({
        id: g.id,
        gameId: g.id,
        title: `${g.white} – ${g.black}`,
        subtitle: [g.openingName || g.event || tr('Local game', 'Partida local'), g.date]
          .filter(Boolean)
          .join(' · '),
        eco: g.eco || 'PGN',
        result: g.result || '*',
        pgn: g.pgn,
      }));
    }
    const heroTitle = snapshot().title;
    return FEATURED_CLASSIC_GAMES.filter((c) => c.title !== heroTitle)
      .slice(0, 4)
      .map((c) => ({
        id: c.id,
        title: c.title,
        subtitle: lang() === 'es' ? c.openingEs : c.openingEn,
        eco: c.eco,
        result: c.result,
        pgn: c.pgn,
      }));
  });

  const showingSavedGames = () => savedGames().length > 0;

  const notationStyle = () => ((profile()?.notation ?? lang()) === 'es' ? 'es' : 'en');

  const sideToMoveLabel = createMemo(() => {
    const turn = previewFen().split(' ')[1];
    return turn === 'b' ? tr('Black to move', 'Turno de negras') : tr('White to move', 'Turno de blancas');
  });

  const handleMiniBoardMove = (from: string, to: string, promo?: string) => {
    const chess = new Chess(previewFen());
    const mv = chess.move({ from, to, promotion: promo ?? 'q' });
    if (!mv) return;
    setPreviewFen(chess.fen());
    setPreviewLast([mv.from, mv.to]);
    setPreviewLastSan(mv.san);
    setPreviewDirty(true);
    playChessSound(
      chess.inCheck() ? 'check' : mv.captured ? 'capture' : mv.san.startsWith('O-O') ? 'castle' : 'move',
      boardPrefs().soundEnabled
    );
  };

  const resumeInAnalyze = () => {
    const info = snapshot();
    if (previewDirty()) {
      openInAnalysis({
        fen: previewFen(),
        title: tr('Quick Exploration', 'Exploración rápida'),
        newTab: true,
      });
    } else if (!info.fromSavedTab && info.pgn) {
      openInAnalysis({ pgn: info.pgn, title: info.title, newTab: true });
    } else if (!info.fromSavedTab) {
      openInAnalysis({ fen: previewFen(), title: info.title, newTab: true });
    } else {
      setModule('analyze');
    }
  };

  const startFreshAnalysis = () => {
    openInAnalysis({
      fen: START_FEN,
      title: tr('New Analysis', 'Nuevo Análisis'),
      newTab: true,
    });
  };

  const openStudyRoadmap = () => {
    setSubView('plan');
    if (!curriculum()) void ensureCurriculum();
  };

  const startDiagnostic = async () => {
    clearDiagTimer();
    setSubView('diagnostic');
    setDiagFeedback(null);
    setDiagSubmitting(false);
    setLoadingDiag(true);
    try {
      const data = await api.get<{ questions: DiagnosticQuestion[] }>('/api/diagnostic');
      if (disposed) return;
      setDiagQuestions(data.questions);
      setDiagIndex(0);
      setDiagAnswers([]);
      setDiagResult(null);
      diagStartAt = Date.now();
    } catch (err) {
      if (disposed) return;
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not start level check.', 'No se pudo iniciar la evaluación.'),
        'err'
      );
    } finally {
      if (!disposed) setLoadingDiag(false);
    }
  };

  const handleDiagnosticMove = (from: string, to: string, promotion?: string) => {
    if (diagFeedback() || diagSubmitting()) return;
    const list = diagQuestions();
    const idx = diagIndex();
    const q = list[idx];
    if (!q) return;

    const chess = new Chess(q.fen);
    const move = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!move) return;

    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const isCorrect = q.acceptedUci.includes(uci);
    const elapsed = Math.max(500, Date.now() - diagStartAt);

    playChessSound(isCorrect ? 'correct' : 'wrong', boardPrefs().soundEnabled);
    const nextAnswers = [...diagAnswers(), { id: q.id, moveUci: uci, timeMs: elapsed, correct: isCorrect }];
    setDiagAnswers(nextAnswers);
    setDiagFeedback({
      questionId: q.id,
      status: isCorrect ? 'correct' : 'wrong',
      moveSan: move.san,
      fenAfter: chess.fen(),
      lastMove: [move.from, move.to],
    });

    const delayMs = isReducedMotionPreferred() ? 180 : isCorrect ? 420 : 540;
    clearDiagTimer();
    diagAdvanceTimer = window.setTimeout(() => {
      diagAdvanceTimer = undefined;
      if (disposed) return;

      if (idx + 1 < list.length) {
        setDiagFeedback(null);
        setDiagIndex(idx + 1);
        diagStartAt = Date.now();
      } else {
        setDiagSubmitting(true);
        void api
          .post<DiagnosticResult>('/api/diagnostic/submit', {
            answers: nextAnswers.map(({ id, moveUci, timeMs }) => ({ id, moveUci, timeMs })),
          })
          .then(async (result) => {
            if (disposed) return;
            setDiagFeedback(null);
            setDiagResult(result);
            playChessSound('finish', boardPrefs().soundEnabled);
            await Promise.allSettled([loadProfile(), refreshHome()]);
            showToast(
              tr(
                `Level check complete: ~${result.estimatedElo} Elo`,
                `Evaluación completada: ~${result.estimatedElo} Elo`
              ),
              'ok'
            );
          })
          .catch((err) => {
            if (disposed) return;
            setDiagFeedback(null);
            showToast(
              err instanceof Error
                ? err.message
                : tr('Could not submit level check.', 'No se pudo enviar la evaluación.'),
              'err'
            );
          })
          .finally(() => {
            if (!disposed) setDiagSubmitting(false);
          });
      }
    }, delayMs);
  };

  const toggleLesson = async (lessonId: string) => {
    await api.post(`/api/curriculum/${lessonId}/toggle`);
    await Promise.allSettled([refreshHome(), ensureCurriculum()]);
  };

  const setGoalMinutes = async (mins: 30 | 45 | 60) => {
    await updateProfile({ dailyGoalMinutes: mins });
    await refreshHome();
  };

  const solvedToday = () => dash()?.todayLog.puzzles_solved ?? dash()?.todayLog.puzzlesSolved ?? 0;
  const dueFsrs = () => dash()?.counts?.dueFsrsTotal ?? dash()?.dueFsrsCount ?? 0;

  const routineTitle = (item: RoutineItem): string => {
    switch (item.id) {
      case 'daily-fsrs': {
        const pending = dueFsrs();
        return pending > 0
          ? tr(`Spaced review (${pending} due)`, `Repaso FSRS (${pending} pendientes)`)
          : tr('Spaced review (caught up)', 'Repaso FSRS (al día)');
      }
      case 'daily-tactics':
        return tr(
          `Tactics (${item.target} ${item.target === 1 ? 'puzzle' : 'puzzles'})`,
          `Táctica (${item.target} ${item.target === 1 ? 'ejercicio' : 'ejercicios'})`
        );
      case 'daily-endgame':
        return tr(
          `Endgames (${item.target} ${item.target === 1 ? 'position' : 'positions'})`,
          `Finales (${item.target} ${item.target === 1 ? 'posición' : 'posiciones'})`
        );
      case 'daily-sparring':
        return tr('Focus game vs Maia-3', 'Partida vs Maia-3');
      default:
        return item.title;
    }
  };

  const routineDescription = (item: RoutineItem): string => {
    switch (item.id) {
      case 'daily-fsrs':
        return tr(
          'Reinforce your repertoire and past mistakes right before forgetting them.',
          'Refuerza tu repertorio y tus errores previos justo antes de olvidarlos.'
        );
      case 'daily-tactics':
        return tr(
          'Sharpen tactical pattern recognition with rated offline puzzles.',
          'Agudiza tu visión táctica con ejercicios evaluados sin conexión.'
        );
      case 'daily-endgame':
        return tr(
          'Convert theoretical endgame positions cleanly against Stockfish.',
          'Convierte posiciones técnicas de finales con precisión ante Stockfish.'
        );
      case 'daily-sparring':
        return tr(
          'Play a focused practice game against human-like Maia-3 with live Coach hints.',
          'Juega una partida enfocada contra Maia-3 con avisos discretos del Coach.'
        );
      default:
        return item.description;
    }
  };

  const primaryFocusRoutine = createMemo(() => {
    const items = routineList();
    return items.find((item) => !item.done) ?? items[0] ?? null;
  });

  const subViewTabs = createMemo<readonly PrettyTabOption<'home' | 'plan' | 'diagnostic'>[]>(() => [
    { id: 'home', label: tr('Studio', 'Estudio') },
    { id: 'plan', label: tr('Roadmap', 'Plan') },
    { id: 'diagnostic', label: tr('Level Check', 'Evaluación') },
  ]);

  const paceOptions = createMemo<readonly PrettyChoiceOption<'30' | '45' | '60'>[]>(() => [
    { id: '30', label: '30m' },
    { id: '45', label: '45m' },
    { id: '60', label: '60m' },
  ]);

  const diagAnswerSummaries = createMemo<readonly DiagnosticAnswerSummary[]>(() =>
    diagAnswers().map(({ id, correct }) => ({ id, correct }))
  );

  const handleSubViewChange = (next: 'home' | 'plan' | 'diagnostic') => {
    if (next !== 'diagnostic') {
      clearDiagTimer();
      setDiagFeedback(null);
    }
    if (next === 'plan') {
      openStudyRoadmap();
      return;
    }
    if (next === 'diagnostic') {
      if (diagQuestions().length === 0 && !diagResult()) {
        void startDiagnostic();
      } else {
        setSubView('diagnostic');
      }
      return;
    }
    setSubView('home');
  };

  const effectiveTacticalRating = () => dash()?.profile.tacticalRating ?? profile()?.tacticalRating ?? null;
  const effectiveStreakDays = () => dash()?.profile.streakDays ?? profile()?.streakDays ?? null;
  const effectiveDailyGoal = () => dash()?.profile.dailyGoalMinutes ?? profile()?.dailyGoalMinutes ?? 45;
  const effectiveEstimatedElo = () => dash()?.profile.estimatedElo ?? profile()?.estimatedElo ?? 1000;

  return (
    <Show
      when={!loadError() || Boolean(dash())}
      fallback={
        <div class="content-box surface-container-low padding-24 flex-row flex-wrap items-center justify-between gap-4">
          <p class="body-medium error-text m-0">{loadError()}</p>
          <DuAsyncButton
            compact
            label={tr('Retry', 'Reintentar')}
            loadingLabel={tr('Loading…', 'Cargando…')}
            successLabel={tr('Loaded', 'Listo')}
            onAction={async () => {
              await refreshHome();
              return !loadError();
            }}
          />
        </div>
      }
    >
      <div class="space-y-3.5 dc-view-enter">
        {/* Editorial Studio Header Bar: Sub-view PrettyTabs + Live Rolling KPI Strip */}
        <div class="flex min-h-[34px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <DuPrettyTabs
            size="sm"
            ariaLabel={tr('Home sections', 'Secciones de inicio')}
            options={subViewTabs()}
            value={subView()}
            onChange={handleSubViewChange}
          />

          <Show
            when={dash() || effectiveTacticalRating() !== null}
            fallback={<DuSkeletonReveal variant="bar" height="20px" class="w-60" />}
          >
            <div class="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
              <span class="inline-flex items-center gap-1.5">
                <span class="text-[var(--text-muted)]">{tr('Tactics', 'Táctica')}</span>
                <strong class="font-semibold text-[var(--text-primary)]">
                  <DuRollingNumber value={effectiveTacticalRating() ?? 1000} />
                </strong>
              </span>
              <span class="opacity-30" aria-hidden="true">
                ·
              </span>
              <span class="inline-flex items-center gap-1">
                <Flame class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />
                <strong class="font-semibold text-[var(--text-primary)]">
                  <DuRollingNumber value={effectiveStreakDays() ?? 0} suffix="d" />
                </strong>
              </span>
              <span class="opacity-30" aria-hidden="true">
                ·
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span class="text-[var(--text-muted)]">{tr('Solved', 'Hoy')}</span>
                <strong class="font-semibold text-[var(--text-primary)]">
                  <DuRollingNumber value={solvedToday()} />
                </strong>
              </span>
              <span class="opacity-30" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onPointerEnter={() => prefetchDestination('train')}
                onClick={() => setModule('tactics')}
                class="inline-flex items-center gap-1.5 cursor-pointer border-0 bg-transparent p-0 text-inherit hover:text-[var(--text-primary)] transition-colors"
              >
                <span class="text-[var(--text-muted)]">{tr('Due FSRS', 'FSRS')}</span>
                <DuBadge tone={dueFsrs() > 0 ? 'primary' : 'success'} size="xs" mono>
                  <DuRollingNumber value={dueFsrs()} />
                </DuBadge>
              </button>
            </div>
          </Show>
        </div>

        <Show
          when={subView() === 'home'}
          fallback={
            <Suspense
              fallback={
                <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <DuSkeletonReveal variant="card" rows={5} class="lg:col-span-4" />
                  <DuSkeletonReveal variant="list" rows={5} class="lg:col-span-8" />
                </div>
              }
            >
              <Show when={subView() === 'plan'}>
                <LazyStudyRoadmapView
                  skillRadar={dash()?.skillRadar ?? DEFAULT_SKILL_RADAR}
                  estimatedElo={effectiveEstimatedElo()}
                  completedEndgames={dash()?.counts?.completedEndgames ?? 0}
                  totalEndgames={dash()?.counts?.totalEndgames ?? 32}
                  curriculum={curriculum()}
                  allLessons={allLessons()}
                  selectedStage={selectedStage()}
                  onSelectStage={setSelectedStage}
                  onToggleLesson={(id) => void toggleLesson(id)}
                  onOpenModule={(mod) => setModule(mod)}
                  onBack={() => setSubView('home')}
                />
              </Show>
              <Show when={subView() === 'diagnostic'}>
                <LazyLevelCheckView
                  loading={loadingDiag()}
                  submitting={diagSubmitting()}
                  questions={diagQuestions()}
                  index={diagIndex()}
                  feedback={diagFeedback()}
                  answers={diagAnswerSummaries()}
                  result={diagResult()}
                  onStart={() => void startDiagnostic()}
                  onMove={(f, t, p) => handleDiagnosticMove(f, t, p)}
                  onBack={() => handleSubViewChange('home')}
                />
              </Show>
            </Suspense>
          }
        >
          {/* BALANCED EDITORIAL CHESS STUDIO CANVAS */}
          <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* LEFT (7 cols): Interactive Continue Analyzing Hero + Recent / Classic Games */}
            <div class="space-y-4 lg:col-span-7">
              <section class="content-box surface-container-low" style={{ padding: '14px', gap: '0' }}>
                <div class="grid grid-cols-1 items-center gap-5 sm:grid-cols-[284px_1fr]">
                  <div class="flex justify-center">
                    <ChessboardSolid
                      fen={previewFen()}
                      orientation={snapshot().orientation}
                      lastMove={previewLast()}
                      onMove={handleMiniBoardMove}
                      maxWidth={284}
                    />
                  </div>

                  <div class="flex min-w-0 flex-col justify-center gap-3.5 py-0.5">
                    <div class="space-y-2">
                      <div class="flex items-start justify-between gap-2">
                        <h2
                          class="text-[20px] font-semibold tracking-[-0.02em] leading-snug text-[var(--text-primary)] truncate"
                          style={{ margin: 0 }}
                        >
                          {snapshot().title}
                        </h2>
                        <Show when={previewDirty()}>
                          <DuTooltip text={tr('Reset preview position', 'Restaurar posición inicial')}>
                            {(hintId) => (
                              <button
                                type="button"
                                {...({ interestfor: hintId } as Record<string, string>)}
                                onClick={() => {
                                  const info = snapshot();
                                  setPreviewFen(info.fen);
                                  setPreviewLast(info.lastMove);
                                  setPreviewLastSan(info.lastMoveSan);
                                  setPreviewDirty(false);
                                }}
                                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                                aria-label={tr('Reset preview position', 'Restaurar posición')}
                              >
                                <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </DuTooltip>
                        </Show>
                      </div>

                      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--text-secondary)] tabular-nums">
                        <Show when={snapshot().eco}>
                          {(ecoCode) => (
                            <DuTag tone="primary" size="xs" mono>
                              {ecoCode()}
                            </DuTag>
                          )}
                        </Show>
                        <DuSlotText text={sideToMoveLabel()} class="text-[12.5px]" />
                        <Show when={previewLastSan()}>
                          {(san) => (
                            <>
                              <span class="opacity-35" aria-hidden="true">
                                ·
                              </span>
                              <span>
                                {tr('Last:', 'Última:')}{' '}
                                <strong
                                  class="font-semibold text-[var(--text-primary)]"
                                  style={{ 'font-family': 'var(--app-mono-font)' }}
                                >
                                  {formatSan(san(), notationStyle())}
                                </strong>
                              </span>
                            </>
                          )}
                        </Show>
                        <Show when={snapshot().moveCount > 0}>
                          <span class="opacity-35" aria-hidden="true">
                            ·
                          </span>
                          <span>
                            <DuRollingNumber value={snapshot().moveCount} suffix={` ${tr('ply', 'jug.')}`} />
                          </span>
                        </Show>
                      </div>

                      <p
                        class="text-[12.5px] text-[var(--text-muted)] leading-relaxed truncate"
                        style={{ margin: 0 }}
                      >
                        {snapshot().openingName ||
                          tr(
                            'Interactive board · move any piece or open Analyze.',
                            'Tablero interactivo · mueve piezas o abre Analizar.'
                          )}
                      </p>
                    </div>

                    <div class="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onFocus={() => prefetchDestination('analyze')}
                        onClick={resumeInAnalyze}
                        class="style-7 slim rounded primary-container on-primary-container-text animation-spring-pop anim-ripple whitespace-nowrap"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                      </button>

                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onClick={startFreshAnalysis}
                        class="dc-tool-btn dc-tool-btn--tonal whitespace-nowrap"
                      >
                        <Plus class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('New Analysis', 'Nuevo Análisis')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Recent Games / Iconic Classics */}
              <section
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex items-center justify-between gap-2 px-4 py-3"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <div class="flex items-center gap-2 min-w-0">
                    <h3 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
                      {showingSavedGames()
                        ? tr('Recent Games', 'Partidas recientes')
                        : tr('Iconic Classics', 'Partidas clásicas')}
                    </h3>
                    <span class="text-[11.5px] text-[var(--text-muted)]">
                      {showingSavedGames()
                        ? tr('Click to analyze', 'Clic para analizar')
                        : tr('Ready offline', 'Listas offline')}
                    </span>
                  </div>

                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('library')}
                    onClick={() => setModule('database')}
                    class="dc-tool-btn dc-tool-btn--compact"
                  >
                    <span>{tr('Library', 'Biblioteca')}</span>
                    <ArrowUpRight class="h-3.5 w-3.5 opacity-65" aria-hidden="true" />
                  </button>
                </div>

                <Show
                  when={gamesHydrated()}
                  fallback={
                    <div class="p-2.5">
                      <DuSkeletonReveal variant="list" rows={4} height="206px" />
                    </div>
                  }
                >
                  <div>
                    <For each={quickOpenGames()}>
                      {(item) => (
                        <button
                          type="button"
                          onPointerEnter={() => prefetchDestination('analyze')}
                          onFocus={() => prefetchDestination('analyze')}
                          onClick={() => handleQuickOpenGame(item)}
                          class="dc-list-row group w-full cursor-pointer border-0 bg-transparent text-left transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:-outline-offset-2"
                        >
                          <div class="flex min-w-0 flex-1 items-center gap-3">
                            <DuTag
                              tone="neutral"
                              size="xs"
                              mono
                              class="shrink-0 transition-transform duration-150 ease-[var(--ease-crisp)] group-hover:scale-[1.03] group-active:scale-[0.97] motion-reduce:transform-none"
                            >
                              {item.eco}
                            </DuTag>
                            <div class="min-w-0 flex-1">
                              <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                {item.title}
                              </div>
                              <div class="truncate text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--text-secondary)]">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>

                          <div class="flex shrink-0 items-center gap-2.5">
                            <span
                              class="text-[12px] font-medium tabular-nums text-[var(--text-secondary)] transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {item.result}
                            </span>
                            <ChevronRight
                              class="h-3.5 w-3.5 text-[var(--text-muted)] opacity-50 transition-[transform,opacity,color] duration-150 ease-[var(--ease-crisp)] group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-[var(--text-primary)] group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100 group-focus-visible:text-[var(--text-primary)] motion-reduce:transform-none"
                              aria-hidden="true"
                            />
                          </div>
                        </button>
                      )}
                    </For>
                  </div>
                </Show>
              </section>
            </div>

            {/* RIGHT (5 cols): Restrained Daily Spotlight TiltCard + Today's Practice + Quick Jumps */}
            <div class="space-y-4 lg:col-span-5">
              <Show when={dash()} fallback={<DuSkeletonReveal variant="card" rows={2} height="104px" />}>
                <Show when={primaryFocusRoutine()}>
                  {(focus) => {
                    const pct = () =>
                      Math.min(100, Math.round((focus().progress / Math.max(1, focus().target)) * 100));
                    return (
                      <DuTiltCard onClick={() => setModule(focus().module)} class="group cursor-pointer p-4">
                        <div class="flex items-start justify-between gap-3">
                          <div class="min-w-0 space-y-1.5">
                            <div class="flex items-center gap-2">
                              <DuBadge tone={focus().done ? 'success' : 'primary'} size="xs" dot>
                                {focus().done
                                  ? tr('Daily goal complete', 'Meta diaria completa')
                                  : tr('Next focus', 'Siguiente foco')}
                              </DuBadge>
                              <span class="text-[11px] text-[var(--text-muted)] tabular-nums">
                                {focus().minutes}m
                                <Show when={!focus().done && focus().target > 1}>
                                  {' '}
                                  · {Math.min(focus().progress, focus().target)}/{focus().target}
                                </Show>
                              </span>
                            </div>
                            <div class="text-[14.5px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate">
                              {routineTitle(focus())}
                            </div>
                            <p class="text-[12px] text-[var(--text-secondary)] m-0 line-clamp-1">
                              {routineDescription(focus())}
                            </p>
                          </div>
                          <span class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0 transition-colors duration-150 group-hover:bg-[var(--bg-hover)]">
                            <Play
                              class="h-3 w-3 transition-transform duration-150 ease-[var(--ease-crisp)] group-hover:translate-x-0.5 motion-reduce:transform-none"
                              aria-hidden="true"
                            />
                            <span>{tr('Go', 'Ir')}</span>
                          </span>
                        </div>
                        <Show when={focus().progress > 0 && !focus().done}>
                          <div class="du-linear-progress mt-3" style={{ 'block-size': '3px' }}>
                            <div class="du-linear-progress__bar" style={{ 'inline-size': `${pct()}%` }} />
                          </div>
                        </Show>
                      </DuTiltCard>
                    );
                  }}
                </Show>
              </Show>

              <section
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    {tr("Today's Practice", 'Práctica de hoy')}
                  </h3>

                  <DuPrettyChoice
                    compact
                    ariaLabel={tr('Daily study pace', 'Ritmo diario de estudio')}
                    options={paceOptions()}
                    value={String(effectiveDailyGoal()) as '30' | '45' | '60'}
                    onChange={(val) => void setGoalMinutes(Number(val) as 30 | 45 | 60)}
                  />
                </div>

                <Show
                  when={dash()}
                  fallback={
                    <div class="p-2.5">
                      <DuSkeletonReveal variant="list" rows={4} height="188px" />
                    </div>
                  }
                >
                  <div>
                    <For each={routineList().slice(0, 4)}>
                      {(item) => {
                        const pct = () =>
                          Math.min(100, Math.round((item.progress / Math.max(1, item.target)) * 100));
                        return (
                          <div class="dc-list-row">
                            <div class="flex min-w-0 flex-1 items-center gap-3">
                              <Show
                                when={item.done}
                                fallback={<Circle class="h-4 w-4 shrink-0 outline-text" aria-hidden="true" />}
                              >
                                <CheckCircle2
                                  class="h-4 w-4 shrink-0"
                                  style={{ color: 'var(--md-sys-color-success)' }}
                                  aria-hidden="true"
                                />
                              </Show>
                              <div class="min-w-0 flex-1 space-y-1.5">
                                <div class="flex items-center justify-between gap-2">
                                  <span class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                    {routineTitle(item)}
                                  </span>
                                  <span class="text-[11.5px] text-[var(--text-muted)] tabular-nums shrink-0">
                                    {Math.min(item.progress, item.target)}/{item.target} · {item.minutes}m
                                  </span>
                                </div>
                                <Show when={item.progress > 0}>
                                  <div class="du-linear-progress" style={{ 'block-size': '2px' }}>
                                    <div
                                      class="du-linear-progress__bar"
                                      style={{ 'inline-size': `${pct()}%` }}
                                    />
                                  </div>
                                </Show>
                              </div>
                            </div>

                            <button
                              type="button"
                              onPointerEnter={() =>
                                prefetchDestination(item.module === 'play' ? 'play' : 'train')
                              }
                              onFocus={() => prefetchDestination(item.module === 'play' ? 'play' : 'train')}
                              onClick={() => setModule(item.module)}
                              aria-label={`${tr('Start', 'Iniciar')}: ${routineTitle(item)}`}
                              class="dc-tool-btn dc-tool-btn--compact shrink-0"
                            >
                              <Play class="h-3 w-3" aria-hidden="true" />
                              <span>{tr('Start', 'Iniciar')}</span>
                            </button>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              </section>

              {/* Quick Jumps */}
              <section
                class="content-box surface-container-low"
                style={{ padding: 0, gap: 0, overflow: 'hidden' }}
              >
                <div
                  class="flex items-center justify-between gap-2 px-4 py-2.5"
                  style={{ 'border-block-end': '1px solid var(--border-subtle)' }}
                >
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    {tr('Quick Jumps', 'Accesos directos')}
                  </h3>
                  <button
                    type="button"
                    onPointerEnter={prefetchRoadmap}
                    onFocus={prefetchRoadmap}
                    onClick={openStudyRoadmap}
                    class="dc-tool-btn dc-tool-btn--compact"
                  >
                    <span>{tr('Roadmap', 'Plan')}</span>
                    <ArrowUpRight class="h-3 w-3 opacity-65" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('train')}
                    onFocus={() => prefetchDestination('train')}
                    onClick={() => setModule('tactics')}
                    class="dc-list-row group w-full cursor-pointer border-0 bg-transparent text-left transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:-outline-offset-2"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <span
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--bg-elevated)] primary-text transition-[background-color,transform] duration-150 ease-[var(--ease-crisp)] group-hover:bg-[var(--dc-active-soft)] group-hover:scale-[1.04] group-active:scale-[0.96] motion-reduce:transform-none"
                        aria-hidden="true"
                      >
                        <Target class="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Daily Puzzles · 50k', 'Puzzles diarios · 50k')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--text-secondary)]">
                          {tr('Offline tactics, Woodpecker & Storm', 'Táctica offline, Woodpecker y Storm')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-50 transition-[transform,opacity,color] duration-150 ease-[var(--ease-crisp)] group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-[var(--text-primary)] group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100 group-focus-visible:text-[var(--text-primary)] motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('library')}
                    onFocus={() => prefetchDestination('library')}
                    onClick={() => setModule('broadcasts')}
                    class="dc-list-row group w-full cursor-pointer border-0 bg-transparent text-left transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:-outline-offset-2"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <span
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--bg-elevated)] primary-text transition-[background-color,transform] duration-150 ease-[var(--ease-crisp)] group-hover:bg-[var(--dc-active-soft)] group-hover:scale-[1.04] group-active:scale-[0.96] motion-reduce:transform-none"
                        aria-hidden="true"
                      >
                        <Radio class="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Live GM Broadcasts', 'Torneos GM en vivo')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--text-secondary)]">
                          {tr('Follow elite rounds & open in Analyze', 'Sigue rondas y ábrelas en Analizar')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-50 transition-[transform,opacity,color] duration-150 ease-[var(--ease-crisp)] group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-[var(--text-primary)] group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100 group-focus-visible:text-[var(--text-primary)] motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onPointerEnter={() => prefetchDestination('train')}
                    onFocus={() => prefetchDestination('train')}
                    onClick={() => setModule('openings')}
                    class="dc-list-row group w-full cursor-pointer border-0 bg-transparent text-left transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:-outline-offset-2"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <span
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--bg-elevated)] primary-text transition-[background-color,transform] duration-150 ease-[var(--ease-crisp)] group-hover:bg-[var(--dc-active-soft)] group-hover:scale-[1.04] group-active:scale-[0.96] motion-reduce:transform-none"
                        aria-hidden="true"
                      >
                        <Compass class="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Opening Repertoire', 'Repertorio de aperturas')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--text-secondary)]">
                          {tr('3,865 ECO lines & FSRS drills', '3,865 líneas ECO y práctica FSRS')}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-50 transition-[transform,opacity,color] duration-150 ease-[var(--ease-crisp)] group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-[var(--text-primary)] group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100 group-focus-visible:text-[var(--text-primary)] motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => void startDiagnostic()}
                    class="dc-list-row group w-full cursor-pointer border-0 bg-transparent text-left transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:bg-[color-mix(in_oklab,var(--md-sys-color-on-surface)_6%,transparent)] focus-visible:-outline-offset-2"
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <span
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] bg-[var(--bg-elevated)] primary-text transition-[background-color,transform] duration-150 ease-[var(--ease-crisp)] group-hover:bg-[var(--dc-active-soft)] group-hover:scale-[1.04] group-active:scale-[0.96] motion-reduce:transform-none"
                        aria-hidden="true"
                      >
                        <Gauge class="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <div class="min-w-0">
                        <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {tr('Level Check', 'Evaluación de nivel')}
                        </div>
                        <div class="truncate text-[11.5px] text-[var(--text-muted)] transition-colors duration-150 group-hover:text-[var(--text-secondary)]">
                          {tr(
                            '12 positions · calibrate rating & plan',
                            '12 posiciones · calibrar nivel y plan'
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      class="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-50 transition-[transform,opacity,color] duration-150 ease-[var(--ease-crisp)] group-hover:translate-x-0.5 group-hover:opacity-100 group-hover:text-[var(--text-primary)] group-focus-visible:translate-x-0.5 group-focus-visible:opacity-100 group-focus-visible:text-[var(--text-primary)] motion-reduce:transform-none"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </section>
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}
