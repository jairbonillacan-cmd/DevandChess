import 'devand-ui/reset.css';
import 'devand-ui/styles.css';
import './styles/landing.css';

import {
  type ColorScheme,
  closeModal,
  createToastHost,
  ensureLiquidGooFilter,
  hydrateIcons,
  initPrettyChoice,
  initTheme,
  openModal,
  positionPopoverFallback,
  renderIcon,
  runViewTransition,
  THEMES,
  type ThemeController,
  type ThemeId,
  wireAccessibleDialog,
} from 'devand-ui';

import {
  ARCHITECTURE_SPECS,
  BOARD_THEMES,
  type BoardCategory,
  COPY,
  CURATED_POSITIONS,
  CURATED_PRESETS,
  EXPLORER_PREVIEW_MOVES,
  GITHUB_LICENSE_URL,
  GITHUB_REPO_URL,
  HERO_CAPTURE,
  type Lang,
  NAG_SYMBOLS,
  PIECE_SETS,
  PRODUCT_CAPTURES,
  QUICK_START_STEPS,
  TRAINING_RHYTHM,
} from './data/content';

const LANG_STORAGE_KEY = 'devandchess-landing-lang';
const ORDERED_THEMES = [...THEMES].sort((a, b) => a.order - b.order);
const BOARD_CATEGORIES: readonly BoardCategory[] = ['all', 'classic', 'wood', 'modern', 'soft'];
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

const PIECE_MAP: Record<string, string> = {
  K: 'wK',
  Q: 'wQ',
  R: 'wR',
  B: 'wB',
  N: 'wN',
  P: 'wP',
  k: 'bK',
  q: 'bQ',
  r: 'bR',
  b: 'bB',
  n: 'bN',
  p: 'bP',
};

interface AppState {
  lang: Lang;
  boardId: string;
  pieceSetId: string;
  presetId: string | null;
  boardCategory: BoardCategory;
  positionId: string;
  boardFlipped: boolean;
  showCoords: boolean;
  selectedSquare: string | null;
  activeNag: string;
}

function loadInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'es') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'en';
}

function saveLang(lang: Lang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage access errors
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function parseFenPlacement(fen: string): Map<string, string> {
  const squares = new Map<string, string>();
  const placement = fen.split(' ')[0] ?? '';
  const rows = placement.split('/');
  rows.forEach((row, rankIdx) => {
    let fileIdx = 0;
    for (const ch of row) {
      const skip = Number(ch);
      if (Number.isInteger(skip) && skip >= 1 && skip <= 8) {
        fileIdx += skip;
      } else {
        const pieceCode = PIECE_MAP[ch];
        const file = FILES[fileIdx];
        const rank = RANKS[rankIdx];
        if (pieceCode && file && rank) {
          squares.set(`${file}${rank}`, pieceCode);
        }
        fileIdx += 1;
      }
    }
  });
  return squares;
}

function renderGithubSvg(): string {
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.16c-3.34.73-4.04-1.42-4.04-1.42-.55-1.39-1.33-1.76-1.33-1.76-1.09-.75.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z"/></svg>`;
}

function renderChevronDownSvg(): string {
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
}

function renderSunMoonSvg(resolved: 'light' | 'dark'): string {
  if (resolved === 'dark') {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  }
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
}

function renderWindowControlsSvg(): string {
  return `
    <svg width="46" height="10" viewBox="0 0 46 10" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
      <line x1="1" y1="5" x2="9" y2="5" />
      <rect x="19" y="1" width="8" height="8" rx="1" />
      <line x1="37" y1="1" x2="45" y2="9" />
      <line x1="45" y1="1" x2="37" y2="9" />
    </svg>`;
}

function renderBoardSwatchesHtml(state: AppState): string {
  const visibleBoards =
    state.boardCategory === 'all'
      ? BOARD_THEMES
      : BOARD_THEMES.filter((b) => b.category === state.boardCategory);

  return visibleBoards
    .map(
      (board) => `
      <button
        type="button"
        class="dc-board-swatch"
        data-board-theme="${escapeHtml(board.id)}"
        aria-pressed="${board.id === state.boardId ? 'true' : 'false'}"
        title="${escapeHtml(board.label[state.lang])}"
      >
        <span class="dc-board-swatch__mini" style="--sw-light: ${board.light}; --sw-dark: ${board.dark}"></span>
        <span class="dc-board-swatch__name">${escapeHtml(board.shortLabel[state.lang])}</span>
      </button>`
    )
    .join('');
}

function buildAppHtml(state: AppState, resolvedScheme: 'light' | 'dark'): string {
  const t = COPY[state.lang];
  const lang = state.lang;
  const darkHeroAttrs =
    resolvedScheme === 'dark'
      ? 'fetchpriority="high" decoding="sync"'
      : 'fetchpriority="low" loading="lazy" decoding="async"';
  const lightHeroAttrs =
    resolvedScheme === 'light'
      ? 'fetchpriority="high" decoding="sync"'
      : 'fetchpriority="low" loading="lazy" decoding="async"';

  const themeSwatchesHtml = ORDERED_THEMES.map(
    (theme) => `
      <button
        type="button"
        class="color-ball"
        data-theme-id="${escapeHtml(theme.id)}"
        aria-label="${escapeHtml(theme.label)}"
        aria-pressed="false"
        title="${escapeHtml(theme.label)}"
        style="background: ${escapeHtml(theme.swatch)}"
      >
        <span class="color-ball__dot-check" aria-hidden="true"></span>
      </button>`
  ).join('');

  const presetsHtml = CURATED_PRESETS.map((preset) => {
    const board = BOARD_THEMES.find((b) => b.id === preset.boardId) ?? BOARD_THEMES[0];
    return `
      <button
        type="button"
        class="dc-preset-btn"
        data-preset-id="${escapeHtml(preset.id)}"
        aria-pressed="${state.presetId === preset.id ? 'true' : 'false'}"
      >
        <span class="dc-preset-btn__preview" style="--sw-light: ${board.light}; --sw-dark: ${board.dark}">
          <img src="/pieces/${escapeHtml(preset.pieceSetId)}/wN.svg" alt="" width="28" height="28" loading="lazy" decoding="async" />
        </span>
        <span class="dc-preset-btn__name">${escapeHtml(preset.label[lang])}</span>
      </button>`;
  }).join('');

  const categoriesHtml = BOARD_CATEGORIES.map(
    (cat) => `
      <button
        type="button"
        class="dc-cat-pill"
        data-board-category="${cat}"
        aria-pressed="${state.boardCategory === cat ? 'true' : 'false'}"
      >${escapeHtml(t.customizer.categories[cat])}</button>`
  ).join('');

  const pieceSwatchesHtml = PIECE_SETS.map(
    (set) => `
      <button
        type="button"
        class="dc-piece-swatch"
        data-piece-set="${escapeHtml(set.id)}"
        aria-pressed="${set.id === state.pieceSetId ? 'true' : 'false'}"
      >
        <span class="dc-piece-swatch__thumb">
          <img src="/pieces/${escapeHtml(set.id)}/wN.svg" alt="" width="24" height="24" loading="lazy" decoding="async" />
        </span>
        <span>${escapeHtml(set.label)}</span>
      </button>`
  ).join('');

  const positionChoicesHtml = CURATED_POSITIONS.map(
    (pos) => `
      <button
        type="button"
        class="pretty-choice ${pos.id === state.positionId ? 'is-selected' : ''}"
        data-value="${escapeHtml(pos.id)}"
        aria-pressed="${pos.id === state.positionId ? 'true' : 'false'}"
      >${escapeHtml(pos.label[lang])}</button>`
  ).join('');

  const explorerRowsHtml = EXPLORER_PREVIEW_MOVES.map(
    (row) => `
      <div class="dc-explorer-row">
        <span class="dc-explorer-san">${escapeHtml(row.san[lang])}</span>
        <span class="dc-explorer-games">${escapeHtml(row.games)}</span>
        <div class="dc-wdl-bar" aria-label="${row.whitePct}% / ${row.drawPct}% / ${row.blackPct}%">
          <span class="dc-wdl-bar__w" style="inline-size: ${row.whitePct}%">${row.whitePct}%</span>
          <span class="dc-wdl-bar__d" style="inline-size: ${row.drawPct}%">${row.drawPct}%</span>
          <span class="dc-wdl-bar__b" style="inline-size: ${row.blackPct}%">${row.blackPct}%</span>
        </div>
        <span class="dc-explorer-elo">${row.avgElo}</span>
      </div>`
  ).join('');

  const nagPillsHtml = NAG_SYMBOLS.map(
    (sym) => `
      <button
        type="button"
        class="dc-nag-btn"
        data-nag="${escapeHtml(sym)}"
        aria-pressed="${state.activeNag === sym ? 'true' : 'false'}"
      >${escapeHtml(sym)}</button>`
  ).join('');

  const trainingRowsHtml = TRAINING_RHYTHM.map(
    (item) => `
      <div class="dc-ledger__row">
        <div class="dc-ledger__top">
          <span class="dc-ledger__title">${escapeHtml(item.title[lang])}</span>
          <span class="dc-ledger__meta">${escapeHtml(item.meta[lang])}</span>
        </div>
        <p class="dc-ledger__detail">${escapeHtml(item.detail[lang])}</p>
      </div>`
  ).join('');

  const specRowsHtml = ARCHITECTURE_SPECS.map(
    (row) => `
      <div class="dc-spec-row">
        <dt>${escapeHtml(row.label[lang])}</dt>
        <dd>${escapeHtml(row.value[lang])}</dd>
      </div>`
  ).join('');

  const capturesHtml = PRODUCT_CAPTURES.map(
    (cap) => `
      <figure class="dc-capture-figure">
        <div class="dc-capture-mat">
          <picture class="dc-picture dc-img-dark">
            <source type="image/webp" srcset="${escapeHtml(cap.srcDarkWebp)}" />
            <img
              src="${escapeHtml(cap.srcDark)}"
              alt="${escapeHtml(cap.alt[lang])}"
              width="1440"
              height="900"
              loading="lazy"
              decoding="async"
            />
          </picture>
          <picture class="dc-picture dc-img-light">
            <source type="image/webp" srcset="${escapeHtml(cap.srcLightWebp)}" />
            <img
              src="${escapeHtml(cap.srcLight)}"
              alt="${escapeHtml(cap.alt[lang])}"
              width="1440"
              height="900"
              loading="lazy"
              decoding="async"
            />
          </picture>
        </div>
        <figcaption class="dc-capture-caption">
          <strong>${escapeHtml(cap.title[lang])}</strong>
          <span>${escapeHtml(cap.caption[lang])}</span>
        </figcaption>
      </figure>`
  ).join('');

  const currentAlphaItemsHtml = t.changelog.currentItems
    .map((item) => `<li>${escapeHtml(item)}</li>`)
    .join('');

  const roadmapItemsHtml = t.changelog.roadmapItems
    .map(
      (item) => `
      <li class="dc-roadmap-item">
        <strong>${escapeHtml(item.title)}</strong>
        <span>${escapeHtml(item.detail)}</span>
      </li>`
    )
    .join('');

  const quickStartHtml = QUICK_START_STEPS.map(
    (step) => `
      <div class="dc-cmd-block">
        <div class="dc-cmd-block__head">
          <span class="dc-cmd-block__label">${escapeHtml(step.label[lang])}</span>
          <span class="dc-copy-wrap">
            <button
              type="button"
              class="style-7 slim btn-icon-swap"
              data-copy-target="cmd-${escapeHtml(step.id)}"
              aria-label="${escapeHtml(t.modal.copy)} ${escapeHtml(step.label[lang])}"
            >
              ${renderIcon('content_copy', { size: 15, className: 'swap-icon' })}
              <span class="swap-label">${escapeHtml(t.modal.copy)}</span>
            </button>
            <span class="dc-sr-only" role="status" aria-live="polite"></span>
          </span>
        </div>
        <pre class="dc-cmd-block__code"><code id="cmd-${escapeHtml(step.id)}">${escapeHtml(step.command)}</code></pre>
      </div>`
  ).join('');

  const c1PointsHtml = t.chapters.c1Points
    .map((p) => `<li><strong>${escapeHtml(p.lead)}</strong> ${escapeHtml(p.text)}</li>`)
    .join('');

  const c2PointsHtml = t.chapters.c2Points
    .map((p) => `<li><strong>${escapeHtml(p.lead)}</strong> ${escapeHtml(p.text)}</li>`)
    .join('');

  const c3PointsHtml = t.chapters.c3Points
    .map((p) => `<li><strong>${escapeHtml(p.lead)}</strong> ${escapeHtml(p.text)}</li>`)
    .join('');

  const sfPv = lang === 'es' ? '4. c3 Cf6 5. d3 d6 6. O-O' : '4. c3 Nf6 5. d3 d6 6. O-O';
  const lc0Pv = lang === 'es' ? '4. O-O Cf6 5. d3 d6 6. c3' : '4. O-O Nf6 5. d3 d6 6. c3';
  const maiaPv = '4. c3 (44%) · 4. O-O (29%) · 4. d3 (18%)';

  return `
    <a class="dc-skip-link" href="#content">${escapeHtml(t.skipToContent)}</a>

    <header class="dc-header" id="site-header">
      <div class="dc-wrap dc-header__inner">
        <a class="dc-brand" href="#top" aria-label="DevandChess">
          <picture class="dc-brand__picture">
            <source type="image/webp" srcset="/media/devandchess-logo-64.webp" />
            <img
              class="dc-brand__logo"
              src="/media/devandchess-logo-64.png"
              alt=""
              width="28"
              height="28"
              decoding="async"
            />
          </picture>
          <span class="dc-brand__wordmark">DevandChess</span>
          <span class="dc-alpha-tag">${escapeHtml(t.nav.alphaBadge)}</span>
        </a>

        <nav class="dc-nav" aria-label="${escapeHtml(t.nav.ariaLabel)}">
          <a class="dc-nav__link" href="#features">${escapeHtml(t.nav.features)}</a>
          <a class="dc-nav__link" href="#customize">${escapeHtml(t.nav.customize)}</a>
          <a class="dc-nav__link" href="#changelog">${escapeHtml(t.nav.changelog)}</a>
        </nav>

        <div class="dc-header__actions">
          <div class="dc-lang-switch" role="group" aria-label="${escapeHtml(t.nav.langLabel)}">
            <button
              type="button"
              class="dc-lang-switch__btn"
              data-lang-option="en"
              aria-pressed="${lang === 'en' ? 'true' : 'false'}"
            >EN</button>
            <button
              type="button"
              class="dc-lang-switch__btn"
              data-lang-option="es"
              aria-pressed="${lang === 'es' ? 'true' : 'false'}"
            >ES</button>
          </div>

          <button
            type="button"
            id="btn-theme-popover"
            class="dc-theme-trigger"
            popovertarget="theme-studio-popover"
            aria-expanded="false"
            aria-label="${escapeHtml(t.nav.themeButtonLabel)}"
          >
            <span class="dc-theme-trigger__dot" id="active-theme-dot" aria-hidden="true"></span>
            <span class="dc-theme-trigger__label" id="active-theme-label">Obsidian</span>
          </button>

          <button
            type="button"
            id="btn-toggle-scheme"
            class="dc-icon-btn"
            aria-label="${escapeHtml(t.nav.switchToLight)}"
          ></button>

          <a
            class="dc-github-link"
            href="${GITHUB_REPO_URL}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="DevandChess GitHub"
          >
            ${renderGithubSvg()}
            <span class="dc-github-link__text">${escapeHtml(t.nav.githubLabel)}</span>
          </a>
        </div>
      </div>

      <div id="theme-studio-popover" class="dc-theme-popover" popover="auto">
        <div class="dc-theme-popover__head">
          <span class="dc-theme-popover__title">${escapeHtml(t.nav.themePopoverTitle)}</span>
          <span class="dc-theme-popover__active" id="popover-theme-status">Obsidian</span>
        </div>

        <div class="dc-theme-popover__scheme">
          <fieldset
            id="scheme-choice-group"
            class="pretty-choice-group"
            aria-label="${escapeHtml(t.nav.themePopoverTitle)}"
            style="border: none; margin: 0"
          >
            <button type="button" class="pretty-choice" data-value="dark" aria-pressed="true">${escapeHtml(t.nav.schemeDark)}</button>
            <button type="button" class="pretty-choice" data-value="light" aria-pressed="false">${escapeHtml(t.nav.schemeLight)}</button>
            <button type="button" class="pretty-choice" data-value="system" aria-pressed="false">${escapeHtml(t.nav.schemeSystem)}</button>
          </fieldset>
        </div>

        <fieldset
          id="header-theme-grid"
          class="theme-picker-grid"
          aria-label="${escapeHtml(t.nav.themePopoverTitle)}"
          style="border: none; padding: 0; margin: 0"
        >
          ${themeSwatchesHtml}
        </fieldset>
      </div>
    </header>

    <main id="content">
      <section id="top" class="dc-hero">
        <div class="dc-wrap">
          <div class="dc-hero__copy">
            <p class="dc-hero__meta">${escapeHtml(t.hero.releaseMeta)}</p>
            <h1 class="dc-hero__title">${escapeHtml(t.hero.title).replace('local-first', '<span class="dc-nowrap">local-first</span>')}</h1>
            <p class="dc-hero__lead">${escapeHtml(t.hero.lead)}</p>
            <div class="dc-hero__actions">
              <div class="btn-split" id="hero-download-split">
                <button type="button" class="btn-split__main" id="btn-open-quickstart">
                  <span>${escapeHtml(t.hero.primaryCta)}</span>
                </button>
                <button
                  type="button"
                  class="btn-split__toggle"
                  id="btn-split-menu-toggle"
                  popovertarget="hero-split-menu"
                  aria-label="${escapeHtml(t.hero.splitToggleLabel)}"
                  aria-expanded="false"
                >
                  ${renderChevronDownSvg()}
                </button>
                <div id="hero-split-menu" class="btn-split__menu" popover="auto">
                  <div focusgroup="menu">
                    <button type="button" class="btn-split__option" data-split-action="quickstart">
                      ${escapeHtml(t.hero.splitSetup)}
                    </button>
                    <button type="button" class="btn-split__option" data-split-action="source">
                      ${escapeHtml(t.hero.splitSource)}
                    </button>
                    <button type="button" class="btn-split__option" data-split-action="changelog">
                      ${escapeHtml(t.hero.splitChangelog)}
                    </button>
                  </div>
                </div>
              </div>

              <a
                class="dc-ghost-btn"
                href="${GITHUB_REPO_URL}"
                target="_blank"
                rel="noopener noreferrer"
              >
                ${renderGithubSvg()}
                <span>${escapeHtml(t.hero.secondaryCta)}</span>
              </a>
            </div>
          </div>

          <div class="dc-hero__stage">
            <div class="dc-app-mat">
              <div class="dc-app-window">
                <div class="dc-app-window__bar">
                  <span class="dc-app-window__title">
                    <picture class="dc-inline-picture">
                      <source type="image/webp" srcset="/media/devandchess-logo-64.webp" />
                      <img src="/media/devandchess-logo-64.png" alt="" width="16" height="16" decoding="async" />
                    </picture>
                    <span>${escapeHtml(t.hero.windowCaption)}</span>
                  </span>
                  <span class="dc-app-window__controls">${renderWindowControlsSvg()}</span>
                </div>
                <div class="dc-app-window__screen">
                  <picture class="dc-picture dc-img-dark">
                    <source type="image/webp" srcset="${HERO_CAPTURE.srcDarkWebp}" />
                    <img
                      class="dc-app-window__img"
                      src="${HERO_CAPTURE.srcDark}"
                      alt="${escapeHtml(HERO_CAPTURE.alt[lang])}"
                      width="1440"
                      height="900"
                      ${darkHeroAttrs}
                    />
                  </picture>
                  <picture class="dc-picture dc-img-light">
                    <source type="image/webp" srcset="${HERO_CAPTURE.srcLightWebp}" />
                    <img
                      class="dc-app-window__img"
                      src="${HERO_CAPTURE.srcLight}"
                      alt="${escapeHtml(HERO_CAPTURE.alt[lang])}"
                      width="1440"
                      height="900"
                      ${lightHeroAttrs}
                    />
                  </picture>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="customize" class="dc-section dc-section--surface">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${escapeHtml(t.customizer.title)}</h2>
            <p class="dc-section__desc">${escapeHtml(t.customizer.desc)}</p>
          </div>

          <div class="dc-presets-block">
            <div class="dc-block-head">
              <span class="dc-block-head__label">${escapeHtml(t.customizer.presetsLabel)}</span>
              <span class="dc-block-head__meta">${escapeHtml(t.customizer.presetsHint)}</span>
            </div>
            <div class="dc-presets-grid" id="preset-grid">
              ${presetsHtml}
            </div>
          </div>

          <div class="dc-customizer">
            <div class="dc-board-column">
              <div class="dc-board-mat">
                <div
                  id="live-board"
                  class="dc-board-shell ${state.showCoords ? '' : 'hide-coords'}"
                  role="grid"
                  aria-label="DevandChess interactive board"
                ></div>
              </div>

              <div class="dc-board-meta">
                <span><strong id="board-pos-eco"></strong></span>
                <span id="board-pos-eval"></span>
              </div>

              <div class="dc-board-controls">
                <fieldset
                  id="position-choice-group"
                  class="pretty-choice-group"
                  aria-label="${escapeHtml(t.customizer.positionLabel)}"
                  style="border: none; margin: 0"
                >
                  ${positionChoicesHtml}
                </fieldset>

                <div class="dc-board-actions-row">
                  <label class="du-switch">
                    <input
                      id="toggle-board-coords"
                      type="checkbox"
                      switch
                      ${state.showCoords ? 'checked' : ''}
                      class="du-switch__input du-switch-fallback"
                    />
                    <span>${escapeHtml(t.customizer.coordsLabel)}</span>
                  </label>

                  <span class="dc-block-head__meta" id="customizer-square-note">
                    ${escapeHtml(state.selectedSquare ? t.customizer.selectedSquare(state.selectedSquare) : t.customizer.clickSquareHint)}
                  </span>

                  <button type="button" id="btn-flip-board" class="style-7 slim">
                    ${escapeHtml(t.customizer.flipLabel)}
                  </button>
                </div>
              </div>
            </div>

            <div class="dc-customizer-panel">
              <div class="dc-control-group">
                <div class="dc-block-head">
                  <span class="dc-block-head__label">${escapeHtml(t.customizer.boardsLabel)}</span>
                  <span class="dc-block-head__meta" id="active-board-name"></span>
                </div>

                <div class="dc-cat-bar" id="board-category-bar" role="group" aria-label="${escapeHtml(t.customizer.boardsLabel)}">
                  ${categoriesHtml}
                </div>

                <div class="dc-board-swatches" id="board-theme-grid">
                  ${renderBoardSwatchesHtml(state)}
                </div>
              </div>

              <div class="dc-control-group">
                <div class="dc-block-head">
                  <span class="dc-block-head__label">${escapeHtml(t.customizer.piecesLabel)}</span>
                  <span class="dc-block-head__meta" id="active-piece-name"></span>
                </div>

                <div class="dc-piece-swatches" id="piece-set-grid">
                  ${pieceSwatchesHtml}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" class="dc-section">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${escapeHtml(t.chapters.sectionTitle)}</h2>
            <p class="dc-section__desc">${escapeHtml(t.chapters.sectionDesc)}</p>
          </div>

          <div class="dc-chapters">
            <article class="dc-chapter">
              <div class="dc-chapter__copy">
                <h3 class="dc-chapter__title">${escapeHtml(t.chapters.c1Title)}</h3>
                <p class="dc-chapter__body">${escapeHtml(t.chapters.c1Body)}</p>
                <ul class="dc-chapter__points">${c1PointsHtml}</ul>
              </div>

              <div class="dc-chapter__visual">
                <div class="dc-panel-surface">
                  <div class="dc-tabs-strip">
                    <span class="dc-mini-tab is-active">${escapeHtml(t.chapters.c1Tabs[0])}</span>
                    <span class="dc-mini-tab">${escapeHtml(t.chapters.c1Tabs[1])}</span>
                    <span class="dc-mini-tab">${escapeHtml(t.chapters.c1Tabs[2])}</span>
                  </div>
                  <div class="dc-panel-body">
                    <div class="dc-engine-strip">
                      <div class="dc-engine-row">
                        <span class="dc-engine-name">
                          <span class="dc-engine-dot" style="background: var(--dc-engine-sf)"></span>
                          Stockfish 19
                        </span>
                        <span class="dc-engine-eval">+0.24</span>
                        <span class="dc-engine-pv">${escapeHtml(sfPv)}</span>
                      </div>
                      <div class="dc-engine-row">
                        <span class="dc-engine-name">
                          <span class="dc-engine-dot" style="background: var(--dc-engine-lc0)"></span>
                          Lc0 GPU
                        </span>
                        <span class="dc-engine-eval">+0.19</span>
                        <span class="dc-engine-pv">${escapeHtml(lc0Pv)}</span>
                      </div>
                      <div class="dc-engine-row">
                        <span class="dc-engine-name">
                          <span class="dc-engine-dot" style="background: var(--dc-engine-maia)"></span>
                          Maia-3
                        </span>
                        <span class="dc-engine-eval">1800</span>
                        <span class="dc-engine-pv">${escapeHtml(maiaPv)}</span>
                      </div>
                    </div>

                    <div class="dc-explorer-head">
                      <strong>${escapeHtml(t.chapters.c1ExplorerTitle)}</strong>
                      <span>${escapeHtml(t.chapters.c1GamesCount)}</span>
                    </div>

                    <div class="dc-explorer-table">${explorerRowsHtml}</div>

                    <div class="dc-nag-bar">
                      <div class="dc-nag-group" id="nag-preview-group" role="group" aria-label="NAG">
                        ${nagPillsHtml}
                      </div>
                      <span class="dc-nag-status" id="nag-preview-status">
                        ${escapeHtml(t.chapters.c1NagPrefix)}: 4. c3${escapeHtml(state.activeNag)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <article class="dc-chapter dc-chapter--reversed">
              <div class="dc-chapter__copy">
                <h3 class="dc-chapter__title">${escapeHtml(t.chapters.c2Title)}</h3>
                <p class="dc-chapter__body">${escapeHtml(t.chapters.c2Body)}</p>
                <ul class="dc-chapter__points">${c2PointsHtml}</ul>
              </div>

              <div class="dc-chapter__visual">
                <div class="dc-ledger">${trainingRowsHtml}</div>
              </div>
            </article>

            <article class="dc-chapter">
              <div class="dc-chapter__copy">
                <h3 class="dc-chapter__title">${escapeHtml(t.chapters.c3Title)}</h3>
                <p class="dc-chapter__body">${escapeHtml(t.chapters.c3Body)}</p>
                <ul class="dc-chapter__points">${c3PointsHtml}</ul>
              </div>

              <div class="dc-chapter__visual">
                <dl class="dc-ledger" style="margin: 0">${specRowsHtml}</dl>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section id="preview" class="dc-section dc-section--surface">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${escapeHtml(t.preview.title)}</h2>
            <p class="dc-section__desc">${escapeHtml(t.preview.desc)}</p>
          </div>
          <div class="dc-preview-grid">${capturesHtml}</div>
        </div>
      </section>

      <section id="changelog" class="dc-section">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${escapeHtml(t.changelog.title)}</h2>
            <p class="dc-section__desc">${escapeHtml(t.changelog.desc)}</p>
          </div>

          <div class="dc-changelog-grid">
            <article class="dc-release-col">
              <div class="dc-release-col__head">
                <h3 class="dc-release-col__title">${escapeHtml(t.changelog.currentHeading)}</h3>
                <span class="dc-release-col__meta">${escapeHtml(t.changelog.currentMeta)}</span>
              </div>
              <p class="dc-release-col__summary">${escapeHtml(t.changelog.currentSummary)}</p>
              <ul class="dc-release-list">${currentAlphaItemsHtml}</ul>
            </article>

            <article class="dc-release-col">
              <div class="dc-release-col__head">
                <h3 class="dc-release-col__title">${escapeHtml(t.changelog.roadmapHeading)}</h3>
                <span class="dc-release-col__meta">${escapeHtml(t.changelog.roadmapMeta)}</span>
              </div>
              <p class="dc-release-col__summary">${escapeHtml(t.changelog.roadmapSummary)}</p>
              <ul class="dc-roadmap-list">${roadmapItemsHtml}</ul>
            </article>
          </div>
        </div>
      </section>
    </main>

    <footer class="dc-footer">
      <div class="dc-wrap dc-footer__inner">
        <div class="dc-footer__brand">
          <picture class="dc-inline-picture">
            <source type="image/webp" srcset="/media/devandchess-logo-64.webp" />
            <img src="/media/devandchess-logo-64.png" alt="" width="20" height="20" loading="lazy" decoding="async" />
          </picture>
          <strong>DevandChess</strong>
          <span>·</span>
          <span>${escapeHtml(t.footer.status)}</span>
        </div>

        <div class="dc-footer__links">
          <a href="${GITHUB_LICENSE_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(t.footer.license)}</a>
          <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">${escapeHtml(t.footer.github)}</a>
          <a href="#changelog">${escapeHtml(t.footer.changelog)}</a>
          <button type="button" id="btn-footer-quickstart" class="dc-footer__btn">${escapeHtml(t.footer.install)}</button>
        </div>
      </div>
    </footer>

    <dialog
      id="quickstart-dialog"
      class="du-dialog du-dialog--stage"
      closedby="any"
      aria-labelledby="quickstart-title"
    >
      <div class="modal-window-container">
        <div class="modal-window d2-modal-surface">
          <div class="dc-modal-head">
            <div>
              <h2 id="quickstart-title" class="dc-modal-title">${escapeHtml(t.modal.title)}</h2>
              <p class="dc-modal-subtitle">${escapeHtml(t.modal.subtitle)}</p>
            </div>
            <button
              type="button"
              id="btn-close-quickstart"
              class="style-7 for-icon small rounded"
              aria-label="${escapeHtml(t.modal.closeAria)}"
            >
              ${renderIcon('close', { size: 18 })}
            </button>
          </div>

          <div class="dc-modal-req">
            <strong>${escapeHtml(t.modal.requirementsLabel)}:</strong> ${escapeHtml(t.modal.requirementsText)}
          </div>

          <div class="dc-cmd-list">${quickStartHtml}</div>

          <div class="dc-modal-footer">
            <a
              class="style-7 rounded primary-container on-primary-container-text"
              href="${GITHUB_REPO_URL}"
              target="_blank"
              rel="noopener noreferrer"
            >
              ${escapeHtml(t.modal.viewSource)}
            </a>
            <button type="button" id="btn-done-quickstart" class="style-7 rounded">
              ${escapeHtml(t.modal.close)}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  `;
}

function legacyCopy(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function mountApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const state: AppState = {
    lang: loadInitialLang(),
    boardId: 'hielo',
    pieceSetId: 'cburnett',
    presetId: 'nordic-ice',
    boardCategory: 'all',
    positionId: CURATED_POSITIONS[0].id,
    boardFlipped: false,
    showCoords: true,
    selectedSquare: null,
    activeNag: '!',
  };

  ensureLiquidGooFilter();
  const toast = createToastHost({ maxToasts: 3 });

  let themeCtrl: ThemeController | null = null;
  let activeCleanups: Array<() => void> = [];
  let lastAnnouncement = '';

  function syncDocumentHead(): void {
    const t = COPY[state.lang];
    document.documentElement.lang = state.lang;
    document.title = t.metaTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) {
      descMeta.setAttribute('content', t.metaDescription);
    }
  }

  function syncThemeUi(themeId: ThemeId, scheme: ColorScheme, resolved: 'light' | 'dark'): void {
    document.documentElement.dataset.resolvedScheme = resolved;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', resolved === 'light' ? '#fbf9fc' : '#000000');
    }
    const t = COPY[state.lang];
    const def = ORDERED_THEMES.find((item) => item.id === themeId) ?? ORDERED_THEMES[0];

    const themeDotEl = document.getElementById('active-theme-dot');
    const themeLabelEl = document.getElementById('active-theme-label');
    const popoverStatusEl = document.getElementById('popover-theme-status');
    const schemeToggleBtn = document.getElementById('btn-toggle-scheme');
    const themeGrid = document.getElementById('header-theme-grid');
    const schemeGroup = document.getElementById('scheme-choice-group');

    if (themeDotEl && def) themeDotEl.style.background = def.swatch;
    if (themeLabelEl && def) themeLabelEl.textContent = def.label;
    if (popoverStatusEl && def) {
      const modeText = resolved === 'dark' ? t.nav.schemeDark : t.nav.schemeLight;
      popoverStatusEl.textContent = `${def.label} · ${modeText}`;
    }
    if (schemeToggleBtn) {
      schemeToggleBtn.innerHTML = renderSunMoonSvg(resolved);
      schemeToggleBtn.setAttribute(
        'aria-label',
        resolved === 'dark' ? t.nav.switchToLight : t.nav.switchToDark
      );
    }
    themeGrid?.querySelectorAll<HTMLButtonElement>('.color-ball').forEach((btn) => {
      const active = btn.dataset.themeId === themeId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    schemeGroup?.querySelectorAll<HTMLButtonElement>('.pretty-choice').forEach((btn) => {
      const active = btn.dataset.value === scheme;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  themeCtrl = initTheme({
    storageKey: 'devandchess-landing-theme',
    defaultTheme: 'obsidian',
    defaultScheme: 'dark',
    syncMeta: true,
    onChange: (next) => {
      syncThemeUi(next.theme, next.scheme, next.resolvedScheme);
    },
  });

  function render(): void {
    for (const fn of activeCleanups) {
      fn();
    }
    activeCleanups = [];

    syncDocumentHead();
    const resolvedScheme = themeCtrl ? themeCtrl.getResolvedScheme() : 'dark';
    root!.innerHTML = buildAppHtml(state, resolvedScheme);
    hydrateIcons(root!);

    if (themeCtrl) {
      syncThemeUi(themeCtrl.getTheme(), themeCtrl.getScheme(), themeCtrl.getResolvedScheme());
    }

    const t = COPY[state.lang];

    // 1. Language switcher (instantaneous EN | ES)
    root!.querySelectorAll<HTMLButtonElement>('[data-lang-option]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.dataset.langOption as Lang | undefined;
        if (!nextLang || nextLang === state.lang) return;
        state.lang = nextLang;
        saveLang(nextLang);
        render();
      });
    });

    // 2. Theme studio popover + scheme quick toggle
    const themeGrid = document.getElementById('header-theme-grid');
    themeGrid?.addEventListener('click', (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.color-ball');
      const id = target?.dataset.themeId as ThemeId | undefined;
      if (!id || !themeCtrl) return;
      themeCtrl.setTheme(id, { transition: true, persist: true });
      const def = ORDERED_THEMES.find((item) => item.id === id);
      toast.show({
        message: COPY[state.lang].toasts.themeApplied(def?.label ?? id),
        variant: 'info',
        duration: 1800,
      });
    });

    document.getElementById('btn-toggle-scheme')?.addEventListener('click', () => {
      if (!themeCtrl) return;
      const next: ColorScheme = themeCtrl.getResolvedScheme() === 'dark' ? 'light' : 'dark';
      themeCtrl.setScheme(next, { transition: true, persist: true });
    });

    const stopSchemeChoice = initPrettyChoice(document.getElementById('scheme-choice-group'), {
      onChange: (value) => {
        if (!themeCtrl) return;
        if (value === 'dark' || value === 'light' || value === 'system') {
          themeCtrl.setScheme(value, { transition: true, persist: true });
        }
      },
    });
    activeCleanups.push(stopSchemeChoice);

    const headerEl = document.getElementById('site-header');
    const syncHeaderScroll = () => {
      headerEl?.classList.toggle('is-scrolled', window.scrollY > 12);
    };
    syncHeaderScroll();
    window.addEventListener('scroll', syncHeaderScroll, { passive: true });
    activeCleanups.push(() => window.removeEventListener('scroll', syncHeaderScroll));

    const themePopoverTrigger = document.getElementById('btn-theme-popover');
    const themePopoverEl = document.getElementById('theme-studio-popover');
    themePopoverEl?.addEventListener('toggle', (event) => {
      const isOpen = (event as ToggleEvent).newState === 'open';
      themePopoverTrigger?.setAttribute('aria-expanded', String(isOpen));
      if (isOpen && themePopoverTrigger && !CSS.supports('position-area: block-end')) {
        positionPopoverFallback(themePopoverTrigger, themePopoverEl, { align: 'end', gap: 8 });
      }
    });

    // 3. Alpha Install Modal (#liquidModalGoo & radial-origin) + Split Button
    const quickstartDialog = document.getElementById('quickstart-dialog') as HTMLDialogElement | null;
    if (quickstartDialog) {
      const stopDialog = wireAccessibleDialog(quickstartDialog);
      activeCleanups.push(stopDialog);
    }

    const openQuickstart = (originEl: HTMLElement | null, variant: 'liquid-goo' | 'radial-origin') => {
      if (!quickstartDialog) return;
      openModal(quickstartDialog, { originEl, variant });
    };

    document.getElementById('btn-open-quickstart')?.addEventListener('click', (event) => {
      openQuickstart(event.currentTarget as HTMLElement, 'liquid-goo');
    });

    document.getElementById('btn-footer-quickstart')?.addEventListener('click', (event) => {
      openQuickstart(event.currentTarget as HTMLElement, 'radial-origin');
    });

    document.getElementById('btn-close-quickstart')?.addEventListener('click', () => {
      if (quickstartDialog) void closeModal(quickstartDialog);
    });

    document.getElementById('btn-done-quickstart')?.addEventListener('click', () => {
      if (quickstartDialog) void closeModal(quickstartDialog);
    });

    const splitToggle = document.getElementById('btn-split-menu-toggle');
    const splitMenu = document.getElementById('hero-split-menu');
    splitMenu?.addEventListener('toggle', (event) => {
      const isOpen = (event as ToggleEvent).newState === 'open';
      splitToggle?.setAttribute('aria-expanded', String(isOpen));
      if (isOpen && splitToggle && !CSS.supports('position-area: block-end')) {
        positionPopoverFallback(splitToggle, splitMenu, { align: 'end', gap: 6 });
      }
    });

    splitMenu?.querySelectorAll<HTMLButtonElement>('.btn-split__option').forEach((option) => {
      option.addEventListener('click', () => {
        try {
          splitMenu.hidePopover();
        } catch {
          // Popover API fallback
        }
        const action = option.dataset.splitAction;
        if (action === 'quickstart') {
          openQuickstart(splitToggle, 'radial-origin');
        } else if (action === 'source') {
          window.open(GITHUB_REPO_URL, '_blank', 'noopener,noreferrer');
        } else if (action === 'changelog') {
          document.getElementById('changelog')?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // 4. Accessible .btn-icon-swap clipboard buttons (Modern Web Guidance copy-button pattern)
    const copyTimers = new WeakMap<HTMLButtonElement, number>();
    root!.querySelectorAll<HTMLButtonElement>('.btn-icon-swap[data-copy-target]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const targetId = btn.dataset.copyTarget ?? '';
        const targetEl = document.getElementById(targetId);
        const text = targetEl?.textContent?.trim() ?? '';
        if (!text) return;

        let ok = true;
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          ok = legacyCopy(text);
        }

        const existingTimer = copyTimers.get(btn);
        if (existingTimer) window.clearTimeout(existingTimer);

        const labelEl = btn.querySelector('.swap-label');
        const statusEl = btn.nextElementSibling;
        const msg = ok ? COPY[state.lang].modal.copied : COPY[state.lang].modal.copyFailed;
        const announced = msg === lastAnnouncement ? `${msg}\u00A0` : msg;
        lastAnnouncement = msg;

        btn.classList.add('is-swapping');
        window.setTimeout(() => {
          const iconEl = btn.querySelector('.swap-icon');
          if (iconEl) {
            iconEl.outerHTML = renderIcon(ok ? 'check' : 'error', {
              size: 15,
              filled: ok,
              className: 'swap-icon',
            });
          }
          if (labelEl) labelEl.textContent = msg;
          if (statusEl) statusEl.textContent = announced;
          btn.classList.remove('is-swapping');

          if (ok) {
            toast.show({ message: COPY[state.lang].modal.copyToast, variant: 'success', duration: 2000 });
          }

          const resetTimer = window.setTimeout(() => {
            btn.classList.add('is-swapping');
            window.setTimeout(() => {
              const curIcon = btn.querySelector('.swap-icon');
              if (curIcon) {
                curIcon.outerHTML = renderIcon('content_copy', { size: 15, className: 'swap-icon' });
              }
              if (labelEl) labelEl.textContent = COPY[state.lang].modal.copy;
              if (statusEl) statusEl.textContent = '';
              btn.classList.remove('is-swapping');
            }, 120);
          }, 1700);
          copyTimers.set(btn, resetTimer);
        }, 120);
      });
    });

    // 5. Interactive NAG selector inside Chapter 1
    const nagGroup = document.getElementById('nag-preview-group');
    const nagStatus = document.getElementById('nag-preview-status');
    nagGroup?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-nag-btn');
      const sym = btn?.dataset.nag;
      if (!btn || !sym) return;
      state.activeNag = sym;
      nagGroup.querySelectorAll<HTMLButtonElement>('.dc-nag-btn').forEach((item) => {
        item.setAttribute('aria-pressed', item === btn ? 'true' : 'false');
      });
      if (nagStatus) {
        nagStatus.textContent = `${t.chapters.c1NagPrefix}: 4. c3${sym}`;
      }
    });

    // 6. Interactive Live Customizer (6 Presets · 18 Boards · 14 Piece Sets)
    const liveBoardEl = document.getElementById('live-board');
    const boardEcoEl = document.getElementById('board-pos-eco');
    const boardEvalEl = document.getElementById('board-pos-eval');
    const activeBoardNameEl = document.getElementById('active-board-name');
    const activePieceNameEl = document.getElementById('active-piece-name');
    const squareNoteEl = document.getElementById('customizer-square-note');
    const boardThemeGrid = document.getElementById('board-theme-grid');
    const pieceSetGrid = document.getElementById('piece-set-grid');
    const presetGrid = document.getElementById('preset-grid');
    const boardCategoryBar = document.getElementById('board-category-bar');

    function syncPresetHighlight(): void {
      presetGrid?.querySelectorAll<HTMLButtonElement>('.dc-preset-btn').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.presetId === state.presetId ? 'true' : 'false');
      });
    }

    function syncBoardAndPieceSwatches(): void {
      boardThemeGrid?.querySelectorAll<HTMLButtonElement>('.dc-board-swatch').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.boardTheme === state.boardId ? 'true' : 'false');
      });
      pieceSetGrid?.querySelectorAll<HTMLButtonElement>('.dc-piece-swatch').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.pieceSet === state.pieceSetId ? 'true' : 'false');
      });
    }

    function applyBoardTheme(): void {
      if (!liveBoardEl) return;
      const activeBoard = BOARD_THEMES.find((b) => b.id === state.boardId) ?? BOARD_THEMES[0];
      liveBoardEl.style.setProperty('--board-light', activeBoard.light);
      liveBoardEl.style.setProperty('--board-dark', activeBoard.dark);
      if (activeBoardNameEl) activeBoardNameEl.textContent = activeBoard.label[state.lang];
    }

    function applyPieceSet(): void {
      if (!liveBoardEl) return;
      const activePieceSet = PIECE_SETS.find((p) => p.id === state.pieceSetId) ?? PIECE_SETS[0];
      liveBoardEl.querySelectorAll<HTMLImageElement>('.dc-piece-img[data-piece]').forEach((img) => {
        const piece = img.dataset.piece;
        if (piece) {
          img.src = `/pieces/${activePieceSet.id}/${piece}.svg`;
        }
      });
      if (activePieceNameEl) activePieceNameEl.textContent = activePieceSet.label;
    }

    function renderBoard(): void {
      if (!liveBoardEl) return;
      const activeBoard = BOARD_THEMES.find((b) => b.id === state.boardId) ?? BOARD_THEMES[0];
      const activePieceSet = PIECE_SETS.find((p) => p.id === state.pieceSetId) ?? PIECE_SETS[0];
      const activePos = CURATED_POSITIONS.find((p) => p.id === state.positionId) ?? CURATED_POSITIONS[0];

      liveBoardEl.style.setProperty('--board-light', activeBoard.light);
      liveBoardEl.style.setProperty('--board-dark', activeBoard.dark);

      const pieces = parseFenPlacement(activePos.fen);
      const rankOrder = state.boardFlipped ? [...RANKS].reverse() : [...RANKS];
      const fileOrder = state.boardFlipped ? [...FILES].reverse() : [...FILES];

      const cells: string[] = [];
      rankOrder.forEach((rank, rIdx) => {
        fileOrder.forEach((file, fIdx) => {
          const sq = `${file}${rank}`;
          const piece = pieces.get(sq);
          const isLightSquare = (rIdx + fIdx) % 2 === 0;
          const isLast = activePos.lastMove[0] === sq || activePos.lastMove[1] === sq;
          const isSelected = state.selectedSquare === sq;
          const cls = [
            'dc-square',
            isLightSquare ? 'dc-square--light' : 'dc-square--dark',
            isLast ? 'is-last-move' : '',
            isSelected ? 'is-selected' : '',
          ]
            .filter(Boolean)
            .join(' ');

          const rankLabel = fIdx === 0 ? `<span class="dc-coord-rank" aria-hidden="true">${rank}</span>` : '';
          const fileLabel = rIdx === 7 ? `<span class="dc-coord-file" aria-hidden="true">${file}</span>` : '';
          const pieceImg = piece
            ? `<img class="dc-piece-img" data-piece="${piece}" src="/pieces/${escapeHtml(activePieceSet.id)}/${piece}.svg" alt="${piece} ${sq}" width="48" height="48" loading="lazy" decoding="async" />`
            : '';

          cells.push(
            `<button type="button" class="${cls}" data-square="${sq}" aria-label="${sq}">${rankLabel}${fileLabel}${pieceImg}</button>`
          );
        });
      });

      liveBoardEl.innerHTML = cells.join('');

      if (boardEcoEl) boardEcoEl.textContent = activePos.eco[state.lang];
      if (boardEvalEl) {
        boardEvalEl.textContent = `Stockfish ${activePos.evalLabel} · ${t.customizer.bestPrefix}: ${activePos.bestMove[state.lang]}`;
      }
      if (activeBoardNameEl) activeBoardNameEl.textContent = activeBoard.label[state.lang];
      if (activePieceNameEl) activePieceNameEl.textContent = activePieceSet.label;
    }

    renderBoard();

    liveBoardEl?.addEventListener('click', (event) => {
      const sqBtn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-square');
      const sq = sqBtn?.dataset.square;
      if (!sq || !sqBtn) return;

      const prevSelected = liveBoardEl.querySelector<HTMLButtonElement>('.dc-square.is-selected');
      if (state.selectedSquare === sq) {
        state.selectedSquare = null;
        sqBtn.classList.remove('is-selected');
      } else {
        prevSelected?.classList.remove('is-selected');
        state.selectedSquare = sq;
        sqBtn.classList.add('is-selected');
      }

      if (squareNoteEl) {
        squareNoteEl.textContent = state.selectedSquare
          ? t.customizer.selectedSquare(state.selectedSquare)
          : t.customizer.clickSquareHint;
      }
    });

    presetGrid?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-preset-btn');
      const id = btn?.dataset.presetId;
      const preset = CURATED_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      state.presetId = preset.id;
      state.boardId = preset.boardId;
      state.pieceSetId = preset.pieceSetId;
      if (state.boardCategory !== 'all') {
        state.boardCategory = 'all';
        if (boardThemeGrid) boardThemeGrid.innerHTML = renderBoardSwatchesHtml(state);
        boardCategoryBar?.querySelectorAll<HTMLButtonElement>('.dc-cat-pill').forEach((pill) => {
          pill.setAttribute('aria-pressed', pill.dataset.boardCategory === 'all' ? 'true' : 'false');
        });
      }
      syncPresetHighlight();
      syncBoardAndPieceSwatches();
      applyBoardTheme();
      applyPieceSet();
      if (themeCtrl) {
        const ctrl = themeCtrl;
        runViewTransition(() => {
          ctrl.setScheme(preset.scheme, { transition: false, persist: true });
          ctrl.setTheme(preset.uiTheme, { transition: false, persist: true });
        });
      }
      toast.show({
        message: COPY[state.lang].toasts.presetApplied(preset.label[state.lang]),
        variant: 'info',
        duration: 1800,
      });
    });

    boardCategoryBar?.addEventListener('click', (event) => {
      const pill = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-cat-pill');
      const cat = pill?.dataset.boardCategory as BoardCategory | undefined;
      if (!cat) return;
      state.boardCategory = cat;
      boardCategoryBar.querySelectorAll<HTMLButtonElement>('.dc-cat-pill').forEach((item) => {
        item.setAttribute('aria-pressed', item.dataset.boardCategory === cat ? 'true' : 'false');
      });
      if (boardThemeGrid) {
        boardThemeGrid.innerHTML = renderBoardSwatchesHtml(state);
      }
    });

    boardThemeGrid?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-board-swatch');
      const id = btn?.dataset.boardTheme;
      const found = BOARD_THEMES.find((b) => b.id === id);
      if (!found) return;
      state.boardId = found.id;
      state.presetId = null;
      syncPresetHighlight();
      syncBoardAndPieceSwatches();
      applyBoardTheme();
    });

    pieceSetGrid?.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-piece-swatch');
      const id = btn?.dataset.pieceSet;
      const found = PIECE_SETS.find((p) => p.id === id);
      if (!found) return;
      state.pieceSetId = found.id;
      state.presetId = null;
      syncPresetHighlight();
      syncBoardAndPieceSwatches();
      applyPieceSet();
    });

    const stopPosChoice = initPrettyChoice(document.getElementById('position-choice-group'), {
      onChange: (value) => {
        const found = CURATED_POSITIONS.find((pos) => pos.id === value);
        if (!found) return;
        state.positionId = found.id;
        state.selectedSquare = null;
        renderBoard();
      },
    });
    activeCleanups.push(stopPosChoice);

    document.getElementById('toggle-board-coords')?.addEventListener('change', (event) => {
      state.showCoords = (event.target as HTMLInputElement).checked;
      liveBoardEl?.classList.toggle('hide-coords', !state.showCoords);
    });

    document.getElementById('btn-flip-board')?.addEventListener('click', () => {
      state.boardFlipped = !state.boardFlipped;
      renderBoard();
    });
  }

  render();
}

mountApp();
