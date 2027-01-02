import {
  analyzePositionInsights,
  type EcoOpening,
  type EngineEvaluation,
  type ExplorerTopGame,
  formatPgnCommentWithShapes,
  formatSan,
  type GameRecord,
  type GameReviewReport,
  type LocalPositionGameHit,
  type MaiaPrediction,
  MOVE_CLASS_META,
  type PositionInsights,
  parsePgnShapes,
} from '@escaque/shared';
import { Chess, type Move } from 'chess.js';
import {
  ArrowUpRight,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  Eraser,
  FlipVertical2,
  GitBranch,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Pencil,
  Plus,
  Swords,
  Trash2,
  X,
} from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSelector,
  createSignal,
  For,
  Index,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import {
  type BoardArrow,
  type BoardHighlight,
  type BoardUserBrush,
  type BoardUserShape,
  ChessboardSolid,
} from '../../components/board/ChessboardSolid';
import { EvalBar } from '../../components/board/EvalBar';
import {
  DuAsyncButton,
  DuBadge,
  DuContextMenu,
  type DuContextMenuController,
  DuPrettyTabs,
  DuSkeletonReveal,
  DuSlotText,
  DuTooltip,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, getCachedEco, isAbortError, lookupEcoCached } from '../../lib/api';
import { engineWs } from '../../lib/engineWs';
import { formatPlayerDisplayName, lang, tr } from '../../lib/i18n';
import { playChessSound, playVoiceCue } from '../../lib/sound';
import {
  boardPrefs,
  consumeAnalysisTransfer,
  focusMode,
  openInPlay,
  profile,
  refreshActiveAnalysisSnapshot,
  setFocusMode,
  showToast,
  syncActiveAnalysisSnapshot,
  toggleFocusMode,
} from '../../store/appStore';
import type { ThreatSummary } from './AnalysisEnginePanel';
import type { MistakeDrillState } from './AnalysisReviewPanel';
import {
  type AnalysisTab,
  buildAnnotatedPgn,
  createEmptyTab,
  type EngineMode,
  loadStoredTabs,
  type MoveEntry,
  type MovePairRow,
  makeTabId,
  NAG_COLOR_MAP,
  type NagSymbol,
  parsePgnOrFenToTabData,
  START_FEN,
  TABS_STORAGE_KEY,
} from './types';

export type { NagSymbol } from './types';

const LazyBoardSetupModal = lazy(() =>
  import('../../components/board/BoardSetupModal').then((m) => ({ default: m.BoardSetupModal }))
);
const LazyAnalysisToolbarActions = lazy(() =>
  import('./AnalysisToolbarActions').then((m) => ({ default: m.AnalysisToolbarActions }))
);
const LazyAnalysisEnginePanel = lazy(() =>
  import('./AnalysisEnginePanel').then((m) => ({ default: m.AnalysisEnginePanel }))
);
const LazyAnalysisExplorerPanel = lazy(() =>
  import('./AnalysisExplorerPanel').then((m) => ({ default: m.AnalysisExplorerPanel }))
);
const LazyAnalysisAnnotationPanel = lazy(() =>
  import('./AnalysisAnnotationPanel').then((m) => ({ default: m.AnalysisAnnotationPanel }))
);
const LazyAnalysisReviewPanel = lazy(() =>
  import('./AnalysisReviewPanel').then((m) => ({ default: m.AnalysisReviewPanel }))
);
const LazyAnalysisCoachPanel = lazy(() =>
  import('./AnalysisCoachPanel').then((m) => ({ default: m.AnalysisCoachPanel }))
);
const LazyAnalysisImportModal = lazy(() =>
  import('./AnalysisImportModal').then((m) => ({ default: m.AnalysisImportModal }))
);
const LazyAnalysisBoardStudioModal = lazy(() =>
  import('./AnalysisImportModal').then((m) => ({ default: m.AnalysisBoardStudioModal }))
);
const LazyAnalysisRenameModal = lazy(() =>
  import('./AnalysisImportModal').then((m) => ({ default: m.AnalysisRenameModal }))
);

const INSIGHTS_CACHE_MAX = 256;
const insightsCache = new Map<string, PositionInsights>();

function getCachedPositionInsights(fen: string): PositionInsights {
  const key = fen.trim();
  const hit = insightsCache.get(key);
  if (hit) {
    insightsCache.delete(key);
    insightsCache.set(key, hit);
    return hit;
  }
  const computed = analyzePositionInsights(key);
  if (insightsCache.size >= INSIGHTS_CACHE_MAX) {
    const oldest = insightsCache.keys().next().value;
    if (oldest !== undefined) insightsCache.delete(oldest);
  }
  insightsCache.set(key, computed);
  return computed;
}

type AnalysisTabWithShapes = AnalysisTab & {
  shapes: Record<number, BoardUserShape[]>;
};

function isValidUserBrush(brush: unknown): brush is BoardUserBrush {
  return brush === 'green' || brush === 'red' || brush === 'blue' || brush === 'yellow';
}

function isValidBoardSquare(sq: unknown): sq is string {
  if (typeof sq !== 'string' || sq.length !== 2) return false;
  const f = sq.charCodeAt(0);
  const r = sq.charCodeAt(1);
  return f >= 97 && f <= 104 && r >= 49 && r <= 56;
}

function sanitizeBoardUserShapes(raw: unknown): BoardUserShape[] {
  if (!Array.isArray(raw)) return [];
  const out: BoardUserShape[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as { orig?: unknown; dest?: unknown; brush?: unknown } | null;
    if (!item || typeof item !== 'object') continue;
    const orig = typeof item.orig === 'string' ? item.orig.trim().toLowerCase() : '';
    if (!isValidBoardSquare(orig)) continue;
    const brush: BoardUserBrush = isValidUserBrush(item.brush) ? item.brush : 'green';
    const rawDest = typeof item.dest === 'string' ? item.dest.trim().toLowerCase() : '';
    const dest = isValidBoardSquare(rawDest) && rawDest !== orig ? rawDest : undefined;
    const key = dest ? `${brush}:${orig}:${dest}` : `${brush}:${orig}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(dest ? { orig, dest, brush } : { orig, brush });
  }
  return out;
}

function cloneShapesMap(shapes: Record<number, BoardUserShape[]>): Record<number, BoardUserShape[]> {
  const next: Record<number, BoardUserShape[]> = {};
  for (const [k, list] of Object.entries(shapes)) {
    const ply = Number(k);
    if (!Number.isInteger(ply) || ply < 0 || !Array.isArray(list) || list.length === 0) continue;
    next[ply] = list.map((s) =>
      s.dest ? { orig: s.orig, dest: s.dest, brush: s.brush } : { orig: s.orig, brush: s.brush }
    );
  }
  return next;
}

function extractShapesFromComments(rawComments: Record<number, string>): {
  comments: Record<number, string>;
  shapes: Record<number, BoardUserShape[]>;
} {
  const comments: Record<number, string> = {};
  const shapes: Record<number, BoardUserShape[]> = {};
  for (const [k, raw] of Object.entries(rawComments)) {
    const ply = Number(k);
    if (!Number.isInteger(ply) || ply < 0 || typeof raw !== 'string') continue;
    const parsed = parsePgnShapes(raw);
    if (parsed.text) comments[ply] = parsed.text;
    if (parsed.shapes.length > 0) shapes[ply] = parsed.shapes;
  }
  return { comments, shapes };
}

function normalizeTabWithShapes(rawTab: AnalysisTab & { shapes?: unknown }): AnalysisTabWithShapes {
  const extracted = extractShapesFromComments(rawTab.comments ?? {});
  const shapes: Record<number, BoardUserShape[]> = { ...extracted.shapes };
  if (rawTab.shapes && typeof rawTab.shapes === 'object' && !Array.isArray(rawTab.shapes)) {
    for (const [k, list] of Object.entries(rawTab.shapes as Record<string, unknown>)) {
      const ply = Number(k);
      if (!Number.isInteger(ply) || ply < 0) continue;
      const clean = sanitizeBoardUserShapes(list);
      if (clean.length > 0) shapes[ply] = clean;
    }
  }
  return {
    ...rawTab,
    comments: extracted.comments,
    shapes,
  };
}

function createEmptyTabWithShapes(title: string): AnalysisTabWithShapes {
  return {
    ...createEmptyTab(title),
    shapes: {},
  };
}

function buildAnnotatedPgnWithShapes(tab: AnalysisTabWithShapes, eco: EcoOpening | null): string {
  const plies = new Set<number>();
  for (const k of Object.keys(tab.comments)) {
    const ply = Number(k);
    if (Number.isInteger(ply) && ply >= 0) plies.add(ply);
  }
  for (const k of Object.keys(tab.shapes)) {
    const ply = Number(k);
    if (Number.isInteger(ply) && ply >= 0) plies.add(ply);
  }

  const mergedComments: Record<number, string> = {};
  for (const ply of plies) {
    const formatted = formatPgnCommentWithShapes(tab.comments[ply] ?? '', tab.shapes[ply] ?? []);
    if (formatted) mergedComments[ply] = formatted;
  }

  return buildAnnotatedPgn({ ...tab, comments: mergedComments }, eco);
}

interface AnalysisMoveCellProps {
  move: MoveEntry | undefined;
  idx: number | undefined;
  isPlyActive: (ply: number) => boolean;
  review: GameReviewReport | null;
  nags: Record<number, NagSymbol>;
  comments: Record<number, string>;
  shapes: Record<number, BoardUserShape[]>;
  notation: 'en' | 'es';
  onSelectPly: (ply: number) => void;
}

function AnalysisMoveCell(props: AnalysisMoveCellProps) {
  return (
    <Show when={props.move} fallback={<span class="block" />}>
      {(mv) => {
        const isActive = createMemo(() => props.isPlyActive(mv().ply));
        const userNag = createMemo(() => props.nags[mv().ply]);
        const commentText = createMemo(() => props.comments[mv().ply]?.trim() ?? '');
        const shapeCount = createMemo(() => props.shapes[mv().ply]?.length ?? 0);
        const autoMeta = createMemo(() => {
          if (userNag()) return null;
          const idx = props.idx;
          if (idx === undefined) return null;
          const rm = props.review?.moves[idx];
          if (!rm) return null;
          const c = rm.classification;
          if (c === 'blunder' || c === 'mistake' || c === 'inaccuracy' || c === 'brilliant') {
            return MOVE_CLASS_META[c];
          }
          return null;
        });
        const label = createMemo(() => formatSan(mv().san, props.notation));

        return (
          <button
            type="button"
            data-ply={mv().ply}
            aria-current={isActive() ? 'step' : undefined}
            onClick={() => props.onSelectPly(mv().ply)}
            class={`flex w-full cursor-pointer items-center justify-between gap-1 rounded-[6px] border-0 px-2 py-1 text-left text-[12.5px] transition-[background-color,color,transform] duration-100 active:scale-[0.97] ${
              isActive()
                ? 'font-semibold text-[var(--text-primary)]'
                : 'bg-transparent font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            style={{
              background: isActive() ? 'var(--dc-active-bg)' : undefined,
            }}
          >
            <span class="truncate">
              {label()}
              <Show when={userNag()}>
                {(nag) => (
                  <span class="ml-1 font-bold" style={{ color: NAG_COLOR_MAP[nag()] }}>
                    {nag()}
                  </span>
                )}
              </Show>
              <Show when={autoMeta()}>
                {(mt) => (
                  <span class="ml-1 font-bold" style={{ color: mt().color }}>
                    {mt().symbol}
                  </span>
                )}
              </Show>
            </span>
            <Show
              when={commentText()}
              fallback={
                <Show when={shapeCount() > 0}>
                  <span
                    class="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: 'var(--nag-good)' }}
                    title={tr(
                      `${shapeCount()} drawn board annotation${shapeCount() === 1 ? '' : 's'}`,
                      `${shapeCount()} anotación${shapeCount() === 1 ? '' : 'es'} en el tablero`
                    )}
                  />
                </Show>
              }
            >
              {(text) => (
                <span
                  class="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: 'var(--md-sys-color-primary)' }}
                  title={text()}
                />
              )}
            </Show>
          </button>
        );
      }}
    </Show>
  );
}

export function AnalysisModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  const initialTabs = loadStoredTabs(tr('Analysis 1', 'Análisis 1'));
  const [tabs, setTabs] = createSignal<AnalysisTabWithShapes[]>(
    initialTabs.tabs.map((tab) => normalizeTabWithShapes(tab))
  );
  const [activeTabId, setActiveTabId] = createSignal<string>(initialTabs.activeId);

  const activeTab = createMemo<AnalysisTabWithShapes>(
    () => tabs().find((tab) => tab.id === activeTabId()) ?? tabs()[0]
  );

  // Fine-grained per-field selectors off activeTab so scrubbing currentPly NEVER invalidates
  // moveRows, engine analysis (on notes/NAGs/flips), review lookup, or unrelated DOM subtrees.
  const currentTabId = createMemo(() => activeTab().id);
  const currentBaseFen = createMemo(() => activeTab().baseFen);
  const currentMoves = createMemo(() => activeTab().moves);
  const currentPly = createMemo(() => activeTab().currentPly);
  const currentOrientation = createMemo(() => activeTab().orientation);
  const currentNags = createMemo(() => activeTab().nags);
  const currentComments = createMemo(() => activeTab().comments);
  const currentShapes = createMemo(() => activeTab().shapes);
  const currentPlyShapes = createMemo<BoardUserShape[]>(() => currentShapes()[currentPly()] ?? []);
  const currentActiveGameId = createMemo(() => activeTab().activeGameId);
  const isPlyActive = createSelector(currentPly);

  const [localGamesVersion, setLocalGamesVersion] = createSignal(0);

  let snapshotTimer: number | undefined;
  createEffect(() => {
    const payload = { tabs: tabs(), activeId: activeTabId() };
    try {
      localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(payload));
      window.clearTimeout(snapshotTimer);
      snapshotTimer = window.setTimeout(() => {
        refreshActiveAnalysisSnapshot();
      }, 180);
    } catch {
      // ignore storage quota
    }
  });
  onCleanup(() => {
    window.clearTimeout(snapshotTimer);
    refreshActiveAnalysisSnapshot();
  });

  const patchActiveTab = (updater: (prev: AnalysisTabWithShapes) => AnalysisTabWithShapes) => {
    const id = currentTabId();
    setTabs((prev) => prev.map((tab) => (tab.id === id ? updater(tab) : tab)));
  };

  let tabContextCtrl: DuContextMenuController | null = null;
  let moveListEl: HTMLDivElement | undefined;
  let pgnFileInputEl: HTMLInputElement | undefined;

  const [contextTabId, setContextTabId] = createSignal<string | null>(null);
  const [renameTargetId, setRenameTargetId] = createSignal<string | null>(null);
  const [renameOriginEl, setRenameOriginEl] = createSignal<HTMLElement | null>(null);
  const [renameValue, setRenameValue] = createSignal('');

  const [engineEnabled, setEngineEnabled] = createSignal(true);
  const [engineMode, setEngineMode] = createSignal<EngineMode>('triple');
  const [multiPv, setMultiPv] = createSignal(3);
  const [sfDepth, setSfDepth] = createSignal(20);
  const [lc0Nodes, setLc0Nodes] = createSignal(800);
  const [maiaElo, setMaiaElo] = createSignal(profile()?.estimatedElo ?? 1300);

  const [showLines, setShowLines] = createSignal(true);
  const [showArrows, setShowArrows] = createSignal(true);
  const [showEvalBar, setShowEvalBar] = createSignal(true);
  const [showThreat, setShowThreat] = createSignal(false);
  const [showHeatmap, setShowHeatmap] = createSignal(false);
  const [threat, setThreat] = createSignal<ThreatSummary | null>(null);
  const [hoveredEngineUci, setHoveredEngineUci] = createSignal<string | null>(null);

  // Non-destructive variation sideline (En Croissant / Lichess style) — never erases mainline when exploring!
  const [sideline, setSideline] = createSignal<{
    tabId: string;
    branchPly: number;
    moves: MoveEntry[];
    currentIdx: number;
  } | null>(null);

  // Lichess / Lucas Chess interactive "Learn from Your Mistakes" drill
  const [mistakeDrill, setMistakeDrill] = createSignal<MistakeDrillState | null>(null);

  const [sfEval, setSfEval] = createSignal<EngineEvaluation | null>(null);
  const [lc0Eval, setLc0Eval] = createSignal<EngineEvaluation | null>(null);
  const [lc0Detail, setLc0Detail] = createSignal('');
  const [maiaPred, setMaiaPred] = createSignal<MaiaPrediction | null>(null);

  const [eco, setEco] = createSignal<EcoOpening | null>(null);
  const [reviewMap, setReviewMap] = createSignal<Record<string, GameReviewReport>>({});
  const [reviewing, setReviewing] = createSignal(false);
  const [rightTab, setRightTab] = createSignal<'moves' | 'report' | 'coach'>('moves');

  // Lazy modal latches
  const [importMounted, setImportMounted] = createSignal(false);
  const [importOpen, setImportOpen] = createSignal(false);
  const [importOriginEl, setImportOriginEl] = createSignal<HTMLElement | null>(null);
  const [importText, setImportText] = createSignal('');

  const [setupMounted, setSetupMounted] = createSignal(false);
  const [setupOpen, setSetupOpen] = createSignal(false);
  const [setupStartEmpty, setSetupStartEmpty] = createSignal(false);
  const [setupOriginEl, setSetupOriginEl] = createSignal<HTMLElement | null>(null);

  const [boardStudioMounted, setBoardStudioMounted] = createSignal(false);
  const [boardStudioOpen, setBoardStudioOpen] = createSignal(false);
  const [boardStudioOriginEl, setBoardStudioOriginEl] = createSignal<HTMLElement | null>(null);

  const openImportModal = (originEl: HTMLElement | null) => {
    setImportMounted(true);
    setImportOriginEl(originEl);
    setImportOpen(true);
  };

  const openSetupModal = (originEl: HTMLElement | null, startEmpty: boolean) => {
    setSetupMounted(true);
    setSetupOriginEl(originEl);
    setSetupStartEmpty(startEmpty);
    setSetupOpen(true);
  };

  const openBoardStudioModal = (originEl: HTMLElement | null) => {
    setBoardStudioMounted(true);
    setBoardStudioOriginEl(originEl);
    setBoardStudioOpen(true);
  };

  const activeSideline = createMemo(() => {
    const s = sideline();
    return s && s.tabId === currentTabId() ? s : null;
  });

  const activeDrillMove = createMemo(() => {
    const d = mistakeDrill();
    if (!d || d.status === 'complete') return null;
    return d.items[d.index] ?? null;
  });

  const currentFen = createMemo(() => {
    const drillMv = activeDrillMove();
    if (drillMv) return drillMv.fenBefore;
    const sl = activeSideline();
    if (sl && sl.currentIdx > 0) {
      return sl.moves[sl.currentIdx - 1]?.fen ?? currentBaseFen();
    }
    const ply = currentPly();
    if (ply === 0) return currentBaseFen();
    return currentMoves()[ply - 1]?.fen ?? currentBaseFen();
  });

  const prevFen = createMemo(() => {
    const sl = activeSideline();
    if (sl && sl.currentIdx > 0) {
      if (sl.currentIdx > 1) return sl.moves[sl.currentIdx - 2]?.fen ?? currentBaseFen();
      return sl.branchPly === 0
        ? currentBaseFen()
        : (currentMoves()[sl.branchPly - 1]?.fen ?? currentBaseFen());
    }
    const ply = currentPly();
    if (ply <= 1) return currentBaseFen();
    return currentMoves()[ply - 2]?.fen ?? currentBaseFen();
  });

  const lastMove = createMemo<[string, string] | null>(() => {
    if (activeDrillMove()) return null;
    const sl = activeSideline();
    if (sl && sl.currentIdx > 0) {
      const m = sl.moves[sl.currentIdx - 1];
      return m ? [m.from, m.to] : null;
    }
    const ply = currentPly();
    if (ply === 0) return null;
    const m = currentMoves()[ply - 1];
    return m ? [m.from, m.to] : null;
  });

  const positionInsights = createMemo<PositionInsights | null>(() => {
    if (!showHeatmap()) return null;
    return getCachedPositionInsights(currentFen());
  });

  const activeReview = createMemo(() => reviewMap()[currentTabId()] ?? null);
  const currentNag = createMemo<NagSymbol | undefined>(() => currentNags()[currentPly()]);
  const currentComment = createMemo<string>(() => currentComments()[currentPly()] ?? '');

  const moveRows = createMemo<MovePairRow[]>(() => {
    const list = currentMoves();
    if (list.length === 0) return [];
    const startParts = currentBaseFen().split(' ');
    const startsBlack = startParts[1] === 'b';
    const baseNum = Math.max(1, Number(startParts[5] ?? 1) || 1);
    const rows: MovePairRow[] = [];

    let i = 0;
    if (startsBlack) {
      rows.push({ moveNumber: baseNum, black: list[0], blackIdx: 0 });
      i = 1;
    }
    let moveNum = startsBlack ? baseNum + 1 : baseNum;
    while (i < list.length) {
      rows.push({
        moveNumber: moveNum,
        white: list[i],
        whiteIdx: i,
        black: list[i + 1],
        blackIdx: i + 1 < list.length ? i + 1 : undefined,
      });
      i += 2;
      moveNum++;
    }
    return rows;
  });

  createEffect(() => {
    const ply = currentPly();
    if (rightTab() !== 'moves' || !moveListEl) return;
    const reduced =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    const rafId = requestAnimationFrame(() => {
      if (!moveListEl) return;
      if (ply <= 0) {
        moveListEl.scrollTo({ top: 0, behavior });
        return;
      }
      const btn = moveListEl.querySelector<HTMLElement>(`[data-ply="${ply}"]`);
      btn?.scrollIntoView({ block: 'nearest', behavior });
    });
    onCleanup(() => cancelAnimationFrame(rafId));
  });

  const selectMainlinePly = (ply: number) => {
    setSideline(null);
    patchActiveTab((tab) => (tab.currentPly === ply ? tab : { ...tab, currentPly: ply }));
  };

  const openNewTab = (opts?: {
    title?: string;
    baseFen?: string;
    moves?: MoveEntry[];
    currentPly?: number;
    activeGameId?: string;
    nags?: Record<number, NagSymbol>;
    comments?: Record<number, string>;
    shapes?: Record<number, BoardUserShape[]>;
  }) => {
    const idx = tabs().length + 1;
    const tab: AnalysisTabWithShapes = {
      id: makeTabId(),
      title: opts?.title || tr(`Analysis ${idx}`, `Análisis ${idx}`),
      baseFen: opts?.baseFen || START_FEN,
      moves: opts?.moves ?? [],
      currentPly: opts?.currentPly ?? opts?.moves?.length ?? 0,
      orientation: 'white',
      activeGameId: opts?.activeGameId,
      nags: opts?.nags ?? {},
      comments: opts?.comments ?? {},
      shapes: opts?.shapes ? cloneShapesMap(opts.shapes) : {},
      createdAt: Date.now(),
    };
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    return tab;
  };

  const closeTab = (id: string) => {
    const wasActive = activeTabId() === id;
    if (wasActive) {
      setSideline(null);
      setMistakeDrill(null);
    }
    const list = tabs();
    if (list.length <= 1) {
      const fresh = createEmptyTabWithShapes(tr('Analysis 1', 'Análisis 1'));
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      return;
    }
    const idx = list.findIndex((tab) => tab.id === id);
    const remaining = list.filter((tab) => tab.id !== id);
    setTabs(remaining);
    if (wasActive) {
      const fallback = remaining[Math.max(0, idx - 1)] ?? remaining[0];
      setActiveTabId(fallback.id);
    }
  };

  const duplicateTab = (id: string) => {
    const src = tabs().find((tab) => tab.id === id);
    if (!src) return;
    openNewTab({
      title: `${src.title} (${tr('copy', 'copia')})`,
      baseFen: src.baseFen,
      moves: [...src.moves],
      currentPly: src.currentPly,
      nags: { ...src.nags },
      comments: { ...src.comments },
      shapes: cloneShapesMap(src.shapes),
    });
    showToast(tr('Tab duplicated.', 'Pestaña duplicada.'), 'info');
  };

  const loadPositionOrPgn = (
    text: string,
    title = tr('Imported Game', 'Partida importada'),
    opts?: { gameId?: string; newTab?: boolean; initialPly?: number }
  ) => {
    const parsed = parsePgnOrFenToTabData(text, title);
    if (!parsed) {
      showToast(tr('Could not parse the PGN or FEN.', 'No se pudo leer el PGN o FEN.'), 'err');
      return false;
    }
    const extracted = extractShapesFromComments(parsed.comments);
    if (parsed.moves.length === 0 && !extracted.shapes[0] && /\[%(?:cal|csl)\b/i.test(text)) {
      const bodyOnly = text.replace(/^\s*\[[^\]]*\]\s*$/gm, '');
      const rootMatch = bodyOnly.match(/\{([^}]*)\}/);
      if (rootMatch?.[1]) {
        const rootParsed = parsePgnShapes(rootMatch[1]);
        if (rootParsed.shapes.length > 0) extracted.shapes[0] = rootParsed.shapes;
        if (rootParsed.text && !extracted.comments[0]) extracted.comments[0] = rootParsed.text;
      }
    }
    const targetPly =
      opts?.initialPly !== undefined
        ? Math.max(0, Math.min(parsed.moves.length, opts.initialPly))
        : parsed.moves.length;

    const cur = activeTab();
    const shouldReuseCurrent =
      !opts?.newTab || (cur.moves.length === 0 && cur.baseFen === START_FEN && !cur.activeGameId);

    if (shouldReuseCurrent) {
      patchActiveTab((prev) => ({
        ...prev,
        title: parsed.title,
        baseFen: parsed.baseFen,
        moves: parsed.moves,
        currentPly: targetPly,
        activeGameId: opts?.gameId,
        nags: parsed.nags,
        comments: extracted.comments,
        shapes: extracted.shapes,
      }));
      setReviewMap((prev) => {
        const next = { ...prev };
        delete next[cur.id];
        return next;
      });
    } else {
      openNewTab({
        title: parsed.title,
        baseFen: parsed.baseFen,
        moves: parsed.moves,
        currentPly: targetPly,
        activeGameId: opts?.gameId,
        nags: parsed.nags,
        comments: extracted.comments,
        shapes: extracted.shapes,
      });
    }
    return true;
  };

  const runGameReview = async (customPgn?: string, customGameId?: string): Promise<boolean> => {
    const tab = activeTab();
    const pgn = customPgn ?? buildAnnotatedPgnWithShapes(tab, eco());
    if (tab.moves.length === 0 && !customPgn) {
      showToast(
        tr('Play or load a few moves first to generate a report.', 'Realiza o carga jugadas primero.'),
        'info'
      );
      return false;
    }
    setReviewing(true);
    try {
      const targetId = customGameId ?? tab.activeGameId;
      const raw = targetId
        ? await api.post<{ report?: GameReviewReport } & Partial<GameReviewReport>>(
            `/api/games/${targetId}/review`,
            { depth: 12 }
          )
        : await api.post<{ report?: GameReviewReport } & Partial<GameReviewReport>>('/api/games/review-pgn', {
            pgn,
            depth: 12,
          });
      const report = raw.report ?? (raw as GameReviewReport);
      setReviewMap((prev) => ({ ...prev, [tab.id]: report }));
      setRightTab('report');
      showToast(
        tr(
          `Report ready: White ${report.accuracyWhite}% / Black ${report.accuracyBlack}%`,
          `Reporte listo: Blancas ${report.accuracyWhite}% / Negras ${report.accuracyBlack}%`
        ),
        'ok'
      );
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not review game.', 'Error revisando la partida.'),
        'err'
      );
      return false;
    } finally {
      setReviewing(false);
    }
  };

  onMount(() => {
    const transfer = consumeAnalysisTransfer();
    if (transfer) {
      if (transfer.pgn) {
        loadPositionOrPgn(transfer.pgn, transfer.title || tr('Loaded Game', 'Partida cargada'), {
          gameId: transfer.gameId,
          newTab: transfer.newTab ?? true,
        });
        if (transfer.autoReview) {
          window.setTimeout(() => void runGameReview(transfer.pgn, transfer.gameId), 160);
        }
      } else if (transfer.fen) {
        loadPositionOrPgn(transfer.fen, transfer.title || tr('Loaded Position', 'Posición cargada'), {
          gameId: transfer.gameId,
          newTab: transfer.newTab ?? true,
        });
      }
    }

    const unsubEval = engineWs.onEval((msg) => {
      if (msg.engine === 'lc0') setLc0Eval(msg.data);
      else setSfEval(msg.data);
    });
    const unsubMaia = engineWs.onMaia((pred) => setMaiaPred(pred));
    const unsubStatus = engineWs.onStatus((st) => {
      if (st.engine === 'lc0') {
        setLc0Detail(
          st.detail ?? (st.state === 'unavailable' ? tr('Lc0 unavailable', 'Lc0 no disponible') : '')
        );
      }
    });
    const unsubErr = engineWs.onError((err) => {
      if (err.source === 'lc0') setLc0Detail(err.message);
    });

    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable ||
        target?.closest('dialog[open]')
      ) {
        return;
      }
      if (e.key === 'Escape' && focusMode()) {
        setFocusMode(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBackward();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'Home') {
        setSideline(null);
        patchActiveTab((tab) => (tab.currentPly === 0 ? tab : { ...tab, currentPly: 0 }));
      } else if (e.key === 'End') {
        setSideline(null);
        patchActiveTab((tab) =>
          tab.currentPly === tab.moves.length ? tab : { ...tab, currentPly: tab.moves.length }
        );
      } else if (e.key.toLowerCase() === 'f') {
        patchActiveTab((tab) => ({ ...tab, orientation: tab.orientation === 'white' ? 'black' : 'white' }));
      } else if (e.key.toLowerCase() === 'x') {
        setShowThreat((v) => !v);
      } else if (e.key.toLowerCase() === 'h') {
        setShowHeatmap((v) => !v);
      } else if (e.key.toLowerCase() === 'p') {
        launchPlayFromHere();
      } else if (e.key.toLowerCase() === 'z') {
        toggleFocusMode();
      } else if (e.key === ' ') {
        e.preventDefault();
        setEngineEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);

    onCleanup(() => {
      window.removeEventListener('keydown', onKey);
      setFocusMode(false);
      engineWs.stop('all');
      unsubEval();
      unsubMaia();
      unsubStatus();
      unsubErr();
    });
  });

  // Lichess-style Null-Move Threat computation when `Threat` (X) is active
  createEffect(() => {
    const enabled = showThreat();
    const fen = currentFen();
    if (!enabled || mistakeDrill()) {
      setThreat(null);
      return;
    }
    const controller = new AbortController();
    setThreat({ loading: true, available: false, moveUci: null, moveSan: null });
    void apiRequest<{
      available: boolean;
      threatMoveUci: string | null;
      threatMoveSan: string | null;
      scoreCp?: number;
      scoreMate?: number;
    }>('/api/engines/threat', {
      method: 'POST',
      signal: controller.signal,
      body: JSON.stringify({ fen, depth: 12 }),
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setThreat({
            loading: false,
            available: res.available,
            moveUci: res.threatMoveUci,
            moveSan: res.threatMoveSan,
            scoreCp: res.scoreCp,
            scoreMate: res.scoreMate,
          });
        }
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          setThreat({ loading: false, available: false, moveUci: null, moveSan: null });
        }
      });
    onCleanup(() => controller.abort());
  });

  const enginePriorMoves = createMemo(() => {
    if (currentBaseFen() !== START_FEN) return undefined;
    const moves = currentMoves();
    const sl = activeSideline();
    if (sl && sl.currentIdx > 0) {
      return [
        ...moves.slice(0, sl.branchPly).map((m) => m.uci),
        ...sl.moves.slice(0, sl.currentIdx).map((m) => m.uci),
      ];
    }
    return moves.slice(0, currentPly()).map((m) => m.uci);
  });

  createEffect(() => {
    const fen = currentFen();
    const enabled = engineEnabled() && !mistakeDrill();
    const mode = engineMode();
    const mpv = multiPv();
    const depth = sfDepth();
    const nodes = lc0Nodes();
    const elo = maiaElo();
    const priorMoves = enginePriorMoves();

    const sfOn = enabled && (mode === 'stockfish' || mode === 'triple');
    const lc0On = enabled && (mode === 'lc0' || mode === 'triple');
    const maiaOn = enabled && (mode === 'maia3' || mode === 'triple');

    if (!sfOn) setSfEval(null);
    if (!lc0On) setLc0Eval(null);
    if (!maiaOn) setMaiaPred(null);

    if (!enabled) {
      engineWs.stop('all');
      return;
    }

    engineWs.analyze({
      fen,
      stockfish: { enabled: sfOn, depth, multiPv: mpv },
      lc0: { enabled: lc0On, nodes, multiPv: Math.min(2, mpv) },
      maia: { enabled: maiaOn, elo, priorMoves, topK: 5 },
    });
  });

  createEffect(() => {
    const fen = currentFen();
    const tabId = currentTabId();
    const cached = getCachedEco(fen);
    if (cached) {
      setEco(cached.opening ?? null);
      if (cached.opening) {
        syncActiveAnalysisSnapshot({
          tabId,
          eco: cached.opening.eco,
          openingName: lang() === 'es' ? cached.opening.nameEs || cached.opening.name : cached.opening.name,
        });
      }
      return;
    }
    const controller = new AbortController();
    void lookupEcoCached(fen, { signal: controller.signal, laneKey: 'analysis-eco' })
      .then((res) => {
        if (!controller.signal.aborted) {
          const opening = res.opening ?? null;
          setEco(opening);
          if (opening) {
            syncActiveAnalysisSnapshot({
              tabId,
              eco: opening.eco,
              openingName: lang() === 'es' ? opening.nameEs || opening.name : opening.name,
            });
          }
        }
      })
      .catch((err) => {
        if (!isAbortError(err)) {
          // ignore transient lookup error
        }
      });
    onCleanup(() => {
      controller.abort();
    });
  });

  const stepBackward = () => {
    const sl = activeSideline();
    if (sl) {
      if (sl.currentIdx > 1) {
        setSideline({ ...sl, currentIdx: sl.currentIdx - 1 });
      } else {
        setSideline(null);
      }
      return;
    }
    patchActiveTab((tab) => ({ ...tab, currentPly: Math.max(0, tab.currentPly - 1) }));
  };

  const stepForward = () => {
    const sl = activeSideline();
    if (sl) {
      if (sl.currentIdx < sl.moves.length) {
        setSideline({ ...sl, currentIdx: sl.currentIdx + 1 });
      }
      return;
    }
    patchActiveTab((tab) => ({ ...tab, currentPly: Math.min(tab.moves.length, tab.currentPly + 1) }));
  };

  const promoteSidelineToMainline = () => {
    const sl = activeSideline();
    if (!sl || sl.moves.length === 0) return;
    patchActiveTab((tab) => {
      const kept = tab.moves.slice(0, sl.branchPly);
      const merged: MoveEntry[] = [
        ...kept,
        ...sl.moves.map((m, idx) => ({ ...m, ply: kept.length + idx + 1 })),
      ];
      const nextNags: Record<number, NagSymbol> = {};
      const nextComments: Record<number, string> = {};
      const nextShapes: Record<number, BoardUserShape[]> = {};
      for (const [k, v] of Object.entries(tab.nags)) {
        if (Number(k) <= kept.length) nextNags[Number(k)] = v;
      }
      for (const [k, v] of Object.entries(tab.comments)) {
        if (Number(k) <= kept.length) nextComments[Number(k)] = v;
      }
      for (const [k, v] of Object.entries(tab.shapes)) {
        if (Number(k) <= kept.length) nextShapes[Number(k)] = v;
      }
      return {
        ...tab,
        moves: merged,
        currentPly: kept.length + sl.currentIdx,
        nags: nextNags,
        comments: nextComments,
        shapes: nextShapes,
      };
    });
    setSideline(null);
    showToast(tr('Variation promoted to mainline.', 'Variante promovida a línea principal.'), 'ok', {
      duration: 1800,
    });
  };

  const launchPlayFromHere = () => {
    const tab = activeTab();
    const fen = currentFen();
    const turnColor = fen.split(' ')[1] === 'b' ? 'black' : 'white';
    openInPlay({
      fen,
      color: tab.orientation ?? turnColor,
      title: tab.title,
    });
  };

  const startMistakeDrill = (items: GameReviewReport['moves']) => {
    if (items.length === 0) return;
    setSideline(null);
    setRightTab('report');
    const first = items[0];
    patchActiveTab((tab) => ({
      ...tab,
      currentPly: Math.max(0, first.ply - 1),
      orientation: first.color === 'b' ? 'black' : 'white',
    }));
    setMistakeDrill({
      items,
      index: 0,
      solvedCount: 0,
      status: 'prompt',
      hintShown: false,
    });
    if (soundOn()) {
      playVoiceCue('mistake_retry');
    }
  };

  const advanceMistakeDrill = () => {
    const d = mistakeDrill();
    if (!d) return;
    const nextIdx = d.index + 1;
    if (nextIdx >= d.items.length) {
      setMistakeDrill({ ...d, status: 'complete', hintShown: false });
      playChessSound('victory', soundOn());
      return;
    }
    const nextMove = d.items[nextIdx];
    patchActiveTab((tab) => ({
      ...tab,
      currentPly: Math.max(0, nextMove.ply - 1),
      orientation: nextMove.color === 'b' ? 'black' : 'white',
    }));
    setMistakeDrill({
      ...d,
      index: nextIdx,
      status: 'prompt',
      lastTriedSan: undefined,
      hintShown: false,
    });
  };

  const commitChessMove = (chess: Chess, move: Move) => {
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;

    // 1. Intercept when Interactive Mistake Drill is active!
    const drill = mistakeDrill();
    if (drill && drill.status !== 'complete') {
      const target = drill.items[drill.index];
      if (!target) return;
      if (drill.status === 'solved' || drill.status === 'revealed') return;
      const expectedUci = (target.bestMoveUci ?? '').toLowerCase();
      if (uci.toLowerCase() === expectedUci || (expectedUci.length === 4 && uci.startsWith(expectedUci))) {
        playChessSound('correct', soundOn(), { voice: 'correct' });
        setMistakeDrill({
          ...drill,
          solvedCount: drill.solvedCount + 1,
          status: 'solved',
          lastTriedSan: move.san,
        });
      } else {
        playChessSound('wrong', soundOn());
        setMistakeDrill({
          ...drill,
          status: 'wrong',
          lastTriedSan: move.san,
          attemptSeq: (drill.attemptSeq ?? 0) + 1,
        });
      }
      return;
    }

    playChessSound(
      chess.isCheckmate()
        ? 'checkmate'
        : chess.inCheck()
          ? 'check'
          : move.promotion
            ? 'promote'
            : move.captured
              ? 'capture'
              : move.san.startsWith('O-O')
                ? 'castle'
                : 'move',
      soundOn()
    );

    const tab = activeTab();
    const sl = activeSideline();

    // 2. If already exploring a sideline, append or follow within the sideline
    if (sl) {
      const existingNext = sl.moves[sl.currentIdx];
      if (existingNext && existingNext.uci === uci) {
        setSideline({ ...sl, currentIdx: sl.currentIdx + 1 });
        return;
      }
      const keptSl = sl.moves.slice(0, sl.currentIdx);
      const nextSlMove: MoveEntry = {
        ply: sl.branchPly + keptSl.length + 1,
        san: move.san,
        uci,
        fen: chess.fen(),
        from: move.from,
        to: move.to,
      };
      const updatedMoves = [...keptSl, nextSlMove];
      setSideline({ ...sl, moves: updatedMoves, currentIdx: updatedMoves.length });
      return;
    }

    // 3. If stepping inside an existing mainline game:
    //    - Matching the next mainline move simply advances currentPly
    //    - Playing a DIFFERENT move opens a non-destructive Sideline (never destroys your game!)
    if (tab.currentPly < tab.moves.length) {
      const nextMain = tab.moves[tab.currentPly];
      if (nextMain && nextMain.uci === uci) {
        patchActiveTab((prev) => ({ ...prev, currentPly: prev.currentPly + 1 }));
        return;
      }
      const branchMove: MoveEntry = {
        ply: tab.currentPly + 1,
        san: move.san,
        uci,
        fen: chess.fen(),
        from: move.from,
        to: move.to,
      };
      setSideline({
        tabId: tab.id,
        branchPly: tab.currentPly,
        moves: [branchMove],
        currentIdx: 1,
      });
      return;
    }

    // 4. At the end of the mainline -> append normally
    patchActiveTab((prev) => {
      const nextPly = prev.moves.length + 1;
      const nextList: MoveEntry[] = [
        ...prev.moves,
        { ply: nextPly, san: move.san, uci, fen: chess.fen(), from: move.from, to: move.to },
      ];
      return {
        ...prev,
        moves: nextList,
        currentPly: nextList.length,
      };
    });
  };

  const handleBoardMove = (from: string, to: string, promotion?: string) => {
    const chess = new Chess(currentFen());
    const move = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!move) return;
    commitChessMove(chess, move);
  };

  const playSanMove = (san: string) => {
    const chess = new Chess(currentFen());
    const move = chess.move(san);
    if (!move) return;
    commitChessMove(chess, move);
  };

  const toggleNag = (sym: NagSymbol) => {
    const ply = activeTab().currentPly;
    if (ply === 0) {
      showToast(
        tr('Step to a move first to add an annotation (!, ?, !!, ??).', 'Avanza a una jugada para anotar.'),
        'info'
      );
      return;
    }
    patchActiveTab((tab) => {
      const nextNags = { ...tab.nags };
      if (nextNags[ply] === sym) delete nextNags[ply];
      else nextNags[ply] = sym;
      return { ...tab, nags: nextNags };
    });
  };

  const updateCurrentComment = (text: string) => {
    const ply = activeTab().currentPly;
    patchActiveTab((tab) => {
      const nextComments = { ...tab.comments };
      if (text) nextComments[ply] = text;
      else delete nextComments[ply];
      return { ...tab, comments: nextComments };
    });
  };

  const updateCurrentShapes = (nextShapes: BoardUserShape[]) => {
    if (mistakeDrill() || activeSideline()) return;
    const ply = currentPly();
    patchActiveTab((tab) => {
      const nextMap = { ...tab.shapes };
      if (nextShapes.length > 0) {
        nextMap[ply] = nextShapes.map((s) =>
          s.dest ? { orig: s.orig, dest: s.dest, brush: s.brush } : { orig: s.orig, brush: s.brush }
        );
      } else {
        delete nextMap[ply];
      }
      return { ...tab, shapes: nextMap };
    });
  };

  const copyTextSafely = (text: string) => {
    try {
      void navigator.clipboard?.writeText(text)?.catch(() => {
        // Ignore denied clipboard permissions in restricted contexts
      });
    } catch {
      // Ignore synchronous clipboard errors
    }
  };

  const downloadPgn = () => {
    const tab = activeTab();
    const pgn = buildAnnotatedPgnWithShapes(tab, eco());
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName =
      tab.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'devandchess';
    a.download = `${safeName}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(tr('Downloaded .pgn with ECO, NAGs and notes.', 'Archivo .pgn descargado.'), 'ok');
  };

  const handlePgnFileChange = async (file: File) => {
    try {
      const text = await file.text();
      const baseTitle = file.name.replace(/\.pgn$/i, '');
      if (loadPositionOrPgn(text, baseTitle, { newTab: true })) {
        showToast(tr(`Loaded "${file.name}" into a new tab.`, `PGN "${file.name}" cargado.`), 'ok');
      }
    } catch {
      showToast(tr('Could not read .pgn file.', 'No se pudo leer el archivo .pgn.'), 'err');
    }
  };

  const saveGameLocally = async (): Promise<boolean> => {
    const tab = activeTab();
    if (tab.moves.length === 0) {
      showToast(tr('Play at least one move before saving.', 'Agrega al menos una jugada primero.'), 'info');
      return false;
    }
    const pgn = buildAnnotatedPgnWithShapes(tab, eco());
    const res = await api.post<{ id: string }>('/api/games', {
      source: 'local',
      white: formatPlayerDisplayName(profile()?.displayName, lang()),
      black: tr('Local Analysis', 'Análisis local'),
      event: tab.title,
      pgn,
    });
    patchActiveTab((prev) => ({ ...prev, activeGameId: res.id }));
    setLocalGamesVersion((v) => v + 1);
    showToast(tr('Game saved to your local library.', 'Partida guardada en tu biblioteca local.'), 'ok');
    return true;
  };

  const openLocalGame = async (hit: LocalPositionGameHit) => {
    const fallbackLabel = `${hit.white} - ${hit.black}${hit.date ? ` (${hit.date.slice(0, 4)})` : ''}`;
    try {
      const game = await api.get<GameRecord>(`/api/games/${encodeURIComponent(hit.gameId)}`);
      const title = `${game.white} - ${game.black}${game.date ? ` (${game.date.slice(0, 4)})` : ''}`;
      if (loadPositionOrPgn(game.pgn, title, { gameId: game.id, newTab: true, initialPly: hit.ply })) {
        showToast(tr(`Opened: ${title}`, `Abierta: ${title}`), 'ok');
      }
    } catch {
      showToast(tr(`Could not open ${fallbackLabel}.`, `No se pudo abrir ${fallbackLabel}.`), 'err');
    }
  };

  const openNotableGame = (g: ExplorerTopGame) => {
    const label = `${g.white.name} - ${g.black.name}${g.year ? ` (${g.year})` : ''}`;
    if (g.pgn) {
      loadPositionOrPgn(g.pgn, label, { newTab: true });
      showToast(tr(`Opened: ${label}`, `Abierta: ${label}`), 'ok');
      return;
    }
    openNewTab({
      title: label,
      baseFen: activeTab().baseFen,
      moves: [...activeTab().moves.slice(0, activeTab().currentPly)],
      currentPly: activeTab().currentPly,
    });
    showToast(tr(`Opened position from ${label}.`, `Posición de ${label} abierta.`), 'info');
  };

  const activeSfEval = createMemo(() => (sfEval()?.fen === currentFen() ? sfEval() : null));
  const activeLc0Eval = createMemo(() => (lc0Eval()?.fen === currentFen() ? lc0Eval() : null));
  const activeMaia = createMemo(() => (maiaPred()?.fen === currentFen() ? maiaPred() : null));

  const topSfLine = createMemo(() => activeSfEval()?.lines[0]);
  const topLc0Line = createMemo(() => activeLc0Eval()?.lines[0]);

  const arrows = createMemo<BoardArrow[]>(() => {
    const drill = mistakeDrill();
    if (drill && drill.status !== 'complete') {
      const target = drill.items[drill.index];
      if (!target) return [];
      const list: BoardArrow[] = [];
      if (drill.status === 'solved' || drill.status === 'revealed') {
        const best = target.bestMoveUci ?? '';
        if (best.length >= 4) {
          list.push({ from: best.slice(0, 2), to: best.slice(2, 4), brush: 'green' });
        }
      }
      return list;
    }

    const list: BoardArrow[] = [];
    if (showArrows() && engineEnabled()) {
      const sfBest = topSfLine()?.pvUci[0];
      if (sfBest && sfBest.length >= 4) {
        list.push({ from: sfBest.slice(0, 2), to: sfBest.slice(2, 4), brush: 'green' });
      }
      const lc0Best = topLc0Line()?.pvUci[0];
      if (lc0Best && lc0Best.length >= 4) {
        list.push({ from: lc0Best.slice(0, 2), to: lc0Best.slice(2, 4), brush: 'purple' });
      }
      const maiaBest = activeMaia()?.candidates[0]?.uci;
      if (maiaBest && maiaBest.length >= 4) {
        list.push({ from: maiaBest.slice(0, 2), to: maiaBest.slice(2, 4), brush: 'blue' });
      }
    }
    if (showThreat() && threat()?.available && threat()?.moveUci && threat()!.moveUci!.length >= 4) {
      const tUci = threat()!.moveUci!;
      list.push({ from: tUci.slice(0, 2), to: tUci.slice(2, 4), brush: 'red' });
    }
    const hov = hoveredEngineUci();
    if (hov && hov.length >= 4) {
      list.push({ from: hov.slice(0, 2), to: hov.slice(2, 4), brush: 'yellow' });
    }
    return list;
  });

  const highlightedSquares = createMemo<BoardHighlight[]>(() => {
    const drill = mistakeDrill();
    if (drill && drill.status !== 'complete' && drill.hintShown) {
      const best = drill.items[drill.index]?.bestMoveUci ?? '';
      if (best.length >= 2) {
        return [{ square: best.slice(0, 2), brush: 'blue' }];
      }
    }
    const ins = positionInsights();
    if (!ins) return [];
    const list: BoardHighlight[] = [];
    for (const h of ins.hangingSquares) {
      list.push({ square: h.square, brush: 'red' });
    }
    for (const c of ins.contestedSquares) {
      list.push({ square: c, brush: 'yellow' });
    }
    return list;
  });

  const openingName = () => {
    const op = eco();
    if (!op) return '';
    return lang() === 'es' ? op.nameEs || op.name : op.name;
  };

  return (
    <div class="dc-analysis-studio flex flex-col gap-2 xl:h-[calc(100dvh-62px)] xl:overflow-hidden">
      <input
        ref={pgnFileInputEl}
        type="file"
        accept=".pgn,.txt"
        class="hidden"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          if (f) void handlePgnFileChange(f);
          e.currentTarget.value = '';
        }}
      />

      {/* ==================== SINGLE UNIFIED 40PX WORKSPACE BAR (TABS + ACTIONS) ==================== */}
      <div class="dc-analysis-bar">
        <div class="dc-tab-strip" role="tablist" aria-label={tr('Analysis tabs', 'Pestañas de análisis')}>
          <For each={tabs()}>
            {(tab) => {
              const isActive = () => tab.id === currentTabId();
              return (
                <div
                  role="tab"
                  tabIndex={isActive() ? 0 : -1}
                  aria-selected={isActive() ? 'true' : 'false'}
                  data-active={isActive() ? 'true' : 'false'}
                  class="dc-tab group"
                  style={{ 'max-inline-size': tabs().length <= 2 ? 'min(320px, 46vw)' : '220px' }}
                  title={`${tab.title} (${tr('right-click: options · middle-click: close', 'clic derecho: opciones · clic central: cerrar')})`}
                  onClick={() => {
                    setSideline(null);
                    setMistakeDrill(null);
                    setActiveTabId(tab.id);
                  }}
                  onMouseDown={(e) => {
                    if (e.button === 1) e.preventDefault();
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      e.stopPropagation();
                      closeTab(tab.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSideline(null);
                      setMistakeDrill(null);
                      setActiveTabId(tab.id);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextTabId(tab.id);
                    setRenameOriginEl(e.currentTarget);
                    tabContextCtrl?.openAt(e.clientX, e.clientY);
                  }}
                >
                  <span class="min-w-0 flex-1 truncate">{tab.title}</span>
                  <Show when={tabs().length > 1 || isActive()}>
                    <button
                      type="button"
                      class={`dc-tab__close transition-[opacity,transform,background-color,color] duration-150 ease-out ${
                        isActive()
                          ? 'opacity-75 group-hover:opacity-100 hover:opacity-100'
                          : '[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 focus-visible:opacity-100 focus-visible:scale-100'
                      }`}
                      aria-label={`${tr('Close tab', 'Cerrar pestaña')} ${tab.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.id);
                      }}
                    >
                      <X class="h-3 w-3" aria-hidden="true" />
                    </button>
                  </Show>
                </div>
              );
            }}
          </For>

          <DuTooltip text={tr('New analysis tab', 'Nueva pestaña de análisis')}>
            {(hintId) => (
              <button
                type="button"
                {...({ interestfor: hintId } as Record<string, string>)}
                onClick={() =>
                  openNewTab({ title: tr(`Analysis ${tabs().length + 1}`, `Análisis ${tabs().length + 1}`) })
                }
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
                style={{ border: 'none', 'block-size': '26px', 'inline-size': '26px' }}
                aria-label={tr('New analysis tab', 'Nueva pestaña de análisis')}
              >
                <Plus class="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </DuTooltip>

          <Show when={eco()}>
            {(op) => (
              <span
                class="hidden lg:inline-flex items-center gap-1.5 ml-1.5 px-2 py-0.5 rounded-[6px] text-[11px] truncate max-w-[200px]"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                title={`${op().eco} · ${openingName()}`}
              >
                <strong
                  class="font-semibold shrink-0 tabular-nums"
                  style={{ color: 'var(--md-sys-color-primary)', 'font-family': 'var(--app-mono-font)' }}
                >
                  <DuSlotText text={op().eco} class="!flex-nowrap whitespace-nowrap" />
                </strong>
                <span class="truncate">{openingName()}</span>
              </span>
            )}
          </Show>
        </div>

        <Suspense
          fallback={<DuSkeletonReveal variant="bar" height="28px" class="dc-action-strip min-w-[240px]" />}
        >
          <LazyAnalysisToolbarActions
            onOpenImport={(el) => openImportModal(el)}
            onPickPgnFile={() => pgnFileInputEl?.click()}
            onNewStartingTab={() =>
              openNewTab({ title: tr(`Analysis ${tabs().length + 1}`, `Análisis ${tabs().length + 1}`) })
            }
            onOpenSetup={(el, empty) => openSetupModal(el, empty)}
            onCopyPgn={() => {
              copyTextSafely(buildAnnotatedPgnWithShapes(activeTab(), eco()));
              showToast(tr('PGN copied to clipboard.', 'PGN copiado al portapapeles.'), 'ok');
            }}
            onCopyFen={() => {
              copyTextSafely(currentFen());
              showToast(tr('FEN copied to clipboard.', 'FEN copiada al portapapeles.'), 'info');
            }}
            onDownloadPgn={downloadPgn}
            onOpenBoardStudio={(el) => openBoardStudioModal(el)}
            onSaveGame={saveGameLocally}
          />
        </Suspense>
      </div>

      <DuContextMenu
        ariaLabel={tr('Analysis tab options', 'Opciones de pestaña')}
        onReady={(ctrl) => {
          tabContextCtrl = ctrl;
        }}
        items={[
          {
            id: 'dup',
            label: tr('Duplicate tab', 'Duplicar pestaña'),
            icon: () => <CopyPlus class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              if (id) duplicateTab(id);
            },
          },
          {
            id: 'rename',
            label: tr('Rename tab', 'Renombrar pestaña'),
            icon: () => <Pencil class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              const found = tabs().find((tab) => tab.id === id);
              if (found) {
                setRenameTargetId(found.id);
                setRenameValue(found.title);
              }
            },
          },
          {
            id: 'copy-pgn',
            label: tr('Copy PGN', 'Copiar PGN'),
            icon: () => <Copy class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              const found = tabs().find((tab) => tab.id === id);
              if (found) {
                copyTextSafely(buildAnnotatedPgnWithShapes(found, null));
                showToast(tr(`Copied PGN for "${found.title}".`, `PGN de "${found.title}" copiado.`), 'ok');
              }
            },
          },
          {
            id: 'close',
            label: tr('Close tab', 'Cerrar pestaña'),
            danger: true,
            dividerBefore: true,
            icon: () => <Trash2 class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              if (id) closeTab(id);
            },
          },
        ]}
      />

      {/* ==================== MONUMENTAL BOARD (UP TO 660PX) + OPEN HAIRLINE STUDIO RAIL ==================== */}
      <div class="grid min-h-0 flex-1 grid-cols-1 gap-3.5 xl:grid-cols-[minmax(0,1fr)_430px] 2xl:grid-cols-[minmax(0,1fr)_460px]">
        <div class="flex flex-col items-center justify-center gap-2 xl:h-full xl:min-h-0">
          <div
            class="flex w-full items-stretch justify-center gap-2"
            style={{ 'max-width': 'min(100%, 686px, calc(100dvh - 136px))' }}
          >
            <Show when={showEvalBar() && !mistakeDrill()}>
              <EvalBar
                scoreCp={topSfLine()?.scoreCp ?? topLc0Line()?.scoreCp}
                scoreMate={topSfLine()?.scoreMate ?? topLc0Line()?.scoreMate}
                orientation={currentOrientation()}
              />
            </Show>
            <ChessboardSolid
              fen={currentFen()}
              orientation={currentOrientation()}
              lastMove={lastMove()}
              arrows={arrows()}
              highlightedSquares={highlightedSquares()}
              enableUserDraw={!mistakeDrill() && !activeSideline()}
              userShapes={mistakeDrill() || activeSideline() ? [] : currentPlyShapes()}
              onUserShapesChange={updateCurrentShapes}
              onMove={handleBoardMove}
              maxWidth={660}
            />
          </div>

          <Show when={positionInsights()}>
            {(ins) => (
              <div
                class="dc-view-enter flex w-full flex-wrap items-center gap-1.5 rounded-[9px] px-2.5 py-1.5 text-[11px]"
                style={{
                  'max-width': 'min(100%, 686px, calc(100dvh - 136px))',
                  background: 'var(--bg-surface)',
                  'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                }}
              >
                <Show when={ins().hangingSquares.length > 0}>
                  <DuBadge tone="danger" size="xs" dot mono>
                    {tr('Hanging:', 'Colgando:')}{' '}
                    {ins()
                      .hangingSquares.map((h) => h.square)
                      .join(', ')}
                  </DuBadge>
                </Show>
                <Show when={ins().contestedSquares.length > 0}>
                  <DuBadge tone="warning" size="xs" mono>
                    {tr('Tension:', 'Tensión:')} {ins().contestedSquares.slice(0, 4).join(', ')}
                  </DuBadge>
                </Show>
                <Show when={ins().passedPawns.length > 0}>
                  <DuBadge tone="neutral" size="xs" mono>
                    {tr('Passed:', 'Pasados:')}{' '}
                    {ins()
                      .passedPawns.map((p) => p.square)
                      .join(', ')}
                  </DuBadge>
                </Show>
                <Show when={ins().bishopPair.white || ins().bishopPair.black}>
                  <DuBadge tone="neutral" size="xs">
                    {tr('Bishop pair:', 'Pareja alfiles:')}{' '}
                    {[ins().bishopPair.white ? tr('W', 'B') : '', ins().bishopPair.black ? tr('B', 'N') : '']
                      .filter(Boolean)
                      .join('/')}
                  </DuBadge>
                </Show>
                <Show when={ins().openFiles.length > 0}>
                  <DuBadge tone="neutral" size="xs" mono>
                    {tr('Open files:', 'Columnas abiertas:')} {ins().openFiles.join(', ')}
                  </DuBadge>
                </Show>
                <Show
                  when={
                    ins().hangingSquares.length === 0 &&
                    ins().contestedSquares.length === 0 &&
                    ins().passedPawns.length === 0 &&
                    ins().openFiles.length === 0
                  }
                >
                  <span class="text-[var(--text-muted)]">
                    {tr(
                      'Balanced structure — no hanging pieces detected.',
                      'Estructura equilibrada — sin piezas colgando.'
                    )}
                  </span>
                </Show>
              </div>
            )}
          </Show>

          <div
            class="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-2 rounded-[10px] px-1.5 sm:px-2 py-1"
            style={{
              'max-width': 'min(100%, 686px, calc(100dvh - 136px))',
              background: 'var(--bg-surface)',
              'box-shadow': '0 0 0 1px var(--border-subtle) inset',
            }}
          >
            <div class="flex items-center justify-start gap-0.5">
              <DuTooltip text={tr('Start (Home)', 'Inicio (Home)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    disabled={currentPly() <= 0 && !activeSideline()}
                    onClick={() => selectMainlinePly(0)}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                    aria-label={tr('Go to start', 'Ir al inicio')}
                  >
                    <ChevronFirst class="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </DuTooltip>
              <DuTooltip text={tr('Previous move (←)', 'Jugada anterior (←)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    disabled={currentPly() <= 0 && !activeSideline()}
                    onClick={stepBackward}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                    aria-label={tr('Previous move', 'Jugada anterior')}
                  >
                    <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </DuTooltip>
              <DuTooltip text={tr('Next move (→)', 'Jugada siguiente (→)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    disabled={
                      activeSideline()
                        ? activeSideline()!.currentIdx >= activeSideline()!.moves.length
                        : currentPly() >= currentMoves().length
                    }
                    onClick={stepForward}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                    aria-label={tr('Next move', 'Jugada siguiente')}
                  >
                    <ChevronRight class="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </DuTooltip>
              <DuTooltip text={tr('End (End)', 'Final (End)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    disabled={!activeSideline() && currentPly() >= currentMoves().length}
                    onClick={() => selectMainlinePly(currentMoves().length)}
                    class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                    aria-label={tr('Go to end', 'Ir al final')}
                  >
                    <ChevronLast class="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </DuTooltip>
            </div>

            <DuTooltip
              text={tr(
                'Right-click drag on board to draw arrows & circles · Alt/Shift/Ctrl for colors',
                'Arrastra con clic derecho en el tablero para dibujar flechas · Alt/Shift/Ctrl cambia color'
              )}
            >
              {(hintId) => (
                <span
                  {...({ interestfor: hintId } as Record<string, string>)}
                  class="inline-flex min-w-[70px] items-center justify-center gap-1 text-[11.5px] text-[var(--text-secondary)] tabular-nums"
                  style={{ 'font-family': 'var(--app-mono-font)' }}
                >
                  <DuSlotText
                    text={activeSideline() ? tr('Line', 'Var.') : tr('Ply', 'Jug.')}
                    class={`!flex-nowrap whitespace-nowrap ${activeSideline() ? 'primary-text font-semibold' : ''}`}
                  />
                  <Show when={activeSideline()} fallback={`${currentPly()}/${currentMoves().length}`}>
                    {(sl) => `+${sl().currentIdx}/${sl().moves.length}`}
                  </Show>
                </span>
              )}
            </DuTooltip>

            <div class="flex items-center justify-end gap-1">
              <Show when={currentPlyShapes().length > 0 && !mistakeDrill() && !activeSideline()}>
                <DuTooltip
                  text={tr(
                    'Clear drawn arrows & circles on this move',
                    'Borrar flechas y círculos dibujados en esta jugada'
                  )}
                >
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      onClick={() => updateCurrentShapes([])}
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal !px-1.5"
                      aria-label={tr(
                        'Clear drawn arrows and highlights',
                        'Borrar flechas y casillas dibujadas'
                      )}
                    >
                      <Eraser class="h-3.5 w-3.5" aria-hidden="true" />
                      <span class="text-[11px] tabular-nums">{currentPlyShapes().length}</span>
                    </button>
                  )}
                </DuTooltip>
              </Show>
              <DuTooltip text={tr('Practice vs Engine from here (P)', 'Practicar vs motor desde aquí (P)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={launchPlayFromHere}
                    class="dc-tool-btn dc-tool-btn--compact !w-7 !px-0 sm:!w-auto sm:!px-2"
                    aria-label={tr('Practice from this position', 'Practicar desde esta posición')}
                  >
                    <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                    <span class="hidden sm:inline">{tr('Play', 'Jugar')}</span>
                  </button>
                )}
              </DuTooltip>
              <DuTooltip
                text={
                  focusMode()
                    ? tr('Exit focus mode (Z / Esc)', 'Salir de modo enfoque (Z / Esc)')
                    : tr('Focus / Zen Mode (Z)', 'Modo Enfoque / Zen (Z)')
                }
              >
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={toggleFocusMode}
                    aria-pressed={focusMode() ? 'true' : 'false'}
                    class={`dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon hidden sm:inline-flex ${
                      focusMode() ? 'dc-tool-btn--tonal primary-text' : ''
                    }`}
                    aria-label={tr('Toggle focus mode', 'Activar o salir de modo enfoque')}
                  >
                    <Show when={focusMode()} fallback={<Maximize2 class="h-3.5 w-3.5" aria-hidden="true" />}>
                      <Minimize2 class="h-3.5 w-3.5" aria-hidden="true" />
                    </Show>
                  </button>
                )}
              </DuTooltip>
              <DuTooltip text={tr('Flip board (F)', 'Voltear tablero (F)')}>
                {(hintId) => (
                  <button
                    type="button"
                    {...({ interestfor: hintId } as Record<string, string>)}
                    onClick={() =>
                      patchActiveTab((tab) => ({
                        ...tab,
                        orientation: tab.orientation === 'white' ? 'black' : 'white',
                      }))
                    }
                    class="dc-tool-btn dc-tool-btn--compact !w-7 !px-0 sm:!w-auto sm:!px-2"
                    aria-label={tr('Flip board', 'Voltear tablero')}
                  >
                    <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                    <span class="hidden sm:inline">{tr('Flip', 'Voltear')}</span>
                  </button>
                )}
              </DuTooltip>
            </div>
          </div>
        </div>

        {/* RIGHT STUDIO RAIL — Code-split Engine + Moves/Review/Coach + Explorer + NAGs */}
        <div class="space-y-2.5 xl:h-full xl:min-h-0 xl:overflow-y-auto xl:pr-0.5">
          {/* 1. LAZY UNIFIED TRIPLE-ENGINE PANEL */}
          <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} height="220px" />}>
            <LazyAnalysisEnginePanel
              engineMode={engineMode()}
              onEngineModeChange={setEngineMode}
              engineEnabled={engineEnabled() && !mistakeDrill()}
              onEngineEnabledChange={setEngineEnabled}
              sfDepth={sfDepth()}
              onSfDepthChange={setSfDepth}
              multiPv={multiPv()}
              onMultiPvChange={setMultiPv}
              lc0Nodes={lc0Nodes()}
              onLc0NodesChange={setLc0Nodes}
              maiaElo={maiaElo()}
              onMaiaEloChange={setMaiaElo}
              showLines={showLines()}
              onToggleLines={() => setShowLines((v) => !v)}
              showArrows={showArrows()}
              onToggleArrows={() => setShowArrows((v) => !v)}
              showEvalBar={showEvalBar()}
              onToggleEvalBar={() => setShowEvalBar((v) => !v)}
              showThreat={showThreat()}
              onToggleThreat={() => setShowThreat((v) => !v)}
              threat={threat()}
              showHeatmap={showHeatmap()}
              onToggleHeatmap={() => setShowHeatmap((v) => !v)}
              sfEval={activeSfEval()}
              lc0Eval={activeLc0Eval()}
              lc0Detail={lc0Detail()}
              maiaPred={activeMaia()}
              notation={notation()}
              onPlayUci={handleBoardMove}
              onHoverUci={setHoveredEngineUci}
            />
          </Suspense>

          {/* 2. ALIGNED MOVES / LAZY REPORT / LAZY COACH */}
          <section class="content-box surface-container-low gap-6" style={{ padding: '10px 14px' }}>
            <div class="flex flex-wrap items-center justify-between gap-1.5">
              <DuPrettyTabs
                size="sm"
                ariaLabel={tr('Game views', 'Vistas de partida')}
                value={rightTab()}
                onChange={setRightTab}
                options={[
                  { id: 'moves', label: tr('Moves', 'Jugadas'), badge: currentMoves().length },
                  { id: 'report', label: tr('Report', 'Reporte') },
                  {
                    id: 'coach',
                    label: tr('Coach', 'Coach'),
                    icon: () => <MessageSquareText class="h-3.5 w-3.5" />,
                  },
                ]}
              />

              <Show when={rightTab() === 'report' && !mistakeDrill()}>
                <DuAsyncButton
                  compact
                  label={tr('Review', 'Revisar')}
                  loadingLabel={tr('Analyzing…', 'Analizando…')}
                  successLabel={tr('Done', 'Listo')}
                  disabled={reviewing() || currentMoves().length === 0}
                  onAction={() => runGameReview()}
                  class="style-7 slim rounded primary-container on-primary-container-text shrink-0 whitespace-nowrap [min-inline-size:74px] !h-[30px] !px-2.5 !text-[12px]"
                />
              </Show>
            </div>

            <Show when={rightTab() === 'moves'}>
              {/* Non-destructive Sideline / Variation Branch Bar (En Croissant / Lichess) */}
              <Show when={activeSideline()}>
                {(sl) => (
                  <div
                    class="rounded-[8px] px-2.5 py-1.5 space-y-1.5"
                    style={{
                      background: 'var(--dc-active-soft)',
                      'box-shadow': '0 0 0 1px var(--dc-active-border) inset',
                    }}
                  >
                    <div class="flex flex-wrap items-center justify-between gap-1.5">
                      <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-primary)]">
                        <GitBranch class="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>
                          {tr(`Sideline from ply ${sl().branchPly}`, `Variante desde jug. ${sl().branchPly}`)}
                        </span>
                      </span>
                      <div class="flex items-center gap-1">
                        <DuTooltip
                          text={tr('Promote variation to mainline', 'Promover variante a línea principal')}
                        >
                          {(hintId) => (
                            <button
                              type="button"
                              {...({ interestfor: hintId } as Record<string, string>)}
                              onClick={promoteSidelineToMainline}
                              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                              style={{ 'block-size': '22px', padding: '0 7px', 'font-size': '11px' }}
                            >
                              <ArrowUpRight class="h-3 w-3" aria-hidden="true" />
                              <span>{tr('Promote', 'Promover')}</span>
                            </button>
                          )}
                        </DuTooltip>
                        <DuTooltip
                          text={tr(
                            'Discard variation and return to mainline',
                            'Descartar variante y volver a la principal'
                          )}
                        >
                          {(hintId) => (
                            <button
                              type="button"
                              {...({ interestfor: hintId } as Record<string, string>)}
                              onClick={() => setSideline(null)}
                              class="dc-tool-btn dc-tool-btn--compact"
                              style={{ 'block-size': '22px', padding: '0 7px', 'font-size': '11px' }}
                            >
                              {tr('Mainline', 'Principal')}
                            </button>
                          )}
                        </DuTooltip>
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1">
                      <For each={sl().moves}>
                        {(mv, idx) => (
                          <button
                            type="button"
                            onClick={() => setSideline({ ...sl(), currentIdx: idx() + 1 })}
                            class={`rounded-[5px] px-1.5 py-0.5 text-[11.5px] transition-colors ${
                              sl().currentIdx === idx() + 1
                                ? 'bg-[var(--dc-active-bg)] font-semibold text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                            style={{
                              border: 'none',
                              cursor: 'pointer',
                              'font-family': 'var(--app-mono-font)',
                            }}
                          >
                            {formatSan(mv.san, notation())}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                )}
              </Show>

              <div
                ref={moveListEl}
                class="block max-h-40 overflow-y-auto pt-1.5"
                style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
              >
                <Show
                  when={moveRows().length > 0}
                  fallback={
                    <p class="px-1 py-2 body-small outline-text" style={{ margin: 0 }}>
                      {tr(
                        'Play on the board, pick a move from Explorer, or import a PGN.',
                        'Mueve piezas en el tablero, elige una jugada en Explorador o importa un PGN.'
                      )}
                    </p>
                  }
                >
                  <div class="space-y-0.5">
                    <Index each={moveRows()}>
                      {(row) => (
                        <div class="grid grid-cols-[34px_1fr_1fr] items-center gap-1 rounded-[6px] even:bg-[var(--dc-row-hover)]/50">
                          <span
                            class="pr-1.5 text-right text-[11px] outline-text tabular-nums select-none"
                            style={{ 'font-family': 'var(--app-mono-font)' }}
                          >
                            {row().moveNumber}.
                          </span>
                          <div class="min-w-0">
                            <AnalysisMoveCell
                              move={row().white}
                              idx={row().whiteIdx}
                              isPlyActive={isPlyActive}
                              review={activeReview()}
                              nags={currentNags()}
                              comments={currentComments()}
                              shapes={currentShapes()}
                              notation={notation()}
                              onSelectPly={selectMainlinePly}
                            />
                          </div>
                          <div class="min-w-0">
                            <AnalysisMoveCell
                              move={row().black}
                              idx={row().blackIdx}
                              isPlyActive={isPlyActive}
                              review={activeReview()}
                              nags={currentNags()}
                              comments={currentComments()}
                              shapes={currentShapes()}
                              notation={notation()}
                              onSelectPly={selectMainlinePly}
                            />
                          </div>
                        </div>
                      )}
                    </Index>
                  </div>
                </Show>
              </div>
            </Show>

            <Show when={rightTab() === 'report'}>
              <Suspense fallback={<DuSkeletonReveal variant="card" rows={3} height="104px" />}>
                <LazyAnalysisReviewPanel
                  review={activeReview()}
                  currentPly={currentPly()}
                  activeGameId={currentActiveGameId()}
                  notation={notation()}
                  onSelectPly={selectMainlinePly}
                  mistakeDrill={mistakeDrill()}
                  onStartMistakeDrill={startMistakeDrill}
                  onExitMistakeDrill={() => setMistakeDrill(null)}
                  onNextMistake={advanceMistakeDrill}
                  onRequestMistakeHint={() =>
                    setMistakeDrill((prev) => (prev ? { ...prev, hintShown: true } : null))
                  }
                  onRevealMistakeAnswer={() =>
                    setMistakeDrill((prev) => (prev ? { ...prev, status: 'revealed' } : null))
                  }
                />
              </Suspense>
            </Show>

            <Show when={rightTab() === 'coach'}>
              <Suspense fallback={<DuSkeletonReveal variant="card" rows={3} height="104px" />}>
                <LazyAnalysisCoachPanel
                  fenBefore={currentPly() > 0 ? prevFen() : currentFen()}
                  fenAfter={currentFen()}
                  ply={currentPly()}
                  moved={currentPly() > 0 ? currentMoves()[currentPly() - 1] : undefined}
                  reviewed={currentPly() > 0 ? activeReview()?.moves[currentPly() - 1] : undefined}
                  sfEval={activeSfEval()}
                  lc0Eval={activeLc0Eval()}
                  maiaPred={activeMaia()}
                  notation={notation()}
                />
              </Suspense>
            </Show>
          </section>

          {/* 3. LAZY OPENING EXPLORER (hidden while solving Mistake Drill to avoid spoilers) */}
          <Show when={!mistakeDrill() || mistakeDrill()?.status === 'complete'}>
            <Suspense fallback={<DuSkeletonReveal variant="card" rows={4} height="148px" />}>
              <LazyAnalysisExplorerPanel
                fen={currentFen()}
                notation={notation()}
                onPlaySan={playSanMove}
                onOpenNotableGame={openNotableGame}
                onOpenLocalGame={(hit) => void openLocalGame(hit)}
                localCacheVersion={localGamesVersion()}
                onHoverUci={setHoveredEngineUci}
              />
            </Suspense>
          </Show>

          {/* 4. LAZY NAG ANNOTATIONS & MOVE COMMENT */}
          <Suspense fallback={<DuSkeletonReveal variant="bar" height="76px" />}>
            <LazyAnalysisAnnotationPanel
              currentNag={currentNag()}
              currentComment={currentComment()}
              onToggleNag={toggleNag}
              onUpdateComment={updateCurrentComment}
              onResetTab={() => {
                const id = activeTab().id;
                setSideline(null);
                setMistakeDrill(null);
                patchActiveTab((tab) => ({
                  ...tab,
                  baseFen: START_FEN,
                  moves: [],
                  currentPly: 0,
                  activeGameId: undefined,
                  nags: {},
                  comments: {},
                  shapes: {},
                }));
                setReviewMap((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
                showToast(tr('Tab reset to starting position.', 'Pestaña reiniciada.'), 'info');
              }}
            />
          </Suspense>
        </div>
      </div>

      {/* Lazy Modals — zero parse cost until opened */}
      <Show when={importMounted()}>
        <Suspense fallback={null}>
          <LazyAnalysisImportModal
            open={importOpen()}
            originEl={importOriginEl()}
            value={importText()}
            onInput={setImportText}
            onClose={() => setImportOpen(false)}
            onPickFile={() => pgnFileInputEl?.click()}
            onSubmit={() => {
              const ok = loadPositionOrPgn(importText(), tr('Imported PGN / FEN', 'PGN / FEN importado'), {
                newTab: true,
              });
              if (ok) {
                setImportOpen(false);
                setImportText('');
              }
              return ok;
            }}
          />
        </Suspense>
      </Show>

      <Show when={setupMounted()}>
        <Suspense fallback={null}>
          <LazyBoardSetupModal
            open={setupOpen()}
            initialFen={currentFen()}
            startEmpty={setupStartEmpty()}
            originEl={setupOriginEl()}
            onClose={() => setSetupOpen(false)}
            onApply={(fen) => {
              patchActiveTab((tab) => ({
                ...tab,
                baseFen: fen,
                moves: [],
                currentPly: 0,
                activeGameId: undefined,
                nags: {},
                comments: {},
                shapes: {},
              }));
              showToast(tr('Custom position applied.', 'Posición personalizada aplicada.'), 'ok');
            }}
          />
        </Suspense>
      </Show>

      <Show when={boardStudioMounted()}>
        <Suspense fallback={null}>
          <LazyAnalysisBoardStudioModal
            open={boardStudioOpen()}
            originEl={boardStudioOriginEl()}
            onClose={() => setBoardStudioOpen(false)}
          />
        </Suspense>
      </Show>

      <Show when={Boolean(renameTargetId())}>
        <Suspense fallback={null}>
          <LazyAnalysisRenameModal
            open={Boolean(renameTargetId())}
            originEl={renameOriginEl()}
            value={renameValue()}
            onInput={setRenameValue}
            onClose={() => setRenameTargetId(null)}
            onSave={() => {
              const id = renameTargetId();
              if (id) {
                const nextName = renameValue().trim() || tr('Analysis', 'Análisis');
                setTabs((prev) => prev.map((tab) => (tab.id === id ? { ...tab, title: nextName } : tab)));
              }
              setRenameTargetId(null);
            }}
          />
        </Suspense>
      </Show>
    </div>
  );
}
