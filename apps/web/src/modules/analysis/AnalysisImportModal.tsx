import { Chess } from 'chess.js';
import { FileUp, X } from 'lucide-solid';
import { createEffect, createMemo, createUniqueId, lazy, onCleanup, Show, Suspense } from 'solid-js';
import {
  DuBadge,
  DuModal,
  DuSkeletonReveal,
  triggerErrorShake,
} from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';

const LazyBoardStudio = lazy(() =>
  import('../../components/board/BoardStudio').then((m) => ({ default: m.BoardStudio }))
);

type ImportDetection =
  | { kind: 'empty' }
  | { kind: 'fen'; turn: 'w' | 'b' }
  | { kind: 'pgn'; fullMoves: number; hasCustomFen: boolean; meta: string }
  | { kind: 'invalid'; looksLikeFen: boolean };

function detectPgnOrFen(raw: string): ImportDetection {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'empty' };

  const looksLikeFen = trimmed.split('/').length === 8 && !trimmed.includes('1.');
  if (looksLikeFen && trimmed.split(/\s+/).length >= 4) {
    try {
      const board = new Chess(trimmed);
      return { kind: 'fen', turn: board.turn() };
    } catch {
      // Fall through to PGN parser in case input is not a valid FEN
    }
  }

  try {
    const loader = new Chess();
    loader.loadPgn(trimmed);
    const hdr = loader.header();
    const hasCustomFen = Boolean(hdr.FEN);
    if (hdr.FEN) {
      // Validate header FEN so live status matches parsePgnOrFenToTabData 1:1
      new Chess(hdr.FEN);
    }
    const plies = loader.history().length;
    const fullMoves = Math.ceil(plies / 2);
    const white = hdr.White && hdr.White !== '?' ? hdr.White : '';
    const black = hdr.Black && hdr.Black !== '?' ? hdr.Black : '';
    const meta = white && black ? `${white} – ${black}` : hdr.Event && hdr.Event !== '?' ? hdr.Event : '';
    return { kind: 'pgn', fullMoves, hasCustomFen, meta };
  } catch {
    return { kind: 'invalid', looksLikeFen };
  }
}

const isMacPlatform =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

export interface AnalysisImportModalProps {
  open: boolean;
  originEl: HTMLElement | null;
  value: string;
  onInput: (val: string) => void;
  onClose: () => void;
  onPickFile: () => void;
  onSubmit: () => boolean;
}

export function AnalysisImportModal(props: AnalysisImportModalProps) {
  let textareaEl: HTMLTextAreaElement | undefined;
  const statusId = `dc-import-status-${createUniqueId()}`;

  createEffect(() => {
    if (!props.open) return;
    let rafId = 0;
    const timer = window.setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        textareaEl?.focus({ preventScroll: true });
      });
    }, 60);
    onCleanup(() => {
      window.clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    });
  });

  const detection = createMemo<ImportDetection>(() => {
    if (!props.open) return { kind: 'empty' };
    return detectPgnOrFen(props.value);
  });

  const detectionBadge = createMemo(() => {
    const det = detection();
    if (det.kind === 'fen') {
      const turnText =
        det.turn === 'w' ? tr('White to move', 'Juegan blancas') : tr('Black to move', 'Juegan negras');
      return {
        tone: 'success' as const,
        label: tr(`Valid FEN · ${turnText}`, `FEN válido · ${turnText}`),
        meta: '',
      };
    }
    if (det.kind === 'pgn') {
      if (det.fullMoves > 0) {
        const movesLabel =
          det.fullMoves === 1
            ? tr('1 move', '1 jugada')
            : tr(`${det.fullMoves} moves`, `${det.fullMoves} jugadas`);
        return {
          tone: 'success' as const,
          label: tr(`Valid PGN · ${movesLabel}`, `PGN válido · ${movesLabel}`),
          meta: det.meta,
        };
      }
      if (det.hasCustomFen) {
        return {
          tone: 'success' as const,
          label: tr('Valid PGN · Custom FEN', 'PGN válido · FEN inicial'),
          meta: det.meta,
        };
      }
      return {
        tone: 'success' as const,
        label: tr('Valid PGN · 0 moves', 'PGN válido · 0 jugadas'),
        meta: det.meta,
      };
    }
    if (det.kind === 'invalid') {
      return {
        tone: 'danger' as const,
        label: det.looksLikeFen
          ? tr('Invalid FEN string', 'Cadena FEN inválida')
          : tr('Invalid PGN or FEN', 'PGN o FEN inválido'),
        meta: '',
      };
    }
    return null;
  });

  const handleSubmit = () => {
    if (!props.value.trim()) {
      triggerErrorShake(textareaEl);
      textareaEl?.focus({ preventScroll: true });
      return;
    }
    const ok = props.onSubmit();
    if (ok === false) {
      triggerErrorShake(textareaEl);
      textareaEl?.focus({ preventScroll: true });
    }
  };

  return (
    <DuModal
      open={props.open}
      onClose={props.onClose}
      originEl={props.originEl}
      variant="liquid-goo"
      size="slim"
      title={tr('Import PGN or FEN', 'Importar PGN o FEN')}
    >
      <div class="d2-create-task">
        <div class="d2-create-task-head">
          <h2 class="title-medium on-surface-text">{tr('Import PGN or FEN', 'Importar PGN o FEN')}</h2>
          <button
            type="button"
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={t('common.close')}
            onClick={props.onClose}
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p class="body-small outline-text" style={{ margin: 0 }}>
          {tr(
            'Paste a PGN game or FEN string to open it in your analysis workspace.',
            'Pega una partida PGN o una cadena FEN para abrirla en una pestaña de análisis.'
          )}
        </p>
        <textarea
          ref={textareaEl}
          autofocus
          rows={5}
          name="pgn-fen-import"
          spellcheck={false}
          value={props.value}
          onInput={(e) => props.onInput(e.currentTarget.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={tr(
            '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5… or a FEN string',
            '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5… o una posición FEN'
          )}
          aria-label={tr('PGN or FEN text', 'Texto PGN o FEN')}
          aria-describedby={statusId}
          aria-invalid={detection().kind === 'invalid' ? 'true' : undefined}
          class="style-2 du-autogrow full-width"
          style={{ 'min-block-size': '116px' }}
        />
        <div
          id={statusId}
          role="status"
          aria-live="polite"
          class="flex min-h-[22px] items-center justify-between gap-2"
        >
          <div class="flex min-w-0 flex-1 items-center gap-2">
            <Show
              when={detectionBadge()}
              fallback={
                <span class="text-[11px] text-[var(--text-muted)] truncate">
                  {tr(
                    'Auto-detects PGN games and FEN positions',
                    'Detecta partidas PGN y posiciones FEN al instante'
                  )}
                </span>
              }
            >
              {(badge) => (
                <>
                  <DuBadge tone={badge().tone} size="xs" dot class="shrink-0">
                    {badge().label}
                  </DuBadge>
                  <Show when={badge().meta}>
                    <span class="truncate text-[11px] text-[var(--text-muted)]">{badge().meta}</span>
                  </Show>
                </>
              )}
            </Show>
          </div>
          <span class="hidden sm:inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] shrink-0">
            <kbd class="dc-kbd">{isMacPlatform ? '⌘↵' : 'Ctrl+↵'}</kbd>
          </span>
        </div>
        <div class="d2-confirm-actions">
          <button type="button" onClick={props.onPickFile} class="dc-tool-btn mr-auto">
            <FileUp class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tr('.pgn file', 'Archivo .pgn')}</span>
          </button>
          <button type="button" onClick={props.onClose} class="dc-tool-btn">
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
          >
            {tr('Load into tab', 'Cargar en pestaña')}
          </button>
        </div>
      </div>
    </DuModal>
  );
}

export interface AnalysisBoardStudioModalProps {
  open: boolean;
  originEl: HTMLElement | null;
  onClose: () => void;
}

export function AnalysisBoardStudioModal(props: AnalysisBoardStudioModalProps) {
  return (
    <DuModal
      open={props.open}
      onClose={props.onClose}
      originEl={props.originEl}
      variant="radial-origin"
      size="increased"
      title={tr('Board & Pieces', 'Tablero y Piezas')}
    >
      <div
        class="space-y-4 p-4 sm:p-5 max-h-[82dvh] overflow-y-auto"
        style={{ 'overscroll-behavior': 'contain' }}
      >
        <div class="simple-container justify-between align-center">
          <h2 class="title-medium on-surface-text" style={{ margin: 0 }}>
            {tr('Board & Pieces', 'Tablero y Piezas')}
          </h2>
          <button
            type="button"
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={t('common.close')}
            onClick={props.onClose}
          >
            <X class="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <Show when={props.open}>
          <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} height="192px" />}>
            <LazyBoardStudio compact />
          </Suspense>
        </Show>
      </div>
    </DuModal>
  );
}

export interface AnalysisRenameModalProps {
  open: boolean;
  originEl?: HTMLElement | null;
  value: string;
  onInput: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export function AnalysisRenameModal(props: AnalysisRenameModalProps) {
  let renameInputEl: HTMLInputElement | undefined;

  createEffect(() => {
    if (!props.open) return;
    let rafId = 0;
    const timer = window.setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        renameInputEl?.focus({ preventScroll: true });
        renameInputEl?.select();
      });
    }, 60);
    onCleanup(() => {
      window.clearTimeout(timer);
      if (rafId) cancelAnimationFrame(rafId);
    });
  });

  return (
    <DuModal
      open={props.open}
      onClose={props.onClose}
      originEl={props.originEl ?? null}
      variant={props.originEl ? 'radial-origin' : 'fade-scale'}
      size="mini"
      title={tr('Rename tab', 'Renombrar pestaña')}
    >
      <div class="d2-create-task">
        <div class="d2-create-task-head">
          <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
            {tr('Rename tab', 'Renombrar pestaña')}
          </h3>
          <button
            type="button"
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={t('common.close')}
            onClick={props.onClose}
          >
            <X class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <input
          ref={renameInputEl}
          autofocus
          type="text"
          name="rename-tab"
          autocomplete="off"
          value={props.value}
          onInput={(e) => props.onInput(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              props.onSave();
            }
          }}
          aria-label={tr('Tab name', 'Nombre de la pestaña')}
          class="style-2 full-width"
          placeholder={tr('Game or study name…', 'Nombre de la partida o estudio…')}
        />
        <div class="d2-confirm-actions">
          <button type="button" onClick={props.onClose} class="dc-tool-btn">
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={props.onSave}
            class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </DuModal>
  );
}
