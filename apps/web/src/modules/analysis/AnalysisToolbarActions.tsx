import {
  ClipboardCopy,
  Copy,
  Download,
  FileUp,
  FlipVertical2,
  Grid2x2,
  Plus,
  Save,
  SlidersHorizontal,
  Upload,
} from 'lucide-solid';
import {
  DuAsyncButton,
  DuIconSwapButton,
  DuSplitButton,
  DuTooltip,
} from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';

export interface AnalysisToolbarActionsProps {
  onOpenImport: (originEl: HTMLElement) => void;
  onPickPgnFile: () => void;
  onNewStartingTab: () => void;
  onOpenSetup: (originEl: HTMLElement, startEmpty: boolean) => void;
  onCopyPgn: () => void;
  onCopyFen: () => void;
  onDownloadPgn: () => void;
  onFlipBoard: () => void;
  onOpenBoardStudio: (originEl: HTMLElement) => void;
  onSaveGame: () => Promise<boolean>;
}

export function AnalysisToolbarActions(props: AnalysisToolbarActionsProps) {
  return (
    <div class="dc-action-strip">
      <DuSplitButton
        compact
        label={tr('Import PGN', 'Importar PGN')}
        icon={() => <Upload class="h-3.5 w-3.5" />}
        onPrimaryClick={(el) => props.onOpenImport(el)}
        options={[
          {
            id: 'paste',
            label: tr('Paste PGN or FEN', 'Pegar PGN o FEN'),
            icon: () => <Upload class="h-3.5 w-3.5" />,
            onSelect: (el) => props.onOpenImport(el),
          },
          {
            id: 'file',
            label: tr('Load .pgn file', 'Cargar archivo .pgn'),
            icon: () => <FileUp class="h-3.5 w-3.5" />,
            onSelect: props.onPickPgnFile,
          },
          {
            id: 'start',
            label: tr('New starting board', 'Nueva posición inicial'),
            icon: () => <Plus class="h-3.5 w-3.5" />,
            onSelect: props.onNewStartingTab,
          },
          {
            id: 'empty',
            label: tr('Empty board setup', 'Tablero vacío (Editor)'),
            icon: () => <Grid2x2 class="h-3.5 w-3.5" />,
            onSelect: (el) => props.onOpenSetup(el, true),
          },
        ]}
      />

      <DuTooltip text={tr('Copy annotated PGN', 'Copiar PGN anotado')}>
        {(hintId) => (
          <DuIconSwapButton
            label="PGN"
            swappedLabel={t('common.copied')}
            icon={() => <Copy class="h-3.5 w-3.5" />}
            ariaLabel={tr('Copy annotated PGN', 'Copiar PGN anotado')}
            interestFor={hintId}
            class="dc-tool-btn dc-tool-btn--compact"
            onClick={props.onCopyPgn}
          />
        )}
      </DuTooltip>

      <DuTooltip text={tr('Copy current FEN', 'Copiar FEN actual')}>
        {(hintId) => (
          <DuIconSwapButton
            label="FEN"
            swappedLabel={t('common.copied')}
            icon={() => <ClipboardCopy class="h-3.5 w-3.5" />}
            ariaLabel={tr('Copy current FEN', 'Copiar FEN actual')}
            interestFor={hintId}
            class="dc-tool-btn dc-tool-btn--compact"
            onClick={props.onCopyFen}
          />
        )}
      </DuTooltip>

      <DuTooltip text={tr('Download .pgn file', 'Descargar archivo .pgn')}>
        {(hintId) => (
          <button
            type="button"
            {...({ interestfor: hintId } as Record<string, string>)}
            onClick={props.onDownloadPgn}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={tr('Download PGN file', 'Descargar archivo PGN')}
          >
            <Download class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </DuTooltip>

      <DuTooltip text={tr('Board Setup', 'Editor de posición')}>
        {(hintId) => (
          <button
            type="button"
            {...({ interestfor: hintId } as Record<string, string>)}
            onClick={(e) => props.onOpenSetup(e.currentTarget, false)}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={tr('Open board setup', 'Abrir editor de posición')}
          >
            <Grid2x2 class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </DuTooltip>

      <DuTooltip text={tr('Flip board (F)', 'Voltear tablero (F)')}>
        {(hintId) => (
          <button
            type="button"
            {...({ interestfor: hintId } as Record<string, string>)}
            onClick={props.onFlipBoard}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={tr('Flip board', 'Voltear tablero')}
          >
            <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </DuTooltip>

      <DuTooltip text={tr('Board & pieces look', 'Aspecto del tablero y piezas')}>
        {(hintId) => (
          <button
            type="button"
            {...({ interestfor: hintId } as Record<string, string>)}
            onClick={(e) => props.onOpenBoardStudio(e.currentTarget)}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon"
            aria-label={tr('Customize board and pieces', 'Personalizar tablero y piezas')}
          >
            <SlidersHorizontal class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </DuTooltip>

      <DuAsyncButton
        label={t('common.save')}
        loadingLabel={t('common.saving')}
        successLabel={t('common.saved')}
        icon={() => <Save class="h-3.5 w-3.5" />}
        onAction={props.onSaveGame}
        class="dc-tool-btn dc-tool-btn--compact"
      />
    </div>
  );
}
