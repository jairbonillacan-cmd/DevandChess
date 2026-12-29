---
name: devand-ui
description: Apply, install, and compose UI components, buttons, modals, 19 themes, 7 navigation styles, and signature liquid & spring animations from the personal `devand-ui` library. Use whenever the user pastes a `[devand-ui]` recipe block copied from Devand UI Studio, references a `devand-ui` catalog ID (`btn.*`, `input.*`, `modal.*`, `menu.*`, `sheet.*`, `comp.*`, `anim.*`, `theme.*`, `nav.*`), or asks to style/animate a web app using `devand-ui`.
---

# devand-ui — Personal Reusable Design System & Motion Skill

`devand-ui` is the user's personal UX/UI library (19 light/dark themes, 7 `:has()` navigation styles, atomic CSS layers, interactive modals/pickers, and Modern Web APIs) hosted in the private repository `github:jairbonillacan-cmd/devand-ui`.

## 1. Installing or Importing `devand-ui`

### A. Projects with a bundler (Vite, Astro, Next.js, SvelteKit, React, Vue)

```bash
npm install github:jairbonillacan-cmd/devand-ui
```

Import styles **without** breaking Tailwind or an existing app reset (CSS layers are strictly ordered inside `@layer`):

```js
// Optional reset ONLY if the project does NOT use Tailwind/Preflight or its own reset:
// import "devand-ui/reset.css";

import "devand-ui/styles.css";
// Or import granular layers as needed:
// import "devand-ui/tokens.css";
// import "devand-ui/themes.css";
// import "devand-ui/atomic.css";
// import "devand-ui/presets.css";
// import "devand-ui/motion.css";
// import "devand-ui/nav.css";
// import "devand-ui/components.css";

import { initTheme, openModal, DevandUI, createToastHost, hydrateIcons } from "devand-ui";
```

### B. Plain HTML / PHP / Static Sites (No Bundler / CDN)

Copy `dist/` (or serve from Cloudflare Pages / self-hosted static path):

```html
<!-- Optional anti-FOUC inline script in <head> before stylesheets -->
<script>(function(){try{var r=localStorage.getItem("devand-ui-theme"),d=r&&r[0]==="{"?JSON.parse(r):{theme:r},t=d&&d.theme||"obsidian",s=d&&d.scheme||"system";document.documentElement.dataset.theme=t;document.documentElement.dataset.scheme=s;}catch(e){document.documentElement.dataset.theme="obsidian";document.documentElement.dataset.scheme="system";}})();</script>

<!-- Optional reset ONLY if the page has no reset / Tailwind -->
<link rel="stylesheet" href="/vendor/devand-ui/dist/devand-ui.reset.min.css" />
<link rel="stylesheet" href="/vendor/devand-ui/dist/devand-ui.min.css" />

<!-- Option 1: Global bundle (exposes window.DevandUI) -->
<script src="/vendor/devand-ui/dist/devand-ui.iife.min.js" defer></script>

<!-- Option 2: Native ESM module -->
<script type="module">
  import { initTheme, openModal, DevandUI } from "/vendor/devand-ui/dist/devand-ui.min.js";
  initTheme({ defaultTheme: "obsidian", defaultScheme: "system" });
</script>
```

---

## 2. Interpreting `[devand-ui]` Recipe Blocks from Devand UI Studio

When the user pastes a block starting with `[devand-ui]` (for example):

```text
[devand-ui] Aplicar en: Botón Crear Proyecto en el header
- Botón: btn.style-7.primary-pill (`button.style-7.primary-container.on-primary-container-text.rounded`)
- Micro-animación: anim.spring-pop (`animation-spring-pop`)
- Al hacer clic abrir: modal.settings-tabs con animación anim.liquid-goo desde el botón origen
- JS: DevandUI.openModal({ preset: "settings", trigger: triggerBtn, variant: "liquid-goo" })
```

Follow this exact procedure:

1. **Resolve every catalog ID from `catalog.json`:**
   - Look up the package's `node_modules/devand-ui/src/catalog.json` (or `import catalog from "devand-ui/catalog.json"`).
   - Never guess class names or token names when `catalog.json` defines the exact `classes`, `htmlSnippet`, `jsApi`, `cssTokens`, and `compatibleWith`.
2. **Ensure `devand-ui` CSS is loaded** (`devand-ui/styles.css`, and only add `devand-ui/reset.css` if the project has no CSS reset/Tailwind).
3. **Apply exact classes & attributes to the target element:**
   - Combine the button classes (`classes` from `btn.*`) with any micro-animation class (`anim.spring-pop` → `animation-spring-pop`, `anim.ripple` → `anim-ripple`, `anim.hover-tilt-glare` → `du-tilt-card`, `anim.shimmer-sweep` → `anim-shimmer-sweep`, `anim.error-shake` → `anim-error-shake`, `anim.icon-fill` → `anim-icon-fill`).
   - Preserve semantic HTML (`<button type="button">`, `<dialog closedby="any">`, accessible labels, keyboard support).
4. **Wire the JS API with proper lifecycle `cleanup()`:**
   - `openModal(dialogEl, { originEl, variant })` automatically injects the singleton `<svg id="liquidModalGoo">` filter when `variant` is `"liquid-goo"` or `"danger-pop"` — do NOT duplicate the SVG filter manually.
   - `createToastHost()` automatically mounts `#du-toast-layer` in `document.body` if absent.
   - Supported `variant` values in `openModal()` / `DevandUI.openModal()` (with or without `anim.` prefix):
     - `liquid-goo`, `radial-origin` (`radial-reveal`), `flip-morph` (`origin-morph`), `flow-in-blur` (`flow-blur`), `fade-scale` (`spring-pop`), `list-unfold`, `sheet-slide`, `danger-pop`, `view-transition`, `instant-kbd`.

---

## 3. Framework Integration Rules (`cleanup()` / `destroy()`)

Every `init*()`, `initTheme()`, `createToastHost()`, `wireAccessibleDialog()`, and `mount*()` helper in `devand-ui` returns a `cleanup()` function (also accessible via `.destroy()`). **ALWAYS call `cleanup()` on unmount in SPA frameworks** to avoid listener/observer leaks.

### React

```tsx
import { useEffect, useRef } from "react";
import { initPrettyTabs, openModal, wireAccessibleDialog } from "devand-ui";

export function ProjectHeader() {
  const tabsRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const cleanups = [
      initPrettyTabs(tabsRef.current),
      wireAccessibleDialog(dialogRef.current),
    ];
    return () => cleanups.forEach((fn) => fn());
  }, []);

  return (
    <>
      <div ref={tabsRef} className="pretty-tabs" role="tablist">…</div>
      <button
        type="button"
        className="style-7 primary-container on-primary-container-text rounded animation-spring-pop"
        onClick={(e) => openModal(dialogRef.current!, { originEl: e.currentTarget, variant: "liquid-goo" })}
      >
        Crear proyecto
      </button>
      <dialog ref={dialogRef} className="du-dialog du-dialog--stage" closedby="any">
        <div className="modal-window-container">
          <div className="modal-window d2-modal-surface d2-modal--slim">…</div>
        </div>
      </dialog>
    </>
  );
}
```

### Vue 3

```ts
import { onMounted, onUnmounted, ref } from "vue";
import { initTheme, initTiltCard } from "devand-ui";

const cardEl = ref<HTMLElement | null>(null);
let stopTheme: (() => void) | undefined;
let stopTilt: (() => void) | undefined;

onMounted(() => {
  stopTheme = initTheme({ defaultTheme: "obsidian", defaultScheme: "system" }).cleanup;
  stopTilt = initTiltCard(cardEl.value);
});
onUnmounted(() => {
  stopTilt?.();
  stopTheme?.();
});
```

### Astro / Vanilla HTML

```js
import { initTheme, initAll, openModal } from "devand-ui";

const theme = initTheme({ storageKey: "devand-ui-theme", defaultTheme: "obsidian", defaultScheme: "system" });
const stopAll = initAll(document);

// On View Transitions swap in Astro:
document.addEventListener("astro:before-swap", () => {
  stopAll();
  theme.cleanup();
}, { once: true });
```

---

## 4. Catalog ID Quick Reference

| Prefix | Examples | Purpose |
| :--- | :--- | :--- |
| `btn.*` | `btn.style-1`..`btn.style-8`, `btn.style-7.primary-pill`, `btn.style-7.glass`, `btn.split`, `btn.async`, `btn.hold-confirm`, `btn.icon-swap`, `btn.fab-morph` | Buttons & depth modifiers |
| `input.*` | `input.style-1`..`input.style-6`, `input.floating-label`, `input.autogrow` | Form fields & floating labels |
| `modal.*` / `menu.*` / `sheet.*` | `modal.default`, `modal.settings-tabs`, `modal.command-palette`, `modal.buy-me-a-coffee`, `modal.feedback`, `modal.create-task`, `modal.delete-task`, `modal.calendar`, `modal.time-picker`, `modal.list-deploy`, `menu.options-translucent`, `sheet.bottom-snap` | Top-layer dialogs, menus & bottom sheets |
| `anim.*` (modal) | `anim.liquid-goo`, `anim.radial-origin`, `anim.flip-morph`, `anim.flow-in-blur`, `anim.fade-scale`, `anim.list-unfold`, `anim.sheet-slide`, `anim.danger-pop`, `anim.view-transition`, `anim.instant-kbd` | Modal/view open & close physics |
| `anim.*` (micro) | `anim.ripple`, `anim.spring-pop`, `anim.hover-tilt-glare`, `anim.shimmer-sweep`, `anim.error-shake`, `anim.icon-fill`, `anim.slot-text`, `anim.rolling-number`, `anim.sticky-fold` | Button & element microinteractions |
| `comp.*` | `comp.pretty-tabs`, `comp.pretty-select`, `comp.pretty-choice`, `comp.pretty-details`, `comp.pretty-calendar`, `comp.pretty-time`, `comp.select-menu`, `comp.switch`, `comp.magnetic-slider`, `comp.data-table`, `comp.kanban`, `comp.sticky-note`, `comp.agent-lens`, `comp.skeleton-reveal`, `comp.stepper`, `comp.tooltip-hint`, `comp.context-menu`, `comp.toast-host` | Reusable interactive components |
| `theme.<id>.<mode>` | `theme.obsidian.dark`, `theme.cobalt.light`, `theme.violet.dark`, … (19 × 2 = 38) | Curated light/dark color palettes |
| `nav.style-1`..`7` | `nav.style-1` (Clásica) .. `nav.style-5` (Tasks) .. `nav.style-7` (Tunnel) | Shell navigation layouts |

## 5. Quality Guardrails

- Always respect `prefers-reduced-motion` (never remove `--motion-scale` or reduced-motion overrides).
- Keep Tailwind/app compatibility intact: never import `devand-ui/reset.css` into a project that already uses Tailwind CSS Preflight.
- Always use `cleanup()` / `destroy()` in SPAs and pass the scoped `rootEl` instead of assuming global demo IDs.
