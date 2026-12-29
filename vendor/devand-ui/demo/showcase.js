/* ==========================================================================
   devand-ui · demo/showcase.js — Devand UI Studio
   Consume la librería desde ../src/js/index.js y el catálogo ../src/catalog.json.
   Incluye Combinador en Vivo, IDs copiables en cada pieza, Catálogo Completo (126)
   y barra/drawer flotante Prompt Builder sin solapar dock ni toasts.
   ========================================================================== */

import {
  THEMES,
  NAV_STYLES,
  MODAL_ANIMATIONS,
  MODAL_PRESETS,
  SAMPLE_SELECT_OPTIONS,
  DevandUI,
  initTheme,
  hydrateIcons,
  renderIcon,
  flowIn,
  revealFromOrigin,
  openModal,
  openNavMenu,
  closeModal,
  wireAccessibleDialog,
  createToastHost,
  initPrettyTabs,
  initPrettyChoice,
  initPrettySelect,
  initAnchoredPickers,
  setSlotText,
  setRollingNumber,
  initKanbanDrag,
  initAgentLens,
  initStickyDemo,
  runViewTransition,
  installInvokerCommandsFallback,
  initDetailsNameFallback,
  initScrollProgressFallback,
  initFocusgroupMenuFallback,
  initCommandPalette,
  initTooltipsAndToggletips,
  initNewButtons,
  initSwitchesAndSliders,
  initSkeletonBadgesStepper,
  initSortableTable,
  initContextMenu,
  initTiltCard,
  initAiStreamingDemo,
  initBottomSheet,
  initBannerStack,
  initAccessibleForms,
  mountPrettyCalendar,
  mountPrettyTime,
  mountSelectMenu,
  formatReadableDate,
  formatReadableTime,
} from "../src/js/index.js";

const toastHost = createToastHost();
const notify = (message, variant = "default", extra = {}) => toastHost.show({ message, variant, ...extra });

function safeStorageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeStorageSet(key, val) {
  try { localStorage.setItem(key, val); } catch {}
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/* ---------- Estado global del Studio ---------- */
const state = {
  nav: safeStorageGet("devand-ui-nav") || "style-5",
  speed: Number(safeStorageGet("devand-ui-speed") || "1"),
  reducedMotion: safeStorageGet("devand-ui-reduced") === "true",
  showHiddenThemes: false,
  catalog: [],
  catalogMap: new Map(),
  catalogCategory: "all",
  catalogQuery: "",
  recipe: [], // Array<{ key, id, label, category, aiLine }>
};

let themeCtrl = null;

function getActiveThemeMeta() {
  const id = themeCtrl?.getTheme() || "obsidian";
  const scheme = themeCtrl?.getResolvedScheme() || "dark";
  const meta = THEMES.find((t) => t.id === id) || THEMES[1];
  return { id, scheme, meta, tokens: meta[scheme] || {} };
}

/* ---------- Helpers de Formato AI Recipe ---------- */
function formatSingleItemAiRecipe(item) {
  if (!item) return "";
  const lines = [`[devand-ui] Usar pieza: ${item.id} (${item.label})`];
  if (item.classes?.length) {
    lines.push(`- Clases: \`.${item.classes.join(".")}\``);
  }
  if (item.htmlSnippet) {
    lines.push(`- HTML: \`${item.htmlSnippet}\``);
  }
  if (item.jsApi) {
    lines.push(`- JS: \`${item.jsApi}\``);
  }
  if (item.cssTokens?.length) {
    lines.push(`- Tokens: ${item.cssTokens.join(", ")}`);
  }
  return lines.join("\n");
}

function addOrToggleRecipeEntry(entry, { forceAdd = false } = {}) {
  const idx = state.recipe.findIndex((r) => r.key === entry.key);
  if (idx >= 0 && !forceAdd) {
    state.recipe.splice(idx, 1);
    notify(`Quitado de receta: ${entry.id}`, "info");
  } else if (idx >= 0 && forceAdd) {
    state.recipe[idx] = entry;
    notify(`Receta actualizada: ${entry.id}`, "success");
  } else {
    state.recipe.push(entry);
    notify(`Añadido al Prompt Builder: ${entry.id}`, "success");
  }
  syncPromptBuilderUI();
  syncCatalogAddButtons();
}

function buildFullPromptBuilderText() {
  const target = document.getElementById("du-pb-target-input")?.value.trim();
  if (!state.recipe.length) {
    return "[devand-ui] Añade piezas con \"+ Receta\" desde el catálogo o el Combinador en Vivo.";
  }
  const header = target
    ? `[devand-ui] Aplicar en: ${target}`
    : `[devand-ui] Receta de interfaz (${state.recipe.length} ${state.recipe.length === 1 ? "pieza" : "piezas"})`;
  const lines = [header];
  state.recipe.forEach((entry) => {
    lines.push(entry.aiLine);
  });
  return lines.join("\n");
}

function syncPromptBuilderUI() {
  const countEl = document.getElementById("du-pb-count");
  const quickCopyBtn = document.getElementById("btn-pb-quick-copy");
  const listEl = document.getElementById("du-pb-items-list");
  const previewEl = document.getElementById("du-pb-preview");

  if (countEl) countEl.textContent = String(state.recipe.length);
  if (quickCopyBtn) quickCopyBtn.disabled = state.recipe.length === 0;
  if (previewEl) previewEl.textContent = buildFullPromptBuilderText();

  if (listEl) {
    if (!state.recipe.length) {
      const empty = document.createElement("p");
      empty.className = "body-small outline-text";
      empty.style.margin = "4px 0";
      empty.textContent = "Todavía no hay piezas en tu receta. Pulsa \"+ Receta\" en cualquier componente, tema o combinación.";
      listEl.replaceChildren(empty);
    } else {
      const nodes = state.recipe.map((entry) => {
        const row = document.createElement("div");
        row.className = "du-pb-row";

        const left = document.createElement("div");
        left.className = "simple-container direction-column";
        left.style.minInlineSize = "0";
        const code = document.createElement("code");
        code.className = "label-small weight-600";
        code.textContent = entry.id;
        const lbl = document.createElement("span");
        lbl.className = "body-small outline-text";
        lbl.textContent = entry.label;
        left.append(code, lbl);

        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "style-7 for-icon small transparent outline-text rounded";
        rm.setAttribute("aria-label", `Quitar ${entry.id}`);
        rm.innerHTML = renderIcon("close", { size: 15 });
        rm.addEventListener("click", () => {
          state.recipe = state.recipe.filter((r) => r.key !== entry.key);
          syncPromptBuilderUI();
          syncCatalogAddButtons();
        });

        row.append(left, rm);
        return row;
      });
      listEl.replaceChildren(...nodes);
    }
  }
}

function syncCatalogAddButtons() {
  const keys = new Set(state.recipe.map((r) => r.key));
  document.querySelectorAll("[data-recipe-toggle]").forEach((btn) => {
    const added = keys.has(btn.dataset.recipeToggle);
    btn.classList.toggle("is-added", added);
    btn.setAttribute("aria-pressed", String(added));
    btn.textContent = added ? "✓ En receta" : "+ Receta";
  });
}

function makeIdActionRow(catalogId) {
  const item = state.catalogMap.get(catalogId);
  const row = document.createElement("div");
  row.className = "du-id-bar";

  const badge = document.createElement("code");
  badge.className = "du-id-badge";
  badge.textContent = catalogId;

  const actions = document.createElement("div");
  actions.className = "du-id-actions";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "du-mini-btn";
  copyBtn.textContent = "Copiar IA";
  copyBtn.addEventListener("click", async () => {
    const payload = item ? formatSingleItemAiRecipe(item) : `[devand-ui] Usar pieza: ${catalogId}`;
    await copyText(payload);
    notify(`Receta copiada: ${catalogId}`, "success");
  });

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "du-mini-btn";
  addBtn.dataset.recipeToggle = catalogId;
  addBtn.textContent = state.recipe.some((r) => r.key === catalogId) ? "✓ En receta" : "+ Receta";
  addBtn.classList.toggle("is-added", state.recipe.some((r) => r.key === catalogId));
  addBtn.addEventListener("click", () => {
    const classesNote = item?.classes?.length ? ` (\`.${item.classes.join(".")}\`)` : "";
    const jsNote = item?.jsApi ? ` · JS: \`${item.jsApi}\`` : "";
    addOrToggleRecipeEntry({
      key: catalogId,
      id: catalogId,
      label: item?.label || catalogId,
      category: item?.category || "item",
      aiLine: `- ${item?.label || catalogId}: ${catalogId}${classesNote}${jsNote}`,
    });
  });

  actions.append(copyBtn, addBtn);
  row.append(badge, actions);
  return row;
}

function updateDynamicThemeAndNavBars() {
  const themeBar = document.getElementById("du-active-theme-id-bar");
  if (themeBar) {
    const { id, scheme } = getActiveThemeMeta();
    const themeCatalogId = `theme.${id}.${scheme}`;
    themeBar.replaceWith(Object.assign(makeIdActionRow(themeCatalogId), { id: "du-active-theme-id-bar" }));
  }
  const navBar = document.getElementById("du-active-nav-id-bar");
  if (navBar) {
    const navCatalogId = `nav.${state.nav}`;
    navBar.replaceWith(Object.assign(makeIdActionRow(navCatalogId), { id: "du-active-nav-id-bar" }));
  }
}

function hydrateCardIdStrips() {
  document.querySelectorAll(".showcase-card[data-catalog-ids]").forEach((card) => {
    if (card.querySelector(".du-card-ids-wrap")) return;
    const ids = (card.dataset.catalogIds || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!ids.length) return;
    const wrap = document.createElement("div");
    wrap.className = "du-card-ids-wrap simple-container direction-column gap-4";
    ids.forEach((id) => wrap.appendChild(makeIdActionRow(id)));
    card.appendChild(wrap);
  });
}

/* ---------- Temas, Navegación y Velocidad ---------- */
function syncSchemeButtons() {
  const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const sysLabel = sysDark ? "Oscuro" : "Claro";
  const currentScheme = themeCtrl?.getScheme() || "system";

  document.querySelectorAll("[data-scheme-btn]").forEach((b) => {
    const active = b.dataset.schemeBtn === currentScheme;
    b.toggleAttribute("active", active);
    b.setAttribute("aria-pressed", String(active));
    if (b.dataset.schemeBtn === "system") {
      b.title = `Seguir sistema (Actualmente ${sysLabel})`;
      b.setAttribute("aria-label", `Sistema (Actualmente ${sysLabel})`);
    }
  });
  const badge = document.getElementById("active-theme-badge");
  if (badge) {
    const { meta, scheme } = getActiveThemeMeta();
    badge.textContent = `${meta.label} · ${scheme === "dark" ? "Oscuro" : "Claro"}`;
  }
}

function updateThemePickerUI() {
  const container = document.getElementById("theme-balls-grid");
  if (!container) return;
  const currentTheme = themeCtrl?.getTheme() || "obsidian";
  const list = state.showHiddenThemes ? THEMES : THEMES.filter((t) => !t.hidden);

  const buttons = list.map((t) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `color-ball ${t.id === currentTheme ? "active" : ""}`;
    btn.style.background = t.swatch;
    btn.title = `${t.label} (${t.id})${t.hidden ? " [Oculto]" : ""}`;
    btn.setAttribute("aria-label", `Tema ${t.label}`);
    btn.setAttribute("aria-pressed", t.id === currentTheme ? "true" : "false");
    btn.dataset.themeId = t.id;
    const dot = document.createElement("span");
    dot.className = "color-ball__dot-check";
    dot.setAttribute("aria-hidden", "true");
    btn.appendChild(dot);
    btn.addEventListener("click", () => {
      themeCtrl.setTheme(t.id, { transition: true });
      notify(`Tema aplicado: ${t.label}`, "info");
    });
    return btn;
  });

  container.replaceChildren(...buttons);

  const hiddenToggle = document.getElementById("btn-toggle-hidden-themes");
  if (hiddenToggle) {
    hiddenToggle.textContent = state.showHiddenThemes ? "Solo 10 principales" : "Mostrar 9 ocultos (19)";
  }
}

function applyNavStyle({ animate = false } = {}) {
  const nav = document.getElementById("du-main-nav");
  if (!nav) return;

  const update = () => {
    NAV_STYLES.forEach((n) => nav.classList.remove(n.id));
    nav.classList.add(state.nav);
    safeStorageSet("devand-ui-nav", state.nav);
    updateNavPickerUI();
    updateDynamicThemeAndNavBars();
  };

  if (animate) {
    nav.classList.add("is-nav-transitioning");
    runViewTransition(update, {
      onFinished: () => nav.classList.remove("is-nav-transitioning"),
    });
  } else {
    update();
  }
}

function updateNavPickerUI() {
  const container = document.getElementById("nav-picker-grid");
  if (!container) return;

  const buttons = NAV_STYLES.map((ns) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `nav-picker ${ns.id === state.nav ? "active" : ""}`;
    btn.dataset.navStyle = ns.id;
    btn.setAttribute("aria-pressed", ns.id === state.nav ? "true" : "false");
    btn.title = ns.desc;
    const nameSpan = document.createElement("span");
    nameSpan.textContent = ns.label;
    const idSpan = document.createElement("span");
    idSpan.className = "label-small outline-text";
    idSpan.textContent = ns.id;
    btn.append(nameSpan, idSpan);
    btn.addEventListener("click", () => {
      state.nav = ns.id;
      applyNavStyle({ animate: true });
      notify(`Navegación: ${ns.label} (${ns.id})`, "info");
    });
    return btn;
  });

  container.replaceChildren(...buttons);

  const navQuickSelect = document.getElementById("quick-nav-select");
  if (navQuickSelect && navQuickSelect.value !== state.nav) {
    navQuickSelect.value = state.nav;
  }
}

function applyMotionSettings() {
  const root = document.documentElement;
  root.style.setProperty("--motion-scale", String(state.speed));
  if (state.reducedMotion) root.dataset.reducedMotion = "true";
  else delete root.dataset.reducedMotion;
  safeStorageSet("devand-ui-speed", String(state.speed));
  safeStorageSet("devand-ui-reduced", String(state.reducedMotion));

  document.querySelectorAll("[data-speed-btn]").forEach((b) => {
    const active = Number(b.dataset.speedBtn) === state.speed;
    b.toggleAttribute("active", active);
    b.setAttribute("aria-pressed", String(active));
  });
  const redBtn = document.getElementById("btn-toggle-reduced");
  if (redBtn) {
    redBtn.toggleAttribute("active", state.reducedMotion);
    redBtn.setAttribute("aria-pressed", String(state.reducedMotion));
  }
  const speedPill = document.getElementById("du-comb-speed-pill");
  if (speedPill) {
    const label = state.reducedMotion ? "Reduced" : state.speed === 1 ? "1×" : state.speed === 2 ? "0.5×" : "0.25×";
    speedPill.textContent = `Velocidad global: ${label}`;
  }
}

function updateTokenTable() {
  const grid = document.getElementById("live-tokens-grid");
  if (!grid) return;
  const { tokens } = getActiveThemeMeta();
  const keys = [
    ["--md-sys-color-background", "background"],
    ["--md-sys-color-surface-container-lowest", "lowest"],
    ["--md-sys-color-surface-container-low", "low"],
    ["--md-sys-color-surface-container", "container"],
    ["--md-sys-color-surface-container-high", "high"],
    ["--md-sys-color-surface-container-highest", "highest"],
    ["--md-sys-color-primary", "primary"],
    ["--md-sys-color-primary-container", "primary-container"],
    ["--md-sys-color-secondary-container", "secondary-container"],
    ["--md-sys-color-tertiary-container", "tertiary-container"],
    ["--md-sys-color-error-container", "error-container"],
    ["--md-sys-color-outline", "outline"],
  ];

  const chips = keys.map(([token, label]) => {
    const hex = tokens[token] || getComputedStyle(document.documentElement).getPropertyValue(token).trim();
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "token-chip";
    chip.dataset.token = token;
    chip.title = `Copiar var(${token}) /* ${hex} */`;

    const box = document.createElement("span");
    box.className = "token-chip__box";
    box.style.background = `var(${token})`;
    box.setAttribute("aria-hidden", "true");

    const info = document.createElement("span");
    info.className = "simple-container direction-column";
    info.style.minInlineSize = "0";

    const title = document.createElement("span");
    title.className = "label-small weight-600";
    title.textContent = label;

    const code = document.createElement("code");
    code.className = "label-small outline-text tabular-nums";
    code.textContent = hex;

    info.append(title, code);
    chip.append(box, info);

    chip.addEventListener("click", async () => {
      const payload = `var(${token}) /* ${hex} */`;
      await copyText(payload);
      chip.classList.add("is-copied");
      code.textContent = "Copiado";
      notify(`Copiado: ${payload}`, "success");
      window.setTimeout(() => {
        chip.classList.remove("is-copied");
        code.textContent = hex;
      }, 1100);
    });
    return chip;
  });

  grid.replaceChildren(...chips);
}

/* ---------- Combinador en Vivo (Trigger -> Micro-anim -> Modal/Toast + Animación) ---------- */
const COMBINER_BUTTONS = [
  { id: "btn.style-7.primary-pill", label: "Primary Pill", text: "Crear proyecto", classes: ["style-7", "primary-container", "on-primary-container-text", "rounded"], icon: "add" },
  { id: "btn.style-7", label: "Style 7", text: "Acción estándar", classes: ["style-7"], icon: "bolt" },
  { id: "btn.style-7.glass", label: "Glass Pill", text: "Acción Glass", classes: ["style-7", "rounded", "variant-glass"], icon: "auto_awesome" },
  { id: "btn.style-7.bright", label: "Bright Pill", text: "Publicar ahora", classes: ["style-7", "primary-container", "on-primary-container-text", "rounded", "variant-bright"], icon: "bolt" },
  { id: "btn.style-7.cap", label: "Gloss Cap", text: "Confirmar", classes: ["style-7", "primary-container", "on-primary-container-text", "rounded", "style-cap"], icon: "check" },
  { id: "btn.style-1", label: "Hero CTA", text: "Comenzar ahora", classes: ["style-1", "primary-container", "on-primary-container-text"], icon: null },
  { id: "btn.style-2.rounded", label: "Overshoot Pill", text: "Filtro dinámico", classes: ["style-2", "rounded"], icon: null },
  { id: "btn.style-2.playful", label: "Playful", text: "Etiqueta activa", classes: ["style-2", "playful"], icon: null },
  { id: "btn.style-3", label: "Elastic Pulse", text: "Guardar cambios", classes: ["style-3", "primary-container", "on-primary-container-text"], icon: null },
  { id: "btn.style-4", label: "Inline Pill", text: "Ver detalles", classes: ["style-4", "secondary-container"], icon: null },
  { id: "btn.style-5", label: "Icon Circle", text: "", classes: ["style-5", "primary-container", "on-primary-container-text"], icon: "add", iconOnly: true },
  { id: "btn.style-6", label: "Hairline", text: "Editar", classes: ["style-6"], icon: "edit" },
  { id: "btn.style-7.icon", label: "Icon Square", text: "", classes: ["style-7", "for-icon", "rounded", "surface-container-low"], icon: "settings", iconOnly: true },
  { id: "btn.style-8", label: "Hero Circle", text: "GO", classes: ["style-8", "primary-container", "on-primary-container-text"], icon: null },
  { id: "btn.async", label: "Async Morph", text: "Sincronizar", classes: ["style-7", "primary-container", "on-primary-container-text", "rounded", "btn-async"], icon: null },
];

const COMBINER_MICROS = [
  { id: "none", label: "Ninguna", cls: "" },
  { id: "anim.spring-pop", label: "Spring Pop", cls: "animation-spring-pop" },
  { id: "anim.ripple", label: "Ripple", cls: "anim-ripple" },
  { id: "anim.hover-tilt-glare", label: "3D Tilt + Glare", cls: "du-tilt-card" },
  { id: "anim.shimmer-sweep", label: "Shimmer Sweep", cls: "anim-shimmer-sweep" },
  { id: "anim.error-shake", label: "Error Shake", cls: "anim-error-shake" },
  { id: "anim.icon-fill", label: "Icon Fill", cls: "anim-icon-fill" },
];

const COMBINER_MODALS = [
  { id: "modal.settings-tabs", preset: "settings", label: "Configuración (3 tabs)", icon: "settings", defaultAnim: "anim.liquid-goo" },
  { id: "modal.default", preset: "default", label: "Modal Estándar", icon: "layers", defaultAnim: "anim.fade-scale" },
  { id: "modal.buy-me-a-coffee", preset: "buy-me-a-coffee", label: "Buy me a coffee", icon: "heart_smile", defaultAnim: "anim.radial-origin" },
  { id: "modal.feedback", preset: "feedback", label: "Ver Feedback", icon: "feedback", defaultAnim: "anim.flip-morph" },
  { id: "modal.note-feedback", preset: "note-feedback", label: "Recado en nota", icon: "comic_bubble", defaultAnim: "anim.flip-morph" },
  { id: "modal.create-task", preset: "create-task", label: "Agregar tarea", icon: "add", defaultAnim: "anim.radial-origin" },
  { id: "modal.delete-task", preset: "delete-task", label: "Eliminar tarea", icon: "delete", defaultAnim: "anim.danger-pop" },
  { id: "modal.calendar", preset: "calendar", label: "Calendario", icon: "calendar_month", defaultAnim: "anim.radial-origin" },
  { id: "modal.time-picker", preset: "time-picker", label: "Horarios (Reloj)", icon: "schedule", defaultAnim: "anim.radial-origin" },
  { id: "modal.list-deploy", preset: "list-deploy", label: "Desplegar lista", icon: "view_list", defaultAnim: "anim.list-unfold" },
  { id: "menu.options-translucent", preset: "options-menu", label: "Menú Opciones", icon: "apps", defaultAnim: "anim.flow-in-blur" },
  { id: "sheet.bottom-snap", preset: "bottom-sheet", label: "Bottom Sheet", icon: "bottom_sheets", defaultAnim: "anim.sheet-slide" },
  { id: "modal.command-palette", preset: "command-palette", label: "Paleta ⌘K", icon: "search", defaultAnim: "anim.instant-kbd" },
];

const COMBINER_OPEN_ANIMS = [
  { id: "anim.liquid-goo", variant: "liquid-goo", label: "Liquid Goo", summary: "Metaball SVG #liquidModalGoo auto-inyectado con resorte físico 60Hz (k=144, c=14, v0=2400)." },
  { id: "anim.radial-origin", variant: "radial-origin", label: "Radial Origin", summary: "Expansión desde el botón origen + velo radial gradiente suave (overshoot: 2, power2.out)." },
  { id: "anim.flip-morph", variant: "flip-morph", label: "FLIP Morph", summary: "Morph geométrico de elemento compartido desde getBoundingClientRect() (620ms curva firma)." },
  { id: "anim.flow-in-blur", variant: "flow-in-blur", label: "Flow-In Blur", summary: "Entrada suave con blur 10px y cascada escalonada [data-flow-item] (38ms por fila)." },
  { id: "anim.fade-scale", variant: "fade-scale", label: "Fade & Scale", summary: "Entrada centrada elástica (280ms) con --spring-pop-easing y salida asimétrica (150ms)." },
  { id: "anim.list-unfold", variant: "list-unfold", label: "List Unfold", summary: "Alinea la opción activa sobre el botón origen estilo macOS y despliega verticalmente." },
  { id: "anim.sheet-slide", variant: "sheet-slide", label: "Sheet Slide", summary: "Desliza desde abajo (340ms) con arrastre táctil 1:1 y flick por velocidad." },
  { id: "anim.danger-pop", variant: "danger-pop", label: "Danger Liquid", summary: "Liquid Goo contenido (energy: 0.3) tintado en error-container para acciones destructivas." },
  { id: "anim.view-transition", variant: "view-transition", label: "View Transition", summary: "Usa document.startViewTransition() con degradación segura cuando no hay soporte." },
  { id: "anim.instant-kbd", variant: "instant-kbd", label: "Instant (0ms)", summary: "Sin retardo (0ms), pensado para comandos de teclado de alta frecuencia (⌘K)." },
];

const combiner = {
  buttonId: "btn.style-7.primary-pill",
  microId: "anim.spring-pop",
  action: "modal", // "modal" | "toast" | "none"
  modalId: "modal.settings-tabs",
  openAnimId: "anim.liquid-goo",
  toastVariant: "success",
  energy: 1,
  outputTab: "ai", // "ai" | "code"
  targetContext: "",
};

let combinerCleanup = null;
let syncCombinerRef = null;

function formatCombinerAiRecipe() {
  const btn = COMBINER_BUTTONS.find((b) => b.id === combiner.buttonId) || COMBINER_BUTTONS[0];
  const micro = COMBINER_MICROS.find((m) => m.id === combiner.microId) || COMBINER_MICROS[0];
  const modal = COMBINER_MODALS.find((m) => m.id === combiner.modalId) || COMBINER_MODALS[0];
  const anim = COMBINER_OPEN_ANIMS.find((a) => a.id === combiner.openAnimId) || COMBINER_OPEN_ANIMS[0];

  const where = combiner.targetContext.trim() || btn.text || btn.label;
  const lines = [`[devand-ui] Aplicar en: ${where}`];
  lines.push(`- Botón: ${btn.id} (\`button.${btn.classes.join(".")}\`)`);
  if (micro.id !== "none") {
    lines.push(`- Micro-animación: ${micro.id} (\`${micro.cls}\`)`);
  }
  if (combiner.action === "modal") {
    lines.push(`- Al hacer clic abrir: ${modal.id} con animación ${anim.id} desde el botón origen`);
    if (modal.id === "modal.default") {
      lines.push(`- JS: openModal(dialogEl, { originEl: triggerBtn, variant: "${anim.variant}"${anim.variant === "liquid-goo" || anim.variant === "danger-pop" ? `, energy: ${combiner.energy}` : ""} })`);
    } else {
      lines.push(`- JS: DevandUI.openModal({ preset: "${modal.preset}", trigger: triggerBtn, variant: "${anim.variant}"${anim.variant === "liquid-goo" || anim.variant === "danger-pop" ? `, energy: ${combiner.energy}` : ""} })`);
    }
  } else if (combiner.action === "toast") {
    lines.push(`- Al hacer clic disparar: comp.toast-host (variant: "${combiner.toastVariant}")`);
    lines.push(`- JS: toastHost.show({ message: "${where} ejecutado", variant: "${combiner.toastVariant}" })`);
  }
  return lines.join("\n");
}

function formatCombinerCode() {
  const btn = COMBINER_BUTTONS.find((b) => b.id === combiner.buttonId) || COMBINER_BUTTONS[0];
  const micro = COMBINER_MICROS.find((m) => m.id === combiner.microId) || COMBINER_MICROS[0];
  const modal = COMBINER_MODALS.find((m) => m.id === combiner.modalId) || COMBINER_MODALS[0];
  const anim = COMBINER_OPEN_ANIMS.find((a) => a.id === combiner.openAnimId) || COMBINER_OPEN_ANIMS[0];
  const label = combiner.targetContext.trim() || btn.text || btn.label;
  const allClasses = [...btn.classes, ...(micro.cls ? [micro.cls] : [])].join(" ");
  const innerHtml = btn.iconOnly
    ? `<span class="material-symbols-rounded" aria-hidden="true">${btn.icon || "add"}</span>`
    : btn.icon
      ? `<span class="material-symbols-rounded" aria-hidden="true">${btn.icon}</span><span>${label}</span>`
      : label;

  const html = `<button id="my-trigger" type="button" class="${allClasses}"${btn.iconOnly ? ` aria-label="${label}"` : ""}>${innerHtml}</button>`;

  const imports = [];
  if (combiner.action === "modal") imports.push(modal.id === "modal.default" ? "openModal" : "DevandUI");
  if (combiner.action === "toast") imports.push("createToastHost");
  if (micro.id === "anim.hover-tilt-glare") imports.push("initTiltCard");
  if (btn.id === "btn.async") imports.push("initNewButtons");
  if (btn.icon) imports.push("hydrateIcons");

  const jsLines = [];
  if (imports.length) jsLines.push(`import { ${imports.join(", ")} } from "devand-ui";`);
  if (btn.icon) jsLines.push(`hydrateIcons(document);`);
  jsLines.push(`const triggerBtn = document.getElementById("my-trigger");`);
  if (micro.id === "anim.hover-tilt-glare") jsLines.push(`const stopTilt = initTiltCard(triggerBtn);`);
  if (btn.id === "btn.async") jsLines.push(`const stopBtn = initNewButtons(triggerBtn);`);

  if (combiner.action === "modal") {
    jsLines.push(`triggerBtn.addEventListener("click", () => {`);
    if (modal.id === "modal.default") {
      jsLines.push(`  openModal(dialogEl, { originEl: triggerBtn, variant: "${anim.variant}"${anim.variant === "liquid-goo" || anim.variant === "danger-pop" ? `, energy: ${combiner.energy}` : ""} });`);
    } else {
      jsLines.push(`  DevandUI.openModal({`);
      jsLines.push(`    preset: "${modal.preset}",`);
      jsLines.push(`    variant: "${anim.variant}",`);
      jsLines.push(`    trigger: triggerBtn,`);
      if (anim.variant === "liquid-goo" || anim.variant === "danger-pop") {
        jsLines.push(`    energy: ${combiner.energy},`);
      }
      jsLines.push(`  });`);
    }
    jsLines.push(`});`);
  } else if (combiner.action === "toast") {
    jsLines.push(`const toasts = createToastHost();`);
    jsLines.push(`triggerBtn.addEventListener("click", () => {`);
    jsLines.push(`  toasts.show({ message: "${label} completado", variant: "${combiner.toastVariant}" });`);
    jsLines.push(`});`);
  }

  return `<!-- HTML -->\n${html}\n\n// JS\n${jsLines.join("\n")}`;
}

function initCombinerAndStudioWidgets() {
  const btnChipsEl = document.getElementById("du-comb-btn-chips");
  const microChipsEl = document.getElementById("du-comb-micro-chips");
  const modalChipsEl = document.getElementById("d2-studio-modal-chips");
  const animChipsEl = document.getElementById("d2-studio-anim-chips");
  const modalGroupEl = document.getElementById("du-comb-modal-group");
  const animGroupEl = document.getElementById("du-comb-anim-group");
  const toastGroupEl = document.getElementById("du-comb-toast-group");
  const liveMountEl = document.getElementById("du-comb-live-mount");
  const stageHintEl = document.getElementById("du-comb-stage-hint");
  const animTitleEl = document.getElementById("d2-studio-anim-title");
  const animUsageEl = document.getElementById("d2-studio-anim-usage");
  const animSummaryEl = document.getElementById("d2-studio-anim-summary");
  const snippetEl = document.getElementById("d2-studio-snippet");
  const contextInput = document.getElementById("du-comb-context-input");

  function renderLivePreviewButton() {
    if (!liveMountEl) return;
    combinerCleanup?.();
    combinerCleanup = null;

    const btnCfg = COMBINER_BUTTONS.find((b) => b.id === combiner.buttonId) || COMBINER_BUTTONS[0];
    const microCfg = COMBINER_MICROS.find((m) => m.id === combiner.microId) || COMBINER_MICROS[0];
    const modalCfg = COMBINER_MODALS.find((m) => m.id === combiner.modalId) || COMBINER_MODALS[0];
    const animCfg = COMBINER_OPEN_ANIMS.find((a) => a.id === combiner.openAnimId) || COMBINER_OPEN_ANIMS[0];

    const previewBtn = document.createElement("button");
    previewBtn.id = "du-comb-live-btn";
    previewBtn.type = "button";
    previewBtn.className = [...btnCfg.classes, ...(microCfg.cls ? [microCfg.cls] : [])].join(" ");
    const displayLabel = combiner.targetContext.trim() || btnCfg.text || btnCfg.label;

    if (btnCfg.iconOnly) {
      previewBtn.setAttribute("aria-label", displayLabel);
      previewBtn.innerHTML = renderIcon(btnCfg.icon || "add", { size: 20 });
    } else if (btnCfg.icon) {
      previewBtn.innerHTML = `${renderIcon(btnCfg.icon, { size: 17 })}<span></span>`;
      previewBtn.querySelector("span").textContent = displayLabel;
    } else {
      const sp = document.createElement("span");
      sp.textContent = displayLabel;
      previewBtn.appendChild(sp);
    }

    if (btnCfg.id === "btn.async") {
      previewBtn.dataset.idleLabel = displayLabel;
    }

    // Ripple pointer coordinates
    const cleanups = [];
    if (microCfg.id === "anim.ripple") {
      const onDown = (e) => {
        const r = previewBtn.getBoundingClientRect();
        previewBtn.style.setProperty("--rx", `${((e.clientX - r.left) / Math.max(1, r.width)) * 100}%`);
        previewBtn.style.setProperty("--ry", `${((e.clientY - r.top) / Math.max(1, r.height)) * 100}%`);
        previewBtn.classList.add("is-rippling");
        window.setTimeout(() => previewBtn.classList.remove("is-rippling"), 260);
      };
      previewBtn.addEventListener("pointerdown", onDown);
      cleanups.push(() => previewBtn.removeEventListener("pointerdown", onDown));
    }

    liveMountEl.replaceChildren(previewBtn);

    if (microCfg.id === "anim.hover-tilt-glare") {
      cleanups.push(initTiltCard(previewBtn));
    }
    if (btnCfg.id === "btn.async") {
      cleanups.push(initNewButtons(previewBtn, { onToast: notify }));
    }

    previewBtn.addEventListener("click", () => {
      if (microCfg.id === "anim.error-shake") {
        previewBtn.classList.remove("anim-error-shake");
        void previewBtn.offsetWidth;
        previewBtn.classList.add("anim-error-shake");
      }
      if (combiner.action === "modal") {
        DevandUI.openModal({
          preset: modalCfg.preset,
          variant: animCfg.variant,
          trigger: previewBtn,
          energy: combiner.energy,
        });
      } else if (combiner.action === "toast") {
        notify(`${displayLabel} · Toast (${combiner.toastVariant})`, combiner.toastVariant);
      } else {
        notify(`Click en ${btnCfg.id}${microCfg.id !== "none" ? ` + ${microCfg.id}` : ""}`, "info");
      }
    });

    combinerCleanup = () => cleanups.forEach((fn) => fn?.());

    if (stageHintEl) {
      if (combiner.action === "modal") {
        stageHintEl.textContent = `Al hacer clic abre ${modalCfg.id} con ${animCfg.id} desde este botón.`;
      } else if (combiner.action === "toast") {
        stageHintEl.textContent = `Al hacer clic dispara un Toast "${combiner.toastVariant}" en top-layer.`;
      } else {
        stageHintEl.textContent = `Prueba hover, foco y clic sobre ${btnCfg.id}.`;
      }
    }
  }

  function syncCombinerUI({ rebuildPreview = true } = {}) {
    btnChipsEl?.querySelectorAll(".d2-studio-chip").forEach((c) => {
      const act = c.dataset.btnId === combiner.buttonId;
      c.classList.toggle("active", act);
      c.setAttribute("aria-checked", String(act));
    });
    microChipsEl?.querySelectorAll(".d2-studio-chip").forEach((c) => {
      const act = c.dataset.microId === combiner.microId;
      c.classList.toggle("active", act);
      c.setAttribute("aria-checked", String(act));
    });
    document.querySelectorAll("[data-comb-action]").forEach((c) => {
      const act = c.dataset.combAction === combiner.action;
      c.classList.toggle("active", act);
      c.setAttribute("aria-checked", String(act));
    });
    document.querySelectorAll("[data-comb-toast]").forEach((c) => {
      const act = c.dataset.combToast === combiner.toastVariant;
      c.classList.toggle("active", act);
      c.setAttribute("aria-checked", String(act));
    });

    if (modalGroupEl) modalGroupEl.hidden = combiner.action !== "modal";
    if (animGroupEl) animGroupEl.hidden = combiner.action !== "modal";
    if (toastGroupEl) toastGroupEl.hidden = combiner.action !== "toast";

    modalChipsEl?.querySelectorAll(".d2-studio-chip").forEach((c) => {
      const act = c.dataset.modalId === combiner.modalId;
      c.classList.toggle("active", act);
      c.setAttribute("aria-checked", String(act));
    });
    animChipsEl?.querySelectorAll(".d2-studio-chip").forEach((c) => {
      const act = c.dataset.animId === combiner.openAnimId;
      c.classList.toggle("active", act);
      c.setAttribute("aria-checked", String(act));
    });

    document.querySelectorAll("[data-studio-energy]").forEach((b) => {
      const act = Number(b.dataset.studioEnergy) === combiner.energy;
      b.toggleAttribute("active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    document.querySelectorAll("[data-comb-tab]").forEach((b) => {
      const act = b.dataset.combTab === combiner.outputTab;
      b.toggleAttribute("active", act);
      b.setAttribute("aria-selected", String(act));
    });

    const animInfo = COMBINER_OPEN_ANIMS.find((a) => a.id === combiner.openAnimId) || COMBINER_OPEN_ANIMS[0];
    if (animTitleEl) animTitleEl.textContent = combiner.action === "modal" ? animInfo.label : combiner.action === "toast" ? `Toast (${combiner.toastVariant})` : "Solo botón + micro-animación";
    if (animUsageEl) animUsageEl.textContent = combiner.action === "modal" ? animInfo.id : combiner.action === "toast" ? "comp.toast-host" : combiner.buttonId;
    if (animSummaryEl) animSummaryEl.textContent = combiner.action === "modal" ? animInfo.summary : combiner.action === "toast" ? "Notificación flotante en top-layer con swipe-to-dismiss y pausa en hover/blur." : "Combinación pura de botón y microinteracción sin overlay.";

    if (snippetEl) {
      snippetEl.textContent = combiner.outputTab === "ai" ? formatCombinerAiRecipe() : formatCombinerCode();
    }

    if (rebuildPreview) renderLivePreviewButton();
  }

  syncCombinerRef = syncCombinerUI;

  // Render chips
  if (btnChipsEl) {
    const frag = document.createDocumentFragment();
    COMBINER_BUTTONS.forEach((b) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "d2-studio-chip";
      chip.setAttribute("role", "radio");
      chip.dataset.btnId = b.id;
      chip.innerHTML = `<span>${b.label}</span><code>${b.id.replace(/^btn\./, "")}</code>`;
      chip.addEventListener("click", () => {
        combiner.buttonId = b.id;
        syncCombinerUI();
      });
      frag.appendChild(chip);
    });
    btnChipsEl.replaceChildren(frag);
  }

  if (microChipsEl) {
    const frag = document.createDocumentFragment();
    COMBINER_MICROS.forEach((m) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "d2-studio-chip";
      chip.setAttribute("role", "radio");
      chip.dataset.microId = m.id;
      chip.textContent = m.label;
      chip.addEventListener("click", () => {
        combiner.microId = m.id;
        syncCombinerUI();
      });
      frag.appendChild(chip);
    });
    microChipsEl.replaceChildren(frag);
  }

  if (modalChipsEl) {
    const frag = document.createDocumentFragment();
    COMBINER_MODALS.forEach((m) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "d2-studio-chip";
      chip.setAttribute("role", "radio");
      chip.dataset.modalId = m.id;
      chip.innerHTML = `${renderIcon(m.icon, { size: 14 })}<span>${m.label}</span>`;
      chip.addEventListener("click", () => {
        combiner.modalId = m.id;
        combiner.openAnimId = m.defaultAnim;
        combiner.energy = m.defaultAnim === "anim.danger-pop" ? 0.3 : 1;
        syncCombinerUI();
      });
      frag.appendChild(chip);
    });
    modalChipsEl.replaceChildren(frag);
  }

  if (animChipsEl) {
    const frag = document.createDocumentFragment();
    COMBINER_OPEN_ANIMS.forEach((a) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "d2-studio-chip";
      chip.setAttribute("role", "radio");
      chip.dataset.animId = a.id;
      chip.textContent = a.label;
      chip.addEventListener("click", () => {
        combiner.openAnimId = a.id;
        if (a.id === "anim.danger-pop") combiner.energy = 0.3;
        syncCombinerUI();
      });
      frag.appendChild(chip);
    });
    animChipsEl.replaceChildren(frag);
  }

  document.querySelectorAll("[data-comb-action]").forEach((b) => {
    b.addEventListener("click", () => {
      combiner.action = b.dataset.combAction;
      syncCombinerUI();
    });
  });

  document.querySelectorAll("[data-comb-toast]").forEach((b) => {
    b.addEventListener("click", () => {
      combiner.toastVariant = b.dataset.combToast;
      syncCombinerUI();
    });
  });

  document.querySelectorAll("[data-studio-energy]").forEach((b) => {
    b.addEventListener("click", () => {
      combiner.energy = Number(b.dataset.studioEnergy);
      syncCombinerUI();
    });
  });

  document.querySelectorAll("[data-comb-tab]").forEach((b) => {
    b.addEventListener("click", () => {
      combiner.outputTab = b.dataset.combTab;
      syncCombinerUI({ rebuildPreview: false });
    });
  });

  contextInput?.addEventListener("input", () => {
    combiner.targetContext = contextInput.value;
    syncCombinerUI();
  });

  document.getElementById("btn-comb-replay-micro")?.addEventListener("click", () => {
    renderLivePreviewButton();
  });

  document.getElementById("btn-comb-copy-ai")?.addEventListener("click", async () => {
    const text = formatCombinerAiRecipe();
    await copyText(text);
    notify("Receta [devand-ui] copiada para la IA", "success");
  });

  document.getElementById("btn-comb-copy-code")?.addEventListener("click", async () => {
    const code = formatCombinerCode();
    await copyText(code);
    notify("Código HTML + JS copiado al portapapeles", "success");
  });

  document.getElementById("btn-comb-add-recipe")?.addEventListener("click", () => {
    const key = `combo:${combiner.buttonId}:${combiner.microId}:${combiner.action}:${combiner.modalId}:${combiner.openAnimId}`;
    const targetName = combiner.targetContext.trim() || `${combiner.buttonId} → ${combiner.action === "modal" ? combiner.modalId : combiner.action}`;
    addOrToggleRecipeEntry(
      {
        key,
        id: `${combiner.buttonId} → ${combiner.action === "modal" ? `${combiner.modalId} (${combiner.openAnimId})` : combiner.action}`,
        label: targetName,
        category: "combiner",
        aiLine: formatCombinerAiRecipe().split("\n").slice(1).join("\n"),
      },
      { forceAdd: true }
    );
  });

  document.querySelectorAll("[data-quick-modal]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const preset = btn.dataset.quickModal;
      const animId = btn.dataset.quickAnim;
      const matched = COMBINER_MODALS.find((m) => m.preset === preset);
      if (matched) combiner.modalId = matched.id;
      combiner.action = "modal";
      combiner.openAnimId = animId;
      syncCombinerUI();
      DevandUI.openModal({
        preset,
        variant: animId,
        trigger: e.currentTarget,
        energy: animId === "anim.danger-pop" ? 0.3 : combiner.energy,
      });
    });
  });

  syncCombinerUI();

  // Inline PrettyCalendar 1:1 + botón modal
  const calHost = document.getElementById("d2-inline-calendar");
  const calStatus = document.getElementById("d2-inline-calendar-status");
  let inlineCalDate = "";
  if (calHost) {
    const calCtrl = mountPrettyCalendar(calHost, {
      onSelect: (iso) => {
        inlineCalDate = iso;
        if (calStatus) calStatus.textContent = `Fecha: ${formatReadableDate(iso) || "Sin fecha"}`;
      },
    });
    inlineCalDate = calCtrl.getValue();
    document.getElementById("btn-open-cal-modal")?.addEventListener("click", (e) => {
      DevandUI.openModal({
        preset: "calendar",
        variant: "radial-origin",
        trigger: e.currentTarget,
        data: { value: inlineCalDate, clearable: true },
        onConfirm: (iso) => {
          inlineCalDate = iso;
          calCtrl.setValue(iso);
          if (calStatus) calStatus.textContent = `Fecha: ${formatReadableDate(iso) || "Sin fecha"}`;
        },
      });
    });
  }

  // Inline PrettyTime 1:1 + botón modal
  const timeHost = document.getElementById("d2-inline-time");
  const timeStatus = document.getElementById("d2-inline-time-status");
  let inlineTimeVal = "14:15";
  if (timeHost) {
    mountPrettyTime(timeHost, {
      value: inlineTimeVal,
      format: "12",
      onChange: (hhmm) => {
        inlineTimeVal = hhmm;
        if (timeStatus) timeStatus.textContent = `Hora: ${formatReadableTime(hhmm, "12")}`;
      },
    });
    document.getElementById("btn-open-time-modal")?.addEventListener("click", (e) => {
      DevandUI.openModal({
        preset: "time-picker",
        variant: "radial-origin",
        trigger: e.currentTarget,
        data: { value: inlineTimeVal, format: "12", clearable: true },
        onConfirm: (hhmm) => {
          inlineTimeVal = hhmm || "14:15";
          if (timeStatus) timeStatus.textContent = `Hora: ${hhmm ? formatReadableTime(hhmm, "12") : "Sin hora"}`;
        },
      });
    });
  }

  // Inline SelectMenu + botón desplegar lista macOS
  const selectHost = document.getElementById("d2-inline-select-menu");
  const selectBtnLabel = document.getElementById("d2-selected-project-label");
  let selectedProj = "design-system";
  if (selectHost) {
    mountSelectMenu(selectHost, {
      options: SAMPLE_SELECT_OPTIONS,
      value: selectedProj,
      searchable: true,
      sections: { Archivados: { collapsed: true } },
      onSelect: (val, opt) => {
        selectedProj = val;
        if (selectBtnLabel) selectBtnLabel.textContent = `Proyecto: ${opt?.label || val}`;
        notify(`Lista seleccionada: ${opt?.label || val}`, "info");
      },
    });
  }

  document.getElementById("btn-deploy-select-list")?.addEventListener("click", (e) => {
    DevandUI.openModal({
      preset: "list-deploy",
      variant: "list-unfold",
      trigger: e.currentTarget,
      data: {
        options: SAMPLE_SELECT_OPTIONS,
        value: selectedProj,
        searchable: true,
        sections: { Archivados: { collapsed: true } },
      },
      onConfirm: (val, opt) => {
        selectedProj = val;
        if (selectBtnLabel) selectBtnLabel.textContent = `Proyecto: ${opt?.label || val}`;
      },
    });
  });

  // Live TasksList
  const taskListEl = document.getElementById("d2-live-task-list");
  const liveTasks = [
    {
      id: "t-1",
      title: "Integrar librería devand-ui con cleanup() en producción",
      status: "En proceso",
      priority: "Alta",
      dueDate: "",
      dueTime: "16:30",
      done: false,
      folded: false,
      subtasks: [
        { id: "st-1", title: "Conectar preset Buy me a coffee con anim.radial-origin", done: true },
        { id: "st-2", title: "Validar DeleteTask con anim.danger-pop (energy 0.3)", done: false },
      ],
    },
    {
      id: "t-2",
      title: "Probar Combinador en Vivo y Prompt Builder en móvil",
      status: "Pendiente",
      priority: "Media",
      dueDate: "",
      dueTime: "10:00",
      done: false,
      folded: true,
      subtasks: [],
    },
  ];

  function renderLiveTasks(animateNewestId = null) {
    if (!taskListEl) return;
    if (!liveTasks.length) {
      taskListEl.innerHTML = `<p class="body-small outline-text" style="margin:6px 0">Sin tareas en la lista. Pulsa <strong>Agregar tarea</strong> para probar la animación de entrada.</p>`;
      return;
    }

    const frag = document.createDocumentFragment();
    liveTasks.forEach((task) => {
      const item = document.createElement("div");
      item.className = `d2-task-item${task.done ? " is-done" : ""}`;
      item.dataset.taskId = task.id;
      if (task.id === animateNewestId) item.setAttribute("data-flow-item", "");

      const metaChips = [task.status, task.priority, task.dueDate ? formatReadableDate(task.dueDate) : "", task.dueTime ? formatReadableTime(task.dueTime) : ""].filter(Boolean);

      item.innerHTML = `
        <div class="d2-task-row">
          <button type="button" class="d2-task-check${task.done ? " is-done" : ""}" aria-label="Marcar completada" aria-pressed="${task.done}">
            ${task.done ? renderIcon("check", { size: 13 }) : ""}
          </button>
          <div class="d2-task-body">
            <span class="d2-task-title"></span>
            ${metaChips.length ? `<div class="d2-task-chips">${metaChips.map((c) => `<span class="d2-meta">${c}</span>`).join("")}</div>` : ""}
          </div>
          <div class="d2-task-actions">
            ${task.subtasks.length ? `<button type="button" class="style-7 for-icon small transparent outline-text d2-fold-btn${task.folded ? " is-folded" : ""}" aria-expanded="${!task.folded}" aria-label="${task.folded ? "Desplegar subtareas" : "Plegar subtareas"}">${renderIcon("expand_more", { size: 17 })}</button>` : ""}
            <button type="button" class="style-7 for-icon small transparent outline-text" data-delete-task="${task.id}" aria-label="Eliminar tarea">${renderIcon("delete", { size: 16 })}</button>
          </div>
        </div>
        ${task.subtasks.length ? `<div class="d2-subtasks-wrap${task.folded ? " is-folded" : ""}"><div class="d2-subtasks-inner">${task.subtasks.map((st) => `<div class="d2-subtask-row"><span>${renderIcon(st.done ? "check_circle" : "schedule", { size: 14, filled: st.done })}</span><span>${st.title}</span></div>`).join("")}</div></div>` : ""}
      `;
      item.querySelector(".d2-task-title").textContent = task.title;
      item.querySelector(".d2-task-check").addEventListener("click", () => {
        task.done = !task.done;
        renderLiveTasks();
      });
      item.querySelector(".d2-fold-btn")?.addEventListener("click", () => {
        task.folded = !task.folded;
        renderLiveTasks();
      });
      item.querySelector("[data-delete-task]").addEventListener("click", (e) => {
        DevandUI.openModal({
          preset: "delete-task",
          variant: "danger-pop",
          trigger: e.currentTarget,
          energy: 0.3,
          data: { taskId: task.id, taskTitle: task.title, subtaskCount: task.subtasks.length, silentToast: true },
          onConfirm: () => {
            const idx = liveTasks.findIndex((t) => t.id === task.id);
            if (idx < 0) return;
            const removed = liveTasks[idx];
            item.classList.add("is-removing");
            window.setTimeout(() => {
              liveTasks.splice(idx, 1);
              renderLiveTasks();
              notify(`Tarea eliminada: "${removed.title.slice(0, 32)}"`, "error", {
                action: {
                  label: "Deshacer",
                  onClick: () => {
                    liveTasks.splice(idx, 0, removed);
                    renderLiveTasks(removed.id);
                  },
                },
              });
            }, 220 * Math.max(0.1, state.speed));
          },
        });
      });

      frag.appendChild(item);
    });

    taskListEl.replaceChildren(frag);
    if (animateNewestId) flowIn(taskListEl, { target: "[data-flow-item]", duration: 360, blur: 8, y: 12 });
  }

  document.getElementById("btn-live-add-task")?.addEventListener("click", (e) => {
    DevandUI.openModal({
      preset: "create-task",
      variant: "radial-origin",
      trigger: e.currentTarget,
      onConfirm: (created) => {
        liveTasks.unshift({ ...created, done: false, folded: false });
        renderLiveTasks(created.id);
      },
    });
  });

  renderLiveTasks();
}

/* ---------- Explorador completo de src/catalog.json ---------- */
const CATALOG_CATEGORIES = [
  ["all", "Todos"],
  ["buttons", "Botones"],
  ["inputs", "Inputs"],
  ["modals", "Modales"],
  ["anim-modal", "Anim. Modal"],
  ["anim-micro", "Micro-anim."],
  ["components", "Componentes"],
  ["themes", "Temas (38)"],
  ["nav", "Navs (7)"],
];

function renderCatalogDirectory() {
  const grid = document.getElementById("du-catalog-grid");
  const totalPill = document.getElementById("du-catalog-total-pill");
  if (!grid) return;

  const q = state.catalogQuery.trim().toLowerCase();
  const filtered = state.catalog.filter((item) => {
    if (state.catalogCategory !== "all" && item.category !== state.catalogCategory) return false;
    if (!q) return true;
    return `${item.id} ${item.label} ${item.description} ${(item.classes || []).join(" ")}`.toLowerCase().includes(q);
  });

  if (totalPill) totalPill.textContent = `${filtered.length} / ${state.catalog.length} piezas`;

  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "body-small outline-text";
    empty.textContent = "Sin piezas que coincidan con ese filtro.";
    grid.replaceChildren(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  filtered.forEach((item) => {
    const card = document.createElement("article");
    card.className = "du-catalog-card";

    const top = document.createElement("div");
    top.className = "du-catalog-card__top";

    const head = document.createElement("div");
    head.className = "simple-container justify-between align-center gap-8";
    const badge = document.createElement("code");
    badge.className = "du-id-badge";
    badge.textContent = item.id;
    const cat = document.createElement("span");
    cat.className = "label-small outline-text";
    cat.textContent = item.category;
    head.append(badge, cat);

    const title = document.createElement("span");
    title.className = "title-small weight-600";
    title.textContent = item.label;

    const desc = document.createElement("p");
    desc.className = "body-small outline-text";
    desc.style.margin = "0";
    desc.textContent = item.description;

    top.append(head, title, desc);

    if (item.classes?.length) {
      const cls = document.createElement("div");
      cls.className = "du-catalog-card__classes";
      cls.textContent = `.${item.classes.join(" .")}`;
      top.appendChild(cls);
    }

    const actions = document.createElement("div");
    actions.className = "du-id-actions";
    actions.style.flexWrap = "wrap";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "du-mini-btn";
    copyBtn.textContent = "Copiar para IA";
    copyBtn.addEventListener("click", async () => {
      await copyText(formatSingleItemAiRecipe(item));
      notify(`Copiado para IA: ${item.id}`, "success");
    });

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "du-mini-btn";
    addBtn.dataset.recipeToggle = item.id;
    const isAdded = state.recipe.some((r) => r.key === item.id);
    addBtn.classList.toggle("is-added", isAdded);
    addBtn.textContent = isAdded ? "✓ En receta" : "+ Receta";
    addBtn.addEventListener("click", () => {
      const classesNote = item.classes?.length ? ` (\`.${item.classes.join(".")}\`)` : "";
      const jsNote = item.jsApi ? ` · JS: \`${item.jsApi}\`` : "";
      addOrToggleRecipeEntry({
        key: item.id,
        id: item.id,
        label: item.label,
        category: item.category,
        aiLine: `- ${item.label}: ${item.id}${classesNote}${jsNote}`,
      });
    });

    actions.append(copyBtn, addBtn);

    // Botón "Combinar" cuando aplica al Combinador en Vivo
    const canCombineBtn = COMBINER_BUTTONS.some((b) => b.id === item.id);
    const canCombineMicro = COMBINER_MICROS.some((m) => m.id === item.id);
    const canCombineModal = COMBINER_MODALS.some((m) => m.id === item.id);
    const canCombineAnim = COMBINER_OPEN_ANIMS.some((a) => a.id === item.id);
    if (canCombineBtn || canCombineMicro || canCombineModal || canCombineAnim) {
      const tryBtn = document.createElement("button");
      tryBtn.type = "button";
      tryBtn.className = "du-mini-btn";
      tryBtn.textContent = "Probar en Combinador";
      tryBtn.addEventListener("click", () => {
        if (canCombineBtn) combiner.buttonId = item.id;
        if (canCombineMicro) combiner.microId = item.id;
        if (canCombineModal) { combiner.action = "modal"; combiner.modalId = item.id; }
        if (canCombineAnim) { combiner.action = "modal"; combiner.openAnimId = item.id; }
        syncCombinerRef?.();
        document.getElementById("sec-modal-studio")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" });
        notify(`Cargado en Combinador: ${item.id}`, "info");
      });
      actions.appendChild(tryBtn);
    }

    card.append(top, actions);
    frag.appendChild(card);
  });

  grid.replaceChildren(frag);
}

function initCatalogDirectory() {
  const catChips = document.getElementById("du-catalog-cat-chips");
  const searchInput = document.getElementById("du-catalog-search");

  if (catChips) {
    const frag = document.createDocumentFragment();
    CATALOG_CATEGORIES.forEach(([catId, label]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `d2-studio-chip${catId === state.catalogCategory ? " active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(catId === state.catalogCategory));
      btn.dataset.catId = catId;
      btn.textContent = label;
      btn.addEventListener("click", () => {
        state.catalogCategory = catId;
        catChips.querySelectorAll(".d2-studio-chip").forEach((b) => {
          const act = b.dataset.catId === catId;
          b.classList.toggle("active", act);
          b.setAttribute("aria-selected", String(act));
        });
        renderCatalogDirectory();
      });
      frag.appendChild(btn);
    });
    catChips.replaceChildren(frag);
  }

  searchInput?.addEventListener("input", () => {
    state.catalogQuery = searchInput.value;
    renderCatalogDirectory();
  });

  renderCatalogDirectory();
}

/* ---------- Prompt Builder Drawer ---------- */
function initPromptBuilderDrawer() {
  const pbDialog = document.getElementById("du-prompt-builder-dialog");
  const openBtn = document.getElementById("btn-pb-open-drawer");
  const quickCopyBtn = document.getElementById("btn-pb-quick-copy");
  const copyAllBtn = document.getElementById("btn-pb-copy-all");
  const clearBtn = document.getElementById("btn-pb-clear");
  const targetInput = document.getElementById("du-pb-target-input");

  if (pbDialog) wireAccessibleDialog(pbDialog);

  openBtn?.addEventListener("click", (e) => {
    syncPromptBuilderUI();
    if (pbDialog) openModal(pbDialog, { originEl: e.currentTarget, variant: "flip-morph" });
  });

  const doCopyAll = async () => {
    if (!state.recipe.length) return;
    await copyText(buildFullPromptBuilderText());
    notify(`Receta completa copiada (${state.recipe.length} piezas)`, "success");
  };

  quickCopyBtn?.addEventListener("click", doCopyAll);
  copyAllBtn?.addEventListener("click", doCopyAll);

  clearBtn?.addEventListener("click", () => {
    state.recipe = [];
    syncPromptBuilderUI();
    syncCatalogAddButtons();
    notify("Receta limpiada", "info");
  });

  targetInput?.addEventListener("input", () => {
    const previewEl = document.getElementById("du-pb-preview");
    if (previewEl) previewEl.textContent = buildFullPromptBuilderText();
  });

  syncPromptBuilderUI();
}

/* ---------- Navegación, Búsqueda y Demos Interactivos 1:1 ---------- */
function initSectionNavigation() {
  const navBtns = Array.from(document.querySelectorAll("#du-main-nav button.nav-button[data-target]"));
  navBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      navBtns.forEach((b) => {
        const active = b === btn;
        b.setAttribute("active", String(active));
        if (active) b.setAttribute("aria-current", "location");
        else b.removeAttribute("aria-current");
      });
      const target = document.getElementById(btn.dataset.target);
      target?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth", block: "start" });
    });
  });
}

function initFilterSearch() {
  const searchInput = document.getElementById("showcase-filter-input");
  const items = Array.from(document.querySelectorAll(".showcase-card[data-tags], .d2-studio-layout[data-tags]"));
  const sections = Array.from(document.querySelectorAll(".showcase-section"));
  if (!searchInput) return;

  const applyFilter = () => {
    const q = searchInput.value.trim().toLowerCase();
    items.forEach((el) => {
      const text = `${el.dataset.tags} ${el.dataset.catalogIds || ""} ${el.querySelector(".title-medium")?.textContent || ""}`.toLowerCase();
      el.hidden = Boolean(q && !text.includes(q));
    });
    sections.forEach((sec) => {
      if (sec.id === "sec-catalog-index") return;
      const visible = sec.querySelectorAll("[data-tags]:not([hidden])");
      sec.hidden = Boolean(q && visible.length === 0);
    });
  };

  searchInput.addEventListener("input", applyFilter);
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      searchInput.value = "";
      applyFilter();
      searchInput.blur();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) return;
    if (document.querySelector("dialog:modal")) return;
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  });
}

function initAuditedInteractiveDemos() {
  document.querySelectorAll("[data-scheme-btn]").forEach((b) => {
    b.addEventListener("click", () => {
      themeCtrl.setScheme(b.dataset.schemeBtn, { transition: true });
    });
  });

  document.getElementById("btn-toggle-hidden-themes")?.addEventListener("click", () => {
    state.showHiddenThemes = !state.showHiddenThemes;
    updateThemePickerUI();
  });

  document.getElementById("quick-nav-select")?.addEventListener("change", (e) => {
    state.nav = e.target.value;
    applyNavStyle({ animate: true });
  });

  document.querySelectorAll("[data-speed-btn]").forEach((b) => {
    b.addEventListener("click", () => {
      state.speed = Number(b.dataset.speedBtn);
      applyMotionSettings();
      notify(`Velocidad de animaciones: ${b.textContent.trim()}`, "info");
    });
  });

  document.getElementById("btn-toggle-reduced")?.addEventListener("click", () => {
    state.reducedMotion = !state.reducedMotion;
    applyMotionSettings();
    notify(state.reducedMotion ? "Reduced Motion activado" : "Reduced Motion desactivado", "info");
  });

  document.querySelectorAll("[data-toggle-active]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const active = btn.toggleAttribute("active");
      btn.setAttribute("aria-pressed", String(active));
    });
  });

  document.getElementById("btn-demo-pulse")?.addEventListener("click", (e) => {
    const b = e.currentTarget;
    b.dataset.pulse = "true";
    setTimeout(() => delete b.dataset.pulse, 520);
  });

  document.getElementById("btn-trigger-error-shake")?.addEventListener("click", () => {
    const inp = document.getElementById("demo-error-input");
    const wrap = document.getElementById("demo-error-wrap");
    [inp, wrap].forEach((el) => {
      if (!el) return;
      el.removeAttribute("error");
      void el.offsetWidth;
      el.setAttribute("error", "true");
    });
    notify("Error simulado con @keyframes error-vibration", "error");
  });

  document.querySelectorAll(".pretty-tabs").forEach((el) => initPrettyTabs(el));
  document.querySelectorAll(".pretty-choice-group").forEach((el) => initPrettyChoice(el));
  document.querySelectorAll(".pretty-select").forEach((el) => initPrettySelect(el));
  initAnchoredPickers(document, { onToast: notify });

  // Modals (FLIP, Liquid Goo, Translucent)
  const demoDialog = document.getElementById("du-demo-dialog");
  const modalTitle = document.getElementById("du-demo-dialog-title");
  const modalBody = document.getElementById("du-demo-dialog-body");
  if (demoDialog) {
    wireAccessibleDialog(demoDialog);

    document.getElementById("btn-modal-flip")?.addEventListener("click", (e) => {
      modalTitle.textContent = "ModalHost · FLIP Morph";
      modalBody.textContent = "Apertura desde getBoundingClientRect() del disparador con curva firma y cierre accesible por Escape o clic fuera.";
      openModal(demoDialog, { originEl: e.currentTarget, variant: "flip-morph", translucent: false });
    });

    document.getElementById("btn-modal-liquid")?.addEventListener("click", (e) => {
      modalTitle.textContent = "ModalHost · Líquido (#liquidModalGoo)";
      modalBody.textContent = "Filtro SVG #liquidModalGoo auto-inyectado como singleton por openModal() + resorte físico 60Hz.";
      openModal(demoDialog, { originEl: e.currentTarget, variant: "liquid-goo", translucent: false });
    });

    document.getElementById("btn-modal-translucent")?.addEventListener("click", (e) => {
      modalTitle.textContent = "ModalHost · Translúcido";
      modalBody.textContent = "Backdrop-filter blur(24px) saturate(2), bordes especulares inset 1px y scroll containment nativo.";
      openModal(demoDialog, { originEl: e.currentTarget, variant: "flip-morph", translucent: true });
    });
  }

  document.querySelectorAll("[data-toast-variant]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const v = btn.dataset.toastVariant;
      const msgs = {
        default: "Notificación estándar en top-layer",
        success: "Cambios guardados en sincronización",
        error: "Error de validación detectado",
        warning: "Límite de sesión próximo a vencer",
        info: "Atajo Cmd/Ctrl+K disponible",
      };
      notify(msgs[v] || "Toast activo", v);
    });
  });

  // SlotText
  const slotContainer = document.getElementById("demo-slot-text");
  const headlines = [
    "Captura ideas sin fricción.",
    "Convierte notas en tareas reales.",
    "Organiza tu semana por proyecto.",
    "Diseño Obsidian y microinteracciones.",
  ];
  let headlineIdx = 0;
  if (slotContainer) {
    setSlotText(slotContainer, headlines[0], "up");
    document.getElementById("btn-slot-next")?.addEventListener("click", () => {
      headlineIdx = (headlineIdx + 1) % headlines.length;
      setSlotText(slotContainer, headlines[headlineIdx], "up");
    });
    document.getElementById("btn-slot-prev")?.addEventListener("click", () => {
      headlineIdx = (headlineIdx - 1 + headlines.length) % headlines.length;
      setSlotText(slotContainer, headlines[headlineIdx], "down");
    });
  }

  // RollingNumber
  const rollEl = document.getElementById("demo-rolling-num");
  let rollVal = 42;
  if (rollEl) {
    setRollingNumber(rollEl, rollVal);
    document.querySelectorAll("[data-roll-delta]").forEach((btn) => {
      btn.addEventListener("click", () => {
        rollVal = Math.max(0, rollVal + Number(btn.dataset.rollDelta));
        setRollingNumber(rollEl, rollVal);
      });
    });
  }

  const bgDemo = document.getElementById("demo-pretty-bg");
  const energyRange = document.getElementById("demo-bg-energy");
  energyRange?.addEventListener("input", () => {
    bgDemo?.style.setProperty("--energy", energyRange.value);
  });

  const kanbanBoard = document.getElementById("demo-kanban-board");
  const boardViewTabs = document.getElementById("demo-board-view-tabs");
  if (kanbanBoard) {
    initKanbanDrag(kanbanBoard, ({ title, column }) => {
      notify(`"${title}" movida a ${column}`, "success");
    });
    kanbanBoard.querySelectorAll(".task-card-check").forEach((chk) => {
      chk.addEventListener("click", (e) => {
        e.stopPropagation();
        const card = chk.closest(".task-card");
        const done = card.classList.toggle("done");
        chk.setAttribute("aria-pressed", String(done));
        if (done) chk.innerHTML = renderIcon("check", { size: 14 });
        else chk.replaceChildren();
      });
    });
    boardViewTabs?.addEventListener("tabs:change", (e) => {
      const isList = e.detail.value === "lista";
      const cards = Array.from(kanbanBoard.querySelectorAll(".task-card[data-vt-task]"));
      cards.forEach((c) => { c.style.viewTransitionName = c.dataset.vtTask; });
      runViewTransition(
        () => kanbanBoard.classList.toggle("view-list", isList),
        { onFinished: () => cards.forEach((c) => { c.style.viewTransitionName = ""; }) }
      );
    });
  }

  const toolbarBtns = Array.from(document.querySelectorAll("#demo-note-toolbar .toolbar-btn"));
  const savingDot = document.getElementById("demo-saving-dot");
  const savingText = document.getElementById("demo-saving-label");
  toolbarBtns.forEach((b) => {
    b.addEventListener("click", () => {
      const active = b.classList.toggle("active");
      b.setAttribute("aria-pressed", String(active));
      if (savingDot && savingText) {
        savingDot.className = "saving-dot visible saving-dot--processing";
        savingText.textContent = "Guardando…";
        window.setTimeout(() => {
          savingDot.className = "saving-dot visible";
          savingText.textContent = "Guardado";
        }, 700);
      }
    });
  });

  document.querySelectorAll("[data-quote-trigger]").forEach((btn) => {
    const qId = btn.dataset.quoteTrigger;
    const toggle = (on) => {
      document.querySelectorAll(`.source-quote[data-quote-id="${qId}"]`).forEach((q) => q.classList.toggle("is-lit", on));
    };
    btn.addEventListener("mouseenter", () => toggle(true));
    btn.addEventListener("mouseleave", () => toggle(false));
    btn.addEventListener("focus", () => toggle(true));
    btn.addEventListener("blur", () => toggle(false));
  });

  const lensZone = document.getElementById("demo-lens-zone");
  const lensFreeCheck = document.getElementById("demo-lens-no-alt");
  if (lensZone) {
    initAgentLens(lensZone, {
      requireAlt: () => !(lensFreeCheck && lensFreeCheck.checked),
    });
  }

  const stickyCanvas = document.getElementById("demo-sticky-canvas");
  if (stickyCanvas) initStickyDemo(stickyCanvas);

  const flowStage = document.getElementById("demo-flow-stage");
  document.getElementById("btn-replay-flow")?.addEventListener("click", (e) => {
    if (!flowStage) return;
    revealFromOrigin(flowStage, e.currentTarget, { duration: 680 });
    flowIn(flowStage, { target: ".flow-demo-card", animationStyle: 2, startScale: 0.85, stagger: 55, blur: 20, duration: 420 });
  });

  const codeDialog = document.getElementById("du-code-dialog");
  const codeEl = document.getElementById("du-code-dialog-code");
  const codeTitle = document.getElementById("du-code-dialog-title");
  if (codeDialog && codeEl) {
    wireAccessibleDialog(codeDialog);
    document.getElementById("du-code-copy-btn")?.addEventListener("click", async () => {
      await copyText(codeEl.textContent);
      notify("Snippet copiado al portapapeles", "success");
    });

    document.querySelectorAll("[data-inspect-card]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const card = btn.closest(".showcase-card");
        const stage = card?.querySelector(".showcase-stage");
        if (!stage) return;
        codeTitle.textContent = card.querySelector(".title-medium")?.textContent || "Código del componente";
        codeEl.textContent = stage.innerHTML.trim().replace(/\n {12}/g, "\n");
        openModal(codeDialog, { originEl: btn, variant: "flip-morph" });
      });
    });
  }

  // NavMenu + Settings (Liquid Goo)
  const navMenuDialog = document.getElementById("du-nav-menu-dialog");
  const settingsDialog = document.getElementById("du-settings-dialog");
  const settingsTabs = document.getElementById("settings-nav-tabs");
  const settingsPanes = Array.from(document.querySelectorAll("[data-settings-pane]"));

  const activateSettingsTab = (tabValue, { animate = true } = {}) => {
    const targetVal = tabValue || "account";
    settingsTabs?.querySelectorAll(".pretty-tabs__tab").forEach((t) => {
      const isActive = t.dataset.value === targetVal;
      t.classList.toggle("active", isActive);
      t.setAttribute("aria-selected", String(isActive));
    });
    let activePane = null;
    settingsPanes.forEach((pane) => {
      const match = pane.dataset.settingsPane === targetVal;
      pane.hidden = !match;
      if (match) activePane = pane;
    });
    if (animate && activePane) flowIn(activePane, { target: "[data-flow-item]" });
  };

  const syncSettingsAppearanceUI = () => {
    const curScheme = themeCtrl?.getScheme() || "system";
    document.querySelectorAll("[data-settings-scheme]").forEach((b) => {
      const active = b.dataset.settingsScheme === curScheme;
      b.toggleAttribute("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-settings-speed]").forEach((b) => {
      const active = Number(b.dataset.settingsSpeed) === state.speed;
      b.toggleAttribute("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  };

  const openStudioSettings = (originEl, initialTab = "account", extra = {}) => {
    if (!settingsDialog) return;
    activateSettingsTab(initialTab, { animate: false });
    syncSettingsAppearanceUI();
    openModal(settingsDialog, {
      originEl,
      variant: "liquid-goo",
      energy: extra.energy ?? 1,
      speedMultiplier: extra.speedMultiplier ?? null,
      originBg: "var(--md-sys-color-on-background)",
      originRadius: 64,
    });
    const activePane = settingsPanes.find((p) => !p.hidden);
    if (activePane) {
      window.setTimeout(() => flowIn(activePane, { target: "[data-flow-item]" }), 160 * Math.max(0.1, state.speed));
    }
  };

  DevandUI.configure({ notify, openSettings: openStudioSettings });

  if (navMenuDialog) {
    wireAccessibleDialog(navMenuDialog);
    ["btn-du-options", "btn-du-brand"].forEach((id) => {
      document.getElementById(id)?.addEventListener("click", (e) => {
        openNavMenu(navMenuDialog, e.currentTarget);
      });
    });

    navMenuDialog.querySelectorAll("[data-nav-menu-action]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        const act = btn.dataset.navMenuAction;
        const trigger = e.currentTarget;
        closeModal(navMenuDialog);
        if (act === "cmdk") {
          document.getElementById("btn-open-cmdk")?.click();
        } else if (act === "feedback") {
          DevandUI.openModal({ preset: "feedback", variant: "flip-morph", trigger });
        } else if (act === "coffee") {
          DevandUI.openModal({ preset: "buy-me-a-coffee", variant: "radial-origin", trigger });
        } else if (act === "reload") {
          notify("Vista sincronizada sin recargar la página", "info");
        }
      });
    });
  }

  if (settingsDialog) {
    wireAccessibleDialog(settingsDialog);
    settingsTabs?.addEventListener("tabs:change", (e) => {
      activateSettingsTab(e.detail.value, { animate: true });
    });

    document.querySelectorAll("[data-open-settings]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        openStudioSettings(e.currentTarget, btn.dataset.openSettings || "account");
      });
    });

    const verifyBtn = document.getElementById("btn-settings-verify");
    const verifyStatus = document.getElementById("settings-verify-status");
    const accountNameInput = document.getElementById("settings-account-name-input");
    if (accountNameInput) {
      const savedName = safeStorageGet("devand-ui-account-name");
      if (savedName) accountNameInput.value = savedName;
      const saveName = () => {
        const next = accountNameInput.value.trim() || "Alex Rivera";
        accountNameInput.value = next;
        safeStorageSet("devand-ui-account-name", next);
      };
      accountNameInput.addEventListener("change", () => {
        saveName();
        notify(`Nombre actualizado: ${accountNameInput.value}`, "success");
      });
      accountNameInput.addEventListener("keydown", (e) => {
        if (e.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter") {
          e.preventDefault();
          accountNameInput.blur();
        }
      });
    }

    verifyBtn?.addEventListener("click", () => {
      const done = verifyBtn.dataset.verified === "true";
      verifyBtn.dataset.verified = String(!done);
      verifyBtn.textContent = !done ? "Verificado" : "Verificar";
      if (verifyStatus) verifyStatus.textContent = !done ? "Correo verificado" : "Sin verificar";
      notify(!done ? "Correo marcado como verificado" : "Estado de verificación restablecido", !done ? "success" : "info");
    });

    document.querySelectorAll("[data-settings-scheme]").forEach((b) => {
      b.addEventListener("click", () => {
        themeCtrl.setScheme(b.dataset.settingsScheme, { transition: true });
        syncSettingsAppearanceUI();
      });
    });

    document.querySelectorAll("[data-settings-speed]").forEach((b) => {
      b.addEventListener("click", () => {
        state.speed = Number(b.dataset.settingsSpeed);
        state.reducedMotion = false;
        applyMotionSettings();
        syncSettingsAppearanceUI();
        notify(`Velocidad de animación: ${b.textContent.trim()}`, "info");
      });
    });
  }
}

/* ---------- Bootstrap ---------- */
async function bootstrap() {
  installInvokerCommandsFallback(document);
  initDetailsNameFallback(document);
  initFocusgroupMenuFallback(document);
  initScrollProgressFallback(document);

  hydrateIcons(document);

  themeCtrl = initTheme({
    storageKey: "devand-ui-theme",
    defaultTheme: "obsidian",
    defaultScheme: "system",
    onChange: () => {
      updateThemePickerUI();
      updateTokenTable();
      syncSchemeButtons();
      updateDynamicThemeAndNavBars();
    },
  });

  updateThemePickerUI();
  updateTokenTable();
  syncSchemeButtons();
  applyNavStyle();
  applyMotionSettings();
  initSectionNavigation();
  initFilterSearch();
  initAuditedInteractiveDemos();
  initCombinerAndStudioWidgets();
  initPromptBuilderDrawer();

  // Cargar src/catalog.json como fuente única de verdad
  try {
    const res = await fetch("../src/catalog.json");
    if (res.ok) {
      const data = await res.json();
      state.catalog = data.items || [];
      state.catalogMap = new Map(state.catalog.map((i) => [i.id, i]));
      hydrateCardIdStrips();
      updateDynamicThemeAndNavBars();
      initCatalogDirectory();
    }
  } catch (err) {
    console.error("No se pudo cargar ../src/catalog.json:", err);
  }

  const cmdkCommands = [
    { label: "Ir a Temas & Tokens", category: "Sección", icon: "palette", action: () => document.getElementById("sec-tokens")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Ir al Combinador en Vivo", category: "Sección", icon: "layers", action: () => document.getElementById("sec-modal-studio")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Ir a Botones & Inputs", category: "Sección", icon: "smart_button", action: () => document.getElementById("sec-buttons-inputs")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Ir a Componentes 1:1", category: "Sección", icon: "widgets", action: () => document.getElementById("sec-components-1to1")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Ir a Animaciones & Física", category: "Sección", icon: "animation", action: () => document.getElementById("sec-motion-physics")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Ir a Componentes Extendidos", category: "Sección", icon: "auto_awesome", action: () => document.getElementById("sec-new-components")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Ir al Catálogo completo de IDs", category: "Sección", icon: "code", action: () => document.getElementById("sec-catalog-index")?.scrollIntoView({ behavior: state.reducedMotion ? "auto" : "smooth" }) },
    { label: "Abrir Prompt Builder", category: "Studio", icon: "auto_awesome", action: () => document.getElementById("btn-pb-open-drawer")?.click() },
    { label: "Abrir Buy me a coffee (Radial Origin)", category: "Modal", icon: "heart_smile", action: () => DevandUI.openModal({ preset: "buy-me-a-coffee", variant: "radial-origin" }) },
    { label: "Abrir Ver Feedback (FLIP Morph)", category: "Modal", icon: "feedback", action: () => DevandUI.openModal({ preset: "feedback", variant: "flip-morph" }) },
    { label: "Abrir Configuración (Liquid Goo)", category: "Modal", icon: "settings", action: () => document.getElementById("btn-toolbar-settings")?.click() },
    { label: "Alternar Modo Claro / Oscuro", category: "Acción", icon: "contrast", action: () => themeCtrl.setScheme(themeCtrl.getResolvedScheme() === "dark" ? "light" : "dark", { transition: true }) },
    { label: "Probar Tema Cobalt", category: "Tema", icon: "water_drop", action: () => themeCtrl.setTheme("cobalt", { transition: true }) },
    { label: "Probar Tema Obsidian", category: "Tema", icon: "dark_mode", action: () => themeCtrl.setTheme("obsidian", { transition: true }) },
  ];

  initCommandPalette(document, { commands: cmdkCommands, onToast: notify });
  initTooltipsAndToggletips(document);
  initNewButtons(document, { onToast: notify });
  initSwitchesAndSliders(document);
  initSkeletonBadgesStepper(document);
  initSortableTable(document);
  initContextMenu(document, { onToast: notify });
  initTiltCard(document);
  initAiStreamingDemo(document);
  initBottomSheet(document);
  initBannerStack(document);
  initAccessibleForms(document, { onToast: notify });
}

if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
