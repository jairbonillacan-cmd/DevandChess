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
import { lang, localeTag, t, tr } from '../../lib/i18n';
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
  labelEn: string;
  labelEs: string;
  color: string;
}> = [
  { symbol: '!', pgnCode: '$1', labelEn: 'Good move', labelEs: 'Buena jugada', color: '#45b27a' },
  { symbol: '?', pgnCode: '$2', labelEn: 'Mistake', labelEs: 'Error', color: '#e69b3a' },
  { symbol: '!!', pgnCode: '$3', labelEn: 'Brilliant move', labelEs: 'Jugada brillante', color: '#2dc6c6' },
  { symbol: '??', pgnCode: '$4', labelEn: 'Blunder', labelEs: 'Error grave', color: '#e05852' },
  {
    symbol: '!?',
    pgnCode: '$5',
    labelEn: 'Interesting move',
    labelEs: 'Jugada interesante',
    color: '#589be0',
  },
  { symbol: '?!', pgnCode: '$6', labelEn: 'Dubious move', labelEs: 'Jugada dudosa', color: '#d8b44c' },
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

const MOTIF_LABELS: Record<string, { en: string; es: string }> = {
  mate_missed: { en: 'Missed mate', es: 'Mate omitido' },
  mate_allowed: { en: 'Mate allowed', es: 'Mate permitido' },
  hanging_piece: { en: 'Undefended piece', es: 'Pieza indefensa' },
  material_loss: { en: 'Material loss', es: 'Pérdida de material' },
  king_exposed: { en: 'Exposed king', es: 'Rey expuesto' },
  opening_development: { en: 'Opening development', es: 'Desarrollo en apertura' },
  endgame_precision: { en: 'Endgame precision', es: 'Precisión en final' },
  tactical_missed: { en: 'Missed tactic', es: 'Táctica omitida' },
  solid_play: { en: 'Solid play', es: 'Juego sólido' },
};

function makeTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function createEmptyTab(title = 'Analysis 1', baseFen = START_FEN): AnalysisTab {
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
      const def = createEmptyTab(tr('Analysis 1', 'Análisis 1'));
      return { tabs: [def], activeId: def.id };
    }
    const parsed = JSON.parse(raw) as { tabs?: AnalysisTab[]; activeId?: string };
    const list =
      Array.isArray(parsed.tabs) && parsed.tabs.length > 0
        ? parsed.tabs
        : [createEmptyTab(tr('Analysis 1', 'Análisis 1'))];
    const clean = list.map((tab) => ({
      ...tab,
      nags: tab.nags ?? {},
      comments: tab.comments ?? {},
      moves: Array.isArray(tab.moves) ? tab.moves : [],
      baseFen: tab.baseFen || START_FEN,
      orientation: tab.orientation === 'black' ? ('black' as const) : ('white' as const),
      currentPly: Math.max(
        0,
        Math.min(Array.isArray(tab.moves) ? tab.moves.length : 0, Number(tab.currentPly ?? 0))
      ),
    }));
    const activeId = clean.some((tab) => tab.id === parsed.activeId)
      ? (parsed.activeId as string)
      : clean[0].id;
    return { tabs: clean, activeId };
  } catch {
    const def = createEmptyTab(tr('Analysis 1', 'Análisis 1'));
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
    headers.push(`[Opening "${(lang() === 'es' ? eco.nameEs || eco.name : eco.name).replace(/"/g, "'")}"]`);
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
      // fall through to PGN
    }
  }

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
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  const initialTabs = loadStoredTabs();
  const [tabs, setTabs] = createSignal<AnalysisTab[]>(initialTabs.tabs);
  const [activeTabId, setActiveTabId] = createSignal<string>(initialTabs.activeId);

  const activeTab = createMemo<AnalysisTab>(
    () => tabs().find((tab) => tab.id === activeTabId()) ?? tabs()[0]
  );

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
    setTabs((prev) => prev.map((tab) => (tab.id === id ? updater(tab) : tab)));
  };

  let tabContextCtrl: DuContextMenuController | null = null;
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
  const [coachData, setCoachData] = createSignal<CoachExplainResponse | null>(null);
  const [coachLoading, setCoachLoading] = createSignal(false);
  const [llmLoading, setLlmLoading] = createSignal(false);

  const [explorerSource, setExplorerSource] = createSignal<'masters' | 'lichess'>('masters');
  const [explorerData, setExplorerData] = createSignal<OpeningExplorerResult | null>(null);
  const [explorerLoading, setExplorerLoading] = createSignal(false);

  const [importOpen, setImportOpen] = createSignal(false);
  const [importOriginEl, setImportOriginEl] = createSignal<HTMLElement | null>(null);
  const [importText, setImportText] = createSignal('');

  const [setupOpen, setSetupOpen] = createSignal(false);
  const [setupStartEmpty, setSetupStartEmpty] = createSignal(false);
  const [setupOriginEl, setSetupOriginEl] = createSignal<HTMLElement | null>(null);

  const [boardStudioOpen, setBoardStudioOpen] = createSignal(false);
  const [boardStudioOriginEl, setBoardStudioOriginEl] = createSignal<HTMLElement | null>(null);

  let pgnFileInputEl: HTMLInputElement | undefined;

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
  const currentReviewed = createMemo(() => {
    const ply = activeTab().currentPly;
    return ply > 0 ? activeReview()?.moves[ply - 1] : undefined;
  });

  const currentNag = createMemo<NagSymbol | undefined>(() => activeTab().nags[activeTab().currentPly]);
  const currentComment = createMemo<string>(() => activeTab().comments[activeTab().currentPly] ?? '');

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
    setCoachData(null);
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

  const fetchCoachExplain = async (useLlm = false) => {
    const tab = activeTab();
    const ply = tab.currentPly;
    const moved = ply > 0 ? tab.moves[ply - 1] : undefined;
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
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not generate explanation.', 'No se pudo generar la explicación.'),
        'err'
      );
    } finally {
      setCoachLoading(false);
      setLlmLoading(false);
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

    patchActiveTab((tab) => {
      const kept = tab.moves.slice(0, tab.currentPly);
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

  const sendErrorToFsrs = async (m: GameReviewReport['moves'][number]) => {
    if (!m.bestMoveUci) return;
    await api.post('/api/fsrs/card', {
      cardType: 'blunder',
      refId: activeTab().activeGameId ?? 'analysis',
      title: tr(
        `Move ${m.moveNumber} mistake (${formatSan(m.san, notation())} vs ${formatSan(m.bestMoveSan ?? m.bestMoveUci, notation())})`,
        `Error en jugada ${m.moveNumber} (${formatSan(m.san, notation())} por ${formatSan(m.bestMoveSan ?? m.bestMoveUci, notation())})`
      ),
      fen: m.fenBefore,
      solutionUci: [m.bestMoveUci],
      promptNote: tr(
        `You played ${formatSan(m.san, notation())}. Find the stronger continuation.`,
        `Jugaste ${formatSan(m.san, notation())}. Encuentra la continuación exacta.`
      ),
    });
    showToast(tr('Added to your FSRS review deck.', 'Añadido a tu mazo de repaso FSRS.'), 'ok');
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

  const explorerTotalGames = createMemo(() => {
    const d = explorerData();
    if (!d) return 0;
    return d.white + d.draws + d.black;
  });

  const openingTitle = () => {
    const op = eco();
    if (!op) return tr('Multi-tab local analysis board', 'Tablero de análisis multi-pestaña');
    return lang() === 'es' ? op.nameEs || op.name : op.name;
  };

  return (
    <div class="space-y-3">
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

      {/* ==================== TOP ACTION BAR ==================== */}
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
            <div class="body-small outline-text truncate">{openingTitle()}</div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <DuSplitButton
              compact
              label={tr('Import PGN', 'Importar PGN')}
              icon={() => <Upload class="h-3.5 w-3.5" />}
              onPrimaryClick={(el) => {
                setImportOriginEl(el);
                setImportOpen(true);
              }}
              options={[
                {
                  id: 'paste',
                  label: tr('Paste PGN or FEN', 'Pegar PGN o FEN'),
                  icon: () => <Upload class="h-3.5 w-3.5" />,
                  onSelect: (el) => {
                    setImportOriginEl(el);
                    setImportOpen(true);
                  },
                },
                {
                  id: 'file',
                  label: tr('Load .pgn file', 'Cargar archivo .pgn'),
                  icon: () => <FileUp class="h-3.5 w-3.5" />,
                  onSelect: () => pgnFileInputEl?.click(),
                },
                {
                  id: 'start',
                  label: tr('New starting board', 'Nueva posición inicial'),
                  icon: () => <Plus class="h-3.5 w-3.5" />,
                  onSelect: () =>
                    openNewTab({
                      title: tr(`Analysis ${tabs().length + 1}`, `Análisis ${tabs().length + 1}`),
                    }),
                },
                {
                  id: 'empty',
                  label: tr('Empty board setup', 'Tablero vacío (Editor)'),
                  icon: () => <Grid2x2 class="h-3.5 w-3.5" />,
                  onSelect: (el) => {
                    setSetupOriginEl(el);
                    setSetupStartEmpty(true);
                    setSetupOpen(true);
                  },
                },
              ]}
            />

            <DuIconSwapButton
              label="PGN"
              swappedLabel={t('common.copied')}
              icon={() => <Copy class="h-3.5 w-3.5" />}
              title={tr('Copy annotated PGN', 'Copiar PGN anotado')}
              onClick={() => {
                void navigator.clipboard?.writeText(buildAnnotatedPgn(activeTab(), eco()));
                showToast(tr('PGN copied to clipboard.', 'PGN copiado al portapapeles.'), 'ok');
              }}
            />

            <DuIconSwapButton
              label="FEN"
              swappedLabel={t('common.copied')}
              icon={() => <Copy class="h-3.5 w-3.5" />}
              title={tr('Copy current FEN', 'Copiar FEN actual')}
              onClick={() => {
                void navigator.clipboard?.writeText(currentFen());
                showToast(tr('FEN copied to clipboard.', 'FEN copiada al portapapeles.'), 'info');
              }}
            />

            <DuTooltip text={tr('Download .pgn file', 'Descargar archivo .pgn')}>
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={downloadPgn}
                  class="style-7 for-icon small rounded surface-container anim-ripple"
                  aria-label={tr('Download PGN file', 'Descargar archivo PGN')}
                >
                  <Download class="h-4 w-4" />
                </button>
              )}
            </DuTooltip>

            <DuTooltip text={tr('Board Setup', 'Editor de posición')}>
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
                  aria-label={tr('Open board setup', 'Abrir editor de posición')}
                >
                  <Grid2x2 class="h-4 w-4" />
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
                  class="style-7 for-icon small rounded surface-container anim-ripple"
                  aria-label={tr('Flip board', 'Voltear tablero')}
                >
                  <FlipVertical2 class="h-4 w-4" />
                </button>
              )}
            </DuTooltip>

            <DuTooltip text={tr('Customize board & pieces', 'Personalizar tablero y piezas')}>
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={(e) => {
                    setBoardStudioOriginEl(e.currentTarget);
                    setBoardStudioOpen(true);
                  }}
                  class="style-7 slim rounded surface-container anim-ripple"
                  aria-label={tr('Customize board and pieces', 'Personalizar tablero y piezas')}
                >
                  <SlidersHorizontal class="h-3.5 w-3.5" />
                  <span class="hidden md:inline">{tr('Board', 'Tablero')}</span>
                </button>
              )}
            </DuTooltip>

            <DuAsyncButton
              label={t('common.save')}
              loadingLabel={t('common.saving')}
              successLabel={t('common.saved')}
              icon={() => <Save class="h-3.5 w-3.5" />}
              onAction={saveGameLocally}
              class="style-7 slim rounded surface-container anim-ripple"
            />
          </div>
        </div>
      </div>

      {/* ==================== MULTI-TAB STRIP ==================== */}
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
                    aria-label={`${tr('Close tab', 'Cerrar pestaña')} ${tab.title}`}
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
          onClick={() =>
            openNewTab({ title: tr(`Analysis ${tabs().length + 1}`, `Análisis ${tabs().length + 1}`) })
          }
          class="style-7 for-icon small rounded clear shrink-0"
          title={tr('New analysis tab', 'Nueva pestaña de análisis')}
          aria-label={tr('New analysis tab', 'Nueva pestaña de análisis')}
        >
          <Plus class="h-4 w-4" />
        </button>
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

      {/* ==================== MAIN BODY: STICKY BOARD + RIGHT RAIL ==================== */}
      <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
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

        <div class="space-y-3 xl:col-span-6 2xl:col-span-5">
          {/* 1. COMPACT ENGINE PANEL */}
          <section
            class="content-box surface-container-low border-radius-20 gap-10"
            style={{ padding: '14px' }}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center gap-8">
                <select
                  value={engineMode()}
                  aria-label={tr('Select analysis engine', 'Seleccionar motor de análisis')}
                  onChange={(e) => setEngineMode(e.currentTarget.value as EngineMode)}
                  class="du-custom-select"
                  style={{ 'min-inline-size': '140px', padding: '5px 10px', 'font-size': '13px' }}
                >
                  <option value="stockfish">Stockfish 19</option>
                  <option value="lc0">Lc0 GPU</option>
                  <option value="maia3">Maia-3</option>
                  <option value="triple">{tr('Triple Engine', 'Triple Motor')}</option>
                </select>
                <DuSwitch checked={engineEnabled()} onChange={setEngineEnabled} />
              </div>

              <div class="simple-container align-center gap-6">
                <Show when={engineMode() === 'stockfish' || engineMode() === 'triple'}>
                  <select
                    value={sfDepth()}
                    aria-label={tr('Stockfish depth', 'Profundidad Stockfish')}
                    onChange={(e) => setSfDepth(Number(e.currentTarget.value))}
                    class="du-custom-select"
                    style={{ 'min-inline-size': 'auto', padding: '5px 8px', 'font-size': '12px' }}
                  >
                    <For each={[14, 18, 20, 22, 24]}>
                      {(d) => <option value={d}>{tr(`Depth ${d}`, `Prof. ${d}`)}</option>}
                    </For>
                  </select>
                </Show>

                <div
                  class="inline-flex items-center gap-1 rounded-xl surface-container px-1.5 py-0.5 tabular-nums"
                  title={tr('MultiPV lines (1–4)', 'Líneas MultiPV (1–4)')}
                >
                  <button
                    type="button"
                    disabled={multiPv() <= 1}
                    onClick={() => setMultiPv((n) => Math.max(1, n - 1))}
                    class="style-7 for-icon small rounded clear"
                    style={{ 'inline-size': '24px', 'block-size': '24px', padding: '2px' }}
                    aria-label={tr('Fewer lines', 'Menos líneas')}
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
                    aria-label={tr('More lines', 'Más líneas')}
                  >
                    <Plus class="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center wrap gap-6">
                <span class="body-small outline-text">{tr('Show:', 'Mostrar:')}</span>
                <button
                  type="button"
                  data-active={showLines() ? 'true' : 'false'}
                  aria-pressed={showLines() ? 'true' : 'false'}
                  onClick={() => setShowLines((v) => !v)}
                  class="dc-toggle-pill"
                >
                  {tr('Lines', 'Líneas')}
                </button>
                <button
                  type="button"
                  data-active={showArrows() ? 'true' : 'false'}
                  aria-pressed={showArrows() ? 'true' : 'false'}
                  onClick={() => setShowArrows((v) => !v)}
                  class="dc-toggle-pill"
                >
                  {tr('Arrows', 'Flechas')}
                </button>
                <button
                  type="button"
                  data-active={showEvalBar() ? 'true' : 'false'}
                  aria-pressed={showEvalBar() ? 'true' : 'false'}
                  onClick={() => setShowEvalBar((v) => !v)}
                  class="dc-toggle-pill"
                >
                  {tr('Eval Bar', 'Barra Eval')}
                </button>
              </div>

              <Show when={engineEnabled() && topSfLine()}>
                {(line) => (
                  <span class="body-small outline-text tabular-nums">
                    {tr('Depth', 'Prof.')} {line().depth}
                    {line().nps ? ` · ${Math.round((line().nps ?? 0) / 1000)} kN/s` : ''}
                  </span>
                )}
              </Show>
            </div>

            <Show when={showLines()}>
              <Show
                when={engineEnabled()}
                fallback={
                  <p class="body-small outline-text" style={{ margin: 0 }}>
                    {tr(
                      'Turn on the engine (or press Space) to view live lines.',
                      'Enciende el motor (o pulsa Espacio) para ver sus líneas.'
                    )}
                  </p>
                }
              >
                <div class="space-y-2">
                  <Show when={engineMode() === 'stockfish' || engineMode() === 'triple'}>
                    <div
                      class="content-box background gap-2"
                      style={{ 'border-radius': '14px', padding: '8px' }}
                    >
                      <div class="simple-container align-center gap-6 px-1.5 pb-0.5">
                        <Cpu class="h-3.5 w-3.5" style={{ color: 'var(--engine-sf)' }} />
                        <span class="label-small on-surface-variant-text">Stockfish 19</span>
                      </div>
                      <Show
                        when={activeSfEval()?.lines.length}
                        fallback={
                          <DuMatrixThinking
                            label={tr('Evaluating with Stockfish 19...', 'Calculando con Stockfish 19...')}
                          />
                        }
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

                  <Show when={engineMode() === 'lc0' || engineMode() === 'triple'}>
                    <div
                      class="content-box background gap-2"
                      style={{ 'border-radius': '14px', padding: '8px' }}
                    >
                      <div class="simple-container justify-between align-center px-1.5">
                        <span class="simple-container align-center gap-6 label-small on-surface-variant-text">
                          <Layers class="h-3.5 w-3.5" style={{ color: 'var(--engine-lc0)' }} />
                          Lc0 GPU
                        </span>
                        <select
                          value={lc0Nodes()}
                          aria-label={tr('Lc0 GPU nodes', 'Nodos Lc0 GPU')}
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
                            {lc0Detail() ||
                              tr('Evaluating positional intuition...', 'Evaluando intuición posicional...')}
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

                  <Show when={engineMode() === 'maia3' || engineMode() === 'triple'}>
                    <div
                      class="content-box background gap-6"
                      style={{ 'border-radius': '14px', padding: '8px' }}
                    >
                      <div class="simple-container justify-between align-center px-1.5">
                        <span class="simple-container align-center gap-6 label-small on-surface-variant-text">
                          <Sparkles class="h-3.5 w-3.5" style={{ color: 'var(--engine-maia)' }} />
                          {tr('Maia-3 Human Radar', 'Radar humano Maia-3')}
                        </span>
                        <span class="label-small tabular-nums" style={{ color: 'var(--engine-maia)' }}>
                          Elo <DuRollingNumber value={maiaElo()} />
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
                          <span class="px-1.5 body-small outline-text">
                            {tr('Predicting likely human moves...', 'Calculando radar humano...')}
                          </span>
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

          {/* 2. MOVES / REPORT / COACH */}
          <section
            class="content-box surface-container-low border-radius-20 gap-10"
            style={{ padding: '14px' }}
          >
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
                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                />
              </Show>
            </div>

            <Show when={rightTab() === 'moves'}>
              <div class="space-y-2">
                <Show when={eco()}>
                  {(op) => (
                    <div class="body-small on-surface-variant-text truncate px-1">
                      <strong class="primary-text mr-1.5">{op().eco}</strong>
                      <span>{lang() === 'es' ? op().nameEs || op().name : op().name}</span>
                    </div>
                  )}
                </Show>

                <div
                  class="content-box background max-h-40 overflow-y-auto"
                  style={{ 'border-radius': '14px', padding: '10px' }}
                >
                  <Show
                    when={activeTab().moves.length > 0}
                    fallback={
                      <p class="body-small outline-text" style={{ margin: 0 }}>
                        {tr(
                          'Make moves on the board, click a line in Explorer, or import a PGN.',
                          'Mueve piezas en el tablero, elige una línea del Explorador o importa un PGN.'
                        )}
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
                                onClick={() => patchActiveTab((tab) => ({ ...tab, currentPly: m.ply }))}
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

            <Show when={rightTab() === 'report'}>
              <Show
                when={activeReview()}
                fallback={
                  <div
                    class="content-box background gap-8"
                    style={{ 'border-radius': '14px', padding: '14px' }}
                  >
                    <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                      {tr(
                        'Run a full game review to measure accuracy (%), ACPL, evaluation graph, and send mistakes to your FSRS deck.',
                        'Ejecuta una revisión completa para calcular precisión (%), ACPL, gráfica y enviar errores a tu mazo FSRS.'
                      )}
                    </p>
                  </div>
                }
              >
                {(rev) => (
                  <div class="space-y-3">
                    <div class="grid grid-cols-2 gap-2.5">
                      <div
                        class="content-box background gap-2"
                        style={{ 'border-radius': '14px', padding: '10px' }}
                      >
                        <span class="label-small outline-text">{tr('White', 'Blancas')}</span>
                        <div class="title-medium on-surface-text tabular-nums">{rev().accuracyWhite}%</div>
                        <div class="body-small outline-text tabular-nums">
                          ACPL {rev().acplWhite} · {rev().summaryWhite.blunder} ?? ·{' '}
                          {rev().summaryWhite.mistake} ?
                        </div>
                      </div>
                      <div
                        class="content-box background gap-2"
                        style={{ 'border-radius': '14px', padding: '10px' }}
                      >
                        <span class="label-small outline-text">{tr('Black', 'Negras')}</span>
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
                      onSelectPly={(ply) => patchActiveTab((tab) => ({ ...tab, currentPly: ply }))}
                    />

                    <Show when={currentReviewed()?.isCritical ? currentReviewed() : null}>
                      {(crit) => (
                        <div class="du-banner" data-tone="error">
                          <div class="flex-1 body-small">
                            <strong>{MOVE_CLASS_META[crit().classification].labelEs}:</strong>{' '}
                            {tr('Played', 'Jugado')} {formatSan(crit().san, notation())} ·{' '}
                            {tr('Best', 'Mejor')}{' '}
                            <strong>{formatSan(crit().bestMoveSan ?? '', notation())}</strong>
                          </div>
                          <button
                            type="button"
                            onClick={() => void sendErrorToFsrs(crit())}
                            class="style-7 slim rounded primary-container on-primary-container-text shrink-0"
                          >
                            <PlusCircle class="h-3.5 w-3.5" />
                            <span>{tr('To FSRS', 'A FSRS')}</span>
                          </button>
                        </div>
                      )}
                    </Show>
                  </div>
                )}
              </Show>
            </Show>

            <Show when={rightTab() === 'coach'}>
              <div class="space-y-2.5">
                <Show
                  when={coachData()}
                  fallback={
                    <Show
                      when={coachLoading()}
                      fallback={
                        <p class="body-small outline-text">
                          {tr(
                            'Click refresh for a position breakdown.',
                            'Pulsa actualizar para ver la lectura.'
                          )}
                        </p>
                      }
                    >
                      <DuMatrixThinking label={tr('Reading position...', 'Analizando posición...')} />
                    </Show>
                  }
                >
                  {(cd) => (
                    <div
                      class="content-box background gap-8"
                      style={{ 'border-radius': '14px', padding: '12px' }}
                    >
                      <div class="simple-container justify-between align-center gap-8">
                        <span class="label-large on-surface-text">{cd().deterministic.headline}</span>
                        <span class="status-chip" data-tone="primary">
                          Coach
                        </span>
                      </div>
                      <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                        {cd().deterministic.explanation}
                      </p>
                      <Show when={cd().deterministic.motifs.length > 0}>
                        <div class="simple-container wrap gap-4">
                          <For each={cd().deterministic.motifs}>
                            {(m) => {
                              const found = MOTIF_LABELS[m];
                              return (
                                <span class="status-chip" data-tone="primary">
                                  {found ? (lang() === 'es' ? found.es : found.en) : m}
                                </span>
                              );
                            }}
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
                    <span>
                      {llmLoading()
                        ? tr('Asking local LLM…', 'Consultando LLM…')
                        : tr('Deepen with local LLM', 'Profundizar (LLM local)')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={coachLoading()}
                    onClick={() => void fetchCoachExplain(false)}
                    class="style-7 slim rounded surface-container anim-ripple"
                  >
                    {t('common.refresh')}
                  </button>
                </div>
              </div>
            </Show>
          </section>

          {/* 3. EMBEDDED OPENING EXPLORER */}
          <section
            class="content-box surface-container-low border-radius-20 gap-8"
            style={{ padding: '14px' }}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="simple-container align-center gap-6">
                <Compass class="h-4 w-4 primary-text" />
                <span class="title-small on-surface-text">{tr('Explorer', 'Explorador')}</span>
                <Show when={explorerData()?.offlineFallback}>
                  <span class="status-chip" data-tone="primary">
                    {tr('Offline book', 'Teoría local')}
                  </span>
                </Show>
              </div>

              <DuPrettyChoice
                ariaLabel={tr('Opening explorer source', 'Fuente del explorador')}
                value={explorerSource()}
                onChange={setExplorerSource}
                options={[
                  { id: 'masters', label: tr('Masters', 'Maestros') },
                  { id: 'lichess', label: 'Lichess' },
                ]}
              />
            </div>

            <div class="content-box background gap-4" style={{ 'border-radius': '14px', padding: '10px' }}>
              <div class="grid grid-cols-12 items-center gap-2 px-1.5 body-small outline-text">
                <span class="col-span-2">{tr('Move', 'Jugada')}</span>
                <span class="col-span-2 text-right">{tr('Games', 'Partidas')}</span>
                <span class="col-span-6 text-center">
                  {tr('White · Draw · Black', 'Blancas · Tablas · Negras')}
                </span>
                <span class="col-span-2 text-right">Elo</span>
              </div>

              <Show
                when={!explorerLoading() || explorerData()}
                fallback={<DuMatrixThinking label={tr('Loading opening book...', 'Consultando libro...')} />}
              >
                <Show
                  when={(explorerData()?.moves?.length ?? 0) > 0}
                  fallback={
                    <p class="px-1.5 py-2 body-small outline-text" style={{ margin: 0 }}>
                      {tr('Out of book for this position.', 'Fuera de teoría registrada para esta posición.')}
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
                              {tot.toLocaleString(localeTag())}
                            </span>
                            <div class="col-span-6">
                              <WdlBar white={m.white} draws={m.draws} black={m.black} />
                            </div>
                            <span class="col-span-2 text-right body-small outline-text tabular-nums">
                              {m.averageRating ? m.averageRating.toLocaleString(localeTag()) : '—'}
                            </span>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </Show>

                <Show when={explorerTotalGames() > 0}>
                  <div class="px-1.5 pt-1 body-small outline-text tabular-nums">
                    {explorerTotalGames().toLocaleString(localeTag())}{' '}
                    {tr('games from this position', 'partidas desde esta posición')}
                  </div>
                </Show>
              </Show>
            </div>

            <Show when={(explorerData()?.topGames?.length ?? 0) > 0}>
              <DuPrettyDetails
                summary={
                  <span class="inline-flex items-center gap-1.5">
                    <BookOpen class="h-3.5 w-3.5 primary-text" />
                    <span>
                      {tr('Notable games', 'Partidas notables')} ({explorerData()?.topGames.length})
                    </span>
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
                          <span>{tr('Open tab', 'Abrir')}</span>
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </DuPrettyDetails>
            </Show>
          </section>

          {/* 4. NAG PILLS + COMMENT + TRANSPORT */}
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
                    const tip = () => (lang() === 'es' ? n.labelEs : n.labelEn);
                    return (
                      <DuTooltip text={tip()}>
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
                {tr('Move', 'Jugada')} {activeTab().currentPly}/{activeTab().moves.length}
              </span>
            </div>

            <input
              type="text"
              value={currentComment()}
              onInput={(e) => updateCurrentComment(e.currentTarget.value)}
              placeholder={tr('Add a note for this move...', 'Comentar esta jugada...')}
              aria-label={tr('Comment for current move', 'Comentario para la jugada actual')}
              class="style-2 full-width"
              style={{ 'min-block-size': '38px', padding: '7px 12px', 'font-size': '13px' }}
            />

            <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div class="simple-container align-center gap-4">
                <button
                  type="button"
                  onClick={() => patchActiveTab((tab) => ({ ...tab, currentPly: 0 }))}
                  class="style-7 for-icon small rounded surface-container"
                  title={tr('Start (Home)', 'Inicio (Home)')}
                  aria-label={tr('Go to start', 'Ir al inicio')}
                >
                  <ChevronFirst class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchActiveTab((tab) => ({ ...tab, currentPly: Math.max(0, tab.currentPly - 1) }))
                  }
                  class="style-7 for-icon small rounded surface-container"
                  title={tr('Previous (←)', 'Anterior (←)')}
                  aria-label={tr('Previous move', 'Jugada anterior')}
                >
                  <ChevronLeft class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    patchActiveTab((tab) => ({
                      ...tab,
                      currentPly: Math.min(tab.moves.length, tab.currentPly + 1),
                    }))
                  }
                  class="style-7 for-icon small rounded surface-container"
                  title={tr('Next (→)', 'Siguiente (→)')}
                  aria-label={tr('Next move', 'Jugada siguiente')}
                >
                  <ChevronRight class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => patchActiveTab((tab) => ({ ...tab, currentPly: tab.moves.length }))}
                  class="style-7 for-icon small rounded surface-container"
                  title={tr('End (End)', 'Final (End)')}
                  aria-label={tr('Go to end', 'Ir al final')}
                >
                  <ChevronLast class="h-4 w-4" />
                </button>
              </div>

              <DuHoldConfirmButton
                label={tr('Hold to clear', 'Mantén para limpiar')}
                confirmedLabel={tr('Board cleared', 'Tablero reiniciado')}
                icon={() => <RotateCcw class="h-3.5 w-3.5" />}
                onConfirm={() => {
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
                  setCoachData(null);
                  showToast(tr('Tab reset to starting position.', 'Pestaña reiniciada.'), 'info');
                }}
                class="py-1.5 px-3 text-xs"
              />
            </div>
          </section>
        </div>
      </div>

      {/* Modal 1: Import PGN or FEN */}
      <DuModal
        open={importOpen()}
        onClose={() => setImportOpen(false)}
        originEl={importOriginEl()}
        variant="liquid-goo"
        size="slim"
        title={tr('Import PGN or FEN', 'Importar PGN o FEN')}
      >
        <div class="d2-create-task">
          <div class="d2-create-task-head">
            <h2 class="title-large on-surface-text">{tr('Import PGN or FEN', 'Importar PGN o FEN')}</h2>
            <button
              type="button"
              class="style-7 for-icon small rounded clear"
              aria-label={t('common.close')}
              onClick={() => setImportOpen(false)}
            >
              <X class="h-4 w-4" />
            </button>
          </div>
          <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
            {tr(
              'Paste a PGN game or FEN string to open it in your analysis workspace.',
              'Pega una partida PGN o una cadena FEN para abrirla en una pestaña de análisis.'
            )}
          </p>
          <textarea
            rows={5}
            value={importText()}
            onInput={(e) => setImportText(e.currentTarget.value)}
            placeholder={tr(
              '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ... or a FEN string',
              '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ... o una posición FEN'
            )}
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
              <span>{tr('.pgn file', 'Archivo .pgn')}</span>
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              class="style-7 slim rounded surface-container"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  loadPositionOrPgn(importText(), tr('Imported PGN / FEN', 'PGN / FEN importado'), {
                    newTab: true,
                  })
                ) {
                  setImportOpen(false);
                  setImportText('');
                }
              }}
              class="style-7 slim rounded primary-container on-primary-container-text variant-bright"
            >
              {tr('Load into tab', 'Cargar en pestaña')}
            </button>
          </div>
        </div>
      </DuModal>

      {/* Modal 2: Board Setup */}
      <BoardSetupModal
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

      {/* Modal 3: Quick Board Studio (radial-origin) */}
      <DuModal
        open={boardStudioOpen()}
        onClose={() => setBoardStudioOpen(false)}
        originEl={boardStudioOriginEl()}
        variant="radial-origin"
        size="increased"
        title={tr('Board & Pieces', 'Tablero y Piezas')}
      >
        <div class="space-y-4 p-5 max-h-[82dvh] overflow-y-auto">
          <div class="simple-container justify-between align-center">
            <div>
              <h2 class="title-large on-surface-text" style={{ margin: 0 }}>
                {tr('Board & Pieces', 'Tablero y Piezas')}
              </h2>
              <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                {tr(
                  '6 one-click presets · 14 offline piece sets · 18 boards',
                  '6 estilos en un clic · 14 sets de piezas offline · 18 tableros'
                )}
              </p>
            </div>
            <button
              type="button"
              class="style-7 for-icon small rounded clear"
              aria-label={t('common.close')}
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

      {/* Modal 4: Rename tab */}
      <DuModal
        open={Boolean(renameTargetId())}
        onClose={() => setRenameTargetId(null)}
        variant="fade-scale"
        size="mini"
        title={tr('Rename tab', 'Renombrar pestaña')}
      >
        <div class="d2-create-task">
          <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
            {tr('Rename tab', 'Renombrar pestaña')}
          </h3>
          <input
            type="text"
            value={renameValue()}
            onInput={(e) => setRenameValue(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && renameTargetId()) {
                const id = renameTargetId()!;
                const nextName = renameValue().trim() || tr('Analysis', 'Análisis');
                setTabs((prev) => prev.map((tab) => (tab.id === id ? { ...tab, title: nextName } : tab)));
                setRenameTargetId(null);
              }
            }}
            class="style-2 full-width"
            placeholder={tr('Game or study name...', 'Nombre de la partida o estudio...')}
          />
          <div class="d2-confirm-actions">
            <button
              type="button"
              onClick={() => setRenameTargetId(null)}
              class="style-7 slim rounded surface-container"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => {
                const id = renameTargetId();
                if (id) {
                  const nextName = renameValue().trim() || tr('Analysis', 'Análisis');
                  setTabs((prev) => prev.map((tab) => (tab.id === id ? { ...tab, title: nextName } : tab)));
                }
                setRenameTargetId(null);
              }}
              class="style-7 slim rounded primary-container on-primary-container-text variant-bright"
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </DuModal>
    </div>
  );
}
