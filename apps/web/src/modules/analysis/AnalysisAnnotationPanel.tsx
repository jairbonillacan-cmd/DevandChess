import { RotateCcw, SquarePen, X } from 'lucide-solid';
import { createEffect, For, onCleanup, Show } from 'solid-js';
import { DuHoldButton, DuTooltip } from '../../components/devand/DevandPrimitives';
import { isReducedMotionPreferred } from '../../lib/devandRuntime';
import { lang, tr } from '../../lib/i18n';
import { NAG_OPTIONS, type NagSymbol } from './types';

const NAG_TOOLTIPS: Readonly<Record<NagSymbol, { en: string; es: string }>> = {
  '!!': { en: '!! Brilliant', es: '!! Brillante' },
  '!': { en: '! Good', es: '! Buena' },
  '!?': { en: '!? Interesting', es: '!? Interesante' },
  '?!': { en: '?! Dubious', es: '?! Dudosa' },
  '?': { en: '? Mistake', es: '? Error' },
  '??': { en: '?? Blunder', es: '?? Error grave' },
};

const activePopAnimations = new WeakMap<HTMLElement, Animation>();

function getMotionScale(): number {
  if (typeof document === 'undefined') return 1;
  const raw = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')
  );
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

function playNagSpringPop(el: HTMLElement, activating: boolean): void {
  if (isReducedMotionPreferred() || typeof el.animate !== 'function') return;
  activePopAnimations.get(el)?.cancel();
  const scale = getMotionScale();
  const keyframes: Keyframe[] = activating
    ? [
        { transform: 'scale(0.92)' },
        { transform: 'scale(1.12)', offset: 0.46 },
        { transform: 'scale(0.985)', offset: 0.78 },
        { transform: 'scale(1)' },
      ]
    : [{ transform: 'scale(0.94)' }, { transform: 'scale(1.03)', offset: 0.54 }, { transform: 'scale(1)' }];
  const anim = el.animate(keyframes, {
    duration: Math.round((activating ? 230 : 160) * scale),
    easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
  });
  activePopAnimations.set(el, anim);
  const clear = () => {
    if (activePopAnimations.get(el) === anim) activePopAnimations.delete(el);
  };
  anim.onfinish = clear;
  anim.oncancel = clear;
}

const SUPPORTS_FIELD_SIZING =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');

export interface AnalysisAnnotationPanelProps {
  currentNag: NagSymbol | undefined;
  currentComment: string;
  onToggleNag: (sym: NagSymbol) => void;
  onUpdateComment: (text: string) => void;
  onResetTab: () => void;
}

export function AnalysisAnnotationPanel(props: AnalysisAnnotationPanelProps) {
  let commentEl: HTMLTextAreaElement | undefined;
  const pillButtons = new Set<HTMLButtonElement>();

  const syncTextareaHeightFallback = (el: HTMLTextAreaElement | undefined) => {
    if (!el || SUPPORTS_FIELD_SIZING) return;
    el.style.blockSize = 'auto';
    el.style.blockSize = `${Math.min(108, Math.max(34, el.scrollHeight))}px`;
  };

  createEffect(() => {
    const _comment = props.currentComment;
    if (_comment !== undefined) {
      syncTextareaHeightFallback(commentEl);
    }
  });

  onCleanup(() => {
    for (const btn of pillButtons) {
      activePopAnimations.get(btn)?.cancel();
    }
    pillButtons.clear();
  });

  return (
    <section class="content-box surface-container-low gap-8" style={{ padding: '12px 14px' }}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <fieldset
          aria-label={tr('Move annotations (NAG)', 'Anotaciones de jugada (NAG)')}
          class="simple-container align-center flex-wrap gap-1"
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <SquarePen class="mr-1 h-3.5 w-3.5 shrink-0 outline-text" aria-hidden="true" />
          <For each={NAG_OPTIONS}>
            {(n) => {
              const active = () => props.currentNag === n.symbol;
              const tip = () => (lang() === 'es' ? NAG_TOOLTIPS[n.symbol].es : NAG_TOOLTIPS[n.symbol].en);
              return (
                <DuTooltip text={tip()}>
                  {(hintId) => (
                    <button
                      ref={(el) => {
                        pillButtons.add(el);
                      }}
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      data-active={active() ? 'true' : 'false'}
                      aria-pressed={active() ? 'true' : 'false'}
                      aria-label={tip()}
                      onClick={(e) => {
                        playNagSpringPop(e.currentTarget, !active());
                        props.onToggleNag(n.symbol);
                      }}
                      class="dc-nag-pill"
                      style={
                        active()
                          ? {
                              color: n.color,
                              background: `color-mix(in oklab, ${n.color} 15%, var(--bg-elevated))`,
                              'border-color': `color-mix(in oklab, ${n.color} 44%, transparent)`,
                              'box-shadow': `0 0 0 1px color-mix(in oklab, ${n.color} 16%, transparent)`,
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
        </fieldset>

        <DuHoldButton
          compact
          label={tr('Hold to clear', 'Mantén para limpiar')}
          confirmedLabel={tr('Board cleared', 'Tablero reiniciado')}
          title={tr(
            'Hold to reset board and clear annotations',
            'Mantén presionado para reiniciar el tablero y limpiar notas'
          )}
          icon={() => <RotateCcw class="h-3 w-3 shrink-0" aria-hidden="true" />}
          onConfirm={props.onResetTab}
          class="shrink-0"
        />
      </div>

      <div class="relative">
        <textarea
          ref={commentEl}
          rows={1}
          name="move-comment"
          autocomplete="off"
          value={props.currentComment}
          onInput={(e) => {
            props.onUpdateComment(e.currentTarget.value);
            syncTextareaHeightFallback(e.currentTarget);
          }}
          onKeyDown={(e) => {
            if (e.isComposing) return;
            if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          placeholder={tr('Add a note for this move…', 'Comentar esta jugada…')}
          aria-label={tr('Comment for current move', 'Comentario para la jugada actual')}
          class="style-2 du-autogrow block w-full resize-none focus:outline-none focus-visible:outline-2 focus-visible:outline-transparent"
          style={{
            'field-sizing': 'content',
            'min-block-size': '34px',
            'max-block-size': '108px',
            padding: props.currentComment ? '6px 32px 6px 10px' : '6px 10px',
            'font-size': '12.5px',
            'line-height': '1.45',
            'overflow-y': 'auto',
          }}
        />
        <Show when={props.currentComment.length > 0}>
          <div class="absolute top-1.5 right-1.5 flex items-center">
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
