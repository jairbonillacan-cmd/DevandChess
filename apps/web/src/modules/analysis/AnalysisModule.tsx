import {
  type EcoOpening,
  type EngineEvaluation,
  type ExplorerTopGame,
  formatEvalScore,
  formatSan,
  type GameReviewReport,
  type MaiaPrediction,
  MOVE_CLASS_META,
  type OpeningExplorerResult,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  BookOpen,
  Brain,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  CopyPlus,
  Cpu,
  Download,
  ExternalLink,
  FileUp,
  FlipVertical2,
  Grid2x2,
  Layers,
  MessageSquareText,
  Minus,
  Pencil,
  Plus,
  PlusCircle,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  Trash2,
  Upload,
  X,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { BoardSetupModal } from '../../components/board/BoardSetupModal';
import { BoardStudio } from '../../components/board/BoardStudio';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { EvalBar } from '../../components/board/EvalBar';
import { WdlBar } from '../../components/board/WdlBar';
import { EvalGraph } from '../../components/charts/EvalGraph';
import {
  DuAsyncButton,
  DuContextMenu,
  type DuContextMenuController,
  DuHoldConfirmButton,
  DuIconSwapButton,
  DuMagneticSlider,
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettyDetails,
  DuPrettyTabs,
  DuRollingNumber,
  DuSplitButton,
  DuSwitch,
  DuTooltip,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { engineWs } from '../../lib/engineWs';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, consumeAnalysisTransfer, profile, showToast } from '../../store/appStore';

export type NagSymbol = '!' | '?' | '!!' | '??' | '!?' | '?!';

interface MoveEntry {
  ply: number;
  san: string;
  uci: string;
  fen: string;
  from: string;
  to: string;
}

interface AnalysisTab {
  id: string;
  title: string;
  baseFen: string;
  moves: MoveEntry[];
  currentPly: number;
  orientation: 'white' | 'black';
  activeGameId?: string;
  nags: Record<number, NagSymbol>;
  comments: Record<number, string>;
  createdAt: number;
}

interface CoachDeterministic {
  severity: 'info' | 'caution' | 'warning' | 'critical';
  headline: string;
  explanation: string;
  motifs: string[];
  actionTip: string;
  hangingAfter?: string[];
}

interface CoachExplainResponse {
  deterministic: CoachDeterministic;
  llm?: { model: string; text: string; latencyMs: number } | null;
  llmError?: string;
}

type EngineMode = 'stockfish' | 'lc0' | 'maia3' | 'triple';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const TABS_STORAGE_KEY = 'devandchess-analysis-tabs-v1';

const NAG_OPTIONS: ReadonlyArray<{
  symbol: NagSymbol;
  pgnCode: string;
  label: string;
  color: string;
}> = [
  { symbol: '!', pgnCode: '$1', label: 'Buena jugada', color: '#45b27a' },
  { symbol: '?', pgnCode: '$2', label: 'Error', color: '#e69b3a' },
  { symbol: '!!', pgnCode: '$3', label: 'Jugada brillante', color: '#2dc6c6' },
  { symbol: '??', pgnCode: '$4', label: 'Error grave (blunder)', color: '#e05852' },
  { symbol: '!?', pgnCode: '$5', label: 'Jugada interesante', color: '#589be0' },
  { symbol: '?!', pgnCode: '$6', label: 'Jugada dudosa', color: '#d8b44c' },
];

const NAG_TO_PGN: Record<NagSymbol, string> = {
  '!': '$1',
  '?': '$2',
  '!!': '$3',
  '??': '$4',
  '!?': '$5',
  '?!': '$6',
};

const NAG_COLOR_MAP: Record<NagSymbol, string> = {
  '!': '#45b27a',
  '?': '#e69b3a',
  '!!': '#2dc6c6',
  '??': '#e05852',
  '!?': '#589be0',
  '?!': '#d8b44c',
};

const MOTIF_LABELS_ES: Record<string, string> = {
  mate_missed: 'Mate omitido',
  mate_allowed: 'Mate permitido',
  hanging_piece: 'Pieza indefensa',
  material_loss: 'Pérdida de material',
  king_exposed: 'Rey expuesto',
  opening_development: 'Desarrollo en apertura',
  endgame_precision: 'Precisión en final',
  tactical_missed: 'Táctica omitida',
  solid_play: 'Juego sólido',
};

function makeTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createEmptyTab(title = 'Análisis libre', baseFen = START_FEN): AnalysisTab {
  return {
    id: makeTabId(),
    title,
    baseFen,
    moves: [],
    currentPly: 0,
    orientation: 'white',
    nags: {},
    comments: {},
    createdAt: Date.now(),
  };
}

function loadStoredTabs(): { tabs: AnalysisTab[]; activeId: string } {
  try {
    const raw = localStorage.getItem(TABS_STORAGE_KEY);
    if (!raw) {
      const def = createEmptyTab('Análisis 1');
      return { tabs: [def], activeId: def.id };
    }
    const parsed = JSON.parse(raw) as { tabs?: AnalysisTab[]; activeId?: string };
    const list =
      Array.isArray(parsed.tabs) && parsed.tabs.length > 0 ? parsed.tabs : [createEmptyTab('Análisis 1')];
    const clean = list.map((t) => ({
      ...t,
      nags: t.nags ?? {},
      comments: t.comments ?? {},
      moves: Array.isArray(t.moves) ? t.moves : [],
      baseFen: t.baseFen || START_FEN,
      orientation: t.orientation === 'black' ? ('black' as const) : ('white' as const),
      currentPly: Math.max(
        0,
        Math.min(Array.isArray(t.moves) ? t.moves.length : 0, Number(t.currentPly ?? 0))
      ),
    }));
    const activeId = clean.some((t) => t.id === parsed.activeId) ? (parsed.activeId as string) : clean[0].id;
    return { tabs: clean, activeId };
  } catch {
    const def = createEmptyTab('Análisis 1');
    return { tabs: [def], activeId: def.id };
  }
}

function buildAnnotatedPgn(tab: AnalysisTab, eco: EcoOpening | null): string {
  const headers: string[] = [
    `[Event "${tab.title.replace(/"/g, "'")}"]`,
    '[Site "DevandChess Local"]',
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]`,
  ];
  if (eco) {
    headers.push(`[ECO "${eco.eco}"]`);
    headers.push(`[Opening "${(eco.nameEs || eco.name).replace(/"/g, "'")}"]`);
  }
  if (tab.baseFen !== START_FEN) {
    headers.push('[SetUp "1"]');
    headers.push(`[FEN "${tab.baseFen}"]`);
  }

  const bodyTokens: string[] = [];
  if (tab.comments[0]?.trim()) {
    bodyTokens.push(`{${tab.comments[0].trim().replace(/[{}]/g, '')}}`);
  }

  const startParts = tab.baseFen.split(' ');
  const startsBlack = startParts[1] === 'b';
  const baseFullMove = Math.max(1, Number(startParts[5] ?? 1) || 1);

  for (let i = 0; i < tab.moves.length; i++) {
    const m = tab.moves[i];
    const isWhiteMove = startsBlack ? i % 2 === 1 : i % 2 === 0;
    const moveNum = baseFullMove + Math.floor((i + (startsBlack ? 1 : 0)) / 2);
    if (isWhiteMove) {
      bodyTokens.push(`${moveNum}.`);
    } else if (i === 0) {
      bodyTokens.push(`${moveNum}...`);
    }
    bodyTokens.push(m.san);
    const nag = tab.nags[m.ply];
    if (nag) {
      bodyTokens.push(NAG_TO_PGN[nag]);
    }
    const comment = tab.comments[m.ply]?.trim();
    if (comment) {
      bodyTokens.push(`{${comment.replace(/[{}]/g, '')}}`);
    }
  }

  bodyTokens.push('*');
  return `${headers.join('\n')}\n\n${bodyTokens.join(' ')}\n`;
}

function parsePgnOrFenToTabData(
  text: string,
  fallbackTitle: string
): {
  title: string;
  baseFen: string;
  moves: MoveEntry[];
  nags: Record<number, NagSymbol>;
  comments: Record<number, string>;
} | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Intento 1: FEN directa
  if (trimmed.split('/').length === 8 && trimmed.split(/\s+/).length >= 4 && !trimmed.includes('1.')) {
    try {
      const c = new Chess(trimmed);
      return {
        title: fallbackTitle,
        baseFen: c.fen(),
        moves: [],
        nags: {},
        comments: {},
      };
    } catch {
      // continuar como PGN
    }
  }

  // Intento 2: PGN completo (conservando encabezados, comentarios y NAGs si existen)
  try {
    const loader = new Chess();
    loader.loadPgn(trimmed);
    const hdr = loader.header();
    const white = hdr.White && hdr.White !== '?' ? hdr.White : '';
    const black = hdr.Black && hdr.Black !== '?' ? hdr.Black : '';
    const derivedTitle =
      white && black ? `${white} - ${black}` : hdr.Event && hdr.Event !== '?' ? hdr.Event : fallbackTitle;
    const rootFen = hdr.FEN || START_FEN;
    const replay = new Chess(rootFen);
    const list: MoveEntry[] = [];
    const comments: Record<number, string> = {};

    const rawComments = loader.getComments();
    const commentByFen = new Map<string, string>();
    for (const c of rawComments) {
      if (c.comment?.trim()) commentByFen.set(c.fen, c.comment.trim());
    }
    const rootComment = commentByFen.get(rootFen);
    if (rootComment) comments[0] = rootComment;

    for (const m of loader.history({ verbose: true })) {
      replay.move(m.san);
      const fenAfter = replay.fen();
      const ply = list.length + 1;
      list.push({
        ply,
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
        fen: fenAfter,
        from: m.from,
        to: m.to,
      });
      const cm = commentByFen.get(fenAfter);
      if (cm) comments[ply] = cm;
    }

    return {
      title: derivedTitle,
      baseFen: rootFen,
      moves: list,
      nags: {},
      comments,
    };
  } catch {
    return null;
  }
}

export function AnalysisModule() {
  const notation = () => profile()?.notation ?? 'es';
  const soundOn = () => boardPrefs().soundEnabled;

  // Multi-Tab State (persistido en localStorage)
  const initialTabs = loadStoredTabs();
  const [tabs, setTabs] = createSignal<AnalysisTab[]>(initialTabs.tabs);
  const [activeTabId, setActiveTabId] = createSignal<string>(initialTabs.activeId);

  const activeTab = createMemo<AnalysisTab>(() => tabs().find((t) => t.id === activeTabId()) ?? tabs()[0]);

  // Persistir pestañas automáticamente
  createEffect(() => {
    const payload = { tabs: tabs(), activeId: activeTabId() };
    try {
      localStorage.setItem(TABS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota
    }
  });

  const patchActiveTab = (updater: (prev: AnalysisTab) => AnalysisTab) => {
    const id = activeTab().id;
    setTabs((prev) => prev.map((t) => (t.id === id ? updater(t) : t)));
  };

  // Context menu para pestañas
  let tabContextCtrl: DuContextMenuController | null = null;
  const [contextTabId, setContextTabId] = createSignal<string | null>(null);
  const [renameTargetId, setRenameTargetId] = createSignal<string | null>(null);
  const [renameValue, setRenameValue] = createSignal('');

  // Configuración del Motor + Toggle pills (Líneas / Flechas / Barra Eval)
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

  // ECO + Revisión + Coach + Explorador embebido
  const [eco, setEco] = createSignal<EcoOpening | null>(null);
  const [reviewMap, setReviewMap] = createSignal<Record<string, GameReviewReport>>({});
  const [reviewing, setReviewing] = createSignal(false);
  const [rightTab, setRightTab] = createSignal<'moves' | 'report' | 'coach'>('moves');
  const [coachData, setCoachData] = createSignal<CoachExplainResponse | null>(null);
  const [coachLoading, setCoachLoading] = createSignal(false);
  const [llmLoading, setLlmLoading] = createSignal(false);

  const [explorerSource, setExplorerSource] = createSignal<'masters' | 'lichess'>('masters');
  const [explorerData, setExplorerData] = createSignal<OpeningExplorerResult | null>(null);
  const [explorerLoading, setExplorerLoading] = createSignal(false);

  // Modales (Import PGN/FEN, Board Setup radial-origin, Customize Board radial-origin)
  const [importOpen, setImportOpen] = createSignal(false);
  const [importOriginEl, setImportOriginEl] = createSignal<HTMLElement | null>(null);
  const [importText, setImportText] = createSignal('');

  const [setupOpen, setSetupOpen] = createSignal(false);
  const [setupStartEmpty, setSetupStartEmpty] = createSignal(false);
  const [setupOriginEl, setSetupOriginEl] = createSignal<HTMLElement | null>(null);

  const [boardStudioOpen, setBoardStudioOpen] = createSignal(false);
  const [boardStudioOriginEl, setBoardStudioOriginEl] = createSignal<HTMLElement | null>(null);

  let pgnFileInputEl: HTMLInputElement | undefined;

  // Derivados de la pestaña activa
  const currentFen = createMemo(() => {
    const t = activeTab();
    if (t.currentPly === 0) return t.baseFen;
    return t.moves[t.currentPly - 1]?.fen ?? t.baseFen;
  });

  const prevFen = createMemo(() => {
    const t = activeTab();
    if (t.currentPly <= 1) return t.baseFen;
    return t.moves[t.currentPly - 2]?.fen ?? t.baseFen;
  });

  const lastMove = createMemo<[string, string] | null>(() => {
    const t = activeTab();
    if (t.currentPly === 0) return null;
    const m = t.moves[t.currentPly - 1];
    return m ? [m.from, m.to] : null;
  });

  const activeReview = createMemo(() => reviewMap()[activeTab().id] ?? null);
  const currentReviewed = createMemo(() => {
    const ply = activeTab().currentPly;
    return ply > 0 ? activeReview()?.moves[ply - 1] : undefined;
  });

  const currentNag = createMemo<NagSymbol | undefined>(() => activeTab().nags[activeTab().currentPly]);
  const currentComment = createMemo<string>(() => activeTab().comments[activeTab().currentPly] ?? '');

  // Gestión de pestañas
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
      title: opts?.title || `Análisis ${idx}`,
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
    setCoachData(null);
    return tab;
  };

  const closeTab = (id: string) => {
    const list = tabs();
    if (list.length <= 1) {
      const fresh = createEmptyTab('Análisis 1');
      setTabs([fresh]);
      setActiveTabId(fresh.id);
      return;
    }
    const idx = list.findIndex((t) => t.id === id);
    const remaining = list.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId() === id) {
      const fallback = remaining[Math.max(0, idx - 1)] ?? remaining[0];
      setActiveTabId(fallback.id);
    }
  };

  const duplicateTab = (id: string) => {
    const src = tabs().find((t) => t.id === id);
    if (!src) return;
    openNewTab({
      title: `${src.title} (copia)`,
      baseFen: src.baseFen,
      moves: [...src.moves],
      currentPly: src.currentPly,
      nags: { ...src.nags },
      comments: { ...src.comments },
    });
    showToast('Pestaña duplicada.', 'info');
  };

  const loadPositionOrPgn = (
    text: string,
    title = 'Partida importada',
    opts?: { gameId?: string; newTab?: boolean }
  ) => {
    const parsed = parsePgnOrFenToTabData(text, title);
    if (!parsed) {
      showToast('No se pudo leer el PGN o FEN proporcionado.', 'err');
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
      setCoachData(null);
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
      showToast('Realiza o carga algunas jugadas primero para generar el reporte.', 'info');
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
      showToast(`Reporte listo: Blancas ${report.accuracyWhite}% / Negras ${report.accuracyBlack}%`, 'ok');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error revisando la partida.', 'err');
      return false;
    } finally {
      setReviewing(false);
    }
  };

  const fetchCoachExplain = async (useLlm = false) => {
    const t = activeTab();
    const ply = t.currentPly;
    const moved = ply > 0 ? t.moves[ply - 1] : undefined;
    const rev = ply > 0 ? activeReview()?.moves[ply - 1] : undefined;
    const sfTop = sfEval()?.fen === currentFen() ? sfEval()?.lines[0] : undefined;
    const lc0Top = lc0Eval()?.fen === currentFen() ? lc0Eval()?.lines[0] : undefined;
    const maiaTop = maiaPred()?.fen === currentFen() ? maiaPred()?.candidates.slice(0, 3) : undefined;

    if (useLlm) setLlmLoading(true);
    else setCoachLoading(true);

    try {
      const res = await api.post<CoachExplainResponse>('/api/coach/explain', {
        fenBefore: ply > 0 ? prevFen() : currentFen(),
        fenAfter: currentFen(),
        moveSan: moved?.san,
        bestMoveSan: rev?.bestMoveSan ?? sfTop?.pvSan[0],
        evalBeforeCp: rev?.evalBeforeCp ?? sfTop?.scoreCp ?? 0,
        evalAfterCp: rev?.evalAfterCp ?? sfTop?.scoreCp ?? 0,
        mateAfter: rev?.mateAfter ?? sfTop?.scoreMate ?? null,
        color: rev?.color ?? (moved ? (ply % 2 === 1 ? 'w' : 'b') : currentFen().split(' ')[1]),
        classification: rev?.classification ?? 'good',
        ply,
        notation: notation(),
        maiaTopMoves: maiaTop?.map((c) => ({ san: c.san, probability: c.probability })),
        lc0TopMove: lc0Top?.pvSan[0] ? formatSan(lc0Top.pvSan[0], notation()) : undefined,
        useLlm,
      });
      setCoachData(res);
      if (useLlm && res.llmError) showToast(res.llmError, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo generar la explicación.', 'err');
    } finally {
      setCoachLoading(false);
      setLlmLoading(false);
    }
  };

  onMount(() => {
    const transfer = consumeAnalysisTransfer();
    if (transfer) {
      if (transfer.pgn) {
        loadPositionOrPgn(transfer.pgn, transfer.title || 'Partida cargada', {
          gameId: transfer.gameId,
          newTab: transfer.newTab ?? true,
        });
        if (transfer.autoReview) {
          window.setTimeout(() => void runGameReview(transfer.pgn, transfer.gameId), 160);
        }
      } else if (transfer.fen) {
        loadPositionOrPgn(transfer.fen, transfer.title || 'Posición cargada', {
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
        setLc0Detail(st.detail ?? (st.state === 'unavailable' ? 'Lc0 no disponible' : ''));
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
        patchActiveTab((t) => ({ ...t, currentPly: Math.max(0, t.currentPly - 1) }));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        patchActiveTab((t) => ({ ...t, currentPly: Math.min(t.moves.length, t.currentPly + 1) }));
      } else if (e.key === 'Home') {
        patchActiveTab((t) => ({ ...t, currentPly: 0 }));
      } else if (e.key === 'End') {
        patchActiveTab((t) => ({ ...t, currentPly: t.moves.length }));
      } else if (e.key.toLowerCase() === 'f') {
        patchActiveTab((t) => ({ ...t, orientation: t.orientation === 'white' ? 'black' : 'white' }));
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

  // Stream de motores WebSocket según selector + switch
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

  // Lookup ECO local desde DuckDB
  createEffect(() => {
    const fen = currentFen();
    let active = true;
    void api
      .get<{ opening: EcoOpening | null }>(`/api/openings/eco/lookup?fen=${encodeURIComponent(fen)}`)
      .then((res) => {
        if (active) setEco(res.opening ?? null);
      })
      .catch(() => {});
    onCleanup(() => {
      active = false;
    });
  });

  // Embedded Opening Explorer (GET /api/explorer?fen=...&source=masters|lichess)
  createEffect(() => {
    const fen = currentFen();
    const src = explorerSource();
    let active = true;
    setExplorerLoading(true);
    const timer = window.setTimeout(() => {
      void api
        .get<OpeningExplorerResult>(`/api/explorer?fen=${encodeURIComponent(fen)}&source=${src}`)
        .then((res) => {
          if (active) setExplorerData(res);
        })
        .catch(() => {
          if (active) setExplorerData(null);
        })
        .finally(() => {
          if (active) setExplorerLoading(false);
        });
    }, 120);
    onCleanup(() => {
      active = false;
      window.clearTimeout(timer);
    });
  });

  // Auto-actualizar Coach cuando la pestaña Coach está abierta
  createEffect(() => {
    const isCoach = rightTab() === 'coach';
    const _fen = currentFen();
    if (isCoach && _fen) {
      void fetchCoachExplain(false);
    }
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

    patchActiveTab((t) => {
      const kept = t.moves.slice(0, t.currentPly);
      const nextPly = kept.length + 1;
      const nextList: MoveEntry[] = [
        ...kept,
        {
          ply: nextPly,
          san: move.san,
          uci,
          fen: chess.fen(),
          from: move.from,
          to: move.to,
        },
      ];
      // Recortar NAGs/comentarios de jugadas truncadas
      const nextNags: Record<number, NagSymbol> = {};
      const nextComments: Record<number, string> = {};
      for (const [k, v] of Object.entries(t.nags)) {
        if (Number(k) <= kept.length) nextNags[Number(k)] = v;
      }
      for (const [k, v] of Object.entries(t.comments)) {
        if (Number(k) <= kept.length) nextComments[Number(k)] = v;
      }
      return {
        ...t,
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
      showToast('Avanza a una jugada para añadir una anotación (!, ?, !!, ??).', 'info');
      return;
    }
    patchActiveTab((t) => {
      const nextNags = { ...t.nags };
      if (nextNags[ply] === sym) delete nextNags[ply];
      else nextNags[ply] = sym;
      return { ...t, nags: nextNags };
    });
  };

  const updateCurrentComment = (text: string) => {
    const ply = activeTab().currentPly;
    patchActiveTab((t) => {
      const nextComments = { ...t.comments };
      if (text) nextComments[ply] = text;
      else delete nextComments[ply];
      return { ...t, comments: nextComments };
    });
  };

  const downloadPgn = () => {
    const t = activeTab();
    const pgn = buildAnnotatedPgn(t, eco());
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName =
      t.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'devandchess';
    a.download = `${safeName}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Archivo .pgn descargado con ECO, NAGs y comentarios.', 'ok');
  };

  const handlePgnFileChange = async (file: File) => {
    try {
      const text = await file.text();
      const baseTitle = file.name.replace(/\.pgn$/i, '');
      if (loadPositionOrPgn(text, baseTitle, { newTab: true })) {
        showToast(`PGN "${file.name}" cargado en nueva pestaña.`, 'ok');
      }
    } catch {
      showToast('No se pudo leer el archivo .pgn.', 'err');
    }
  };

  const saveGameLocally = async (): Promise<boolean> => {
    const tab = activeTab();
    if (tab.moves.length === 0) {
      showToast('Agrega al menos una jugada antes de guardar.', 'info');
      return false;
    }
    const pgn = buildAnnotatedPgn(tab, eco());
    const res = await api.post<{ id: string }>('/api/games', {
      source: 'local',
      white: profile()?.displayName || 'Blancas',
      black: 'Análisis local',
      event: tab.title,
      pgn,
    });
    patchActiveTab((t) => ({ ...t, activeGameId: res.id }));
    showToast('Partida guardada en tu base local SQLite.', 'ok');
    return true;
  };

  const sendErrorToFsrs = async (m: GameReviewReport['moves'][number]) => {
    if (!m.bestMoveUci) return;
    await api.post('/api/fsrs/card', {
      cardType: 'blunder',
      refId: activeTab().activeGameId ?? 'analysis',
      title: `Error en jugada ${m.moveNumber} (${formatSan(m.san, notation())} por ${formatSan(m.bestMoveSan ?? m.bestMoveUci, notation())})`,
      fen: m.fenBefore,
      solutionUci: [m.bestMoveUci],
      promptNote: `En tu partida jugaste ${formatSan(m.san, notation())}. Encuentra la continuación exacta.`,
    });
    showToast('Error enviado a tu mazo de repaso FSRS.', 'ok');
  };

  const openNotableGame = (g: ExplorerTopGame) => {
    const label = `${g.white.name} - ${g.black.name}${g.year ? ` (${g.year})` : ''}`;
    if (g.pgn) {
      loadPositionOrPgn(g.pgn, label, { newTab: true });
      showToast(`Abierta partida notable: ${label}`, 'ok');
      return;
    }
    // Si la partida notable solo trae metadatos (API masters sin PGN embebido), abre la posición actual en nueva pestaña con el título del duelo
    openNewTab({
      title: label,
      baseFen: activeTab().baseFen,
      moves: [...activeTab().moves.slice(0, activeTab().currentPly)],
      currentPly: activeTab().currentPly,
    });
    showToast(`Posición de ${label} abierta en nueva pestaña.`, 'info');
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

  const explorerTotalGames = createMemo(() => {
    const d = explorerData();
    if (!d) return 0;
    return d.white + d.draws + d.black;
  });

  return (
    <div class="space-y-3">
      {/* Input oculto para cargar archivos .pgn desde el botón real */}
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

      {/* ==================== BARRA SUPERIOR COMPACTA DE ACCIONES ==================== */}
      <div class="content-box surface-container-low border-radius-20 padding-12">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="title-medium on-surface-text truncate">{activeTab().title}</span>
              <Show when={eco()}>
                {(op) => (
                  <span class="status-chip shrink-0" data-tone="primary">
                    {op().eco}
                  </span>
                )}
              </Show>
            </div>
            <div class="body-small outline-text truncate">
              {eco()?.nameEs || eco()?.name || 'Tablero de análisis multi-pestaña · Triple Motor'}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            {/* Importar PGN ▾ usando 1:1 devand-ui .btn-split */}
            <DuSplitButton
              compact
              label="Importar PGN"
              icon={() => <Upload class="h-3.5 w-3.5" />}
              onPrimaryClick={(el) => {
                setImportOriginEl(el);
                setImportOpen(true);
              }}
              options={[
                {
                  id: 'paste',
                  label: 'Pegar PGN o FEN',
                  icon: () => <Upload class="h-3.5 w-3.5" />,
                  onSelect: (el) => {
                    setImportOriginEl(el);
                    setImportOpen(true);
                  },
                },
                {
                  id: 'file',
                  label: 'Cargar archivo .pgn',
                  icon: () => <FileUp class="h-3.5 w-3.5" />,
                  onSelect: () => pgnFileInputEl?.click(),
                },
                {
                  id: 'start',
                  label: 'Nueva posición inicial',
                  icon: () => <Plus class="h-3.5 w-3.5" />,
                  onSelect: () => openNewTab({ title: `Análisis ${tabs().length + 1}` }),
                },
                {
                  id: 'empty',
                  label: 'Tablero vacío (Editor)',
                  icon: () => <Grid2x2 class="h-3.5 w-3.5" />,
                  onSelect: (el) => {
                    setSetupOriginEl(el);
                    setSetupStartEmpty(true);
                    setSetupOpen(true);
                  },
                },
              ]}
            />

            {/* Copy PGN (.btn-icon-swap) */}
            <DuIconSwapButton
              label="PGN"
              swappedLabel="Copiado"
              icon={() => <Copy class="h-3.5 w-3.5" />}
              title="Copiar PGN anotado al portapapeles"
              onClick={() => {
                void navigator.clipboard?.writeText(buildAnnotatedPgn(activeTab(), eco()));
                showToast('PGN con anotaciones copiado.', 'ok');
              }}
            />

            {/* Copy FEN (.btn-icon-swap) */}
            <DuIconSwapButton
              label="FEN"
              swappedLabel="Copiado"
              icon={() => <Copy class="h-3.5 w-3.5" />}
              title="Copiar FEN de la posición actual"
              onClick={() => {
                void navigator.clipboard?.writeText(currentFen());
                showToast('FEN copiada al portapapeles.', 'info');
              }}
            />

            {/* Descargar .pgn */}
            <DuTooltip text="Descargar partida .pgn (incluye ECO, NAGs y comentarios)">
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={downloadPgn}
                  class="style-7 for-icon small rounded surface-container anim-ripple"
                  aria-label="Descargar archivo PGN"
                >
                  <Download class="h-4 w-4" />
                </button>
              )}
            </DuTooltip>

            {/* Editor de Posición (Board Setup radial-origin) */}
            <DuTooltip text="Editor de posición (Board Setup)">
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={(e) => {
                    setSetupOriginEl(e.currentTarget);
                    setSetupStartEmpty(false);
                    setSetupOpen(true);
                  }}
                  class="style-7 for-icon small rounded surface-container anim-ripple"
                  aria-label="Abrir editor de posición"
                >
                  <Grid2x2 class="h-4 w-4" />
                </button>
              )}
            </DuTooltip>

            {/* Voltear tablero */}
            <DuTooltip text="Voltear tablero (F)">
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={() =>
                    patchActiveTab((t) => ({
                      ...t,
                      orientation: t.orientation === 'white' ? 'black' : 'white',
                    }))
                  }
                  class="style-7 for-icon small rounded surface-container anim-ripple"
                  aria-label="Voltear tablero"
                >
                  <FlipVertical2 class="h-4 w-4" />
                </button>
              )}
            </DuTooltip>

            {/* Personalizar tablero rápido (radial-origin) */}
            <DuTooltip text="Personalizar tablero y piezas">
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={(e) => {
                    setBoardStudioOriginEl(e.currentTarget);
                    setBoardStudioOpen(true);
                  }}
                  class="style-7 slim rounded surface-container anim-ripple"
                  aria-label="Personalizar tablero y piezas"
                >
                  <SlidersHorizontal class="h-3.5 w-3.5" />
                  <span class="hidden md:inline">Tablero</span>
                </button>
              )}
            </DuTooltip>

            {/* Guardar en SQLite (.btn-async) */}
            <DuAsyncButton
              label="Guardar"
              loadingLabel="Guardando…"
              successLabel="Guardada"
              icon={() => <Save class="h-3.5 w-3.5" />}
              onAction={saveGameLocally}
              class="style-7 slim rounded surface-container anim-ripple"
            />
          </div>
        </div>
      </div>

      {/* ==================== MULTI-TAB ANALYSIS STRIP ==================== */}
      <div class="dc-tab-strip" role="tablist" aria-label="Pestañas de análisis">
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
                title={`${tab.title} (clic derecho para opciones)`}
                onClick={() => {
                  setActiveTabId(tab.id);
                  setCoachData(null);
                }}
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
                <Grid2x2 class="h-3.5 w-3.5 shrink-0 opacity-70" />
                <span class="min-w-0 flex-1 truncate">{tab.title}</span>
                <Show when={tabs().length > 1 || isActive()}>
                  <button
                    type="button"
                    class="dc-tab__close"
                    aria-label={`Cerrar pestaña ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                  >
                    <X class="h-3 w-3" />
                  </button>
                </Show>
              </div>
            );
          }}
        </For>

        <button
          type="button"
          onClick={() => openNewTab({ title: `Análisis ${tabs().length + 1}` })}
          class="style-7 for-icon small rounded clear shrink-0"
          title="Nueva pestaña de análisis"
          aria-label="Nueva pestaña de análisis"
        >
          <Plus class="h-4 w-4" />
        </button>
      </div>

      {/* Menú contextual 1:1 devand-ui para las pestañas */}
      <DuContextMenu
        ariaLabel="Opciones de pestaña de análisis"
        onReady={(ctrl) => {
          tabContextCtrl = ctrl;
        }}
        items={[
          {
            id: 'dup',
            label: 'Duplicar pestaña',
            icon: () => <CopyPlus class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              if (id) duplicateTab(id);
            },
          },
          {
            id: 'rename',
            label: 'Renombrar pestaña',
            icon: () => <Pencil class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              const found = tabs().find((t) => t.id === id);
              if (found) {
                setRenameTargetId(found.id);
                setRenameValue(found.title);
              }
            },
          },
          {
            id: 'copy-pgn',
            label: 'Copiar PGN',
            icon: () => <Copy class="h-3.5 w-3.5" />,
            onSelect: () => {
              const id = contextTabId();
              const found = tabs().find((t) => t.id === id);
              if (found) {
                void navigator.clipboard?.writeText(buildAnnotatedPgn(found, null));
                showToast(`PGN de "${found.title}" copiado.`, 'ok');
              }
            },
          },
          {
            id: 'close',
            label: 'Cerrar pestaña',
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

      {/* ==================== CUERPO PRINCIPAL: TABLERO + RAIL DERECHO ==================== */}
      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* Columna izquierda: Barra Eval + Tablero Dominante (sticky bajo .app-header al bajar al Explorador/NAGs) */}
        <div class="space-y-3 xl:sticky xl:top-[76px] xl:col-span-6 2xl:col-span-7">
          <div class="flex items-stretch justify-center gap-2.5">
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
              maxWidth={620}
            />
          </div>
        </div>

        {/* Columna derecha: Motor + Jugadas/Reporte/Coach + Explorador + NAG/Comentario + Transporte */}
        <div class="space-y-3 xl:col-span-6 2xl:col-span-5">
          {/* 1. PANEL DE MOTOR COMPACTO */}
          <section
            class="content-box surface-container-low border-radius-20 padding-14 gap-10"
            style={{ padding: '14px' }}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center gap-8">
                <select
                  value={engineMode()}
                  aria-label="Seleccionar motor de análisis"
                  onChange={(e) => setEngineMode(e.currentTarget.value as EngineMode)}
                  class="du-custom-select"
                  style={{ 'min-inline-size': '140px', padding: '5px 10px', 'font-size': '13px' }}
                >
                  <option value="stockfish">Stockfish 19</option>
                  <option value="lc0">Lc0 GPU</option>
                  <option value="maia3">Maia-3</option>
                  <option value="triple">Triple Motor</option>
                </select>
                <DuSwitch checked={engineEnabled()} onChange={setEngineEnabled} />
              </div>

              {/* MultiPV Stepper (1-4) + Profundidad */}
              <div class="simple-container align-center gap-6">
                <Show when={engineMode() === 'stockfish' || engineMode() === 'triple'}>
                  <select
                    value={sfDepth()}
                    aria-label="Profundidad Stockfish"
                    onChange={(e) => setSfDepth(Number(e.currentTarget.value))}
                    class="du-custom-select"
                    style={{ 'min-inline-size': 'auto', padding: '5px 8px', 'font-size': '12px' }}
                  >
                    <For each={[14, 18, 20, 22, 24]}>{(d) => <option value={d}>Prof. {d}</option>}</For>
                  </select>
                </Show>

                <div
                  class="inline-flex items-center gap-1 rounded-xl surface-container px-1.5 py-0.5 tabular-nums"
                  title="Líneas MultiPV (1-4)"
                >
                  <button
                    type="button"
                    disabled={multiPv() <= 1}
                    onClick={() => setMultiPv((n) => Math.max(1, n - 1))}
                    class="style-7 for-icon small rounded clear"
                    style={{ 'inline-size': '24px', 'block-size': '24px', padding: '2px' }}
                    aria-label="Reducir líneas MultiPV"
                  >
                    <Minus class="h-3 w-3" />
                  </button>
                  <span class="px-1 label-medium on-surface-text">
                    <DuRollingNumber value={multiPv()} />
                  </span>
                  <button
                    type="button"
                    disabled={multiPv() >= 4}
                    onClick={() => setMultiPv((n) => Math.min(4, n + 1))}
                    class="style-7 for-icon small rounded clear"
                    style={{ 'inline-size': '24px', 'block-size': '24px', padding: '2px' }}
                    aria-label="Aumentar líneas MultiPV"
                  >
                    <Plus class="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Quick toggle pills: Mostrar [Líneas] [Flechas] [Barra Eval] */}
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center wrap gap-6">
                <span class="body-small outline-text">Mostrar:</span>
                <button
                  type="button"
                  data-active={showLines() ? 'true' : 'false'}
                  aria-pressed={showLines() ? 'true' : 'false'}
                  onClick={() => setShowLines((v) => !v)}
                  class="dc-toggle-pill"
                >
                  Líneas
                </button>
                <button
                  type="button"
                  data-active={showArrows() ? 'true' : 'false'}
                  aria-pressed={showArrows() ? 'true' : 'false'}
                  onClick={() => setShowArrows((v) => !v)}
                  class="dc-toggle-pill"
                >
                  Flechas
                </button>
                <button
                  type="button"
                  data-active={showEvalBar() ? 'true' : 'false'}
                  aria-pressed={showEvalBar() ? 'true' : 'false'}
                  onClick={() => setShowEvalBar((v) => !v)}
                  class="dc-toggle-pill"
                >
                  Barra Eval
                </button>
              </div>

              <Show when={engineEnabled() && topSfLine()}>
                {(line) => (
                  <span class="body-small outline-text tabular-nums">
                    Prof. {line().depth}
                    {line().nps ? ` · ${Math.round((line().nps ?? 0) / 1000)} kN/s` : ''}
                  </span>
                )}
              </Show>
            </div>

            {/* Salida de líneas de motor */}
            <Show when={showLines()}>
              <Show
                when={engineEnabled()}
                fallback={
                  <p class="body-small outline-text" style={{ margin: 0 }}>
                    Enciende el motor (o pulsa Espacio) para ver sus mejores líneas.
                  </p>
                }
              >
                <div class="space-y-2">
                  {/* Stockfish 19 PV Lines */}
                  <Show when={engineMode() === 'stockfish' || engineMode() === 'triple'}>
                    <div
                      class="content-box background border-radius-14 padding-8 gap-2"
                      style={{ 'border-radius': '14px', padding: '8px' }}
                    >
                      <div class="simple-container align-center gap-6 px-1.5 pb-0.5">
                        <Cpu class="h-3.5 w-3.5" style={{ color: 'var(--engine-sf)' }} />
                        <span class="label-small on-surface-variant-text">Stockfish 19</span>
                      </div>
                      <Show
                        when={activeSfEval()?.lines.length}
                        fallback={<DuMatrixThinking label="Calculando líneas con Stockfish 19..." />}
                      >
                        <For each={(activeSfEval()?.lines ?? []).slice(0, multiPv())}>
                          {(line) => (
                            <button
                              type="button"
                              onClick={() => {
                                const first = line.pvUci[0];
                                if (first && first.length >= 4) {
                                  handleBoardMove(first.slice(0, 2), first.slice(2, 4), first[4]);
                                }
                              }}
                              class="style-7 slim clear full-width justify-start anim-ripple"
                              style={{ padding: '4px 8px', 'border-radius': '10px' }}
                            >
                              <span
                                class="w-11 shrink-0 text-right label-medium tabular-nums"
                                style={{ color: 'var(--engine-sf)', 'font-family': 'var(--app-mono-font)' }}
                              >
                                {formatEvalScore(line.scoreCp, line.scoreMate)}
                              </span>
                              <span class="truncate body-small on-surface-text">
                                {line.pvSan
                                  .slice(0, 8)
                                  .map((s) => formatSan(s, notation()))
                                  .join(' ')}
                              </span>
                            </button>
                          )}
                        </For>
                      </Show>
                    </div>
                  </Show>

                  {/* Lc0 GPU */}
                  <Show when={engineMode() === 'lc0' || engineMode() === 'triple'}>
                    <div
                      class="content-box background padding-8 gap-2"
                      style={{ 'border-radius': '14px', padding: '8px' }}
                    >
                      <div class="simple-container justify-between align-center px-1.5">
                        <span class="simple-container align-center gap-6 label-small on-surface-variant-text">
                          <Layers class="h-3.5 w-3.5" style={{ color: 'var(--engine-lc0)' }} />
                          Lc0 DirectML GPU
                        </span>
                        <select
                          value={lc0Nodes()}
                          aria-label="Nodos Lc0 GPU"
                          onChange={(e) => setLc0Nodes(Number(e.currentTarget.value))}
                          class="du-custom-select"
                          style={{ 'min-inline-size': 'auto', padding: '3px 7px', 'font-size': '11px' }}
                        >
                          <For each={[400, 800, 1500, 2500]}>{(n) => <option value={n}>{n}n</option>}</For>
                        </select>
                      </div>
                      <Show
                        when={activeLc0Eval()?.lines.length}
                        fallback={
                          <span class="px-1.5 body-small outline-text">
                            {lc0Detail() || 'Evaluando intuición posicional GPU...'}
                          </span>
                        }
                      >
                        <For each={(activeLc0Eval()?.lines ?? []).slice(0, Math.min(2, multiPv()))}>
                          {(line) => (
                            <button
                              type="button"
                              onClick={() => {
                                const first = line.pvUci[0];
                                if (first && first.length >= 4) {
                                  handleBoardMove(first.slice(0, 2), first.slice(2, 4), first[4]);
                                }
                              }}
                              class="style-7 slim clear full-width justify-start anim-ripple"
                              style={{ padding: '4px 8px', 'border-radius': '10px' }}
                            >
                              <span
                                class="w-11 shrink-0 text-right label-medium tabular-nums"
                                style={{ color: 'var(--engine-lc0)', 'font-family': 'var(--app-mono-font)' }}
                              >
                                {formatEvalScore(line.scoreCp, line.scoreMate)}
                              </span>
                              <span class="truncate body-small on-surface-text">
                                {line.pvSan
                                  .slice(0, 7)
                                  .map((s) => formatSan(s, notation()))
                                  .join(' ')}
                              </span>
                            </button>
                          )}
                        </For>
                      </Show>
                    </div>
                  </Show>

                  {/* Maia-3 Human Radar */}
                  <Show when={engineMode() === 'maia3' || engineMode() === 'triple'}>
                    <div
                      class="content-box background padding-8 gap-6"
                      style={{ 'border-radius': '14px', padding: '8px' }}
                    >
                      <div class="simple-container justify-between align-center px-1.5">
                        <span class="simple-container align-center gap-6 label-small on-surface-variant-text">
                          <Sparkles class="h-3.5 w-3.5" style={{ color: 'var(--engine-maia)' }} />
                          Radar humano Maia-3
                        </span>
                        <span class="label-small tabular-nums" style={{ color: 'var(--engine-maia)' }}>
                          ELO <DuRollingNumber value={maiaElo()} />
                        </span>
                      </div>

                      <Show when={engineMode() === 'maia3'}>
                        <div class="px-1.5">
                          <DuMagneticSlider
                            min={600}
                            max={2600}
                            step={100}
                            value={maiaElo()}
                            onChange={setMaiaElo}
                            accentColor="var(--engine-maia)"
                          />
                        </div>
                      </Show>

                      <Show
                        when={activeMaia()?.candidates.length}
                        fallback={
                          <span class="px-1.5 body-small outline-text">Calculando radar humano...</span>
                        }
                      >
                        <div class="grid grid-cols-2 gap-1.5">
                          <For each={(activeMaia()?.candidates ?? []).slice(0, 4)}>
                            {(c) => {
                              const pct = Math.round(c.probability * 100);
                              return (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleBoardMove(c.uci.slice(0, 2), c.uci.slice(2, 4), c.uci[4])
                                  }
                                  class="style-7 slim surface-container-low full-width justify-between anim-ripple"
                                  style={{ 'border-radius': '10px', padding: '5px 8px', 'font-size': '12px' }}
                                >
                                  <span class="label-medium on-surface-text">
                                    {formatSan(c.san, notation())}
                                  </span>
                                  <span class="body-small outline-text tabular-nums">{pct}%</span>
                                </button>
                              );
                            }}
                          </For>
                        </div>
                      </Show>
                    </div>
                  </Show>
                </div>
              </Show>
            </Show>
          </section>

          {/* 2. JUGADAS / REPORTE / COACH (pretty-tabs Anchor Positioning) */}
          <section
            class="content-box surface-container-low border-radius-20 gap-10"
            style={{ padding: '14px' }}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <DuPrettyTabs
                size="sm"
                ariaLabel="Vistas de partida"
                value={rightTab()}
                onChange={setRightTab}
                options={[
                  { id: 'moves', label: 'Jugadas', badge: activeTab().moves.length },
                  { id: 'report', label: 'Reporte' },
                  {
                    id: 'coach',
                    label: 'Coach',
                    icon: () => <MessageSquareText class="h-3.5 w-3.5" />,
                  },
                ]}
              />

              <Show when={rightTab() === 'report'}>
                <DuAsyncButton
                  label="Revisar"
                  loadingLabel="Analizando…"
                  successLabel="Listo"
                  disabled={reviewing() || activeTab().moves.length === 0}
                  onAction={() => runGameReview()}
                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                />
              </Show>
            </div>

            {/* Pestaña Jugadas */}
            <Show when={rightTab() === 'moves'}>
              <div class="space-y-2">
                <Show when={eco()}>
                  {(op) => (
                    <div class="body-small on-surface-variant-text truncate px-1">
                      <strong class="primary-text mr-1.5">{op().eco}</strong>
                      <span>{op().nameEs || op().name}</span>
                    </div>
                  )}
                </Show>

                <div
                  class="content-box background padding-10 max-h-40 overflow-y-auto"
                  style={{ 'border-radius': '14px', padding: '10px' }}
                >
                  <Show
                    when={activeTab().moves.length > 0}
                    fallback={
                      <p class="body-small outline-text" style={{ margin: 0 }}>
                        Mueve piezas en el tablero, elige una línea del Explorador o importa un PGN.
                      </p>
                    }
                  >
                    <div class="flex flex-wrap items-center gap-x-1 gap-y-1">
                      <For each={activeTab().moves}>
                        {(m, idx) => {
                          const revMove = () => activeReview()?.moves[idx()];
                          const isActive = () => activeTab().currentPly === m.ply;
                          const userNag = () => activeTab().nags[m.ply];
                          const hasComment = () => Boolean(activeTab().comments[m.ply]?.trim());
                          const meta = () => {
                            const rm = revMove();
                            return rm ? MOVE_CLASS_META[rm.classification] : null;
                          };
                          const showAutoSymbol = () => {
                            if (userNag()) return false;
                            const c = revMove()?.classification;
                            return (
                              c === 'blunder' || c === 'mistake' || c === 'inaccuracy' || c === 'brilliant'
                            );
                          };
                          return (
                            <span class="inline-flex items-center">
                              <Show when={idx() % 2 === 0}>
                                <span class="mr-0.5 body-small outline-text tabular-nums">
                                  {Math.floor(idx() / 2) + 1}.
                                </span>
                              </Show>
                              <button
                                type="button"
                                onClick={() => patchActiveTab((t) => ({ ...t, currentPly: m.ply }))}
                                class="style-2"
                                {...(isActive() ? { active: '' } : {})}
                                style={{
                                  padding: '3px 7px',
                                  'font-size': '12.5px',
                                  'border-radius': '7px',
                                  background: isActive()
                                    ? 'var(--md-sys-color-primary-container)'
                                    : 'transparent',
                                }}
                              >
                                <span>{formatSan(m.san, notation())}</span>
                                <Show when={userNag()}>
                                  {(nag) => (
                                    <span
                                      class="ml-0.5 font-bold"
                                      style={{
                                        color: isActive()
                                          ? 'var(--md-sys-color-on-primary-container)'
                                          : NAG_COLOR_MAP[nag()],
                                      }}
                                    >
                                      {nag()}
                                    </span>
                                  )}
                                </Show>
                                <Show when={showAutoSymbol() && meta()}>
                                  {(mt) => (
                                    <span
                                      class="ml-0.5 font-bold"
                                      style={{
                                        color: isActive()
                                          ? 'var(--md-sys-color-on-primary-container)'
                                          : mt().color,
                                      }}
                                    >
                                      {mt().symbol}
                                    </span>
                                  )}
                                </Show>
                                <Show when={hasComment()}>
                                  <span
                                    class="ml-1 inline-block h-1.5 w-1.5 rounded-full"
                                    style={{ background: 'var(--md-sys-color-primary)' }}
                                    title={activeTab().comments[m.ply]}
                                  />
                                </Show>
                              </button>
                            </span>
                          );
                        }}
                      </For>
                    </div>
                  </Show>
                </div>
              </div>
            </Show>

            {/* Pestaña Reporte */}
            <Show when={rightTab() === 'report'}>
              <Show
                when={activeReview()}
                fallback={
                  <div
                    class="content-box background border-radius-14 padding-14 gap-8"
                    style={{ 'border-radius': '14px', padding: '14px' }}
                  >
                    <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                      Ejecuta una revisión completa para calcular precisión (%), ACPL, gráfica de evaluación y
                      enviar errores graves a tu mazo FSRS.
                    </p>
                  </div>
                }
              >
                {(rev) => (
                  <div class="space-y-3">
                    <div class="grid grid-cols-2 gap-2.5">
                      <div
                        class="content-box background border-radius-14 padding-10 gap-2"
                        style={{ 'border-radius': '14px', padding: '10px' }}
                      >
                        <span class="label-small outline-text">Blancas</span>
                        <div class="title-medium on-surface-text tabular-nums">{rev().accuracyWhite}%</div>
                        <div class="body-small outline-text tabular-nums">
                          ACPL {rev().acplWhite} · {rev().summaryWhite.blunder} ?? ·{' '}
                          {rev().summaryWhite.mistake} ?
                        </div>
                      </div>
                      <div
                        class="content-box background border-radius-14 padding-10 gap-2"
                        style={{ 'border-radius': '14px', padding: '10px' }}
                      >
                        <span class="label-small outline-text">Negras</span>
                        <div class="title-medium on-surface-text tabular-nums">{rev().accuracyBlack}%</div>
                        <div class="body-small outline-text tabular-nums">
                          ACPL {rev().acplBlack} · {rev().summaryBlack.blunder} ?? ·{' '}
                          {rev().summaryBlack.mistake} ?
                        </div>
                      </div>
                    </div>

                    <EvalGraph
                      moves={rev().moves}
                      currentPly={activeTab().currentPly}
                      onSelectPly={(ply) => patchActiveTab((t) => ({ ...t, currentPly: ply }))}
                    />

                    <Show when={currentReviewed()?.isCritical ? currentReviewed() : null}>
                      {(crit) => (
                        <div class="du-banner" data-tone="error">
                          <div class="flex-1 body-small">
                            <strong>{MOVE_CLASS_META[crit().classification].labelEs}:</strong> Jugado{' '}
                            {formatSan(crit().san, notation())} · Mejor{' '}
                            <strong>{formatSan(crit().bestMoveSan ?? '', notation())}</strong>
                          </div>
                          <button
                            type="button"
                            onClick={() => void sendErrorToFsrs(crit())}
                            class="style-7 slim rounded primary-container on-primary-container-text shrink-0"
                          >
                            <PlusCircle class="h-3.5 w-3.5" />
                            <span>A FSRS</span>
                          </button>
                        </div>
                      )}
                    </Show>
                  </div>
                )}
              </Show>
            </Show>

            {/* Pestaña Coach */}
            <Show when={rightTab() === 'coach'}>
              <div class="space-y-2.5">
                <Show
                  when={coachData()}
                  fallback={
                    <Show
                      when={coachLoading()}
                      fallback={
                        <p class="body-small outline-text">Pulsa actualizar para recibir la lectura.</p>
                      }
                    >
                      <DuMatrixThinking label="Analizando posición con Blood Core..." />
                    </Show>
                  }
                >
                  {(cd) => (
                    <div
                      class="content-box background padding-12 gap-8"
                      style={{ 'border-radius': '14px', padding: '12px' }}
                    >
                      <div class="simple-container justify-between align-center gap-8">
                        <span class="label-large on-surface-text">{cd().deterministic.headline}</span>
                        <span class="status-chip" data-tone="primary">
                          Blood Core
                        </span>
                      </div>
                      <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                        {cd().deterministic.explanation}
                      </p>
                      <Show when={cd().deterministic.motifs.length > 0}>
                        <div class="simple-container wrap gap-4">
                          <For each={cd().deterministic.motifs}>
                            {(m) => (
                              <span class="status-chip" data-tone="primary">
                                {MOTIF_LABELS_ES[m] ?? m}
                              </span>
                            )}
                          </For>
                        </div>
                      </Show>
                      <Show when={cd().llm}>
                        {(llm) => (
                          <p
                            class="body-small on-surface-text whitespace-pre-line pt-1"
                            style={{ margin: 0 }}
                          >
                            {llm().text}
                          </p>
                        )}
                      </Show>
                    </div>
                  )}
                </Show>

                <div class="simple-container wrap gap-8">
                  <button
                    type="button"
                    disabled={llmLoading()}
                    onClick={() => void fetchCoachExplain(true)}
                    class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                  >
                    <Brain class="h-3.5 w-3.5" />
                    <span>{llmLoading() ? 'Consultando LLM…' : 'Profundizar (LLM local)'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={coachLoading()}
                    onClick={() => void fetchCoachExplain(false)}
                    class="style-7 slim rounded surface-container anim-ripple"
                  >
                    Actualizar
                  </button>
                </div>
              </div>
            </Show>
          </section>

          {/* 3. EXPLORADOR DE APERTURAS EMBEBIDO (Maestros / Lichess + Barras W/D/L + Partidas Notables) */}
          <section
            class="content-box surface-container-low border-radius-20 gap-8"
            style={{ padding: '14px' }}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center gap-6">
                <Compass class="h-4 w-4 primary-text" />
                <span class="title-small on-surface-text">Explorador</span>
                <Show when={explorerData()?.offlineFallback}>
                  <span class="status-chip" data-tone="primary">
                    Teoría local
                  </span>
                </Show>
              </div>

              <DuPrettyChoice
                ariaLabel="Fuente del explorador de aperturas"
                value={explorerSource()}
                onChange={setExplorerSource}
                options={[
                  { id: 'masters', label: 'Maestros' },
                  { id: 'lichess', label: 'Lichess' },
                ]}
              />
            </div>

            <div
              class="content-box background padding-8 gap-4"
              style={{ 'border-radius': '14px', padding: '10px' }}
            >
              <div class="grid grid-cols-12 items-center gap-2 px-1.5 body-small outline-text">
                <span class="col-span-2">Jugada</span>
                <span class="col-span-2 text-right">Partidas</span>
                <span class="col-span-6 text-center">Blancas · Tablas · Negras</span>
                <span class="col-span-2 text-right">Elo</span>
              </div>

              <Show
                when={!explorerLoading() || explorerData()}
                fallback={<DuMatrixThinking label="Consultando libro de aperturas..." />}
              >
                <Show
                  when={(explorerData()?.moves?.length ?? 0) > 0}
                  fallback={
                    <p class="px-1.5 py-2 body-small outline-text" style={{ margin: 0 }}>
                      Fuera de teoría registrada para esta posición.
                    </p>
                  }
                >
                  <div class="max-h-40 space-y-1 overflow-y-auto">
                    <For each={(explorerData()?.moves ?? []).slice(0, 8)}>
                      {(m) => {
                        const tot = m.white + m.draws + m.black;
                        return (
                          <button
                            type="button"
                            onClick={() => playSanMove(m.san)}
                            class="grid w-full grid-cols-12 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-[var(--md-sys-color-surface-container)]"
                            style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
                          >
                            <span class="col-span-2 label-medium on-surface-text truncate">
                              {formatSan(m.san, notation())}
                            </span>
                            <span class="col-span-2 text-right body-small outline-text tabular-nums">
                              {tot.toLocaleString('es-MX')}
                            </span>
                            <div class="col-span-6">
                              <WdlBar white={m.white} draws={m.draws} black={m.black} />
                            </div>
                            <span class="col-span-2 text-right body-small outline-text tabular-nums">
                              {m.averageRating ? m.averageRating.toLocaleString('es-MX') : '—'}
                            </span>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </Show>

                <Show when={explorerTotalGames() > 0}>
                  <div class="px-1.5 pt-1 body-small outline-text tabular-nums">
                    {explorerTotalGames().toLocaleString('es-MX')} partidas desde esta posición
                  </div>
                </Show>
              </Show>
            </div>

            {/* Partidas notables (comp.pretty-details) */}
            <Show when={(explorerData()?.topGames?.length ?? 0) > 0}>
              <DuPrettyDetails
                summary={
                  <span class="inline-flex items-center gap-1.5">
                    <BookOpen class="h-3.5 w-3.5 primary-text" />
                    <span>Partidas notables ({explorerData()?.topGames.length})</span>
                  </span>
                }
              >
                <div class="space-y-1.5 pt-1">
                  <For each={(explorerData()?.topGames ?? []).slice(0, 5)}>
                    {(g) => (
                      <div class="flex items-center justify-between gap-2 rounded-xl background px-2.5 py-1.5">
                        <div class="min-w-0">
                          <div class="truncate body-small on-surface-text">
                            <strong>{g.white.name}</strong>
                            {g.white.rating ? ` (${g.white.rating})` : ''} vs <strong>{g.black.name}</strong>
                            {g.black.rating ? ` (${g.black.rating})` : ''}
                          </div>
                          <div class="body-small outline-text tabular-nums">
                            {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}
                            {g.year ? ` · ${g.year}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openNotableGame(g)}
                          class="style-7 slim rounded surface-container shrink-0"
                          style={{ padding: '5px 9px', 'font-size': '11.5px' }}
                        >
                          <ExternalLink class="h-3 w-3" />
                          <span>Abrir en pestaña</span>
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </DuPrettyDetails>
            </Show>
          </section>

          {/* 4. BARRA DE ANOTACIONES NAG (! ? !! ?? !? ?!) + COMENTARIO + TRANSPORTE */}
          <section
            class="content-box surface-container-low border-radius-20 gap-8"
            style={{ padding: '14px' }}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center gap-4">
                <SquarePen class="h-3.5 w-3.5 outline-text mr-1" />
                <For each={NAG_OPTIONS}>
                  {(n) => {
                    const active = () => currentNag() === n.symbol;
                    return (
                      <DuTooltip text={n.label}>
                        {(hintId) => (
                          <button
                            type="button"
                            {...({ interestfor: hintId } as Record<string, string>)}
                            data-active={active() ? 'true' : 'false'}
                            aria-pressed={active() ? 'true' : 'false'}
                            onClick={() => toggleNag(n.symbol)}
                            class="dc-nag-pill"
                            style={!active() ? { color: n.color } : undefined}
                          >
                            {n.symbol}
                          </button>
                        )}
                      </DuTooltip>
                    );
                  }}
                </For>
              </div>
              <span class="body-small outline-text tabular-nums">
                Jugada {activeTab().currentPly}/{activeTab().moves.length}
              </span>
            </div>

            <input
              type="text"
              value={currentComment()}
              onInput={(e) => updateCurrentComment(e.currentTarget.value)}
              placeholder="Comentar esta jugada..."
              aria-label="Comentario para la jugada actual"
              class="style-2 full-width"
              style={{ 'min-block-size': '38px', padding: '7px 12px', 'font-size': '13px' }}
            />

            {/* Controles compactos de transporte (|< < > >|) + Hold-to-Reset */}
            <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div class="simple-container align-center gap-4">
                <button
                  type="button"
                  onClick={() => patchActiveTab((t) => ({ ...t, currentPly: 0 }))}
                  class="style-7 for-icon small rounded surface-container"
                  title="Inicio (Home)"
                  aria-label="Ir al inicio"
                >
                  <ChevronFirst class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => patchActiveTab((t) => ({ ...t, currentPly: Math.max(0, t.currentPly - 1) }))}
                  class="style-7 for-icon small rounded surface-container"
                  title="Anterior (←)"
                  aria-label="Jugada anterior"
                >
                  <ChevronLeft class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchActiveTab((t) => ({
                      ...t,
                      currentPly: Math.min(t.moves.length, t.currentPly + 1),
                    }))
                  }
                  class="style-7 for-icon small rounded surface-container"
                  title="Siguiente (→)"
                  aria-label="Jugada siguiente"
                >
                  <ChevronRight class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => patchActiveTab((t) => ({ ...t, currentPly: t.moves.length }))}
                  class="style-7 for-icon small rounded surface-container"
                  title="Final (End)"
                  aria-label="Ir al final"
                >
                  <ChevronLast class="h-4 w-4" />
                </button>
              </div>

              <DuHoldConfirmButton
                label="Mantén para limpiar"
                confirmedLabel="Tablero reiniciado"
                icon={() => <RotateCcw class="h-3.5 w-3.5" />}
                onConfirm={() => {
                  const id = activeTab().id;
                  patchActiveTab((t) => ({
                    ...t,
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
                  setCoachData(null);
                  showToast('Pestaña reiniciada a la posición inicial.', 'info');
                }}
                class="py-1.5 px-3 text-xs"
              />
            </div>
          </section>
        </div>
      </div>

      {/* Modal 1: Importar PGN o FEN (liquid-goo) */}
      <DuModal
        open={importOpen()}
        onClose={() => setImportOpen(false)}
        originEl={importOriginEl()}
        variant="liquid-goo"
        size="slim"
        title="Importar PGN o FEN"
      >
        <div class="d2-create-task">
          <div class="d2-create-task-head">
            <h2 class="title-large on-surface-text">Importar PGN o FEN</h2>
            <button
              type="button"
              class="style-7 for-icon small rounded clear"
              aria-label="Cerrar modal"
              onClick={() => setImportOpen(false)}
            >
              <X class="h-4 w-4" />
            </button>
          </div>
          <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
            Pega una partida en PGN o una posición FEN. Se abrirá en tu pestaña de análisis con Stockfish 19,
            Lc0 DirectML y Maia-3.
          </p>
          <textarea
            rows={5}
            value={importText()}
            onInput={(e) => setImportText(e.currentTarget.value)}
            placeholder="1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ... o una posición FEN"
            class="style-2 du-autogrow full-width"
            style={{ 'min-block-size': '116px' }}
          />
          <div class="d2-confirm-actions">
            <button
              type="button"
              onClick={() => pgnFileInputEl?.click()}
              class="style-7 slim rounded surface-container mr-auto"
            >
              <FileUp class="h-3.5 w-3.5" />
              <span>Archivo .pgn</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              class="style-7 slim rounded surface-container"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                if (loadPositionOrPgn(importText(), 'PGN / FEN importado', { newTab: true })) {
                  setImportOpen(false);
                  setImportText('');
                }
              }}
              class="style-7 slim rounded primary-container on-primary-container-text variant-bright"
            >
              Cargar en pestaña
            </button>
          </div>
        </div>
      </DuModal>

      {/* Modal 2: Editor de Posición (Board Setup — radial-origin) */}
      <BoardSetupModal
        open={setupOpen()}
        initialFen={currentFen()}
        startEmpty={setupStartEmpty()}
        originEl={setupOriginEl()}
        onClose={() => setSetupOpen(false)}
        onApply={(fen) => {
          patchActiveTab((t) => ({
            ...t,
            baseFen: fen,
            moves: [],
            currentPly: 0,
            activeGameId: undefined,
            nags: {},
            comments: {},
          }));
          showToast('Posición personalizada aplicada al tablero.', 'ok');
        }}
      />

      {/* Modal 3: Estudio rápido de Tablero y Piezas (radial-origin) */}
      <DuModal
        open={boardStudioOpen()}
        onClose={() => setBoardStudioOpen(false)}
        originEl={boardStudioOriginEl()}
        variant="radial-origin"
        size="increased"
        title="Estudio de Tablero y Piezas"
      >
        <div class="space-y-4 p-5 max-h-[82dvh] overflow-y-auto">
          <div class="simple-container justify-between align-center">
            <div>
              <h2 class="title-large on-surface-text" style={{ margin: 0 }}>
                Estudio de Tablero y Piezas
              </h2>
              <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                7 sets de piezas SVG offline × 10 tableros curados · Cambio instantáneo
              </p>
            </div>
            <button
              type="button"
              class="style-7 for-icon small rounded clear"
              aria-label="Cerrar Estudio de Tablero"
              onClick={() => setBoardStudioOpen(false)}
            >
              <X class="h-4 w-4" />
            </button>
          </div>
          <Show when={boardStudioOpen()}>
            <BoardStudio compact />
          </Show>
        </div>
      </DuModal>

      {/* Modal 4: Renombrar pestaña */}
      <DuModal
        open={Boolean(renameTargetId())}
        onClose={() => setRenameTargetId(null)}
        variant="fade-scale"
        size="mini"
        title="Renombrar pestaña"
      >
        <div class="d2-create-task">
          <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
            Renombrar pestaña
          </h3>
          <input
            type="text"
            value={renameValue()}
            onInput={(e) => setRenameValue(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && renameTargetId()) {
                const id = renameTargetId()!;
                const nextName = renameValue().trim() || 'Análisis';
                setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, title: nextName } : t)));
                setRenameTargetId(null);
              }
            }}
            class="style-2 full-width"
            placeholder="Nombre de la partida o estudio..."
          />
          <div class="d2-confirm-actions">
            <button
              type="button"
              onClick={() => setRenameTargetId(null)}
              class="style-7 slim rounded surface-container"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                const id = renameTargetId();
                if (id) {
                  const nextName = renameValue().trim() || 'Análisis';
                  setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, title: nextName } : t)));
                }
                setRenameTargetId(null);
              }}
              class="style-7 slim rounded primary-container on-primary-container-text variant-bright"
            >
              Guardar
            </button>
          </div>
        </div>
      </DuModal>
    </div>
  );
}
