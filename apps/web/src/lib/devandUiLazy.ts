/**
 * Narrow static re-export surface over `devand-ui` so dynamic `import('./devandUiLazy')`
 * allows Rollup to tree-shake unused barrels (`themes-data.js` 84 KB, `modals.js` 76 KB,
 * `theme.js` 7.7 KB, and unused showcase widgets) to 0 bytes while preserving 1:1 runtime helpers.
 */
import {
  closeModal,
  createToastHost,
  flowIn,
  initDetailsNameFallback,
  initFocusgroupMenuFallback,
  initScrollProgressFallback,
  initTiltCard,
  initTooltipsAndToggletips,
  installInvokerCommandsFallback,
  openModal,
  positionPopoverFallback,
  setRollingNumber,
  setSlotText,
  wireAccessibleDialog,
} from 'devand-ui';

export interface DevandModalHelpers {
  readonly openModal: typeof openModal;
  readonly closeModal: typeof closeModal;
  readonly wireAccessibleDialog: typeof wireAccessibleDialog;
}

export interface DevandShellProgressiveHelpers {
  readonly installInvokerCommandsFallback: typeof installInvokerCommandsFallback;
  readonly initDetailsNameFallback: typeof initDetailsNameFallback;
  readonly initFocusgroupMenuFallback: typeof initFocusgroupMenuFallback;
  readonly initScrollProgressFallback: typeof initScrollProgressFallback;
  readonly initTooltipsAndToggletips: typeof initTooltipsAndToggletips;
}

/** Frozen modal helper bundle for O(1) cached access from `devandRuntime.ts`. */
export const MODAL_HELPERS: DevandModalHelpers = Object.freeze({
  openModal,
  closeModal,
  wireAccessibleDialog,
});

/** Frozen progressive shell fallback bundle for lazy post-paint hydration. */
export const SHELL_PROGRESSIVE_HELPERS: DevandShellProgressiveHelpers = Object.freeze({
  installInvokerCommandsFallback,
  initDetailsNameFallback,
  initFocusgroupMenuFallback,
  initScrollProgressFallback,
  initTooltipsAndToggletips,
});

export {
  closeModal,
  createToastHost,
  flowIn,
  initDetailsNameFallback,
  initFocusgroupMenuFallback,
  initScrollProgressFallback,
  initTiltCard,
  initTooltipsAndToggletips,
  installInvokerCommandsFallback,
  openModal,
  positionPopoverFallback,
  setRollingNumber,
  setSlotText,
  wireAccessibleDialog,
};
