import type { PieceSlot } from '@escaque/shared';
import { Chess, type Square, validateFen } from 'chess.js';
import { CheckCircle2, Copy, Eraser, FlipVertical2, RotateCcw, Trash2, X } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import {
  type ResolvedPieceVisual,
  resolveBoardColors,
  resolvePieceVisual,
} from '../../lib/boardAppearanceCss';
import { lang, tr } from '../../lib/i18n';
import { boardPrefs, showToast } from '../../store/appStore';
import {
  DuBadge,
  DuIconSwapButton,
  DuModal,
  DuPrettyChoice,
  DuTooltip,
  triggerErrorShake,
} from '../devand/DevandPrimitives';

export interface BoardSetupModalProps {
  open: boolean;
  initialFen: string;
  startEmpty?: boolean;
  originEl?: HTMLElement | null;
  onClose: () => void;
  onApply: (fen: string) => void;
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

const WHITE_PALETTE: readonly PieceSlot[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'];
const BLACK_PALETTE: readonly PieceSlot[] = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
const ALL_PALETTE: readonly PieceSlot[] = [...WHITE_PALETTE, ...BLACK_PALETTE];

interface EndgamePreset {
  id: string;
  labelEn: string;
  labelEs: string;
  titleEn: string;
  titleEs: string;
  fen: string;
}

const ENDGAME_PRESETS: readonly EndgamePreset[] = [
  {
    id: 'kq-vs-k',
    labelEn: 'K+Q vs K',
    labelEs: 'K+Q vs K',
    titleEn: 'King & Queen vs King endgame',
    titleEs: 'Final de Rey y Dama contra Rey',
    fen: '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1',
  },
  {
    id: 'kr-vs-k',
    labelEn: 'K+R vs K',
    labelEs: 'K+R vs K',
    titleEn: 'King & Rook vs King endgame',
    titleEs: 'Final de Rey y Torre contra Rey',
    fen: '4k3/8/8/8/8/8/3R4/4K3 w - - 0 1',
  },
  {
    id: 'lucena',
    labelEn: 'Lucena',
    labelEs: 'Lucena',
    titleEn: 'Lucena rook endgame (bridge winning technique)',
    titleEs: 'Posición de Lucena (técnica ganadora del puente)',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
  },
  {
    id: 'philidor',
    labelEn: 'Philidor',
    labelEs: 'Philidor',
    titleEn: 'Philidor rook endgame (6th-rank defense)',
    titleEs: 'Posición de Philidor (defensa de la 6.ª fila)',
    fen: '4k3/7R/r7/3KP3/8/8/8/8 w - - 0 1',
  },
] as const;

type CastlingKey = 'K' | 'Q' | 'k' | 'q';
interface CastlingOption {
  id: CastlingKey;
  short: string;
  ariaEn: string;
  ariaEs: string;
}

const CASTLING_OPTIONS: readonly CastlingOption[] = [
  { id: 'K', short: 'O-O', ariaEn: 'White kingside castling (K)', ariaEs: 'Enroque corto blancas (K)' },
  { id: 'Q', short: 'O-O-O', ariaEn: 'White queenside castling (Q)', ariaEs: 'Enroque largo blancas (Q)' },
  { id: 'k', short: 'O-O', ariaEn: 'Black kingside castling (k)', ariaEs: 'Enroque corto negras (k)' },
  { id: 'q', short: 'O-O-O', ariaEn: 'Black queenside castling (q)', ariaEs: 'Enroque largo negras (q)' },
];

const PIECE_LABELS_EN: Record<string, string> = {
  wK: 'White King',
  wQ: 'White Queen',
  wR: 'White Rook',
  wB: 'White Bishop',
  wN: 'White Knight',
  wP: 'White Pawn',
  bK: 'Black King',
  bQ: 'Black Queen',
  bR: 'Black Rook',
  bB: 'Black Bishop',
  bN: 'Black Knight',
  bP: 'Black Pawn',
};

const PIECE_LABELS_ES: Record<string, string> = {
  wK: 'Rey blanco',
  wQ: 'Dama blanca',
  wR: 'Torre blanca',
  wB: 'Alfil blanco',
  wN: 'Caballo blanco',
  wP: 'Peón blanco',
  bK: 'Rey negro',
  bQ: 'Dama negra',
  bR: 'Torre negra',
  bB: 'Alfil negro',
  bN: 'Caballo negro',
  bP: 'Peón negro',
};

const PALETTE_ACTIVE_STYLE = {
  'border-color': 'var(--md-sys-color-primary)',
  'box-shadow':
    '0 0 0 2px var(--md-sys-color-surface-container-low), 0 0 0 3.5px var(--md-sys-color-primary)',
} as const;

function pieceLabel(code: string): string {
  return (lang() === 'es' ? PIECE_LABELS_ES[code] : PIECE_LABELS_EN[code]) ?? code;
}

function fenCharToCode(ch: string): PieceSlot | null {
  const isWhite = ch === ch.toUpperCase();
  const upper = ch.toUpperCase();
  if (!'KQRBNP'.includes(upper)) return null;
  return `${isWhite ? 'w' : 'b'}${upper}` as PieceSlot;
}

function codeToFenChar(code: string): string {
  const letter = code[1] ?? 'P';
  return code[0] === 'w' ? letter.toUpperCase() : letter.toLowerCase();
}

function parseFenBoard(fen: string): {
  squares: Record<string, PieceSlot>;
  turn: 'w' | 'b';
  castling: Record<CastlingKey, boolean>;
} {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || '8/8/8/8/8/8/8/8';
  const turn: 'w' | 'b' = parts[1] === 'b' ? 'b' : 'w';
  const castleStr = parts[2] || '-';
  const squares: Record<string, PieceSlot> = {};

  const rows = placement.split('/');
  for (let r = 0; r < Math.min(8, rows.length); r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
      } else {
        const code = fenCharToCode(ch);
        if (code && f < 8) {
          squares[`${FILES[f]}${RANKS[r]}`] = code;
        }
        f++;
      }
    }
  }

  return {
    squares,
    turn,
    castling: {
      K: castleStr.includes('K'),
      Q: castleStr.includes('Q'),
      k: castleStr.includes('k'),
      q: castleStr.includes('q'),
    },
  };
}

function serializeFen(
  squares: Record<string, PieceSlot>,
  turn: 'w' | 'b',
  castling: Record<CastlingKey, boolean>
): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const sq = `${FILES[f]}${RANKS[r]}`;
      const code = squares[sq];
      if (!code) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += codeToFenChar(code);
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  const cStr =
    `${castling.K ? 'K' : ''}${castling.Q ? 'Q' : ''}${castling.k ? 'k' : ''}${castling.q ? 'q' : ''}` || '-';
  return `${rows.join('/')} ${turn} ${cStr} - 0 1`;
}

function translateFenSyntaxError(rawError: string): string {
  const lower = rawError.toLowerCase();
  if (lower.includes('six space-delimited')) {
    return tr(
      'FEN must have 6 space-separated fields (placement, turn, castling, ep, halfmove, fullmove).',
      'La FEN debe tener 6 campos separados por espacios (piezas, turno, enroque, al paso, contadores).'
    );
  }
  if (lower.includes('8 "/"-delimited') || lower.includes('invalid (too many squares')) {
    return tr(
      'Board placement must contain 8 ranks with 8 squares each.',
      'La posición debe contener 8 filas con exactamente 8 casillas cada una.'
    );
  }
  if (lower.includes('edge rows') || lower.includes('pawns')) {
    return tr(
      'Pawns cannot stand on the 1st or 8th rank.',
      'Los peones no pueden estar en la fila 1 ni en la fila 8.'
    );
  }
  if (lower.includes('side-to-move')) {
    return tr('Side to move must be "w" or "b".', 'El turno al mover debe ser "w" o "b".');
  }
  if (lower.includes('castling')) {
    return tr(
      'Castling rights must be "-" or a subset of "KQkq".',
      'El enroque debe ser "-" o una combinación de "KQkq".'
    );
  }
  if (lower.includes('en-passant') || lower.includes('en passant')) {
    return tr(
      'En-passant target must be "-" or a 3rd/6th rank square.',
      'La casilla al paso debe ser "-" o estar en la 3.ª/6.ª fila.'
    );
  }
  if (lower.includes('half move') || lower.includes('move number')) {
    return tr(
      'Halfmove clock and fullmove counter must be valid numbers.',
      'Los contadores de jugadas deben ser números válidos.'
    );
  }
  return rawError || tr('Invalid FEN for engine.', 'FEN no válida para el motor.');
}

function validateSetupFen(fen: string): { ok: boolean; message: string } {
  const trimmed = fen.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: tr(
        'Enter a FEN string or place pieces on the board.',
        'Ingresa una cadena FEN o coloca piezas en el tablero.'
      ),
    };
  }

  const syntax = validateFen(trimmed);
  if (!syntax.ok) {
    return {
      ok: false,
      message: translateFenSyntaxError(syntax.error ?? ''),
    };
  }

  const parsed = parseFenBoard(trimmed);
  let wKingSq: string | null = null;
  let bKingSq: string | null = null;
  let wKings = 0;
  let bKings = 0;

  for (const [sq, piece] of Object.entries(parsed.squares)) {
    if (piece === 'wK') {
      wKings++;
      wKingSq = sq;
    } else if (piece === 'bK') {
      bKings++;
      bKingSq = sq;
    } else if ((piece === 'wP' || piece === 'bP') && (sq[1] === '1' || sq[1] === '8')) {
      return {
        ok: false,
        message: tr(
          'Pawns cannot stand on the 1st or 8th rank.',
          'Los peones no pueden estar en la fila 1 ni en la fila 8.'
        ),
      };
    }
  }

  if (wKings === 0 && bKings === 0) {
    return {
      ok: false,
      message: tr(
        'Place a White King and a Black King on the board.',
        'Coloca un Rey blanco y un Rey negro en el tablero.'
      ),
    };
  }
  if (wKings !== 1) {
    return {
      ok: false,
      message:
        wKings === 0
          ? tr('Missing White King.', 'Falta el Rey blanco.')
          : tr('Only one White King is allowed.', 'Solo se permite un Rey blanco.'),
    };
  }
  if (bKings !== 1) {
    return {
      ok: false,
      message:
        bKings === 0
          ? tr('Missing Black King.', 'Falta el Rey negro.')
          : tr('Only one Black King is allowed.', 'Solo se permite un Rey negro.'),
    };
  }

  if (wKingSq && bKingSq) {
    const df = Math.abs(wKingSq.charCodeAt(0) - bKingSq.charCodeAt(0));
    const dr = Math.abs(Number(wKingSq[1]) - Number(bKingSq[1]));
    if (df <= 1 && dr <= 1) {
      return {
        ok: false,
        message: tr(
          'Kings cannot stand on adjacent squares.',
          'Los reyes no pueden estar en casillas adyacentes.'
        ),
      };
    }
  }

  try {
    const chess = new Chess(trimmed);
    const opponentKingSq = (parsed.turn === 'w' ? bKingSq : wKingSq) as Square | null;
    if (opponentKingSq && chess.isAttacked(opponentKingSq, parsed.turn)) {
      return {
        ok: false,
        message: tr(
          'Opponent king cannot already be in check on your turn.',
          'El rey rival no puede estar ya en jaque en tu turno.'
        ),
      };
    }
    return {
      ok: true,
      message: tr('Legal position ready to analyze.', 'Posición legal lista para analizar.'),
    };
  } catch (err) {
    return {
      ok: false,
      message: translateFenSyntaxError(err instanceof Error ? err.message : ''),
    };
  }
}

export function BoardSetupModal(props: BoardSetupModalProps) {
  const [squares, setSquares] = createSignal<Record<string, PieceSlot>>({});
  const [turn, setTurn] = createSignal<'w' | 'b'>('w');
  const [castling, setCastling] = createSignal<Record<CastlingKey, boolean>>({
    K: true,
    Q: true,
    k: true,
    q: true,
  });
  const [selectedTool, setSelectedTool] = createSignal<PieceSlot | 'erase'>('wQ');
  const [flipped, setFlipped] = createSignal(false);
  const [fenInput, setFenInput] = createSignal(START_FEN);
  const [painting, setPainting] = createSignal(false);

  let fenInputEl: HTMLInputElement | undefined;
  let paletteEl: HTMLFieldSetElement | undefined;
  let castleGroupEl: HTMLFieldSetElement | undefined;

  onMount(() => {
    const stopPainting = () => setPainting(false);
    window.addEventListener('pointerup', stopPainting);
    window.addEventListener('pointercancel', stopPainting);
    onCleanup(() => {
      window.removeEventListener('pointerup', stopPainting);
      window.removeEventListener('pointercancel', stopPainting);
    });
  });

  const turnOptions = createMemo(() => [
    {
      id: 'w' as const,
      label: tr('White', 'Blancas'),
      icon: () => (
        <span
          class="inline-block h-2.5 w-2.5 rounded-full shrink-0"
          style={{ background: '#f5f3ee', border: '1px solid rgba(0, 0, 0, 0.35)' }}
          aria-hidden="true"
        />
      ),
    },
    {
      id: 'b' as const,
      label: tr('Black', 'Negras'),
      icon: () => (
        <span
          class="inline-block h-2.5 w-2.5 rounded-full shrink-0"
          style={{ background: '#1c1f26', border: '1px solid rgba(255, 255, 255, 0.28)' }}
          aria-hidden="true"
        />
      ),
    },
  ]);

  const castlingSummary = createMemo(() => {
    const c = castling();
    return `${c.K ? 'K' : ''}${c.Q ? 'Q' : ''}${c.k ? 'k' : ''}${c.q ? 'q' : ''}` || '—';
  });

  // Memoize all 12 piece visuals once so drag-painting across 64 squares stays instant at 60fps
  const pieceVisuals = createMemo<Record<PieceSlot, ResolvedPieceVisual>>(() => {
    const prefs = boardPrefs();
    const map = {} as Record<PieceSlot, ResolvedPieceVisual>;
    for (const slot of ALL_PALETTE) {
      map[slot] = resolvePieceVisual(prefs, slot);
    }
    return map;
  });

  const copyFen = () => {
    const val = fenInput().trim();
    if (!val) return;
    try {
      const writePromise = navigator.clipboard?.writeText(val);
      if (!writePromise) {
        showToast(tr('Could not copy FEN.', 'No se pudo copiar la FEN.'), 'warn');
        return;
      }
      void writePromise
        .then(() => {
          showToast(tr('FEN copied to clipboard.', 'FEN copiada al portapapeles.'), 'info', {
            duration: 1600,
          });
        })
        .catch(() => {
          showToast(tr('Could not copy FEN.', 'No se pudo copiar la FEN.'), 'warn');
        });
    } catch {
      showToast(tr('Could not copy FEN.', 'No se pudo copiar la FEN.'), 'warn');
    }
  };

  const loadFromFen = (fen: string) => {
    const parsed = parseFenBoard(fen);
    setSquares(parsed.squares);
    setTurn(parsed.turn);
    setCastling(parsed.castling);
    setFenInput(serializeFen(parsed.squares, parsed.turn, parsed.castling));
  };

  createEffect(() => {
    if (!props.open) return;
    loadFromFen(props.startEmpty ? EMPTY_FEN : props.initialFen || START_FEN);
  });

  const syncFenFromState = (
    nextSq: Record<string, PieceSlot>,
    nextTurn: 'w' | 'b',
    nextCast: Record<CastlingKey, boolean>
  ) => {
    setFenInput(serializeFen(nextSq, nextTurn, nextCast));
  };

  const eraseSquare = (sq: string) => {
    if (!squares()[sq]) return;
    const cur = { ...squares() };
    delete cur[sq];
    setSquares(cur);
    syncFenFromState(cur, turn(), castling());
  };

  const applySquarePaint = (sq: string) => {
    const tool = selectedTool();
    const cur = { ...squares() };
    if (tool === 'erase') {
      delete cur[sq];
    } else if (cur[sq] === tool && !painting()) {
      delete cur[sq];
    } else {
      if (tool === 'wK' || tool === 'bK') {
        for (const [k, v] of Object.entries(cur)) {
          if (v === tool) delete cur[k];
        }
      }
      cur[sq] = tool;
    }
    setSquares(cur);
    syncFenFromState(cur, turn(), castling());
  };

  const validation = createMemo(() => validateSetupFen(fenInput()));

  const boardColors = createMemo(() => resolveBoardColors(boardPrefs()), undefined, {
    equals: (a, b) => a.light === b.light && a.dark === b.dark,
  });

  const displayRanks = createMemo(() => (flipped() ? [...RANKS].reverse() : [...RANKS]));
  const displayFiles = createMemo(() => (flipped() ? [...FILES].reverse() : [...FILES]));

  const toggleCastle = (key: CastlingKey) => {
    const next = { ...castling(), [key]: !castling()[key] };
    setCastling(next);
    syncFenFromState(squares(), turn(), next);
  };

  const handlePaletteKeyDown = (e: KeyboardEvent, slot: PieceSlot) => {
    const idx = ALL_PALETTE.indexOf(slot);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % ALL_PALETTE.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + ALL_PALETTE.length) % ALL_PALETTE.length;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') nextIdx = (idx + 6) % ALL_PALETTE.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = ALL_PALETTE.length - 1;
    if (nextIdx < 0) return;

    e.preventDefault();
    const nextSlot = ALL_PALETTE[nextIdx];
    setSelectedTool(nextSlot);
    paletteEl
      ?.querySelector<HTMLButtonElement>(`button[data-palette-slot="${nextSlot}"]`)
      ?.focus({ preventScroll: true });
  };

  const handleCastleKeyDown = (e: KeyboardEvent, idx: number) => {
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % CASTLING_OPTIONS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      nextIdx = (idx - 1 + CASTLING_OPTIONS.length) % CASTLING_OPTIONS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = CASTLING_OPTIONS.length - 1;
    if (nextIdx < 0) return;

    e.preventDefault();
    const targetId = CASTLING_OPTIONS[nextIdx].id;
    castleGroupEl
      ?.querySelector<HTMLButtonElement>(`button[data-castle="${targetId}"]`)
      ?.focus({ preventScroll: true });
  };

  const selectedToolLabel = createMemo(() => {
    const tool = selectedTool();
    if (tool === 'erase') return tr('Eraser', 'Borrador');
    return pieceLabel(tool);
  });

  const isPresetActive = (presetFen: string) => fenInput().trim() === presetFen;

  const handleApply = () => {
    if (!validation().ok) {
      triggerErrorShake(fenInputEl);
      fenInputEl?.focus({ preventScroll: true });
      showToast(validation().message, 'warn');
      return;
    }
    props.onApply(fenInput().trim());
    props.onClose();
  };

  return (
    <DuModal
      open={props.open}
      onClose={props.onClose}
      originEl={props.originEl ?? null}
      variant="radial-origin"
      size="increased"
      title={tr('Board Setup', 'Editor de posición')}
    >
      <Show when={props.open}>
        <div
          class="max-h-[84dvh] space-y-3 overflow-y-auto p-4 sm:p-5"
          onPointerUp={() => setPainting(false)}
          onPointerLeave={() => setPainting(false)}
        >
          <div class="simple-container justify-between align-center gap-12">
            <div>
              <h2 class="title-large on-surface-text" style={{ margin: 0 }}>
                {tr('Board Setup', 'Editor de posición')}
              </h2>
              <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                {tr(
                  'Pick a piece or eraser, click or drag across squares, or right-click to clear a square.',
                  'Elige una pieza o borrador, haz clic o arrastra sobre el tablero, o clic derecho para borrar.'
                )}
              </p>
            </div>
            <button
              type="button"
              class="dc-tool-btn dc-tool-btn--icon"
              aria-label={tr('Close board setup', 'Cerrar editor de posición')}
              onClick={props.onClose}
            >
              <X class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* Left Column: Interactive 8x8 Board + Quick Presets */}
            <div class="flex flex-col items-center gap-2.5 lg:col-span-6">
              <div
                class="grid aspect-square w-full max-w-[340px] grid-cols-8 overflow-hidden rounded-[10px] select-none"
                style={{
                  'box-shadow':
                    '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent), 0 12px 32px -12px rgba(0, 0, 0, 0.45)',
                }}
              >
                <For each={displayRanks()}>
                  {(rank, rIdx) => (
                    <For each={displayFiles()}>
                      {(file, fIdx) => {
                        const sq = `${file}${rank}`;
                        const isLight = (FILES.indexOf(file) + Number(rank)) % 2 === 1;
                        const pieceCode = () => squares()[sq];
                        const coordColor = () => (isLight ? boardColors().dark : boardColors().light);
                        return (
                          <button
                            type="button"
                            aria-label={`${tr('Square', 'Casilla')} ${sq}${pieceCode() ? ` (${pieceLabel(pieceCode()!)})` : ''}`}
                            onPointerDown={(e) => {
                              if (e.button === 2) return;
                              e.preventDefault();
                              applySquarePaint(sq);
                              setPainting(true);
                            }}
                            onPointerEnter={() => {
                              if (painting()) applySquarePaint(sq);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              eraseSquare(sq);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                applySquarePaint(sq);
                              } else if (e.key === 'Backspace' || e.key === 'Delete') {
                                e.preventDefault();
                                eraseSquare(sq);
                              }
                            }}
                            class="relative flex aspect-square items-center justify-center p-0.5 transition-opacity hover:opacity-90"
                            style={{
                              border: 'none',
                              cursor: selectedTool() === 'erase' ? 'not-allowed' : 'pointer',
                              background: isLight ? boardColors().light : boardColors().dark,
                            }}
                          >
                            <Show when={fIdx() === 0}>
                              <span
                                aria-hidden="true"
                                class="pointer-events-none absolute top-0.5 left-1 text-[9.5px] font-semibold leading-none"
                                style={{ color: coordColor() }}
                              >
                                {rank}
                              </span>
                            </Show>
                            <Show when={rIdx() === 7}>
                              <span
                                aria-hidden="true"
                                class="pointer-events-none absolute right-1 bottom-0.5 text-[9.5px] font-semibold leading-none"
                                style={{ color: coordColor() }}
                              >
                                {file}
                              </span>
                            </Show>
                            <Show when={pieceCode()}>
                              {(code) => {
                                const vis = () => pieceVisuals()[code()];
                                return (
                                  <img
                                    src={vis().src}
                                    alt={pieceLabel(code())}
                                    width="36"
                                    height="36"
                                    decoding="async"
                                    class={`pointer-events-none h-[86%] w-[86%] object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                    style={{ filter: vis().filter || undefined }}
                                    draggable={false}
                                  />
                                );
                              }}
                            </Show>
                          </button>
                        );
                      }}
                    </For>
                  )}
                </For>
              </div>

              {/* Primary Board Actions + Quick Endgame Presets */}
              <div class="w-full max-w-[340px] space-y-1.5">
                <div class="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={isPresetActive(START_FEN) ? 'true' : 'false'}
                    onClick={() => loadFromFen(START_FEN)}
                    title={tr('Load standard starting position', 'Cargar posición inicial')}
                    class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact"
                    style={
                      isPresetActive(START_FEN)
                        ? {
                            'border-color': 'var(--md-sys-color-primary)',
                            'box-shadow': '0 0 0 1px var(--md-sys-color-primary) inset',
                          }
                        : undefined
                    }
                  >
                    <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Starting', 'Inicial')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isPresetActive(EMPTY_FEN) ? 'true' : 'false'}
                    onClick={() => loadFromFen(EMPTY_FEN)}
                    title={tr('Clear all pieces from the board', 'Vaciar todas las piezas del tablero')}
                    class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact"
                    style={
                      isPresetActive(EMPTY_FEN)
                        ? {
                            'border-color': 'var(--md-sys-color-primary)',
                            'box-shadow': '0 0 0 1px var(--md-sys-color-primary) inset',
                          }
                        : undefined
                    }
                  >
                    <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Clear', 'Vaciar')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={flipped() ? 'true' : 'false'}
                    onClick={() => setFlipped((v) => !v)}
                    title={tr('Flip board orientation', 'Voltear orientación del tablero')}
                    class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--compact"
                  >
                    <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tr('Flip', 'Voltear')}</span>
                  </button>
                </div>

                <fieldset
                  aria-label={tr('Quick endgame presets', 'Presets rápidos de finales')}
                  class="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
                  style={{ border: 'none', padding: 0, margin: 0 }}
                >
                  <For each={ENDGAME_PRESETS}>
                    {(preset) => {
                      const active = () => isPresetActive(preset.fen);
                      return (
                        <button
                          type="button"
                          aria-pressed={active() ? 'true' : 'false'}
                          title={lang() === 'es' ? preset.titleEs : preset.titleEn}
                          onClick={() => loadFromFen(preset.fen)}
                          class="dc-filter-pill w-full whitespace-nowrap"
                          style={{
                            padding: '0 6px',
                            'font-size': '11px',
                            ...(active()
                              ? {
                                  'border-color': 'var(--md-sys-color-primary)',
                                  'box-shadow': '0 0 0 1px var(--md-sys-color-primary) inset',
                                }
                              : undefined),
                          }}
                        >
                          {lang() === 'es' ? preset.labelEs : preset.labelEn}
                        </button>
                      );
                    }}
                  </For>
                </fieldset>
              </div>
            </div>

            {/* Right Column: Piece Palette, Turn & Castling, Live FEN */}
            <div class="space-y-3 lg:col-span-6">
              <div class="content-box surface-container-low" style={{ padding: '12px 14px', gap: '0' }}>
                {/* Section 1: Piece palette with active scale highlight & keyboard arrow navigation */}
                <div class="space-y-2 pb-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="label-large on-surface-text">
                        {tr('Piece palette', 'Paleta de piezas')}
                      </span>
                      <DuBadge tone={selectedTool() === 'erase' ? 'danger' : 'primary'} size="xs">
                        {selectedToolLabel()}
                      </DuBadge>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTool('erase')}
                      aria-pressed={selectedTool() === 'erase' ? 'true' : 'false'}
                      class="dc-filter-pill gap-1.5"
                      style={
                        selectedTool() === 'erase'
                          ? {
                              'border-color': 'var(--md-sys-color-error)',
                              color: 'var(--md-sys-color-error)',
                              'box-shadow': '0 0 0 1px var(--md-sys-color-error) inset',
                            }
                          : undefined
                      }
                    >
                      <Eraser class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Eraser', 'Borrador')}</span>
                    </button>
                  </div>

                  <fieldset
                    ref={paletteEl}
                    aria-label={tr(
                      'Piece palette selector (use arrow keys to switch piece)',
                      'Selector de paleta de piezas (usa flechas para cambiar de pieza)'
                    )}
                    class="space-y-2"
                    style={{ border: 'none', margin: 0, padding: '4px', 'min-inline-size': 0 }}
                  >
                    <div class="grid grid-cols-6 gap-2">
                      <For each={WHITE_PALETTE}>
                        {(code) => {
                          const vis = () => pieceVisuals()[code];
                          const active = () => selectedTool() === code;
                          const label = () => pieceLabel(code);
                          return (
                            <button
                              type="button"
                              data-palette-slot={code}
                              onClick={() => setSelectedTool(code)}
                              onKeyDown={(e) => handlePaletteKeyDown(e, code)}
                              aria-label={label()}
                              aria-pressed={active() ? 'true' : 'false'}
                              title={label()}
                              data-active={active() ? 'true' : 'false'}
                              class="dc-swatch-card dc-piece-cell items-center justify-center"
                              style={{
                                padding: '5px',
                                ...(active() ? PALETTE_ACTIVE_STYLE : undefined),
                              }}
                            >
                              <img
                                src={vis().src}
                                alt={label()}
                                width="32"
                                height="32"
                                decoding="async"
                                draggable={false}
                                class={`h-8 w-8 object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                style={{
                                  filter: vis().filter || undefined,
                                  transform: active() ? 'scale(1.14)' : 'scale(1)',
                                  transition: 'transform 150ms cubic-bezier(0.23, 1, 0.32, 1)',
                                }}
                              />
                            </button>
                          );
                        }}
                      </For>
                    </div>

                    <div class="grid grid-cols-6 gap-2">
                      <For each={BLACK_PALETTE}>
                        {(code) => {
                          const vis = () => pieceVisuals()[code];
                          const active = () => selectedTool() === code;
                          const label = () => pieceLabel(code);
                          return (
                            <button
                              type="button"
                              data-palette-slot={code}
                              onClick={() => setSelectedTool(code)}
                              onKeyDown={(e) => handlePaletteKeyDown(e, code)}
                              aria-label={label()}
                              aria-pressed={active() ? 'true' : 'false'}
                              title={label()}
                              data-active={active() ? 'true' : 'false'}
                              class="dc-swatch-card dc-piece-cell items-center justify-center"
                              style={{
                                padding: '5px',
                                ...(active() ? PALETTE_ACTIVE_STYLE : undefined),
                              }}
                            >
                              <img
                                src={vis().src}
                                alt={label()}
                                width="32"
                                height="32"
                                decoding="async"
                                draggable={false}
                                class={`h-8 w-8 object-contain ${vis().isPixel ? '[image-rendering:pixelated]' : ''}`}
                                style={{
                                  filter: vis().filter || undefined,
                                  transform: active() ? 'scale(1.14)' : 'scale(1)',
                                  transition: 'transform 150ms cubic-bezier(0.23, 1, 0.32, 1)',
                                }}
                              />
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </fieldset>
                </div>

                {/* Section 2: Side to move & Tactile Castling (KQkq) PrettyChoice toggles */}
                <div
                  class="space-y-2.5 py-3"
                  style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="label-large on-surface-text">{tr('Side to move', 'Turno al mover')}</span>
                    <DuPrettyChoice
                      compact
                      ariaLabel={tr('Side to move', 'Turno al mover')}
                      value={turn()}
                      onChange={(nextTurn) => {
                        setTurn(nextTurn);
                        syncFenFromState(squares(), nextTurn, castling());
                      }}
                      options={turnOptions()}
                    />
                  </div>

                  <div class="space-y-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="body-small on-surface-variant-text">
                        {tr('Castling rights', 'Derechos de enroque')}
                      </span>
                      <DuBadge tone="neutral" size="xs" mono>
                        {castlingSummary()}
                      </DuBadge>
                    </div>
                    <fieldset
                      ref={castleGroupEl}
                      aria-label={tr('Castling rights (KQkq)', 'Derechos de enroque (KQkq)')}
                      class="pretty-choice-group is-compact grid w-full grid-cols-2 sm:grid-cols-4"
                      style={{ border: 'none', margin: 0, 'min-inline-size': 0 }}
                    >
                      <For each={CASTLING_OPTIONS}>
                        {(c, idx) => {
                          const active = () => castling()[c.id];
                          return (
                            <button
                              type="button"
                              data-castle={c.id}
                              aria-pressed={active() ? 'true' : 'false'}
                              aria-label={lang() === 'es' ? c.ariaEs : c.ariaEn}
                              title={lang() === 'es' ? c.ariaEs : c.ariaEn}
                              onClick={() => toggleCastle(c.id)}
                              onKeyDown={(e) => handleCastleKeyDown(e, idx())}
                              class={`pretty-choice justify-center gap-1.5 whitespace-nowrap ${
                                active() ? 'is-selected' : ''
                              }`}
                            >
                              <span
                                class="inline-flex h-4 w-4 items-center justify-center rounded-[4px] text-[10.5px] font-bold tabular-nums"
                                style={{
                                  'font-family': 'var(--app-mono-font)',
                                  background: active()
                                    ? 'color-mix(in oklab, var(--md-sys-color-primary) 18%, transparent)'
                                    : 'color-mix(in oklab, var(--md-sys-color-on-surface) 8%, transparent)',
                                  color: active() ? 'var(--md-sys-color-primary)' : 'inherit',
                                }}
                                aria-hidden="true"
                              >
                                {c.id}
                              </span>
                              <span>{c.short}</span>
                            </button>
                          );
                        }}
                      </For>
                    </fieldset>
                  </div>
                </div>

                {/* Section 3: Live FEN with instant validation + guarded Copy FEN */}
                <div
                  class="space-y-1.5 pt-3"
                  style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                >
                  <label class="label-medium on-surface-variant-text block" for="board-setup-fen">
                    {tr('Live FEN', 'Cadena FEN en vivo')}
                  </label>
                  <div class="flex items-center gap-1.5">
                    <input
                      ref={fenInputEl}
                      id="board-setup-fen"
                      type="text"
                      spellcheck={false}
                      autocomplete="off"
                      aria-invalid={!validation().ok ? 'true' : 'false'}
                      aria-describedby="board-setup-fen-status"
                      value={fenInput()}
                      onInput={(e) => {
                        const val = e.currentTarget.value;
                        setFenInput(val);
                        const parts = val.trim().split(/\s+/);
                        if (parts[0] && parts[0].split('/').length === 8) {
                          const parsed = parseFenBoard(val);
                          setSquares(parsed.squares);
                          setTurn(parsed.turn);
                          setCastling(parsed.castling);
                        }
                      }}
                      onPaste={() => {
                        queueMicrotask(() => {
                          if (!validation().ok) {
                            triggerErrorShake(fenInputEl);
                          }
                        });
                      }}
                      onBlur={() => {
                        if (fenInput().trim() && !validation().ok) {
                          triggerErrorShake(fenInputEl);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleApply();
                        }
                      }}
                      class="style-2 flex-1 min-w-0 tabular-nums"
                      style={{
                        'font-family': 'var(--app-mono-font)',
                        'font-size': '12px',
                        ...(!validation().ok
                          ? { 'box-shadow': '0 0 0 1.5px var(--md-sys-color-error) inset' }
                          : undefined),
                      }}
                    />
                    <DuTooltip text={tr('Copy FEN', 'Copiar FEN')}>
                      {(hintId) => (
                        <DuIconSwapButton
                          iconOnly
                          disabled={!fenInput().trim()}
                          interestFor={hintId}
                          ariaLabel={tr('Copy FEN', 'Copiar FEN')}
                          icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={copyFen}
                          class="dc-tool-btn dc-tool-btn--tonal dc-tool-btn--icon shrink-0 h-[34px] w-[34px]"
                        />
                      )}
                    </DuTooltip>
                  </div>
                  <div id="board-setup-fen-status" aria-live="polite" class="flex items-start gap-2 pt-0.5">
                    <DuBadge
                      tone={validation().ok ? 'success' : 'warning'}
                      size="xs"
                      icon={
                        validation().ok
                          ? () => <CheckCircle2 class="h-3 w-3 shrink-0" aria-hidden="true" />
                          : undefined
                      }
                      dot={!validation().ok}
                    >
                      {validation().ok ? tr('Valid', 'Válida') : tr('Invalid FEN', 'FEN inválida')}
                    </DuBadge>
                    <span class="body-small on-surface-variant-text leading-snug">
                      {validation().message}
                    </span>
                  </div>
                </div>
              </div>

              <div class="d2-confirm-actions pt-1">
                <button type="button" onClick={props.onClose} class="dc-tool-btn dc-tool-btn--tonal">
                  {tr('Cancel', 'Cancelar')}
                </button>
                <button
                  type="button"
                  aria-disabled={!validation().ok ? 'true' : undefined}
                  onClick={handleApply}
                  class={`style-7 slim rounded primary-container on-primary-container-text anim-ripple ${
                    !validation().ok ? 'opacity-60' : ''
                  }`}
                >
                  {tr('Apply position', 'Aplicar posición')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </Show>
    </DuModal>
  );
}
