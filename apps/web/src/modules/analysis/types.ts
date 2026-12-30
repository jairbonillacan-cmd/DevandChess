import type { EcoOpening } from '@escaque/shared';
import { Chess } from 'chess.js';
import { lang } from '../../lib/i18n';

export type NagSymbol = '!' | '?' | '!!' | '??' | '!?' | '?!';
export type EngineMode = 'stockfish' | 'lc0' | 'maia3' | 'triple';

export interface MoveEntry {
  ply: number;
  san: string;
  uci: string;
  fen: string;
  from: string;
  to: string;
}

export interface MovePairRow {
  moveNumber: number;
  white?: MoveEntry;
  whiteIdx?: number;
  black?: MoveEntry;
  blackIdx?: number;
}

export interface AnalysisTab {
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

export interface CoachDeterministic {
  severity: 'info' | 'caution' | 'warning' | 'critical';
  headline: string;
  explanation: string;
  motifs: string[];
  actionTip: string;
  hangingAfter?: string[];
}

export interface CoachExplainResponse {
  deterministic: CoachDeterministic;
  llm?: { model: string; text: string; latencyMs: number } | null;
  llmError?: string;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const TABS_STORAGE_KEY = 'devandchess-analysis-tabs-v1';

export const NAG_OPTIONS: ReadonlyArray<{
  symbol: NagSymbol;
  pgnCode: string;
  labelEn: string;
  labelEs: string;
  color: string;
}> = [
  {
    symbol: '!!',
    pgnCode: '$3',
    labelEn: 'Brilliant move',
    labelEs: 'Jugada brillante',
    color: 'var(--nag-brilliant)',
  },
  { symbol: '!', pgnCode: '$1', labelEn: 'Good move', labelEs: 'Buena jugada', color: 'var(--nag-good)' },
  {
    symbol: '!?',
    pgnCode: '$5',
    labelEn: 'Interesting move',
    labelEs: 'Jugada interesante',
    color: 'var(--nag-interesting)',
  },
  {
    symbol: '?!',
    pgnCode: '$6',
    labelEn: 'Dubious move',
    labelEs: 'Jugada dudosa',
    color: 'var(--nag-dubious)',
  },
  { symbol: '?', pgnCode: '$2', labelEn: 'Mistake', labelEs: 'Error', color: 'var(--nag-mistake)' },
  { symbol: '??', pgnCode: '$4', labelEn: 'Blunder', labelEs: 'Error grave', color: 'var(--nag-blunder)' },
];

export const NAG_TO_PGN: Record<NagSymbol, string> = {
  '!': '$1',
  '?': '$2',
  '!!': '$3',
  '??': '$4',
  '!?': '$5',
  '?!': '$6',
};

export const NAG_COLOR_MAP: Record<NagSymbol, string> = {
  '!!': 'var(--nag-brilliant)',
  '!': 'var(--nag-good)',
  '!?': 'var(--nag-interesting)',
  '?!': 'var(--nag-dubious)',
  '?': 'var(--nag-mistake)',
  '??': 'var(--nag-blunder)',
};

export function makeTabId(): string {
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyTab(title = 'Analysis 1', baseFen = START_FEN): AnalysisTab {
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

export function loadStoredTabs(defaultTitle: string): { tabs: AnalysisTab[]; activeId: string } {
  try {
    const raw = localStorage.getItem(TABS_STORAGE_KEY);
    if (!raw) {
      const def = createEmptyTab(defaultTitle);
      return { tabs: [def], activeId: def.id };
    }
    const parsed = JSON.parse(raw) as { tabs?: AnalysisTab[]; activeId?: string };
    const list =
      Array.isArray(parsed.tabs) && parsed.tabs.length > 0 ? parsed.tabs : [createEmptyTab(defaultTitle)];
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
    const def = createEmptyTab(defaultTitle);
    return { tabs: [def], activeId: def.id };
  }
}

export function buildAnnotatedPgn(tab: AnalysisTab, eco: EcoOpening | null): string {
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

export function parsePgnOrFenToTabData(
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
