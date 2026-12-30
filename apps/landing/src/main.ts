import './styles/landing.css';

import type { ColorScheme, ThemeId } from 'devand-ui';

import {
  ANALYSIS_TABS,
  type AnalysisTabId,
  BOARD_THEMES,
  type BoardCategory,
  CURATED_POSITIONS,
  CURATED_PRESETS,
  GITHUB_LICENSE_URL,
  GITHUB_REPO_URL,
  HERO_VIEWS,
  type HeroViewId,
  type Lang,
  LOCALE_EN,
  type LocaleData,
  NAG_SYMBOLS,
  PIECE_SETS,
} from './data/content';
import type { LegalTarget, Side } from './lib/chess-mini';
import {
  initChoiceGroup,
  initLandingTheme,
  type LandingThemeController,
  ORDERED_THEMES,
  positionPopoverFallback,
} from './lib/ui-primitives';

const LANG_STORAGE_KEY = 'devandchess-landing-lang';
const BOARD_CATEGORIES: readonly BoardCategory[] = ['all', 'artisan', 'classic', 'wood', 'modern', 'soft'];
const INK_SHADOW_BOARDS = new Set([
  'onebit',
  'grain',
  'pocket',
  'rosedither',
  'engraving',
  'risograph',
  'phosphor',
]);
const DARK_PILL_BOARDS = new Set(['onebit', 'pocket', 'rosedither', 'engraving', 'risograph']);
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

type InspectorTabId = 'presets' | 'boards' | 'pieces';

interface AppState {
  lang: Lang;
  heroView: HeroViewId;
  boardId: string;
  pieceSetId: string;
  presetId: string | null;
  boardCategory: BoardCategory;
  activeInspectorTab: InspectorTabId;
  boardsHydrated: boolean;
  piecesHydrated: boolean;
  positionId: string;
  boardPieces: Map<string, string>;
  boardLastMove: readonly [string, string];
  boardSideToMove: Side;
  mainlineIndex: number;
  boardEval: string;
  boardLastSan: string;
  boardFlipped: boolean;
  showCoords: boolean;
  selectedSquare: string | null;
  legalTargets: LegalTarget[];
  analysisTabId: AnalysisTabId;
  analysisSelectedMove: string;
  activeNag: string;
}

function parseFenPlacement(fen: string): Map<string, string> {
  const squares = new Map<string, string>();
  const rows = (fen.split(' ')[0] ?? '').split('/');
  rows.forEach((row, rankIdx) => {
    let fileIdx = 0;
    for (const ch of row) {
      const skip = Number(ch);
      if (Number.isInteger(skip) && skip >= 1 && skip <= 8) {
        fileIdx += skip;
      } else {
        const piece = PIECE_MAP[ch];
        const file = FILES[fileIdx];
        const rank = RANKS[rankIdx];
        if (piece && file && rank) squares.set(`${file}${rank}`, piece);
        fileIdx += 1;
      }
    }
  });
  return squares;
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

function esc(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const GITHUB_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.16c-3.34.73-4.04-1.42-4.04-1.42-.55-1.39-1.33-1.76-1.33-1.76-1.09-.75.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z"/></svg>';

const CHEVRON_SVG =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function renderSunMoonSvg(resolved: 'light' | 'dark'): string {
  return resolved === 'dark'
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';
}

function renderBoardSwatchesHtml(state: AppState, loc: LocaleData): string {
  const list =
    state.boardCategory === 'all'
      ? BOARD_THEMES
      : BOARD_THEMES.filter((b) => b.category === state.boardCategory);
  return list
    .map((b) => {
      const names = loc.boardLabels[b.id] ?? { label: b.id, shortLabel: b.id };
      return `<button type="button" class="dc-board-swatch" data-board-theme="${esc(b.id)}" aria-pressed="${b.id === state.boardId}" title="${esc(names.label)}"><span class="dc-board-swatch__mini dc-bt-${esc(b.id)}${b.category === 'artisan' ? ' dc-bt-artisan' : ''}" style="--sw-light:${b.light};--sw-dark:${b.dark}"></span><span class="dc-board-swatch__name">${esc(names.shortLabel)}</span></button>`;
    })
    .join('');
}

function renderPieceSwatchesHtml(activePieceSetId: string): string {
  return PIECE_SETS.map(
    (set) =>
      `<button type="button" class="dc-piece-swatch" data-piece-set="${esc(set.id)}" aria-pressed="${set.id === activePieceSetId}"><span class="dc-piece-swatch__thumb"><img src="/pieces/${esc(set.id)}/wN.svg" alt="" width="22" height="22" loading="lazy" decoding="async"/></span><span translate="no">${esc(set.label)}</span></button>`
  ).join('');
}

function renderAnalysisPanelBodyHtml(state: AppState, loc: LocaleData): string {
  const spec = ANALYSIS_TABS.find((tab) => tab.id === state.analysisTabId) ?? ANALYSIS_TABS[0];
  const meta = loc.analysisTabMeta[spec.id];

  const enginesHtml = spec.engines
    .map(
      (eng) =>
        `<div class="dc-engine-row"><span class="dc-engine-name"><span class="dc-engine-dot" style="background:var(--dc-engine-${eng.id})"></span><span translate="no">${esc(eng.name)}</span></span><span class="dc-engine-eval" translate="no">${esc(eng.evalLabel)}</span><span class="dc-engine-pv" translate="no">${esc(eng.pv)}</span></div>`
    )
    .join('');

  const explorerRowsHtml = spec.explorerRows
    .map(
      (row) =>
        `<button type="button" class="dc-explorer-row" data-explorer-move="${esc(row.san)}" aria-pressed="${state.analysisSelectedMove === row.san}"><span class="dc-explorer-san" translate="no">${esc(row.san)}</span><span class="dc-explorer-games">${esc(row.games)}</span><div class="dc-wdl-bar" aria-label="${row.whitePct}% / ${row.drawPct}% / ${row.blackPct}%"><span class="dc-wdl-bar__w" style="inline-size:${row.whitePct}%">${row.whitePct >= 20 ? `${row.whitePct}%` : ''}</span><span class="dc-wdl-bar__d" style="inline-size:${row.drawPct}%">${row.drawPct >= 20 ? `${row.drawPct}%` : ''}</span><span class="dc-wdl-bar__b" style="inline-size:${row.blackPct}%">${row.blackPct >= 20 ? `${row.blackPct}%` : ''}</span></div><span class="dc-explorer-elo">${row.avgElo}</span></button>`
    )
    .join('');

  const nagPillsHtml = NAG_SYMBOLS.map(
    (sym) =>
      `<button type="button" class="dc-nag-btn" data-nag="${esc(sym)}" aria-pressed="${state.activeNag === sym}">${esc(sym)}</button>`
  ).join('');

  return `<div class="dc-engine-strip">${enginesHtml}</div><div class="dc-explorer-head"><strong>${esc(meta.explorerTitle)}</strong><span>${esc(meta.gamesCount)}</span></div><div class="dc-explorer-table">${explorerRowsHtml}</div><div class="dc-nag-bar"><div class="dc-nag-group" id="nag-preview-group" role="group" aria-label="NAG">${nagPillsHtml}</div><span class="dc-nag-status" id="nag-preview-status">${esc(loc.copy.features.nagPrefix)}: <span translate="no">${esc(state.analysisSelectedMove)}${esc(state.activeNag)}</span></span></div>`;
}

function buildAppHtml(state: AppState, loc: LocaleData, resolvedScheme: 'light' | 'dark'): string {
  const t = loc.copy;
  const lang = state.lang;
  const activeHeroView = HERO_VIEWS.find((v) => v.id === state.heroView) ?? HERO_VIEWS[0];
  const heroViewMeta = loc.heroViews[activeHeroView.id];
  const darkAttrs =
    resolvedScheme === 'dark'
      ? 'fetchpriority="high" decoding="sync"'
      : 'fetchpriority="low" loading="lazy" decoding="async"';
  const lightAttrs =
    resolvedScheme === 'light'
      ? 'fetchpriority="high" decoding="sync"'
      : 'fetchpriority="low" loading="lazy" decoding="async"';

  const themeSwatchesHtml = ORDERED_THEMES.map(
    (th) =>
      `<button type="button" class="color-ball" data-theme-id="${esc(th.id)}" aria-label="${esc(th.label)}" aria-pressed="false" title="${esc(th.label)}" style="background:${esc(th.swatch)}"><span class="color-ball__dot-check" aria-hidden="true"></span></button>`
  ).join('');

  const heroViewButtonsHtml = HERO_VIEWS.map(
    (v) =>
      `<button type="button" class="pretty-choice ${v.id === state.heroView ? 'is-selected' : ''}" data-value="${esc(v.id)}" aria-pressed="${v.id === state.heroView}">${esc(loc.heroViews[v.id].label)}</button>`
  ).join('');

  const presetsHtml = CURATED_PRESETS.map((p) => {
    const b = BOARD_THEMES.find((x) => x.id === p.boardId) ?? BOARD_THEMES[0];
    return `<button type="button" class="dc-preset-btn" data-preset-id="${esc(p.id)}" aria-pressed="${state.presetId === p.id}"><span class="dc-preset-btn__preview dc-bt-${esc(b.id)}${b.category === 'artisan' ? ' dc-bt-artisan' : ''}" style="--sw-light:${b.light};--sw-dark:${b.dark}"><img src="/pieces/${esc(p.pieceSetId)}/wN.svg" alt="" width="26" height="26" loading="lazy" decoding="async"/></span><span class="dc-preset-btn__name">${esc(loc.presetLabels[p.id] ?? p.id)}</span></button>`;
  }).join('');

  const categoriesHtml = BOARD_CATEGORIES.map(
    (cat) =>
      `<button type="button" class="dc-cat-pill" data-board-category="${cat}" aria-pressed="${state.boardCategory === cat}">${esc(t.customizer.categories[cat])}</button>`
  ).join('');

  const positionChoicesHtml = CURATED_POSITIONS.map(
    (pos) =>
      `<button type="button" class="pretty-choice ${pos.id === state.positionId ? 'is-selected' : ''}" data-value="${esc(pos.id)}" aria-pressed="${pos.id === state.positionId}">${esc(loc.positionMeta[pos.id]?.label ?? pos.id)}</button>`
  ).join('');

  const analysisTabsHtml = ANALYSIS_TABS.map(
    (tab) =>
      `<button type="button" role="tab" id="analysis-tab-${esc(tab.id)}" class="dc-mini-tab" data-tab="${esc(tab.id)}" aria-selected="${state.analysisTabId === tab.id}">${esc(loc.analysisTabMeta[tab.id].label)}</button>`
  ).join('');

  const analysisPointsHtml = t.features.analysisPoints
    .map((p) => `<li><strong>${esc(p.lead)}</strong> ${esc(p.text)}</li>`)
    .join('');

  const trainingRowsHtml = loc.trainingItems
    .map(
      (item) =>
        `<div class="dc-ledger__row"><div class="dc-ledger__top"><span class="dc-ledger__title">${esc(item.title)}</span><span class="dc-ledger__meta" translate="no">${esc(item.meta)}</span></div><p class="dc-ledger__detail">${esc(item.detail)}</p></div>`
    )
    .join('');

  const specRowsHtml = loc.architectureSpecs
    .map((row) => `<div class="dc-spec-row"><dt>${esc(row.label)}</dt><dd>${esc(row.value)}</dd></div>`)
    .join('');

  const currentAlphaItemsHtml = t.changelog.currentItems.map((item) => `<li>${esc(item)}</li>`).join('');
  const roadmapItemsHtml = t.changelog.roadmapItems
    .map(
      (item) =>
        `<li class="dc-roadmap-item"><strong>${esc(item.title)}</strong><span>${esc(item.detail)}</span></li>`
    )
    .join('');

  const activeBoardLabel = loc.boardLabels[state.boardId]?.label ?? state.boardId;
  const activePieceLabel = PIECE_SETS.find((p) => p.id === state.pieceSetId)?.label ?? state.pieceSetId;

  return `
    <a class="dc-skip-link" href="#content">${esc(t.skipToContent)}</a>
    <header class="dc-header" id="site-header">
      <div class="dc-wrap dc-header__inner">
        <a class="dc-brand" href="#top" aria-label="DevandChess">
          <picture class="dc-brand__picture"><source type="image/webp" srcset="/media/devandchess-logo-64.webp"/><img class="dc-brand__logo" src="/media/devandchess-logo-64.png" alt="" width="24" height="24" decoding="async"/></picture>
          <span class="dc-brand__wordmark" translate="no">DevandChess</span>
          <span class="dc-brand__ver" translate="no">v0.1</span>
        </a>
        <nav class="dc-nav" aria-label="${esc(t.nav.ariaLabel)}">
          <a class="dc-nav__link" href="#features">${esc(t.nav.workbench)}</a>
          <a class="dc-nav__link" href="#customize">${esc(t.nav.atelier)}</a>
          <a class="dc-nav__link" href="#changelog">${esc(t.nav.alpha)}</a>
        </nav>
        <div class="dc-header__actions">
          <div class="dc-lang-switch" role="group" aria-label="${esc(t.nav.langLabel)}">
            <button type="button" class="dc-lang-switch__btn" data-lang-option="en" aria-pressed="${lang === 'en'}">EN</button>
            <button type="button" class="dc-lang-switch__btn" data-lang-option="es" aria-pressed="${lang === 'es'}">ES</button>
          </div>
          <button type="button" id="btn-theme-popover" class="dc-theme-trigger" popovertarget="theme-studio-popover" aria-expanded="false" aria-label="${esc(t.nav.themeButtonLabel)}">
            <span class="dc-theme-trigger__dot" id="active-theme-dot" aria-hidden="true"></span>
            <span class="dc-theme-trigger__label" id="active-theme-label">Obsidian</span>
          </button>
          <button type="button" id="btn-toggle-scheme" class="dc-icon-btn" aria-label="${esc(t.nav.switchToLight)}"></button>
          <a class="dc-icon-btn" href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer" aria-label="DevandChess GitHub">${GITHUB_SVG}</a>
        </div>
      </div>
      <div id="theme-studio-popover" class="dc-theme-popover" popover="auto">
        <div class="dc-theme-popover__head">
          <span class="dc-theme-popover__title">${esc(t.nav.themePopoverTitle)}</span>
          <span class="dc-theme-popover__active" id="popover-theme-status">Obsidian</span>
        </div>
        <div class="dc-theme-popover__scheme">
          <fieldset id="scheme-choice-group" class="pretty-choice-group" aria-label="${esc(t.nav.themePopoverTitle)}" style="border:none;margin:0">
            <button type="button" class="pretty-choice" data-value="dark" aria-pressed="true">${esc(t.nav.schemeDark)}</button>
            <button type="button" class="pretty-choice" data-value="light" aria-pressed="false">${esc(t.nav.schemeLight)}</button>
            <button type="button" class="pretty-choice" data-value="system" aria-pressed="false">${esc(t.nav.schemeSystem)}</button>
          </fieldset>
        </div>
        <fieldset id="header-theme-grid" class="theme-picker-grid" aria-label="${esc(t.nav.themePopoverTitle)}" style="border:none;padding:0;margin:0">${themeSwatchesHtml}</fieldset>
      </div>
    </header>
    <main id="content">
      <section id="top" class="dc-hero">
        <div class="dc-wrap">
          <div class="dc-hero__head">
            <h1 class="dc-hero__title">${esc(t.hero.title)}</h1>
            <div class="dc-hero__aside">
              <p class="dc-hero__lead">${esc(t.hero.lead)}</p>
              <div class="dc-hero__cta-row">
                <div class="btn-split" id="hero-download-split">
                  <button type="button" class="btn-split__main" id="btn-open-quickstart"><span>${esc(t.hero.primaryCta)}</span></button>
                  <button type="button" class="btn-split__toggle" id="btn-split-menu-toggle" popovertarget="hero-split-menu" aria-label="${esc(t.hero.splitToggleLabel)}" aria-expanded="false">${CHEVRON_SVG}</button>
                  <div id="hero-split-menu" class="btn-split__menu" popover="auto">
                    <div focusgroup="menu">
                      <button type="button" class="btn-split__option" data-split-action="quickstart">${esc(t.hero.splitSetup)}</button>
                      <button type="button" class="btn-split__option" data-split-action="changelog">${esc(t.hero.splitChangelog)}</button>
                    </div>
                  </div>
                </div>
                <span class="dc-hero__meta-line">${esc(t.hero.metaLinkPrefix)} <a class="dc-hero__meta-link" href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">${esc(t.hero.metaLinkText)}</a></span>
              </div>
            </div>
          </div>
          <div class="dc-hero__stage">
            <div class="dc-stage-frame">
              <div class="dc-stage-bar">
                <fieldset id="hero-view-group" class="pretty-choice-group" aria-label="${esc(t.hero.viewSwitcherLabel)}" style="border:none;margin:0">${heroViewButtonsHtml}</fieldset>
                <span class="dc-stage-caption" id="hero-stage-caption">${esc(heroViewMeta.caption)}</span>
              </div>
              <div class="dc-stage-screen">
                <picture class="dc-picture dc-img-dark"><source id="hero-dark-webp" type="image/webp" srcset="${esc(activeHeroView.srcDarkWebp)}"/><img id="hero-dark-img" class="dc-stage-img" src="${esc(activeHeroView.srcDark)}" alt="${esc(heroViewMeta.alt)}" width="1440" height="900" ${darkAttrs}/></picture>
                <picture class="dc-picture dc-img-light"><source id="hero-light-webp" type="image/webp" srcset="${esc(activeHeroView.srcLightWebp)}"/><img id="hero-light-img" class="dc-stage-img" src="${esc(activeHeroView.srcLight)}" alt="${esc(heroViewMeta.alt)}" width="1440" height="900" ${lightAttrs}/></picture>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section id="customize" class="dc-section dc-section--surface">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${esc(t.customizer.title)}</h2>
            <p class="dc-section__desc">${esc(t.customizer.desc)}</p>
          </div>
          <div class="dc-atelier">
            <div class="dc-board-column">
              <div class="dc-board-mat"><div id="live-board" class="dc-board-shell ${state.showCoords ? '' : 'hide-coords'}" role="group" aria-label="DevandChess interactive board"></div></div>
              <div class="dc-board-meta">
                <span class="dc-board-meta__left"><strong id="board-pos-eco" translate="no"></strong><span>·</span><span id="board-move-status"></span></span>
                <span class="dc-board-meta__eval" id="board-pos-eval" translate="no"></span>
              </div>
              <div class="dc-board-controls">
                <fieldset id="position-choice-group" class="pretty-choice-group" aria-label="${esc(t.customizer.positionLabel)}" style="border:none;margin:0">${positionChoicesHtml}</fieldset>
                <div class="dc-board-toolbar">
                  <div class="dc-board-toolbar__btns">
                    <button type="button" id="btn-step-move" class="style-7 slim">${esc(t.customizer.stepLabel)}</button>
                    <button type="button" id="btn-reset-board" class="style-7 slim">${esc(t.customizer.resetLabel)}</button>
                    <button type="button" id="btn-flip-board" class="style-7 slim">${esc(t.customizer.flipLabel)}</button>
                  </div>
                  <label class="du-switch" for="toggle-board-coords"><input id="toggle-board-coords" type="checkbox" switch ${state.showCoords ? 'checked' : ''} class="du-switch__input du-switch-fallback"/><span>${esc(t.customizer.coordsLabel)}</span></label>
                </div>
              </div>
            </div>
            <div class="dc-inspector">
              <div class="dc-inspector__head">
                <div class="dc-tablist" id="atelier-tablist" role="tablist" aria-label="${esc(t.customizer.tabsLabel)}">
                  <button type="button" role="tab" id="tab-presets" class="dc-tab" data-tab="presets" aria-selected="${state.activeInspectorTab === 'presets'}">${esc(t.customizer.tabPresets)}</button>
                  <button type="button" role="tab" id="tab-boards" class="dc-tab" data-tab="boards" aria-selected="${state.activeInspectorTab === 'boards'}">${esc(t.customizer.tabBoards)}</button>
                  <button type="button" role="tab" id="tab-pieces" class="dc-tab" data-tab="pieces" aria-selected="${state.activeInspectorTab === 'pieces'}">${esc(t.customizer.tabPieces)}</button>
                </div>
                <span class="dc-inspector__summary" id="atelier-active-summary">${esc(activeBoardLabel)} · <span translate="no">${esc(activePieceLabel)}</span></span>
              </div>
              <div id="panel-presets" class="dc-tabpanel" role="tabpanel" aria-labelledby="tab-presets" ${state.activeInspectorTab === 'presets' ? '' : 'hidden'}><div class="dc-presets-grid" id="preset-grid">${presetsHtml}</div></div>
              <div id="panel-boards" class="dc-tabpanel" role="tabpanel" aria-labelledby="tab-boards" ${state.activeInspectorTab === 'boards' ? '' : 'hidden'}><div class="dc-boards-pane"><div class="dc-cat-bar" id="board-category-bar" role="group" aria-label="${esc(t.customizer.tabBoards)}">${categoriesHtml}</div><div class="dc-board-swatches" id="board-theme-grid">${state.boardsHydrated ? renderBoardSwatchesHtml(state, loc) : ''}</div></div></div>
              <div id="panel-pieces" class="dc-tabpanel" role="tabpanel" aria-labelledby="tab-pieces" ${state.activeInspectorTab === 'pieces' ? '' : 'hidden'}><div class="dc-piece-swatches" id="piece-set-grid">${state.piecesHydrated ? renderPieceSwatchesHtml(state.pieceSetId) : ''}</div></div>
            </div>
          </div>
        </div>
      </section>
      <section id="features" class="dc-section">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${esc(t.features.sectionTitle)}</h2>
            <p class="dc-section__desc">${esc(t.features.sectionDesc)}</p>
          </div>
          <div class="dc-analysis-split">
            <div class="dc-analysis-copy">
              <h3 class="dc-subhead">${esc(t.features.analysisTitle)}</h3>
              <p class="dc-analysis-copy__body">${esc(t.features.analysisBody)}</p>
              <ul class="dc-chapter__points">${analysisPointsHtml}</ul>
            </div>
            <div class="dc-panel-surface">
              <div class="dc-tabs-strip" id="analysis-tablist" role="tablist" aria-label="${esc(t.features.analysisTabsLabel)}">${analysisTabsHtml}</div>
              <div class="dc-panel-body" id="analysis-tabpanel" role="tabpanel" aria-labelledby="analysis-tab-${esc(state.analysisTabId)}">${renderAnalysisPanelBodyHtml(state, loc)}</div>
            </div>
          </div>
          <div class="dc-ledger-split">
            <div class="dc-ledger-col"><h3 class="dc-subhead">${esc(t.features.trainingTitle)}</h3><div class="dc-ledger-list">${trainingRowsHtml}</div></div>
            <div class="dc-ledger-col"><h3 class="dc-subhead">${esc(t.features.architectureTitle)}</h3><dl class="dc-spec-list">${specRowsHtml}</dl></div>
          </div>
        </div>
      </section>
      <section id="changelog" class="dc-section dc-section--surface">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">${esc(t.changelog.title)}</h2>
            <p class="dc-section__desc">${esc(t.changelog.desc)}</p>
          </div>
          <div class="dc-changelog-grid">
            <article class="dc-release-col">
              <div class="dc-release-col__head"><h3 class="dc-subhead" translate="no">${esc(t.changelog.currentHeading)}</h3><span class="dc-release-col__meta">${esc(t.changelog.currentMeta)}</span></div>
              <p class="dc-release-col__summary">${esc(t.changelog.currentSummary)}</p>
              <ul class="dc-release-list">${currentAlphaItemsHtml}</ul>
            </article>
            <article class="dc-release-col">
              <div class="dc-release-col__head"><h3 class="dc-subhead">${esc(t.changelog.roadmapHeading)}</h3><span class="dc-release-col__meta">${esc(t.changelog.roadmapMeta)}</span></div>
              <p class="dc-release-col__summary">${esc(t.changelog.roadmapSummary)}</p>
              <ul class="dc-roadmap-list">${roadmapItemsHtml}</ul>
            </article>
          </div>
        </div>
      </section>
    </main>
    <footer class="dc-footer">
      <div class="dc-wrap dc-footer__inner">
        <div class="dc-footer__brand">
          <picture class="dc-inline-picture"><source type="image/webp" srcset="/media/devandchess-logo-64.webp"/><img src="/media/devandchess-logo-64.png" alt="" width="20" height="20" decoding="async"/></picture>
          <strong translate="no">DevandChess</strong><span>·</span><span>${esc(t.footer.status)}</span>
        </div>
        <div class="dc-footer__links">
          <a href="${GITHUB_LICENSE_URL}" target="_blank" rel="noopener noreferrer">${esc(t.footer.license)}</a>
          <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">${esc(t.footer.github)}</a>
          <a href="#changelog">${esc(t.footer.changelog)}</a>
          <button type="button" id="btn-footer-quickstart" class="dc-footer__btn">${esc(t.footer.install)}</button>
        </div>
      </div>
    </footer>`;
}

function mountApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const initialPos = CURATED_POSITIONS[0];
  const state: AppState = {
    lang: loadInitialLang(),
    heroView: 'triple',
    boardId: 'hielo',
    pieceSetId: 'cburnett',
    presetId: 'nordic-ice',
    boardCategory: 'all',
    activeInspectorTab: 'presets',
    boardsHydrated: false,
    piecesHydrated: false,
    positionId: initialPos.id,
    boardPieces: parseFenPlacement(initialPos.fen),
    boardLastMove: initialPos.lastMove,
    boardSideToMove: 'w',
    mainlineIndex: 0,
    boardEval: initialPos.evalLabel,
    boardLastSan: '',
    boardFlipped: false,
    showCoords: true,
    selectedSquare: null,
    legalTargets: [],
    analysisTabId: 'italian',
    analysisSelectedMove: ANALYSIS_TABS[0].defaultMove,
    activeNag: ANALYSIS_TABS[0].defaultNag,
  };

  const locales: Partial<Record<Lang, LocaleData>> = { en: LOCALE_EN };
  const getLocale = (): LocaleData => locales[state.lang] ?? LOCALE_EN;
  const ensureLocale = async (lang: Lang): Promise<LocaleData> => {
    const cached = locales[lang];
    if (cached) return cached;
    const mod = await import('./data/locale-es');
    locales.es = mod.LOCALE_ES;
    return mod.LOCALE_ES;
  };

  type ModalRuntime = typeof import('./lib/modal-runtime');
  type ChessRuntime = typeof import('./lib/chess-mini');
  let modalPromise: Promise<ModalRuntime> | null = null;
  let chessPromise: Promise<ChessRuntime> | null = null;
  const loadModal = () => (modalPromise ??= import('./lib/modal-runtime'));
  const loadChess = () => (chessPromise ??= import('./lib/chess-mini'));

  let themeCtrl: LandingThemeController | null = null;
  let activeCleanups: Array<() => void> = [];

  function syncThemeUi(themeId: ThemeId, scheme: ColorScheme, resolved: 'light' | 'dark'): void {
    document.documentElement.dataset.resolvedScheme = resolved;
    const t = getLocale().copy;
    const def = ORDERED_THEMES.find((item) => item.id === themeId) ?? ORDERED_THEMES[1];
    const dot = document.getElementById('active-theme-dot');
    const lbl = document.getElementById('active-theme-label');
    const pop = document.getElementById('popover-theme-status');
    const tog = document.getElementById('btn-toggle-scheme');
    if (dot) {
      dot.style.setProperty('--swatch-a', def.swatch);
      dot.style.setProperty('--swatch-b', def.swatchPair);
    }
    if (lbl) lbl.textContent = def.label;
    if (pop) pop.textContent = `${def.label} · ${resolved === 'dark' ? t.nav.schemeDark : t.nav.schemeLight}`;
    if (tog) {
      tog.innerHTML = renderSunMoonSvg(resolved);
      tog.setAttribute('aria-label', resolved === 'dark' ? t.nav.switchToLight : t.nav.switchToDark);
    }
    document.querySelectorAll<HTMLButtonElement>('#header-theme-grid .color-ball').forEach((btn) => {
      const active = btn.dataset.themeId === themeId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll<HTMLButtonElement>('#scheme-choice-group .pretty-choice').forEach((btn) => {
      const active = btn.dataset.value === scheme;
      btn.classList.toggle('is-selected', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  themeCtrl = initLandingTheme({
    storageKey: 'devandchess-landing-theme',
    defaultTheme: 'obsidian',
    defaultScheme: 'dark',
    onChange: (next) => syncThemeUi(next.theme, next.scheme, next.resolvedScheme),
  });

  function render(): void {
    for (const fn of activeCleanups) fn();
    activeCleanups = [];

    const loc = getLocale();
    const t = loc.copy;
    document.documentElement.lang = state.lang;
    document.title = t.metaTitle;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t.metaDescription);

    root!.innerHTML = buildAppHtml(state, loc, themeCtrl ? themeCtrl.getResolvedScheme() : 'dark');
    if (themeCtrl) syncThemeUi(themeCtrl.getTheme(), themeCtrl.getScheme(), themeCtrl.getResolvedScheme());

    root!.querySelectorAll<HTMLButtonElement>('[data-lang-option]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextLang = btn.dataset.langOption as Lang | undefined;
        if (!nextLang || nextLang === state.lang) return;
        state.lang = nextLang;
        saveLang(nextLang);
        void ensureLocale(nextLang).then(() => {
          if (state.lang === nextLang) render();
        });
      });
    });

    document.getElementById('header-theme-grid')?.addEventListener('click', (event) => {
      const id = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.color-ball')?.dataset
        .themeId as ThemeId | undefined;
      if (id) themeCtrl?.setTheme(id, { transition: true, persist: true });
    });

    document.getElementById('btn-toggle-scheme')?.addEventListener('click', () => {
      if (!themeCtrl) return;
      themeCtrl.setScheme(themeCtrl.getResolvedScheme() === 'dark' ? 'light' : 'dark', {
        transition: true,
        persist: true,
      });
    });

    activeCleanups.push(
      initChoiceGroup(document.getElementById('scheme-choice-group'), {
        onChange: (value) => {
          if (value === 'dark' || value === 'light' || value === 'system') {
            themeCtrl?.setScheme(value, { transition: true, persist: true });
          }
        },
      })
    );

    const headerEl = document.getElementById('site-header');
    const syncScroll = () => headerEl?.classList.toggle('is-scrolled', window.scrollY > 12);
    syncScroll();
    window.addEventListener('scroll', syncScroll, { passive: true });
    activeCleanups.push(() => window.removeEventListener('scroll', syncScroll));

    const wirePopover = (triggerId: string, popoverId: string, gap: number) => {
      const trigger = document.getElementById(triggerId);
      const pop = document.getElementById(popoverId);
      pop?.addEventListener('toggle', (event) => {
        const open = (event as ToggleEvent).newState === 'open';
        trigger?.setAttribute('aria-expanded', String(open));
        if (open && trigger) positionPopoverFallback(trigger, pop, { align: 'end', gap });
      });
    };
    wirePopover('btn-theme-popover', 'theme-studio-popover', 8);
    wirePopover('btn-split-menu-toggle', 'hero-split-menu', 6);

    const heroDarkWebp = document.getElementById('hero-dark-webp') as HTMLSourceElement | null;
    const heroDarkImg = document.getElementById('hero-dark-img') as HTMLImageElement | null;
    const heroLightWebp = document.getElementById('hero-light-webp') as HTMLSourceElement | null;
    const heroLightImg = document.getElementById('hero-light-img') as HTMLImageElement | null;
    const heroCaption = document.getElementById('hero-stage-caption');

    activeCleanups.push(
      initChoiceGroup(document.getElementById('hero-view-group'), {
        onChange: (value) => {
          const view = HERO_VIEWS.find((v) => v.id === value);
          if (!view) return;
          state.heroView = view.id;
          const meta = getLocale().heroViews[view.id];
          if (heroDarkWebp) heroDarkWebp.srcset = view.srcDarkWebp;
          if (heroDarkImg) {
            heroDarkImg.src = view.srcDark;
            heroDarkImg.alt = meta.alt;
          }
          if (heroLightWebp) heroLightWebp.srcset = view.srcLightWebp;
          if (heroLightImg) {
            heroLightImg.src = view.srcLight;
            heroLightImg.alt = meta.alt;
          }
          if (heroCaption) heroCaption.textContent = meta.caption;
        },
      })
    );

    const openQuickstart = async (originEl: HTMLElement | null, variant: 'liquid-goo' | 'radial-origin') => {
      const runtime = await loadModal();
      const cur = getLocale();
      runtime.openQuickstartModal({
        originEl,
        variant,
        modalCopy: cur.copy.modal,
        quickStartComments: cur.quickStartComments,
        githubRepoUrl: GITHUB_REPO_URL,
      });
    };

    document.getElementById('btn-open-quickstart')?.addEventListener('click', (e) => {
      void openQuickstart(e.currentTarget as HTMLElement, 'liquid-goo');
    });
    document.getElementById('btn-footer-quickstart')?.addEventListener('click', (e) => {
      void openQuickstart(e.currentTarget as HTMLElement, 'radial-origin');
    });

    const splitToggle = document.getElementById('btn-split-menu-toggle');
    const splitMenu = document.getElementById('hero-split-menu');
    splitMenu?.querySelectorAll<HTMLButtonElement>('.btn-split__option').forEach((opt) => {
      opt.addEventListener('click', () => {
        try {
          splitMenu.hidePopover();
        } catch {
          // Popover fallback
        }
        if (opt.dataset.splitAction === 'quickstart') void openQuickstart(splitToggle, 'radial-origin');
        else if (opt.dataset.splitAction === 'changelog') {
          document.getElementById('changelog')?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Act 2: Playable Board Atelier + Tabbed Inspector
    const liveBoardEl = document.getElementById('live-board');
    const boardEcoEl = document.getElementById('board-pos-eco');
    const boardMoveStatusEl = document.getElementById('board-move-status');
    const boardEvalEl = document.getElementById('board-pos-eval');
    const summaryEl = document.getElementById('atelier-active-summary');
    const boardThemeGrid = document.getElementById('board-theme-grid');
    const pieceSetGrid = document.getElementById('piece-set-grid');
    const presetGrid = document.getElementById('preset-grid');
    const boardCategoryBar = document.getElementById('board-category-bar');
    const panelPresets = document.getElementById('panel-presets');
    const panelBoards = document.getElementById('panel-boards');
    const panelPieces = document.getElementById('panel-pieces');

    let replyTimer: number | null = null;
    const clearReplyTimer = () => {
      if (replyTimer !== null) {
        window.clearTimeout(replyTimer);
        replyTimer = null;
      }
    };
    activeCleanups.push(clearReplyTimer);

    const getPos = () => CURATED_POSITIONS.find((p) => p.id === state.positionId) ?? CURATED_POSITIONS[0];

    const syncSummary = () => {
      if (!summaryEl) return;
      const bLabel = loc.boardLabels[state.boardId]?.label ?? state.boardId;
      const pLabel = PIECE_SETS.find((p) => p.id === state.pieceSetId)?.label ?? state.pieceSetId;
      summaryEl.innerHTML = `${esc(bLabel)} · <span translate="no">${esc(pLabel)}</span>`;
    };

    const syncSwatches = () => {
      presetGrid?.querySelectorAll<HTMLButtonElement>('.dc-preset-btn').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.presetId === state.presetId));
      });
      boardThemeGrid?.querySelectorAll<HTMLButtonElement>('.dc-board-swatch').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.boardTheme === state.boardId));
      });
      pieceSetGrid?.querySelectorAll<HTMLButtonElement>('.dc-piece-swatch').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.pieceSet === state.pieceSetId));
      });
    };

    const applyBoardClasses = (boardId: string) => {
      if (!liveBoardEl) return;
      liveBoardEl.className = `dc-board-shell dc-bt-${boardId}${state.showCoords ? '' : ' hide-coords'}`;
      liveBoardEl.dataset.boardId = boardId;
      liveBoardEl.dataset.inkShadow = INK_SHADOW_BOARDS.has(boardId) ? '1' : '0';
      liveBoardEl.dataset.darkPill = DARK_PILL_BOARDS.has(boardId) ? '1' : '0';
    };

    const applyBoardTheme = () => {
      if (!liveBoardEl) return;
      const b = BOARD_THEMES.find((x) => x.id === state.boardId) ?? BOARD_THEMES[0];
      applyBoardClasses(b.id);
      liveBoardEl.style.setProperty('--board-light', b.light);
      liveBoardEl.style.setProperty('--board-dark', b.dark);
      syncSummary();
    };

    const applyPieceSet = () => {
      if (!liveBoardEl) return;
      liveBoardEl.dataset.pieceSet = state.pieceSetId;
      liveBoardEl.querySelectorAll<HTMLImageElement>('.dc-piece-img[data-piece]').forEach((img) => {
        if (img.dataset.piece) img.src = `/pieces/${state.pieceSetId}/${img.dataset.piece}.svg`;
      });
      syncSummary();
    };

    const updateBoardStatus = () => {
      const posMeta = loc.positionMeta[getPos().id];
      if (boardEcoEl && posMeta) boardEcoEl.textContent = posMeta.eco;
      if (boardEvalEl) boardEvalEl.textContent = `SF19 ${state.boardEval}`;
      if (!boardMoveStatusEl) return;
      if (state.selectedSquare && state.legalTargets.length > 0) {
        boardMoveStatusEl.textContent = t.customizer.selectedPieceHint(
          state.selectedSquare,
          state.legalTargets.length
        );
      } else if (state.boardLastSan) {
        boardMoveStatusEl.innerHTML = `<span translate="no">${esc(state.boardLastSan)}</span>`;
      } else {
        boardMoveStatusEl.textContent = t.customizer.playHint;
      }
    };

    const renderBoard = () => {
      if (!liveBoardEl) return;
      const b = BOARD_THEMES.find((x) => x.id === state.boardId) ?? BOARD_THEMES[0];
      applyBoardClasses(b.id);
      liveBoardEl.dataset.pieceSet = state.pieceSetId;
      liveBoardEl.style.setProperty('--board-light', b.light);
      liveBoardEl.style.setProperty('--board-dark', b.dark);

      const legalMap = new Map(state.legalTargets.map((item) => [item.to, item.capture]));
      const rankOrder = state.boardFlipped ? [...RANKS].reverse() : [...RANKS];
      const fileOrder = state.boardFlipped ? [...FILES].reverse() : [...FILES];

      const cells: string[] = [];
      rankOrder.forEach((rank, rIdx) => {
        fileOrder.forEach((file, fIdx) => {
          const sq = `${file}${rank}`;
          const piece = state.boardPieces.get(sq);
          const cap = legalMap.get(sq);
          const cls = [
            'dc-square',
            (rIdx + fIdx) % 2 === 0 ? 'dc-square--light' : 'dc-square--dark',
            state.boardLastMove[0] === sq || state.boardLastMove[1] === sq ? 'is-last-move' : '',
            state.selectedSquare === sq ? 'is-selected' : '',
            cap !== undefined ? (cap ? 'is-legal-capture' : 'is-legal') : '',
          ]
            .filter(Boolean)
            .join(' ');
          const rLbl = fIdx === 0 ? `<span class="dc-coord-rank" aria-hidden="true">${rank}</span>` : '';
          const fLbl = rIdx === 7 ? `<span class="dc-coord-file" aria-hidden="true">${file}</span>` : '';
          const img = piece
            ? `<img class="dc-piece-img" data-piece="${piece}" src="/pieces/${esc(state.pieceSetId)}/${piece}.svg" alt="${piece} ${sq}" width="48" height="48" loading="lazy" decoding="async"/>`
            : '';
          cells.push(
            `<button type="button" class="${cls}" data-square="${sq}" aria-label="${sq}">${rLbl}${fLbl}${img}</button>`
          );
        });
      });

      liveBoardEl.innerHTML = cells.join('');
      updateBoardStatus();
      syncSummary();
    };

    const resetBoardPosition = (posId: string) => {
      clearReplyTimer();
      const pos = CURATED_POSITIONS.find((p) => p.id === posId) ?? CURATED_POSITIONS[0];
      state.positionId = pos.id;
      state.boardPieces = parseFenPlacement(pos.fen);
      state.boardLastMove = pos.lastMove;
      state.boardSideToMove = 'w';
      state.mainlineIndex = 0;
      state.boardEval = pos.evalLabel;
      state.boardLastSan = '';
      state.selectedSquare = null;
      state.legalTargets = [];
      renderBoard();
    };

    const executeMove = (
      chess: ChessRuntime,
      from: string,
      to: string,
      sanOverride?: string,
      evalOverride?: string
    ) => {
      const side = state.boardSideToMove;
      const nextPieces = chess.applyBoardMove(state.boardPieces, from, to);
      state.boardLastSan = sanOverride ?? chess.formatMoveSan(state.boardPieces, from, to, nextPieces, side);
      state.boardPieces = nextPieces;
      state.boardLastMove = [from, to];
      state.boardSideToMove = side === 'w' ? 'b' : 'w';
      if (evalOverride) state.boardEval = evalOverride;
      state.selectedSquare = null;
      state.legalTargets = [];
      renderBoard();
    };

    renderBoard();

    liveBoardEl?.addEventListener(
      'pointerenter',
      () => {
        void loadChess();
      },
      { once: true }
    );

    liveBoardEl?.addEventListener('click', (event) => {
      const sq = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-square')?.dataset
        .square;
      if (!sq || state.boardSideToMove !== 'w') return;

      void loadChess().then((chess) => {
        if (state.boardSideToMove !== 'w') return;
        if (state.selectedSquare && state.legalTargets.some((target) => target.to === sq)) {
          const from = state.selectedSquare;
          const pos = getPos();
          const key = `${from}${sq}`;
          const expected = pos.mainline[state.mainlineIndex];
          const onMain = Boolean(expected && expected.from === from && expected.to === sq);
          executeMove(
            chess,
            from,
            sq,
            onMain ? expected.san : undefined,
            onMain ? expected.evalLabel : undefined
          );
          if (onMain) state.mainlineIndex += 1;

          clearReplyTimer();
          replyTimer = window.setTimeout(() => {
            replyTimer = null;
            if (state.boardSideToMove !== 'b') return;
            const nextMain = onMain ? pos.mainline[state.mainlineIndex] : undefined;
            if (
              nextMain &&
              chess.getLegalTargets(state.boardPieces, nextMain.from, 'b').some((m) => m.to === nextMain.to)
            ) {
              state.mainlineIndex += 1;
              executeMove(chess, nextMain.from, nextMain.to, nextMain.san, nextMain.evalLabel);
              return;
            }
            const book = pos.replies[key];
            if (
              book &&
              chess.getLegalTargets(state.boardPieces, book.from, 'b').some((m) => m.to === book.to)
            ) {
              executeMove(chess, book.from, book.to, book.san, book.evalLabel);
              return;
            }
            const fallback = chess.pickReplyMove(state.boardPieces, 'b');
            if (fallback) executeMove(chess, fallback.from, fallback.to);
            else {
              state.boardSideToMove = 'w';
              updateBoardStatus();
            }
          }, 260);
          return;
        }

        if (state.selectedSquare === sq) {
          state.selectedSquare = null;
          state.legalTargets = [];
          renderBoard();
          return;
        }

        const piece = state.boardPieces.get(sq);
        if (piece?.[0] === 'w') {
          state.selectedSquare = sq;
          state.legalTargets = chess.getLegalTargets(state.boardPieces, sq, 'w');
          renderBoard();
        } else {
          state.selectedSquare = null;
          state.legalTargets = [];
          renderBoard();
        }
      });
    });

    document.getElementById('btn-step-move')?.addEventListener('click', () => {
      clearReplyTimer();
      void loadChess().then((chess) => {
        const pos = getPos();
        if (state.mainlineIndex >= pos.mainline.length) resetBoardPosition(pos.id);
        const step = pos.mainline[state.mainlineIndex];
        if (!step) return;
        if (
          !chess
            .getLegalTargets(state.boardPieces, step.from, state.boardSideToMove)
            .some((m) => m.to === step.to)
        ) {
          resetBoardPosition(pos.id);
          const first = pos.mainline[0];
          if (first) {
            state.mainlineIndex = 1;
            executeMove(chess, first.from, first.to, first.san, first.evalLabel);
          }
          return;
        }
        state.mainlineIndex += 1;
        executeMove(chess, step.from, step.to, step.san, step.evalLabel);
        if (state.mainlineIndex >= pos.mainline.length && boardMoveStatusEl) {
          boardMoveStatusEl.textContent = `${step.san} · ${t.customizer.lineComplete}`;
        }
      });
    });

    document
      .getElementById('btn-reset-board')
      ?.addEventListener('click', () => resetBoardPosition(state.positionId));
    document.getElementById('btn-flip-board')?.addEventListener('click', () => {
      state.boardFlipped = !state.boardFlipped;
      renderBoard();
    });
    document.getElementById('toggle-board-coords')?.addEventListener('change', (e) => {
      state.showCoords = (e.target as HTMLInputElement).checked;
      liveBoardEl?.classList.toggle('hide-coords', !state.showCoords);
    });

    activeCleanups.push(
      initChoiceGroup(document.getElementById('position-choice-group'), {
        onChange: (value) => resetBoardPosition(value),
      })
    );

    activeCleanups.push(
      initChoiceGroup(document.getElementById('atelier-tablist'), {
        mode: 'tab',
        onChange: (value) => {
          if (value !== 'presets' && value !== 'boards' && value !== 'pieces') return;
          state.activeInspectorTab = value;
          if (panelPresets) panelPresets.hidden = value !== 'presets';
          if (panelBoards) panelBoards.hidden = value !== 'boards';
          if (panelPieces) panelPieces.hidden = value !== 'pieces';
          if (value === 'boards' && !state.boardsHydrated && boardThemeGrid) {
            state.boardsHydrated = true;
            boardThemeGrid.innerHTML = renderBoardSwatchesHtml(state, getLocale());
          }
          if (value === 'pieces' && !state.piecesHydrated && pieceSetGrid) {
            state.piecesHydrated = true;
            pieceSetGrid.innerHTML = renderPieceSwatchesHtml(state.pieceSetId);
          }
        },
      })
    );

    presetGrid?.addEventListener('click', (event) => {
      const id = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-preset-btn')?.dataset
        .presetId;
      const preset = CURATED_PRESETS.find((p) => p.id === id);
      if (!preset) return;
      state.presetId = preset.id;
      state.boardId = preset.boardId;
      state.pieceSetId = preset.pieceSetId;
      if (state.boardCategory !== 'all') {
        state.boardCategory = 'all';
        if (state.boardsHydrated && boardThemeGrid)
          boardThemeGrid.innerHTML = renderBoardSwatchesHtml(state, loc);
        boardCategoryBar?.querySelectorAll<HTMLButtonElement>('.dc-cat-pill').forEach((pill) => {
          pill.setAttribute('aria-pressed', String(pill.dataset.boardCategory === 'all'));
        });
      }
      syncSwatches();
      applyBoardTheme();
      applyPieceSet();
      themeCtrl?.setBoth(preset.uiTheme, preset.scheme, { transition: true, persist: true });
    });

    boardCategoryBar?.addEventListener('click', (event) => {
      const cat = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-cat-pill')?.dataset
        .boardCategory as BoardCategory | undefined;
      if (!cat) return;
      state.boardCategory = cat;
      boardCategoryBar.querySelectorAll<HTMLButtonElement>('.dc-cat-pill').forEach((item) => {
        item.setAttribute('aria-pressed', String(item.dataset.boardCategory === cat));
      });
      if (boardThemeGrid) {
        state.boardsHydrated = true;
        boardThemeGrid.innerHTML = renderBoardSwatchesHtml(state, loc);
      }
    });

    boardThemeGrid?.addEventListener('click', (event) => {
      const id = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-board-swatch')?.dataset
        .boardTheme;
      if (!id || !BOARD_THEMES.some((b) => b.id === id)) return;
      state.boardId = id;
      state.presetId = null;
      syncSwatches();
      applyBoardTheme();
    });

    pieceSetGrid?.addEventListener('click', (event) => {
      const id = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-piece-swatch')?.dataset
        .pieceSet;
      if (!id || !PIECE_SETS.some((p) => p.id === id)) return;
      state.pieceSetId = id;
      state.presetId = null;
      syncSwatches();
      applyPieceSet();
    });

    // Act 3: Interactive 3-Tab Analysis Inspector
    const analysisPanelEl = document.getElementById('analysis-tabpanel');
    const syncNagStatus = () => {
      const el = document.getElementById('nag-preview-status');
      if (el) {
        el.innerHTML = `${esc(t.features.nagPrefix)}: <span translate="no">${esc(state.analysisSelectedMove)}${esc(state.activeNag)}</span>`;
      }
    };

    activeCleanups.push(
      initChoiceGroup(document.getElementById('analysis-tablist'), {
        mode: 'tab',
        onChange: (value) => {
          const spec = ANALYSIS_TABS.find((tab) => tab.id === value);
          if (!spec || !analysisPanelEl) return;
          state.analysisTabId = spec.id;
          state.analysisSelectedMove = spec.defaultMove;
          state.activeNag = spec.defaultNag;
          analysisPanelEl.setAttribute('aria-labelledby', `analysis-tab-${spec.id}`);
          analysisPanelEl.innerHTML = renderAnalysisPanelBodyHtml(state, getLocale());
        },
      })
    );

    analysisPanelEl?.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const rowBtn = target?.closest<HTMLButtonElement>('.dc-explorer-row');
      if (rowBtn?.dataset.explorerMove) {
        state.analysisSelectedMove = rowBtn.dataset.explorerMove;
        analysisPanelEl.querySelectorAll<HTMLButtonElement>('.dc-explorer-row').forEach((item) => {
          item.setAttribute('aria-pressed', String(item === rowBtn));
        });
        syncNagStatus();
        return;
      }
      const nagBtn = target?.closest<HTMLButtonElement>('.dc-nag-btn');
      if (nagBtn?.dataset.nag) {
        state.activeNag = nagBtn.dataset.nag;
        analysisPanelEl.querySelectorAll<HTMLButtonElement>('.dc-nag-btn').forEach((item) => {
          item.setAttribute('aria-pressed', String(item === nagBtn));
        });
        syncNagStatus();
      }
    });
  }

  if (state.lang === 'es') void ensureLocale('es').then(() => render());
  else render();
}

mountApp();
