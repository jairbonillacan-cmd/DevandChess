import { RotateCcw, SquarePen } from 'lucide-solid';
import { For } from 'solid-js';
import { DuHoldConfirmButton, DuTooltip } from '../../components/devand/DevandPrimitives';
import { lang, tr } from '../../lib/i18n';
import { NAG_OPTIONS, type NagSymbol } from './types';

export interface AnalysisAnnotationPanelProps {
  currentNag: NagSymbol | undefined;
  currentComment: string;
  onToggleNag: (sym: NagSymbol) => void;
  onUpdateComment: (text: string) => void;
  onResetTab: () => void;
}

export function AnalysisAnnotationPanel(props: AnalysisAnnotationPanelProps) {
  return (
    <section class="content-box surface-container-low gap-8" style={{ padding: '12px 14px' }}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="simple-container align-center gap-1">
          <SquarePen class="h-3.5 w-3.5 outline-text mr-1" aria-hidden="true" />
          <For each={NAG_OPTIONS}>
            {(n) => {
              const active = () => props.currentNag === n.symbol;
              const tip = () => (lang() === 'es' ? n.labelEs : n.labelEn);
              return (
                <DuTooltip text={tip()}>
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      data-active={active() ? 'true' : 'false'}
                      aria-pressed={active() ? 'true' : 'false'}
                      aria-label={`${n.symbol} ${tip()}`}
                      onClick={() => props.onToggleNag(n.symbol)}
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

        <DuHoldConfirmButton
          label={tr('Hold to clear', 'Mantén para limpiar')}
          confirmedLabel={tr('Board cleared', 'Tablero reiniciado')}
          icon={() => <RotateCcw class="h-3 w-3" />}
          onConfirm={props.onResetTab}
          class="py-1 px-2 text-[11.5px]"
        />
      </div>

      <input
        type="text"
        name="move-comment"
        autocomplete="off"
        value={props.currentComment}
        onInput={(e) => props.onUpdateComment(e.currentTarget.value)}
        placeholder={tr('Add a note for this move…', 'Comentar esta jugada…')}
        aria-label={tr('Comment for current move', 'Comentario para la jugada actual')}
        class="style-2 full-width"
        style={{ 'min-block-size': '32px', padding: '5px 10px', 'font-size': '12.5px' }}
      />
    </section>
  );
}
