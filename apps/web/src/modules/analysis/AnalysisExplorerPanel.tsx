import { type ExplorerTopGame, formatSan, type OpeningExplorerResult } from '@escaque/shared';
import { BookOpen, Compass, ExternalLink } from 'lucide-solid';
import { createEffect, createMemo, createSignal, Index, onCleanup, Show } from 'solid-js';
import { DuBadge, DuPrettyDetails, DuSkeletonReveal } from '../../components/devand/DevandPrimitives';
import { fetchExplorerCached, getCachedExplorer, isAbortError } from '../../lib/api';
import { localeTag, tr } from '../../lib/i18n';

const WDL_TRANSITION = 'width calc(180ms * var(--motion-scale, 1)) var(--ease-crisp), opacity 140ms ease';

export interface AnalysisExplorerPanelProps {
  fen: string;
  notation: 'en' | 'es';
  onPlaySan: (san: string) => void;
  onOpenNotableGame: (game: ExplorerTopGame) => void;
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
  const [source, setSource] = createSignal<'masters' | 'lichess'>('masters');
  const [data, setData] = createSignal<OpeningExplorerResult | null>(null);
  const [loading, setLoading] = createSignal(false);
  let lastFen = '';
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

  createEffect(() => {
    const fen = props.fen;
    const src = source();
    const fenChanged = fen !== lastFen;
    lastFen = fen;

    // Clear any lingering hover preview arrow when switching position or database source
    setRowHover(null, null);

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

    // Debounce rapid FEN scrubbing, but make explicit Masters <-> Lichess source switches immediate
    const timer = fenChanged ? window.setTimeout(runFetch, 85) : 0;
    if (!fenChanged) runFetch();

    onCleanup(() => {
      if (timer) window.clearTimeout(timer);
      controller.abort();
    });
  });

  const visibleMoves = createMemo(() => (data()?.moves ?? []).slice(0, 8));
  const topGames = createMemo(() => (data()?.topGames ?? []).slice(0, 5));

  const totalGames = createMemo(() => {
    const d = data();
    return d ? d.white + d.draws + d.black : 0;
  });

  return (
    <section class="content-box surface-container-low gap-6" style={{ padding: '10px 14px' }}>
      <div class="flex min-h-[28px] flex-wrap items-center justify-between gap-2">
        <div class="simple-container align-center gap-1.5 min-w-0">
          <Compass class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />
          <span class="title-small on-surface-text">{tr('Explorer', 'Explorador')}</span>
          <Show when={data()?.offlineFallback}>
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
        </fieldset>
      </div>

      <div class="space-y-1.5 pt-2" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
        <div class="grid grid-cols-[50px_62px_minmax(0,1fr)_40px] items-center gap-2 px-1 text-[11px] font-medium outline-text">
          <span>{tr('Move', 'Jugada')}</span>
          <span class="text-right">{tr('Games', 'Partidas')}</span>
          <span class="text-center">{tr('W · D · B', 'B · T · N')}</span>
          <span class="text-right">Elo</span>
        </div>

        <DuSkeletonReveal
          loading={loading() && !data()}
          variant="lines"
          rows={4}
          height="172px"
          class="px-1 py-1"
          ariaLabel={tr('Loading opening book…', 'Consultando libro…')}
        >
          <div
            aria-busy={loading() ? 'true' : undefined}
            class={`transition-opacity duration-150 ease-out ${loading() ? 'opacity-65' : 'opacity-100'}`}
          >
            <div class="h-[144px] overflow-y-auto" style={{ contain: 'layout style' }}>
              <Show
                when={visibleMoves().length > 0}
                fallback={
                  <div class="flex h-full items-center px-1">
                    <p class="body-small outline-text" style={{ margin: 0 }}>
                      {tr('Out of book for this position.', 'Fuera de teoría registrada para esta posición.')}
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
            </div>

            <div class="flex h-[20px] items-center justify-between gap-2 px-1 pt-0.5 text-[11px] outline-text tabular-nums">
              <span class="truncate">
                <Show
                  when={totalGames() > 0}
                  fallback={loading() ? '\u00A0' : tr('0 games in database', '0 partidas en base de datos')}
                >
                  {totalGames().toLocaleString(localeTag())}{' '}
                  {tr('games from this position', 'partidas desde esta posición')}
                </Show>
              </span>
              <Show when={loading() && Boolean(data())}>
                <span class="shrink-0 text-[10.5px] opacity-75">{tr('Updating…', 'Actualizando…')}</span>
              </Show>
            </div>
          </div>
        </DuSkeletonReveal>
      </div>

      <Show when={topGames().length > 0}>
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
    </section>
  );
}
