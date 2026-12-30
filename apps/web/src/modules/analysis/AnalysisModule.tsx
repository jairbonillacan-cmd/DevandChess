import {
  type EcoOpening,
  type EngineEvaluation,
  type ExplorerTopGame,
  formatSan,
  type GameReviewReport,
  type MaiaPrediction,
  MOVE_CLASS_META,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  FlipVertical2,
  MessageSquareText,
  Pencil,
  Plus,
  Trash2,
  X,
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
import { EvalBar } from '../../components/board/EvalBar';
import {
  DuAsyncButton,
  DuContextMenu,
  type DuContextMenuController,
  DuPrettyTabs,
} from '../../components/devand/DevandPrimitives';
import { api, getCachedEco, isAbortError, lookupEcoCached } from '../../lib/api';
import { engineWs } from '../../lib/engineWs';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import {
  boardPrefs,
  consumeAnalysisTransfer,
  profile,
  refreshActiveAnalysisSnapshot,
  showToast,
  syncActiveAnalysisSnapshot,
} from '../../store/appStore';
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

export function AnalysisModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  const initialTabs = loadStoredTabs(tr('Analysis 1', 'Análisis 1'));
  const [tabs, setTabs] = createSignal<AnalysisTab[]>(initialTabs.tabs);
  const [activeTabId, setActiveTabId] = createSignal<string>(initialTabs.activeId);

  const activeTab = createMemo<AnalysisTab>(
    () => tabs().find((tab) => tab.id === activeTabId()) ?? tabs()[0]
  );

  createEffect(() => {
    const payload = { tabs: tabs(), activeId: activeTabId() };
    try {
      localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(payload));
      refreshActiveAnalysisSnapshot();
    } catch {
      // ignore storage quota
    }
  });

  const patchActiveTab = (updater: (prev: AnalysisTab) => AnalysisTab) => {
    const id = activeTab().id;
    setTabs((prev) => prev.map((tab) => (tab.id === id ? updater(tab) : tab)));
  };

  let tabContextCtrl: DuContextMenuController | null = null;
  let moveListEl: HTMLDivElement | undefined;
  let pgnFileInputEl: HTMLInputElement | undefined;

  const [contextTabId, setContextTabId] = createSignal<string | null>(null);
  const [renameTargetId, setRenameTargetId] = createSignal<string | null>(null);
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

  const currentFen = createMemo(() => {
    const tab = activeTab();
    if (tab.currentPly === 0) return tab.baseFen;
    return tab.moves[tab.currentPly - 1]?.fen ?? tab.baseFen;
  });

  const prevFen = createMemo(() => {
    const tab = activeTab();
    if (tab.currentPly <= 1) return tab.baseFen;
    return tab.moves[tab.currentPly - 2]?.fen ?? tab.baseFen;
  });

  const lastMove = createMemo<[string, string] | null>(() => {
    const tab = activeTab();
    if (tab.currentPly === 0) return null;
    const m = tab.moves[tab.currentPly - 1];
    return m ? [m.from, m.to] : null;
  });

  const activeReview = createMemo(() => reviewMap()[activeTab().id] ?? null);
  const currentNag = createMemo<NagSymbol | undefined>(() => activeTab().nags[activeTab().currentPly]);
  const currentComment = createMemo<string>(() => activeTab().comments[activeTab().currentPly] ?? '');

  const moveRows = createMemo<MovePairRow[]>(() => {
    const tab = activeTab();
    const list = tab.moves;
    if (list.length === 0) return [];
    const startParts = tab.baseFen.split(' ');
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
    const ply = activeTab().currentPly;
    if (!moveListEl || ply <= 0) return;
    requestAnimationFrame(() => {
      const btn = moveListEl?.querySelector<HTMLElement>(`[data-ply="${ply}"]`);
      btn?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  });

  const openNewTab = (opts?: {
    title?: string;
    baseFen?: string;
    moves?: MoveEntry[];
    currentPly?: number;
    activeGameId?: string;
    nags?: Record<number, NagSymbol>;
    comments?: Record<number, string>;
  }) => {
    const idx = tabs().length + 1;
    const tab: AnalysisTab = {
      id: makeTabId(),
      title: opts?.title || tr(`Analysis ${idx}`, `Análisis ${idx}`),
      baseFen: opts?.baseFen || START_FEN,
      moves: opts?.moves ?? [],
      currentPly: opts?.currentPly ?? opts?.moves?.length ?? 0,
      orientation: 'white',
      activeGameId: opts?.activeGameId,
      nags: opts?.nags ?? {},
      comments: opts?.comments ?? {},
      createdAt: Date.now(),
    };
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    return tab;
  };

  const closeTab = (id: string) => {
    const list = tabs();
    if (list.length <= 1) {
      const fresh = createEmptyTab(tr('Analysis 1', 'Análisis 1'));
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      return;
    }
    const idx = list.findIndex((tab) => tab.id === id);
    const remaining = list.filter((tab) => tab.id !== id);
    setTabs(remaining);
    if (activeTabId() === id) {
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
    });
    showToast(tr('Tab duplicated.', 'Pestaña duplicada.'), 'info');
  };

  const loadPositionOrPgn = (
    text: string,
    title = tr('Imported Game', 'Partida importada'),
    opts?: { gameId?: string; newTab?: boolean }
  ) => {
    const parsed = parsePgnOrFenToTabData(text, title);
    if (!parsed) {
      showToast(tr('Could not parse the PGN or FEN.', 'No se pudo leer el PGN o FEN.'), 'err');
      return false;
    }
    const cur = activeTab();
    const shouldReuseCurrent =
      !opts?.newTab || (cur.moves.length === 0 && cur.baseFen === START_FEN && !cur.activeGameId);

    if (shouldReuseCurrent) {
      patchActiveTab((prev) => ({
        ...prev,
        title: parsed.title,
        baseFen: parsed.baseFen,
        moves: parsed.moves,
        currentPly: parsed.moves.length,
        activeGameId: opts?.gameId,
        nags: parsed.nags,
        comments: parsed.comments,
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
        currentPly: parsed.moves.length,
        activeGameId: opts?.gameId,
        nags: parsed.nags,
        comments: parsed.comments,
      });
    }
    return true;
  };

  const runGameReview = async (customPgn?: string, customGameId?: string): Promise<boolean> => {
    const tab = activeTab();
    const pgn = customPgn ?? buildAnnotatedPgn(tab, eco());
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
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        patchActiveTab((tab) => ({ ...tab, currentPly: Math.max(0, tab.currentPly - 1) }));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        patchActiveTab((tab) => ({ ...tab, currentPly: Math.min(tab.moves.length, tab.currentPly + 1) }));
      } else if (e.key === 'Home') {
        patchActiveTab((tab) => ({ ...tab, currentPly: 0 }));
      } else if (e.key === 'End') {
        patchActiveTab((tab) => ({ ...tab, currentPly: tab.moves.length }));
      } else if (e.key.toLowerCase() === 'f') {
        patchActiveTab((tab) => ({ ...tab, orientation: tab.orientation === 'white' ? 'black' : 'white' }));
      } else if (e.key === ' ') {
        e.preventDefault();
        setEngineEnabled((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);

    onCleanup(() => {
      window.removeEventListener('keydown', onKey);
      engineWs.stop('all');
      unsubEval();
      unsubMaia();
      unsubStatus();
      unsubErr();
    });
  });

  createEffect(() => {
    const fen = currentFen();
    const enabled = engineEnabled();
    const mode = engineMode();
    const mpv = multiPv();
    const depth = sfDepth();
    const nodes = lc0Nodes();
    const elo = maiaElo();
    const tab = activeTab();
    const priorMoves =
      tab.baseFen === START_FEN ? tab.moves.slice(0, tab.currentPly).map((m) => m.uci) : undefined;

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
    const tabId = activeTab().id;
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

  const handleBoardMove = (from: string, to: string, promotion?: string) => {
    const chess = new Chess(currentFen());
    const move = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!move) return;

    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    playChessSound(
      chess.inCheck() ? 'check' : move.captured ? 'capture' : move.san.startsWith('O-O') ? 'castle' : 'move',
      soundOn()
    );

    patchActiveTab((tab) => {
      const kept = tab.moves.slice(0, tab.currentPly);
      const nextPly = kept.length + 1;
      const nextList: MoveEntry[] = [
        ...kept,
        { ply: nextPly, san: move.san, uci, fen: chess.fen(), from: move.from, to: move.to },
      ];
      const nextNags: Record<number, NagSymbol> = {};
      const nextComments: Record<number, string> = {};
      for (const [k, v] of Object.entries(tab.nags)) {
        if (Number(k) <= kept.length) nextNags[Number(k)] = v;
      }
      for (const [k, v] of Object.entries(tab.comments)) {
        if (Number(k) <= kept.length) nextComments[Number(k)] = v;
      }
      return {
        ...tab,
        moves: nextList,
        currentPly: nextList.length,
        nags: nextNags,
        comments: nextComments,
      };
    });
  };

  const playSanMove = (san: string) => {
    const chess = new Chess(currentFen());
    const mv = chess.move(san);
    if (!mv) return;
    handleBoardMove(mv.from, mv.to, mv.promotion);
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

  const downloadPgn = () => {
    const tab = activeTab();
    const pgn = buildAnnotatedPgn(tab, eco());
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
    const pgn = buildAnnotatedPgn(tab, eco());
    const res = await api.post<{ id: string }>('/api/games', {
      source: 'local',
      white: profile()?.displayName || tr('White', 'Blancas'),
      black: tr('Local Analysis', 'Análisis local'),
      event: tab.title,
      pgn,
    });
    patchActiveTab((prev) => ({ ...prev, activeGameId: res.id }));
    showToast(tr('Game saved to your local library.', 'Partida guardada en tu biblioteca local.'), 'ok');
    return true;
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
    if (!showArrows() || !engineEnabled()) return [];
    const list: BoardArrow[] = [];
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
    return list;
  });

  const openingName = () => {
    const op = eco();
    if (!op) return '';
    return lang() === 'es' ? op.nameEs || op.name : op.name;
  };

  const renderMoveCell = (move: MoveEntry | undefined, idx: number | undefined) => {
    if (!move || idx === undefined) return <span class="block" />;
    const revMove = () => activeReview()?.moves[idx];
    const isActive = () => activeTab().currentPly === move.ply;
    const userNag = () => activeTab().nags[move.ply];
    const hasComment = () => Boolean(activeTab().comments[move.ply]?.trim());
    const meta = () => {
      const rm = revMove();
      return rm ? MOVE_CLASS_META[rm.classification] : null;
    };
    const showAutoSymbol = () => {
      if (userNag()) return false;
      const c = revMove()?.classification;
      return c === 'blunder' || c === 'mistake' || c === 'inaccuracy' || c === 'brilliant';
    };

    return (
      <button
        type="button"
        data-ply={move.ply}
        onClick={() => patchActiveTab((tab) => ({ ...tab, currentPly: move.ply }))}
        class={`flex w-full items-center justify-between gap-1 rounded-[6px] px-2 py-1 text-left text-[12.5px] transition-colors ${
          isActive()
            ? 'font-semibold text-[var(--text-primary)]'
            : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        style={{
          border: 'none',
          cursor: 'pointer',
          background: isActive() ? 'var(--dc-active-bg)' : undefined,
        }}
      >
        <span class="truncate">
          {formatSan(move.san, notation())}
          <Show when={userNag()}>
            {(nag) => (
              <span class="ml-1 font-bold" style={{ color: NAG_COLOR_MAP[nag()] }}>
                {nag()}
              </span>
            )}
          </Show>
          <Show when={showAutoSymbol() && meta()}>
            {(mt) => (
              <span class="ml-1 font-bold" style={{ color: mt().color }}>
                {mt().symbol}
              </span>
            )}
          </Show>
        </span>
        <Show when={hasComment()}>
          <span
            class="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: 'var(--md-sys-color-primary)' }}
            title={activeTab().comments[move.ply]}
          />
        </Show>
      </button>
    );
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
              const isActive = () => tab.id === activeTab().id;
              return (
                <div
                  role="tab"
                  tabIndex={isActive() ? 0 : -1}
                  aria-selected={isActive() ? 'true' : 'false'}
                  data-active={isActive() ? 'true' : 'false'}
                  class="dc-tab"
                  title={`${tab.title} (${tr('right-click for options', 'clic derecho para opciones')})`}
                  onClick={() => setActiveTabId(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveTabId(tab.id);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextTabId(tab.id);
                    tabContextCtrl?.openAt(e.clientX, e.clientY);
                  }}
                >
                  <span class="min-w-0 flex-1 truncate">{tab.title}</span>
                  <Show when={tabs().length > 1 || isActive()}>
                    <button
                      type="button"
                      class="dc-tab__close"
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

          <button
            type="button"
            onClick={() =>
              openNewTab({ title: tr(`Analysis ${tabs().length + 1}`, `Análisis ${tabs().length + 1}`) })
            }
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
            style={{ border: 'none', 'block-size': '26px', 'inline-size': '26px' }}
            title={tr('New analysis tab', 'Nueva pestaña de análisis')}
            aria-label={tr('New analysis tab', 'Nueva pestaña de análisis')}
          >
            <Plus class="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <Show when={eco()}>
            {(op) => (
              <span
                class="hidden lg:inline-flex items-center gap-1.5 ml-1.5 px-2 py-0.5 rounded-[6px] text-[11px] truncate max-w-[190px]"
                style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                title={`${op().eco} · ${openingName()}`}
              >
                <strong
                  class="font-semibold shrink-0 tabular-nums"
                  style={{ color: 'var(--md-sys-color-primary)', 'font-family': 'var(--app-mono-font)' }}
                >
                  {op().eco}
                </strong>
                <span class="truncate">{openingName()}</span>
              </span>
            )}
          </Show>
        </div>

        <Suspense fallback={<div class="dc-action-strip h-[28px] min-w-[240px]" aria-hidden="true" />}>
          <LazyAnalysisToolbarActions
            onOpenImport={(el) => openImportModal(el)}
            onPickPgnFile={() => pgnFileInputEl?.click()}
            onNewStartingTab={() =>
              openNewTab({ title: tr(`Analysis ${tabs().length + 1}`, `Análisis ${tabs().length + 1}`) })
            }
            onOpenSetup={(el, empty) => openSetupModal(el, empty)}
            onCopyPgn={() => {
              void navigator.clipboard?.writeText(buildAnnotatedPgn(activeTab(), eco()));
              showToast(tr('PGN copied to clipboard.', 'PGN copiado al portapapeles.'), 'ok');
            }}
            onCopyFen={() => {
              void navigator.clipboard?.writeText(currentFen());
              showToast(tr('FEN copied to clipboard.', 'FEN copiada al portapapeles.'), 'info');
            }}
            onDownloadPgn={downloadPgn}
            onFlipBoard={() =>
              patchActiveTab((tab) => ({
                ...tab,
                orientation: tab.orientation === 'white' ? 'black' : 'white',
              }))
            }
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
                void navigator.clipboard?.writeText(buildAnnotatedPgn(found, null));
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
            <Show when={showEvalBar()}>
              <EvalBar
                scoreCp={topSfLine()?.scoreCp ?? topLc0Line()?.scoreCp}
                scoreMate={topSfLine()?.scoreMate ?? topLc0Line()?.scoreMate}
                orientation={activeTab().orientation}
              />
            </Show>
            <ChessboardSolid
              fen={currentFen()}
              orientation={activeTab().orientation}
              lastMove={lastMove()}
              arrows={arrows()}
              onMove={handleBoardMove}
              maxWidth={660}
            />
          </div>

          <div
            class="flex w-full items-center justify-between gap-2 rounded-[10px] px-2 py-1"
            style={{
              'max-width': 'min(100%, 686px, calc(100dvh - 136px))',
              background: 'var(--bg-surface)',
              'box-shadow': '0 0 0 1px var(--border-subtle) inset',
            }}
          >
            <div class="flex items-center gap-0.5">
              <button
                type="button"
                disabled={activeTab().currentPly <= 0}
                onClick={() => patchActiveTab((tab) => ({ ...tab, currentPly: 0 }))}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                title={tr('Start (Home)', 'Inicio (Home)')}
                aria-label={tr('Go to start', 'Ir al inicio')}
              >
                <ChevronFirst class="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={activeTab().currentPly <= 0}
                onClick={() =>
                  patchActiveTab((tab) => ({ ...tab, currentPly: Math.max(0, tab.currentPly - 1) }))
                }
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                title={tr('Previous (←)', 'Anterior (←)')}
                aria-label={tr('Previous move', 'Jugada anterior')}
              >
                <ChevronLeft class="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={activeTab().currentPly >= activeTab().moves.length}
                onClick={() =>
                  patchActiveTab((tab) => ({
                    ...tab,
                    currentPly: Math.min(tab.moves.length, tab.currentPly + 1),
                  }))
                }
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                title={tr('Next (→)', 'Siguiente (→)')}
                aria-label={tr('Next move', 'Jugada siguiente')}
              >
                <ChevronRight class="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={activeTab().currentPly >= activeTab().moves.length}
                onClick={() => patchActiveTab((tab) => ({ ...tab, currentPly: tab.moves.length }))}
                class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon disabled:opacity-35"
                title={tr('End (End)', 'Final (End)')}
                aria-label={tr('Go to end', 'Ir al final')}
              >
                <ChevronLast class="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <span
              class="text-[11.5px] text-[var(--text-secondary)] tabular-nums"
              style={{ 'font-family': 'var(--app-mono-font)' }}
            >
              {tr('Ply', 'Jug.')} {activeTab().currentPly}/{activeTab().moves.length}
            </span>

            <button
              type="button"
              onClick={() =>
                patchActiveTab((tab) => ({
                  ...tab,
                  orientation: tab.orientation === 'white' ? 'black' : 'white',
                }))
              }
              class="dc-tool-btn dc-tool-btn--compact"
              title={tr('Flip board (F)', 'Voltear tablero (F)')}
              aria-label={tr('Flip board', 'Voltear tablero')}
            >
              <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
              <span class="hidden sm:inline">{tr('Flip', 'Voltear')}</span>
            </button>
          </div>
        </div>

        {/* RIGHT STUDIO RAIL — Code-split Engine + Moves/Review/Coach + Explorer + NAGs */}
        <div class="space-y-2.5 xl:h-full xl:min-h-0 xl:overflow-y-auto xl:pr-0.5">
          {/* 1. LAZY UNIFIED TRIPLE-ENGINE PANEL */}
          <Suspense
            fallback={<div class="h-56 rounded-xl surface-container-low opacity-60" aria-busy="true" />}
          >
            <LazyAnalysisEnginePanel
              engineMode={engineMode()}
              onEngineModeChange={setEngineMode}
              engineEnabled={engineEnabled()}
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
              sfEval={activeSfEval()}
              lc0Eval={activeLc0Eval()}
              lc0Detail={lc0Detail()}
              maiaPred={activeMaia()}
              notation={notation()}
              onPlayUci={handleBoardMove}
            />
          </Suspense>

          {/* 2. ALIGNED MOVES / LAZY REPORT / LAZY COACH */}
          <section class="content-box surface-container-low gap-8" style={{ padding: '12px 14px' }}>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <DuPrettyTabs
                size="sm"
                ariaLabel={tr('Game views', 'Vistas de partida')}
                value={rightTab()}
                onChange={setRightTab}
                options={[
                  { id: 'moves', label: tr('Moves', 'Jugadas'), badge: activeTab().moves.length },
                  { id: 'report', label: tr('Report', 'Reporte') },
                  {
                    id: 'coach',
                    label: tr('Coach', 'Coach'),
                    icon: () => <MessageSquareText class="h-3.5 w-3.5" />,
                  },
                ]}
              />

              <Show when={rightTab() === 'report'}>
                <DuAsyncButton
                  label={tr('Review', 'Revisar')}
                  loadingLabel={tr('Analyzing…', 'Analizando…')}
                  successLabel={tr('Done', 'Listo')}
                  disabled={reviewing() || activeTab().moves.length === 0}
                  onAction={() => runGameReview()}
                  class="style-7 slim rounded primary-container on-primary-container-text"
                />
              </Show>
            </div>

            <Show when={rightTab() === 'moves'}>
              <div
                ref={moveListEl}
                class="block max-h-48 overflow-y-auto pt-1.5"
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
                    <For each={moveRows()}>
                      {(row) => (
                        <div class="grid grid-cols-[34px_1fr_1fr] items-center gap-1 rounded-[6px] even:bg-[var(--dc-row-hover)]/50">
                          <span
                            class="pr-1.5 text-right text-[11px] outline-text tabular-nums select-none"
                            style={{ 'font-family': 'var(--app-mono-font)' }}
                          >
                            {row.moveNumber}.
                          </span>
                          <div>{renderMoveCell(row.white, row.whiteIdx)}</div>
                          <div>{renderMoveCell(row.black, row.blackIdx)}</div>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </Show>

            <Show when={rightTab() === 'report'}>
              <Suspense
                fallback={<div class="h-24 rounded-lg surface-container opacity-50" aria-busy="true" />}
              >
                <LazyAnalysisReviewPanel
                  review={activeReview()}
                  currentPly={activeTab().currentPly}
                  activeGameId={activeTab().activeGameId}
                  notation={notation()}
                  onSelectPly={(ply) => patchActiveTab((tab) => ({ ...tab, currentPly: ply }))}
                />
              </Suspense>
            </Show>

            <Show when={rightTab() === 'coach'}>
              <Suspense
                fallback={<div class="h-24 rounded-lg surface-container opacity-50" aria-busy="true" />}
              >
                <LazyAnalysisCoachPanel
                  fenBefore={activeTab().currentPly > 0 ? prevFen() : currentFen()}
                  fenAfter={currentFen()}
                  ply={activeTab().currentPly}
                  moved={
                    activeTab().currentPly > 0 ? activeTab().moves[activeTab().currentPly - 1] : undefined
                  }
                  reviewed={
                    activeTab().currentPly > 0 ? activeReview()?.moves[activeTab().currentPly - 1] : undefined
                  }
                  sfEval={activeSfEval()}
                  lc0Eval={activeLc0Eval()}
                  maiaPred={activeMaia()}
                  notation={notation()}
                />
              </Suspense>
            </Show>
          </section>

          {/* 3. LAZY OPENING EXPLORER */}
          <Suspense
            fallback={<div class="h-36 rounded-xl surface-container-low opacity-60" aria-busy="true" />}
          >
            <LazyAnalysisExplorerPanel
              fen={currentFen()}
              notation={notation()}
              onPlaySan={playSanMove}
              onOpenNotableGame={openNotableGame}
            />
          </Suspense>

          {/* 4. LAZY NAG ANNOTATIONS & MOVE COMMENT */}
          <Suspense
            fallback={<div class="h-20 rounded-xl surface-container-low opacity-60" aria-busy="true" />}
          >
            <LazyAnalysisAnnotationPanel
              currentNag={currentNag()}
              currentComment={currentComment()}
              onToggleNag={toggleNag}
              onUpdateComment={updateCurrentComment}
              onResetTab={() => {
                const id = activeTab().id;
                patchActiveTab((tab) => ({
                  ...tab,
                  baseFen: START_FEN,
                  moves: [],
                  currentPly: 0,
                  activeGameId: undefined,
                  nags: {},
                  comments: {},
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
              if (
                loadPositionOrPgn(importText(), tr('Imported PGN / FEN', 'PGN / FEN importado'), {
                  newTab: true,
                })
              ) {
                setImportOpen(false);
                setImportText('');
              }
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
