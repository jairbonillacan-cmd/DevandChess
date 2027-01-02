import {
  ClipboardCopy,
  Copy,
  Download,
  FileUp,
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
  onOpenBoardStudio: (originEl: HTMLElement) => void;
  onSaveGame: () => Promise<boolean>;
}

export function AnalysisToolbarActions(props: AnalysisToolbarActionsProps) {
  return (
    <div class="dc-action-strip flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible">
      <DuSplitButton
        compact
        class="shrink-0"
        label={tr('Import PGN', 'Importar PGN')}
        ariaMenuLabel={tr('Import PGN or board options', 'Opciones de importación de PGN o tablero')}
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

      <span aria-hidden="true" class="hidden sm:block h-4 w-px shrink-0 bg-[var(--border-subtle)] mx-0.5" />

      <DuTooltip text={tr('Copy annotated PGN', 'Copiar PGN anotado')}>
        {(hintId) => (
          <DuIconSwapButton
            label="PGN"
            swappedLabel="PGN"
            icon={() => <Copy class="h-3.5 w-3.5" />}
            ariaLabel={tr('Copy annotated PGN', 'Copiar PGN anotado')}
            interestFor={hintId}
            class="dc-tool-btn dc-tool-btn--compact shrink-0"
            onClick={props.onCopyPgn}
          />
        )}
      </DuTooltip>

      <DuTooltip text={tr('Copy current FEN', 'Copiar FEN actual')}>
        {(hintId) => (
          <DuIconSwapButton
            label="FEN"
            swappedLabel="FEN"
            icon={() => <ClipboardCopy class="h-3.5 w-3.5" />}
            ariaLabel={tr('Copy current FEN', 'Copiar FEN actual')}
            interestFor={hintId}
            class="dc-tool-btn dc-tool-btn--compact shrink-0"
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
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
            aria-label={tr('Download PGN file', 'Descargar archivo PGN')}
          >
            <Download class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </DuTooltip>

      <span aria-hidden="true" class="hidden sm:block h-4 w-px shrink-0 bg-[var(--border-subtle)] mx-0.5" />

      <DuTooltip text={tr('Board setup editor', 'Editor de posición')}>
        {(hintId) => (
          <button
            type="button"
            {...({ interestfor: hintId } as Record<string, string>)}
            onClick={(e) => props.onOpenSetup(e.currentTarget, false)}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
            aria-label={tr('Open board setup', 'Abrir editor de posición')}
          >
            <Grid2x2 class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </DuTooltip>

      <DuTooltip text={tr('Customize board & pieces', 'Personalizar tablero y piezas')}>
        {(hintId) => (
          <button
            type="button"
            {...({ interestfor: hintId } as Record<string, string>)}
            onClick={(e) => props.onOpenBoardStudio(e.currentTarget)}
            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--icon shrink-0"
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
        class="dc-tool-btn dc-tool-btn--compact shrink-0"
      />
    </div>
  );
}
