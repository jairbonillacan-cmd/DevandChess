import { FileUp, X } from 'lucide-solid';
import { lazy, Show, Suspense } from 'solid-js';
import { DuModal } from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';

const LazyBoardStudio = lazy(() =>
  import('../../components/board/BoardStudio').then((m) => ({ default: m.BoardStudio }))
);

export interface AnalysisImportModalProps {
  open: boolean;
  originEl: HTMLElement | null;
  value: string;
  onInput: (val: string) => void;
  onClose: () => void;
  onPickFile: () => void;
  onSubmit: () => void;
}

export function AnalysisImportModal(props: AnalysisImportModalProps) {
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
          rows={5}
          name="pgn-fen-import"
          spellcheck={false}
          value={props.value}
          onInput={(e) => props.onInput(e.currentTarget.value)}
          placeholder={tr(
            '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5… or a FEN string',
            '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5… o una posición FEN'
          )}
          aria-label={tr('PGN or FEN text', 'Texto PGN o FEN')}
          class="style-2 du-autogrow full-width"
          style={{ 'min-block-size': '116px' }}
        />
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
            onClick={props.onSubmit}
            class="style-7 slim rounded primary-container on-primary-container-text"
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
          <Suspense
            fallback={<div class="h-48 rounded-xl surface-container-low opacity-60" aria-busy="true" />}
          >
            <LazyBoardStudio compact />
          </Suspense>
        </Show>
      </div>
    </DuModal>
  );
}

export interface AnalysisRenameModalProps {
  open: boolean;
  value: string;
  onInput: (val: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export function AnalysisRenameModal(props: AnalysisRenameModalProps) {
  return (
    <DuModal
      open={props.open}
      onClose={props.onClose}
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
          name="rename-tab"
          autocomplete="off"
          value={props.value}
          onInput={(e) => props.onInput(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') props.onSave();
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
            class="style-7 slim rounded primary-container on-primary-container-text"
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </DuModal>
  );
}
