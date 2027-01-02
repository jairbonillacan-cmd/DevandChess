/**
 * CSS tree-shaking helpers for `devand-ui` inside DevandChess.
 *
 * 1. `stripShowcaseLayerBlocks(css)`: removes `@layer showcase { ... }` rule blocks while preserving
 *    deterministic `@layer theme, base, ..., showcase, utilities;` order declarations and `@layer showcase;`.
 * 2. `stripDeadDevandCss(css)`: runs `stripShowcaseLayerBlocks` AND safely strips confirmed dead
 *    showcase/demo-only `devand-ui` widget rules (calendar, analog clock, coffee support modal,
 *    feedback hub, kanban board, sticky notes, agent lens, note toolbar, animated blob background,
 *    demo account/agent settings tabs, avatar stack, FAB morph, standalone sheet/banner/ring/toggletip
 *    demos, unloaded Material Symbols font rules, and unused gradient/glass demo helpers) ONLY inside
 *    `@layer components`, `@layer tokens`, `@layer presets`, and `@layer atomic`.
 *
 * Strict safety invariants:
 * - `@layer theme`, `base`, `reset`, `themes` (all 19 themes), `motion` (all animations),
 *   `nav` (all 7 nav styles), and `utilities` are NEVER modified.
 * - Live selectors inside comma-separated lists are always preserved verbatim.
 * - Every modal (`#liquidModalGoo`, `.du-dialog`, `.modal-window`, `.d2-modal*`, `.d2-confirm-*`,
 *   `.d2-create-task*`, `.settings-modal*`), switch, slider, tooltip, tab, choice, select, details,
 *   skeleton, badge, stepper, linear progress, table, context menu, tilt card, command palette,
 *   toast, rolling number, slot text, button (`style-1..8`, `.btn-split*`, `.btn-async*`,
 *   `.btn-hold-confirm*`, `.btn-icon-swap*`), input (`input.style-*`, `.du-autogrow`,
 *   `.du-field-group`, `.du-custom-select`), and matrix loader selector is preserved 100% intact.
 */

const STRIPPABLE_LAYERS = new Set(['components', 'tokens', 'presets', 'atomic']);

const DEAD_CONTAINER_RE = /^@container\s+(?:kanban|task|sticky|form)(?=[\s(])/i;

/**
 * Confirmed 100% unused `devand-ui` demo/showcase-only widget selectors.
 * Uses CSS identifier boundary guards (`(?![a-zA-Z0-9_-])`) so prefixes never bleed into live
 * classes (e.g. `.d2-create-task`, `.d2-confirm-*`, `.d2-modal-*`, `.pretty-select*`, `.du-tooltip*`,
 * `.du-field-group`, `.settings-modal*`, `.settings-panel`, `.settings-sidebar*`, `.settings-tabs*`,
 * `.settings-content`, `.modal-window.style-translucent`).
 */
const DEAD_SHOWCASE_SELECTOR_RE = new RegExp(
  [
    '\\.showcase-(?:stage|card|section)(?![a-zA-Z0-9_-])',
    '\\.d2-cal(?:-[a-z0-9-]+)?(?![a-zA-Z0-9_-])',
    '\\.d2-time(?:-[a-z0-9-]+)?(?![a-zA-Z0-9_-])',
    '\\.d2-select-(?:menu|search|search-input|search-ico|options|opt|opt-row|opt-dot|opt-icon|opt-label|opt-hint|opt-desc|empty|footer)(?![a-zA-Z0-9_-])',
    '\\.d2-section-(?:heading|heading-label|count|chevron|group|group-inner)(?![a-zA-Z0-9_-])',
    '\\.d2-support-[a-z0-9-]+(?![a-zA-Z0-9_-])',
    '\\.d2-fb-[a-z0-9-]+(?![a-zA-Z0-9_-])',
    '\\.d2-note-(?:feedback-pill|fb-icon|fb-input)(?![a-zA-Z0-9_-])',
    '\\.d2-options-menu(?:-[a-z0-9-]+)?(?![a-zA-Z0-9_-])',
    '\\.d2-task-(?:list|item|row|check|body|title|chips|actions)(?![a-zA-Z0-9_-])',
    '\\.d2-task-form(?:-(?:group|row|footer))?(?![a-zA-Z0-9_-])',
    '\\.d2-danger-btn(?![a-zA-Z0-9_-])',
    '\\.d2-(?:fold-btn|subtasks-wrap|subtasks-inner|subtask-row)(?![a-zA-Z0-9_-])',
    '\\.pretty-(?:calendar-grid|cal-head|cal-day|time-grid|time-slot|picker-popover)(?![a-zA-Z0-9_-])',
    '\\.pretty-bg(?:__[a-z0-9-]+)?(?![a-zA-Z0-9_-])',
    '\\.board-(?:strip|column|column-header|column-cards)(?![a-zA-Z0-9_-])',
    '\\.task-card(?:-[a-z0-9-]+)?(?![a-zA-Z0-9_-])',
    '\\.status-chip(?![a-zA-Z0-9_-])',
    '\\.sticky-(?:canvas|note|note-[a-z0-9-]+)(?![a-zA-Z0-9_-])',
    '\\[data-sticky-color(?:=[^\\]]+)?\\]',
    '\\.agent-lens-(?:zone|box)(?![a-zA-Z0-9_-])',
    '\\[data-entity\\]\\.is-lens-selected(?![a-zA-Z0-9_-])',
    '\\.note-toolbar(?![a-zA-Z0-9_-])',
    '\\.toolbar-(?:btn|divider)(?![a-zA-Z0-9_-])',
    '\\.saving-dot(?:--processing)?(?![a-zA-Z0-9_-])',
    '\\.source-quote(?![a-zA-Z0-9_-])',
    '\\.settings-(?:account-hero|account-field|account-value-lg|account-input|verify-bar|agent-card|agent-card--outlined|meter)(?![a-zA-Z0-9_-])',
    '\\.nav-menu-(?:head|title|list|item)(?![a-zA-Z0-9_-])',
    '\\.style-translucent-inverted(?![a-zA-Z0-9_-])',
    '\\.btn-settings-gear(?![a-zA-Z0-9_-])',
    '\\[data-open-settings\\]',
    '\\.du-avatar(?:-stack)?(?![a-zA-Z0-9_-])',
    '\\.fab-morph(?:__[a-z0-9-]+)?(?![a-zA-Z0-9_-])',
    // Confirmed 0-hit devand-ui showcase/demo widgets in @layer components
    '\\.du-toggletip(?:__inner)?(?![a-zA-Z0-9_-])',
    '\\.du-ring-(?:svg|bg|val)(?![a-zA-Z0-9_-])',
    '\\.du-sort-(?:btn|arrow)(?![a-zA-Z0-9_-])',
    '\\.du-context-zone(?![a-zA-Z0-9_-])',
    '\\.du-sheet(?:__(?:card|handle))?(?![a-zA-Z0-9_-])',
    '\\.du-banner(?:-stack)?(?![a-zA-Z0-9_-])',
    '\\.du-stream-word(?![a-zA-Z0-9_-])',
    '\\.du-skel-avatar(?![a-zA-Z0-9_-])',
    // Confirmed 0-hit demo form helpers in @layer presets (never touches style-1..8 buttons or input.style-*)
    '\\.du-form-(?:grid|row)(?![a-zA-Z0-9_-])',
    '\\.du-field-(?:label|hint|error)(?![a-zA-Z0-9_-])',
    '\\.has-error-fallback(?![a-zA-Z0-9_-])',
    '\\.growable-textarea(?![a-zA-Z0-9_-])',
    '\\[data-input-label\\]',
    // Confirmed 0-hit unloaded icon-font & demo utilities in @layer atomic
    '\\.md-icon(?![a-zA-Z0-9_-])',
    '\\.material-symbols-rounded(?![a-zA-Z0-9_-])',
    '\\.auto-contrast-surface(?![a-zA-Z0-9_-])',
    '\\.text-gradient(?:-primary|-pretty-animated)?(?![a-zA-Z0-9_-])',
    '\\.text-link(?![a-zA-Z0-9_-])',
    '\\.style-glass(?![a-zA-Z0-9_-])',
  ].join('|')
);

function skipComment(css: string, start: number): number {
  const end = css.indexOf('*/', start + 2);
  return end === -1 ? css.length : end + 2;
}

function skipString(css: string, start: number): number {
  const quote = css[start];
  let i = start + 1;
  const len = css.length;
  while (i < len) {
    if (css[i] === '\\') {
      i += 2;
      continue;
    }
    if (css[i] === quote) {
      return i + 1;
    }
    i++;
  }
  return len;
}

/** Finds the index right AFTER the matching `}` for an opening `{` at `openBrace`. */
function findMatchingBraceEnd(css: string, openBrace: number): number {
  let depth = 0;
  let i = openBrace;
  const len = css.length;
  while (i < len) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(css, i);
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  return len;
}

/** Strips CSS block comments from a selector prelude for clean matching. */
function stripCommentsFromPrelude(text: string): string {
  if (!text.includes('/*')) return text;
  let out = '';
  let i = 0;
  const len = text.length;
  while (i < len) {
    if (text[i] === '/' && text[i + 1] === '*') {
      i = skipComment(text, i);
      continue;
    }
    if (text[i] === '"' || text[i] === "'") {
      const end = skipString(text, i);
      out += text.slice(i, end);
      i = end;
      continue;
    }
    out += text[i];
    i++;
  }
  return out;
}

/** Splits a CSS selector list on top-level commas only (never inside `(...)`, `[...]`, strings, or comments). */
function splitTopLevelSelectors(prelude: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let i = 0;
  const len = prelude.length;

  while (i < len) {
    const ch = prelude[i];
    if (ch === '/' && prelude[i + 1] === '*') {
      i = skipComment(prelude, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i = skipString(prelude, i);
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')' && parenDepth > 0) parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']' && bracketDepth > 0) bracketDepth--;
    else if (ch === ',' && parenDepth === 0 && bracketDepth === 0) {
      parts.push(prelude.slice(start, i));
      start = i + 1;
    }
    i++;
  }

  parts.push(prelude.slice(start));
  return parts;
}

function isDeadShowcaseSelector(selector: string): boolean {
  const clean = stripCommentsFromPrelude(selector).trim();
  if (!clean) return false;
  return DEAD_SHOWCASE_SELECTOR_RE.test(clean);
}

/** Returns true if a CSS block body still contains any non-whitespace, non-comment tokens. */
function hasMeaningfulCss(css: string): boolean {
  let i = 0;
  const len = css.length;
  while (i < len) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      i = skipComment(css, i);
      continue;
    }
    if (!/\s/.test(ch)) return true;
    i++;
  }
  return false;
}

/** Extracts leading whitespace + block comments so partially trimmed selector lists stay clean. */
function extractLeadingTrivia(text: string): { trivia: string; rest: string } {
  let i = 0;
  const len = text.length;
  while (i < len) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }
    if (text[i] === '/' && text[i + 1] === '*') {
      i = skipComment(text, i);
      continue;
    }
    break;
  }
  return { trivia: text.slice(0, i), rest: text.slice(i) };
}

/**
 * Recursively strips dead showcase/demo rules inside `@layer components` / `@layer tokens` /
 * `@layer presets` and any nested `@media` / `@supports` / `@container` wrappers.
 */
function stripDeadRulesInBlock(css: string): string {
  let out = '';
  let i = 0;
  const len = css.length;

  while (i < len) {
    // Preserve whitespace & comments outside rules
    if (/\s/.test(css[i])) {
      out += css[i];
      i++;
      continue;
    }
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = skipComment(css, i);
      out += css.slice(i, end);
      i = end;
      continue;
    }

    const ruleStart = i;
    let parenDepth = 0;
    let bracketDepth = 0;
    let delimIdx = -1;
    let delimChar = '';

    while (i < len) {
      const ch = css[i];
      if (ch === '/' && css[i + 1] === '*') {
        i = skipComment(css, i);
        continue;
      }
      if (ch === '"' || ch === "'") {
        i = skipString(css, i);
        continue;
      }
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']' && bracketDepth > 0) bracketDepth--;
      else if ((ch === '{' || ch === ';') && parenDepth === 0 && bracketDepth === 0) {
        delimIdx = i;
        delimChar = ch;
        break;
      }
      i++;
    }

    // Unterminated trailing fragment -> keep verbatim
    if (delimIdx === -1) {
      out += css.slice(ruleStart);
      break;
    }

    // Statement rule (e.g. `@import`, `@layer ...;`, declaration) -> keep verbatim
    if (delimChar === ';') {
      out += css.slice(ruleStart, delimIdx + 1);
      i = delimIdx + 1;
      continue;
    }

    // Block rule: `prelude { inner }`
    const blockEnd = findMatchingBraceEnd(css, delimIdx);
    const prelude = css.slice(ruleStart, delimIdx);
    const trimmedPrelude = stripCommentsFromPrelude(prelude).trim();

    if (trimmedPrelude.startsWith('@')) {
      const atNameMatch = /^@([a-zA-Z-]+)/.exec(trimmedPrelude);
      const atName = atNameMatch ? atNameMatch[1].toLowerCase() : '';

      if (atName === 'container' && DEAD_CONTAINER_RE.test(trimmedPrelude)) {
        i = blockEnd;
        continue;
      }

      if (
        atName === 'media' ||
        atName === 'supports' ||
        atName === 'container' ||
        atName === 'starting-style'
      ) {
        const inner = css.slice(delimIdx + 1, blockEnd - 1);
        const nextInner = stripDeadRulesInBlock(inner);
        if (!hasMeaningfulCss(nextInner)) {
          i = blockEnd;
          continue;
        }
        if (nextInner === inner) {
          out += css.slice(ruleStart, blockEnd);
        } else {
          out += `${prelude}{${nextInner}}`;
        }
        i = blockEnd;
        continue;
      }

      // `@keyframes`, `@property`, `@font-face`, etc. -> keep verbatim
      out += css.slice(ruleStart, blockEnd);
      i = blockEnd;
      continue;
    }

    // Style rule: inspect individual top-level selectors
    const selectors = splitTopLevelSelectors(prelude);
    let deadCount = 0;
    const liveSelectors: string[] = [];

    for (const sel of selectors) {
      if (isDeadShowcaseSelector(sel)) {
        deadCount++;
      } else {
        liveSelectors.push(sel);
      }
    }

    if (deadCount === 0) {
      // Zero mutation on live rules
      out += css.slice(ruleStart, blockEnd);
    } else if (liveSelectors.length > 0) {
      const firstLive = extractLeadingTrivia(liveSelectors[0]);
      const rebuilt = [firstLive.rest.trim(), ...liveSelectors.slice(1).map((s) => s.trim())].join(',');
      out += `${firstLive.trivia}${rebuilt}${css.slice(delimIdx, blockEnd)}`;
    }
    // else: all selectors in this rule were dead showcase widgets -> drop entire rule

    i = blockEnd;
  }

  return out;
}

/**
 * Strips unused `@layer showcase { ... }` rule blocks from CSS while preserving:
 * - Deterministic `@layer theme, base, reset, tokens, themes, atomic, presets, motion, nav, components, showcase, utilities;` order declarations
 * - Statement forms (`@layer showcase;`)
 * - 100% of every other CSS layer (`theme`, `base`, `reset`, `tokens`, `themes`, `atomic`, `presets`, `motion`, `nav`, `components`, `utilities`).
 */
export function stripShowcaseLayerBlocks(css: string): string {
  if (!css.includes('@layer')) return css;

  let out = '';
  let i = 0;
  const len = css.length;

  while (i < len) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const end = skipComment(css, i);
      out += css.slice(i, end);
      i = end;
      continue;
    }

    if (css[i] === '"' || css[i] === "'") {
      const end = skipString(css, i);
      out += css.slice(i, end);
      i = end;
      continue;
    }

    // Detect `@layer showcase { ... }` block (NOT `@layer ..., showcase, ...;` and NOT `@layer showcase;`)
    if (css[i] === '@' && css.slice(i, i + 6).toLowerCase() === '@layer') {
      const afterAtLayer = css[i + 6];
      if (afterAtLayer && /\s/.test(afterAtLayer)) {
        let cursor = i + 6;
        while (cursor < len && /\s/.test(css[cursor])) cursor++;
        if (css.slice(cursor, cursor + 8).toLowerCase() === 'showcase') {
          let afterName = cursor + 8;
          const nextBoundary = css[afterName];
          if (!nextBoundary || /[\s{]/.test(nextBoundary)) {
            while (afterName < len && /\s/.test(css[afterName])) afterName++;
            if (css[afterName] === '{') {
              i = findMatchingBraceEnd(css, afterName);
              continue;
            }
          }
        }
      }
    }

    out += css[i];
    i++;
  }

  return out;
}

/**
 * Removes `@layer showcase { ... }` blocks AND strips confirmed dead showcase/demo widget rules
 * inside `@layer components`, `@layer tokens`, `@layer presets`, and `@layer atomic`.
 * Never modifies `@layer themes`, `@layer nav`, `@layer motion`, `@layer base`, or `@layer utilities`.
 */
export function stripDeadDevandCss(css: string): string {
  const withoutShowcase = stripShowcaseLayerBlocks(css);
  if (!withoutShowcase.includes('@layer')) return withoutShowcase;

  let out = '';
  let i = 0;
  const len = withoutShowcase.length;

  while (i < len) {
    if (withoutShowcase[i] === '/' && withoutShowcase[i + 1] === '*') {
      const end = skipComment(withoutShowcase, i);
      out += withoutShowcase.slice(i, end);
      i = end;
      continue;
    }

    if (withoutShowcase[i] === '"' || withoutShowcase[i] === "'") {
      const end = skipString(withoutShowcase, i);
      out += withoutShowcase.slice(i, end);
      i = end;
      continue;
    }

    if (
      withoutShowcase[i] === '@' &&
      withoutShowcase.slice(i, i + 6).toLowerCase() === '@layer' &&
      /\s/.test(withoutShowcase[i + 6] ?? '')
    ) {
      let cursor = i + 6;
      while (cursor < len && /\s/.test(withoutShowcase[cursor])) cursor++;
      const nameStart = cursor;
      while (cursor < len && /[a-zA-Z0-9_-]/.test(withoutShowcase[cursor])) cursor++;
      const layerName = withoutShowcase.slice(nameStart, cursor).toLowerCase();

      let afterName = cursor;
      while (afterName < len && /\s/.test(withoutShowcase[afterName])) afterName++;

      if (withoutShowcase[afterName] === '{' && STRIPPABLE_LAYERS.has(layerName)) {
        const blockEnd = findMatchingBraceEnd(withoutShowcase, afterName);
        const header = withoutShowcase.slice(i, afterName);
        const inner = withoutShowcase.slice(afterName + 1, blockEnd - 1);
        const nextInner = stripDeadRulesInBlock(inner);
        if (nextInner === inner) {
          out += withoutShowcase.slice(i, blockEnd);
        } else {
          out += `${header}{${nextInner}}`;
        }
        i = blockEnd;
        continue;
      }
    }

    out += withoutShowcase[i];
    i++;
  }

  return out;
}
