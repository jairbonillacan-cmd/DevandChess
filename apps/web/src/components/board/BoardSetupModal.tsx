import { Chess } from 'chess.js';
import { CheckCircle2, Eraser, FlipVertical2, RotateCcw, Trash2, X } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { getBoardThemeMeta, pieceSvgUrl } from '../../lib/boardPrefs';
import { lang, tr } from '../../lib/i18n';
import { boardPrefs, showToast } from '../../store/appStore';
import { DuModal, DuPrettyChoice } from '../devand/DevandPrimitives';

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

const WHITE_PALETTE = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'] as const;
const BLACK_PALETTE = ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'] as const;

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

function pieceLabel(code: string): string {
  return (lang() === 'es' ? PIECE_LABELS_ES[code] : PIECE_LABELS_EN[code]) ?? code;
}

function fenCharToCode(ch: string): string | null {
  const isWhite = ch === ch.toUpperCase();
  const upper = ch.toUpperCase();
  if (!'KQRBNP'.includes(upper)) return null;
  return `${isWhite ? 'w' : 'b'}${upper}`;
}

function codeToFenChar(code: string): string {
  const letter = code[1] ?? 'P';
  return code[0] === 'w' ? letter.toUpperCase() : letter.toLowerCase();
}

function parseFenBoard(fen: string): {
  squares: Record<string, string>;
  turn: 'w' | 'b';
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean };
} {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || '8/8/8/8/8/8/8/8';
  const turn: 'w' | 'b' = parts[1] === 'b' ? 'b' : 'w';
  const castleStr = parts[2] || '-';
  const squares: Record<string, string> = {};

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
  squares: Record<string, string>,
  turn: 'w' | 'b',
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean }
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

export function BoardSetupModal(props: BoardSetupModalProps) {
  const [squares, setSquares] = createSignal<Record<string, string>>({});
  const [turn, setTurn] = createSignal<'w' | 'b'>('w');
  const [castling, setCastling] = createSignal({ K: true, Q: true, k: true, q: true });
  const [selectedTool, setSelectedTool] = createSignal<string>('wQ');
  const [flipped, setFlipped] = createSignal(false);
  const [fenInput, setFenInput] = createSignal(START_FEN);
  const [painting, setPainting] = createSignal(false);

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
    nextSq: Record<string, string>,
    nextTurn: 'w' | 'b',
    nextCast: { K: boolean; Q: boolean; k: boolean; q: boolean }
  ) => {
    setFenInput(serializeFen(nextSq, nextTurn, nextCast));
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

  const validation = createMemo(() => {
    const fen = fenInput().trim();
    const vals = Object.values(squares());
    const wKings = vals.filter((v) => v === 'wK').length;
    const bKings = vals.filter((v) => v === 'bK').length;
    if (wKings !== 1 || bKings !== 1) {
      return {
        ok: false,
        message: tr(
          'Place exactly one White King and one Black King.',
          'Coloca exactamente un Rey blanco y un Rey negro.'
        ),
      };
    }
    try {
      new Chess(fen);
      return {
        ok: true,
        message: tr('Legal position ready to analyze.', 'Posición legal lista para analizar.'),
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : tr('Invalid FEN for engine.', 'FEN no válida para el motor.'),
      };
    }
  });

  const themeMeta = createMemo(() => getBoardThemeMeta(boardPrefs().boardTheme));
  const pieceSet = () => boardPrefs().pieceSet;

  const displayRanks = () => (flipped() ? [...RANKS].reverse() : [...RANKS]);
  const displayFiles = () => (flipped() ? [...FILES].reverse() : [...FILES]);

  const toggleCastle = (key: 'K' | 'Q' | 'k' | 'q') => {
    const next = { ...castling(), [key]: !castling()[key] };
    setCastling(next);
    syncFenFromState(squares(), turn(), next);
  };

  const handleApply = () => {
    if (!validation().ok) {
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
                  'Pick a piece or the eraser, then click or drag across squares.',
                  'Selecciona una pieza o el borrador y haz clic o arrastra sobre el tablero.'
                )}
              </p>
            </div>
            <button
              type="button"
              class="style-7 for-icon small rounded clear"
              aria-label={tr('Close board setup', 'Cerrar editor de posición')}
              onClick={props.onClose}
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <div class="flex flex-col items-center gap-2.5 lg:col-span-6">
              <div
                class="grid aspect-square w-full max-w-[340px] grid-cols-8 overflow-hidden rounded-[10px] select-none"
                style={{
                  'box-shadow':
                    '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 8%, transparent), 0 12px 32px -12px rgba(0, 0, 0, 0.45)',
                }}
              >
                <For each={displayRanks()}>
                  {(rank) => (
                    <For each={displayFiles()}>
                      {(file) => {
                        const sq = `${file}${rank}`;
                        const isLight = (FILES.indexOf(file) + Number(rank)) % 2 === 1;
                        const pieceCode = () => squares()[sq];
                        return (
                          <button
                            type="button"
                            aria-label={`${tr('Square', 'Casilla')} ${sq}${pieceCode() ? ` (${pieceLabel(pieceCode()!)})` : ''}`}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              applySquarePaint(sq);
                              setPainting(true);
                            }}
                            onPointerEnter={() => {
                              if (painting()) applySquarePaint(sq);
                            }}
                            class="relative flex aspect-square items-center justify-center p-0.5 transition-opacity hover:opacity-90"
                            style={{
                              border: 'none',
                              cursor: selectedTool() === 'erase' ? 'not-allowed' : 'pointer',
                              background: isLight ? themeMeta().light : themeMeta().dark,
                            }}
                          >
                            <Show when={pieceCode()}>
                              {(code) => (
                                <img
                                  src={pieceSvgUrl(pieceSet(), code())}
                                  alt={pieceLabel(code())}
                                  class="pointer-events-none h-[88%] w-[88%] object-contain"
                                  draggable={false}
                                />
                              )}
                            </Show>
                          </button>
                        );
                      }}
                    </For>
                  )}
                </For>
              </div>

              <div class="simple-container wrap justify-center gap-8">
                <button
                  type="button"
                  onClick={() => loadFromFen(START_FEN)}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  <RotateCcw class="h-3.5 w-3.5" />
                  <span>{tr('Starting position', 'Posición inicial')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => loadFromFen(EMPTY_FEN)}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  <span>{tr('Clear board', 'Vaciar tablero')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlipped((v) => !v)}
                  class="style-7 slim rounded surface-container anim-ripple"
                >
                  <FlipVertical2 class="h-3.5 w-3.5" />
                  <span>{tr('Flip', 'Voltear')}</span>
                </button>
              </div>
            </div>

            <div class="space-y-3 lg:col-span-6">
              <div class="content-box surface-container-low border-radius-20 padding-12 gap-8">
                <div class="simple-container justify-between align-center">
                  <span class="label-large on-surface-text">{tr('Piece palette', 'Paleta de piezas')}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedTool('erase')}
                    class="style-2 playful"
                    {...(selectedTool() === 'erase' ? { active: '' } : {})}
                    style={{ padding: '5px 10px', 'font-size': '12px' }}
                  >
                    <Eraser class="h-3.5 w-3.5" />
                    <span>{tr('Eraser', 'Borrador')}</span>
                  </button>
                </div>

                <div class="space-y-1.5">
                  <div class="grid grid-cols-6 gap-1.5">
                    <For each={WHITE_PALETTE}>
                      {(code) => (
                        <button
                          type="button"
                          onClick={() => setSelectedTool(code)}
                          aria-label={pieceLabel(code)}
                          title={pieceLabel(code)}
                          data-active={selectedTool() === code ? 'true' : 'false'}
                          class="dc-swatch-card items-center justify-center"
                          style={{
                            padding: '5px',
                            background:
                              'linear-gradient(135deg, rgba(226, 231, 236, 0.96) 50%, rgba(146, 166, 178, 0.96) 50%)',
                          }}
                        >
                          <img src={pieceSvgUrl(pieceSet(), code)} alt={pieceLabel(code)} class="h-8 w-8" />
                        </button>
                      )}
                    </For>
                  </div>

                  <div class="grid grid-cols-6 gap-1.5">
                    <For each={BLACK_PALETTE}>
                      {(code) => (
                        <button
                          type="button"
                          onClick={() => setSelectedTool(code)}
                          aria-label={pieceLabel(code)}
                          title={pieceLabel(code)}
                          data-active={selectedTool() === code ? 'true' : 'false'}
                          class="dc-swatch-card items-center justify-center"
                          style={{
                            padding: '5px',
                            background:
                              'linear-gradient(135deg, rgba(226, 231, 236, 0.96) 50%, rgba(146, 166, 178, 0.96) 50%)',
                          }}
                        >
                          <img src={pieceSvgUrl(pieceSet(), code)} alt={pieceLabel(code)} class="h-8 w-8" />
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </div>

              <div class="content-box surface-container-low border-radius-20 padding-12 gap-10">
                <div class="simple-container justify-between align-center wrap gap-8">
                  <span class="label-large on-surface-text">{tr('Side to move', 'Turno al mover')}</span>
                  <DuPrettyChoice
                    ariaLabel={tr('Side to move', 'Turno al mover')}
                    value={turn()}
                    onChange={(v) => {
                      setTurn(v);
                      syncFenFromState(squares(), v, castling());
                    }}
                    options={[
                      { id: 'w', label: tr('White', 'Blancas') },
                      { id: 'b', label: tr('Black', 'Negras') },
                    ]}
                  />
                </div>

                <div class="space-y-2">
                  <div class="label-medium on-surface-variant-text">
                    {tr('Castling rights', 'Derechos de enroque')}
                  </div>
                  <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <For
                      each={[
                        { id: 'K' as const, label: tr('White O-O', 'Blancas O-O') },
                        { id: 'Q' as const, label: tr('White O-O-O', 'Blancas O-O-O') },
                        { id: 'k' as const, label: tr('Black O-O', 'Negras O-O') },
                        { id: 'q' as const, label: tr('Black O-O-O', 'Negras O-O-O') },
                      ]}
                    >
                      {(c) => (
                        <button
                          type="button"
                          onClick={() => toggleCastle(c.id)}
                          class="style-2"
                          {...(castling()[c.id] ? { active: '' } : {})}
                          style={{ padding: '6px 8px', 'font-size': '12px' }}
                        >
                          {c.label}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div class="du-field-group">
                  <label class="du-field-label" for="board-setup-fen">
                    {tr('Live FEN', 'Cadena FEN en vivo')}
                  </label>
                  <input
                    id="board-setup-fen"
                    type="text"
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
                    class="style-2 full-width tabular-nums"
                    style={{ 'font-family': 'var(--app-mono-font)', 'font-size': '12px' }}
                  />
                  <div
                    class="body-small mt-1 flex items-center gap-1.5"
                    style={{
                      color: validation().ok ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-alert)',
                    }}
                  >
                    <Show when={validation().ok}>
                      <CheckCircle2 class="h-3.5 w-3.5 shrink-0" />
                    </Show>
                    <span>{validation().message}</span>
                  </div>
                </div>
              </div>

              <div class="d2-confirm-actions pt-1">
                <button type="button" onClick={props.onClose} class="style-7 slim rounded surface-container">
                  {tr('Cancel', 'Cancelar')}
                </button>
                <button
                  type="button"
                  disabled={!validation().ok}
                  onClick={handleApply}
                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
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
