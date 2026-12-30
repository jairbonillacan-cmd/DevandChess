import { RotateCcw, SquarePen, X } from 'lucide-solid';
import { For, Show } from 'solid-js';
import { DuHoldButton, DuTooltip, triggerSpringPop } from '../../components/devand/DevandPrimitives';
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
                      onClick={(e) => {
                        if (!active()) triggerSpringPop(e.currentTarget);
                        props.onToggleNag(n.symbol);
                      }}
                      class="dc-nag-pill active:scale-95"
                      style={
                        active()
                          ? {
                              color: n.color,
                              background: `color-mix(in oklab, ${n.color} 15%, var(--bg-elevated))`,
                              'border-color': `color-mix(in oklab, ${n.color} 42%, transparent)`,
                            }
                          : { color: n.color }
                      }
                    >
                      {n.symbol}
                    </button>
                  )}
                </DuTooltip>
              );
            }}
          </For>
        </div>

        <DuHoldButton
          compact
          label={tr('Hold to clear', 'Mantén para limpiar')}
          confirmedLabel={tr('Board cleared', 'Tablero reiniciado')}
          icon={() => <RotateCcw class="h-3 w-3" aria-hidden="true" />}
          onConfirm={props.onResetTab}
        />
      </div>

      <div class="relative flex items-center">
        <input
          type="text"
          name="move-comment"
          autocomplete="off"
          value={props.currentComment}
          onInput={(e) => props.onUpdateComment(e.currentTarget.value)}
          placeholder={tr('Add a note for this move…', 'Comentar esta jugada…')}
          aria-label={tr('Comment for current move', 'Comentario para la jugada actual')}
          class="style-2 full-width"
          style={{
            'min-block-size': '32px',
            padding: props.currentComment ? '5px 30px 5px 10px' : '5px 10px',
            'font-size': '12.5px',
          }}
        />
        <Show when={props.currentComment.length > 0}>
          <div class="absolute right-1.5 flex items-center">
            <DuTooltip text={tr('Clear comment', 'Borrar comentario')}>
              {(hintId) => (
                <button
                  type="button"
                  {...({ interestfor: hintId } as Record<string, string>)}
                  onClick={() => props.onUpdateComment('')}
                  aria-label={tr('Clear comment', 'Borrar comentario')}
                  class="dc-tool-btn dc-tool-btn--icon"
                  style={{ 'inline-size': '22px', 'block-size': '22px' }}
                >
                  <X class="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </DuTooltip>
          </div>
        </Show>
      </div>
    </section>
  );
}
