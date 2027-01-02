import {
  countPiecesInFen,
  type ExplorerTopGame,
  fenToEpd,
  formatSan,
  type LocalPositionExplorerResponse,
  type LocalPositionGameHit,
  type OpeningExplorerResult,
  type SyzygyMoveEntry,
  type SyzygyTablebaseResponse,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { BookOpen, Compass, Database, ExternalLink, Table2 } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, Index, onCleanup, Show } from 'solid-js';
import {
  DuBadge,
  type DuBadgeTone,
  DuPrettyDetails,
  DuSkeletonReveal,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, fetchExplorerCached, getCachedExplorer, isAbortError } from '../../lib/api';
import { localeTag, tr } from '../../lib/i18n';

const WDL_TRANSITION = 'width calc(180ms * var(--motion-scale, 1)) var(--ease-crisp), opacity 140ms ease';

const LOCAL_POS_CACHE_MAX = 128;
const LOCAL_POS_FRESH_MS = 4_000;
const localPosCache = new Map<string, { data: LocalPositionExplorerResponse; ts: number; version: number }>();
let lastKnownLocalVersion = -1;

const TABLEBASE_CACHE_MAX = 256;
const TABLEBASE_OK_TTL_MS = 10 * 60_000;
const TABLEBASE_MISS_TTL_MS = 15_000;
const tablebaseClientCache = new Map<string, { data: SyzygyTablebaseResponse; expiresAt: number }>();

const SAN_UCI_CACHE_MAX = 128;
const sanToUciCache = new Map<string, string | null>();

function setBoundedMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

function resolveSanToUciCached(fen: string, san: string): string | null {
  const key = `${fenToEpd(fen)}|${san}`;
  if (sanToUciCache.has(key)) {
    return sanToUciCache.get(key) ?? null;
  }
  let uci: string | null = null;
  try {
    const chess = new Chess(fen);
    const mv = chess.move(san);
    if (mv) uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
  } catch {
    uci = null;
  }
  setBoundedMap(sanToUciCache, key, uci, SAN_UCI_CACHE_MAX);
  return uci;
}

function getCachedTablebase(fen: string): SyzygyTablebaseResponse | undefined {
  const key = fen.trim();
  const entry = tablebaseClientCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    tablebaseClientCache.delete(key);
    return undefined;
  }
  tablebaseClientCache.delete(key);
  tablebaseClientCache.set(key, entry);
  return entry.data;
}

function describeTablebaseCategory(category: SyzygyTablebaseResponse['category']): {
  label: string;
  shortLabel: string;
  tone: DuBadgeTone;
  colorVar: string;
} {
  switch (category) {
    case 'win':
      return {
        label: tr('Win', 'Gana'),
        shortLabel: tr('Win', 'Gana'),
        tone: 'success',
        colorVar: 'var(--nag-good)',
      };
    case 'cursed-win':
      return {
        label: tr('Cursed win (50m)', 'Victoria (50m)'),
        shortLabel: tr('50m', '50m'),
        tone: 'warning',
        colorVar: 'var(--nag-dubious)',
      };
    case 'draw':
      return {
        label: tr('Draw', 'Tablas'),
        shortLabel: tr('Draw', 'Tablas'),
        tone: 'info',
        colorVar: 'var(--engine-maia)',
      };
    case 'blessed-loss':
      return {
        label: tr('Blessed draw (50m)', 'Tablas (50m)'),
        shortLabel: tr('50m', '50m'),
        tone: 'warning',
        colorVar: 'var(--nag-dubious)',
      };
    case 'loss':
      return {
        label: tr('Loss', 'Pierde'),
        shortLabel: tr('Loss', 'Pierde'),
        tone: 'danger',
        colorVar: 'var(--nag-blunder)',
      };
    default:
      return {
        label: tr('Unknown', 'Desconocido'),
        shortLabel: '—',
        tone: 'neutral',
        colorVar: 'var(--md-sys-color-outline)',
      };
  }
}

function formatTablebasePositionVerdict(tb: SyzygyTablebaseResponse): string {
  if (tb.checkmate) return tr('Checkmate', 'Jaque mate');
  if (tb.stalemate) return tr('Stalemate', 'Ahogado');
  const desc = describeTablebaseCategory(tb.category);
  if (tb.category === 'draw') return desc.label;
  if (tb.dtz !== null && tb.dtz !== undefined) {
    return `${desc.label} · DTZ ${Math.abs(tb.dtz)}`;
  }
  if (tb.dtm !== null && tb.dtm !== undefined) {
    return `${desc.label} · DTM ${Math.abs(tb.dtm)}`;
  }
  return desc.label;
}

function formatTablebaseMoveMetric(m: SyzygyMoveEntry): string {
  const desc = describeTablebaseCategory(m.category);
  if (m.category === 'draw') return desc.shortLabel;
  if (m.dtz !== null && m.dtz !== undefined) {
    return `${desc.shortLabel} DTZ ${Math.abs(m.dtz)}`;
  }
  if (m.dtm !== null && m.dtm !== undefined) {
    return `${desc.shortLabel} DTM ${Math.abs(m.dtm)}`;
  }
  return desc.shortLabel;
}

function describeTablebaseOutcomeAttr(
  category: SyzygyTablebaseResponse['category']
): 'win' | 'draw' | 'loss' {
  if (category === 'win' || category === 'cursed-win') return 'win';
  if (category === 'loss') return 'loss';
  return 'draw';
}

export interface AnalysisExplorerPanelProps {
  fen: string;
  notation: 'en' | 'es';
  onPlaySan: (san: string) => void;
  onOpenNotableGame: (game: ExplorerTopGame) => void;
  onOpenLocalGame?: (game: LocalPositionGameHit) => void;
  localCacheVersion?: number;
  onHoverUci?: (uci: string | null) => void;
  onHoverSan?: (san: string | null) => void;
}

function formatCompactGames(count: number): string {
  if (count >= 1_000_000_000) {
    return `${(count / 1_000_000_000).toFixed(count >= 10_000_000_000 ? 0 : 1)}B`;
  }
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1)}M`;
  }
  if (count >= 100_000) {
    return `${Math.round(count / 1_000)}k`;
  }
  return count.toLocaleString(localeTag());
}

interface ExplorerWdlBarProps {
  white: number;
  draws: number;
  black: number;
}

function ExplorerWdlBar(props: ExplorerWdlBarProps) {
  const total = () => Math.max(0, props.white + props.draws + props.black);
  const wPct = () => (total() > 0 ? Math.round((props.white / total()) * 100) : 0);
  const dPct = () => (total() > 0 ? Math.min(100 - wPct(), Math.round((props.draws / total()) * 100)) : 0);
  const bPct = () => (total() > 0 ? Math.max(0, 100 - wPct() - dPct()) : 0);

  const summary = () =>
    tr(
      `White ${wPct()}%, Draws ${dPct()}%, Black ${bPct()}%`,
      `Blancas ${wPct()}%, Tablas ${dPct()}%, Negras ${bPct()}%`
    );

  return (
    <div class="dc-wdl-bar" role="img" aria-label={summary()} title={summary()}>
      <div
        class="dc-wdl-bar__w"
        style={{
          width: `${wPct()}%`,
          opacity: wPct() > 0 ? 1 : 0,
          transition: WDL_TRANSITION,
        }}
        aria-hidden={wPct() === 0 ? 'true' : undefined}
      >
        {wPct() >= 15 ? `${wPct()}%` : ''}
      </div>
      <div
        class="dc-wdl-bar__d"
        style={{
          width: `${dPct()}%`,
          opacity: dPct() > 0 ? 1 : 0,
          transition: WDL_TRANSITION,
        }}
        aria-hidden={dPct() === 0 ? 'true' : undefined}
      >
        {dPct() >= 15 ? `${dPct()}%` : ''}
      </div>
      <div
        class="dc-wdl-bar__b"
        style={{
          width: `${bPct()}%`,
          opacity: bPct() > 0 ? 1 : 0,
          transition: WDL_TRANSITION,
        }}
        aria-hidden={bPct() === 0 ? 'true' : undefined}
      >
        {bPct() >= 15 ? `${bPct()}%` : ''}
      </div>
    </div>
  );
}

export function AnalysisExplorerPanel(props: AnalysisExplorerPanelProps) {
  const [source, setSource] = createSignal<'masters' | 'lichess' | 'local'>('masters');
  const [data, setData] = createSignal<OpeningExplorerResult | null>(null);
  const [localData, setLocalData] = createSignal<LocalPositionExplorerResponse | null>(null);
  const [loading, setLoading] = createSignal(false);

  const [tbData, setTbData] = createSignal<SyzygyTablebaseResponse | null>(null);
  const [tbLoading, setTbLoading] = createSignal(false);
  const [localGamesOpen, setLocalGamesOpen] = createSignal(true);

  let lastFen = '';
  let lastTbFen = '';
  let hoverOwned = false;

  const setRowHover = (uci: string | null, san: string | null) => {
    if (uci || san) {
      hoverOwned = true;
      props.onHoverUci?.(uci);
      props.onHoverSan?.(san);
    } else if (hoverOwned) {
      hoverOwned = false;
      props.onHoverUci?.(null);
      props.onHoverSan?.(null);
    }
  };

  onCleanup(() => {
    setRowHover(null, null);
  });

  // Automatic Syzygy 7-Man Tablebase lookup — ONLY active when <= 7 pieces are on the board (0px overhead otherwise!)
  const pieceCount = createMemo(() => countPiecesInFen(props.fen));
  const isEndgameEligible = createMemo(() => pieceCount() > 0 && pieceCount() <= 7);

  createEffect(() => {
    const fen = props.fen.trim();
    if (!isEndgameEligible()) {
      lastTbFen = '';
      setTbData(null);
      setTbLoading(false);
      return;
    }

    const cached = getCachedTablebase(fen);
    if (cached) {
      lastTbFen = fen;
      setTbData(cached);
      setTbLoading(false);
      return;
    }

    const fenChanged = lastTbFen !== '' && lastTbFen !== fen;
    lastTbFen = fen;
    const controller = new AbortController();
    setTbLoading(true);

    const runFetch = () => {
      void apiRequest<SyzygyTablebaseResponse>(`/api/endgames/tablebase?fen=${encodeURIComponent(fen)}`, {
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          const ttl = res.available ? TABLEBASE_OK_TTL_MS : TABLEBASE_MISS_TTL_MS;
          setBoundedMap(
            tablebaseClientCache,
            fen,
            { data: res, expiresAt: Date.now() + ttl },
            TABLEBASE_CACHE_MAX
          );
          setTbData(res);
        })
        .catch((err) => {
          if (!controller.signal.aborted && !isAbortError(err)) {
            setTbData({
              available: false,
              pieceCount: pieceCount(),
              category: 'unknown',
              dtz: null,
              dtm: null,
              moves: [],
            });
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setTbLoading(false);
        });
    };

    const timer = fenChanged ? window.setTimeout(runFetch, 85) : 0;
    if (!fenChanged) runFetch();

    onCleanup(() => {
      if (timer) window.clearTimeout(timer);
      controller.abort();
    });
  });

  // Opening Book (Masters / Lichess) + Personal Local Games Position Explorer
  createEffect(() => {
    const fen = props.fen;
    const src = source();
    const localVer = props.localCacheVersion ?? 0;
    const fenChanged = fen !== lastFen;
    lastFen = fen;

    if (lastKnownLocalVersion !== localVer) {
      lastKnownLocalVersion = localVer;
      localPosCache.clear();
    }

    // Clear any lingering hover preview arrow when switching position or database source
    setRowHover(null, null);

    if (src === 'local') {
      const epd = fenToEpd(fen.trim());
      const cached = localPosCache.get(epd);
      const isFreshHit =
        cached !== undefined && cached.version === localVer && Date.now() - cached.ts < LOCAL_POS_FRESH_MS;

      if (cached) {
        setLocalData(cached.data);
      }
      if (isFreshHit) {
        setLoading(false);
        return;
      }

      const controller = new AbortController();
      setLoading(true);
      const runLocalFetch = () => {
        void apiRequest<LocalPositionExplorerResponse>(
          `/api/games/position?fen=${encodeURIComponent(fen.trim())}`,
          { signal: controller.signal }
        )
          .then((res) => {
            if (controller.signal.aborted) return;
            setBoundedMap(
              localPosCache,
              epd,
              { data: res, ts: Date.now(), version: localVer },
              LOCAL_POS_CACHE_MAX
            );
            setLocalData(res);
          })
          .catch((err) => {
            if (!controller.signal.aborted && !isAbortError(err)) {
              setLocalData(null);
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      };

      const timer = fenChanged ? window.setTimeout(runLocalFetch, 85) : 0;
      if (!fenChanged) runLocalFetch();

      onCleanup(() => {
        if (timer) window.clearTimeout(timer);
        controller.abort();
      });
      return;
    }

    const cached = getCachedExplorer(fen, src);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const runFetch = () => {
      void fetchExplorerCached(fen, src, { signal: controller.signal, laneKey: 'analysis-explorer' })
        .then((res) => {
          if (!controller.signal.aborted) setData(res);
        })
        .catch((err) => {
          if (!controller.signal.aborted && !isAbortError(err)) setData(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    };

    // Debounce rapid FEN scrubbing, but make explicit source switches immediate
    const timer = fenChanged ? window.setTimeout(runFetch, 85) : 0;
    if (!fenChanged) runFetch();

    onCleanup(() => {
      if (timer) window.clearTimeout(timer);
      controller.abort();
    });
  });

  const isLocal = createMemo(() => source() === 'local');
  const visibleMoves = createMemo(() => (data()?.moves ?? []).slice(0, 8));
  const topGames = createMemo(() => (data()?.topGames ?? []).slice(0, 5));
  const localMoves = createMemo(() => (localData()?.moves ?? []).slice(0, 8));
  const localGames = createMemo(() => (localData()?.games ?? []).slice(0, 6));
  const tbMoves = createMemo(() => (tbData()?.moves ?? []).slice(0, 6));

  const totalGames = createMemo(() => {
    if (isLocal()) return localData()?.totalGames ?? 0;
    const d = data();
    return d ? d.white + d.draws + d.black : 0;
  });

  const hasCurrentData = createMemo(() => (isLocal() ? Boolean(localData()) : Boolean(data())));

  return (
    <section class="content-box surface-container-low gap-6" style={{ padding: '10px 14px' }}>
      {/* Automatic Syzygy 7-Man Tablebase Strip — renders NOTHING when > 7 pieces (0px overhead, 0 CLS) */}
      <Show when={isEndgameEligible()}>
        <div
          class="dc-view-enter rounded-[9px] px-2.5 py-2 space-y-1.5"
          style={{
            background: 'var(--bg-elevated)',
            'box-shadow': '0 0 0 1px var(--border-subtle) inset',
          }}
        >
          <div class="flex min-h-[22px] flex-wrap items-center justify-between gap-1.5">
            <div class="flex min-w-0 items-center gap-1.5">
              <Table2 class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />
              <span class="text-[12px] font-semibold on-surface-text truncate">Tablebase 7-Man</span>
              <DuBadge tone="neutral" size="xs" mono>
                {tr(`${pieceCount()} pcs`, `${pieceCount()} pzas`)}
              </DuBadge>
            </div>

            <Show
              when={tbData()?.available && tbData()}
              fallback={
                <DuBadge tone="neutral" size="xs">
                  {tbLoading() ? tr('Checking…', 'Consultando…') : tr('Offline', 'Sin conexión')}
                </DuBadge>
              }
            >
              {(tb) => {
                const desc = () => describeTablebaseCategory(tb().category);
                return (
                  <DuBadge tone={desc().tone} size="xs" mono dot>
                    {formatTablebasePositionVerdict(tb())}
                  </DuBadge>
                );
              }}
            </Show>
          </div>

          <Show
            when={tbData()?.available && tbMoves().length > 0}
            fallback={
              <Show when={!tbLoading() && tbData() && !tbData()!.available}>
                <p class="body-small outline-text" style={{ margin: 0, 'font-size': '11px' }}>
                  {tr(
                    'Syzygy unreachable offline — local Stockfish remains active.',
                    'Syzygy sin conexión — Stockfish local sigue activo.'
                  )}
                </p>
              </Show>
            }
          >
            <div class="grid grid-cols-2 gap-1">
              <For each={tbMoves()}>
                {(m) => {
                  const desc = () => describeTablebaseCategory(m.category);
                  const sanLabel = () => formatSan(m.san, props.notation);
                  const metric = () => formatTablebaseMoveMetric(m);
                  return (
                    <button
                      type="button"
                      data-outcome={describeTablebaseOutcomeAttr(m.category)}
                      onPointerEnter={() => setRowHover(m.uci, m.san)}
                      onPointerLeave={() => setRowHover(null, null)}
                      onFocus={() => setRowHover(m.uci, m.san)}
                      onBlur={() => setRowHover(null, null)}
                      onClick={() => {
                        setRowHover(null, null);
                        props.onPlaySan(m.san);
                      }}
                      aria-label={`${sanLabel()} — ${metric()}`}
                      class="dc-tb-row min-w-0 w-full text-left"
                      style={{ 'font-family': 'var(--app-mono-font)' }}
                    >
                      <span class="truncate text-[11.5px] font-semibold on-surface-text">{sanLabel()}</span>
                      <span class="shrink-0 text-[10.5px] font-medium" style={{ color: desc().colorVar }}>
                        {metric()}
                      </span>
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>
      </Show>

      <div class="flex min-h-[28px] flex-wrap items-center justify-between gap-2">
        <div class="simple-container align-center gap-1.5 min-w-0">
          <Compass class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />
          <span class="title-small on-surface-text">{tr('Explorer', 'Explorador')}</span>
          <Show when={isLocal()}>
            <DuBadge tone="primary" size="xs">
              {tr('My Games', 'Mis partidas')}
            </DuBadge>
          </Show>
          <Show when={!isLocal() && data()?.offlineFallback}>
            <DuBadge tone="neutral" size="xs">
              {tr('Local book', 'Libro local')}
            </DuBadge>
          </Show>
        </div>

        <fieldset
          class="dc-toggle-group shrink-0"
          aria-label={tr('Opening explorer source', 'Fuente del explorador')}
        >
          <button
            type="button"
            class="dc-toggle-chip whitespace-nowrap"
            data-active={source() === 'masters' ? 'true' : 'false'}
            aria-pressed={source() === 'masters' ? 'true' : 'false'}
            onClick={() => setSource('masters')}
          >
            {tr('Masters', 'Maestros')}
          </button>
          <button
            type="button"
            class="dc-toggle-chip whitespace-nowrap"
            data-active={source() === 'lichess' ? 'true' : 'false'}
            aria-pressed={source() === 'lichess' ? 'true' : 'false'}
            onClick={() => setSource('lichess')}
          >
            Lichess
          </button>
          <button
            type="button"
            class="dc-toggle-chip whitespace-nowrap"
            data-active={source() === 'local' ? 'true' : 'false'}
            aria-pressed={source() === 'local' ? 'true' : 'false'}
            aria-label={tr('Local (My Games)', 'Local (Mis partidas)')}
            title={tr('My Games (local database)', 'Mis partidas (base local)')}
            onClick={() => setSource('local')}
          >
            Local
          </button>
        </fieldset>
      </div>

      <div class="space-y-1.5 pt-2" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
        <div class="grid grid-cols-[50px_62px_minmax(0,1fr)_40px] items-center gap-2 px-1 text-[11px] font-medium outline-text">
          <span>{tr('Move', 'Jugada')}</span>
          <span class="text-right">{tr('Games', 'Partidas')}</span>
          <span class="text-center">{tr('W · D · B', 'B · T · N')}</span>
          <span class="text-right" title={isLocal() ? tr('Move frequency', 'Frecuencia') : 'Elo'}>
            {isLocal() ? '%' : 'Elo'}
          </span>
        </div>

        <DuSkeletonReveal
          loading={loading() && !hasCurrentData()}
          variant="lines"
          rows={4}
          height="172px"
          class="px-1 py-1"
          ariaLabel={
            isLocal()
              ? tr('Searching your games…', 'Buscando en tus partidas…')
              : tr('Loading opening book…', 'Consultando libro…')
          }
        >
          <div
            aria-busy={loading() ? 'true' : undefined}
            class={`transition-opacity duration-150 ease-out ${loading() ? 'opacity-65' : 'opacity-100'}`}
          >
            <div class="h-[144px] overflow-y-auto" style={{ contain: 'layout style' }}>
              <Show
                when={!isLocal()}
                fallback={
                  <Show
                    when={localMoves().length > 0}
                    fallback={
                      <div class="flex h-full items-center px-1">
                        <p class="body-small outline-text" style={{ margin: 0 }}>
                          {tr(
                            'No saved games reach this position yet.',
                            'Ninguna partida guardada llega a esta posición todavía.'
                          )}
                        </p>
                      </div>
                    }
                  >
                    <div class="space-y-0.5">
                      <Index each={localMoves()}>
                        {(m) => {
                          const sharePct = () =>
                            totalGames() > 0 ? Math.round((m().games / totalGames()) * 100) : 0;
                          const hoverMove = () => {
                            const uci = resolveSanToUciCached(props.fen, m().san);
                            setRowHover(uci, m().san);
                          };
                          return (
                            <button
                              type="button"
                              onPointerEnter={hoverMove}
                              onPointerLeave={() => setRowHover(null, null)}
                              onFocus={hoverMove}
                              onBlur={() => setRowHover(null, null)}
                              onClick={() => {
                                setRowHover(null, null);
                                props.onPlaySan(m().san);
                              }}
                              class="group grid w-full cursor-pointer grid-cols-[50px_62px_minmax(0,1fr)_40px] items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
                            >
                              <span class="truncate text-[12px] font-semibold on-surface-text transition-colors duration-150 group-hover:text-[var(--md-sys-color-primary)]">
                                {formatSan(m().san, props.notation)}
                              </span>
                              <span
                                class="whitespace-nowrap text-right text-[11.5px] outline-text tabular-nums transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                                title={m().games.toLocaleString(localeTag())}
                              >
                                {formatCompactGames(m().games)}
                              </span>
                              <div class="min-w-0">
                                <ExplorerWdlBar
                                  white={m().whiteWins}
                                  draws={m().draws}
                                  black={m().blackWins}
                                />
                              </div>
                              <span
                                class="whitespace-nowrap text-right text-[11.5px] outline-text tabular-nums transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                              >
                                {sharePct()}%
                              </span>
                            </button>
                          );
                        }}
                      </Index>
                    </div>
                  </Show>
                }
              >
                <Show
                  when={visibleMoves().length > 0}
                  fallback={
                    <div class="flex h-full items-center px-1">
                      <p class="body-small outline-text" style={{ margin: 0 }}>
                        {tr(
                          'Out of book for this position.',
                          'Fuera de teoría registrada para esta posición.'
                        )}
                      </p>
                    </div>
                  }
                >
                  <div class="space-y-0.5">
                    <Index each={visibleMoves()}>
                      {(m) => {
                        const tot = () => m().white + m().draws + m().black;
                        return (
                          <button
                            type="button"
                            onPointerEnter={() => setRowHover(m().uci || null, m().san)}
                            onPointerLeave={() => setRowHover(null, null)}
                            onFocus={() => setRowHover(m().uci || null, m().san)}
                            onBlur={() => setRowHover(null, null)}
                            onClick={() => {
                              setRowHover(null, null);
                              props.onPlaySan(m().san);
                            }}
                            class="group grid w-full cursor-pointer grid-cols-[50px_62px_minmax(0,1fr)_40px] items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
                          >
                            <span class="truncate text-[12px] font-semibold on-surface-text transition-colors duration-150 group-hover:text-[var(--md-sys-color-primary)]">
                              {formatSan(m().san, props.notation)}
                            </span>
                            <span
                              class="whitespace-nowrap text-right text-[11.5px] outline-text tabular-nums transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                              title={tot().toLocaleString(localeTag())}
                            >
                              {formatCompactGames(tot())}
                            </span>
                            <div class="min-w-0">
                              <ExplorerWdlBar white={m().white} draws={m().draws} black={m().black} />
                            </div>
                            <span
                              class="whitespace-nowrap text-right text-[11.5px] outline-text tabular-nums transition-colors duration-150 group-hover:text-[var(--text-primary)]"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {m().averageRating ? String(Math.round(m().averageRating!)) : '—'}
                            </span>
                          </button>
                        );
                      }}
                    </Index>
                  </div>
                </Show>
              </Show>
            </div>

            <div class="flex h-[20px] items-center justify-between gap-2 px-1 pt-0.5 text-[11px] outline-text tabular-nums">
              <span class="truncate">
                <Show
                  when={totalGames() > 0}
                  fallback={
                    loading()
                      ? '\u00A0'
                      : isLocal()
                        ? tr('0 games in My Games', '0 partidas en Mis partidas')
                        : tr('0 games in database', '0 partidas en base de datos')
                  }
                >
                  {totalGames().toLocaleString(localeTag())}{' '}
                  {isLocal()
                    ? totalGames() === 1
                      ? tr('game in My Games', 'partida en Mis partidas')
                      : tr('games in My Games', 'partidas en Mis partidas')
                    : totalGames() === 1
                      ? tr('game from this position', 'partida desde esta posición')
                      : tr('games from this position', 'partidas desde esta posición')}
                </Show>
              </span>
              <Show when={loading() && hasCurrentData()}>
                <span class="shrink-0 text-[10.5px] opacity-75">{tr('Updating…', 'Actualizando…')}</span>
              </Show>
            </div>
          </div>
        </DuSkeletonReveal>
      </div>

      <Show when={!isLocal() && topGames().length > 0}>
        <DuPrettyDetails
          icon={() => <BookOpen class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />}
          summary={tr('Notable games', 'Partidas notables')}
          badge={topGames().length}
        >
          <div class="space-y-1 pt-1">
            <Index each={topGames()}>
              {(g) => {
                const resLabel = () =>
                  g().winner === 'white' ? '1-0' : g().winner === 'black' ? '0-1' : '½-½';
                const gameTitle = () =>
                  `${g().white.name} vs ${g().black.name}${g().year ? ` (${g().year})` : ''}`;
                return (
                  <button
                    type="button"
                    title={gameTitle()}
                    onClick={() => props.onOpenNotableGame(g())}
                    class="dc-row-card group flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-[background-color,transform] duration-150 ease-out active:scale-[0.985]"
                    style={{ padding: '7px 10px' }}
                  >
                    <div class="min-w-0 flex-1">
                      <div class="truncate body-small on-surface-text tabular-nums">
                        <strong>{g().white.name}</strong>
                        <Show when={g().white.rating}>
                          <span class="text-[var(--text-muted)]"> ({g().white.rating})</span>
                        </Show>{' '}
                        <span class="text-[var(--text-muted)]">vs</span> <strong>{g().black.name}</strong>
                        <Show when={g().black.rating}>
                          <span class="text-[var(--text-muted)]"> ({g().black.rating})</span>
                        </Show>
                      </div>
                      <div class="mt-0.5 flex items-center gap-1.5 body-small outline-text tabular-nums">
                        <DuBadge tone="neutral" size="xs" mono class="min-w-[34px] justify-center">
                          {resLabel()}
                        </DuBadge>
                        <Show when={g().year}>
                          <span>{g().year}</span>
                        </Show>
                      </div>
                    </div>
                    <span class="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium outline-text transition-colors duration-150 group-hover:text-[var(--md-sys-color-primary)]">
                      <span>{tr('Open', 'Abrir')}</span>
                      <ExternalLink
                        class="h-3 w-3 transition-transform duration-150 ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] motion-reduce:transform-none"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                );
              }}
            </Index>
          </div>
        </DuPrettyDetails>
      </Show>

      <Show when={isLocal() && localGames().length > 0}>
        <DuPrettyDetails
          open={localGamesOpen()}
          onToggle={setLocalGamesOpen}
          icon={() => <Database class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />}
          summary={tr('Matching local games', 'Partidas locales encontradas')}
          badge={localGames().length}
        >
          <div class="max-h-[168px] space-y-1 overflow-y-auto pt-1">
            <Index each={localGames()}>
              {(g) => {
                const resLabel = () => (g().result === '1/2-1/2' ? '½-½' : g().result || '*');
                const gameTitle = () =>
                  `${g().white} vs ${g().black}${g().date ? ` (${g().date})` : ''}${g().opening ? ` · ${g().opening}` : ''}`;
                return (
                  <button
                    type="button"
                    title={gameTitle()}
                    onClick={() => props.onOpenLocalGame?.(g())}
                    class="dc-row-card group flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-[background-color,transform] duration-150 ease-out active:scale-[0.985]"
                    style={{ padding: '7px 10px' }}
                  >
                    <div class="min-w-0 flex-1">
                      <div class="truncate body-small on-surface-text tabular-nums">
                        <strong>{g().white}</strong> <span class="text-[var(--text-muted)]">vs</span>{' '}
                        <strong>{g().black}</strong>
                      </div>
                      <div class="mt-0.5 flex flex-wrap items-center gap-1.5 body-small outline-text tabular-nums">
                        <DuBadge tone="neutral" size="xs" mono class="min-w-[34px] justify-center">
                          {resLabel()}
                        </DuBadge>
                        <Show when={g().moveSan}>
                          <span
                            class="font-semibold on-surface-variant-text"
                            style={{ 'font-family': 'var(--app-mono-font)' }}
                          >
                            {formatSan(g().moveSan, props.notation)}
                          </span>
                        </Show>
                        <Show when={g().eco}>
                          <span style={{ 'font-family': 'var(--app-mono-font)' }}>{g().eco}</span>
                        </Show>
                        <Show when={g().date}>
                          <span>{g().date}</span>
                        </Show>
                      </div>
                    </div>
                    <span class="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium outline-text transition-colors duration-150 group-hover:text-[var(--md-sys-color-primary)]">
                      <span>{tr('Open', 'Abrir')}</span>
                      <ExternalLink
                        class="h-3 w-3 transition-transform duration-150 ease-out group-hover:translate-x-[1px] group-hover:-translate-y-[1px] motion-reduce:transform-none"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                );
              }}
            </Index>
          </div>
        </DuPrettyDetails>
      </Show>
    </section>
  );
}
