/**
 * Narrow static re-export surface over `devand-ui` so dynamic `import('./devandUiLazy')`
 * allows Rollup to tree-shake unused barrels (`themes-data.js` 84 KB, `modals.js` 76 KB,
 * `theme.js` 7.7 KB, and unused showcase widgets) to 0 bytes while preserving 1:1 runtime helpers.
 */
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
} from 'devand-ui';
