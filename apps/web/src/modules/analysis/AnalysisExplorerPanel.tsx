import { type ExplorerTopGame, formatSan, type OpeningExplorerResult } from '@escaque/shared';
import { BookOpen, Compass, ExternalLink } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import { DuBadge, DuPrettyDetails, DuSkeletonReveal } from '../../components/devand/DevandPrimitives';
import { fetchExplorerCached, getCachedExplorer, isAbortError } from '../../lib/api';
import { localeTag, tr } from '../../lib/i18n';

export interface AnalysisExplorerPanelProps {
  fen: string;
  notation: 'en' | 'es';
  onPlaySan: (san: string) => void;
  onOpenNotableGame: (game: ExplorerTopGame) => void;
  onHoverUci?: (uci: string | null) => void;
}

export function AnalysisExplorerPanel(props: AnalysisExplorerPanelProps) {
  const [source, setSource] = createSignal<'masters' | 'lichess'>('masters');
  const [data, setData] = createSignal<OpeningExplorerResult | null>(null);
  const [loading, setLoading] = createSignal(false);

  createEffect(() => {
    const fen = props.fen;
    const src = source();
    const cached = getCachedExplorer(fen, src);
    if (cached) {
      setData(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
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
    }, 85);

    onCleanup(() => {
      window.clearTimeout(timer);
      controller.abort();
    });
  });

  const totalGames = createMemo(() => {
    const d = data();
    return d ? d.white + d.draws + d.black : 0;
  });

  return (
    <section class="content-box surface-container-low gap-6" style={{ padding: '10px 14px' }}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="simple-container align-center gap-1.5 min-w-0">
          <Compass class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />
          <span class="title-small on-surface-text">{tr('Explorer', 'Explorador')}</span>
          <Show when={data()?.offlineFallback}>
            <DuBadge tone="neutral" size="xs">
              {tr('Local book', 'Libro local')}
            </DuBadge>
          </Show>
        </div>

        <fieldset class="dc-toggle-group" aria-label={tr('Opening explorer source', 'Fuente del explorador')}>
          <button
            type="button"
            class="dc-toggle-chip"
            data-active={source() === 'masters' ? 'true' : 'false'}
            aria-pressed={source() === 'masters' ? 'true' : 'false'}
            onClick={() => setSource('masters')}
          >
            {tr('Masters', 'Maestros')}
          </button>
          <button
            type="button"
            class="dc-toggle-chip"
            data-active={source() === 'lichess' ? 'true' : 'false'}
            aria-pressed={source() === 'lichess' ? 'true' : 'false'}
            onClick={() => setSource('lichess')}
          >
            Lichess
          </button>
        </fieldset>
      </div>

      <div class="space-y-1.5 pt-2" style={{ 'border-block-start': '1px solid var(--border-subtle)' }}>
        <div class="grid grid-cols-12 items-center gap-2 px-1 text-[11px] font-medium outline-text">
          <span class="col-span-2">{tr('Move', 'Jugada')}</span>
          <span class="col-span-2 text-right">{tr('Games', 'Partidas')}</span>
          <span class="col-span-6 text-center">{tr('W · D · B', 'B · T · N')}</span>
          <span class="col-span-2 text-right">Elo</span>
        </div>

        <DuSkeletonReveal
          loading={loading() && !data()}
          variant="lines"
          rows={4}
          class="px-1 py-1"
          ariaLabel={tr('Loading opening book…', 'Consultando libro…')}
        >
          <div class={`transition-opacity duration-150 ${loading() ? 'opacity-65' : 'opacity-100'}`}>
            <Show
              when={(data()?.moves?.length ?? 0) > 0}
              fallback={
                <p class="px-1 py-1.5 body-small outline-text" style={{ margin: 0 }}>
                  {tr('Out of book for this position.', 'Fuera de teoría registrada para esta posición.')}
                </p>
              }
            >
              <div class="max-h-36 space-y-0.5 overflow-y-auto">
                <For each={(data()?.moves ?? []).slice(0, 8)}>
                  {(m) => {
                    const tot = m.white + m.draws + m.black;
                    return (
                      <button
                        type="button"
                        onPointerEnter={() => props.onHoverUci?.(m.uci ?? null)}
                        onPointerLeave={() => props.onHoverUci?.(null)}
                        onClick={() => {
                          props.onHoverUci?.(null);
                          props.onPlaySan(m.san);
                        }}
                        class="grid w-full cursor-pointer grid-cols-12 items-center gap-2 rounded-md border-0 bg-transparent px-1 py-1 text-left transition-[background-color,transform] duration-150 hover:bg-[var(--dc-row-hover)] active:scale-[0.985]"
                      >
                        <span class="col-span-2 text-[12px] font-semibold on-surface-text truncate">
                          {formatSan(m.san, props.notation)}
                        </span>
                        <span
                          class="col-span-2 text-right text-[11.5px] outline-text tabular-nums"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                        >
                          {tot.toLocaleString(localeTag())}
                        </span>
                        <div class="col-span-6">
                          <WdlBar white={m.white} draws={m.draws} black={m.black} />
                        </div>
                        <span
                          class="col-span-2 text-right text-[11.5px] outline-text tabular-nums"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                        >
                          {m.averageRating ? m.averageRating.toLocaleString(localeTag()) : '—'}
                        </span>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>

            <Show when={totalGames() > 0}>
              <div class="px-1 pt-0.5 text-[11px] outline-text tabular-nums">
                {totalGames().toLocaleString(localeTag())}{' '}
                {tr('games from this position', 'partidas desde esta posición')}
              </div>
            </Show>
          </div>
        </DuSkeletonReveal>
      </div>

      <Show when={(data()?.topGames?.length ?? 0) > 0}>
        <DuPrettyDetails
          icon={() => <BookOpen class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />}
          summary={tr('Notable games', 'Partidas notables')}
          badge={data()?.topGames.length}
        >
          <div class="space-y-1 pt-1">
            <For each={(data()?.topGames ?? []).slice(0, 5)}>
              {(g) => {
                const resLabel = g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½';
                return (
                  <button
                    type="button"
                    onClick={() => props.onOpenNotableGame(g)}
                    class="dc-row-card group flex w-full cursor-pointer items-center justify-between gap-2 text-left transition-[background-color,transform] duration-150 active:scale-[0.985]"
                    style={{ padding: '7px 10px' }}
                  >
                    <div class="min-w-0 flex-1">
                      <div class="truncate body-small on-surface-text">
                        <strong>{g.white.name}</strong>
                        {g.white.rating ? ` (${g.white.rating})` : ''} vs <strong>{g.black.name}</strong>
                        {g.black.rating ? ` (${g.black.rating})` : ''}
                      </div>
                      <div class="mt-0.5 flex items-center gap-1.5 body-small outline-text tabular-nums">
                        <DuBadge tone="neutral" size="xs" mono>
                          {resLabel}
                        </DuBadge>
                        <Show when={g.year}>
                          <span>{g.year}</span>
                        </Show>
                      </div>
                    </div>
                    <span class="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium outline-text transition-colors duration-150 group-hover:text-[var(--md-sys-color-primary)]">
                      <span>{tr('Open', 'Abrir')}</span>
                      <ExternalLink class="h-3 w-3" aria-hidden="true" />
                    </span>
                  </button>
                );
              }}
            </For>
          </div>
        </DuPrettyDetails>
      </Show>
    </section>
  );
}
