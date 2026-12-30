import { type ExplorerTopGame, formatSan, type OpeningExplorerResult } from '@escaque/shared';
import { BookOpen, Compass, ExternalLink } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import { DuMatrixThinking, DuPrettyDetails } from '../../components/devand/DevandPrimitives';
import { fetchExplorerCached, getCachedExplorer, isAbortError } from '../../lib/api';
import { localeTag, tr } from '../../lib/i18n';

export interface AnalysisExplorerPanelProps {
  fen: string;
  notation: 'en' | 'es';
  onPlaySan: (san: string) => void;
  onOpenNotableGame: (game: ExplorerTopGame) => void;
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
    <section class="content-box surface-container-low gap-8" style={{ padding: '12px 14px' }}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="simple-container align-center gap-1.5 min-w-0">
          <Compass class="h-3.5 w-3.5 primary-text shrink-0" aria-hidden="true" />
          <span class="title-small on-surface-text">{tr('Explorer', 'Explorador')}</span>
          <Show when={data()?.offlineFallback}>
            <span class="body-small outline-text">· {tr('Local book', 'Libro local')}</span>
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

        <Show
          when={!loading() || data()}
          fallback={<DuMatrixThinking label={tr('Loading opening book…', 'Consultando libro…')} />}
        >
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
                      onClick={() => props.onPlaySan(m.san)}
                      class="grid w-full grid-cols-12 items-center gap-2 rounded-md px-1 py-1 text-left transition-colors hover:bg-[var(--dc-row-hover)]"
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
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
        </Show>
      </div>

      <Show when={(data()?.topGames?.length ?? 0) > 0}>
        <DuPrettyDetails
          summary={
            <span class="inline-flex items-center gap-1.5">
              <BookOpen class="h-3.5 w-3.5 primary-text" aria-hidden="true" />
              <span>
                {tr('Notable games', 'Partidas notables')} ({data()?.topGames.length})
              </span>
            </span>
          }
        >
          <div class="space-y-1 pt-1">
            <For each={(data()?.topGames ?? []).slice(0, 5)}>
              {(g) => (
                <div
                  class="dc-row-card flex items-center justify-between gap-2"
                  style={{ padding: '7px 10px' }}
                >
                  <div class="min-w-0">
                    <div class="truncate body-small on-surface-text">
                      <strong>{g.white.name}</strong>
                      {g.white.rating ? ` (${g.white.rating})` : ''} vs <strong>{g.black.name}</strong>
                      {g.black.rating ? ` (${g.black.rating})` : ''}
                    </div>
                    <div class="body-small outline-text tabular-nums">
                      {g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}
                      {g.year ? ` · ${g.year}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => props.onOpenNotableGame(g)}
                    class="dc-tool-btn dc-tool-btn--compact shrink-0"
                  >
                    <ExternalLink class="h-3 w-3" aria-hidden="true" />
                    <span>{tr('Open', 'Abrir')}</span>
                  </button>
                </div>
              )}
            </For>
          </div>
        </DuPrettyDetails>
      </Show>
    </section>
  );
}
