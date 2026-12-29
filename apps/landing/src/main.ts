import 'devand-ui/reset.css';
import 'devand-ui/styles.css';
import './styles/landing.css';

import {
  type ColorScheme,
  closeModal,
  createToastHost,
  ensureLiquidGooFilter,
  hydrateIcons,
  initDetailsNameFallback,
  initPrettyChoice,
  initPrettyTabs,
  initScrollProgressFallback,
  initTheme,
  initTiltCard,
  installInvokerCommandsFallback,
  openModal,
  positionPopoverFallback,
  renderIcon,
  setRollingNumber,
  THEMES,
  type ThemeId,
  wireAccessibleDialog,
} from 'devand-ui';

import {
  BOARD_THEMES,
  type BoardThemeSpec,
  CHANGELOG_RELEASES,
  type ChangelogRelease,
  CURATED_POSITIONS,
  type CuratedPosition,
  EXPLORER_PREVIEW_MOVES,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  HERO_METRICS,
  LIVE_SITE_URL,
  NAG_SYMBOLS,
  PIECE_SETS,
  type PieceSetSpec,
  PRODUCT_CAPTURES,
  QUICK_START_STEPS,
  VERIFICATION_GATES,
} from './data/content';

const ORDERED_THEMES = [...THEMES].sort((a, b) => a.order - b.order);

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
  return `<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a12 12 0 0 0-3.79 23.39c.6.11.82-.26.82-.58v-2.16c-3.34.73-4.04-1.42-4.04-1.42-.55-1.39-1.33-1.76-1.33-1.76-1.09-.75.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.34-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.48 5.92.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z"/></svg>`;
}

function renderChevronDownSvg(): string {
  return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
}

function renderSunMoonSvg(resolved: 'light' | 'dark'): string {
  if (resolved === 'dark') {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
  }
  return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
}

function buildChangelogMarkup(releases: readonly ChangelogRelease[], categoryFilter: string): string {
  return releases
    .map((release) => {
      const visibleEntries =
        categoryFilter === 'all'
          ? release.entries
          : release.entries.filter((entry) => entry.category === categoryFilter);

      if (visibleEntries.length === 0) {
        return '';
      }

      const itemsHtml = visibleEntries
        .map(
          (entry) => `
            <li class="dc-release__item">
              <div class="dc-release__item-title">
                <span class="dc-release__item-cat">${escapeHtml(entry.categoryLabel)}</span>
                ${escapeHtml(entry.title)}
              </div>
              <p class="dc-release__item-detail">${escapeHtml(entry.detail)}</p>
            </li>`
        )
        .join('');

      const notesHtml = release.technicalNotes.map((note) => `<li>${escapeHtml(note)}</li>`).join('');

      return `
        <article class="dc-release" data-release="${escapeHtml(release.version)}">
          <div class="dc-release__meta">
            <span class="dc-release__version">${escapeHtml(release.version)}</span>
            <time class="dc-release__date" datetime="${escapeHtml(release.date)}">${escapeHtml(release.date)}</time>
            <span class="dc-release__headline">${escapeHtml(release.headline)}</span>
          </div>
          <div class="dc-release__body">
            <p class="dc-release__summary">${escapeHtml(release.summary)}</p>
            <ul class="dc-release__items">${itemsHtml}</ul>
            <details class="pretty-details">
              <summary>
                <span>Notas técnicas de ${escapeHtml(release.version)}</span>
                <span class="pretty-details__chevron" aria-hidden="true">${renderChevronDownSvg()}</span>
              </summary>
              <div class="pretty-details__panel">
                <ul class="dc-release__notes-list">${notesHtml}</ul>
              </div>
            </details>
          </div>
        </article>`;
    })
    .join('');
}

function buildCapturesSection(): string {
  if (PRODUCT_CAPTURES.length === 0) {
    return '';
  }

  const cards = PRODUCT_CAPTURES.map(
    (capture) => `
      <figure class="dc-capture-figure">
        <div class="dc-capture-frame du-tilt-card">
          <img
            src="${escapeHtml(capture.src)}"
            alt="${escapeHtml(capture.alt)}"
            width="1440"
            height="900"
          />
        </div>
        <figcaption class="dc-capture-caption">
          <strong>${escapeHtml(capture.title)}</strong>
          <span>${escapeHtml(capture.caption)}</span>
        </figcaption>
      </figure>`
  ).join('');

  return `
    <section id="capturas" class="dc-section">
      <div class="dc-wrap">
        <div class="dc-section__head">
          <h2 class="dc-section__title">Capturas reales de la aplicación en Windows</h2>
          <p class="dc-section__desc">
            Interfaz verificada en vivo con análisis multi-pestaña, explorador embebido y personalización de piezas y tableros.
          </p>
        </div>
        <div class="dc-captures-grid">${cards}</div>
      </div>
    </section>`;
}

function buildAppHtml(): string {
  const themeSwatchesHtml = ORDERED_THEMES.map(
    (theme) => `
      <button
        type="button"
        class="color-ball"
        data-theme-id="${escapeHtml(theme.id)}"
        aria-label="Tema ${escapeHtml(theme.label)}"
        aria-pressed="false"
        title="${escapeHtml(theme.label)}"
        style="background: ${escapeHtml(theme.swatch)}"
      >
        <span class="color-ball__dot-check" aria-hidden="true"></span>
      </button>`
  ).join('');

  const metricsHtml = HERO_METRICS.map(
    (stat) => `
      <div class="dc-metric">
        <div class="dc-metric__value">
          <span class="rolling-number" data-metric-id="${escapeHtml(stat.id)}" data-target="${stat.value}">${stat.value}</span>
          ${stat.suffix ? `<span>${escapeHtml(stat.suffix)}</span>` : ''}
        </div>
        <div class="dc-metric__label">${escapeHtml(stat.label)}</div>
        <div class="dc-metric__detail">${escapeHtml(stat.detail)}</div>
      </div>`
  ).join('');

  const explorerRowsHtml = EXPLORER_PREVIEW_MOVES.map(
    (row) => `
      <div class="dc-explorer-row">
        <span class="dc-explorer-san">${escapeHtml(row.san)}</span>
        <span class="dc-explorer-games">${escapeHtml(row.games)}</span>
        <div class="dc-wdl-bar" aria-label="Blancas ${row.whitePct}%, Tablas ${row.drawPct}%, Negras ${row.blackPct}%">
          <span class="dc-wdl-bar__w" style="inline-size: ${row.whitePct}%">${row.whitePct}%</span>
          <span class="dc-wdl-bar__d" style="inline-size: ${row.drawPct}%">${row.drawPct}%</span>
          <span class="dc-wdl-bar__b" style="inline-size: ${row.blackPct}%">${row.blackPct}%</span>
        </div>
        <span class="dc-explorer-elo">${row.avgElo}</span>
      </div>`
  ).join('');

  const nagPillsHtml = NAG_SYMBOLS.map(
    (sym, idx) => `
      <button
        type="button"
        class="dc-nag-btn"
        data-nag="${escapeHtml(sym)}"
        aria-pressed="${idx === 0 ? 'true' : 'false'}"
      >${escapeHtml(sym)}</button>`
  ).join('');

  const boardSwatchesHtml = BOARD_THEMES.map(
    (board: BoardThemeSpec, idx: number) => `
      <button
        type="button"
        class="dc-board-swatch"
        data-board-theme="${escapeHtml(board.id)}"
        aria-pressed="${idx === 0 ? 'true' : 'false'}"
        title="${escapeHtml(board.note)}"
      >
        <span class="dc-board-swatch__mini" style="--sw-light: ${board.light}; --sw-dark: ${board.dark}"></span>
        <span>${escapeHtml(board.label)}</span>
      </button>`
  ).join('');

  const pieceSwatchesHtml = PIECE_SETS.map(
    (set: PieceSetSpec, idx: number) => `
      <button
        type="button"
        class="dc-piece-swatch"
        data-piece-set="${escapeHtml(set.id)}"
        aria-pressed="${idx === 0 ? 'true' : 'false'}"
        title="${escapeHtml(set.note)}"
      >
        <img src="/pieces/${escapeHtml(set.id)}/wN.svg" alt="" width="28" height="28" />
        <span>${escapeHtml(set.label)}</span>
      </button>`
  ).join('');

  const positionChoicesHtml = CURATED_POSITIONS.map(
    (pos: CuratedPosition, idx: number) => `
      <button
        type="button"
        class="pretty-choice ${idx === 0 ? 'is-selected' : ''}"
        data-value="${escapeHtml(pos.id)}"
        aria-pressed="${idx === 0 ? 'true' : 'false'}"
      >${escapeHtml(pos.label)}</button>`
  ).join('');

  const gatesHtml = VERIFICATION_GATES.map(
    (item) => `
      <div class="dc-gate-row">
        <div class="dc-gate-row__top">
          <span class="dc-gate-row__name">${escapeHtml(item.gate)}</span>
          <span class="dc-gate-row__target">${escapeHtml(item.target)}</span>
        </div>
        <code class="dc-gate-row__cmd">${escapeHtml(item.command)}</code>
      </div>`
  ).join('');

  const quickStartHtml = QUICK_START_STEPS.map(
    (step) => `
      <div class="dc-cmd-block">
        <div class="dc-cmd-block__head">
          <span class="dc-cmd-block__label">${escapeHtml(step.label)}</span>
          <button
            type="button"
            class="style-7 slim btn-icon-swap"
            data-copy-cmd="${escapeHtml(step.command)}"
          >
            ${renderIcon('content_copy', { size: 16, className: 'swap-icon' })}
            <span class="swap-label">Copiar</span>
          </button>
        </div>
        <pre class="dc-cmd-block__code"><code>${escapeHtml(step.command)}</code></pre>
      </div>`
  ).join('');

  return `
    <a class="dc-skip-link" href="#contenido">Saltar al contenido</a>
    <div class="du-scroll-progress dc-scroll-progress" aria-hidden="true"></div>

    <header class="dc-header" id="site-header">
      <div class="dc-wrap dc-header__inner">
        <a class="dc-brand" href="#inicio" aria-label="DevandChess inicio">
          <img
            class="dc-brand__logo"
            src="/media/devandchess-logo.png"
            alt="Logotipo DevandChess"
            width="34"
            height="34"
          />
          <span class="dc-brand__wordmark">DevandChess</span>
        </a>

        <nav class="dc-nav" aria-label="Navegación principal">
          <a class="dc-nav__link" href="#funciones">Funciones</a>
          <a class="dc-nav__link" href="#personalizacion">Personalización</a>
          <a class="dc-nav__link" href="#arquitectura">Arquitectura</a>
          <a class="dc-nav__link" href="#changelog">Changelog</a>
        </nav>

        <div class="dc-header__actions">
          <button
            type="button"
            id="btn-theme-popover"
            class="dc-theme-trigger"
            popovertarget="theme-studio-popover"
            commandfor="theme-studio-popover"
            command="toggle-popover"
            aria-expanded="false"
            aria-label="Cambiar entre 19 temas de devand-ui"
          >
            <span class="dc-theme-trigger__dot" id="active-theme-dot" aria-hidden="true"></span>
            <span class="dc-theme-trigger__label" id="active-theme-label">Obsidian</span>
          </button>

          <button
            type="button"
            id="btn-toggle-scheme"
            class="dc-scheme-btn"
            aria-label="Alternar modo Claro y Oscuro"
            title="Alternar Claro y Oscuro"
          ></button>

          <a
            class="dc-github-link"
            href="${GITHUB_REPO_URL}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Repositorio DevandChess en GitHub"
          >
            ${renderGithubSvg()}
            <span class="dc-github-link__text">GitHub</span>
          </a>
        </div>
      </div>

      <div id="theme-studio-popover" class="dc-theme-popover" popover="auto">
        <div class="dc-theme-popover__head">
          <span class="dc-theme-popover__title">19 temas devand-ui</span>
          <span class="dc-theme-popover__active" id="popover-theme-status">Obsidian · Oscuro</span>
        </div>

        <div class="dc-theme-popover__scheme">
          <fieldset
            id="scheme-choice-group"
            class="pretty-choice-group"
            aria-label="Esquema de color"
            style="border: none; margin: 0"
          >
            <button type="button" class="pretty-choice" data-value="dark" aria-pressed="true">Oscuro</button>
            <button type="button" class="pretty-choice" data-value="light" aria-pressed="false">Claro</button>
            <button type="button" class="pretty-choice" data-value="system" aria-pressed="false">Sistema</button>
          </fieldset>
        </div>

        <fieldset
          id="header-theme-grid"
          class="theme-picker-grid"
          aria-label="Paletas de color devand-ui"
          style="border: none; padding: 0; margin: 0"
        >
          ${themeSwatchesHtml}
        </fieldset>
      </div>
    </header>

    <main id="contenido">
      <section id="inicio" class="dc-hero">
        <div class="dc-wrap">
          <div class="dc-hero__copy">
            <h1 class="dc-hero__title">Domina el ajedrez sin nube ni latencia.</h1>
            <p class="dc-hero__lead">
              Tres motores locales, núcleo en Blood, 50,000 problemas en Parquet y estudio multi-pestaña en una aplicación nativa para Windows.
            </p>
            <div class="dc-hero__action">
              <div class="btn-split" id="hero-download-split">
                <button type="button" class="btn-split__main" id="btn-open-quickstart">
                  <span>Descargar DevandChess</span>
                </button>
                <button
                  type="button"
                  class="btn-split__toggle"
                  id="btn-split-menu-toggle"
                  popovertarget="hero-split-menu"
                  commandfor="hero-split-menu"
                  command="toggle-popover"
                  aria-label="Más opciones de descarga"
                  aria-expanded="false"
                >
                  ${renderChevronDownSvg()}
                </button>
                <div id="hero-split-menu" class="btn-split__menu" popover="auto">
                  <div focusgroup="menu">
                    <button type="button" class="btn-split__option" data-split-action="quickstart">
                      Instalación rápida (CLI)
                    </button>
                    <button type="button" class="btn-split__option" data-split-action="releases">
                      Releases en GitHub
                    </button>
                    <button type="button" class="btn-split__option" data-split-action="changelog">
                      Ver Changelog v1.0.0
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="dc-hero__stage">
            <div class="du-tilt-card dc-hero-frame">
              <img
                class="dc-hero-frame__img"
                src="/media/devandchess-hero.jpg"
                alt="Tablero de cristal y obsidiana DevandChess con rey blanco esmerilado y caballo negro facetado"
                width="1408"
                height="768"
                fetchpriority="high"
              />
            </div>
          </div>
        </div>
      </section>

      <section class="dc-metrics" aria-label="Cifras clave de DevandChess">
        <div class="dc-wrap dc-metrics__grid">
          ${metricsHtml}
        </div>
      </section>

      <section id="funciones" class="dc-section">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">Un entorno completo para pensar mejor cada posición.</h2>
            <p class="dc-section__desc">
              Cada módulo está conectado al mismo tablero, al mismo núcleo de evaluación y a tu base local de partidas.
            </p>
          </div>

          <div class="dc-feature-tabs-bar">
            <div
              id="feature-tabs"
              class="pretty-tabs orientation-horizontal"
              role="tablist"
              aria-label="Módulos de DevandChess"
            >
              <div class="pretty-tabs__indicator" aria-hidden="true"></div>
              <button
                type="button"
                role="tab"
                class="pretty-tabs__tab active"
                data-value="analysis"
                aria-selected="true"
                aria-controls="panel-analysis"
              >
                Análisis Multi-Pestaña
              </button>
              <button
                type="button"
                role="tab"
                class="pretty-tabs__tab"
                data-value="engines"
                aria-selected="false"
                aria-controls="panel-engines"
              >
                Triple Motor IA
              </button>
              <button
                type="button"
                role="tab"
                class="pretty-tabs__tab"
                data-value="broadcasts"
                aria-selected="false"
                aria-controls="panel-broadcasts"
              >
                Torneos, PDF y Blood
              </button>
            </div>
          </div>

          <div id="panel-analysis" class="dc-feature-panel" role="tabpanel">
            <div class="dc-split-stage">
              <div class="dc-feature-copy">
                <h3>Estudio multi-pestaña con explorador embebido y anotaciones NAG</h3>
                <p>
                  Abre varias líneas o partidas en paralelo, importa PGN o FEN desde el botón dividido y exporta comentarios completos sin salir del tablero.
                </p>
                <ul class="dc-feature-list">
                  <li>
                    <strong>Pestañas persistentes y menú contextual</strong>
                    Duplica, renombra o copia el PGN de cualquier pestaña con clic derecho y memoria local.
                  </li>
                  <li>
                    <strong>Editor de posición en modal radial</strong>
                    Paleta completa de 12 piezas, borrador, turno, derechos de enroque y FEN en vivo.
                  </li>
                  <li>
                    <strong>Explorador Maestros y Lichess integrado</strong>
                    Consulta frecuencias, Elo promedio y partidas notables con apertura en un clic.
                  </li>
                </ul>
              </div>

              <div class="dc-analysis-surface">
                <div class="dc-analysis-tabs" aria-label="Vista previa de pestañas de análisis">
                  <span class="dc-analysis-tab is-active">Italiana · C50</span>
                  <span class="dc-analysis-tab">Torre vs. Lasker (1925)</span>
                  <span class="dc-analysis-tab">Revisión rápida</span>
                </div>
                <div class="dc-analysis-body">
                  <div class="dc-explorer-head">
                    <strong>Explorador de Maestros · C50 Giuoco Piano</strong>
                    <span>151,765 partidas</span>
                  </div>
                  <div class="dc-explorer-table">
                    ${explorerRowsHtml}
                  </div>
                  <div class="dc-nag-bar">
                    <div class="dc-nag-group" id="nag-preview-group" role="group" aria-label="Símbolos NAG">
                      ${nagPillsHtml}
                    </div>
                    <span class="dc-nag-status" id="nag-preview-status">Anotación activa: 4. c3!</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div id="panel-engines" class="dc-feature-panel" role="tabpanel" hidden>
            <div class="dc-split-stage">
              <div class="dc-feature-copy">
                <h3>Stockfish 19, Leela Chess Zero DirectML y Maia-3 en paralelo</h3>
                <p>
                  Compara cálculo táctico puro, evaluación neuronal posicional en GPU y probabilidad de jugada humana sobre el mismo tablero en tiempo real.
                </p>
                <ul class="dc-feature-list">
                  <li>
                    <strong>Stockfish 19 NNUE en CPU AVX2</strong>
                    MultiPV en tiempo real, WDL y revisión completa de partidas con precisión y ACPL.
                  </li>
                  <li>
                    <strong>Lc0 v0.32.1 sobre GPU DirectML</strong>
                    Búsqueda posicional acotada por presupuesto de nodos con respaldo automático CPU-DNNL.
                  </li>
                  <li>
                    <strong>Maia-3 Chessformer ONNX (5m, 23m, 79m)</strong>
                    Radar humano calibrado de 600 a 2600 Elo y sparring con Coach anti-blunder.
                  </li>
                </ul>
              </div>

              <div>
                <div class="du-tilt-card dc-engine-frame">
                  <img
                    src="/media/devandchess-engines.jpg"
                    alt="Tres piezas escultóricas representando Stockfish esmeralda, Lc0 cobalto y Maia-3 ámbar conectadas por arcos de luz"
                    width="1408"
                    height="768"
                  />
                </div>
                <div class="dc-engine-legend">
                  <div class="dc-engine-item" style="--engine-accent: var(--dc-engine-sf)">
                    <strong>Stockfish 19 NNUE</strong>
                    <span>Táctica exacta en CPU multihilo</span>
                  </div>
                  <div class="dc-engine-item" style="--engine-accent: var(--dc-engine-lc0)">
                    <strong>Lc0 DirectML</strong>
                    <span>Comprensión posicional en GPU</span>
                  </div>
                  <div class="dc-engine-item" style="--engine-accent: var(--dc-engine-maia)">
                    <strong>Maia-3 ONNX</strong>
                    <span>Radar de decisiones humanas</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div id="panel-broadcasts" class="dc-feature-panel" role="tabpanel" hidden>
            <div class="dc-split-stage">
              <div class="dc-feature-copy">
                <h3>Torneos en vivo, escáner PDF por CNN y entrenamiento deliberado</h3>
                <p>
                  Pasa de una ronda magistral en directo o de un diagrama en un libro PDF a tu estudio local con repetición espaciada en segundos.
                </p>
                <ul class="dc-feature-list">
                  <li>
                    <strong>Torneos en Vivo (/api/broadcasts)</strong>
                    Explora rondas oficiales de Lichess con respaldo offline curado y envía cualquier partida a una pestaña de análisis.
                  </li>
                  <li>
                    <strong>Escáner PDF ChessTal CNN ONNX</strong>
                    Recorta diagramas con rejilla 8x8 o pega capturas con Ctrl+V para convertirlas a FEN con 99.66% de precisión local.
                  </li>
                  <li>
                    <strong>Woodpecker, FSRS v6 y 32 finales</strong>
                    50,000 problemas reales consultados en menos de 20 ms con DuckDB Parquet más 3,865 aperturas ECO.
                  </li>
                </ul>
              </div>

              <div class="dc-gates-panel">
                <h3>Flujo completo en una sola sesión</h3>
                <p>
                  Un adulto con 30 o 45 minutos al día no necesita cinco suscripciones desconectadas. DevandChess unifica todo el ciclo en disco local.
                </p>
                <div class="dc-gates-list">
                  <div class="dc-gate-row">
                    <div class="dc-gate-row__top">
                      <span class="dc-gate-row__name">1. Patrones tácticos</span>
                      <span class="dc-gate-row__target">DuckDB Parquet · &lt; 20 ms</span>
                    </div>
                  </div>
                  <div class="dc-gate-row">
                    <div class="dc-gate-row__top">
                      <span class="dc-gate-row__name">2. Sparring calibrado</span>
                      <span class="dc-gate-row__target">Maia-3 ONNX · 600 a 2600 Elo</span>
                    </div>
                  </div>
                  <div class="dc-gate-row">
                    <div class="dc-gate-row__top">
                      <span class="dc-gate-row__name">3. Revisión y mazo FSRS v6</span>
                      <span class="dc-gate-row__target">Errores propios a tarjetas en 1 clic</span>
                    </div>
                  </div>
                  <div class="dc-gate-row">
                    <div class="dc-gate-row__top">
                      <span class="dc-gate-row__name">4. Estudio de libros PDF</span>
                      <span class="dc-gate-row__target">ChessTal CNN · 4.6 MB offline</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="personalizacion" class="dc-section dc-section--tinted">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">Prueba los 10 tableros y 7 sets de piezas en vivo.</h2>
            <p class="dc-section__desc">
              Todas las piezas son SVG locales y los tableros se dibujan con contraste nítido. Combina cualquier superficie con los 19 temas del encabezado.
            </p>
          </div>

          <div class="dc-customizer">
            <div class="dc-board-wrap">
              <div
                id="live-board"
                class="dc-board-shell"
                role="grid"
                aria-label="Vista previa interactiva del tablero de DevandChess"
              ></div>
              <div class="dc-board-meta">
                <span><strong id="board-pos-eco">C50 · Giuoco Piano</strong></span>
                <span id="board-pos-eval">Stockfish +0.24 · Mejor: 4. c3 Cf6</span>
              </div>
            </div>

            <div class="dc-customizer-controls">
              <div class="dc-control-block">
                <div class="dc-control-block__head">
                  <span class="dc-control-block__label">Posición de ejemplo</span>
                  <span class="dc-control-block__value" id="customizer-square-note">Haz clic en cualquier casilla</span>
                </div>
                <fieldset
                  id="position-choice-group"
                  class="pretty-choice-group"
                  aria-label="Posiciones de ejemplo"
                  style="border: none; margin: 0"
                >
                  ${positionChoicesHtml}
                </fieldset>
              </div>

              <div class="dc-control-block">
                <div class="dc-control-block__head">
                  <span class="dc-control-block__label">10 temas de tablero</span>
                  <span class="dc-control-block__value" id="active-board-name">Hielo Azul</span>
                </div>
                <div class="dc-board-swatches" id="board-theme-grid">
                  ${boardSwatchesHtml}
                </div>
              </div>

              <div class="dc-control-block">
                <div class="dc-control-block__head">
                  <span class="dc-control-block__label">7 sets de piezas SVG offline</span>
                  <span class="dc-control-block__value" id="active-piece-name">Cburnett</span>
                </div>
                <div class="dc-piece-swatches" id="piece-set-grid">
                  ${pieceSwatchesHtml}
                </div>
              </div>

              <div class="dc-board-actions-row">
                <label class="du-switch">
                  <input
                    id="toggle-board-coords"
                    type="checkbox"
                    switch
                    checked
                    class="du-switch__input du-switch-fallback"
                  />
                  <span>Mostrar coordenadas</span>
                </label>

                <button type="button" id="btn-flip-board" class="style-7 slim">
                  Voltear tablero
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      ${buildCapturesSection()}

      <section id="arquitectura" class="dc-section">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">Ingeniería verificada en cada capa.</h2>
            <p class="dc-section__desc">
              Construido bajo disciplina de contrapresión mecánica: cada regla de diseño, cada ruta y cada contrato de motor se comprueba automáticamente antes de publicar.
            </p>
          </div>

          <div class="dc-arch-layout">
            <div class="dc-arch-pillars">
              <div class="dc-arch-pillar">
                <h3>Núcleo nativo en Blood v0.0.26</h3>
                <p>
                  escaque-blood.exe corre como proceso persistente sobre NDJSON stdio con 0.055 ms por consulta. Valida FEN, traduce notación española e inglesa, calcula Zobrist de 64 bits y genera explicaciones deterministas.
                </p>
              </div>
              <div class="dc-arch-pillar">
                <h3>DuckDB sobre Apache Parquet y SQLite WAL</h3>
                <p>
                  Almacenamiento dual sin copia: consultas vectorizadas sobre 50,000 problemas y 3,865 aperturas ECO en menos de 20 ms, separadas del estado transaccional FSRS en SQLite WAL.
                </p>
              </div>
              <div class="dc-arch-pillar">
                <h3>ONNX Runtime local sin telemetría</h3>
                <p>
                  Maia-3 Chessformer y ChessTal CNN (modelo_cnn.onnx de 4.6 MB) ejecutan inferencia directamente en tu equipo, conservando privacidad total incluso sin conexión a internet.
                </p>
              </div>
              <div class="dc-arch-pillar">
                <h3>SolidJS 1.9, Electrobun y devand-ui 1:1</h3>
                <p>
                  Reactividad por señales sin Virtual DOM para 60 fps estables durante streaming de tres motores, empaquetado como aplicación nativa de escritorio en Windows con capas CSS deterministas.
                </p>
              </div>
            </div>

            <aside class="dc-gates-panel" aria-label="Puertas de verificación mecánica">
              <h3>Filosofía de verificación mecánica</h3>
              <p>
                Inspirada en la ingeniería pragmática de Lauren Tan: cada defecto corregido se convierte en una prueba, regla de lint o invariante verificable en cada compilación.
              </p>
              <div class="dc-gates-list">
                ${gatesHtml}
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section id="changelog" class="dc-section dc-section--tinted">
        <div class="dc-wrap">
          <div class="dc-section__head">
            <h2 class="dc-section__title">Historial de versiones</h2>
            <p class="dc-section__desc">
              Sincronizado con el archivo CHANGELOG.md de la raíz del repositorio en formato Keep a Changelog.
            </p>
          </div>

          <div class="dc-changelog-controls">
            <div
              id="changelog-release-tabs"
              class="pretty-tabs orientation-horizontal size-sm"
              role="tablist"
              aria-label="Filtrar por versión"
            >
              <div class="pretty-tabs__indicator" aria-hidden="true"></div>
              <button type="button" role="tab" class="pretty-tabs__tab active" data-value="all" aria-selected="true">Todas</button>
              <button type="button" role="tab" class="pretty-tabs__tab" data-value="v1.0.0" aria-selected="false">v1.0.0</button>
              <button type="button" role="tab" class="pretty-tabs__tab" data-value="v0.2.0" aria-selected="false">v0.2.0</button>
              <button type="button" role="tab" class="pretty-tabs__tab" data-value="v0.1.0" aria-selected="false">v0.1.0</button>
            </div>

            <fieldset
              id="changelog-category-choice"
              class="pretty-choice-group"
              aria-label="Filtrar por categoría"
              style="border: none; margin: 0"
            >
              <button type="button" class="pretty-choice is-selected" data-value="all" aria-pressed="true">Todo</button>
              <button type="button" class="pretty-choice" data-value="features" aria-pressed="false">Funciones</button>
              <button type="button" class="pretty-choice" data-value="design" aria-pressed="false">Diseño</button>
              <button type="button" class="pretty-choice" data-value="engineering" aria-pressed="false">Ingeniería</button>
            </fieldset>
          </div>

          <div id="changelog-list" class="dc-changelog-list">
            ${buildChangelogMarkup(CHANGELOG_RELEASES, 'all')}
          </div>
        </div>
      </section>
    </main>

    <footer class="dc-footer">
      <div class="dc-wrap dc-footer__inner">
        <div class="dc-footer__brand">
          <img src="/media/devandchess-logo.png" alt="" width="24" height="24" />
          <span>DevandChess · Construido con devand-ui</span>
        </div>
        <div class="dc-footer__links">
          <a href="${LIVE_SITE_URL}">chess.devand.net</a>
          <a href="${GITHUB_REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub</a>
          <a href="#changelog">Changelog</a>
          <button type="button" id="btn-footer-quickstart" class="style-6">Instalación rápida</button>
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
              <h2 id="quickstart-title" class="dc-modal-title">Comienza con DevandChess</h2>
              <p class="dc-modal-subtitle">
                Ejecuta la aplicación nativa en Windows o descarga el último paquete publicado en GitHub Releases.
              </p>
            </div>
            <button
              type="button"
              id="btn-close-quickstart"
              class="style-7 for-icon small rounded"
              aria-label="Cerrar ventana"
            >
              ${renderIcon('close', { size: 18 })}
            </button>
          </div>

          <div class="dc-cmd-list">
            ${quickStartHtml}
          </div>

          <div class="dc-modal-footer">
            <a
              class="style-7 rounded primary-container on-primary-container-text"
              href="${GITHUB_RELEASES_URL}"
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir GitHub Releases
            </a>
            <button type="button" id="btn-done-quickstart" class="style-7 rounded">
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </dialog>
  `;
}

function mount(): void {
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = buildAppHtml();
  hydrateIcons(root);
  ensureLiquidGooFilter();

  const toast = createToastHost({ maxToasts: 3 });

  // 1. Theme engine (19 themes x light/dark/system persisted cleanly)
  const themeCtrl = initTheme({
    storageKey: 'devandchess-landing-theme',
    defaultTheme: 'obsidian',
    defaultScheme: 'dark',
    syncMeta: true,
    onChange: (state) => {
      syncThemeUi(state.theme, state.scheme, state.resolvedScheme);
    },
  });

  const themeDotEl = document.getElementById('active-theme-dot');
  const themeLabelEl = document.getElementById('active-theme-label');
  const popoverStatusEl = document.getElementById('popover-theme-status');
  const schemeToggleBtn = document.getElementById('btn-toggle-scheme');
  const themeGrid = document.getElementById('header-theme-grid');
  const schemeGroup = document.getElementById('scheme-choice-group');

  function syncThemeUi(themeId: ThemeId, scheme: ColorScheme, resolved: 'light' | 'dark'): void {
    const def = ORDERED_THEMES.find((t) => t.id === themeId) ?? ORDERED_THEMES[0];
    if (themeDotEl && def) {
      themeDotEl.style.background = def.swatch;
    }
    if (themeLabelEl && def) {
      themeLabelEl.textContent = def.label;
    }
    if (popoverStatusEl && def) {
      const modeText = resolved === 'dark' ? 'Oscuro' : 'Claro';
      popoverStatusEl.textContent = `${def.label} · ${modeText}`;
    }
    if (schemeToggleBtn) {
      schemeToggleBtn.innerHTML = renderSunMoonSvg(resolved);
      schemeToggleBtn.setAttribute(
        'aria-label',
        resolved === 'dark' ? 'Cambiar a modo Claro' : 'Cambiar a modo Oscuro'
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

  syncThemeUi(themeCtrl.getTheme(), themeCtrl.getScheme(), themeCtrl.getResolvedScheme());

  themeGrid?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.color-ball');
    const id = target?.dataset.themeId as ThemeId | undefined;
    if (!id) return;
    themeCtrl.setTheme(id, { transition: true, persist: true });
    const def = ORDERED_THEMES.find((t) => t.id === id);
    toast.show({ message: `Tema ${def?.label ?? id} aplicado`, variant: 'info', duration: 2000 });
  });

  schemeToggleBtn?.addEventListener('click', () => {
    const next: ColorScheme = themeCtrl.getResolvedScheme() === 'dark' ? 'light' : 'dark';
    themeCtrl.setScheme(next, { transition: true, persist: true });
  });

  initPrettyChoice(schemeGroup, {
    onChange: (value) => {
      if (value === 'dark' || value === 'light' || value === 'system') {
        themeCtrl.setScheme(value, { transition: true, persist: true });
      }
    },
  });

  // 2. Sticky header scroll separation + popovers positioning fallback
  const headerEl = document.getElementById('site-header');
  const syncHeaderScroll = () => {
    headerEl?.classList.toggle('is-scrolled', window.scrollY > 12);
  };
  syncHeaderScroll();
  window.addEventListener('scroll', syncHeaderScroll, { passive: true });

  const themePopoverTrigger = document.getElementById('btn-theme-popover');
  const themePopoverEl = document.getElementById('theme-studio-popover');
  themePopoverEl?.addEventListener('toggle', (event) => {
    const isOpen = (event as ToggleEvent).newState === 'open';
    themePopoverTrigger?.setAttribute('aria-expanded', String(isOpen));
    if (isOpen && themePopoverTrigger && !CSS.supports('position-area: block-end')) {
      positionPopoverFallback(themePopoverTrigger, themePopoverEl, { align: 'end', gap: 8 });
    }
  });

  // 3. devand-ui global progressive fallbacks & interactive motion
  installInvokerCommandsFallback(document);
  initDetailsNameFallback(document);
  initScrollProgressFallback(document, {
    scrollerSelector: 'html',
    barSelector: '.dc-scroll-progress',
  });
  initTiltCard(document);

  // Rolling numbers animation on metrics strip entry
  const metricNodes = Array.from(document.querySelectorAll<HTMLElement>('.rolling-number[data-target]'));
  const animateMetrics = () => {
    metricNodes.forEach((node) => {
      const target = Number(node.dataset.target ?? '0');
      setRollingNumber(node, 0);
      requestAnimationFrame(() => {
        setRollingNumber(node, target);
      });
    });
  };
  if ('IntersectionObserver' in window && metricNodes.length > 0) {
    const metricsSection = document.querySelector('.dc-metrics');
    if (metricsSection) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            animateMetrics();
            observer.disconnect();
          }
        },
        { threshold: 0.25 }
      );
      observer.observe(metricsSection);
    }
  }

  // 4. Quick-Start Modal (#liquidModalGoo & radial-origin) + Split Button
  const quickstartDialog = document.getElementById('quickstart-dialog') as HTMLDialogElement | null;
  if (quickstartDialog) {
    wireAccessibleDialog(quickstartDialog);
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
        // Fallback if popover API is unavailable
      }
      const action = option.dataset.splitAction;
      if (action === 'quickstart') {
        openQuickstart(splitToggle, 'radial-origin');
      } else if (action === 'releases') {
        window.open(GITHUB_RELEASES_URL, '_blank', 'noopener,noreferrer');
      } else if (action === 'changelog') {
        document.getElementById('changelog')?.scrollIntoView({ behavior: 'smooth' });
      }
    });
  });

  // 5. Animated .btn-icon-swap clipboard buttons in Quick-Start Modal
  document.querySelectorAll<HTMLButtonElement>('.btn-icon-swap[data-copy-cmd]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cmd = btn.dataset.copyCmd ?? '';
      if (!cmd) return;
      try {
        await navigator.clipboard.writeText(cmd);
      } catch {
        // Clipboard permission denied or insecure context
      }
      btn.classList.add('is-swapping');
      const labelEl = btn.querySelector('.swap-label');
      window.setTimeout(() => {
        const iconEl = btn.querySelector('.swap-icon');
        if (iconEl) {
          iconEl.outerHTML = renderIcon('check', { size: 16, filled: true, className: 'swap-icon' });
        }
        if (labelEl) labelEl.textContent = 'Copiado';
        btn.classList.remove('is-swapping');
        toast.show({ message: 'Comando copiado al portapapeles', variant: 'success', duration: 2200 });

        window.setTimeout(() => {
          btn.classList.add('is-swapping');
          window.setTimeout(() => {
            const curIcon = btn.querySelector('.swap-icon');
            if (curIcon) {
              curIcon.outerHTML = renderIcon('content_copy', { size: 16, className: 'swap-icon' });
            }
            if (labelEl) labelEl.textContent = 'Copiar';
            btn.classList.remove('is-swapping');
          }, 130);
        }, 1600);
      }, 130);
    });
  });

  // 6. Feature Showcase Tabs (pretty-tabs Anchor Positioning)
  const featureTabsEl = document.getElementById('feature-tabs');
  const featurePanels: Record<string, HTMLElement | null> = {
    analysis: document.getElementById('panel-analysis'),
    engines: document.getElementById('panel-engines'),
    broadcasts: document.getElementById('panel-broadcasts'),
  };

  initPrettyTabs(featureTabsEl, {
    onChange: (value) => {
      Object.entries(featurePanels).forEach(([key, panel]) => {
        if (panel) {
          panel.hidden = key !== value;
        }
      });
    },
  });

  // Interactive NAG pills preview inside Analysis panel
  const nagGroup = document.getElementById('nag-preview-group');
  const nagStatus = document.getElementById('nag-preview-status');
  nagGroup?.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-nag-btn');
    const sym = btn?.dataset.nag;
    if (!btn || !sym) return;
    nagGroup.querySelectorAll<HTMLButtonElement>('.dc-nag-btn').forEach((item) => {
      item.setAttribute('aria-pressed', item === btn ? 'true' : 'false');
    });
    if (nagStatus) {
      nagStatus.textContent = `Anotación activa: 4. c3${sym}`;
    }
  });

  // 7. Live Interactive 10-Board x 7-Piece Customization Studio
  let activeBoard = BOARD_THEMES[0];
  let activePieceSet = PIECE_SETS[0];
  let activePosition = CURATED_POSITIONS[0];
  let boardFlipped = false;
  let selectedSquare: string | null = null;

  const liveBoardEl = document.getElementById('live-board');
  const boardEcoEl = document.getElementById('board-pos-eco');
  const boardEvalEl = document.getElementById('board-pos-eval');
  const activeBoardNameEl = document.getElementById('active-board-name');
  const activePieceNameEl = document.getElementById('active-piece-name');
  const squareNoteEl = document.getElementById('customizer-square-note');

  function renderBoard(): void {
    if (!liveBoardEl) return;
    liveBoardEl.style.setProperty('--board-light', activeBoard.light);
    liveBoardEl.style.setProperty('--board-dark', activeBoard.dark);

    const pieces = parseFenPlacement(activePosition.fen);
    const rankOrder = boardFlipped ? [...RANKS].reverse() : [...RANKS];
    const fileOrder = boardFlipped ? [...FILES].reverse() : [...FILES];

    const cells: string[] = [];
    rankOrder.forEach((rank, rIdx) => {
      fileOrder.forEach((file, fIdx) => {
        const sq = `${file}${rank}`;
        const piece = pieces.get(sq);
        const isLast = activePosition.lastMove[0] === sq || activePosition.lastMove[1] === sq;
        const isSelected = selectedSquare === sq;
        const cls = ['dc-square', isLast ? 'is-last-move' : '', isSelected ? 'is-selected' : '']
          .filter(Boolean)
          .join(' ');

        const rankLabel = fIdx === 0 ? `<span class="dc-coord-rank" aria-hidden="true">${rank}</span>` : '';
        const fileLabel = rIdx === 7 ? `<span class="dc-coord-file" aria-hidden="true">${file}</span>` : '';
        const pieceImg = piece
          ? `<img class="dc-piece-img" src="/pieces/${escapeHtml(activePieceSet.id)}/${piece}.svg" alt="${piece} en ${sq}" />`
          : '';

        cells.push(
          `<button type="button" class="${cls}" data-square="${sq}" aria-label="Casilla ${sq}">${rankLabel}${fileLabel}${pieceImg}</button>`
        );
      });
    });

    liveBoardEl.innerHTML = cells.join('');

    if (boardEcoEl) boardEcoEl.textContent = activePosition.eco;
    if (boardEvalEl) {
      boardEvalEl.textContent = `Stockfish ${activePosition.evalLabel} · Mejor: ${activePosition.bestMove}`;
    }
    if (activeBoardNameEl) activeBoardNameEl.textContent = `${activeBoard.label} · ${activeBoard.note}`;
    if (activePieceNameEl) activePieceNameEl.textContent = `${activePieceSet.label} · ${activePieceSet.note}`;
  }

  renderBoard();

  liveBoardEl?.addEventListener('click', (event) => {
    const sqBtn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-square');
    const sq = sqBtn?.dataset.square;
    if (!sq) return;
    selectedSquare = selectedSquare === sq ? null : sq;
    renderBoard();
    if (squareNoteEl) {
      squareNoteEl.textContent = selectedSquare
        ? `Casilla seleccionada: ${selectedSquare}`
        : 'Haz clic en cualquier casilla';
    }
  });

  const boardThemeGrid = document.getElementById('board-theme-grid');
  boardThemeGrid?.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-board-swatch');
    const id = btn?.dataset.boardTheme;
    const found = BOARD_THEMES.find((b) => b.id === id);
    if (!found) return;
    activeBoard = found;
    boardThemeGrid.querySelectorAll<HTMLButtonElement>('.dc-board-swatch').forEach((item) => {
      item.setAttribute('aria-pressed', item.dataset.boardTheme === found.id ? 'true' : 'false');
    });
    renderBoard();
  });

  const pieceSetGrid = document.getElementById('piece-set-grid');
  pieceSetGrid?.addEventListener('click', (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.dc-piece-swatch');
    const id = btn?.dataset.pieceSet;
    const found = PIECE_SETS.find((p) => p.id === id);
    if (!found) return;
    activePieceSet = found;
    pieceSetGrid.querySelectorAll<HTMLButtonElement>('.dc-piece-swatch').forEach((item) => {
      item.setAttribute('aria-pressed', item.dataset.pieceSet === found.id ? 'true' : 'false');
    });
    renderBoard();
  });

  initPrettyChoice(document.getElementById('position-choice-group'), {
    onChange: (value) => {
      const found = CURATED_POSITIONS.find((pos) => pos.id === value);
      if (!found) return;
      activePosition = found;
      selectedSquare = null;
      renderBoard();
    },
  });

  document.getElementById('toggle-board-coords')?.addEventListener('change', (event) => {
    const checked = (event.target as HTMLInputElement).checked;
    liveBoardEl?.classList.toggle('hide-coords', !checked);
  });

  document.getElementById('btn-flip-board')?.addEventListener('click', () => {
    boardFlipped = !boardFlipped;
    renderBoard();
  });

  // 8. Interactive Changelog Filters (pretty-tabs release + pretty-choice category)
  let releaseFilter = 'all';
  let categoryFilter = 'all';
  const changelogListEl = document.getElementById('changelog-list');

  function renderChangelog(): void {
    if (!changelogListEl) return;
    const filteredReleases =
      releaseFilter === 'all'
        ? CHANGELOG_RELEASES
        : CHANGELOG_RELEASES.filter((r) => r.version === releaseFilter);
    const markup = buildChangelogMarkup(filteredReleases, categoryFilter);
    changelogListEl.innerHTML =
      markup ||
      `<p class="dc-release__summary">No hay cambios en esta categoría para la versión seleccionada.</p>`;
  }

  initPrettyTabs(document.getElementById('changelog-release-tabs'), {
    onChange: (value) => {
      releaseFilter = value;
      renderChangelog();
    },
  });

  initPrettyChoice(document.getElementById('changelog-category-choice'), {
    onChange: (value) => {
      if (value) {
        categoryFilter = value;
        renderChangelog();
      }
    },
  });
}

mount();
